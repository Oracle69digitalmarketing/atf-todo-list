import { EMBEDDING_DIMENSION } from '../documents/constants';

export type GeminiTaskType =
  | 'RETRIEVAL_DOCUMENT'
  | 'RETRIEVAL_QUERY'
  | 'SEMANTIC_SIMILARITY'
  | 'CLASSIFICATION'
  | 'CLUSTERING';

export interface GeminiClientOptions {
  apiKey: string;
  baseUrl?: string;
  embeddingModel?: string;
  generationModel?: string;
  embeddingDimension?: number;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const SUPPORTED_EMBEDDING_DIMENSIONS = new Set([768, 1536, 3072]);

export class GeminiError extends Error {
  status?: number;
  retryable: boolean;

  constructor(message: string, options?: { status?: number; retryable?: boolean; cause?: unknown }) {
    super(message);
    this.name = 'GeminiError';
    this.status = options?.status;
    this.retryable = options?.retryable ?? false;
    if (options?.cause) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export class EmbeddingDimensionError extends GeminiError {
  constructor(
    public readonly expected: number,
    public readonly received: number
  ) {
    super(`Embedding dimension mismatch: expected ${expected}, received ${received}.`);
    this.name = 'EmbeddingDimensionError';
    this.retryable = false;
  }
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function usesOutputDimensionality(model: string): boolean {
  return /gemini-embedding/i.test(model);
}

/**
 * gemini-embedding-2 does not accept task_type in the request payload.
 * Task instructions must be supplied in the content text instead.
 * Legacy models (e.g. gemini-embedding-001) keep task_type.
 */
function usesTaskTypeParameter(model: string): boolean {
  return !/gemini-embedding-2/i.test(model);
}

const DOCUMENT_TASK_INSTRUCTION = 'task: search result | query:';
const QUERY_TASK_INSTRUCTION = 'task: search result | query:';

function applyTaskInstruction(text: string, taskType: GeminiTaskType, model: string): string {
  if (usesTaskTypeParameter(model)) return text;
  const trimmed = (text || '').trimStart();
  // Avoid double-prefixing if the caller already formatted the content.
  if (/^task:\s/i.test(trimmed)) return text;
  if (taskType === 'RETRIEVAL_QUERY') {
    return `${QUERY_TASK_INSTRUCTION} ${text}`;
  }
  // RETRIEVAL_DOCUMENT and other document/indexing cases.
  return `${DOCUMENT_TASK_INSTRUCTION} ${text}`;
}

function parseEmbeddingDimension(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(value) || !SUPPORTED_EMBEDDING_DIMENSIONS.has(value)) {
    throw new GeminiError(
      `Invalid Gemini embedding dimension: ${String(raw)}. Supported values are 768, 1536, 3072.`
    );
  }
  return value;
}

export class GeminiClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly embeddingModel: string;
  private readonly generationModel: string;
  private readonly embeddingDimension: number;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: GeminiClientOptions) {
    if (!options.apiKey) {
      throw new GeminiError('Gemini API key is not configured on the server.');
    }

    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(
      /\/$/,
      ''
    );
    this.embeddingModel = options.embeddingModel || 'gemini-embedding-2';
    this.generationModel = options.generationModel || 'gemini-3.5-flash-lite';
    this.embeddingDimension = parseEmbeddingDimension(
      options.embeddingDimension,
      EMBEDDING_DIMENSION
    );
    this.fetchImpl = options.fetchImpl || fetch;
    this.maxRetries = options.maxRetries ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 500;
    this.timeoutMs = options.timeoutMs ?? 30000;
    this.sleep = options.sleep || defaultSleep;
  }

  get configuredEmbeddingModel(): string {
    return this.embeddingModel;
  }

  get configuredGenerationModel(): string {
    return this.generationModel;
  }

  get configuredEmbeddingDimension(): number {
    return this.embeddingDimension;
  }

  private async request<T>(path: string, body: unknown): Promise<T> {
    let attempt = 0;

    // eslint-disable-next-line no-constant-condition
    while (true) {
      try {
        return await this.requestOnce<T>(path, body);
      } catch (error) {
        const geminiError =
          error instanceof GeminiError
            ? error
            : new GeminiError('Gemini request failed.', { cause: error, retryable: true });

        if (!geminiError.retryable || attempt >= this.maxRetries) {
          throw geminiError;
        }

        const backoff = this.baseDelayMs * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * this.baseDelayMs);
        attempt += 1;
        await this.sleep(backoff + jitter);
      }
    }
  }

  private async requestOnce<T>(path: string, body: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = '';
        try {
          const errorBody = await response.json();
          detail = errorBody?.error?.message || '';
        } catch {
          // Ignore body parsing issues; status is enough.
        }
        throw new GeminiError(
          `Gemini request failed with status ${response.status}${
            detail ? `: ${detail}` : ''
          }`,
          {
            status: response.status,
            retryable: RETRYABLE_STATUS.has(response.status),
          }
        );
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof GeminiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new GeminiError('Gemini request timed out.', { retryable: true, cause: error });
      }
      throw new GeminiError('Gemini request failed due to a network error.', {
        retryable: true,
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private buildEmbeddingRequest(text: string, taskType: GeminiTaskType) {
    const request: Record<string, unknown> = {
      model: `models/${this.embeddingModel}`,
      content: {
        parts: [{ text: applyTaskInstruction(text, taskType, this.embeddingModel) }],
      },
    };
    if (usesTaskTypeParameter(this.embeddingModel)) {
      request.taskType = taskType;
    }
    if (usesOutputDimensionality(this.embeddingModel)) {
      request.outputDimensionality = this.embeddingDimension;
    }
    return request;
  }

  private validateEmbedding(vector: unknown): number[] {
    if (!Array.isArray(vector) || vector.length === 0) {
      throw new GeminiError('Gemini returned an empty embedding.');
    }
    const numeric = vector.map((value) => Number(value));
    if (numeric.some((value) => !Number.isFinite(value))) {
      throw new GeminiError('Gemini returned a non-numeric embedding.');
    }
    if (numeric.length !== this.embeddingDimension) {
      throw new EmbeddingDimensionError(this.embeddingDimension, numeric.length);
    }
    return numeric;
  }

  async embedDocuments(
    texts: string[],
    taskType: GeminiTaskType = 'RETRIEVAL_DOCUMENT'
  ): Promise<number[][]> {
    if (texts.length === 0) return [];

    const requests = texts.map((text) => this.buildEmbeddingRequest(text, taskType));

    const response = await this.request<{ embeddings?: Array<{ values?: number[] }> }>(
      `/models/${this.embeddingModel}:batchEmbedContents`,
      { requests }
    );

    if (!response.embeddings || response.embeddings.length !== texts.length) {
      throw new GeminiError('Gemini returned an unexpected number of embeddings.');
    }

    return response.embeddings.map((embedding) => this.validateEmbedding(embedding.values));
  }

  async embedQuery(text: string): Promise<number[]> {
    const response = await this.request<{ embedding?: { values?: number[] } }>(
      `/models/${this.embeddingModel}:embedContent`,
      this.buildEmbeddingRequest(text, 'RETRIEVAL_QUERY')
    );

    return this.validateEmbedding(response.embedding?.values);
  }

  async generateAnswer(input: {
    systemInstruction: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<string> {
    const response = await this.request<{
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      promptFeedback?: { blockReason?: string };
    }>(`/models/${this.generationModel}:generateContent`, {
      systemInstruction: { parts: [{ text: input.systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
      generationConfig: {
        temperature: input.temperature ?? 0.2,
        maxOutputTokens: input.maxOutputTokens ?? 1024,
      },
    });

    if (response.promptFeedback?.blockReason) {
      throw new GeminiError(
        `Gemini blocked the request (${response.promptFeedback.blockReason}).`
      );
    }

    const text = (response.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new GeminiError('Gemini returned an empty response.');
    }

    return text;
  }
}

/**
 * Resolves the configured embedding dimension and fails closed if it does not
 * exactly match the database vector dimension. The database dimension is fixed
 * by the migration (vector(768)); we never truncate or pad implicitly.
 */
export function resolveEmbeddingDimension(
  databaseDimension: number = EMBEDDING_DIMENSION
): number {
  const raw = process.env.GEMINI_EMBEDDING_DIMENSION;
  if (raw === undefined || raw.trim() === '') {
    return databaseDimension;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed !== databaseDimension) {
    throw new GeminiError(
      `GEMINI_EMBEDDING_DIMENSION (${raw}) must equal the database vector dimension (${databaseDimension}).`
    );
  }
  return parsed;
}

export function createGeminiClientFromEnv(
  overrides: Partial<GeminiClientOptions> = {}
): GeminiClient {
  const apiKey = overrides.apiKey || process.env.GEMINI_API_KEY || '';

  return new GeminiClient({
    ...overrides,
    apiKey,
    baseUrl: overrides.baseUrl || process.env.GEMINI_API_BASE_URL,
    embeddingModel: overrides.embeddingModel || process.env.GEMINI_EMBEDDING_MODEL,
    generationModel: overrides.generationModel || process.env.GEMINI_GENERATION_MODEL,
    embeddingDimension: overrides.embeddingDimension
      ? overrides.embeddingDimension
      : process.env.GEMINI_EMBEDDING_DIMENSION
        ? Number(process.env.GEMINI_EMBEDDING_DIMENSION)
        : undefined,
  });
}
