import { buildSafeStorageFileName } from './validation';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InvalidObjectPathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidObjectPathError';
  }
}

export function assertUuid(value: string, label: string): void {
  if (!value || !UUID_PATTERN.test(value)) {
    throw new InvalidObjectPathError(`Invalid ${label}.`);
  }
}

/**
 * Build the storage object path using the P1.3 convention:
 * projects/{project_id}/documents/{document_id}/{filename}
 */
export function buildDocumentObjectPath(
  projectId: string,
  documentId: string,
  fileName: string
): string {
  assertUuid(projectId, 'project id');
  assertUuid(documentId, 'document id');

  const safeName = buildSafeStorageFileName(fileName);
  if (!safeName) {
    throw new InvalidObjectPathError('Invalid document file name.');
  }

  return `projects/${projectId}/documents/${documentId}/${safeName}`;
}

export function getProjectIdFromObjectPath(path: string): string | null {
  const parts = (path || '').split('/');
  if (parts.length < 2 || parts[0] !== 'projects') return null;
  return UUID_PATTERN.test(parts[1]) ? parts[1] : null;
}
