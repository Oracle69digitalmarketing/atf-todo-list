import { normalizeText } from './normalization';
import type { TextSegment } from './chunking';

export class DocumentExtractionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'DocumentExtractionError';
    if (options?.cause) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export interface ExtractDocumentInput {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}

function decodeTextBytes(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const replacementCount = (utf8.match(/\uFFFD/g) || []).length;
  if (utf8.length > 0 && replacementCount / utf8.length > 0.01) {
    try {
      return new TextDecoder('windows-1252', { fatal: false }).decode(bytes);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

async function extractPdf(bytes: Uint8Array): Promise<TextSegment[]> {
  let extractText: typeof import('unpdf').extractText;
  let getDocumentProxy: typeof import('unpdf').getDocumentProxy;

  try {
    ({ extractText, getDocumentProxy } = await import('unpdf'));
  } catch (error) {
    throw new DocumentExtractionError(
      'PDF extraction library (unpdf) is unavailable on the server.',
      { cause: error }
    );
  }

  try {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];

    return pages
      .map((pageText, index) => ({
        pageNumber: index + 1,
        text: normalizeText(pageText || ''),
      }))
      .filter((segment) => segment.text.length > 0);
  } catch (error) {
    throw new DocumentExtractionError(
      'The PDF could not be read. It may be corrupted, encrypted or image-only.',
      { cause: error }
    );
  }
}

async function extractDocx(bytes: Uint8Array): Promise<TextSegment[]> {
  let mammoth: typeof import('mammoth');

  try {
    mammoth = await import('mammoth');
  } catch (error) {
    throw new DocumentExtractionError(
      'DOCX extraction library (mammoth) is unavailable on the server.',
      { cause: error }
    );
  }

  try {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    const text = normalizeText(result.value || '');
    return text ? [{ pageNumber: null, text }] : [];
  } catch (error) {
    throw new DocumentExtractionError(
      'The DOCX file could not be read. It may be corrupted or in an unsupported format.',
      { cause: error }
    );
  }
}

function extractPlainText(bytes: Uint8Array): TextSegment[] {
  const decoded = normalizeText(decodeTextBytes(bytes));
  return decoded ? [{ pageNumber: null, text: decoded }] : [];
}

/**
 * Extract normalized text segments from a supported document.
 *
 * Page numbers are only produced for formats that expose real pagination
 * (PDF). DOCX and TXT return `pageNumber: null` rather than a fabricated
 * page reference.
 */
export async function extractDocumentText(input: ExtractDocumentInput): Promise<TextSegment[]> {
  const { bytes, mimeType } = input;

  if (!bytes || bytes.byteLength === 0) {
    throw new DocumentExtractionError('The file is empty or could not be read.');
  }

  const normalizedMime = (mimeType || '').toLowerCase();

  let segments: TextSegment[];

  switch (normalizedMime) {
    case 'application/pdf':
      segments = await extractPdf(bytes);
      break;
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      segments = await extractDocx(bytes);
      break;
    case 'text/plain':
    case 'text/markdown':
      segments = extractPlainText(bytes);
      break;
    default:
      throw new DocumentExtractionError(
        `Unsupported document type for extraction: ${mimeType || 'unknown'}.`
      );
  }

  const nonEmpty = segments.filter((segment) => normalizeText(segment.text).length > 0);

  if (nonEmpty.length === 0) {
    throw new DocumentExtractionError(
      'No extractable text was found. The document may be empty or image-only (scanned).'
    );
  }

  return nonEmpty;
}
