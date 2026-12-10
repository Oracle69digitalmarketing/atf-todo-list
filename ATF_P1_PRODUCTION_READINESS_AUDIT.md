# ATF Universal Task Manager — P1 Production Readiness Audit

**Document Type:** Independent, read-only production-readiness audit
**Scope:** P1.4 (Document Intelligence), P1.5 (RAG Assistant), P1.6 (Frontend Integration)
**Repository:** `atf-todo-list`
**Branch / SHA:** `main` / `7809d5d`
**Audit Date:** December 7, 2026
**Mode:** READ-ONLY. No migrations applied, no SQL executed against a live database, no deployment, no commit, no push, no package installs, no application source edits.

---

## Classification Legend

| Label | Meaning |
|---|---|
| **VERIFIED** | Confirmed directly from source, configuration, or a successful local command. |
| **PASS** | Reviewed and meets the production-readiness requirement based on static evidence. |
| **FAIL** | A defect or configuration that will break or is unsafe in production. |
| **WARNING** | Not necessarily blocking, but a hardening/operational/compliance gap. |
| **NOT TESTED** | Behavior depends on a live environment that was not available to this audit. |
| **UNKNOWN** | Evidence is insufficient; must not be treated as a pass. |

---

## A. Executive Summary

The P1 codebase is structurally complete and locally green: TypeScript, lint, production build, and all 74 mocked tests pass. The data model, ownership FKs, private storage path policy, ingestion lifecycle, citation parser, UI integration, and P0 regression surface are well designed and largely satisfy the written specification.

However, the implementation is **not production-ready as committed/configured**, for two independent, deterministic reasons:

1. **Both default Gemini models are retired.** `text-embedding-004` was shut down on 2026-01-14 and `gemini-2.0-flash` on 2026-06-01. With current defaults, every ingestion call fails at the embedding step and every chat call fails at generation. The 74 tests pass because the Gemini client is fully mocked.
2. **The retrieval RPC cannot resolve the pgvector distance operator on Supabase.** Migration `0002` installs pgvector into the `extensions` schema, but `0003` defines `match_document_chunks` with `set search_path = public`. At runtime PostgreSQL will not see `extensions.<=>`, so retrieval fails with `operator does not exist: extensions.vector <=> extensions.vector`. This requires a **new** corrective migration (do not rewrite `0003`).

Additionally, no migration has been applied or verified against a live Supabase project in this audit, live RLS/Storage behavior is unverified, and the ingestion path can leave documents permanently stuck in `processing` after a serverless timeout. These are activation blockers, not code-review failures.

**Local checks (all pass):** `tsc` exit 0, `vitest` 6 files / 74 tests, `next build` exit 0, `eslint` exit 0, `git diff --check` exit 0.

---

## B. Decision

# NO-GO

Production activation must not proceed until the critical blockers in Section L are resolved and verified in staging.

**NO-GO drivers**

- Retired default embedding model (ingestion cannot succeed).
- Retired default generation model (RAG chat cannot succeed).
- RPC `search_path` bug (retrieval cannot execute against a standard Supabase pgvector install).
- P1 migrations `0002`/`0003` are untracked and have never been applied or verified.
- No live verification of RLS, Storage policy enforcement, cross-account isolation, or RPC execution.

**A GO is realistic after:** a corrective `0004` migration, verified current Gemini model overrides, staging verification of migrations/RLS/Storage/RPC, a stuck-processing remediation, and a clean re-run of the checks plus a live two-account end-to-end test.

---

## C. Migration Review

### Files reviewed (exact)

| File | Tracked? | Role |
|---|---|---|
| `supabase/migrations/0001_initial.sql` | Yes | P0 tables, composite FKs, RLS policies, anon revokes, `update_updated_at_column()`, `handle_new_user`. |
| `supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql` | **No (untracked)** | pgvector, `documents`, `document_chunks`, RLS, private bucket, storage policy, 4-arg RPC. |
| `supabase/migrations/0003_p1_4_6_security_corrections.sql` | **No (untracked)** | Storage-policy repair, `page_number`/`token_count`, dedup unique index, 5-arg RPC. |

### Ordering and dependencies — PASS

- `0002` depends on `profiles`, `projects`, `projects_id_owner_id_unique`, and `update_updated_at_column()` from `0001`; all are present.
- `0003` depends on `documents`/`document_chunks` and the 4-arg RPC from `0002`; both are present.
- Apply order must be `0001 → 0002 → 0003`. Do not apply `0003` alone.

### Migration safety — WARNING

- `0002` line 6: `create extension if not exists vector schema extensions;` followed by an unqualified fallback (line 8). On Supabase the `extensions` schema exists, so pgvector lands in `extensions`; the fallback is a no-op. This choice is the root cause of the RPC blocker in Section E.
- `0003` uses `add column if not exists`, `create unique index if not exists`, and `drop function if exists` — safe to re-run in normal cases.
- **`0001` is not a safe blind re-run in production.** It uses `drop policy`/`create policy` for P0 tables. Re-running it could overwrite any hardened live P0 policies. Mark `0001` (and `0002`) as already applied, or verify before running.
- **`0003` unique index can fail on legacy data.** `documents_project_sha256_unique (project_id, sha256_hash)` creation aborts if duplicate hashes already exist. Pre-check required before applying.
- Migration execution against a real PostgreSQL/Supabase instance was **NOT TESTED**.

### P0 object preservation — PASS (static)

`0002`/`0003` do not drop or alter P0 tables, policies, or grants beyond adding P1 objects. The only policy drop/recreate in `0003` targets the P1 storage policy and replaces it with a stricter version.

---

## D. Database and Vector Architecture

| Requirement | Finding | Classification |
|---|---|---|
| `documents` schema and types | Columns match spec, except `chunk_count` was not added (`0002:11-25`). | WARNING |
| `documents` ownership | Composite FK `(project_id, owner_id) → projects(id, owner_id)` plus `auth.uid() = owner_id` RLS. | PASS |
| `document_chunks` schema | Includes `document_id`, `project_id`, `owner_id`, `content`, `embedding vector(768)`, `chunk_index`. | PASS |
| Chunk → document FK | `document_id references documents(id) on delete cascade`. | PASS |
| Chunk → project ownership | Composite FK `(project_id, owner_id) → projects(id, owner_id)`. | PASS |
| Chunk/document consistency | **No constraint ties `document_id` to the same `project_id`/`owner_id`.** A user could insert a chunk referencing another user's `document_id` (direct PostgREST), causing integrity/DoS issues. Retrieval joins on `d.owner_id = dc.owner_id` and project filters, so no data disclosure. | WARNING |
| Embedding dimension | `vector(768)` consistent with `EMBEDDING_DIMENSION = 768` (`src/lib/documents/constants.ts:5`). `text-embedding-004` is documented at 768 (but retired). `gemini-embedding-001` supports 768 via `outputDimensionality`. | PASS (with model override) |
| HNSW index metric | `vector_cosine_ops` (`0002:52-54`) matches cosine `<=>` retrieval. | PASS |
| HNSW / extension schema | Extension is installed into `extensions`; index creation may require the migration session to resolve `vector`/`vector_cosine_ops`. Live migration outcome not observed. | UNKNOWN |
| Index coverage | Owner/project/document/status indexes exist. No composite `(project_id, owner_id, created_at)` for list ordering. Acceptable at current scale. | WARNING (performance) |
| Dedup constraint | Unique `(project_id, sha256_hash)` added in `0003:58-59`; also pre-checked in app. | PASS |
| Status constraint | `pending|processing|indexed|failed` check constraint in `0002`. | PASS |
| `chunk_count` persistence | Spec lists `chunk_count` on `documents`; not present. Count is returned by processing result but not persisted. | WARNING |

---

## E. RPC Security and Correctness

Function: `public.match_document_chunks` (`0003:71-117`).

| Check | Finding | Classification |
|---|---|---|
| Signature/parameter order | `(vector(768), float, int, uuid, uuid[] default null)` matches the TypeScript caller. | PASS |
| Return shape | Returns `id, document_id, document_name, chunk_index, page_number, content, similarity` — sufficient for citations. | PASS |
| Authentication | `SECURITY DEFINER` + `auth.uid()` filter; `execute` revoked from `public`/`anon`, granted to `authenticated` (`0003:119-121`). | PASS |
| Project/owner scoping | Filters `dc.owner_id = auth.uid()`, `dc.project_id = filter_project_id`, and joined `d.owner_id`/`d.project_id`. No client-supplied owner. | PASS |
| Optional document scoping | `filter_document_ids` narrows within the already owner/project-scoped set. | PASS |
| Bounded inputs | Threshold clamped to `[0,1]`; count clamped to `[1,50]` (`0003:92-93`). Array length itself is not DB-bounded (app caps at 25). | PASS (minor WARNING) |
| Similarity metric | `1 - (embedding <=> query_embedding)`; consistent with cosine/HNSW. | PASS |
| **Safe `search_path` / operator resolution** | **`security definer set search_path = public` (`0003:88-89`). pgvector is installed in `extensions` (`0002:6`), so `<=>` cannot resolve. Retrieval fails with `operator does not exist: extensions.vector <=> extensions.vector`. The header comment “schema-qualified references” is true for tables but not for the operator.** | **FAIL (critical)** |
| `SECURITY DEFINER` necessity | Owner-scoped RLS already enforces access; `INVOKER` is sufficient. If `DEFINER` is kept, use `search_path = ''` and fully qualify the operator and types. `public`-first `search_path` also carries a mutable-schema shadowing risk. | WARNING |
| Function owner / effective grants | Live `pg_proc.proowner`, `proacl`, and extension namespace not introspectable. | UNKNOWN |
| 4-arg → 5-arg migration | `0003` drops the 4-arg overload. If `0003` is not applied, the app's 5-arg call fails (“function not found”); if applied, the 5-arg call hits the `search_path` failure. | FAIL (activation ordering) |
| Cross-account leakage | Filters prevent leakage **if the function executes**. Because it likely will not execute, confidentiality is not the risk; availability is. | PASS (by filters) / FAIL (execution) |
| SQL injection | `RETURNS TABLE` + parameterized query; no dynamic SQL. | PASS |

**Required remediation:** add a new migration `0004` that recreates the function with a safe `search_path` and schema-qualified operator/types, e.g.:

```sql
create or replace function public.match_document_chunks(
  query_embedding extensions.vector(768),
  match_threshold float,
  match_count int,
  filter_project_id uuid,
  filter_document_ids uuid[] default null
)
returns table (/* same columns */)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  select dc.id, dc.document_id, d.name, dc.chunk_index, dc.page_number, dc.content,
         1 - (dc.embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id and d.owner_id = dc.owner_id
  where dc.owner_id = auth.uid()
    and dc.project_id = filter_project_id
    /* ...same filters... */
  order by dc.embedding OPERATOR(extensions.<=>) query_embedding asc
  limit least(greatest(coalesce(match_count, 10), 1), 50);
end;
$$;
```

Also update the `drop`/`grant` signatures to `extensions.vector(768)` if the extension is not in `public`. Validate the exact operator-qualification syntax against the target PostgreSQL version before applying. Do not rewrite `0003`.

---

## F. RLS and Storage

### Row Level Security

| Check | Finding | Classification |
|---|---|---|
| RLS enabled | `documents` and `document_chunks` enabled (`0002:57-58`). | PASS |
| Owner-only access | `for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id)` on both tables. | PASS |
| INSERT/UPDATE ownership enforcement | `WITH CHECK` prevents assigning a foreign `owner_id`; composite FK prevents pairing with a foreign project. | PASS |
| Ownership reassignment | Blocked by `WITH CHECK`. | PASS |
| Unauthenticated access | No anon policies; RPC execute revoked from anon. `auth.uid()` is null for anon, so policies deny. | PASS |
| Chunk parent consistency | As in Section D: chunk RLS is owner-based, not parent-document-based. | WARNING |
| P0 tables | `0001` policies unchanged by this audit; already committed. | PASS (static) |
| **Live enforcement** | **Not exercised against a live project.** | **NOT TESTED** |

### Storage

| Check | Finding | Classification |
|---|---|---|
| Bucket | `project-documents`, `public = false`, 10 MB limit, MIME allowlist (`0002:81-95`). | PASS |
| Path structure | App writes `projects/{projectId}/documents/{documentId}/{name}`; policy checks segment `[1]='projects'` and segment `[2]=projectId` (`0003:25-38`). | PASS |
| Prior defect | `0002:100-112` checked segment `[1]` against project UUIDs, which could never match (`[1]` is `'projects'`) — uploads failed closed. `0003` repairs this. | PASS (after 0003) |
| Ownership check | Segment `[2] ∈ projects owned by auth.uid()`, plus `auth.role() = 'authenticated'`. | PASS |
| SELECT/INSERT/DELETE | Single `for all` policy with `USING` + `WITH CHECK`. | PASS |
| Document-ID segment | Segment `[3]` (`documents`) is not validated; uploading any object under an owned project is allowed. | WARNING (minor) |
| MIME consistency | Bucket allows `text/markdown`, but app validation supports only `pdf/docx/txt`; markdown is not reachable via UI. | WARNING (minor) |
| Public read | None. No public URL policy. | PASS |
| Service-role dependency | No service-role usage found in application code; normal operations use the user-scoped Supabase client. | PASS (static) |
| **Live policy behavior** | **Not exercised.** | **NOT TESTED** |

---

## G. Ingestion Pipeline

Reviewed: `src/actions/documents.ts`, `src/lib/documents/{processor,text-extraction,chunking,normalization,path,checksum,vector,status,validation,runtime}.ts`, `src/db/schema.ts`.

| Requirement | Finding | Classification |
|---|---|---|
| Authentication/ownership | `uploadDocument`, `retryDocumentProcessing`, `deleteDocument`, `listDocuments` all call `getUser` and scope by `owner_id`; upload verifies project ownership. | PASS |
| Validation | Zod + file type/size checks; filename/path normalization. | PASS |
| Duplicate handling | SHA-256 computed before upload; pre-check per `(owner_id, project_id, sha256_hash)` plus DB unique index. | PASS |
| Storage path safety | `buildDocumentObjectPath` normalizes; path uses project/document UUIDs. | PASS |
| Upload → DB → process ordering | Upload, insert row, clear prior chunks, extract, chunk, embed, persist, status update. Failure after upload removes the object. | PASS |
| Failure handling | Extraction/Gemini errors set `failed` with a sanitized message; partial chunk writes are cleared on failure. | PASS |
| Embedding batch bounds | `BATCH_SIZE = 16`; retries are bounded. | PASS |
| Wrong dimension | Rejected before persistence. | PASS |
| Retry | Allowed for `failed`/`pending`; clears prior chunks; unique `(document_id, chunk_index)` prevents duplicates. | PASS |
| Concurrent retry | Two retries can interleave clears/writes; no duplicate rows due to unique index, but one may fail. | WARNING |
| Deletion | Storage-first, then DB; avoids orphan objects but can leave a dangling DB row if the delete fails. | WARNING |
| **Stuck `processing` after timeout/crash** | Processing runs inline in the upload server action. A serverless timeout leaves status `processing`; the retry guard only permits `failed`/`pending` (`src/actions/documents.ts:277`), so the document is unrecoverable via UI without a manual DB fix. | **WARNING (high)** |
| Inline processing latency | Files up to 10 MB can exceed the platform function timeout; extraction + many Gemini batches can be slow. | WARNING |
| Orphan storage object | If post-insert cleanup `remove` fails, an object remains with no DB row; no reconciliation job. | WARNING |
| `chunk_count` | Not persisted on `documents` (spec gap). | WARNING |
| Extracted-text size cap | No cap on extracted characters/chunks; a large text-like file can cause thousands of chunks and many API calls. | WARNING |
| Rate limiting / quota | No per-user upload or AI query rate limit despite spec §7. Authenticated users can drive unbounded Gemini cost. | WARNING (significant) |
| `pg` Drizzle pool | `src/db/index.ts` is imported nowhere in `src`; not a runtime dependency. | PASS (informational) |

---

## H. Gemini Integration

Reviewed: `src/lib/ai/gemini.ts`, `src/lib/documents/runtime.ts`, `.env.example`.

| Check | Finding | Classification |
|---|---|---|
| API key server-side only | Read from env; no `NEXT_PUBLIC_` exposure; client components import no AI modules. | PASS |
| Default embedding model | `text-embedding-004` (`gemini.ts:81`). **Retired/shut down 2026-01-14.** | **FAIL (critical)** |
| Default generation model | `gemini-2.0-flash` (`gemini.ts:82`). **Retired/shut down 2026-06-01.** | **FAIL (critical)** |
| Dimension contract | `EMBEDDING_DIMENSION = 768`; runtime forces 768 (`runtime.ts:15,106`); DB is `vector(768)`. | PASS |
| `outputDimensionality` | Sent only for `/gemini-embedding/i` (`gemini.ts:55,184`); correct for `gemini-embedding-001` at 768. | PASS |
| `taskType` | `RETRIEVAL_DOCUMENT` for docs, `RETRIEVAL_QUERY` for questions. `gemini-embedding-2` does not support `task_type`, so that model would break the always-sent field. | WARNING |
| Batch endpoint | `/models/{model}:batchEmbedContents` with `{requests:[...]}`. | PASS |
| Generation request | `generateContent` with `systemInstruction` + `contents`. | PASS |
| Retries/errors | Bounded retries on 429/5xx; typed errors surfaced to user. | PASS |
| Env overrides | `GEMINI_EMBEDDING_MODEL` / `GEMINI_GENERATION_MODEL` supported, but **defaults remain retired**. `GEMINI_EMBEDDING_DIMENSION` is documented in `.env.example:20` yet effectively ignored because runtime passes the 768 constant. | WARNING |
| `.env.example` | Documents retired defaults (`text-embedding-004`, `gemini-2.0-flash`); no `GEMINI_API_BASE_URL` entry. | WARNING |
| Normalization | No L2 normalization before storage; cosine is scale-invariant so retrieval quality is largely unaffected; Google recommends normalization for `gemini-embedding-001` at reduced dimensions. | WARNING (low) |
| Live model availability | Not called. | NOT TESTED |

**Required action:** set `GEMINI_EMBEDDING_MODEL=gemini-embedding-001` and a currently supported generation model (e.g. the published `gemini-3.6-flash` replacement) in the deployment environment, confirm availability/quota with a live call, and update `.env.example` defaults. Align `GEMINI_EMBEDDING_DIMENSION` handling if the env var is to remain documented.

---

## I. RAG and Citations

Reviewed: `src/actions/ai.ts`, `src/lib/ai/{assistant,rag,types}.ts`.

| Requirement | Finding | Classification |
|---|---|---|
| Documents Only mode | Requires at least one selected document; retrieval RPC is scoped to `project_id` + optional `document_ids`. | PASS |
| No unrelated documents | Retrieval filtered by owner + project; document list comes from owner-scoped `documents`. | PASS |
| Workspace mode | Retrieves project-owned chunks plus owner/project-scoped tasks and project snapshot. | PASS |
| Cross-project isolation | Application and RPC filters both enforce project/owner. | PASS (static) |
| Abstention | Empty retrieval → abstention; model “cannot answer” detection → abstention (`rag.ts:160`). | PASS |
| Citations map to retrieved chunks | `parseCitations` only accepts `S#` tags that exist in retrieved sources; invalid tags removed. | PASS |
| Fabricated source names | Out-of-range tags are dropped; sources rendered from retrieved metadata. | PASS |
| Page references | Emitted only when `page_number` is present. | PASS |
| Workspace-only retrieval status | RPC does not filter `d.status = 'indexed'`; failed/pending documents normally have no chunks, so impact is low. | WARNING |
| Empty context safe | Empty sources produce abstention, not a hallucinated answer. | PASS |
| Model/API error handling | Errors map to user-facing failure states, not fabricated answers. | PASS |
| **Source fallback behavior** | If the model returns an answer with **no valid citations**, the assistant falls back to returning **all retrieved chunks** as `sources` (`assistant.ts:198-203`). This can imply citations the model did not actually use. | WARNING |
| Prompt injection | System prompt treats `<source>`/`<workspace>` as untrusted data and forbids invented citations; no output-side enforcement beyond citation parsing. | PASS (with residual WARNING) |
| Rate limiting | None. | WARNING |
| **Live retrieval** | Blocked by the RPC `search_path` bug; not executed. | **NOT TESTED / FAIL (RPC)** |

---

## J. Frontend and P0 Regression

Reviewed: `src/components/project-intelligence.tsx`, `src/components/dashboard-client.tsx`, `src/app/dashboard/page.tsx`, `src/lib/validations.ts`.

| Requirement | Finding | Classification |
|---|---|---|
| Tasks remain available | Existing tab retained; task actions/routes untouched. | PASS |
| Documents & AI tab | Added tab renders `ProjectIntelligence` with initial projects/selection. | PASS |
| Upload | Uses the `uploadDocument` server action; button reflects upload/indexing. | PASS |
| States after upload | Status message + document list refresh (page/server data refresh). | PASS |
| Retry/delete | Wired to `retryDocumentProcessing` / `deleteDocument`; delete uses `confirm()` (functional, minimal UX). | PASS |
| Chat modes | UI sends distinct `documents_only` vs `project_workspace` modes and requires document selection for Documents Only. | PASS |
| Citations | Clickable; guarded against unknown source IDs. | PASS |
| Loading/empty/error | Present for upload, list, and chat. | PASS |
| Mobile responsiveness | Responsive classes (`flex-col md:flex-row`, full-width panels); not browser-verified. | PASS (static) / UNKNOWN (visual) |
| Inert decorative controls | None found. | PASS |
| P0 regression surface | Only `dashboard-client.tsx` changed behaviorally (tab + responsive layout + mount). Auth, projects, tasks, routes unchanged. | PASS |
| Build/type safety | `tsc` and `next build` pass. | PASS |

Note: verdicts here are static/behavioral review; no browser E2E or device testing was performed.

---

## K. Test Results (exact commands and outputs)

All commands were run from `/home/oracle69/projects/atf-todo-list`. Full logs: `/tmp/opencode/audit/{tsc,vitest,build,lint,diffcheck}.log`.

| Command | Result | Exit |
|---|---|---|
| `npx tsc --noEmit` | No diagnostics. | `0` |
| `npx vitest run` | `Test Files 6 passed (6)`, `Tests 74 passed (74)`, `Duration 4.80s`. | `0` |
| `npm run build` | Next.js 16.5.0 (Turbopack), `✓ Compiled successfully in 3.5s`; routes `/`, `/_not-found`, `/dashboard`, `/login`, `/signup`; `BUILD_EXIT:0`. Note: build reports “Skipping validation of types” because `typescript.ignoreBuildErrors` is set; the explicit `tsc` step covers it. Build used the existing `.env.local` (contents not printed). | `0` |
| `npm run lint` | `eslint` completed with no reported errors. | `0` |
| `git diff --check` | No whitespace/conflict errors. | `0` |

**Test-suite nature (important):** the P1 tests are fully mocked — `@/lib/supabase/server`, `next/cache`, the processor, and the Gemini runtime are mocked, and `fetchImpl` is injected. There are no live DB, Storage, network, or Gemini calls. Therefore the green suite **cannot detect** the retired-model defaults or the RPC `search_path` failure. P0's 9 tests plus P1's 65 tests account for the 74 total.

**CI gap:** `.github/workflows/ci.yml` runs `npm install`, `npx tsc --noEmit`, and `npm run build` only — no `npm test`/Vitest, no lint. `package-lock.json` is untracked, so installs are not reproducible, and `npm install` (not `npm ci`) can resolve different versions over time. CI uses placeholder Supabase env only.

---

## L. Critical Blockers

| # | Blocker | Evidence | Classification |
|---|---|---|---|
| 1 | Default embedding model retired (2026-01-14). Ingestion cannot embed. | `src/lib/ai/gemini.ts:81`, `.env.example:18` | **FAIL** |
| 2 | Default generation model retired (2026-06-01). RAG chat cannot generate. | `src/lib/ai/gemini.ts:82`, `.env.example:19` | **FAIL** |
| 3 | RPC `search_path = public` cannot resolve `extensions.<=>`; retrieval errors. Needs new `0004` (do not rewrite `0003`). | `0002:6,128`, `0003:88-89,103,113-114` | **FAIL** |
| 4 | Migrations `0002`/`0003` are untracked and never applied/verified; `0003` without `0002` breaks, and `0002` without `0003` has the broken storage policy. | `git status`, migration contents | **NOT TESTED** |
| 5 | No live verification of RLS, Storage policy, cross-account isolation, or RPC execution. | No live access in audit | **NOT TESTED** |
| 6 | Ingestion can leave documents permanently `processing` after a timeout; retry guard excludes `processing`. | `src/lib/documents/processor.ts:75-87`, `src/actions/documents.ts:277` | WARNING (high) |

Non-blocking but must be tracked: no rate limiting (cost/abuse), chunk parent-consistency gap, source fallback over-reporting, CI not running tests/lint, untracked lockfile, `.env.example` stale models, `GEMINI_EMBEDDING_DIMENSION` ignored.

---

## M. Non-Critical Improvements

- Add `0004` regression/verification SQL and a smoke test that calls `match_document_chunks` with a dummy vector in staging.
- Replace `SECURITY DEFINER` with `SECURITY INVOKER` if RLS alone is sufficient; otherwise use `search_path = ''` with fully qualified names.
- Add a composite FK/trigger or RLS `exists` check to bind `document_chunks.document_id` to the same `project_id`/`owner_id`.
- Add `chunk_count` to `documents` if the spec/UI needs persisted counts.
- Persist processing as a background job or add a lease/heartbeat so stale `processing` documents can be retried safely; allow `processing` retry after a timeout threshold.
- Cap extracted characters/chunk count; add decompression limits for DOCX/PDF; consider a virus/content scan.
- Add per-user rate limits/quotas for uploads and AI queries (spec §7).
- Validate path segment `[3]` and align bucket MIME allowlist with app-supported types.
- Return only citations the model actually used (or label fallback sources as “retrieved but uncited”).
- Add `d.status = 'indexed'` to retrieval filters.
- Track `package-lock.json`; switch CI to `npm ci`; add `npm test` and `npm run lint` to CI.
- Update `.env.example` to current models and either honor `GEMINI_EMBEDDING_DIMENSION` or remove it.
- Move `vite` to `devDependencies`.
- Add a reconciliation job for orphan storage objects.
- Add storage/DB ordering tests for the delete-failure path.
- Add browser/mobile E2E once the backend is live.

---

## N. Ordered Activation Checklist

Each step requires explicit separate authorization; this audit performed none of them.

1. **Authorize a controlled maintenance window** and confirm the target Supabase project/ref and environment.
2. **Pre-flight read-only checks:** confirm `0001`/`0002` application state, extension namespace (`select extnamespace::regnamespace from pg_extension where extname='vector'`), duplicate `(project_id, sha256_hash)` rows, and existing function/grants.
3. **Create `0004`** to fix the RPC `search_path`/operator (and optionally the chunk-consistency constraint). Do not edit `0001`/`0002`/`0003`.
4. **Apply migrations in order** (`0001` if not applied, then `0002`, `0003`, `0004`) or mark already-applied ones; avoid blind `0001` re-runs.
5. **Verify schema:** tables, constraints, indexes, bucket, storage policy, and function signature/grants.
6. **Verify RPC execution** with a dummy `extensions.vector(768)` call; confirm no `operator does not exist` error and correct citation columns.
7. **Set current Gemini models** (`GEMINI_EMBEDDING_MODEL`, `GEMINI_GENERATION_MODEL`, key) and confirm with one live embed + one live generate call; verify 768-dim output.
8. **Rewrite/seed a small test document** through the real upload path; confirm `pending → processing → indexed`, chunk rows, and embeddings.
9. **Run live RLS/Storage tests:** two accounts; cross-account SELECT/INSERT/UPDATE/DELETE must fail; cross-project retrieval must return nothing; Storage upload/read/delete must be denied across accounts.
10. **Run both RAG modes** against the indexed document; verify citations, abstention, and workspace task context.
11. **Exercise failure paths:** wrong model (expect `failed`), duplicate upload, retry, delete, and a simulated timeout/stuck `processing` remediation.
12. **Re-run local checks** (`tsc`, `vitest`, `build`, `lint`, `git diff --check`) on the exact activation commit.
13. **Commit/track P1 files and lockfile** (only with explicit authorization), then deploy to staging.
14. **Acceptance:** sign off two-account isolation, ingestion, both modes, citations, abstention, mobile layout, and cost/rate-limit behavior before production.

---

## O. Git Status

Branch `main`, HEAD `7809d5d`.

### Baseline (before this audit's report)

Modified: `.env.example`, `eslint.config.mjs`, `next.config.ts`, `package.json`, `src/components/dashboard-client.tsx`, `src/db/schema.ts`, `src/lib/supabase/middleware.ts`, `src/lib/validations.ts`.

Untracked: five prior `ATF_*.md` reports, `package-lock.json`, `src/actions/{ai,documents}.ts`, `src/components/project-intelligence.tsx`, `src/lib/ai/`, `src/lib/documents/`, `supabase/migrations/0002_*.sql`, `supabase/migrations/0003_*.sql`, four `tests/p1_*.test.ts`, `vitest.config.mts`.

### After this audit

Identical to baseline plus the new untracked deliverable `ATF_P1_PRODUCTION_READINESS_AUDIT.md`. No tracked file was modified, and no commit/push/deploy/migration/install occurred. `src/lib/supabase/middleware.ts` (user modification) was preserved untouched. Logs were written only under `/tmp/opencode/audit/`.

---

## P. Files Inspected and Unexpected Modifications

**Inspected (read-only):** all three migrations; prior P1 reports/spec/audit; `src/lib/ai/*`; `src/lib/documents/*`; `src/actions/{documents,ai}.ts`; `src/components/{project-intelligence,dashboard-client}.tsx`; `src/app/dashboard/page.tsx`; `src/db/{index,schema}.ts`; `src/lib/validations.ts`; `src/lib/supabase/{server,middleware}.ts`; `src/middleware.ts`; `.env.example`; `.npmrc`; `package.json`; `next.config.ts`; `tsconfig.json`; `eslint.config.mjs`; `.gitignore`; `.github/workflows/ci.yml`; P1 tests and `vitest.config.mts`.

**Unexpected modifications:** none introduced by this audit. The pre-existing working-tree changes listed in Section O were present at baseline and were not altered. The only file added by this audit is this report.

---

## Audit Sign-Off

- Read-only compliance: maintained. No production database, Storage, or API mutation; no migration application; no install; no commit/push/deploy.
- Live-environment items remain **NOT TESTED/UNKNOWN** and must not be read as passes.
- Decision: **NO-GO** until Section L blockers are fixed and verified via Section N.
