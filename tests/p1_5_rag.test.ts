import { describe, expect, it, vi } from 'vitest';
import {
  ABSTENTION_MESSAGE,
  buildCitationSources,
  isAbstentionAnswer,
  parseCitations,
} from '../src/lib/ai/rag';
import {
  answerProjectQuestion,
  AssistantAuthorizationError,
  type AssistantDependencies,
} from '../src/lib/ai/assistant';
import { createAssistantDependencies } from '../src/lib/documents/runtime';
import type { RetrievedChunk, WorkspaceContext } from '../src/lib/ai/types';

const chunk = (overrides: Partial<RetrievedChunk> = {}): RetrievedChunk => ({
  id: 'chunk-1',
  documentId: 'doc-1',
  documentName: 'Spec.pdf',
  chunkIndex: 0,
  pageNumber: 2,
  content: 'The project risk is vendor lock-in.',
  similarity: 0.87,
  ...overrides,
});

const workspace: WorkspaceContext = {
  projectName: 'ATF',
  projectDescription: 'Task manager',
  projectStatus: 'active',
  tasks: [
    { title: 'Ship RAG', status: 'open', priority: 'high', dueDate: null, subtasks: ['write tests'] },
  ],
};

function buildDeps(overrides: Partial<AssistantDependencies> = {}): AssistantDependencies {
  return {
    verifyProjectOwnership: vi.fn(async () => true),
    verifyDocuments: vi.fn(async (_projectId, ids) => ({
      validDocumentIds: ids,
      invalidDocumentIds: [],
    })),
    embedQuery: vi.fn(async () => [0.1, 0.2, 0.3]),
    retrieveChunks: vi.fn(async () => [chunk()]),
    loadWorkspace: vi.fn(async () => workspace),
    generate: vi.fn(async () => 'The key risk is vendor lock-in [S1].'),
    matchCount: 5,
    threshold: 0.3,
    ...overrides,
  };
}

describe('P1.5 citation helpers', () => {
  it('builds stable source identifiers with citation metadata', () => {
    const sources = buildCitationSources([chunk(), chunk({ id: 'chunk-2', pageNumber: null })]);
    expect(sources.map((s) => s.sourceId)).toEqual(['S1', 'S2']);
    expect(sources[0].pageNumber).toBe(2);
    expect(sources[1].pageNumber).toBeNull();
    expect(sources[0].snippet).toContain('vendor lock-in');
  });

  it('parses, dedupes and removes invalid citations', () => {
    const sources = buildCitationSources([chunk(), chunk({ id: 'chunk-2' })]);
    const parsed = parseCitations('A [S1], B [S1], C [S2], D [S9].', sources);
    expect(parsed.citedSources.map((s) => s.sourceId)).toEqual(['S1', 'S2']);
    expect(parsed.invalidCitationIds).toEqual(['S9']);
    expect(parsed.answer).not.toContain('[S9]');
  });

  it('detects abstention answers', () => {
    expect(isAbstentionAnswer(ABSTENTION_MESSAGE)).toBe(true);
    expect(isAbstentionAnswer('')).toBe(true);
    expect(isAbstentionAnswer('The answer is 42 [S1].')).toBe(false);
  });
});

describe('P1.5 assistant authorisation and grounding', () => {
  it('rejects requests for projects the user does not own', async () => {
    const deps = buildDeps({ verifyProjectOwnership: vi.fn(async () => false) });
    await expect(
      answerProjectQuestion(
        { projectId: 'proj-x', mode: 'documents_only', question: 'hi', documentIds: ['doc-1'] },
        deps
      )
    ).rejects.toBeInstanceOf(AssistantAuthorizationError);
    expect(deps.embedQuery).not.toHaveBeenCalled();
  });

  it('abstains in Documents Only mode when no documents are selected', async () => {
    const deps = buildDeps();
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'hi', documentIds: [] },
      deps
    );
    expect(result.abstained).toBe(true);
    expect(result.sources).toEqual([]);
    expect(deps.embedQuery).not.toHaveBeenCalled();
    expect(deps.generate).not.toHaveBeenCalled();
  });

  it('rejects when a selected document is outside the project/scope', async () => {
    const deps = buildDeps({
      verifyDocuments: vi.fn(async (_projectId, ids) => ({
        validDocumentIds: [ids[0]],
        invalidDocumentIds: [ids[1] || 'other'],
      })),
    });
    await expect(
      answerProjectQuestion(
        {
          projectId: 'proj-1',
          mode: 'documents_only',
          question: 'hi',
          documentIds: ['doc-1', 'doc-2'],
        },
        deps
      )
    ).rejects.toBeInstanceOf(AssistantAuthorizationError);
    expect(deps.embedQuery).not.toHaveBeenCalled();
  });

  it('restricts Documents Only retrieval to the explicit selection', async () => {
    const deps = buildDeps();
    await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(deps.retrieveChunks).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'proj-1', documentIds: ['doc-1'] })
    );
  });

  it('uses the whole project (no document filter) in Project Workspace mode', async () => {
    const deps = buildDeps();
    await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'project_workspace', question: 'risk?' },
      deps
    );
    expect(deps.retrieveChunks).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'proj-1', documentIds: null })
    );
  });

  it('abstains without calling the model when retrieval is empty (Documents Only)', async () => {
    const deps = buildDeps({ retrieveChunks: vi.fn(async () => []) });
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(result.abstained).toBe(true);
    expect(deps.generate).not.toHaveBeenCalled();
  });

  it('can answer from workspace evidence when no documents match', async () => {
    const deps = buildDeps({ retrieveChunks: vi.fn(async () => []) });
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'project_workspace', question: 'what is open?' },
      deps
    );
    expect(result.abstained).toBe(false);
    expect(deps.generate).toHaveBeenCalled();
  });

  it('abstains when retrieval and workspace are both empty', async () => {
    const deps = buildDeps({
      retrieveChunks: vi.fn(async () => []),
      loadWorkspace: vi.fn(async () => ({
        projectName: 'Empty',
        projectDescription: null,
        projectStatus: 'active',
        tasks: [],
      })),
    });
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'project_workspace', question: 'anything?' },
      deps
    );
    expect(result.abstained).toBe(true);
  });

  it('maps cited sources onto the answer', async () => {
    const deps = buildDeps();
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(result.abstained).toBe(false);
    expect(result.sources.map((s) => s.sourceId)).toEqual(['S1']);
    expect(result.sources[0].documentName).toBe('Spec.pdf');
  });

  it('treats model abstention as abstention with no sources', async () => {
    const deps = buildDeps({ generate: vi.fn(async () => ABSTENTION_MESSAGE) });
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(result.abstained).toBe(true);
    expect(result.sources).toEqual([]);
  });

  it('flags fabricated citations and never exposes unmapped source ids', async () => {
    const deps = buildDeps({ generate: vi.fn(async () => 'Claim [S99].') });
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(result.answer).not.toContain('S99');
    expect(result.warnings.join(' ')).toMatch(/did not map/i);
    expect(result.sources).toEqual([]);
  });

  it('never falls back to ungated retrieved sources when the model cites nothing', async () => {
    const deps = buildDeps({ generate: vi.fn(async () => 'An uncited claim.') });
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(result.abstained).toBe(false);
    expect(result.sources).toEqual([]);
    expect(result.warnings.join(' ')).toMatch(/did not include explicit source citations/i);
  });

  it('derives cited snippets and page metadata from the retrieved chunk', async () => {
    const deps = buildDeps();
    const result = await answerProjectQuestion(
      { projectId: 'proj-1', mode: 'documents_only', question: 'risk?', documentIds: ['doc-1'] },
      deps
    );
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({
      documentName: 'Spec.pdf',
      pageNumber: 2,
    });
    expect(result.sources[0].snippet).toContain('vendor lock-in');
  });
});

describe('P1.5 runtime retrieval mapping', () => {
  it('maps RPC rows to citation-ready chunks and scopes by project', async () => {
    const rpc = vi.fn(async () => ({
      data: [
        {
          id: 'chunk-1',
          document_id: 'doc-1',
          document_name: 'Spec.pdf',
          chunk_index: 3,
          page_number: 7,
          content: 'Evidence text',
          similarity: '0.82',
        },
      ],
      error: null,
    }));

    const supabase = { rpc } as unknown as Parameters<typeof createAssistantDependencies>[0];

    const deps = createAssistantDependencies(
      supabase,
      'owner-1',
      {
        embedQuery: async () => [0.1],
        generateAnswer: async () => 'ok',
      } as never
    );

    const chunks = await deps.retrieveChunks({
      projectId: 'proj-1',
      embedding: [0.1, 0.2],
      matchCount: 5,
      threshold: 0.3,
      documentIds: ['doc-1'],
    });

    expect(rpc).toHaveBeenCalledWith(
      'match_document_chunks',
      expect.objectContaining({
        filter_project_id: 'proj-1',
        filter_document_ids: ['doc-1'],
        match_count: 5,
        match_threshold: 0.3,
      })
    );
    expect(chunks[0]).toMatchObject({
      documentId: 'doc-1',
      documentName: 'Spec.pdf',
      chunkIndex: 3,
      pageNumber: 7,
      similarity: 0.82,
    });
  });
});
