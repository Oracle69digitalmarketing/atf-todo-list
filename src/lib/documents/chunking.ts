import { normalizeText, estimateTokenCount } from './normalization';
import { DEFAULT_CHUNK_TOKENS, DEFAULT_CHUNK_OVERLAP_TOKENS } from './constants';

export interface TextSegment {
  pageNumber: number | null;
  text: string;
}

export interface DocumentChunk {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber: number | null;
}

export interface ChunkOptions {
  chunkTokens?: number;
  overlapTokens?: number;
}

interface RawChunk {
  content: string;
  tokenCount: number;
}

function resolveOptions(options?: ChunkOptions): { chunkTokens: number; overlapTokens: number } {
  const envChunkTokens = Number(process.env.DOC_CHUNK_TOKENS || '');
  const envOverlapTokens = Number(process.env.DOC_CHUNK_OVERLAP_TOKENS || '');
  const defaultChunkTokens =
    Number.isFinite(envChunkTokens) && envChunkTokens > 0
      ? envChunkTokens
      : DEFAULT_CHUNK_TOKENS;
  const defaultOverlapTokens =
    Number.isFinite(envOverlapTokens) && envOverlapTokens >= 0
      ? envOverlapTokens
      : DEFAULT_CHUNK_OVERLAP_TOKENS;

  const chunkTokens =
    options?.chunkTokens && options.chunkTokens > 0
      ? Math.floor(options.chunkTokens)
      : defaultChunkTokens;
  const requestedOverlap =
    options?.overlapTokens !== undefined
      ? Math.max(0, Math.floor(options.overlapTokens))
      : defaultOverlapTokens;

  // Overlap can never meet or exceed the chunk size or we cannot progress.
  const overlapTokens = Math.min(requestedOverlap, Math.max(0, chunkTokens - 1));

  return { chunkTokens, overlapTokens };
}

export function splitTextIntoChunks(text: string, options?: ChunkOptions): RawChunk[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const { chunkTokens, overlapTokens } = resolveOptions(options);
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const chunks: RawChunk[] = [];
  let start = 0;

  while (start < words.length) {
    let end = start;
    let charCount = 0;
    let approxTokens = 0;

    while (end < words.length) {
      const word = words[end];
      const nextChars = charCount + word.length + (end > start ? 1 : 0);
      const nextTokens = Math.ceil(nextChars / 4);
      if (approxTokens > 0 && nextTokens > chunkTokens) {
        break;
      }
      charCount = nextChars;
      approxTokens = nextTokens;
      end += 1;
    }

    const content = words.slice(start, end).join(' ');
    if (content) {
      chunks.push({
        content,
        tokenCount: Math.max(1, estimateTokenCount(content)),
      });
    }

    if (end >= words.length) break;

    let newStart = end;
    let overlap = 0;
    while (newStart > start && overlap < overlapTokens) {
      newStart -= 1;
      overlap = Math.ceil(words.slice(newStart, end).join(' ').length / 4);
    }

    // Guarantee forward progress even when overlap covers the whole window.
    start = newStart > start ? newStart : end;
  }

  return chunks;
}

export function chunkSegments(
  segments: TextSegment[],
  options?: ChunkOptions
): DocumentChunk[] {
  const result: DocumentChunk[] = [];
  let chunkIndex = 0;

  for (const segment of segments) {
    const rawChunks = splitTextIntoChunks(segment.text, options);
    for (const raw of rawChunks) {
      result.push({
        chunkIndex,
        content: raw.content,
        tokenCount: raw.tokenCount,
        pageNumber: segment.pageNumber,
      });
      chunkIndex += 1;
    }
  }

  return result;
}

export function chunkDocumentText(text: string, options?: ChunkOptions): DocumentChunk[] {
  return chunkSegments([{ pageNumber: null, text }], options);
}
