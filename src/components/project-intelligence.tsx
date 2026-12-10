'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteDocument,
  listDocuments,
  retryDocumentProcessing,
  uploadDocument,
} from '@/actions/documents';
import { askProjectAssistant } from '@/actions/ai';
import { validateDocumentFile } from '@/lib/documents/validation';
import { MAX_FILE_SIZE_BYTES, STALE_PROCESSING_MS } from '@/lib/documents/constants';
import type { DocumentListItem } from '@/actions/documents';
import type { CitationSource, RagAnswer, RagMode } from '@/lib/ai/types';

interface ProjectOption {
  id: string;
  name: string;
  color?: string | null;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  answer?: RagAnswer;
}

const STATUS_STYLES: Record<string, string> = {
  indexed:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  processing: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  pending: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  failed: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
};

function isStaleProcessingDocument(doc: DocumentListItem): boolean {
  if (doc.status !== 'processing') return false;
  if (!doc.processing_started_at) return true;
  const started = new Date(doc.processing_started_at).getTime();
  return Number.isFinite(started) ? Date.now() - started > STALE_PROCESSING_MS : true;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AnswerBody({
  text,
  sources,
  onSelect,
}: {
  text: string;
  sources: CitationSource[];
  onSelect: (sourceId: string) => void;
}) {
  const validIds = new Set(sources.map((source) => source.sourceId));
  const parts = text.split(/(\[S\d+\])/g);

  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
      {parts.map((part, index) => {
        const match = part.match(/^\[(S\d+)\]$/);
        if (match && validIds.has(match[1])) {
          return (
            <button
              key={`${part}-${index}`}
              type="button"
              onClick={() => onSelect(match[1])}
              className="mx-0.5 rounded bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-950 dark:text-indigo-300 dark:hover:bg-indigo-900"
              aria-label={`Show source ${match[1]}`}
            >
              {part}
            </button>
          );
        }
        return <span key={`${part}-${index}`}>{part}</span>;
      })}
    </p>
  );
}

export default function ProjectIntelligence({
  projects,
  initialProjectId,
}: {
  projects: ProjectOption[];
  initialProjectId?: string;
}) {
  const defaultProjectId =
    initialProjectId && projects.some((project) => project.id === initialProjectId)
      ? initialProjectId
      : projects[0]?.id || '';

  const [selectedProjectId, setSelectedProjectId] = useState(defaultProjectId);
  const [documents, setDocuments] = useState<DocumentListItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [busyDocumentId, setBusyDocumentId] = useState<string | null>(null);

  const [mode, setMode] = useState<RagMode>('documents_only');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [expandedSource, setExpandedSource] = useState<string | null>(null);

  const loadDocuments = useCallback(async (projectId: string) => {
    if (!projectId) {
      setDocuments([]);
      return;
    }
    setDocsLoading(true);
    setDocsError(null);
    try {
      const result = await listDocuments(projectId);
      if (result.error) {
        setDocsError(result.error);
        setDocuments([]);
      } else {
        setDocuments(result.documents || []);
      }
    } catch {
      setDocsError('Documents could not be loaded.');
      setDocuments([]);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedDocIds([]);
    setMessages([]);
    setAskError(null);
    void loadDocuments(selectedProjectId);
  }, [selectedProjectId, loadDocuments]);

  useEffect(() => {
    const indexedIds = new Set(
      documents.filter((doc) => doc.status === 'indexed').map((doc) => doc.id)
    );
    setSelectedDocIds((current) => current.filter((id) => indexedIds.has(id)));
  }, [documents]);

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    setUploadMessage(null);
    const file = event.target.files?.[0];
    if (!file) return;
    const validation = validateDocumentFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!validation.valid) {
      setUploadError(validation.error || 'This file cannot be uploaded.');
    }
  };

  const handleUpload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUploading) return;

    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setUploadError('Choose a PDF, DOCX or TXT file to upload.');
      return;
    }

    const validation = validateDocumentFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!validation.valid) {
      setUploadError(validation.error || 'This file cannot be uploaded.');
      return;
    }

    if (!selectedProjectId) {
      setUploadError('Select a project first.');
      return;
    }

    setUploadError(null);
    setUploadMessage(null);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.set('projectId', selectedProjectId);
      formData.set('file', file);

      const result = await uploadDocument(formData);

      if (result.error) {
        setUploadError(result.error);
      } else if (result.success) {
        setUploadMessage(
          `"${file.name}" was processed successfully${
            result.chunkCount ? ` (${result.chunkCount} chunks)` : ''
          }.`
        );
      } else {
        // The file uploaded but processing failed; the document remains for retry.
        setUploadError(
          result.error ||
            'The file was stored but could not be processed. See the document list to retry.'
        );
      }

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      await loadDocuments(selectedProjectId);
    } catch {
      setUploadError('The upload failed unexpectedly. Please retry.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRetry = async (documentId: string) => {
    if (busyDocumentId) return;
    setBusyDocumentId(documentId);
    setUploadError(null);
    setUploadMessage(null);
    try {
      const result = await retryDocumentProcessing(documentId);
      if (result.error) {
        setUploadError(result.error);
      } else {
        setUploadMessage('Document re-processed.');
      }
      await loadDocuments(selectedProjectId);
    } catch {
      setUploadError('The document could not be retried.');
    } finally {
      setBusyDocumentId(null);
    }
  };

  const handleDelete = async (documentId: string, name: string) => {
    if (busyDocumentId) return;
    if (!confirm(`Delete "${name}" and all of its indexed content?`)) return;
    setBusyDocumentId(documentId);
    setUploadError(null);
    try {
      const result = await deleteDocument(documentId);
      if (result.error) {
        setUploadError(result.error);
      } else {
        setSelectedDocIds((current) => current.filter((id) => id !== documentId));
        setUploadMessage('Document deleted.');
      }
      await loadDocuments(selectedProjectId);
    } catch {
      setUploadError('The document could not be deleted.');
    } finally {
      setBusyDocumentId(null);
    }
  };

  const toggleDocumentSelection = (documentId: string) => {
    setSelectedDocIds((current) =>
      current.includes(documentId)
        ? current.filter((id) => id !== documentId)
        : [...current, documentId]
    );
  };

  const indexedDocuments = documents.filter((doc) => doc.status === 'indexed');

  const canAsk =
    !isAsking &&
    Boolean(selectedProjectId) &&
    question.trim().length > 0 &&
    (mode === 'project_workspace' || selectedDocIds.length > 0);

  const handleAsk = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!canAsk) {
      if (mode === 'documents_only' && selectedDocIds.length === 0) {
        setAskError('Select at least one indexed document for Documents Only mode.');
      } else if (!question.trim()) {
        setAskError('Please enter a question.');
      }
      return;
    }

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: question.trim(),
    };

    setMessages((current) => [...current, userMessage]);
    setQuestion('');
    setAskError(null);
    setExpandedSource(null);
    setIsAsking(true);

    try {
      const result = await askProjectAssistant({
        projectId: selectedProjectId,
        mode,
        question: userMessage.content,
        documentIds: mode === 'documents_only' ? selectedDocIds : undefined,
      });

      if (result.error || !result.answer) {
        setAskError(result.error || 'The assistant could not answer.');
        return;
      }

      const answer = result.answer;

      setMessages((current) => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: answer.answer,
          answer,
        },
      ]);
    } catch {
      setAskError('The assistant could not answer right now. Please retry.');
    } finally {
      setIsAsking(false);
    }
  };

  const handleQuestionKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleAsk();
    }
  };

  if (projects.length === 0) {
    return (
      <div className="p-8">
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-8 text-center">
          <p className="text-zinc-600 dark:text-zinc-300 font-medium">No projects yet</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Create a project first, then upload documents to use the AI assistant.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            Documents &amp; AI Assistant
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Upload project documents and ask grounded questions with citations.
          </p>
        </div>
        <div className="w-full sm:w-64">
          <label
            htmlFor="intelligence-project"
            className="block text-xs font-semibold uppercase tracking-wider text-zinc-400"
          >
            Project
          </label>
          <select
            id="intelligence-project"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {(uploadError || uploadMessage) && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-lg border p-3 text-sm ${
            uploadError
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
          }`}
        >
          {uploadError || uploadMessage}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Documents panel */}
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
              Project documents
            </h3>
            <span className="text-xs text-zinc-400">{documents.length} total</span>
          </div>

          <form onSubmit={handleUpload} className="mt-4 space-y-3">
            <label
              htmlFor="document-file"
              className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
            >
              Upload a document
            </label>
            <input
              id="document-file"
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              onChange={handleFileSelected}
              disabled={isUploading}
              className="block w-full cursor-pointer rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
            />
            <p className="text-xs text-zinc-400">
              PDF, DOCX or TXT · up to {formatBytes(MAX_FILE_SIZE_BYTES)}
            </p>
            <button
              type="submit"
              disabled={isUploading}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isUploading ? 'Uploading & indexing…' : 'Upload & index'}
            </button>
          </form>

          <div className="mt-5">
            {docsLoading ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading documents…</p>
            ) : docsError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {docsError}
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 p-6 text-center">
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  No documents in this project yet.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {documents.map((doc) => {
                  const busy = busyDocumentId === doc.id;
                  const canRetry =
                    doc.status === 'failed' ||
                    doc.status === 'pending' ||
                    isStaleProcessingDocument(doc);
                  return (
                    <li
                      key={doc.id}
                      className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {doc.name}
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-400">
                            {formatBytes(doc.file_size)} · {doc.mime_type}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            STATUS_STYLES[doc.status] || STATUS_STYLES.pending
                          }`}
                        >
                          {doc.status}
                        </span>
                      </div>

                      {doc.error_message && (
                        <p className="mt-2 rounded bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                          {doc.error_message}
                        </p>
                      )}

                      <div className="mt-2 flex items-center gap-2">
                        {canRetry && (
                          <button
                            type="button"
                            onClick={() => handleRetry(doc.id)}
                            disabled={busy}
                            className="rounded border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60"
                          >
                            {busy ? 'Retrying…' : 'Retry'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(doc.id, doc.name)}
                          disabled={busy}
                          className="rounded border border-rose-200 dark:border-rose-900 px-2.5 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Assistant panel */}
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
          <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">AI assistant</h3>

          <div
            role="group"
            aria-label="Assistant mode"
            className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 p-1"
          >
            <button
              type="button"
              onClick={() => setMode('documents_only')}
              aria-pressed={mode === 'documents_only'}
              className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'documents_only'
                  ? 'bg-white text-indigo-600 shadow dark:bg-zinc-900 dark:text-indigo-400'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Documents Only
            </button>
            <button
              type="button"
              onClick={() => setMode('project_workspace')}
              aria-pressed={mode === 'project_workspace'}
              className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'project_workspace'
                  ? 'bg-white text-indigo-600 shadow dark:bg-zinc-900 dark:text-indigo-400'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Project Workspace
            </button>
          </div>

          {mode === 'documents_only' ? (
            <div className="mt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Source documents
              </p>
              {indexedDocuments.length === 0 ? (
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Upload and finish indexing at least one document to use this mode.
                </p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {indexedDocuments.map((doc) => (
                    <li key={doc.id}>
                      <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={selectedDocIds.includes(doc.id)}
                          onChange={() => toggleDocumentSelection(doc.id)}
                          className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="truncate">{doc.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
              Answers use all indexed documents in this project plus a snapshot of its tasks.
            </p>
          )}

          <div
            className="mt-4 max-h-80 min-h-[6rem] overflow-y-auto space-y-3 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <p className="text-sm text-zinc-400">
                Ask a question to get a cited answer from your project evidence.
              </p>
            ) : (
              messages.map((message) =>
                message.role === 'user' ? (
                  <div key={message.id} className="flex justify-end">
                    <p className="max-w-[85%] rounded-lg bg-indigo-600 px-3 py-2 text-sm text-white">
                      {message.content}
                    </p>
                  </div>
                ) : (
                  <div key={message.id} className="space-y-2">
                    <AnswerBody
                      text={message.content}
                      sources={message.answer?.sources || []}
                      onSelect={setExpandedSource}
                    />

                    {message.answer?.abstained && (
                      <p className="rounded bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                        Insufficient evidence in the available sources.
                      </p>
                    )}

                    {(message.answer?.warnings || []).map((warning) => (
                      <p
                        key={warning}
                        className="text-xs text-zinc-400"
                      >
                        Note: {warning}
                      </p>
                    ))}

                    {(message.answer?.sources || []).length > 0 && (
                      <ul className="space-y-1.5">
                        {message.answer!.sources.map((source) => {
                          const isOpen = expandedSource === source.sourceId;
                          return (
                            <li key={source.sourceId}>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSource(isOpen ? null : source.sourceId)
                                }
                                aria-expanded={isOpen}
                                className="w-full rounded border border-zinc-200 dark:border-zinc-800 px-2 py-1.5 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800"
                              >
                                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                  [{source.sourceId}]
                                </span>{' '}
                                <span className="text-zinc-700 dark:text-zinc-300">
                                  {source.documentName}
                                </span>
                                {source.pageNumber ? (
                                  <span className="text-zinc-400"> · page {source.pageNumber}</span>
                                ) : null}
                                <span className="text-zinc-400">
                                  {' '}
                                  · {Math.round(source.similarity * 100)}% match
                                </span>
                                {isOpen && (
                                  <span className="mt-1 block whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">
                                    {source.snippet}
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )
              )
            )}
            {isAsking && (
              <p className="text-sm text-zinc-400">Thinking…</p>
            )}
          </div>

          {askError && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {askError}
            </p>
          )}

          <form onSubmit={handleAsk} className="mt-3 space-y-2">
            <label
              htmlFor="assistant-question"
              className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
            >
              Your question
            </label>
            <textarea
              id="assistant-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={handleQuestionKeyDown}
              rows={2}
              maxLength={2000}
              placeholder="What are the key risks documented for this project?"
              className="block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!canAsk}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAsking ? 'Answering…' : 'Ask'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
