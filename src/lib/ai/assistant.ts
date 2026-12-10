import {
  ABSTENTION_MESSAGE,
  buildCitationSources,
  buildGenerationPrompt,
  buildSystemInstruction,
  isAbstentionAnswer,
  parseCitations,
} from './rag';
import type {
  AssistantRequestInput,
  RagAnswer,
  RetrievedChunk,
  WorkspaceContext,
} from './types';

export class AssistantAuthorizationError extends Error {
  constructor(message = 'You are not authorised to access this project.') {
    super(message);
    this.name = 'AssistantAuthorizationError';
  }
}

export class AssistantValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssistantValidationError';
  }
}

export interface AssistantDependencies {
  verifyProjectOwnership: (projectId: string) => Promise<boolean>;
  verifyDocuments: (
    projectId: string,
    documentIds: string[]
  ) => Promise<{ validDocumentIds: string[]; invalidDocumentIds: string[] }>;
  embedQuery: (question: string) => Promise<number[]>;
  retrieveChunks: (input: {
    projectId: string;
    embedding: number[];
    matchCount: number;
    threshold: number;
    documentIds: string[] | null;
  }) => Promise<RetrievedChunk[]>;
  loadWorkspace: (projectId: string) => Promise<WorkspaceContext>;
  generate: (input: { systemInstruction: string; prompt: string }) => Promise<string>;
  matchCount?: number;
  threshold?: number;
}

function abstentionResult(
  mode: RagAnswer['mode'],
  retrievedCount: number,
  warnings: string[] = []
): RagAnswer {
  return {
    answer: ABSTENTION_MESSAGE,
    mode,
    abstained: true,
    sources: [],
    retrievedCount,
    warnings,
  };
}

function hasWorkspaceEvidence(workspace: WorkspaceContext | null): boolean {
  if (!workspace) return false;
  return Boolean(
    workspace.projectDescription?.trim() ||
      workspace.tasks.length > 0
  );
}

export async function answerProjectQuestion(
  input: AssistantRequestInput,
  deps: AssistantDependencies
): Promise<RagAnswer> {
  if (!input || !input.projectId) {
    throw new AssistantValidationError('A project must be selected.');
  }
  if (input.mode !== 'documents_only' && input.mode !== 'project_workspace') {
    throw new AssistantValidationError('Unsupported assistant mode.');
  }
  const question = (input.question || '').trim();
  if (!question) {
    throw new AssistantValidationError('Please enter a question.');
  }

  const ownsProject = await deps.verifyProjectOwnership(input.projectId);
  if (!ownsProject) {
    throw new AssistantAuthorizationError();
  }

  const selectedDocumentIds = Array.from(new Set(input.documentIds || [])).filter(Boolean);

  if (input.mode === 'documents_only') {
    if (selectedDocumentIds.length === 0) {
      return abstentionResult(input.mode, 0, [
        'Select at least one document to use Documents Only mode.',
      ]);
    }

    const { validDocumentIds, invalidDocumentIds } = await deps.verifyDocuments(
      input.projectId,
      selectedDocumentIds
    );

    if (invalidDocumentIds.length > 0) {
      throw new AssistantAuthorizationError(
        'One or more selected documents are unavailable or not ready.'
      );
    }

    // Documents Only must never widen beyond the explicit selection.
    const restricted = validDocumentIds;
    return runRetrievalAndGeneration(input, question, restricted, deps);
  }

  if (selectedDocumentIds.length > 0) {
    const { invalidDocumentIds } = await deps.verifyDocuments(
      input.projectId,
      selectedDocumentIds
    );
    if (invalidDocumentIds.length > 0) {
      throw new AssistantAuthorizationError(
        'One or more selected documents are unavailable or not ready.'
      );
    }
  }

  return runRetrievalAndGeneration(
    input,
    question,
    selectedDocumentIds.length > 0 ? selectedDocumentIds : null,
    deps
  );
}

async function runRetrievalAndGeneration(
  input: AssistantRequestInput,
  question: string,
  documentIds: string[] | null,
  deps: AssistantDependencies
): Promise<RagAnswer> {
  const embedding = await deps.embedQuery(question);

  const matchCount = deps.matchCount ?? 8;
  const threshold = deps.threshold ?? 0.5;

  const retrieved = await deps.retrieveChunks({
    projectId: input.projectId,
    embedding,
    matchCount,
    threshold,
    documentIds,
  });

  const workspace =
    input.mode === 'project_workspace'
      ? await deps.loadWorkspace(input.projectId)
      : null;

  if (retrieved.length === 0) {
    if (input.mode === 'documents_only') {
      return abstentionResult(input.mode, 0);
    }
    if (!hasWorkspaceEvidence(workspace)) {
      return abstentionResult(input.mode, 0);
    }
  }

  const sources = buildCitationSources(retrieved);

  const systemInstruction = buildSystemInstruction(input.mode);
  const prompt = buildGenerationPrompt({
    question,
    mode: input.mode,
    sources,
    workspace,
  });

  const rawAnswer = await deps.generate({ systemInstruction, prompt });

  if (isAbstentionAnswer(rawAnswer)) {
    return abstentionResult(input.mode, retrieved.length);
  }

  const parsed = parseCitations(rawAnswer, sources);

  if (!parsed.answer) {
    return abstentionResult(input.mode, retrieved.length);
  }

  const warnings: string[] = [];
  if (parsed.invalidCitationIds.length > 0) {
    warnings.push('Some model citations did not map to retrieved sources and were removed.');
  }
  if (parsed.citedSources.length === 0 && sources.length > 0) {
    warnings.push('The answer did not include explicit source citations.');
  }

  return {
    answer: parsed.answer,
    mode: input.mode,
    abstained: false,
    // Only return sources the model actually cited. Never fall back to the full
    // retrieved set, which could imply citations that were not used.
    sources: parsed.citedSources,
    retrievedCount: retrieved.length,
    warnings,
  };
}
