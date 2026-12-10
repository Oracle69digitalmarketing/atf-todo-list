import { DOCUMENT_STATUSES, type DocumentStatus } from './constants';

const ALLOWED_TRANSITIONS: Record<DocumentStatus, DocumentStatus[]> = {
  pending: ['processing', 'failed'],
  processing: ['indexed', 'failed'],
  indexed: ['processing'],
  failed: ['processing'],
};

export function isDocumentStatus(value: unknown): value is DocumentStatus {
  return typeof value === 'string' && (DOCUMENT_STATUSES as readonly string[]).includes(value);
}

export function canTransition(from: DocumentStatus, to: DocumentStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export class InvalidStatusTransitionError extends Error {
  constructor(
    public readonly from: DocumentStatus,
    public readonly to: DocumentStatus
  ) {
    super(`Invalid document status transition: ${from} -> ${to}`);
    this.name = 'InvalidStatusTransitionError';
  }
}

export function assertStatusTransition(from: DocumentStatus, to: DocumentStatus): void {
  if (!canTransition(from, to)) {
    throw new InvalidStatusTransitionError(from, to);
  }
}

export function isTerminalStatus(status: DocumentStatus): boolean {
  return status === 'indexed' || status === 'failed';
}
