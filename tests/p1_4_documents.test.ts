import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_SIZE_BYTES,
} from '../src/lib/documents/constants';
import {
  buildSafeStorageFileName,
  getFileExtension,
  validateDocumentFile,
} from '../src/lib/documents/validation';
import { computeSha256Hex, sha256Matches } from '../src/lib/documents/checksum';
import {
  estimateTokenCount,
  isEffectivelyEmpty,
  normalizeText,
} from '../src/lib/documents/normalization';
import {
  chunkDocumentText,
  chunkSegments,
  splitTextIntoChunks,
} from '../src/lib/documents/chunking';
import {
  assertStatusTransition,
  canTransition,
  isDocumentStatus,
  isTerminalStatus,
} from '../src/lib/documents/status';
import {
  buildDocumentObjectPath,
  getProjectIdFromObjectPath,
} from '../src/lib/documents/path';
import { toVectorLiteral } from '../src/lib/documents/vector';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const DOCUMENT_ID = '22222222-2222-4222-8222-222222222222';

describe('P1.4 file validation', () => {
  it('accepts supported PDF, DOCX and TXT files', () => {
    expect(
      validateDocumentFile({ name: 'report.pdf', type: 'application/pdf', size: 1000 }).valid
    ).toBe(true);
    expect(
      validateDocumentFile({
        name: 'notes.docx',
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: 1000,
      }).valid
    ).toBe(true);
    expect(
      validateDocumentFile({ name: 'notes.txt', type: 'text/plain', size: 1000 }).valid
    ).toBe(true);
  });

  it('accepts a generic/empty content type when the extension is supported', () => {
    const result = validateDocumentFile({ name: 'notes.txt', type: '', size: 10 });
    expect(result.valid).toBe(true);
    expect(result.mimeType).toBe('text/plain');
  });

  it('rejects unsupported extensions', () => {
    const result = validateDocumentFile({ name: 'malware.exe', type: 'application/octet-stream', size: 10 });
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/unsupported/i);
  });

  it('rejects MIME/extension mismatches', () => {
    const result = validateDocumentFile({ name: 'report.pdf', type: 'text/plain', size: 10 });
    expect(result.valid).toBe(false);
  });

  it('rejects empty and oversized files', () => {
    expect(validateDocumentFile({ name: 'a.txt', type: 'text/plain', size: 0 }).valid).toBe(false);
    expect(
      validateDocumentFile({ name: 'a.txt', type: 'text/plain', size: MAX_FILE_SIZE_BYTES + 1 }).valid
    ).toBe(false);
  });

  it('extracts and sanitizes extensions and file names', () => {
    expect(getFileExtension('My File.PDF')).toBe('pdf');
    expect(getFileExtension('noextension')).toBe('');
    expect(buildSafeStorageFileName('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(buildSafeStorageFileName('Q3 Report (final).pdf')).toBe('q3-report-final.pdf');
  });
});

describe('P1.4 checksums', () => {
  it('computes the known SHA-256 digest', () => {
    expect(computeSha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('matches hashes case-insensitively', () => {
    expect(sha256Matches('ABCDEF', 'abcdef')).toBe(true);
    expect(sha256Matches('abc', 'abd')).toBe(false);
    expect(sha256Matches(null, 'abc')).toBe(false);
  });
});

describe('P1.4 text normalization', () => {
  it('normalizes whitespace, control characters and BOMs', () => {
    const messy = '\uFEFFHello\r\n\r\n\r\nworld\u0000  with\t\ttabs   ';
    expect(normalizeText(messy)).toBe('Hello\n\nworld with tabs');
  });

  it('detects effectively empty documents', () => {
    expect(isEffectivelyEmpty('   \n\t  ')).toBe(true);
    expect(isEffectivelyEmpty('real content')).toBe(false);
    expect(estimateTokenCount('one two three four')).toBeGreaterThan(0);
  });
});

describe('P1.4 chunking', () => {
  it('keeps short text in a single chunk', () => {
    const chunks = chunkDocumentText('Short document body.');
    expect(chunks).toHaveLength(1);
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[0].pageNumber).toBeNull();
  });

  it('splits long text with overlap and sequential indices', () => {
    const words = Array.from({ length: 400 }, (_, i) => `word${i}`);
    const text = words.join(' ');
    const chunks = splitTextIntoChunks(text, { chunkTokens: 40, overlapTokens: 8 });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeGreaterThan(0);
    }
    // Overlap should cause the first word of chunk 2 to also appear in chunk 1.
    const firstWordNext = chunks[1].content.split(' ')[0];
    expect(chunks[0].content.split(' ')).toContain(firstWordNext);
  });

  it('assigns real page numbers from PDF segments', () => {
    const chunks = chunkSegments(
      [
        { pageNumber: 1, text: 'alpha beta gamma delta' },
        { pageNumber: 2, text: 'epsilon zeta eta theta' },
      ],
      { chunkTokens: 100, overlapTokens: 0 }
    );

    expect(chunks.map((chunk) => chunk.pageNumber)).toEqual([1, 2]);
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual([0, 1]);
  });

  it('does not impose overlap >= chunk size (must make progress)', () => {
    const text = Array.from({ length: 50 }, (_, i) => `w${i}`).join(' ');
    const chunks = splitTextIntoChunks(text, { chunkTokens: 10, overlapTokens: 100 });
    expect(chunks.length).toBeGreaterThan(1);
  });
});

describe('P1.4 status transitions', () => {
  it('allows only valid transitions', () => {
    expect(canTransition('pending', 'processing')).toBe(true);
    expect(canTransition('processing', 'indexed')).toBe(true);
    expect(canTransition('processing', 'failed')).toBe(true);
    expect(canTransition('failed', 'processing')).toBe(true);
    expect(canTransition('indexed', 'failed')).toBe(false);
    expect(isTerminalStatus('indexed')).toBe(true);
    expect(isDocumentStatus('indexed')).toBe(true);
    expect(isDocumentStatus('nonsense')).toBe(false);
  });

  it('throws on invalid transitions', () => {
    expect(() => assertStatusTransition('indexed', 'failed')).toThrow();
  });
});

describe('P1.4 object paths and vectors', () => {
  it('builds the exact P1.3 object path convention', () => {
    const objectPath = buildDocumentObjectPath(PROJECT_ID, DOCUMENT_ID, 'Q3 Report.pdf');
    expect(objectPath).toBe(
      `projects/${PROJECT_ID}/documents/${DOCUMENT_ID}/q3-report.pdf`
    );
    expect(getProjectIdFromObjectPath(objectPath)).toBe(PROJECT_ID);
  });

  it('rejects invalid identifiers and traversal attempts', () => {
    expect(() => buildDocumentObjectPath('not-a-uuid', DOCUMENT_ID, 'a.pdf')).toThrow();
    expect(() => buildDocumentObjectPath(PROJECT_ID, 'not-a-uuid', 'a.pdf')).toThrow();
    expect(getProjectIdFromObjectPath('projects/not-a-uuid/file.pdf')).toBeNull();
  });

  it('serialises vectors for PostgREST', () => {
    expect(toVectorLiteral([0.1, -2, 3])).toBe('[0.1,-2,3]');
    expect(() => toVectorLiteral([])).toThrow();
    expect(() => toVectorLiteral([Number.NaN])).toThrow();
  });
});
