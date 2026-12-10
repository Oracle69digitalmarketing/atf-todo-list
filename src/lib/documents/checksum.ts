import { createHash } from 'node:crypto';

export function computeSha256Hex(bytes: Uint8Array | Buffer | ArrayBuffer): string {
  let buffer: Buffer;
  if (Buffer.isBuffer(bytes)) {
    buffer = bytes;
  } else if (bytes instanceof ArrayBuffer) {
    buffer = Buffer.from(bytes);
  } else {
    buffer = Buffer.from(bytes);
  }
  return createHash('sha256').update(buffer).digest('hex');
}

export function sha256Matches(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}
