import {
  MAX_FILE_SIZE_BYTES,
  SUPPORTED_DOCUMENT_TYPES,
  type SupportedDocumentType,
} from './constants';

export interface FileDescriptor {
  name: string;
  type: string;
  size: number;
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  extension?: string;
  mimeType?: string;
}

const GENERIC_MIME_TYPES = new Set(['', 'application/octet-stream', 'binary/octet-stream']);

export function getFileExtension(fileName: string): string {
  const trimmed = (fileName || '').trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return '';
  }
  return trimmed.slice(lastDot + 1).toLowerCase();
}

export function getSupportedType(extension: string): SupportedDocumentType | undefined {
  return SUPPORTED_DOCUMENT_TYPES.find((t) => t.extension === extension);
}

export function validateDocumentFile(file: FileDescriptor): FileValidationResult {
  const name = (file?.name || '').trim();

  if (!name) {
    return { valid: false, error: 'File name is required.' };
  }

  const extension = getFileExtension(name);
  const supported = getSupportedType(extension);

  if (!supported) {
    return {
      valid: false,
      error: 'Unsupported file type. Please upload a PDF, DOCX or TXT file.',
    };
  }

  const mimeType = (file.type || '').toLowerCase().trim();
  const canonicalMime = supported.mimeTypes[0];

  if (!GENERIC_MIME_TYPES.has(mimeType) && !supported.mimeTypes.includes(mimeType)) {
    return {
      valid: false,
      error: `The file content type "${file.type}" does not match a .${extension} document.`,
    };
  }

  if (typeof file.size !== 'number' || Number.isNaN(file.size)) {
    return { valid: false, error: 'File size could not be determined.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The selected file is empty.' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File is too large. Maximum size is ${Math.floor(
        MAX_FILE_SIZE_BYTES / (1024 * 1024)
      )} MB.`,
    };
  }

  return { valid: true, extension, mimeType: canonicalMime };
}

export function buildSafeStorageFileName(fileName: string): string {
  const base = (fileName || 'document').split(/[\\/]/).pop() || 'document';
  const extension = getFileExtension(base);
  const withoutExtension = extension ? base.slice(0, -(extension.length + 1)) : base;
  const slug = withoutExtension
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 80);
  const safeBase = slug || 'document';
  return extension ? `${safeBase}.${extension}` : safeBase;
}
