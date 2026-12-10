# ATF Universal Task Manager — P1 NO-GO Remediation Report

**Document Type:** Local remediation report (no deployment, no migration application)
**Scope:** Findings from `ATF_P1_PRODUCTION_READINESS_AUDIT.md` (P1.4 / P1.5 / P1.6)
**Repository:** `atf-todo-list`
**Branch / HEAD:** `main` / `7809d5d8d077c12f2361dfd15c2a9052859b1d31`
**Report Date:** December 8, 2026

---

## 1. Scope and Constraints Honored

This remediation was performed locally only. The following constraints were observed:

- No production database or Storage mutation.
- No migration was applied to any live environment.
- No commit, stage, push, or deploy.
- No package install.
- Historical migrations `0001`, `0002`, and `0003` were not rewritten.
- Existing user changes, including `src/lib/supabase/middleware.ts`, were preserved.
- `.env` / `.env.local` contents and API keys were never printed.
- No service-role credentials or `DATABASE_URL` were introduced.
- P0 task functionality was not modified.

Because activation steps were explicitly out of scope, all live-environment checks remain `NOT VERIFIED`.

---

## 2. Decision

# CONDITIONAL GO

All code-level and migration-level NO-GO defects identified by the production-readiness audit are remediated locally, and the local verification suite is green.

Production activation is **not yet authorized** and must not proceed until the following conditions are met with explicit authorization:

1. The P1 migrations are tracked in Git and applied to a staging Supabase project in order (`0001` → `0007` as applicable).
2. Live RLS, Storage policy, cross-account isolation, and RPC execution are verified.
3. One live Gemini embed call and one live Gemini generate call are verified with the configured model names and a 768-dimension response.
4. A real upload succeeds end-to-end and a two-account end-to-end test passes.

Until those conditions are satisfied, the deployment status is **CONDITIONAL GO / ACTIVATION BLOCKED BY AUTHORIZATION AND LIVE VERIFICATION**.

---

## 3. Blocker Remediation Summary

| # | Audit blocker | Status | Remediation |
|---|---|---|---|
| 1 | Default embedding model retired | **LOCALLY REMEDIATED** | Default is now `gemini-embedding-2`; `.env.example` updated; `task_type` omitted for this model and replaced with a task-instruction text prefix. |
| 2 | Default generation model retired | **LOCALLY REMEDIATED** | Default is now `gemini-3.5-flash-lite`; `.env.example` updated. |
| 3 | RPC `search_path = public` cannot resolve `extensions.<=>` | **LOCALLY REMEDIATED** | New `0004` recreates `match_document_chunks` with `set search_path = ''`, `extensions.vector(768)`, `OPERATOR(extensions.<=>)`, a namespace guard, and `d.status = 'indexed'`. |
| 4 | `0002`/`0003` untracked and never applied | **PARTIALLY REMEDIATED — AUTHORIZATION REQUIRED** | Migration files exist and were reviewed; they remain untracked and unapplied. Tracking and application require explicit authorization. |
| 5 | No live verification of RLS, Storage, isolation, or RPC | **NOT VERIFIED — REQUIRES AUTHORIZATION** | Cannot be performed under the stated no-live-access constraints. |
| 6 | Documents can remain stuck in `processing` | **LOCALLY REMEDIATED** | New recovery columns/claim logic (`0006`, `src/actions/documents.ts`), stale threshold (`STALE_PROCESSING_MS`), conditional atomic claim, and UI retry visibility. |

---

## 4. Non-Blocking Findings Addressed

| Audit finding | Status | Change |
|---|---|---|
| No per-user rate limiting | **LOCALLY REMEDIATED** | DB-backed atomic limiter via `0007` and `src/lib/rate-limit.ts`; upload 20/hour, AI 60/hour; fails closed if the limiter is unavailable. |
| Chunk parent-consistency gap | **LOCALLY REMEDIATED** | `0005` adds unique `(id, project_id, owner_id)` and composite FK `(document_id, project_id, owner_id)` on `document_chunks`. |
| Source fallback over-reports uncited chunks | **LOCALLY REMEDIATED** | `src/lib/ai/assistant.ts` now returns only model-cited sources; warning emitted when nothing is cited. |
| CI does not run tests or lint | **LOCALLY REMEDIATED** | `.github/workflows/ci.yml` now runs `npm run lint` and `npm test` after type checking and before build. |
| `.env.example` stale models | **LOCALLY REMEDIATED** | Defaults now match the implementation; dimension guidance added. |
| `GEMINI_EMBEDDING_DIMENSION` ignored | **LOCALLY REMEDIATED** | `resolveEmbeddingDimension()` enforces the database dimension; mismatches fail closed; no truncation or padding. |
| Retrieval missing `d.status = 'indexed'` | **LOCALLY REMEDIATED** | Added in `0004`. |
| `package-lock.json` untracked | **DOCUMENTED — AUTHORIZATION REQUIRED** | Not staged, deleted, or regenerated. CI still uses `npm install`, not `npm ci`. |
| `chunk_count` not persisted | **ACCEPTED WARNING** | Not required to clear activation blockers; count remains returned by processing. |
| `vite` in dependencies | **ACCEPTED WARNING** | Not changed to avoid package/lockfile churn without authorization. |

---

## 5. Migrations Added

### `0004_p1_vector_rpc_operator_and_security_fix.sql`
- Guards the pgvector namespace and fails loudly if it is not `extensions`.
- Drops the legacy four-argument overload if present.
- Recreates `match_document_chunks` with:
  - `set search_path = ''`
  - `extensions.vector(768)`
  - `OPERATOR(extensions.<=>)`
  - schema-qualified tables and functions
  - `d.status = 'indexed'`
- Preserves the 0003 return contract and authenticated-only execute grant.

### `0005_p1_chunk_ownership_consistency.sql`
- Adds `documents_id_project_owner_unique` on `documents (id, project_id, owner_id)`.
- Adds composite FK `fk_chunks_document_owner_project` from
  `document_chunks (document_id, project_id, owner_id)` to the unique target.
- Uses `pg_constraint` idempotency guard.
- Includes a read-only pre-check query for mismatched existing chunks.

### `0006_p1_processing_recovery.sql`
- Adds `processing_started_at timestamptz`.
- Adds `processing_lease_id uuid`.
- Adds partial index `documents_processing_started_at_idx` for `status = 'processing'`.
- Documents the atomic conditional-claim query used by the application.

### `0007_p1_rate_limits.sql`
- Adds `public.action_rate_limits (owner_id, action, window_start, count)`.
- Enables RLS and revokes all direct access from `anon` and `authenticated`.
- Adds `public.consume_rate_limit(p_action, p_limit, p_window_seconds)` as
  `SECURITY DEFINER` with `set search_path = ''`.
- Performs an atomic `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limit`
  and returns `allowed`, `remaining`, and `retry_after_seconds`.
- Grants execute only to `authenticated`.
- Includes a non-automatic cleanup example for expired windows.

**Required application order and pre-checks (authorized staging only):**
1. Confirm which of `0001`/`0002`/`0003` are already applied; do not blindly re-run `0001`.
2. Confirm pgvector namespace is `extensions`.
3. Pre-check duplicate `(project_id, sha256_hash)` before `0003`.
4. Pre-check chunk/document ownership mismatches before `0005`.
5. Apply new migrations in sequence after the existing history.
6. Verify function signature, grants, and `proconfig` after `0004`/`0007`.

---

## 6. Application Changes

| File | Change |
|---|---|
| `src/lib/ai/gemini.ts` | Current model defaults; dimension validation against supported values; `gemini-embedding-2` task-instruction handling without `taskType`; exact-length embedding validation; `resolveEmbeddingDimension()` fails closed on mismatch. |
| `src/lib/documents/runtime.ts` | Resolves and enforces the configured embedding dimension; processor status updates record `processing_started_at` and clear the lease on terminal states. |
| `src/lib/documents/processor.ts` | Chunk clearing moved after embedding count/dimension validation so a failed embedding call preserves valid existing chunks. |
| `src/lib/documents/constants.ts` | Added `STALE_PROCESSING_MS = 10 minutes`. |
| `src/lib/rate-limit.ts` | New fail-closed rate-limit client, messages, and retry formatting. |
| `src/actions/documents.ts` | Upload rate limit; stale-processing detection; atomic conditional claim; retry supports `failed`, `pending`, and stale `processing`; list includes `processing_started_at`. |
| `src/actions/ai.ts` | AI rate limit enforced after authentication/validation and before model work. |
| `src/lib/ai/assistant.ts` | Returns only model-cited sources; no fallback to all retrieved chunks. |
| `src/components/project-intelligence.tsx` | Shows retry for stale `processing` documents. |
| `src/db/schema.ts` | Mirrors processing columns, document identity unique key, and chunk composite ownership FK. |
| `.env.example` | Current models and dimension guidance. |
| `.github/workflows/ci.yml` | Adds lint and unit tests. |

---

## 7. Verification Evidence

All commands were run locally in `/home/oracle69/projects/atf-todo-list`.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Exit `0` |
| `npm run lint` | Exit `0`, no reported errors |
| `npx vitest run` | Exit `0` — **8 files / 98 tests passed** |
| `NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... npm run build` | Exit `0` — compiled successfully |
| `git diff --check` | Exit `0` |

### Test coverage added or updated
- Current model defaults and configured dimensions.
- `gemini-embedding-2` request shape: no `taskType`, task-instruction prefix, `outputDimensionality: 768`.
- Legacy embedding model still sends `taskType`.
- Malformed, empty, non-numeric, and larger-but-wrong embedding vectors fail closed (no truncation).
- Dimension env mismatch fails closed.
- No ungated fallback sources when the model cites nothing.
- Cited snippets and page metadata derive from retrieved chunks.
- Upload/AI rate limits: allowed path, exhausted path, and fail-closed RPC error path.
- Stale processing recovery, active-processing rejection, lost atomic claim, and claim error.
- Migration invariants for `0004`–`0007` and historical migration presence.

**Important:** the test suite remains fully mocked. It validates the new guards and contracts but cannot verify live Gemini availability, live RLS, live Storage policy, or real RPC execution.

---

## 8. Residual Risks and NOT VERIFIED Items

| Item | Status |
|---|---|
| Migrations tracked and applied to staging/production | **NOT DONE — REQUIRES AUTHORIZATION** |
| Live pgvector/RPC execution | **NOT VERIFIED** |
| Live RLS and cross-account isolation | **NOT VERIFIED** |
| Live private Storage policy behavior | **NOT VERIFIED** |
| Live Gemini `gemini-embedding-2` call returning exactly 768 dims | **NOT VERIFIED** |
| Live Gemini `gemini-3.5-flash-lite` generation call | **NOT VERIFIED** |
| Real upload → `pending` → `processing` → `indexed` flow | **NOT VERIFIED** |
| Two-account end-to-end RAG test | **NOT VERIFIED** |
| `package-lock.json` tracked and CI switched to `npm ci` | **NOT DONE — REQUIRES AUTHORIZATION** |
| Rate-limit table cleanup scheduling | Operational follow-up |
| `chunk_count` persistence | Accepted warning |
| Stale retry UI re-evaluates on render; long-open tabs may need a refresh | Operational note |

---

## 9. Activation Gate (Authorized Steps Only)

1. Review and authorize tracking of P1 source, tests, and migrations `0002`–`0007`.
2. Confirm target Supabase project/ref and a controlled maintenance window.
3. Run the read-only pre-checks in Sections 5 and 6 of the audit.
4. Apply migrations in order or mark already-applied ones; never blindly re-run `0001`.
5. Verify schema, constraints, bucket, storage policy, function signature, grants, and `proconfig`.
6. Execute a dummy `extensions.vector(768)` call to `match_document_chunks`.
7. Set current Gemini models/key and confirm one live embed (exactly 768) plus one live generate.
8. Upload a real document and confirm chunk rows and `indexed` status.
9. Run two-account RLS/Storage/cross-project retrieval tests.
10. Exercise both RAG modes, citations, abstention, duplicate upload, retry, delete, and a simulated stale-processing recovery.
11. Re-run `tsc`, `lint`, `vitest`, `build`, and `git diff --check` on the exact activation commit.
12. Commit/track with explicit authorization, deploy to staging, then complete acceptance before production.

---

## 10. Git State

- Branch: `main`
- HEAD: `7809d5d8d077c12f2361dfd15c2a9052859b1d31`
- No commit, stage, push, or deploy was performed.
- New untracked remediation files include migrations `0004`–`0007`, `src/lib/rate-limit.ts`, and tests `p1_7_*`.
- `package-lock.json` remains untracked and was not modified or staged.
- Pre-existing user changes were preserved.

---

## 11. Sign-Off

- Local code-level NO-GO blockers: **remediated**.
- Historical migrations: **unchanged**.
- Live/production behavior: **NOT VERIFIED**.
- Final status: **CONDITIONAL GO** pending authorized tracking, migration application, and live verification.
