export const DOCUMENT_BUCKET = 'project-documents';

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export const EMBEDDING_DIMENSION = 768;

export const DOCUMENT_STATUSES = ['pending', 'processing', 'indexed', 'failed'] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export interface SupportedDocumentType {
  extension: string;
  mimeTypes: string[];
  label: string;
}

export const SUPPORTED_DOCUMENT_TYPES: SupportedDocumentType[] = [
  {
    extension: 'pdf',
    mimeTypes: ['application/pdf'],
    label: 'PDF',
  },
  {
    extension: 'docx',
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    label: 'DOCX',
  },
  {
    extension: 'txt',
    mimeTypes: ['text/plain'],
    label: 'TXT',
  },
];

export const SUPPORTED_EXTENSIONS = SUPPORTED_DOCUMENT_TYPES.map((t) => t.extension);

export const DEFAULT_CHUNK_TOKENS = 500;

export const DEFAULT_CHUNK_OVERLAP_TOKENS = 50;

export const EMBEDDING_BATCH_SIZE = 16;

export const RAG_DEFAULT_MATCH_COUNT = 8;

export const RAG_MAX_MATCH_COUNT = 20;

export const RAG_DEFAULT_THRESHOLD = 0.5;

export const RAG_MAX_QUESTION_LENGTH = 2000;

/**
 * A processing claim older than this is considered abandoned and may be
 * recovered by the owner. Inline serverless processing should normally finish
 * well within this window.
 */
export const STALE_PROCESSING_MS = 10 * 60 * 1000;
