# ATF Universal Task Manager
Live: https://atf-todo-list.onrender.com | Repo: https://github.com/Oracle69digitalmarketing/atf-todo-list

A web app for managing projects and tasks with secure, account-based access (built with Next.js and Supabase). This repository also contains an in-progress **Project Documents & AI** (P1) implementation that is **not part of the P0 Warm Up acceptance scope** and must remain **unapplied/undeployed** unless you explicitly follow the P1 runbooks.

## Current P0 scope (Warm Up / core acceptance)

In scope for P0 acceptance:

- Email sign-up, sign-in, sign-out
- Session handling via Supabase SSR middleware and protected routes (`/dashboard` requires authentication)
- Projects (“lists”): create, rename/update, delete (with confirmation), scoped to the signed-in user
- Tasks (“items”): create, edit, mark done/reopen, delete, with priority/due date/project; visual distinction for completed tasks
- Subtasks: add, toggle done, delete (scoped through parent task ownership)
- Server-side persistence with Supabase; ownership enforced in server actions and by database RLS (see migrations)

Out of scope for P0 acceptance unless stated otherwise: document upload/AI chat UI flows beyond what exists in code are **P1** and should not be treated as required for the Warm Up core unless your evaluator says so.

## Technology stack

- **Next.js 16** (App Router), **React 19**, **TypeScript**
- **Tailwind CSS 4**
- **Supabase** (Auth, Postgres, Row Level Security) via `@supabase/supabase-js` and `@supabase/ssr`
- **Zod** for request validation in server actions
- **Vitest** for unit/integration-style tests (Node environment)
- **ESLint** (Next.js config)

## Prerequisites

- **Node.js** (see `package.json` / CI; CI uses Node 22). Use a recent LTS-compatible version locally if you prefer, but confirm with `npm run build` and tests.
- **npm** (lockfile may be present locally; do not commit secrets)
- A **Supabase** project (hosted Postgres + Auth). You need the project URL and anon key from the Supabase dashboard.

## Environment variables

Copy `.env.example` to `.env.local` (or set variables in your shell/host). **Never commit real secrets.**

Required for the app (P0):

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (public) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/public key (public) |

Optional / P1-related (documented in `.env.example`; not required for core P0 task/project flows unless you exercise P1 features):

| Variable | Purpose |
|----------|---------|
| `GEMINI_API_KEY`, `GEMINI_EMBEDDING_MODEL`, `GEMINI_GENERATION_MODEL`, `GEMINI_EMBEDDING_DIMENSION`, `DOC_CHUNK_TOKENS`, `DOC_CHUNK_OVERLAP_TOKENS` | P1 AI/documents (server-side). Leave unset for P0-only use. |
| `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ALIAS` | Optional/advanced; see `.env.example`. Do not use service role keys in client-exposed contexts. |

## Supabase project setup (high level)

1. Create a Supabase project and note **Project URL** and **anon key**.
2. In **Authentication → URL Configuration**, set:
   - **Site URL** to your app origin (e.g. `http://localhost:3000` for local dev, or your production HTTPS URL).
   - Add redirect URLs as needed for local and production (e.g. `http://localhost:3000/**`, your production callback/origin patterns per Supabase docs).
3. Ensure email/password auth is enabled according to your Supabase settings (confirmation emails depend on your Auth configuration).

## Database schema and migrations (important)

### P0 (required baseline)

Apply the **P0** schema/migrations that establish core tables (`profiles`, `projects`, `tasks`, `subtasks`) and RLS policies as defined in the repository’s SQL migrations. The canonical P0 migration file in this repo is:

- `supabase/migrations/0001_initial.sql`

How you apply it depends on your workflow (Supabase SQL editor, Supabase CLI `db push`/migrations workflow, or your team process). **You are responsible** for applying it to any environment (local-linked project or hosted project) before using P0 features against that database.

### P1 (do not apply for P0 acceptance)

The following migration files exist in the repo for **Project Documents & AI (P1)** work and are **not required** for P0 Warm Up acceptance:

- `supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql`
- `supabase/migrations/0003_p1_4_6_security_corrections.sql`
- `supabase/migrations/0004_p1_vector_rpc_operator_and_security_fix.sql`
- `supabase/migrations/0005_p1_chunk_ownership_consistency.sql`
- `supabase/migrations/0006_p1_processing_recovery.sql`
- `supabase/migrations/0007_p1_rate_limits.sql`

**Do not apply P1 migrations** as part of P0 setup unless you are intentionally enabling P1 and have followed the project’s P1 runbooks (see `ATF_P1_PRODUCTION_ACTIVATION_RUNBOOK.md` and related `ATF_P1_*` documents in the repo). Applying them changes schema, Storage, and RPCs.

## Install and local development

```bash
npm install
cp .env.example .env.local
# Edit .env.local with your Supabase URL and anon key
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Unauthenticated users are redirected to sign-in (`/login`) by middleware; the root path (`/`) redirects based on session state.

## Quality checks and build

Run from the repository root:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

- **`npm test`** runs Vitest (`vitest run`).
- **`npm run build`** runs `next build`. If your Next config still ignores TypeScript build errors in some setups, prefer also running `tsc --noEmit` in CI as a gate (this repo’s CI runs both in practice as configured).

## Deployment (general guidance)

1. Deploy the Next.js app to your host (e.g. Vercel, Render, or similar) with **Node** compatible with the project.
2. Set all required environment variables in the host (at minimum `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`; add P1/Gemini vars only if you have completed P1 activation steps).
3. Use **HTTPS** in production and set Supabase **Site URL** and redirect URLs to your production origin(s).
4. Ensure the production Supabase project has the **P0** migrations applied before go-live for core features.
5. Before considering production ready, complete manual verification (see below)—automated tests do not replace live auth, RLS, and cross-device checks.

## Known limitations and manual verification required

> **Password recovery**: The email‑based recovery flow has been implemented locally (pages `/forgot-password`, `/auth/confirm`, `/reset-password`). The production build compiles successfully and the flow has been verified with focused tests (see Workstream A). It is **not** yet production‑verified against the live Supabase project, but the code path is in place.

- Automated tests cover validation and mocked logic; they do **not** prove live Supabase Auth, RLS, Storage, or Gemini behavior.
- **Manual verification required** (examples): real sign-up/sign-in/sign-out, duplicate/wrong credentials messaging, session persistence across refresh, protected routes, project/task/subtask CRUD with confirmations, cross-account isolation, cross-device persistence, mobile/desktop smoke tests, and production env/URL configuration.
- P1 features (documents/AI) are present in code in this repo but are **not** part of P0 acceptance closure until separately activated and verified.
- Do not commit `.env.local` or any file containing real credentials.

## License

Private/unlicensed unless stated otherwise by the repository owner.
