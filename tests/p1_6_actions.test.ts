import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
  processDocument: vi.fn(),
  createProcessorDependencies: vi.fn(() => ({})),
}));

vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/documents/processor', () => ({ processDocument: mocks.processDocument }));
vi.mock('@/lib/documents/runtime', () => ({
  createProcessorDependencies: mocks.createProcessorDependencies,
}));

import {
  deleteDocument,
  listDocuments,
  retryDocumentProcessing,
  uploadDocument,
} from '../src/actions/documents';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = 'owner-1';

interface MockConfig {
  user?: { id: string } | null;
  projectOwned?: boolean;
  duplicate?: { id: string; name: string } | null;
  insertError?: { code?: string; message?: string } | null;
  uploadError?: { message: string } | null;
  removeError?: { message: string } | null;
  deleteError?: { message: string } | null;
  retryDocument?: Record<string, unknown> | null;
  deleteTarget?: { id: string; file_path: string } | null;
  listData?: unknown[];
  rateLimit?: { allowed: boolean; remaining: number; retry_after_seconds: number }[] | null;
  rateLimitError?: { message: string } | null;
  claimData?: unknown[] | null;
  claimError?: { message: string } | null;
}

function createSupabaseMock(config: MockConfig = {}) {
  const state: Record<string, unknown> = {};

  const builder = (table: string) => {
    const local: {
      table: string;
      select?: string;
      insertValue?: unknown;
      updateValue?: unknown;
      isDelete?: boolean;
    } = { table };

    const api = {
      select(cols: string) {
        local.select = cols;
        return api;
      },
      eq() {
        return api;
      },
      order() {
        return api;
      },
      insert(value: unknown) {
        local.insertValue = value;
        return api;
      },
      update(value: unknown) {
        local.updateValue = value;
        return api;
      },
      lt() {
        return api;
      },
      is() {
        return api;
      },
      delete() {
        local.isDelete = true;
        return api;
      },
      maybeSingle() {
        if (table === 'projects') {
          return Promise.resolve({
            data: config.projectOwned === false ? null : { id: PROJECT_ID },
            error: null,
          });
        }
        if (local.select === 'id, name') {
          return Promise.resolve({ data: config.duplicate ?? null, error: null });
        }
        if (local.select?.includes('status')) {
          return Promise.resolve({ data: config.retryDocument ?? null, error: null });
        }
        if (local.select?.includes('file_path')) {
          return Promise.resolve({ data: config.deleteTarget ?? null, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
      then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        let result: unknown;
        if (local.insertValue !== undefined) {
          result = { error: config.insertError ?? null };
        } else if (local.updateValue !== undefined) {
          result = {
            data: config.claimData === undefined ? [{ id: 'doc-1' }] : config.claimData,
            error: config.claimError ?? null,
          };
        } else if (local.isDelete) {
          result = { error: config.deleteError ?? null };
        } else {
          result = { data: config.listData ?? [], error: null };
        }
        return Promise.resolve(result).then(onFulfilled, onRejected);
      },
    };
    state[table] = api;
    return api;
  };

  const storageApi = {
    upload: vi.fn(async () => ({ error: config.uploadError ?? null })),
    remove: vi.fn(async () => ({ error: config.removeError ?? null })),
  };

  const client = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: config.user === undefined ? { id: OWNER_ID } : config.user },
        error: null,
      })),
    },
    from: vi.fn((table: string) => builder(table)),
    rpc: vi.fn(async () => ({
      data:
        config.rateLimit === undefined
          ? [{ allowed: true, remaining: 19, retry_after_seconds: 0 }]
          : config.rateLimit,
      error: config.rateLimitError ?? null,
    })),
    storage: {
      from: vi.fn(() => storageApi),
    },
  };

  return { client, state, storageApi };
}

function pdfForm(overrides: { name?: string; type?: string; bytes?: Uint8Array } = {}) {
  const form = new FormData();
  form.set('projectId', PROJECT_ID);
  const bytes = (overrides.bytes ?? new TextEncoder().encode('pdf-bytes')) as BlobPart;
  form.set(
    'file',
    new File([bytes], overrides.name ?? 'report.pdf', {
      type: overrides.type ?? 'application/pdf',
    })
  );
  return form;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.processDocument.mockResolvedValue({ status: 'indexed', chunkCount: 3 });
});

describe('P1.6 document server actions: upload', () => {
  it('rejects unauthenticated uploads', async () => {
    const { client } = createSupabaseMock({ user: null });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result).toEqual({ error: 'Unauthorized' });
    expect(client.storage.from).not.toHaveBeenCalled();
  });

  it('rejects invalid project identifiers', async () => {
    const { client } = createSupabaseMock();
    mocks.createClient.mockResolvedValue(client);

    const form = pdfForm();
    form.set('projectId', 'not-a-uuid');
    const result = await uploadDocument(form);

    expect(result.error).toMatch(/project/i);
    expect(client.storage.from).not.toHaveBeenCalled();
  });

  it('rejects missing files', async () => {
    const { client } = createSupabaseMock();
    mocks.createClient.mockResolvedValue(client);

    const form = new FormData();
    form.set('projectId', PROJECT_ID);
    const result = await uploadDocument(form);

    expect(result.error).toMatch(/no file/i);
  });

  it('rejects unsupported file types before storage', async () => {
    const { client } = createSupabaseMock();
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm({ name: 'evil.exe', type: 'application/octet-stream' }));

    expect(result.error).toMatch(/unsupported/i);
    expect(client.storage.from).not.toHaveBeenCalled();
  });

  it('rejects uploads to projects the user does not own', async () => {
    const { client } = createSupabaseMock({ projectOwned: false });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result.error).toMatch(/not found|does not belong/i);
    expect(client.storage.from).not.toHaveBeenCalled();
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('reports duplicates found before upload', async () => {
    const { client } = createSupabaseMock({ duplicate: { id: 'existing', name: 'old.pdf' } });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result.duplicate).toBe(true);
    expect(result.error).toContain('old.pdf');
    expect(client.storage.from).not.toHaveBeenCalled();
  });

  it('returns a friendly error when storage upload fails', async () => {
    const { client } = createSupabaseMock({ uploadError: { message: 'bucket not found' } });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result.error).toMatch(/storage is not configured/i);
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('removes the orphaned object when the database insert fails', async () => {
    const { client, storageApi } = createSupabaseMock({ insertError: { message: 'db down' } });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(storageApi.remove).toHaveBeenCalledTimes(1);
    expect(result.error).toMatch(/record could not be created/i);
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('maps a unique-violation insert to a duplicate response and cleans up', async () => {
    const { client, storageApi } = createSupabaseMock({ insertError: { code: '23505', message: 'duplicate' } });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(storageApi.remove).toHaveBeenCalledTimes(1);
    expect(result.duplicate).toBe(true);
  });

  it('processes a successfully stored document and reports indexed status', async () => {
    const { client } = createSupabaseMock();
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result).toEqual({
      success: true,
      documentId: expect.any(String),
      status: 'indexed',
      chunkCount: 3,
    });
    expect(mocks.processDocument).toHaveBeenCalledTimes(1);
    const record = mocks.processDocument.mock.calls[0][0];
    expect(record).toMatchObject({ ownerId: OWNER_ID, projectId: PROJECT_ID, status: 'pending' });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/dashboard');
  });

  it('surfaces processing failure without claiming success', async () => {
    const { client } = createSupabaseMock();
    mocks.createClient.mockResolvedValue(client);
    mocks.processDocument.mockResolvedValue({ status: 'failed', error: 'extract failed', chunkCount: 0 });

    const result = await uploadDocument(pdfForm());

    expect(result.success).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.error).toBe('extract failed');
  });

  it('enforces the per-user upload rate limit before storage', async () => {
    const { client } = createSupabaseMock({
      rateLimit: [{ allowed: false, remaining: 0, retry_after_seconds: 120 }],
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result.error).toMatch(/too many uploads/i);
    expect(client.storage.from).not.toHaveBeenCalled();
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('fails closed when the rate limiter is unavailable', async () => {
    const { client } = createSupabaseMock({ rateLimitError: { message: 'rpc missing' } });
    mocks.createClient.mockResolvedValue(client);

    const result = await uploadDocument(pdfForm());

    expect(result.error).toMatch(/rate limiting is unavailable/i);
    expect(client.storage.from).not.toHaveBeenCalled();
  });
});

describe('P1.6 document server actions: retry and delete', () => {
  const baseDocument = {
    id: 'doc-1',
    project_id: PROJECT_ID,
    name: 'report.pdf',
    file_path: `projects/${PROJECT_ID}/documents/doc-1/report.pdf`,
    mime_type: 'application/pdf',
    file_size: 100,
  };

  it('only retries failed or pending documents', async () => {
    const { client } = createSupabaseMock({
      retryDocument: { ...baseDocument, status: 'indexed' },
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await retryDocumentProcessing('doc-1');

    expect(result.error).toMatch(/only failed/i);
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('retries a failed document', async () => {
    const { client } = createSupabaseMock({
      retryDocument: { ...baseDocument, status: 'failed' },
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await retryDocumentProcessing('doc-1');

    expect(result).toMatchObject({ success: true, status: 'indexed', chunkCount: 3 });
    expect(mocks.processDocument).toHaveBeenCalledTimes(1);
  });

  it('does not retry an active processing document', async () => {
    const { client } = createSupabaseMock({
      retryDocument: {
        ...baseDocument,
        status: 'processing',
        processing_started_at: new Date().toISOString(),
      },
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await retryDocumentProcessing('doc-1');

    expect(result.error).toMatch(/stale/i);
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('recovers a stale processing document', async () => {
    const stale = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { client } = createSupabaseMock({
      retryDocument: {
        ...baseDocument,
        status: 'processing',
        processing_started_at: stale,
      },
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await retryDocumentProcessing('doc-1');

    expect(result).toMatchObject({ success: true, status: 'indexed', chunkCount: 3 });
    expect(mocks.processDocument).toHaveBeenCalledTimes(1);
  });

  it('rejects a concurrent retry when the atomic claim loses the race', async () => {
    const { client } = createSupabaseMock({
      retryDocument: { ...baseDocument, status: 'failed' },
      claimData: [],
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await retryDocumentProcessing('doc-1');

    expect(result.error).toMatch(/already being processed/i);
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('surfaces a claim error without processing', async () => {
    const { client } = createSupabaseMock({
      retryDocument: { ...baseDocument, status: 'failed' },
      claimError: { message: 'db down' },
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await retryDocumentProcessing('doc-1');

    expect(result.error).toMatch(/could not be claimed/i);
    expect(mocks.processDocument).not.toHaveBeenCalled();
  });

  it('does not delete when the stored object cannot be removed', async () => {
    const { client } = createSupabaseMock({
      deleteTarget: baseDocument,
      removeError: { message: 'storage down' },
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await deleteDocument('doc-1');

    expect(result.error).toMatch(/was not deleted/i);
    const fromCalls = client.from.mock.calls.map((c) => c[0]);
    expect(fromCalls.filter((t) => t === 'documents')).toHaveLength(1);
  });

  it('deletes the object and the record on success', async () => {
    const { client, storageApi } = createSupabaseMock({ deleteTarget: baseDocument });
    mocks.createClient.mockResolvedValue(client);

    const result = await deleteDocument('doc-1');

    expect(result.success).toBe(true);
    expect(storageApi.remove).toHaveBeenCalledWith([baseDocument.file_path]);
  });

  it('refuses to delete documents not owned by the user', async () => {
    const { client } = createSupabaseMock({ deleteTarget: null });
    mocks.createClient.mockResolvedValue(client);

    const result = await deleteDocument('foreign-doc');

    expect(result.error).toMatch(/not found|does not belong/i);
    expect(client.storage.from).not.toHaveBeenCalled();
  });
});

describe('P1.6 document server actions: list', () => {
  it('returns documents scoped to the authenticated owner', async () => {
    const { client } = createSupabaseMock({
      listData: [{ id: 'doc-1', project_id: PROJECT_ID, status: 'indexed' }],
    });
    mocks.createClient.mockResolvedValue(client);

    const result = await listDocuments(PROJECT_ID);

    expect(result.documents).toHaveLength(1);
    expect(result.error).toBeUndefined();
  });

  it('rejects listing for projects the user does not own', async () => {
    const { client } = createSupabaseMock({ projectOwned: false });
    mocks.createClient.mockResolvedValue(client);

    const result = await listDocuments(PROJECT_ID);

    expect(result.error).toMatch(/not found|does not belong/i);
  });
});
