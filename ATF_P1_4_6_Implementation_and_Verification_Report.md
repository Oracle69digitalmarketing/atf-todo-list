# ATF P1.4–P1.6 Implementation and Verification Report

**Date:** 2026-12-07
**Repository:** `atf-todo-list`
**Branch:** `main`
**Scope:** P1.4 (document ingestion + embeddings), P1.5 (RAG retrieval + AI Server Actions), P1.6 (document management + RAG chat UI)
**Working tree state:** Uncommitted. No commits, pushes, deploys, or production DB/Storage changes were made.

---

## 1. Executive summary

P1.4, P1.5, and P1.6 are implemented locally and pass TypeScript, the full Vitest suite (74 tests), a production `next build`, ESLint, and `git diff --check`.

A blocking defect in the P1.3 storage policy was found and corrected in a **new** migration (`0003`), preserving migration history. The migration is written but **NOT APPLIED** to any database. No live Supabase or Gemini call was performed, so runtime integration with real infrastructure is **UNKNOWN / NOT PRODUCTION VERIFIED**.

### Status labels at a glance

| Area | Status | Notes |
| --- | --- | --- |
| P1.4 ingestion/embedding code | IMPLEMENTED | All modules and server actions present |
| P1.4 tests | TESTED | Mocked Gemini/Supabase; 74 total tests pass |
| P1.5 retrieval/RAG code | IMPLEMENTED | Grounding, citations, abstention, authorization |
| P1.5 tests | TESTED | Authorization, isolation, citations, abstention |
| P1.6 UI | IMPLEMENTED | New tab in dashboard; build succeeds |
| P1.3 storage policy defect | FIXED IN CODE | Corrective migration `0003` written |
| Migration `0003` | NOT APPLIED | Intentionally not applied |
| Live Supabase behavior | UNKNOWN | No DB/Storage calls made |
| Live Gemini behavior/model availability | UNKNOWN | No API key or network call used |
| Production verification | NOT APPLIED | Out of scope by instruction |

---

## 2. Constraints honored

- P0 task functionality preserved; existing task handlers and markup retained.
- `src/lib/supabase/middleware.ts` was **not** modified by this work (the working-tree change predates this task).
- P1.3 migration `0002` was **not** rewritten; corrections are additive/versioned in `0003`.
- No secrets committed or printed. `.env.example` only gained commented placeholders.
- No service-role usage for user operations; all user actions use the authenticated Supabase client and `auth.uid()`-scoped queries.
- No `DATABASE_URL` additions to application code; no direct `pg` usage in new modules.
- No TypeScript checks or tests were weakened.
- ESLint config was given `ignores` for build output so lint reflects source (see §10).

---

## 3. P1.3 security finding and corrective migration

### Finding
`0002` created the private-storage policy using `(storage.foldername(name))[1]`, which evaluates to the literal `'projects'`, not the project UUID. The predicate therefore never matched a real project owned by the user, causing every upload to fail closed.

### Correction (`supabase/migrations/0003_p1_4_6_security_corrections.sql`)
- Recreates `"Users can CRUD own project documents storage"` on `storage.objects` with:
  - `[1] = 'projects'`
  - `[2]::uuid` checked against `projects.id` owned by `auth.uid()`
  - `bucket_id = 'documents'`
  - operation-specific `USING`/`WITH CHECK` clauses
- Adds `page_number integer` and `token_count integer not null default 0` to `document_chunks`.
- Adds unique index `documents_project_sha256_unique (project_id, sha256_hash)` for deduplication.
- Replaces `match_document_chunks` with a 5-argument version:
  - `filter_project_id uuid`, `query_embedding vector(768)`, `match_threshold float default 0.3`, `match_count int default 5`, `filter_document_ids uuid[] default null`
  - Returns `document_name`, `chunk_index`, `page_number` in addition to chunk fields.
  - Clamps threshold to `[0,1]` and count to `[1,50]`.
  - Schema-qualified, owner-filtered, and optional document filter.
  - `revoke execute` from `public`/`anon`; `grant execute` to `authenticated` only.

---

## 4. Data model and storage conventions

- `documents` and `document_chunks` are reflected in Drizzle (`src/db/schema.ts`), including a `vector(768)` custom type.
- Storage object path: `projects/{projectId}/documents/{documentId}/{sanitized-file-name}`.
- Status model is constrained in the database to `pending | processing | indexed | failed`.
  - Task-specified names are mapped: `uploaded → pending`, `completed → indexed`.
- Duplicate detection uses SHA-256 over file bytes, scoped to `(project_id, owner_id)` in the pre-check and enforced by `(project_id, sha256_hash)` at the DB level (`23505` mapped to a friendly duplicate response).
- Chunk indices are unique per document; chunks cascade on document/project deletion.

---

## 5. Ingestion pipeline (P1.4)

Files: `src/lib/documents/*`, `src/lib/documents/processor.ts`, `src/actions/documents.ts`.

1. Authenticate and validate project ownership.
2. Validate extension, MIME consistency, size (≤ 10 MB), and empty files.
3. Compute SHA-256; reject duplicates before writing.
4. Upload to the private bucket; insert a `pending` document row. If insert fails, remove the orphaned object (and map unique violations to duplicates).
5. `processDocument` transitions `pending → processing`, extracts text, normalizes, chunks, embeds, persists chunks, then `indexed`. Any failure transitions to `failed` with a sanitized message and never `indexed`.
6. Retry is allowed only from `failed`/`pending`.
7. Delete removes the storage object first and aborts DB deletion if removal fails (chunks cascade).

Extraction:
- PDF via `unpdf` (`mergePages: false`) with real page numbers.
- DOCX via `mammoth` (raw text).
- TXT native UTF-8 with Windows-1252 fallback.
- Page numbers are `null` for formats without reliable pagination (never fabricated).

Chunking:
- ~4 chars/token estimate; defaults 500 tokens / 50 overlap.
- Optional env overrides `DOC_CHUNK_TOKENS`, `DOC_CHUNK_OVERLAP_TOKENS`.
- Overlap is always less than chunk size to guarantee forward progress.

---

## 6. Embeddings

File: `src/lib/ai/gemini.ts`.

- Default embedding model `text-embedding-004`, dimension `768`, matching `vector(768)`.
- `GEMINI_EMBEDDING_MODEL`, `GEMINI_GENERATION_MODEL`, `GEMINI_EMBEDDING_DIMENSION` are environment-configurable.
- Gemini API key is read server-side only and sent via the `x-goog-api-key` header.
- `outputDimensionality` is only sent for models matching `/gemini-embedding/i`.
- Returned vector length is validated against 768; mismatches raise `EmbeddingDimensionError` and fail processing.
- Bounded retries with backoff for 429/5xx and request timeouts; non-retryable 4xx fail fast.
- `vector` values are serialized as PostgREST-safe literals (`[v1,v2,...]`).

> Model availability for `text-embedding-004` at the deployed API version is **UNKNOWN** (no live key). If unavailable, set `GEMINI_EMBEDDING_MODEL`; a dimension mismatch will fail loudly rather than corrupt data.

---

## 7. Retrieval, grounding, and abstention (P1.5)

Files: `src/lib/ai/rag.ts`, `src/lib/ai/assistant.ts`, `src/lib/ai/types.ts`, `src/actions/ai.ts`.

- Project ownership is verified before any embedding or retrieval.
- **Documents Only**: requires a non-empty explicit document selection; every selected document must be owned by the user and `indexed`, otherwise `AssistantAuthorizationError`. Retrieval is filtered to those document IDs.
- **Project Workspace**: searches all owner-scoped, indexed project documents and includes a project/tasks snapshot as secondary evidence.
- Retrieval is executed via `match_document_chunks` with `filter_project_id`; the RPC/table filters are owner-scoped.
- Abstention when there is no usable evidence:
  - Documents Only with no/mismatched retrieval → abstain without calling the generation model.
  - Workspace with no retrieval and no tasks → abstain.
- Prompt treats `<source>` and `<workspace>` blocks as untrusted data (prompt-injection defense).
- Citations use `[S#]`; parsing dedupes and **removes invalid markers**. If the model cites nothing that maps, sources fall back to all retrieved chunks with a warning surfaced in the result.
- Model self-abstention (`ABSTENTION_MESSAGE`) is detected and returns no sources.

---

## 8. UI (P1.6)

Files: `src/components/project-intelligence.tsx`, `src/components/dashboard-client.tsx`.

- Dashboard gained a primary `Tasks` / `Documents & AI` tab toggle; the task view is preserved unchanged behind the `Tasks` tab.
- Responsive layout: column stack on mobile, sidebar column on `md+`.
- Document panel: project selector, upload with validation feedback, document list with status/error, retry (failed/pending) and delete, loading/empty/error states, live-region announcements, accessible labels.
- Chat panel: mode toggle (Documents Only / Project Workspace), document multi-select, question composer (Enter to send), conversation rendering, clickable inline citations with expandable source snippets, abstention banner, and warnings.
- The component receives `initialProjects` from the server-rendered dashboard page.

---

## 9. Verified command results (this session)

| Command | Result |
| --- | --- |
| `./node_modules/.bin/tsc --noEmit` | PASS (no output) |
| `./node_modules/.bin/vitest run` | PASS — 6 files, **74 tests** |
| `npm run build` (`next build`, Turbopack) | PASS — compiled successfully; routes built |
| `npm run lint` | PASS (exit 0) after ignoring `.next`/`node_modules` |
| `git diff --check` | PASS (no whitespace errors) |
| Secret-pattern scan of new code | PASS (no matches for key/service-role patterns) |

Notes:
- Existing baseline was 2 files / 9 tests. New suites add 65 tests across ingestion, embeddings, processing lifecycle, RAG, and server actions.
- `next build` prints a pre-existing warning that the `middleware` file convention is deprecated (not introduced here).
- `next.config.ts` retains the pre-existing `typescript.ignoreBuildErrors: true`; type safety is enforced by the explicit `tsc --noEmit` above.

---

## 10. Test coverage added

- `tests/p1_4_documents.test.ts` — file validation, MIME/extension rules, checksum, normalization, chunking/overlap/pages, status transitions, object paths, vector serialization.
- `tests/p1_4_gemini_processor.test.ts` — embedding dimension validation, retry/non-retry paths, generation parsing, full processing lifecycle, failure/rollback behavior, no fabricated page numbers.
- `tests/p1_5_rag.test.ts` — citation build/parse/dedupe/invalid removal, abstention detection, ownership enforcement, document-scope validation, empty-retrieval behavior, workspace evidence, runtime RPC mapping.
- `tests/p1_6_actions.test.ts` — upload auth/validation, ownership, duplicates, storage errors, orphan cleanup, unique-violation mapping, processing success/failure, retry gating, delete ordering/abort, listing scope.
- `vitest.config.mts` — `@` path alias for server-action tests.

ESLint currently targets JS/MJS/CJS only (pre-existing config). TypeScript correctness is covered by `tsc`. The config was updated solely to ignore build output.

---

## 11. Not verified / not applied

- **Migration `0003` NOT APPLIED.** No `supabase db push`, no linked project changes.
- **No live Supabase DB or Storage calls.** RLS, storage policy behavior, and the RPC are validated only at the code/unit level.
- **No live Gemini API calls.** Model availability, quotas, and real embedding dimensions are unverified.
- **No end-to-end browser test** of upload → processing → chat.
- **No production deploy.**
- No commits or pushes.

---

## 12. Production activation requirements

1. Confirm `pgvector` and the private `documents` bucket exist (from `0002`).
2. Apply `0002` (if not already) and then `0003` to the target project.
3. Set server env: `GEMINI_API_KEY`, and optionally `GEMINI_EMBEDDING_MODEL`, `GEMINI_GENERATION_MODEL`, `GEMINI_EMBEDDING_DIMENSION`, `DOC_CHUNK_TOKENS`, `DOC_CHUNK_OVERLAP_TOKENS`.
4. Confirm the embedding model returns 768 dimensions (or update schema and `expectedDimension` together).
5. Deploy; run a manual smoke test: upload PDF/DOCX/TXT, confirm `indexed`, ask in both modes, confirm citations and abstention.
6. Validate RLS/storage with a second user to confirm cross-project isolation.

---

## 13. Files

### Added
- `src/lib/documents/`: `constants.ts`, `validation.ts`, `checksum.ts`, `normalization.ts`, `chunking.ts`, `status.ts`, `text-extraction.ts`, `path.ts`, `processor.ts`, `vector.ts`, `runtime.ts`
- `src/lib/ai/`: `gemini.ts`, `rag.ts`, `assistant.ts`, `types.ts`
- `src/actions/documents.ts`, `src/actions/ai.ts`
- `src/components/project-intelligence.tsx`
- `supabase/migrations/0003_p1_4_6_security_corrections.sql`
- `tests/p1_4_documents.test.ts`, `tests/p1_4_gemini_processor.test.ts`, `tests/p1_5_rag.test.ts`, `tests/p1_6_actions.test.ts`
- `vitest.config.mts`

### Modified
- `src/components/dashboard-client.tsx` — tab toggle + responsive layout + mount `ProjectIntelligence`
- `src/db/schema.ts` — `documents`, `document_chunks`, `vector(768)`, unique index
- `src/lib/validations.ts` — `documentProjectSchema`, `ragQuerySchema`
- `next.config.ts` — `serverExternalPackages: ['unpdf','mammoth']`, server action body limit `12mb` (retains existing `ignoreBuildErrors`)
- `.env.example` — commented Gemini/chunk variables
- `package.json` — `unpdf`, `mammoth`, `vite`
- `eslint.config.mjs` — ignore build output

### Untouched by this work
- `src/lib/supabase/middleware.ts` (pre-existing working-tree change)
- `supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql`

---

## 14. Known limitations / recommended follow-ups

- Run migration `0003` and perform live RLS/storage/RPC verification with two users.
- Confirm the Gemini embedding model and dimension in the deployed environment.
- Add an integration test against a disposable Supabase instance for the storage policy and RPC.
- Consider a real tokenizer if chunk sizes must be exact; current sizing is a character-based estimate.
- Initiate ingestion asynchronously if document volume grows; processing is currently inline within the upload action.
- Expand ESLint to TypeScript sources (separate, pre-existing gap).
