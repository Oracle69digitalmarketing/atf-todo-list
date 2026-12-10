# ATF P1 Production Activation Runbook

**Document type:** Read-only preparation and activation runbook
**Project:** ATF Universal Task Manager (`atf-todo-list`)
**Supabase project:** `atf-universal-task-manager`
**Supabase project ref:** `rswcflbnybsfshtvdjzo`
**Supabase region:** `eu-west-1`
**GitHub repository:** `https://github.com/Oracle69digitalmarketing/atf-todo-list`
**Local branch / HEAD inspected:** `main` / `7809d5d8d077c12f2361dfd15c2a9052859b1d31`
**Runbook date:** December 8, 2026

---

## 0. Execution Boundary and Status

This runbook was prepared by inspecting the repository only.

- No SQL was executed against Supabase.
- No migration was applied, repaired, or modified.
- No Storage bucket or policy was changed.
- No production data was read or written.
- No environment variable was changed.
- No package was installed.
- No application or migration source file was modified.
- Nothing was staged, committed, pushed, or deployed.

**Production activation decision: NOT YET AUTHORIZED.**

The local source is substantially remediated, but production activation is blocked by unapplied migrations and the absence of live verification. No production GO recommendation is possible until the acceptance evidence in Section 10 exists.

---

## 1. Executive Status

### 1.1 Current local status

| Area | Status | Evidence |
|---|---|---|
| P1 source code present | LOCALLY PRESENT | `src/lib/ai/`, `src/lib/documents/`, `src/actions/`, `src/components/project-intelligence.tsx` |
| P0 migration | PRESENT | `supabase/migrations/0001_initial.sql` |
| P1.3 migration | PRESENT, UNTRACKED, NOT APPLIED | `0002_p1_3_database_and_private_storage_foundation.sql` |
| P1.4-P1.6 correction migration | PRESENT, UNTRACKED, NOT APPLIED | `0003_p1_4_6_security_corrections.sql` |
| RPC/security remediation | PRESENT, UNTRACKED, NOT APPLIED | `0004_p1_vector_rpc_operator_and_security_fix.sql` |
| Chunk ownership remediation | PRESENT, UNTRACKED, NOT APPLIED | `0005_p1_chunk_ownership_consistency.sql` |
| Processing recovery | PRESENT, UNTRACKED, NOT APPLIED | `0006_p1_processing_recovery.sql` |
| Rate limiting | PRESENT, UNTRACKED, NOT APPLIED | `0007_p1_rate_limits.sql` |
| Local automated suite | PREVIOUSLY RECORDED GREEN, NOT RE-RUN FOR THIS RUNBOOK | `ATF_P1_NO_GO_REMEDIATION_REPORT.md`: 8 files / 98 tests, `tsc`, lint, build, `git diff --check` |
| Live Supabase schema/RLS/Storage/RPC | NOT VERIFIED | No live access performed |
| Live Gemini calls | NOT VERIFIED | No API call performed |
| Production deployment | NOT PERFORMED | No deployment authorized |

### 1.2 What is verified by static inspection

- The P1 application calls the five-argument `match_document_chunks` RPC and `consume_rate_limit`.
- The application reads and writes the columns added by `0003`, `0006`, and `0007`.
- The application storage path is `projects/{project_id}/documents/{document_id}/{filename}`, matching the corrected `0003` storage policy.
- The application expects a 768-dimension embedding and fails closed on a different returned length.
- The model defaults in source are `gemini-embedding-2` and `gemini-3.5-flash-lite`.
- The current Google Gemini documentation lists both model IDs as stable and documents 768 as a recommended embedding-2 output dimension.

### 1.3 What remains unverified

- Whether migrations `0001`-`0007` are applied in the target Supabase project and in which order.
- Whether pgvector is installed in the `extensions` schema and which version is installed.
- Whether the live RPC executes without an operator-resolution error.
- Whether live RLS, Storage policies, and cross-account isolation behave as intended.
- Whether Storage bucket settings match `0002`/`0003`.
- Whether live Gemini calls accept the exact request payload and return exactly 768 values.
- Whether the existing P0 schema in production matches `0001`.
- Whether the deployment platform (Render) has the required environment variables and build/start configuration.

---

## 2. Pre-Activation Checklist

Complete every item and record evidence before asking for activation authorization.

| # | Check | Required result | Status |
|---|---|---|---|
| 1 | Correct Supabase project | Dashboard confirms name `atf-universal-task-manager`, ref `rswcflbnybsfshtvdjzo`, region `eu-west-1` | NOT VERIFIED |
| 2 | Backup/PITR | Backup or PITR availability confirmed; restore path understood; recovery point identified | NOT VERIFIED |
| 3 | Production migration history | `supabase_migrations.schema_migrations` inspected; `0001`-`0007` state known | NOT VERIFIED |
| 4 | P0 production schema | `profiles`, `projects`, `tasks`, `subtasks`, their constraints, RLS and policies match `0001` | NOT VERIFIED |
| 5 | pgvector | Extension installed, version recorded, schema is `extensions` | NOT VERIFIED |
| 6 | Environment variables | Required variable names present in the platform, values not printed | NOT VERIFIED |
| 7 | Storage bucket | `project-documents` exists, private, 10 MB limit, expected MIME list | NOT VERIFIED |
| 8 | Gemini models | `gemini-embedding-2` and `gemini-3.5-flash-lite` configured; live embed/generate checks planned | NOT VERIFIED |
| 9 | Migration tracking | `0002`-`0007` tracked in Git before deployment | NOT VERIFIED |
| 10 | Lockfile | `package-lock.json` tracked and production install strategy decided | NOT VERIFIED |
| 11 | Maintenance window | Writes/uploads paused during DDL; rollback owner assigned | NOT VERIFIED |
| 12 | Deployment configuration | Render build/start, Node version, env vars, health checks confirmed | NOT VERIFIED |

### 2.1 Required environment variable names

Do not paste values into tickets, logs, screenshots, or this runbook.

| Variable | Required at runtime | Source use |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | `src/lib/supabase/{client,server,middleware}.ts` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | `src/lib/supabase/{client,server,middleware}.ts` |
| `GEMINI_API_KEY` | Yes for P1 AI | `src/lib/ai/gemini.ts` |
| `GEMINI_EMBEDDING_MODEL` | Optional override; default `gemini-embedding-2` | `src/lib/ai/gemini.ts` |
| `GEMINI_GENERATION_MODEL` | Optional override; default `gemini-3.5-flash-lite` | `src/lib/ai/gemini.ts` |
| `GEMINI_EMBEDDING_DIMENSION` | Optional, but if set must be exactly `768` | `src/lib/ai/gemini.ts` |
| `DOC_CHUNK_TOKENS` | Optional | `src/lib/documents/chunking.ts` |
| `DOC_CHUNK_OVERLAP_TOKENS` | Optional | `src/lib/documents/chunking.ts` |
| `DATABASE_URL` | Not used by the inspected Next.js runtime paths | `src/db/index.ts` only; this module is not imported by application actions |
| `SUPABASE_SERVICE_ROLE_KEY` | Not referenced by application source | `.env.example` only; do not add unless a separately authorized task requires it |

The local `.env.local` contains `GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (names confirmed without printing values). It does not contain `DATABASE_URL`. Its presence locally is not evidence that the production platform is configured.

---

## 3. Migration Inventory and Review

### 3.1 Ordering summary

Correct order for this repository:

```text
0001_initial.sql
0002_p1_3_database_and_private_storage_foundation.sql
0003_p1_4_6_security_corrections.sql
0004_p1_vector_rpc_operator_and_security_fix.sql
0005_p1_chunk_ownership_consistency.sql
0006_p1_processing_recovery.sql
0007_p1_rate_limits.sql
```

Do not apply `0003` alone. Do not apply `0004`-`0007` before the objects they depend on exist.

### 3.2 `0001_initial.sql`

**Purpose:** P0 schema, ownership constraints, RLS policies, timestamp trigger, and new-user profile trigger.

**Creates/modifies:**

- Extensions: `uuid-ossp`, `pgcrypto`.
- Tables: `public.profiles`, `public.projects`, `public.tasks`, `public.subtasks`.
- Constraints: `projects_id_owner_id_unique (id, owner_id)`, `fk_tasks_project (project_id, owner_id)`.
- Indexes: P0 owner/project/status/due-date/subtask indexes.
- RLS: enabled on all four tables.
- Policies:
  - `Users can view own profile`
  - `Users can update own profile`
  - `Users can insert own profile`
  - `Users can CRUD own projects`
  - `Users can CRUD own tasks`
  - `Users can CRUD subtasks of own tasks`
- Functions/triggers: `update_updated_at_column()`, four `updated_at` triggers, `handle_new_user()` with `security definer set search_path = public`, and `on_auth_user_created`.

**Dependencies:** Supabase `auth.users` and `auth` schema.

**Re-run safety:** Not safe as a blind production re-run. It drops and recreates P0 policies and triggers. If a production hardening change replaced one of those named policies, re-running `0001` could overwrite it. Treat `0001` as already applied unless live inspection proves otherwise.

**Failure conditions:** Missing `auth.users`; existing conflicting objects; policies with the same names but different intended definitions being overwritten.

**Destructive risk:** `drop policy if exists` followed by `create policy` can replace hardened policies. No table or row deletion.

**Rollback:** Do not reverse `0001` in production. Restore from backup if P0 was damaged.

**Supabase-specific:** Yes: `auth.users`, RLS, `auth.uid()`.

**Current-code alignment:** P0 application code depends on these tables and policies. `0001` does not explicitly revoke table privileges from `anon`; isolation relies on RLS. Do not repeat the older documentation claim that anon revokes were verified unless live grants prove it.

### 3.3 `0002_p1_3_database_and_private_storage_foundation.sql`

**Purpose:** P1 database and private Storage foundation.

**Creates/modifies:**

- Extension: `vector` requested in schema `extensions`, with an unqualified fallback.
- Tables:
  - `public.documents`: `id`, `owner_id`, `project_id`, `name`, `file_path`, `mime_type`, `file_size`, `status`, `error_message`, `sha256_hash`, `created_at`, `updated_at`; status check; composite project/owner FK.
  - `public.document_chunks`: `id`, `document_id`, `project_id`, `owner_id`, `chunk_index`, `content`, `embedding vector(768)`, `created_at`; unique `(document_id, chunk_index)`; composite project/owner FK.
- Indexes: owner/project/status indexes, chunk owner/project/document indexes, HNSW cosine index.
- RLS: enabled on `documents` and `document_chunks`.
- Policies: `Users can CRUD own documents`, `Users can CRUD own document chunks`.
- Storage bucket: `project-documents`, private, 10 MB, allowed MIME list.
- Storage policy: `Users can CRUD own project documents storage` using `(storage.foldername(name))[1]`.
- RPC: four-argument `match_document_chunks` with `security definer set search_path = public`.
- Grants: execute revoked from `public` and `anon`, granted to `authenticated`.

**Dependencies:** `0001` (`profiles`, `projects`, `projects_id_owner_id_unique`, `update_updated_at_column`), Supabase `storage` schema, pgvector.

**Re-run safety:** Not safe after later migrations. Re-running after `0003` restores the defective storage policy that checks path segment `[1]`, and recreates the four-argument RPC. Re-running after `0004` also regresses the RPC. Re-running alone before `0003` is mostly repeatable but leaves uploads broken.

**Failure conditions:**

- `extensions` schema missing, or pgvector unavailable.
- pgvector version without HNSW support.
- Storage bucket insert/update denied by platform permissions.
- Existing partial objects with incompatible definitions.
- `document_chunks` vector dimension mismatch if an older definition exists.

**Destructive risk:** The bucket upsert overwrites `public`, `file_size_limit`, and `allowed_mime_types` for an existing bucket. It does not delete objects. No table rows are deleted.

**Rollback:** Reversing `0002` by dropping `documents`/`document_chunks`, the bucket, and the RPC is destructive to P1 user data and should not be a routine rollback. Prefer a forward fix or restore.

**Supabase-specific:** Yes: `storage.buckets`, `storage.objects`, `storage.foldername`, `auth.uid()`, `extensions` schema, `supabase` roles.

**Current-code alignment:**

- Columns used by the app are present except the specification’s `chunk_count`; the app does not depend on a persisted `chunk_count`.
- The four-argument RPC is **not** what the current app calls.
- The storage policy is defective until `0003` is applied. Do not deploy the app after only `0002`.

### 3.4 `0003_p1_4_6_security_corrections.sql`

**Exact filename:** `supabase/migrations/0003_p1_4_6_security_corrections.sql`

**Purpose:** Correct the storage policy, add citation metadata and duplicate protection, and replace the retrieval RPC.

**Creates/modifies:**

- Replaces storage policy and checks `[1] = 'projects'` plus `[2]` in owned project IDs.
- Adds `document_chunks.page_number integer`.
- Adds `document_chunks.token_count integer not null default 0`.
- Adds unique index `documents_project_sha256_unique (project_id, sha256_hash)`.
- Drops the four-argument RPC.
- Creates the five-argument `match_document_chunks` with `security definer set search_path = public`.
- Grants execute to `authenticated` only.

**Dependencies:** `0002`.

**Re-run safety:** Conditional only. Re-running `0003` after `0004` replaces the corrected RPC with the `search_path = public` version and reintroduces the retrieval failure. Do not rerun `0003` after `0004`.

**Failure conditions:**

- Duplicate `(project_id, sha256_hash)` rows prevent the unique index creation.
- Missing `document_chunks` or `page_number`/`token_count` prerequisites.
- The unqualified `vector` type must resolve during migration execution; a session search path that cannot see the pgvector type will fail.
- The storage policy drop/recreate can alter a previously hardened policy with the same name.

**Destructive risk:** No table/row deletion. Dropping the four-argument RPC removes that API surface. The unique index enforces deduplication going forward.

**Rollback:** Dropping the index/columns or restoring the four-argument RPC would break current application expectations. Do not reverse after app deployment; forward-fix instead.

**Supabase-specific:** Yes: `storage.objects`, `storage.foldername`, `auth.uid()`, `auth.role()`.

**Current-code alignment:** The app uses `token_count` and `page_number`, calls the five-argument RPC, and builds paths matching the corrected policy. The unique index supports the app’s duplicate handling.

### 3.5 `0004_p1_vector_rpc_operator_and_security_fix.sql`

**Purpose:** Fix pgvector operator resolution and harden the retrieval RPC.

**Creates/modifies:**

- Guard that fails unless the `vector` extension is installed and its namespace is exactly `extensions`.
- Drops the legacy four-argument `match_document_chunks` using `extensions.vector(768)` in the signature.
- Recreates five-argument `match_document_chunks` with:
  - `query_embedding extensions.vector(768)`
  - `security definer`
  - `set search_path = ''`
  - `OPERATOR(extensions.<=>)`
  - `d.status = 'indexed'`
  - schema-qualified tables and `auth.uid()`
- Reapplies authenticated-only execute grants.

**Dependencies:** `0002` for the extension and tables; `0003` for `page_number` and the five-argument contract. The function body references `dc.page_number`; running `0004` without `0003` is not supported even if function creation appears to succeed.

**Re-run safety:** Generally safe and repeatable. The guard blocks unexpected extension layouts. Re-running recreates the same safe function.

**Failure conditions:**

- pgvector is not installed, or is installed in a schema other than `extensions`.
- `0003` has not run, so `page_number` is absent at runtime.
- Signature-resolution issues if the environment uses a nonstandard pgvector type layout.
- Insufficient privileges to replace the function or alter grants.

**Destructive risk:** Drops the old four-argument overload. Does not drop tables or rows. If any external client still calls the four-argument RPC, that call will fail after `0004`; current source does not.

**Rollback:** Do not restore the `0003` definition; it reintroduces the operator-resolution bug. If a rollback is unavoidable, create a new forward migration with the desired safe definition. No table data is affected.

**Supabase-specific:** Yes: `extensions` schema, `auth.uid()`, Supabase authenticated role.

**Current-code alignment:** The app calls exactly five arguments with `question_embedding`, `match_threshold`, `match_count`, `filter_project_id`, and `filter_document_ids`, and expects `id`, `document_id`, `document_name`, `chunk_index`, `page_number`, `content`, `similarity`.

### 3.6 `0005_p1_chunk_ownership_consistency.sql`

**Purpose:** Prevent a chunk from referencing a document while claiming a different project or owner.

**Creates/modifies:**

- Unique index `documents_id_project_owner_unique (id, project_id, owner_id)`.
- Composite FK `fk_chunks_document_owner_project` from `document_chunks (document_id, project_id, owner_id)` to `documents (id, project_id, owner_id)` with `on delete cascade`.

**Dependencies:** `0002` tables, existing consistent data, and the unique target.

**Re-run safety:** Safe. The index uses `if not exists`; the FK is guarded by `pg_constraint`.

**Failure conditions:**

- Existing chunks whose `project_id` or `owner_id` does not match the referenced document.
- Existing chunks whose referenced document is missing.
- An existing non-unique index with the same name.
- Lock contention during FK validation on a large table.

**Destructive risk:** No deletion. FK validation can fail the migration if inconsistent rows exist; fix the data first, do not force the constraint.

**Rollback:** Dropping the FK and unique index is possible and loses only the additional enforcement. It does not delete rows. Prefer not to drop it once the application depends on the consistency guarantee.

**Supabase-specific:** No unique Supabase feature beyond standard PostgreSQL.

**Current-code alignment:** Chunk inserts supply `document_id`, `project_id`, and `owner_id` from the same record. The FK is compatible. Delete cascades remain consistent.

### 3.7 `0006_p1_processing_recovery.sql`

**Purpose:** Add processing timestamps and a lease field for stale-claim recovery.

**Creates/modifies:**

- `documents.processing_started_at timestamptz`.
- `documents.processing_lease_id uuid`.
- Partial index `documents_processing_started_at_idx` on `processing_started_at` where `status = 'processing'`.

**Dependencies:** `0002` `documents` table.

**Re-run safety:** Safe; both columns use `if not exists` and the index uses `if not exists`.

**Failure conditions:** Table lock contention; existing columns with incompatible types; insufficient DDL privileges.

**Destructive risk:** None. No rows are deleted or rewritten.

**Rollback:** Drop the index and columns only after the application is rolled back to code that does not reference them. Otherwise document listing, status updates, and retry will fail.

**Supabase-specific:** No.

**Current-code alignment:** The app selects `processing_started_at`, writes both fields during retry claims, and treats a missing `processing_started_at` on a `processing` row as stale. The initial upload path does not set a lease; the retry claim does. The lease ID is stored but is not used as a claim guard; the atomic conditional update is the guard.

**Operational note:** The application compares an application-generated ISO timestamp and cutoff, not database `now()`. Server clock skew can affect the 10-minute stale window. Keep application instances time-synchronized.

### 3.8 `0007_p1_rate_limits.sql`

**Purpose:** Database-backed, per-user, fixed-window rate limiting.

**Creates/modifies:**

- Table `public.action_rate_limits` with primary key `(owner_id, action, window_start)` and FK to `public.profiles(id)`.
- RLS enabled; direct privileges revoked from `anon` and `authenticated`.
- Function `public.consume_rate_limit(p_action text, p_limit integer, p_window_seconds integer)` returning `allowed`, `remaining`, `retry_after_seconds`.
- Function is `security definer`, `set search_path = ''`, validates authenticated caller and action, uses an atomic `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < p_limit RETURNING`.
- Execute revoked from `public` and `anon`, granted to `authenticated`.

**Dependencies:** `0001` `profiles`; Supabase `auth.uid()`; authenticated role.

**Re-run safety:** Safe structurally. Re-running does not reset counters. It does replace the function and reapply grants.

**Failure conditions:** Missing `profiles`; function owner lacks rights on `profiles`; role/grant differences; nonstandard search path for `auth.uid()` (the call is schema-qualified, so this is expected to work); `to_timestamp`/`make_interval` availability (standard PostgreSQL).

**Destructive risk:** None to user data. Dropping the table would lose counters only.

**Rollback:** Dropping the function and table is possible after the application is rolled back. The application fails closed if the function is unavailable, so keeping the function while rolling back only the app is generally safer.

**Supabase-specific:** Yes: `auth.uid()` and Supabase authenticated role. The table itself is standard PostgreSQL.

**Current-code alignment:** The app calls `consume_rate_limit` with `p_action`, `p_limit`, `p_window_seconds`; values are `upload`/20/3600 and `ai`/60/3600. The app treats an RPC error or missing row as unavailable and fails closed.

**Semantics to accept explicitly:**

- Limits are fixed windows aligned to Unix epoch, not sliding windows.
- The counter is consumed before the expensive action. A failed upload or failed AI call still consumes one unit.
- Counter rows are not automatically deleted. A cleanup job or scheduled SQL is an operational follow-up.
- The function is atomic per `(owner_id, action, window_start)` because the conflicting row update is serialized by PostgreSQL.

---

## 4. Migration-Order Conflicts and Discovered Issues

These are the important findings from matching the migrations to the current application source.

| # | Issue | Impact | Required action |
|---|---|---|---|
| 1 | `0002` storage policy checks path segment `[1]`, which is the literal `projects` segment, not the project ID | Uploads fail closed if `0003` is not applied | Apply `0003` before deploying the app; do not operate between `0002` and `0003` |
| 2 | Re-running `0002` after `0003` restores the broken storage policy and four-argument RPC | Regression | Never re-run older migrations out of order |
| 3 | Re-running `0003` after `0004` restores `search_path = public` and the broken operator resolution | Retrieval failure | Never re-run `0003` after `0004` |
| 4 | `0004` references `page_number` from `0003` | Runtime failure if `0004` applied without `0003` | Enforce order |
| 5 | `0003` unique index can fail on duplicate hashes | Migration stops | Run duplicate pre-check; resolve data |
| 6 | `0005` FK can fail on inconsistent chunks | Migration stops | Run ownership consistency pre-check; resolve data |
| 7 | Application lists/updates `processing_started_at` | App fails if `0006` is absent | Apply `0006` before app deployment |
| 8 | Application calls `consume_rate_limit` and fails closed | Uploads and AI fail if `0007` is absent | Apply `0007` before app deployment |
| 9 | `gemini-embedding-2` document task formatting in source differs from Google’s asymmetric retrieval guidance | Retrieval quality risk; not an API availability failure | Product/engineering decision: accept current prefix or authorize a source fix to use `title: … | text: …` for documents |
| 10 | Processing failure path clears existing chunks, including after an embedding failure | A retry that fails can remove previously indexed chunks; source file remains, so re-index is possible | Accept operational impact or authorize a code fix before activation |
| 11 | The app sends `outputDimensionality` in REST JSON; Google’s embedding REST examples use `output_dimensionality`, while the API reference lists `outputDimensionality` on `EmbedContentConfig` | Likely accepted due to JSON field mapping, but not live-verified | Live embed check must prove exactly 768 returned; code fails closed otherwise |
| 12 | Bucket MIME list includes `text/markdown`; application supports PDF, DOCX, TXT only | Minor inconsistency; no security issue | Optionally align in a future migration; not a P1 activation blocker |
| 13 | Specification mentions `documents.chunk_count`; actual schema and app do not persist it | Minor specification drift | Accept or plan a later additive migration |
| 14 | `package-lock.json` is untracked and CI uses `npm install` | Non-reproducible installs | Track lockfile and move to `npm ci` with authorization |
| 15 | No Render/deployment manifest exists in the repo | Deployment configuration is external | Operator must supply and verify platform configuration |
| 16 | Older documentation claims anon table privileges were revoked; `0001` does not explicitly revoke them | Documentation inconsistency; RLS still gates rows | Inspect live grants; do not repeat the old claim |
| 17 | `processing_lease_id` is written but not enforced | No additional concurrency protection beyond the atomic update | Accept for current design; do not imply lease-based fencing |

---

## 5. Migration Execution Sequence

### 5.1 Prerequisites for every migration step

- Authorized maintenance window.
- Confirmed target project/ref/region.
- Confirmed backup/PITR.
- Migration history and current schema inspected.
- No application writes/uploads in progress.
- A named operator and a rollback owner.
- A copy of the exact migration files at the activation commit.
- Migration files tracked in Git and available to the deployment pipeline.

### 5.2 Step-by-step sequence

| Step | Migration | Prerequisite | Expected changes | Success condition | If it fails |
|---|---|---|---|---|---|
| 0 | Preflight | None | None | History and schema known; prerequisites met | Stop. Do not run any migration |
| 1 | `0002_p1_3_database_and_private_storage_foundation.sql` | `0001` applied; pgvector available; `extensions` schema exists | Tables, indexes, HNSW, RLS, bucket, storage policy, four-arg RPC | Tables and functions exist; bucket exists | Stop. Do not run `0003` until the failure is understood |
| 2 | `0003_p1_4_6_security_corrections.sql` | `0002` applied | Storage policy corrected; columns; unique index; five-arg RPC | Storage policy checks `[1]='projects'` and `[2]`; five-arg RPC exists | Stop. Do not deploy app; do not run `0004` until resolved |
| 3 | `0004_p1_vector_rpc_operator_and_security_fix.sql` | `0002`+`0003` applied; vector namespace `extensions` | Safe five-arg RPC with fixed search path/operator | Function has `search_path=''`, `prosecdef=true`, authenticated-only grant | Stop. Do not run `0005`-`0007` until RPC is corrected |
| 4 | `0005_p1_chunk_ownership_consistency.sql` | `0002`+`0003`; data prechecks zero rows | Unique target and composite FK | Constraint and unique index exist | Stop; inspect violating rows; do not delete user data |
| 5 | `0006_p1_processing_recovery.sql` | `0002` | Two columns and partial index | Columns/index exist | Stop; inspect DDL error |
| 6 | `0007_p1_rate_limits.sql` | `0001` profiles | Table, RLS, function, grants | Table exists; function has safe search path; grants correct | Stop; app should remain on old deployment |
| 7 | Post-migration verification | Steps 1-6 | None | Section 6 passes | Do not deploy app; begin recovery |

### 5.3 Retry rules after a failed migration

- Do not re-run a failed migration blindly.
- Determine whether the platform wrapped the file in a transaction. If yes, the failing transaction should have rolled back and the file may be retried after correcting the cause.
- If the file was applied statement-by-statement in a SQL editor, partial objects may exist. Inspect before retrying.
- Never retry `0002` after `0003` or `0004` has succeeded.
- Never retry `0003` after `0004` has succeeded.
- If a migration partially applied and cannot be reasoned about from the catalog, stop and use backup/PITR rather than improvising reverse DDL.
- Prefer `supabase db push --linked` (or the approved Supabase migration workflow) over pasting files into the SQL editor, because the CLI maintains migration history consistently. If your CLI version supports a dry run, use it first.

---

## 6. READ-ONLY Inspection Queries

All queries in this section are **READ-ONLY**. Do not run any MUTATING statement from this section. Replace the `<PROJECT_UUID>` placeholder only with a real test project UUID.

### 6.1 Migration history — READ-ONLY

```sql
-- READ-ONLY
select version, name
from supabase_migrations.schema_migrations
order by version;
```

Expected: the set of applied versions is known. Do not assume `0001`-`0007` are applied. If the table is absent, stop and determine how migrations are tracked in this project.

### 6.2 Installed extensions and schemas — READ-ONLY

```sql
-- READ-ONLY
select e.extname, n.nspname as schema_name, e.extversion
from pg_extension e
join pg_namespace n on n.oid = e.extnamespace
order by e.extname;
```

Required for P1: `vector` present, schema `extensions`. `uuid-ossp` and `pgcrypto` should also be present from `0001`.

### 6.3 Tables and columns — READ-ONLY

```sql
-- READ-ONLY
select table_schema, table_name, ordinal_position, column_name,
       data_type, udt_schema, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'profiles','projects','tasks','subtasks',
    'documents','document_chunks','action_rate_limits'
  )
order by table_name, ordinal_position;
```

### 6.4 Vector type and dimension — READ-ONLY

```sql
-- READ-ONLY
select a.attname,
       format_type(a.atttypid, a.atttypmod) as formatted_type
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'document_chunks'
  and a.attname = 'embedding'
  and a.attnum > 0
  and not a.attisdropped;
```

Expected after `0002`: `vector(768)`.

### 6.5 Constraints and foreign keys — READ-ONLY

```sql
-- READ-ONLY
select c.conname,
       c.contype,
       c.conrelid::regclass as table_name,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.connamespace = 'public'::regnamespace
  and c.conrelid in (
    'public.profiles'::regclass,
    'public.projects'::regclass,
    'public.tasks'::regclass,
    'public.subtasks'::regclass,
    'public.documents'::regclass,
    'public.document_chunks'::regclass,
    'public.action_rate_limits'::regclass
  )
order by table_name, c.conname;
```

Must include:

- `projects_id_owner_id_unique`
- `fk_tasks_project`
- `fk_documents_project`
- `fk_chunks_project`
- `document_chunks_doc_id_chunk_index_unique`
- `documents_status_check`
- `documents_project_sha256_unique` (unique index)
- `documents_id_project_owner_unique` (unique index)
- `fk_chunks_document_owner_project`
- `action_rate_limits` primary key

### 6.6 Indexes — READ-ONLY

```sql
-- READ-ONLY
select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in (
    'profiles','projects','tasks','subtasks',
    'documents','document_chunks','action_rate_limits'
  )
order by tablename, indexname;
```

Verify the HNSW index is present and uses `vector_cosine_ops`:

```text
document_chunks_embedding_hnsw_idx
```

### 6.7 RLS enabled status — READ-ONLY

```sql
-- READ-ONLY
select n.nspname as schema_name,
       c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'profiles','projects','tasks','subtasks',
    'documents','document_chunks','action_rate_limits'
  )
order by c.relname;
```

Expected: `rls_enabled = true` for all P0 and P1 tables.

### 6.8 Policies and expressions — READ-ONLY

```sql
-- READ-ONLY
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public'
  and tablename in (
    'profiles','projects','tasks','subtasks',
    'documents','document_chunks','action_rate_limits'
  ))
  or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;
```

Verify the P0 policy names and expressions exist and were not replaced:

- `Users can view own profile`
- `Users can update own profile`
- `Users can insert own profile`
- `Users can CRUD own projects`
- `Users can CRUD own tasks`
- `Users can CRUD subtasks of own tasks`

Verify the P1 policies:

- `Users can CRUD own documents`
- `Users can CRUD own document chunks`
- `Users can CRUD own project documents storage`

The storage policy must reference:

```text
(storage.foldername(name))[1] = 'projects'
(storage.foldername(name))[2] in (owned project IDs)
```

### 6.9 Table privileges — READ-ONLY

```sql
-- READ-ONLY
select table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'documents','document_chunks','action_rate_limits'
  )
order by table_name, grantee, privilege_type;
```

Expected after `0007`: no direct `anon`/`authenticated` privileges on `action_rate_limits`. Do not assume the same for `documents`/`document_chunks`; inspect the actual grants. RLS must remain enabled regardless.

### 6.10 Function security, search path, and grants — READ-ONLY

```sql
-- READ-ONLY
select p.oid::regprocedure as signature,
       p.prosecdef as security_definer,
       p.proconfig as proconfig,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'match_document_chunks',
    'consume_rate_limit',
    'update_updated_at_column',
    'handle_new_user'
  )
order by p.proname, p.oid::regprocedure::text;
```

Expected for `0004`:

- `match_document_chunks` has five arguments.
- `security_definer = true`.
- `proconfig` contains `search_path=` with an empty value.
- `anon_execute = false`, `authenticated_execute = true`.

Expected for `0007`:

- `consume_rate_limit(text, integer, integer)` exists.
- `security_definer = true`.
- `proconfig` contains `search_path=`.
- `anon_execute = false`, `authenticated_execute = true`.

`handle_new_user` from `0001` is expected to retain `search_path=public`.

### 6.11 Function definitions — READ-ONLY

```sql
-- READ-ONLY
select p.oid::regprocedure as signature,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('match_document_chunks', 'consume_rate_limit')
order by p.proname;
```

Check for `OPERATOR(extensions.<=>)`, `extensions.vector(768)`, `d.status = 'indexed'`, `set search_path = ''`, and the atomic `on conflict ... where count < p_limit`.

### 6.12 Storage bucket — READ-ONLY

```sql
-- READ-ONLY
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'project-documents';
```

Expected:

- `public = false`
- `file_size_limit = 10485760`
- `allowed_mime_types` includes the PDF, DOCX, plain-text, and Markdown MIME strings from `0002`.

### 6.13 Storage object policies — READ-ONLY

```sql
-- READ-ONLY
select policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname = 'Users can CRUD own project documents storage';
```

Confirm the expression uses `[1] = 'projects'` and `[2]` against owned project IDs, not the defective `0002` `[1]`-only check.

### 6.14 Duplicate hash pre-check — READ-ONLY

Run only after confirming `public.documents` exists.

```sql
-- READ-ONLY
select project_id, sha256_hash, count(*) as duplicate_count
from public.documents
group by project_id, sha256_hash
having count(*) > 1;
```

Required before `0003`: zero rows.

### 6.15 Chunk ownership consistency pre-check — READ-ONLY

```sql
-- READ-ONLY
select dc.id,
       dc.document_id,
       dc.project_id as chunk_project_id,
       d.project_id as document_project_id,
       dc.owner_id as chunk_owner_id,
       d.owner_id as document_owner_id
from public.document_chunks dc
left join public.documents d on d.id = dc.document_id
where d.id is null
   or dc.project_id <> d.project_id
   or dc.owner_id <> d.owner_id;
```

Required before `0005`: zero rows.

Also check orphan project ownership:

```sql
-- READ-ONLY
select d.id
from public.documents d
left join public.projects p
  on p.id = d.project_id and p.owner_id = d.owner_id
where p.id is null;
```

And chunks whose project/owner has no matching project:

```sql
-- READ-ONLY
select dc.id
from public.document_chunks dc
left join public.projects p
  on p.id = dc.project_id and p.owner_id = dc.owner_id
where p.id is null;
```

### 6.16 RPC operator-resolution smoke check — READ-ONLY

This executes a `SELECT` against a function that only reads. It does not prove authorization because `auth.uid()` is null in the SQL editor; it proves that the vector operator and function resolve.

```sql
-- READ-ONLY
select count(*) as matched_rows
from public.match_document_chunks(
  (select array_fill(0::real, ARRAY[768])::extensions.vector(768)),
  0.5,
  5,
  '<PROJECT_UUID>'::uuid,
  null
);
```

Expected: no `operator does not exist` error. The row count may be zero. Do not treat zero rows as proof of RLS or authorization.

---

## 7. Post-Migration Verification

The steps below are **verification actions**. They are not read-only inspection. Use staging first. Do not run mutating steps in production unless separately authorized and only with designated test data.

### 7.1 Schema verification — READ-ONLY

Repeat Section 6 queries and record:

- `documents` columns include `processing_started_at`, `processing_lease_id`.
- `document_chunks` includes `page_number`, `token_count`, `embedding vector(768)`.
- `action_rate_limits` exists with RLS.
- All expected constraints/indexes exist.
- `match_document_chunks` has five arguments and safe `proconfig`.
- Storage bucket and policy match Section 6.12/6.13.
- P0 policies still exist and are unchanged.

### 7.2 Storage upload/read/delete — MUTATING (STAGING)

Use two authenticated test accounts with the public anon key and user JWTs. Do not use a service-role key.

1. Account A uploads a small `.txt` to `projects/{projectA}/documents/{uuid}/probe.txt`.
2. Account A can read/download/delete the object.
3. Account B attempts read/download/delete of the same object. Expect denial or no result.
4. Account B attempts upload into `projects/{projectA}/...`. Expect denial.
5. Upload a file over 10 MB. Expect rejection by the bucket limit and application validation.
6. Upload a disallowed MIME. Expect rejection by application validation; check bucket behavior separately.

### 7.3 Document and chunk isolation — MUTATING (STAGING)

1. Account A creates a project and uploads/indexes a document.
2. Account B lists documents for Account A’s project and queries chunks/RPC with Account A’s project ID. Expect no rows or an authorization failure.
3. Account B attempts to insert a chunk referencing Account A’s document ID. Expect denial.
4. Verify the `0005` composite FK rejects a chunk with a mismatched `(document_id, project_id, owner_id)` triplet. Use a controlled test row and roll it back or delete it afterward.

### 7.4 Parent ownership consistency — READ-ONLY

Re-run the consistency queries in Sections 6.14 and 6.15. Expect zero rows after the application has processed real test documents.

### 7.5 RPC execution and authorization — MUTATING (STAGING)

1. As Account A, call `match_document_chunks` through the application or PostgREST with a valid 768-dimension query vector and Account A’s project ID. Expect 200 and allowed rows.
2. As Account B, call the same RPC with Account A’s project ID. Expect zero rows.
3. As an unauthenticated request using only the anon key, call the RPC. Expect denial/no rows and confirm execute is not granted to `anon`.
4. Confirm the RPC returns only chunks whose parent document has `status = 'indexed'`.

### 7.6 Rate-limit behavior and concurrency — MUTATING (STAGING)

Do not exhaust production limits during activation. Use a staging test user.

1. Call `consume_rate_limit('upload', 20, 3600)` 20 times sequentially. Expected: the first 20 allow, remaining decreases.
2. Call once more. Expected: `allowed = false`, `remaining = 0`, positive `retry_after_seconds`.
3. Run 25 concurrent calls for a fresh user/window and assert that no more than the configured limit are allowed and the stored count does not exceed the limit.
4. Confirm the application rejects uploads and AI requests when the RPC returns `allowed = false`.
5. Confirm the application fails closed when the RPC is missing or errors.
6. Inspect counter rows with:

```sql
-- READ-ONLY
select owner_id, action, window_start, count
from public.action_rate_limits
order by window_start desc, owner_id, action
limit 50;
```

7. Confirm no direct `anon`/`authenticated` table access is possible; only the function should be executable.

### 7.7 Processing recovery — MUTATING (STAGING)

1. Upload a small valid TXT document and confirm `pending -> processing -> indexed`.
2. Confirm `processing_started_at` is set during processing and `documents` reaches `indexed`.
3. Simulate an abandoned claim on a test row (staging only) by setting `status = 'processing'` and `processing_started_at` to an older timestamp using an approved test-data update.
4. As the owner, click Retry. Confirm the atomic claim succeeds and the document re-indexes.
5. Attempt retry on a current `processing` row. Expect refusal until the stale threshold passes.
6. Attempt a concurrent retry on the same stale row. Confirm only one claim wins.
7. Inspect for stuck rows:

```sql
-- READ-ONLY
select id, owner_id, project_id, status, processing_started_at
from public.documents
where status = 'processing'
  and (processing_started_at is null
       or processing_started_at < now() - interval '10 minutes');
```

Important observed behavior: if processing fails after a document was previously indexed, the processor’s failure path clears chunks and marks the document `failed`. The stored source file remains, so re-indexing is possible, but the document is unavailable to RAG until retried successfully. Treat this as an accepted operational behavior or authorize a source fix before activation.

### 7.8 P0 regression and RLS preservation — MUTATING (STAGING)

1. Log in with a P0 test account.
2. Create/read/update/delete a project, task, and subtask.
3. Confirm another account cannot read/update/delete them.
4. Confirm P0 policy names and expressions from Section 6.8 are still present and unchanged.
5. Confirm `handle_new_user` still creates profiles for new auth users.
6. Run the existing local P0 tests if an authorized local verification window exists.

---

## 8. Gemini Verification

### 8.1 Exact model IDs configured in source

| Purpose | Source default | Environment override |
|---|---|---|
| Embeddings | `gemini-embedding-2` | `GEMINI_EMBEDDING_MODEL` |
| Generation | `gemini-3.5-flash-lite` | `GEMINI_GENERATION_MODEL` |

Source: `src/lib/ai/gemini.ts`.

### 8.2 Documentation check performed for this runbook

Checked on December 8, 2026:

- `https://ai.google.dev/gemini-api/docs/embeddings`
- `https://ai.google.dev/gemini-api/docs/models`
- `https://ai.google.dev/api/embeddings`

Findings:

- `gemini-embedding-2` is listed as a stable embedding model.
- It supports flexible output dimensions from 128 to 3072, with 768, 1536, and 3072 recommended.
- It supports `outputDimensionality` and automatically renormalizes reduced dimensions.
- `task_type` is not supported on `gemini-embedding-2`; task instructions belong in the text.
- The asymmetric retrieval guidance uses `task: search result | query: {content}` for queries and `title: {title} | text: {content}` for documents.
- `gemini-3.5-flash-lite` is listed as a stable model.

This is documentation verification only. It is **not** live API verification.

### 8.3 Code-level behavior versus live behavior

| Check | Code-level status | Live status |
|---|---|---|
| Embedding model default | `gemini-embedding-2` | NOT VERIFIED |
| Generation model default | `gemini-3.5-flash-lite` | NOT VERIFIED |
| Embedding dimension | `EMBEDDING_DIMENSION = 768`; `GEMINI_EMBEDDING_DIMENSION` must equal 768 | NOT VERIFIED |
| Returned length validation | Fails closed if not exactly 768 | NOT VERIFIED |
| No truncation/padding | Code rejects mismatches; no silent resize | NOT VERIFIED |
| `taskType` omitted for embedding-2 | Confirmed in source | NOT VERIFIED against live API |
| Task prefix for documents/queries | Source uses `task: search result | query:` for both | Live quality/behavior NOT VERIFIED |
| `outputDimensionality` field | Source sends camelCase; API reference lists it on `EmbedContentConfig` | Exact 768 response NOT VERIFIED |
| Batch embedding shape | Source uses `batchEmbedContents` with one request per chunk | NOT VERIFIED |

### 8.4 Live API availability test without exposing the key

Run this only from an authorized environment where `GEMINI_API_KEY` is already set. Do not echo the key. Print only the returned length and a short status.

Embedding probe:

```bash
# LIVE EXTERNAL CALL (consumes quota; not a read-only inspection)
curl -sS -X POST \
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent" \
  -H "Content-Type: application/json" \
  -H "x-goog-api-key: ${GEMINI_API_KEY}" \
  -d '{
    "content": {"parts": [{"text": "task: search result | query: ATF activation probe"}]},
    "outputDimensionality": 768
  }' | node -e '
    let s="";
    process.stdin.on("data",d=>s+=d);
    process.stdin.on("end",()=>{
      try {
        const j=JSON.parse(s);
        const v=j.embedding && j.embedding.values;
        console.log(JSON.stringify({
          values: Array.isArray(v) ? v.length : null,
          error: j.error ? (j.error.status || "error") : null
        }));
      } catch (e) {
        console.log(JSON.stringify({parseError:true}));
      }
    });
  '
```

Expected: `{"values":768,"error":null}`. If the result is 3072 or any other length, the request field or model behavior is not what the app expects; do not proceed until resolved.

Generation probe:

```bash
# LIVE EXTERNAL CALL (consumes quota; not a read-only inspection)
curl -sS -X POST \
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent" \
  -H "Content-Type: application/json" \
  -H "x-goog-api-key: ${GEMINI_API_KEY}" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Reply with the single word: ready"}]}],
    "generationConfig": {"temperature": 0, "maxOutputTokens": 16}
  }' | node -e '
    let s="";
    process.stdin.on("data",d=>s+=d);
    process.stdin.on("end",()=>{
      try {
        const j=JSON.parse(s);
        const t=(j.candidates && j.candidates[0] && j.candidates[0].content &&
                 j.candidates[0].content.parts || []).map(p=>p.text||"").join("").trim();
        console.log(JSON.stringify({textLength:t.length, blocked:!!(j.promptFeedback&&j.promptFeedback.blockReason), error:j.error?(j.error.status||"error"):null}));
      } catch (e) {
        console.log(JSON.stringify({parseError:true}));
      }
    });
  '
```

Expected: no error, no block, non-empty text. Do not print the raw key or full response.

### 8.5 Embedding compatibility warning

The source currently applies the same query-style task prefix to documents and queries:

```text
task: search result | query: {content}
```

Google’s asymmetric retrieval guidance for `gemini-embedding-2` recommends:

```text
Query:    task: search result | query: {content}
Document: title: {title} | text: {content}
```

The source does not use a document title here. This may reduce retrieval quality but should not prevent the API call. Resolve this as an explicit product/engineering decision before acceptance; a code change requires separate authorization and is outside this runbook task.

---

## 9. Rollback and Recovery

### 9.1 General rule

Do not use destructive reverse DDL as the routine rollback. Prefer, in order:

1. Stop writes and pause uploads/AI.
2. Roll back the application deployment to the last known good version.
3. Forward-fix the database with a new authorized migration.
4. Restore from backup/PITR when the catalog or data state cannot be trusted.

Never drop production tables or delete user data as a routine rollback.

### 9.2 Migration-by-migration rollback

| Migration | Routine rollback | Irreversible/destructive considerations |
|---|---|---|
| `0001` | None. Do not reverse. | Policy/trigger replacement; restore backup if damaged |
| `0002` | Do not drop P1 objects if any user data/storage exists. | Dropping tables/bucket deletes P1 metadata/chunks and may orphan or remove objects |
| `0003` | Do not reverse after app deployment. | Dropping columns/index or restoring the four-arg RPC breaks the app |
| `0004` | Do not restore the buggy RPC. Forward-fix. | Dropping the four-arg overload is intentional |
| `0005` | Drop FK/index only after app rollback and with acceptance of lost enforcement. | No row loss |
| `0006` | Drop columns/index only after app rollback. | No user content loss; recovery timestamps lost |
| `0007` | Drop function/table only after app rollback. | Rate-limit counters lost; app fails closed if function remains missing |

### 9.3 Partial migration failure

- Stop immediately. Do not continue to the next migration.
- Capture the exact error, migration version, and catalog state.
- Determine whether the migration ran transactionally. If not, inspect for partial objects.
- If partial objects exist and their state is ambiguous, restore from backup/PITR rather than guessing.
- If the failure is a data pre-check (duplicates or inconsistent chunks), fix only the identified test data or escalate; never bulk-delete production user rows to make a constraint pass.
- If the failure is a namespace guard in `0004`, do not edit `0004`; create an environment-specific forward migration with explicit authorization.

### 9.4 When database restoration is safer

Restore rather than reverse-migrate when:

- `documents`/`document_chunks` were dropped or partially populated and the source objects cannot be reconciled.
- P0 policies/triggers were overwritten and the intended definitions are not known.
- Migration history is inconsistent with the actual schema.
- Partial DDL leaves constraints/indexes in an unknown state.
- There is any suspicion of user data loss.

---

## 10. Deployment Sequence

### 10.1 Database before application

Deploy schema changes first. The current application depends on:

- `0003`: `page_number`, `token_count`, five-argument RPC, duplicate unique index, corrected storage policy.
- `0004`: working vector operator/search path.
- `0005`: chunk ownership enforcement (application inserts already provide the keys, but the integrity guarantee is missing until applied).
- `0006`: `processing_started_at` and `processing_lease_id` in document list/retry/status paths.
- `0007`: `consume_rate_limit` used by upload and AI actions.

Deploying the application before its schema will cause failures:

- Document listing/retry selects missing `processing_started_at`.
- Status updates write missing processing columns.
- Chunk inserts write missing `page_number`/`token_count` and may fail.
- RAG retrieval calls a missing or broken RPC.
- Uploads and AI requests fail closed because the rate-limit function is absent.
- Storage uploads may fail if the corrected policy is absent.

### 10.2 Environment configuration

Set the required variable names from Section 2.1 in the deployment platform. Do not paste values into logs. Confirm `NEXT_PUBLIC_SUPABASE_URL` points at the intended project ref, not a placeholder.

Optional settings:

- Leave model overrides unset to use the source defaults, or set them explicitly to the same stable IDs.
- If `GEMINI_EMBEDDING_DIMENSION` is set, it must be `768`.
- `DATABASE_URL` is not needed by the inspected application runtime; only `src/db/index.ts` uses it, and that module is not imported by the actions.
- `SUPABASE_SERVICE_ROLE_KEY` is not used by the inspected source. Do not add service-role credentials unless a separate authorized task requires them.

### 10.3 Deployment platform

No Render manifest, Dockerfile, Procfile, or Vercel configuration exists in the inspected repository. The operator must configure the platform externally.

Minimum configuration to verify:

- Node.js 22 (matches CI).
- Install command aligned with the chosen lockfile strategy.
- Build command: `npm run build`.
- Start command: `npm start`.
- Environment variables from Section 2.1.
- Server action body limit: the repo sets `12mb`; application validation caps files at 10 MB.
- Health check route or basic availability check.
- No public exposure of server-only variables.

`next.config.ts` sets `typescript.ignoreBuildErrors = true`. CI runs an explicit `npx tsc --noEmit`; the production build should not be treated as type verification by itself.

### 10.4 Post-deployment smoke tests

Run in staging first, then production only after authorization:

1. Sign up/login and confirm profile creation.
2. P0 project/task/subtask create/read/update/delete.
3. Upload a small TXT, a DOCX, and a PDF.
4. Confirm `pending -> processing -> indexed` and chunk rows with 768-dimension embeddings.
5. Run Documents Only RAG with a citation, and verify abstention when the question is unanswerable.
6. Run Project Workspace RAG with task context.
7. Confirm duplicate upload is rejected.
8. Confirm retry of a failed document and recovery of a stale processing document (staging).
9. Confirm cross-account denial for documents, chunks, projects, tasks, storage.
10. Confirm rate-limit exhaustion/fail-closed behavior in staging.
11. Confirm error messages do not expose API keys, SQL, or internal stack traces.

### 10.5 Monitoring and recovery

Monitor:

- Supabase Postgres logs and API logs during and after migration.
- Storage errors and 4xx/5xx rates.
- Gemini API error/quota rates.
- Rows stuck in `processing` using the read-only query in Section 7.7.
- `action_rate_limits` row growth and cleanup.
- Documents with `failed` status and repeated retry failures.
- Orphaned storage objects and orphaned document rows.

Recovery options:

- Roll back the application deployment to the last good version.
- Forward-fix with a new migration.
- Restore database/PITR if state is untrustworthy.
- Re-index failed documents from stored source objects after the cause is fixed.

---

## 11. Final Production Acceptance Checklist

No GO recommendation unless every mandatory item has evidence. Use only PASS, FAIL, or NOT VERIFIED.

| # | Acceptance item | Status | Evidence required |
|---|---|---|---|
| 1 | Correct project/ref/region confirmed | NOT VERIFIED | Dashboard screenshot or signed check |
| 2 | Backup/PITR confirmed | NOT VERIFIED | Backup policy and restore runbook |
| 3 | Migration history inspected | NOT VERIFIED | Query output from Section 6.1 |
| 4 | P0 schema and policies preserved | NOT VERIFIED | Section 6.8 output and P0 regression test |
| 5 | pgvector in `extensions` | NOT VERIFIED | Section 6.2 output |
| 6 | `0002` applied successfully | NOT VERIFIED | Section 6.3/6.6/6.12 evidence |
| 7 | `0003` applied successfully | NOT VERIFIED | Storage policy, columns, unique index evidence |
| 8 | `0004` RPC fixed | NOT VERIFIED | Section 6.10/6.11 and Section 6.16 smoke check |
| 9 | `0005` ownership constraint | NOT VERIFIED | Section 6.5 and consistency checks |
| 10 | `0006` recovery columns/index | NOT VERIFIED | Section 6.3/6.6 and recovery test |
| 11 | `0007` rate limiting | NOT VERIFIED | Section 6.9/6.10 and concurrency test |
| 12 | Storage private bucket and policy | NOT VERIFIED | Section 6.12/6.13 and two-account test |
| 13 | Cross-account document/chunk isolation | NOT VERIFIED | Staging test evidence |
| 14 | RAG documents-only citations/abstention | NOT VERIFIED | Staging transcript |
| 15 | RAG workspace mode | NOT VERIFIED | Staging transcript |
| 16 | Live embedding returns exactly 768 | NOT VERIFIED | Section 8.4 output |
| 17 | Live generation model works | NOT VERIFIED | Section 8.4 output |
| 18 | Model task-format decision recorded | NOT VERIFIED | Product/engineering decision on Section 8.5 |
| 19 | Processing failure behavior accepted or fixed | NOT VERIFIED | Decision on Section 7.7 note |
| 20 | P1 files and migrations tracked in Git | NOT VERIFIED | Git status/commit authorization |
| 21 | Lockfile/install strategy resolved | NOT VERIFIED | Tracking and CI evidence |
| 22 | Deployment platform configured | NOT VERIFIED | Render service configuration review |
| 23 | Application deployed after schema | NOT VERIFIED | Deployment log and smoke tests |
| 24 | Monitoring and rollback owner assigned | NOT VERIFIED | On-call/rollback plan |

**Current production decision: NOT YET AUTHORIZED.**

A GO decision requires every mandatory row above to be PASS with attached evidence. Static inspection, local tests, and documentation checks are not substitutes for live production verification.

---

## 12. Source References

- `supabase/migrations/0001_initial.sql`
- `supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql`
- `supabase/migrations/0003_p1_4_6_security_corrections.sql`
- `supabase/migrations/0004_p1_vector_rpc_operator_and_security_fix.sql`
- `supabase/migrations/0005_p1_chunk_ownership_consistency.sql`
- `supabase/migrations/0006_p1_processing_recovery.sql`
- `supabase/migrations/0007_p1_rate_limits.sql`
- `src/actions/documents.ts`
- `src/actions/ai.ts`
- `src/lib/documents/runtime.ts`
- `src/lib/documents/processor.ts`
- `src/lib/documents/constants.ts`
- `src/lib/documents/path.ts`
- `src/lib/documents/validation.ts`
- `src/lib/rate-limit.ts`
- `src/lib/ai/gemini.ts`
- `src/lib/ai/assistant.ts`
- `src/db/schema.ts`
- `.env.example`
- `.github/workflows/ci.yml`
- `next.config.ts`
- `package.json`
- `ATF_P1_PRODUCTION_READINESS_AUDIT.md`
- `ATF_P1_NO_GO_REMEDIATION_REPORT.md`
- `ATF_P1_3_Database_and_Private_Storage_Foundation.md`
- `ATF_P1_Implementation_Specification.md`
- `ATF_P1_Live_RLS_Verification.md`

---

## 13. Preparation Sign-Off

- Repository inspection: completed.
- Production operation: none performed.
- Migration files modified: none.
- Application source modified: none.
- Runbook file added: `ATF_P1_PRODUCTION_ACTIVATION_RUNBOOK.md`.
- Production activation: **NOT YET AUTHORIZED**.
