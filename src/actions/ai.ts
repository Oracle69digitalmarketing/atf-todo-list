'use server';

import { createClient } from '@/lib/supabase/server';
import { ragQuerySchema } from '@/lib/validations';
import {
  answerProjectQuestion,
  AssistantAuthorizationError,
  AssistantValidationError,
} from '@/lib/ai/assistant';
import { createAssistantDependencies } from '@/lib/documents/runtime';
import { GeminiError } from '@/lib/ai/gemini';
import type { RagAnswer } from '@/lib/ai/types';
import {
  consumeRateLimit,
  rateLimitMessage,
  RateLimitError,
} from '@/lib/rate-limit';

export interface AskAssistantResult {
  answer?: RagAnswer;
  error?: string;
}

function toAssistantError(error: unknown): string {
  if (error instanceof AssistantAuthorizationError || error instanceof AssistantValidationError) {
    return error.message;
  }
  if (error instanceof GeminiError) {
    if (/api key is not configured/i.test(error.message)) {
      return 'The AI service is not configured yet. Please contact the administrator.';
    }
    return 'The AI service could not complete the request. Please retry.';
  }
  return 'The assistant could not answer right now. Please retry.';
}

export async function askProjectAssistant(input: {
  projectId: string;
  mode: 'documents_only' | 'project_workspace';
  question: string;
  documentIds?: string[];
}): Promise<AskAssistantResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  const validation = ragQuerySchema.safeParse(input);
  if (!validation.success) {
    return { error: validation.error.errors[0].message };
  }

  try {
    const limit = await consumeRateLimit(supabase, 'ai');
    if (!limit.allowed) {
      return { error: rateLimitMessage('ai', limit) };
    }
  } catch (error) {
    if (error instanceof RateLimitError) {
      return { error: error.message };
    }
    return { error: 'The assistant is temporarily unavailable. Please retry shortly.' };
  }

  try {
    const dependencies = createAssistantDependencies(supabase, user.id);
    const answer = await answerProjectQuestion(
      {
        projectId: validation.data.projectId,
        mode: validation.data.mode,
        question: validation.data.question,
        documentIds: validation.data.documentIds,
      },
      dependencies
    );

    return { answer };
  } catch (error) {
    return { error: toAssistantError(error) };
  }
}
