# ATF Universal Task Manager — P1.1 Architecture and Security Audit

**Document Version:** 1.0.0
**Audit Date:** December 6, 2026
**Project Context:** ATF Universal Task Manager (`atf-todo-list`)
**Repository:** `Oracle69digitalmarketing/atf-todo-list`
**Supabase Project Reference:** `rswcflbnybsfshtvdjzo`
**Auditor Role:** Senior Full-Stack Software Architect, Supabase Security Engineer, and RAG Systems Engineer

---

## 1. Executive Summary

This audit evaluates the existing P0 implementation of the **ATF Universal Task Manager** to establish a secure, robust technical foundation for **P1: Project Document Intelligence**.

P1 extends ATF into a project-aware productivity assistant supporting two distinct operational modes:
1. **Mode 1 (Documents Only):** Answers questions strictly using documents explicitly uploaded to a designated document collection, providing exact source citations and strict abstention when evidence is lacking.
2. **Mode 2 (Project Workspace):** Answers questions using authorized project documents and project execution context (tasks, subtasks, priorities, metadata), grounding responses while distinguishing verified facts from suggested inferences.

Our review covers repository architecture, authentication, Supabase database schemas and Row Level Security (RLS) policies, document storage readiness, document processing pipelines, RAG architecture, AI data protection, and testing strategy.

### Key Audit Conclusions:
- **P0 Foundation:** The P0 architecture is exceptionally disciplined, leveraging Next.js App Router, Server Actions, Supabase SSR cookie session management, Zod input validation, and robust relational ownership modeling in PostgreSQL.
- **Database & RLS Integrity:** The core database migration (`0001_initial.sql`) implements rigorous RLS policies and composite foreign keys (`projects(id, owner_id)`) preventing cross-tenant data leakage. However, live Supabase deployment enforcement remains **UNKNOWN** pending direct remote verification.
- **P1 Gaps:** Supabase Storage buckets, vector database capabilities (`pgvector`), document parsing pipelines (PDF/DOCX/TXT), embedding generation, and vector retrieval functions are entirely **MISSING** and must be built.
- **Security Prerequisite:** The Supabase middleware hardening recently completed (`middleware.ts` & `middleware.ts` client checks) successfully eliminates silent fallback vulnerabilities, establishing a reliable security perimeter for P1.

---

## 2. Actual Existing Architecture

| Component / Layer | Implementation Details | Evidence & File Path | Status |
|---|---|---|---|
| **Framework & UI** | Next.js 16.5.0 (App Router), React 19.3.1, Tailwind CSS v4 | `package.json`, `src/app/layout.tsx`, `src/app/dashboard/page.tsx` | **VERIFIED** |
| **Validation & Schema** | Zod v3.24.0 schema validation for auth, projects, tasks, subtasks | `src/lib/validations.ts` | **VERIFIED** |
| **Database ORM** | Drizzle ORM (`@/db`) with `pg` node-postgres pool and `.env.local` config | `src/db/index.ts`, `src/db/schema.ts` | **VERIFIED** |
| **Authentication** | Supabase Auth (Email/Password), Server Actions (`signUp`, `signIn`, `signOut`) | `src/actions/auth.ts`, `src/app/login/page.tsx`, `src/app/signup/page.tsx` | **VERIFIED** |
| **Session & Middleware** | Supabase SSR (`@supabase/ssr`), session token refresh, route protection | `src/middleware.ts`, `src/lib/supabase/middleware.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts` | **VERIFIED** |
| **Business Logic / Actions** | Server Actions (`'use server'`) verifying `supabase.auth.getUser()` and scoping queries by `owner_id` | `src/actions/projects.ts`, `src/actions/tasks.ts` | **VERIFIED** |
| **Testing** | Vitest unit and integration tests covering validation schemas and ownership mock logic | `tests/unit.test.ts`, `tests/integration.test.ts` | **VERIFIED** |

---

## 3. Existing Database and Ownership Model

The relational data model defined in `supabase/migrations/0001_initial.sql` and mirrored in `src/db/schema.ts` consists of four primary tables:

1. **`profiles`**:
   - `id` (uuid, PK, references `auth.users(id)` onDelete cascade)
   - `display_name` (varchar 255)
   - Timestamps (`created_at`, `updated_at`)
2. **`projects`**:
   - `id` (uuid, PK, default `gen_random_uuid()`)
   - `owner_id` (uuid, NOT NULL, references `profiles(id)` onDelete cascade)
   - `name`, `description`, `status`, `color`
   - **Composite Unique Constraint:** `constraint projects_id_owner_id_unique unique (id, owner_id)` — *Crucial for enforcing foreign key relationships from child tables.*
3. **`tasks`**:
   - `id` (uuid, PK)
   - `owner_id` (uuid, NOT NULL, references `profiles(id)` onDelete cascade)
   - `project_id` (uuid, NOT NULL)
   - `title`, `description`, `status`, `priority`, `due_date`, `position`, `completed_at`
   - **Composite Foreign Key:** `constraint fk_tasks_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade` — *Ensures that a task cannot be associated with a project owned by a different user.*
4. **`subtasks`**:
   - `id` (uuid, PK)
   - `task_id` (uuid, NOT NULL, references `tasks(id)` onDelete cascade)
   - `title`, `is_completed`, `position`

---

## 4. Supabase RLS and Authorization Findings

| Table / Policy | Implementation & Scope | Security Classification | Recommended Action |
|---|---|---|---|
| **`profiles`** | `auth.uid() = id` for SELECT, UPDATE, INSERT | **VERIFIED** (Migration SQL) | Verify trigger `handle_new_user` handles profile creation securely. |
| **`projects`** | `auth.uid() = owner_id` for ALL operations (`USING` & `WITH CHECK`) | **VERIFIED** (Migration SQL) | Maintain strict `owner_id` verification in all future P1 project tables. |
| **`tasks`** | `auth.uid() = owner_id` for ALL operations (`USING` & `WITH CHECK`) | **VERIFIED** (Migration SQL) | Ensure vector embeddings and document tables tie directly to `owner_id` and `project_id`. |
| **`subtasks`** | `exists (select 1 from public.tasks where public.tasks.id = public.subtasks.task_id and public.tasks.owner_id = auth.uid())` | **VERIFIED** (Migration SQL) | Use identical exists-based RLS patterns for document chunks and retrieval tables. |

*Note on Live Deployment:* While SQL migration policies are **VERIFIED**, live application enforcement in the hosted Supabase instance (`rswcflbnybsfshtvdjzo`) is classified as **UNKNOWN** until automated integration test runs against the live environment confirm policy enforcement.

---

## 5. Document Storage Readiness

Supabase Storage is **NOT** currently configured in the codebase.

- **Current State:** Zero storage bucket definitions, upload handlers, or storage client utilities exist.
- **Requirements for P1:**
  - Introduce a private Supabase Storage bucket named `project-documents`.
  - **Path Structure:** `projects/{project_id}/documents/{file_id}/{filename}` (ensures project-level isolation).
  - **Storage RLS / Policies:** Restrict bucket access so authenticated users can only upload, read, or delete objects where they own the parent project (`projects.owner_id = auth.uid()`).
  - **Metadata Table:** Create a relational `documents` table tracking file metadata, extraction status, chunk count, and SHA-256 hash.

---

## 6. Document Processing Architecture

To support Mode 1 and Mode 2 intelligence, a robust document ingestion and processing pipeline must be added:
1. **Supported Formats:** PDF (`pdf-parse` or `@supabase/pdf-js`), DOCX (`mammoth`), TXT, and Markdown (`.md`).
2. **Extraction & Normalization:** Server action or background worker extracts raw text, strips control characters, and normalizes whitespace.
3. **Chunking Strategy:** Token-aware chunking (e.g., 500-token chunks with 50-token overlap) using recursive character text splitters to preserve contextual boundaries.
4. **Metadata Enrichment:** Each chunk must record `document_id`, `project_id`, `owner_id`, `chunk_index`, and `token_count`.
5. **Status Tracking:** Document statuses: `pending`, `processing`, `indexed`, `failed`.

---

## 7. RAG Architecture

- **Vector Database:** PostgreSQL with the `pgvector` extension enabled (`create extension if not exists vector;`).
- **Embedding Model:** Gemini Embedding API (`text-embedding-004`) or OpenAI `text-embedding-3-small` (aligning with Gemini ecosystem, `@google/genai` or direct API integration is recommended).
- **Vector Storage Schema (`document_chunks` table):**
  - `id` (uuid, PK)
  - `document_id` (uuid, references `documents(id)` onDelete cascade)
  - `project_id` (uuid, references `projects(id)` onDelete cascade)
  - `owner_id` (uuid, references `profiles(id)` onDelete cascade)
  - `content` (text)
  - `embedding` (vector(768) or vector(1536))
  - `metadata` (jsonb)
- **Retrieval Mechanism:** Custom Postgres RPC function (`match_document_chunks`) performing cosine similarity search (`embedding <=> query_embedding`), filtered strictly by `project_id` and verified against `owner_id`.
- **Mode Isolation:**
  - *Mode 1 (Documents Only):* SQL query limits search space exclusively to `document_chunks` for the specified project.
  - *Mode 2 (Project Workspace):* Retrieves document chunks AND queries `projects`, `tasks`, and `subtasks` for comprehensive context construction.

---

## 8. AI Reliability and Data Protection

- **Grounded Generation:** System prompts must instruct the LLM to cite exact document titles and passage snippets.
- **Strict Abstention:** When similarity scores fall below threshold or evidence is insufficient, the model must output: *"I cannot answer this question based on the provided project documents."*
- **Tenant Isolation:** All retrieval RPC functions must enforce `owner_id = auth.uid()` at the database level, preventing cross-tenant or cross-project data leakage even if application-layer filters fail.
- **Prompt Injection Defense:** Input documents must be treated as untrusted data; system instructions must clearly separate user prompts from ingested document text (e.g., using XML tags `<document_content>`).

---

## 9. Reusable Existing Components and Dependencies

- **Supabase SSR Clients:** `src/lib/supabase/server.ts` and `src/lib/supabase/middleware.ts` provide authenticated server contexts.
- **Zod Validation Framework:** `src/lib/validations.ts` can be extended with `documentSchema` and `ragQuerySchema`.
- **Server Action Pattern:** `src/actions/projects.ts` demonstrates how to authenticate users via `supabase.auth.getUser()` and scope queries by `owner_id`.
- **Drizzle ORM Setup:** `src/db/index.ts` and `src/db/schema.ts` provide the foundation for adding `documents` and `document_chunks` tables.

---

## 10. Identified Gaps and Risks

| Gap / Risk | Severity | Description & Impact | Recommended Remediation |
|---|---|---|---|
| **Missing Vector Extension** | High | `pgvector` not enabled in current database migrations. | Add migration enabling `vector` extension and creating embedding tables. |
| **Missing Storage Infrastructure** | High | No storage buckets or upload policies defined. | Provision `project-documents` private bucket with RLS policies. |
| **No Document Parsing Libs** | Medium | PDF/DOCX parsing packages not installed in `package.json`. | Install lightweight parsers (`pdf-parse`, `mammoth`). |
| **Unverified Live RLS** | High | Database RLS policies verified in code only, not live DB. | Run automated integration tests against live Supabase instance. |

---

## 11. Recommended Database Changes

Create a new migration (`0002_p1_document_intelligence.sql`):
1. Enable extension: `create extension if not exists vector;`
2. Create `documents` table with foreign keys to `projects` and `profiles`.
3. Create `document_chunks` table with `embedding vector(768)` and foreign keys.
4. Enable RLS on `documents` and `document_chunks`.
5. Create RLS policies enforcing `owner_id = auth.uid()` and parent project ownership.
6. Create RPC function `match_document_chunks` for cosine similarity matching with tenant filtering.

---

## 12. Recommended Application Components and Routes

- **New Server Actions (`src/actions/documents.ts` & `src/actions/ai.ts`):**
  - `uploadDocument(projectId, formData)`
  - `deleteDocument(documentId)`
  - `queryProjectAssistant(projectId, query, mode)`
- **New UI Components (`src/components/project-intelligence/...`):**
  - `DocumentUploadModal.tsx`
  - `DocumentList.tsx`
  - `AssistantChatPanel.tsx` (supporting Mode 1 and Mode 2 toggles with citation views).

---

## 13. Testing and Acceptance Criteria

- **Test Coverage Requirements:**
  - Unit tests for chunking and Zod validation of document uploads.
  - Integration tests verifying two-account isolation (User A cannot query User B's documents).
  - Mode 1 abstention tests (verifying model refuses to answer out-of-document queries).
  - Regression tests for P0 CRUD actions (`tests/unit.test.ts`, `tests/integration.test.ts`).

---

## 14. Phased P1 Implementation Roadmap

- **Milestone 1:** Database Schema & Storage Setup (`pgvector`, `documents`, `document_chunks`, private storage bucket, RLS policies).
- **Milestone 2:** Document Ingestion & Parsing Pipeline (PDF/DOCX extraction, chunking, embedding generation).
- **Milestone 3:** RAG Retrieval & Similarity Search RPC (secure RPC function, metadata filtering).
- **Milestone 4:** AI Assistant UI & Integration (Mode 1 / Mode 2 toggle, grounded responses, citation rendering, abstention handling).

---

## 15. Cost-Conscious Infrastructure Recommendations

- **Embedding & LLM:** Utilize Gemini API (Gemini Flash for fast RAG generation and `text-embedding-004` for cost-efficient embeddings).
- **Storage:** Use Supabase Storage (tier-included private buckets) without introducing external vector DB SaaS (Pinecone/Milvus), keeping the architecture unified inside Supabase PostgreSQL (`pgvector`).

---

## Audit Sign-Off
- **Audit Completed:** YES
- **Exact File Path:** `ATF_P1_Architecture_and_Security_Audit.md`
- **Read-Only Compliance:** Strictly maintained; no source files or schemas modified.
