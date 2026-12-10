import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EmbeddingDimensionError,
  GeminiClient,
  GeminiError,
  resolveEmbeddingDimension,
} from '../src/lib/ai/gemini';
import { processDocument, type ProcessorDependencies } from '../src/lib/documents/processor';
import type { DocumentChunk, TextSegment } from '../src/lib/documents/chunking';

const DIM = 768;
const vector = (dim = DIM, value = 0.01) => Array.from({ length: dim }, () => value);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('P1.4 Gemini embedding client', () => {
  it('validates embedding dimensions and sends the API key in a header', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(String(init?.headers && (init.headers as Record<string, string>)['x-goog-api-key'])).toBe(
        'secret-key'
      );
      return jsonResponse({
        embeddings: [{ values: vector() }, { values: vector() }],
      });
    });

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingModel: 'text-embedding-004',
      embeddingDimension: DIM,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const result = await client.embedDocuments(['one', 'two']);
    expect(result).toHaveLength(2);
    expect(result[0]).toHaveLength(DIM);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const url = fetchImpl.mock.calls[0][0];
    expect(url).toContain('text-embedding-004:batchEmbedContents');
  });

  it('rejects embeddings whose dimension does not match the database column', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ embeddings: [{ values: vector(4) }] })
    );

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingDimension: DIM,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(client.embedDocuments(['one'])).rejects.toBeInstanceOf(EmbeddingDimensionError);
  });

  it('fails closed instead of truncating a larger returned vector', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ embeddings: [{ values: vector(1536) }] })
    );

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingDimension: DIM,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(client.embedDocuments(['one'])).rejects.toBeInstanceOf(EmbeddingDimensionError);
  });

  it('retries retryable failures with bounded backoff', async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ error: { message: 'rate limited' } }, 429);
      }
      return jsonResponse({ embeddings: [{ values: vector() }] });
    });

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingDimension: DIM,
      maxRetries: 2,
      sleep: async () => {},
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const result = await client.embedDocuments(['one']);
    expect(result).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-retryable failures', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'bad request' } }, 400)
    );

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingDimension: DIM,
      maxRetries: 3,
      sleep: async () => {},
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(client.embedDocuments(['one'])).rejects.toBeInstanceOf(GeminiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('requires a server-side API key', () => {
    expect(() => new GeminiClient({ apiKey: '' })).toThrow(GeminiError);
  });

  it('parses generation responses and rejects empty answers', async () => {
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return jsonResponse({
          candidates: [{ content: { parts: [{ text: 'Grounded answer [S1].' }] } }],
        });
      }
      return jsonResponse({ candidates: [{ content: { parts: [{ text: '   ' }] } }] });
    });

    const client = new GeminiClient({
      apiKey: 'secret-key',
      generationModel: 'gemini-2.0-flash',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const answer = await client.generateAnswer({
      systemInstruction: 'sys',
      prompt: 'prompt',
    });
    expect(answer).toBe('Grounded answer [S1].');

    await expect(
      client.generateAnswer({ systemInstruction: 'sys', prompt: 'prompt' })
    ).rejects.toBeInstanceOf(GeminiError);
  });
});

describe('P1 remediation: current Gemini models and dimension config', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses current stable model defaults', () => {
    const client = new GeminiClient({ apiKey: 'secret-key' });
    expect(client.configuredEmbeddingModel).toBe('gemini-embedding-2');
    expect(client.configuredGenerationModel).toBe('gemini-3.5-flash-lite');
    expect(client.configuredEmbeddingDimension).toBe(DIM);
  });

  it('sends gemini-embedding-2 task instructions without taskType and requests 768 dims', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const request = body.requests[0];
      expect(request.model).toBe('models/gemini-embedding-2');
      expect(request.taskType).toBeUndefined();
      expect(request.outputDimensionality).toBe(DIM);
      expect(request.content.parts[0].text).toBe(
        'task: search result | query: Alpha beta'
      );
      return jsonResponse({ embeddings: [{ values: vector() }] });
    });

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingDimension: DIM,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await client.embedDocuments(['Alpha beta']);
    const queryFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.taskType).toBeUndefined();
      expect(body.outputDimensionality).toBe(DIM);
      expect(body.content.parts[0].text).toBe(
        'task: search result | query: What is the risk?'
      );
      return jsonResponse({ embedding: { values: vector() } });
    });
    const queryClient = new GeminiClient({
      apiKey: 'secret-key',
      embeddingDimension: DIM,
      fetchImpl: queryFetch as unknown as typeof fetch,
    });
    await queryClient.embedQuery('What is the risk?');
  });

  it('keeps taskType for legacy embedding models', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.requests[0].taskType).toBe('RETRIEVAL_DOCUMENT');
      expect(body.requests[0].outputDimensionality).toBe(DIM);
      return jsonResponse({ embeddings: [{ values: vector() }] });
    });

    const client = new GeminiClient({
      apiKey: 'secret-key',
      embeddingModel: 'gemini-embedding-001',
      embeddingDimension: DIM,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.embedDocuments(['Alpha']);
  });

  it('rejects malformed, non-numeric, and empty embedding responses', async () => {
    const malformed = new GeminiClient({
      apiKey: 'secret-key',
      fetchImpl: vi.fn(async () => jsonResponse({})) as unknown as typeof fetch,
    });
    await expect(malformed.embedDocuments(['a'])).rejects.toBeInstanceOf(GeminiError);

    const empty = new GeminiClient({
      apiKey: 'secret-key',
      fetchImpl: vi.fn(async () =>
        jsonResponse({ embeddings: [{ values: [] }] })
      ) as unknown as typeof fetch,
    });
    await expect(empty.embedDocuments(['a'])).rejects.toBeInstanceOf(GeminiError);

    const nonNumeric = new GeminiClient({
      apiKey: 'secret-key',
      fetchImpl: vi.fn(async () =>
        jsonResponse({ embeddings: [{ values: ['x'] }] })
      ) as unknown as typeof fetch,
    });
    await expect(nonNumeric.embedDocuments(['a'])).rejects.toBeInstanceOf(GeminiError);
  });

  it('makes the configured dimension authoritative and fails closed on mismatch', () => {
    vi.stubEnv('GEMINI_EMBEDDING_DIMENSION', '');
    expect(resolveEmbeddingDimension(DIM)).toBe(DIM);

    vi.stubEnv('GEMINI_EMBEDDING_DIMENSION', '768');
    expect(resolveEmbeddingDimension(DIM)).toBe(DIM);

    vi.stubEnv('GEMINI_EMBEDDING_DIMENSION', '1536');
    expect(() => resolveEmbeddingDimension(DIM)).toThrow(/must equal/i);

    vi.stubEnv('GEMINI_EMBEDDING_DIMENSION', 'nope');
    expect(() => resolveEmbeddingDimension(DIM)).toThrow(/must equal/i);
  });
});

function buildDeps(overrides: Partial<ProcessorDependencies> = {}) {
  const statuses: Array<{ status: string; error: string | null }> = [];
  const replaceChunks = vi.fn(async () => {});
  const clearChunks = vi.fn(async () => {});
  const embed = vi.fn(async (texts: string[]) => texts.map(() => vector()));

  const deps: ProcessorDependencies = {
    fetchFile: vi.fn(async () => new TextEncoder().encode('some file bytes')),
    extract: vi.fn(async (): Promise<TextSegment[]> => [
      { pageNumber: 1, text: 'Alpha beta gamma delta epsilon zeta.' },
    ]),
    embed,
    replaceChunks,
    clearChunks,
    updateStatus: vi.fn(async (_id, status, error) => {
      statuses.push({ status, error });
    }),
    expectedDimension: DIM,
    ...overrides,
  };

  return { deps, statuses, replaceChunks, clearChunks, embed };
}

const record = {
  id: 'doc-1',
  ownerId: 'owner-1',
  projectId: 'proj-1',
  name: 'report.pdf',
  filePath: 'projects/proj-1/documents/doc-1/report.pdf',
  mimeType: 'application/pdf',
  fileSize: 123,
  status: 'pending' as const,
};

describe('P1.4 processing lifecycle', () => {
  it('marks a document indexed only after chunks and embeddings persist', async () => {
    const { deps, statuses, replaceChunks, clearChunks } = buildDeps();

    const result = await processDocument(record, deps);

    expect(result.status).toBe('indexed');
    expect(result.chunkCount).toBeGreaterThan(0);
    expect(clearChunks).toHaveBeenCalledWith('doc-1');
    expect(replaceChunks).toHaveBeenCalledTimes(1);
    expect(statuses.map((s) => s.status)).toEqual(['processing', 'indexed']);
    expect(statuses[1].error).toBeNull();
  });

  it('marks failed and never indexed when extraction fails', async () => {
    const { deps, statuses, replaceChunks } = buildDeps({
      extract: vi.fn(async () => {
        throw new Error('corrupt');
      }),
    });

    const result = await processDocument(record, deps);

    expect(result.status).toBe('failed');
    expect(replaceChunks).not.toHaveBeenCalled();
    expect(statuses[statuses.length - 1].status).toBe('failed');
    expect(statuses.some((s) => s.status === 'indexed')).toBe(false);
  });

  it('fails when no chunks can be produced', async () => {
    const { deps, statuses } = buildDeps({
      extract: vi.fn(async () => [{ pageNumber: null, text: '   ' }]),
    });
    const result = await processDocument(record, deps);
    expect(result.status).toBe('failed');
    expect(statuses[statuses.length - 1].status).toBe('failed');
  });

  it('fails when embedding count does not match chunk count', async () => {
    const { deps, statuses } = buildDeps({
      embed: vi.fn(async () => []),
    });
    const result = await processDocument(record, deps);
    expect(result.status).toBe('failed');
    expect(statuses.some((s) => s.status === 'indexed')).toBe(false);
  });

  it('fails on embedding dimension mismatch', async () => {
    const { deps } = buildDeps({
      embed: vi.fn(async (texts: string[]) => texts.map(() => vector(4))),
    });
    const result = await processDocument(record, deps);
    expect(result.status).toBe('failed');
  });

  it('rolls back chunks when persistence fails', async () => {
    const { deps, statuses, clearChunks } = buildDeps({
      replaceChunks: vi.fn(async () => {
        throw new Error('insert failed');
      }) as unknown as ProcessorDependencies['replaceChunks'],
    });

    const result = await processDocument(record, deps);
    expect(result.status).toBe('failed');
    // clear is called once before insert and again during rollback
    expect(clearChunks.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(statuses[statuses.length - 1].status).toBe('failed');
  });

  it('does not fabricate page numbers for single-segment formats', async () => {
    const { deps } = buildDeps({
      extract: vi.fn(async (): Promise<TextSegment[]> => [{ pageNumber: null, text: 'plain text body' }]),
    });
    const replaceChunks = deps.replaceChunks as unknown as ReturnType<typeof vi.fn>;
    await processDocument(record, deps);
    const chunks = replaceChunks.mock.calls[0][3] as DocumentChunk[];
    expect(chunks.every((chunk) => chunk.pageNumber === null)).toBe(true);
  });
});
