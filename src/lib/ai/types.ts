export type RagMode = 'documents_only' | 'project_workspace';

export interface RetrievedChunk {
  id: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  pageNumber: number | null;
  content: string;
  similarity: number;
}

export interface CitationSource {
  sourceId: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  pageNumber: number | null;
  snippet: string;
  similarity: number;
}

export interface WorkspaceTask {
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  subtasks: string[];
}

export interface WorkspaceContext {
  projectName: string;
  projectDescription: string | null;
  projectStatus: string;
  tasks: WorkspaceTask[];
}

export interface RagAnswer {
  answer: string;
  mode: RagMode;
  abstained: boolean;
  sources: CitationSource[];
  retrievedCount: number;
  warnings: string[];
}

export interface AssistantRequestInput {
  projectId: string;
  mode: RagMode;
  question: string;
  documentIds?: string[];
}
