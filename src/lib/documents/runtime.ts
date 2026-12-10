import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DOCUMENT_BUCKET,
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSION,
} from './constants';
import type { ProcessorDependencies } from './processor';
import { toVectorLiteral } from './vector';
import {
  createGeminiClientFromEnv,
  GeminiClient,
  resolveEmbeddingDimension,
} from '../ai/gemini';
import type { AssistantDependencies } from '../ai/assistant';
import type { RetrievedChunk, WorkspaceContext } from '../ai/types';

export function getGeminiClient(): GeminiClient {
  return createGeminiClientFromEnv({
    embeddingDimension: resolveEmbeddingDimension(EMBEDDING_DIMENSION),
  });
}

async function embedAll(texts: string[], gemini: GeminiClient): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
    const embeddings = await gemini.embedDocuments(batch, 'RETRIEVAL_DOCUMENT');
    vectors.push(...embeddings);
  }
  return vectors;
}

export function createProcessorDependencies(
  supabase: SupabaseClient,
  ownerId: string
): ProcessorDependencies {
  return {
    fetchFile: async (filePath: string) => {
      const { data, error } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .download(filePath);

      if (error || !data) {
        throw new Error('The stored document could not be downloaded.');
      }

      return new Uint8Array(await data.arrayBuffer());
    },

    extract: async (input) => {
      const { extractDocumentText } = await import('./text-extraction');
      return extractDocumentText(input);
    },

    embed: async (texts: string[]) => {
      const gemini = getGeminiClient();
      return embedAll(texts, gemini);
    },

    replaceChunks: async (documentId, projectId, chunkOwnerId, chunks, embeddings) => {
      const rows = chunks.map((chunk, index) => ({
        document_id: documentId,
        project_id: projectId,
        owner_id: chunkOwnerId,
        chunk_index: chunk.chunkIndex,
        content: chunk.content,
        token_count: chunk.tokenCount,
        page_number: chunk.pageNumber,
        embedding: toVectorLiteral(embeddings[index]),
      }));

      const chunkBatchSize = 100;
      for (let i = 0; i < rows.length; i += chunkBatchSize) {
        const batch = rows.slice(i, i + chunkBatchSize);
        const { error } = await supabase.from('document_chunks').insert(batch);
        if (error) {
          throw new Error(`Failed to persist document chunks: ${error.message}`);
        }
      }
    },

    clearChunks: async (documentId: string) => {
      const { error } = await supabase
        .from('document_chunks')
        .delete()
        .eq('document_id', documentId)
        .eq('owner_id', ownerId);

      if (error) {
        throw new Error(`Failed to clear existing document chunks: ${error.message}`);
      }
    },

    updateStatus: async (documentId, status, errorMessage) => {
      const patch: Record<string, unknown> = {
        status,
        error_message: errorMessage,
        updated_at: new Date().toISOString(),
      };
      if (status === 'processing') {
        patch.processing_started_at = new Date().toISOString();
      }
      if (status === 'indexed' || status === 'failed') {
        patch.processing_lease_id = null;
      }

      const { error } = await supabase
        .from('documents')
        .update(patch)
        .eq('id', documentId)
        .eq('owner_id', ownerId);

      if (error) {
        throw new Error(`Failed to update document status: ${error.message}`);
      }
    },

    expectedDimension: resolveEmbeddingDimension(EMBEDDING_DIMENSION),
  };
}

export function createAssistantDependencies(
  supabase: SupabaseClient,
  ownerId: string,
  gemini?: GeminiClient
): AssistantDependencies {
  const client = gemini || getGeminiClient();

  return {
    verifyProjectOwnership: async (projectId: string) => {
      const { data, error } = await supabase
        .from('projects')
        .select('id')
        .eq('id', projectId)
        .eq('owner_id', ownerId)
        .maybeSingle();

      if (error) {
        throw new Error('Could not verify project ownership.');
      }

      return Boolean(data);
    },

    verifyDocuments: async (projectId: string, documentIds: string[]) => {
      if (documentIds.length === 0) {
        return { validDocumentIds: [], invalidDocumentIds: [] };
      }

      const { data, error } = await supabase
        .from('documents')
        .select('id, status')
        .eq('project_id', projectId)
        .eq('owner_id', ownerId)
        .in('id', documentIds);

      if (error) {
        throw new Error('Could not verify selected documents.');
      }

      const ready = new Set(
        (data || []).filter((row) => row.status === 'indexed').map((row) => row.id as string)
      );
      const validDocumentIds = documentIds.filter((id) => ready.has(id));
      const invalidDocumentIds = documentIds.filter((id) => !ready.has(id));

      return { validDocumentIds, invalidDocumentIds };
    },

    embedQuery: async (question: string) => client.embedQuery(question),

    retrieveChunks: async ({ projectId, embedding, matchCount, threshold, documentIds }) => {
      const { data, error } = await supabase.rpc('match_document_chunks', {
        query_embedding: toVectorLiteral(embedding),
        match_threshold: threshold,
        match_count: matchCount,
        filter_project_id: projectId,
        filter_document_ids: documentIds && documentIds.length > 0 ? documentIds : null,
      });

      if (error) {
        throw new Error(`Document retrieval failed: ${error.message}`);
      }

      return (data || []).map(
        (row: {
          id: string;
          document_id: string;
          document_name: string | null;
          chunk_index: number | null;
          page_number: number | null;
          content: string;
          similarity: number | string;
        }): RetrievedChunk => ({
          id: row.id,
          documentId: row.document_id,
          documentName: row.document_name || 'Untitled document',
          chunkIndex: row.chunk_index ?? 0,
          pageNumber: row.page_number ?? null,
          content: row.content,
          similarity: Number(row.similarity) || 0,
        })
      );
    },

    loadWorkspace: async (projectId: string): Promise<WorkspaceContext> => {
      const { data: project, error: projectError } = await supabase
        .from('projects')
        .select('id, name, description, status')
        .eq('id', projectId)
        .eq('owner_id', ownerId)
        .maybeSingle();

      if (projectError) {
        throw new Error('Could not load project workspace.');
      }

      const { data: tasks, error: tasksError } = await supabase
        .from('tasks')
        .select('title, status, priority, due_date, subtasks(title, is_completed)')
        .eq('project_id', projectId)
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (tasksError) {
        throw new Error('Could not load project tasks.');
      }

      return {
        projectName: (project?.name as string) || 'Project',
        projectDescription: (project?.description as string) || null,
        projectStatus: (project?.status as string) || 'active',
        tasks: (tasks || []).map(
          (task: {
            title: string;
            status: string;
            priority: string;
            due_date: string | null;
            subtasks?: Array<{ title: string; is_completed: boolean }>;
          }) => ({
            title: task.title,
            status: task.status,
            priority: task.priority,
            dueDate: task.due_date,
            subtasks: (task.subtasks || []).map(
              (subtask) =>
                `${subtask.title}${subtask.is_completed ? ' (done)' : ''}`
            ),
          })
        ),
      };
    },

    generate: async ({ systemInstruction, prompt }) =>
      client.generateAnswer({ systemInstruction, prompt }),
  };
}
