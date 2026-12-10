import { chunkSegments, type DocumentChunk, type TextSegment } from './chunking';
import type { DocumentStatus } from './constants';
import { assertStatusTransition } from './status';
import { DocumentExtractionError } from './text-extraction';
import { EmbeddingDimensionError, GeminiError } from '../ai/gemini';

export interface ProcessDocumentRecord {
  id: string;
  ownerId: string;
  projectId: string;
  name: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  status: DocumentStatus;
}

export interface ProcessorDependencies {
  fetchFile: (filePath: string) => Promise<Uint8Array>;
  extract: (input: {
    bytes: Uint8Array;
    mimeType: string;
    fileName: string;
  }) => Promise<TextSegment[]>;
  embed: (texts: string[]) => Promise<number[][]>;
  replaceChunks: (
    documentId: string,
    projectId: string,
    ownerId: string,
    chunks: DocumentChunk[],
    embeddings: number[][]
  ) => Promise<void>;
  clearChunks: (documentId: string) => Promise<void>;
  updateStatus: (
    documentId: string,
    status: DocumentStatus,
    errorMessage: string | null
  ) => Promise<void>;
  chunkOptions?: { chunkTokens?: number; overlapTokens?: number };
  expectedDimension?: number;
}

export interface ProcessDocumentResult {
  status: Extract<DocumentStatus, 'indexed' | 'failed'>;
  chunkCount: number;
  error?: string;
}

const DEFAULT_DIMENSION = 768;

export function toProcessingErrorMessage(error: unknown): string {
  if (error instanceof DocumentExtractionError) {
    return error.message;
  }
  if (error instanceof EmbeddingDimensionError) {
    return `Embedding dimension mismatch (expected ${error.expected}, received ${error.received}).`;
  }
  if (error instanceof GeminiError) {
    return error.message.startsWith('Gemini')
      ? error.message
      : 'The AI embedding service could not process this document.';
  }
  // Intentionally avoid surfacing raw error text, which may contain sensitive
  // request details.
  return 'Document processing failed. Please retry.';
}

export async function processDocument(
  record: ProcessDocumentRecord,
  deps: ProcessorDependencies
): Promise<ProcessDocumentResult> {
  const dimension = deps.expectedDimension || DEFAULT_DIMENSION;

  try {
    assertStatusTransition(record.status, 'processing');
  } catch (error) {
    const message = toProcessingErrorMessage(error);
    try {
      await deps.updateStatus(record.id, 'failed', message);
    } catch {
      // Ignore secondary failure.
    }
    return { status: 'failed', chunkCount: 0, error: message };
  }

  try {
    await deps.updateStatus(record.id, 'processing', null);

    const bytes = await deps.fetchFile(record.filePath);
    if (!bytes || bytes.byteLength === 0) {
      throw new DocumentExtractionError('The stored file is empty or unreadable.');
    }

    const segments = await deps.extract({
      bytes,
      mimeType: record.mimeType,
      fileName: record.name,
    });

    const chunks = chunkSegments(segments, deps.chunkOptions);

    if (chunks.length === 0) {
      throw new DocumentExtractionError(
        'No extractable text was found. The document may be empty or image-only (scanned).'
      );
    }

    const embeddings = await deps.embed(chunks.map((chunk) => chunk.content));

    if (embeddings.length !== chunks.length) {
      throw new Error('Embedding count does not match chunk count.');
    }

    for (const vector of embeddings) {
      if (!Array.isArray(vector) || vector.length !== dimension) {
        throw new EmbeddingDimensionError(dimension, vector?.length ?? 0);
      }
    }

    // Idempotency: only remove previous chunks once a complete, validated
    // replacement set is ready. A failed embedding call therefore preserves
    // any previously valid chunks.
    await deps.clearChunks(record.id);

    try {
      await deps.replaceChunks(
        record.id,
        record.projectId,
        record.ownerId,
        chunks,
        embeddings
      );
    } catch (error) {
      // Roll back partial chunk inserts so status never claims success.
      try {
        await deps.clearChunks(record.id);
      } catch {
        // Best effort cleanup.
      }
      throw error;
    }

    await deps.updateStatus(record.id, 'indexed', null);

    return { status: 'indexed', chunkCount: chunks.length };
  } catch (error) {
    const message = toProcessingErrorMessage(error);

    try {
      await deps.clearChunks(record.id);
    } catch {
      // Best effort cleanup.
    }

    try {
      await deps.updateStatus(record.id, 'failed', message);
    } catch {
      // Ignore secondary failure; the caller still receives the failure result.
    }

    return { status: 'failed', chunkCount: 0, error: message };
  }
}
