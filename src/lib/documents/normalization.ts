export function normalizeText(input: string): string {
  if (!input) return '';

  let text = input.replace(/\r\n?/g, '\n');

  // Strip a leading UTF-8 BOM if the decoder left it in place.
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // Remove control characters except newline and tab.
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  // Normalize horizontal whitespace while preserving paragraph breaks.
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n');

  // Collapse runs of blank lines.
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

export function estimateTokenCount(text: string): number {
  const normalized = (text || '').trim();
  if (!normalized) return 0;
  // Heuristic: ~4 characters per token for English prose, with a minimum of
  // one token per whitespace-delimited word.
  const charBased = Math.ceil(normalized.length / 4);
  const wordBased = normalized.split(/\s+/).length;
  return Math.max(charBased, wordBased);
}

export function isEffectivelyEmpty(text: string): boolean {
  return normalizeText(text).length === 0;
}
