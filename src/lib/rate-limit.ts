import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-enforced, database-backed rate limits.
 *
 * Limits are intentionally conservative but adjustable here. Each limit is a
 * fixed window per authenticated user, enforced atomically by the
 * public.consume_rate_limit() database function (migration 0007).
 */
export const RATE_LIMITS = {
  upload: { action: 'upload', limit: 20, windowSeconds: 60 * 60 },
  ai: { action: 'ai', limit: 60, windowSeconds: 60 * 60 },
} as const;

export type RateLimitAction = keyof typeof RATE_LIMITS;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

interface RateLimitRow {
  allowed?: boolean | string;
  remaining?: number | string;
  retry_after_seconds?: number | string;
}

function formatRetryAfter(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'a moment';
  if (seconds < 60) return `${Math.ceil(seconds)} second${Math.ceil(seconds) === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export { formatRetryAfter };

export async function consumeRateLimit(
  supabase: SupabaseClient,
  action: RateLimitAction
): Promise<RateLimitResult> {
  const config = RATE_LIMITS[action];

  const { data, error } = await supabase.rpc('consume_rate_limit', {
    p_action: config.action,
    p_limit: config.limit,
    p_window_seconds: config.windowSeconds,
  });

  if (error) {
    // Fail closed: if the limiter is unavailable we do not want unbounded
    // expensive work (file storage or third-party AI calls).
    throw new RateLimitError('Rate limiting is unavailable. Please try again shortly.');
  }

  const row = (Array.isArray(data) ? data[0] : data) as RateLimitRow | null | undefined;
  if (!row) {
    throw new RateLimitError('Rate limiting is unavailable. Please try again shortly.');
  }

  return {
    allowed: row.allowed === true || row.allowed === 'true',
    remaining: Number(row.remaining) || 0,
    retryAfterSeconds: Number(row.retry_after_seconds) || 0,
  };
}

export function rateLimitMessage(action: RateLimitAction, result: RateLimitResult): string {
  const label = action === 'upload' ? 'upload' : 'AI request';
  return `Too many ${label}s. Please try again in ${formatRetryAfter(
    result.retryAfterSeconds
  )}.`;
}
