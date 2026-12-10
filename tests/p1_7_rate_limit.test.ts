import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAssistantDependencies: vi.fn(() => ({})),
  answerProjectQuestion: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('@/lib/documents/runtime', () => ({
  createAssistantDependencies: mocks.createAssistantDependencies,
}));
vi.mock('@/lib/ai/assistant', () => ({
  answerProjectQuestion: mocks.answerProjectQuestion,
  AssistantAuthorizationError: class AssistantAuthorizationError extends Error {},
  AssistantValidationError: class AssistantValidationError extends Error {},
}));

import { askProjectAssistant } from '../src/actions/ai';
import {
  consumeRateLimit,
  formatRetryAfter,
  RATE_LIMITS,
} from '../src/lib/rate-limit';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

function createClientMock(options: {
  rateLimitData?: unknown;
  rateLimitError?: { message: string } | null;
} = {}) {
  return {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: 'owner-1' } }, error: null })),
    },
    rpc: vi.fn(async () => ({
      data:
        options.rateLimitData === undefined
          ? [{ allowed: true, remaining: 59, retry_after_seconds: 0 }]
          : options.rateLimitData,
      error: options.rateLimitError ?? null,
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.answerProjectQuestion.mockResolvedValue({
    answer: 'Grounded [S1]',
    mode: 'documents_only',
    abstained: false,
    sources: [],
    retrievedCount: 1,
    warnings: [],
  });
});

describe('P1 remediation: AI rate limiting', () => {
  it('blocks requests when the per-user AI limit is exhausted', async () => {
    const client = createClientMock({
      rateLimitData: [{ allowed: false, remaining: 0, retry_after_seconds: 90 }],
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await askProjectAssistant({
      projectId: PROJECT_ID,
      mode: 'documents_only',
      question: 'What is the risk?',
      documentIds: [PROJECT_ID],
    });

    expect(result.error).toMatch(/too many ai requests/i);
    expect(result.error).toMatch(/2 minutes/i);
    expect(mocks.answerProjectQuestion).not.toHaveBeenCalled();
  });

  it('allows requests under the limit', async () => {
    const client = createClientMock();
    mocks.createClient.mockResolvedValue(client);

    const result = await askProjectAssistant({
      projectId: PROJECT_ID,
      mode: 'project_workspace',
      question: 'Status?',
    });

    expect(result.answer?.answer).toContain('Grounded');
    expect(mocks.answerProjectQuestion).toHaveBeenCalledTimes(1);
  });

  it('fails closed when the rate limiter RPC is unavailable', async () => {
    const client = createClientMock({ rateLimitError: { message: 'function missing' } });
    mocks.createClient.mockResolvedValue(client);

    const result = await askProjectAssistant({
      projectId: PROJECT_ID,
      mode: 'project_workspace',
      question: 'Status?',
    });

    expect(result.error).toMatch(/rate limiting is unavailable/i);
    expect(mocks.answerProjectQuestion).not.toHaveBeenCalled();
  });

  it('maps RPC rows and carries configured limits', async () => {
    const client = createClientMock({
      rateLimitData: [{ allowed: true, remaining: 3, retry_after_seconds: 0 }],
    });
    const result = await consumeRateLimit(client as never, 'upload');
    expect(result).toEqual({ allowed: true, remaining: 3, retryAfterSeconds: 0 });
    expect(client.rpc).toHaveBeenCalledWith('consume_rate_limit', {
      p_action: 'upload',
      p_limit: RATE_LIMITS.upload.limit,
      p_window_seconds: RATE_LIMITS.upload.windowSeconds,
    });
  });

  it('formats retry durations', () => {
    expect(formatRetryAfter(1)).toBe('1 second');
    expect(formatRetryAfter(30)).toBe('30 seconds');
    expect(formatRetryAfter(120)).toBe('2 minutes');
  });
});
