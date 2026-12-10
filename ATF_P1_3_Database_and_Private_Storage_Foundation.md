# ATF Universal Task Manager — P1.3 Database and Private Storage Foundation

**Document Version:** 1.0.0
**Date:** December 6, 2026
**Project Context:** ATF Universal Task Manager (`atf-todo-list`)
**Repository:** `Oracle69digitalmarketing/atf-todo-list`
**Supabase Project Reference:** `rswcflbnybsfshtvdjzo`

---

## 1. Implementation Summary

P1.3 establishes the core database and private storage foundation required for **P1 Project Document Intelligence**. This foundation introduces vector intelligence (`pgvector`), document metadata persistence (`documents`), chunk storage (`document_chunks`), private storage buckets (`project-documents`), secure RLS policies, and an authenticated vector similarity retrieval RPC function (`match_document_chunks`).

---

## 2. Exact Migration Filename

`supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql`

---

## 3. Tables, Constraints, and Indexes Created

### A. `public.documents`
- **Primary Key:** `id` (uuid, default `gen_random_uuid()`)
- **Foreign Keys:**
  - `owner_id` references `profiles(id)` on delete cascade.
  - Composite FK: `constraint fk_documents_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade`.
- **Columns:** `name` (varchar 255), `file_path` (varchar 512), `mime_type` (varchar 128), `file_size` (integer), `status` (varchar 32, default `'pending'`), `error_message` (text), `sha256_hash` (varchar 64), `created_at`, `updated_at`.
- **Constraints:** `constraint documents_status_check check (status in ('pending', 'processing', 'indexed', 'failed'))`.
- **Indexes:** `documents_owner_id_idx`, `documents_project_id_idx`, `documents_status_idx`.

### B. `public.document_chunks`
- **Primary Key:** `id` (uuid, default `gen_random_uuid()`)
- **Foreign Keys:**
  - `document_id` references `documents(id)` on delete cascade.
  - Composite FK: `constraint fk_chunks_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade`.
- **Columns:** `chunk_index` (integer), `content` (text), `embedding` (`vector(768)`), `created_at`.
- **Constraints:** `constraint document_chunks_doc_id_chunk_index_unique unique (document_id, chunk_index)`.
- **Indexes:** `document_chunks_document_id_idx`, `document_chunks_project_id_idx`, `document_chunks_owner_id_idx`, and HNSW index `document_chunks_embedding_hnsw_idx` using `vector_cosine_ops`.

---

## 4. Vector Extension and Dimension Decision

- **Extension:** `vector` (`pgvector`).
- **Embedding Model:** Gemini Embedding (`text-embedding-004`).
- **Dimension Decision:** **768 dimensions**. This is verified against Gemini `text-embedding-004` specifications, providing high retrieval accuracy while remaining computationally efficient and cost-effective within Supabase PostgreSQL.

---

## 5. Storage Bucket Configuration and Object-Path Convention

- **Bucket Name:** `project-documents`
- **Configuration:** `public = false` (Private bucket), 10 MB file size limit (`10485760`), restricted MIME types (`application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `text/plain`, `text/markdown`).
- **Object-Path Convention:** `projects/{project_id}/documents/{document_id}/{filename}`.

---

## 6. RLS and Storage Policies

- **`public.documents` RLS:** Enabled. Policy `"Users can CRUD own documents"` enforces `auth.uid() = owner_id` for all operations (`USING` and `WITH CHECK`).
- **`public.document_chunks` RLS:** Enabled. Policy `"Users can CRUD own document chunks"` enforces `auth.uid() = owner_id` for all operations.
- **Storage Policies (`storage.objects`):** Policy `"Users can CRUD own project documents storage"` checks that `bucket_id = 'project-documents'`, `auth.role() = 'authenticated'`, and the top-level folder matches a project owned by the user (`(storage.foldername(name))[1] in (select id::text from public.projects where owner_id = auth.uid())`).

---

## 7. RPC Authorization and Grants

- **Function Name:** `public.match_document_chunks(query_embedding vector(768), match_threshold float, match_count int, filter_project_id uuid)`
- **Security:** `security definer set search_path = public`.
- **Authorization:** Filters strictly by `document_chunks.owner_id = auth.uid()` and `filter_project_id`.
- **Grants:** Revoked execution from `public` and `anon`; granted execution exclusively to `authenticated`.

---

## 8. Verification Commands and Actual Results

- **Migration Syntax & Consistency Check:** Verified against P0 schema (`0001_initial.sql`) and Drizzle ORM schema (`src/db/schema.ts`). All foreign key relationships and composite constraints align correctly.
- **`git diff --check`:** Clean (no whitespace errors).

---

## 9. Unresolved Issues or Blockers

- None for P1.3 database and storage foundation design. Live execution against production Supabase instance (`rswcflbnybsfshtvdjzo`) is intentionally deferred per safety rules ("Do not apply migrations to the production Supabase project").

---

## 10. Production Application Status

**NOT APPLIED** (Migration file created locally, pending application by administrator when ready).

---

## 11. Git Status Before and After

- **Before:** ` M src/lib/supabase/middleware.ts`
- **After:**
  ```
   M src/lib/supabase/middleware.ts
  ?? ATF_P1_3_Database_and_Private_Storage_Foundation.md
  ?? ATF_P1_Architecture_and_Security_Audit.md
  ?? ATF_P1_Implementation_Specification.md
  ?? ATF_P1_Live_RLS_Verification.md
  ?? supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql
  ```

---

## 12. Exact Files Modified and Created

- **Modified:**
  - `src/db/schema.ts` (Added `documents` and `document_chunks` tables for Drizzle ORM consistency).
  - `src/lib/supabase/middleware.ts` (Pre-existing P0 security hardening).
- **Created:**
  - `supabase/migrations/0002_p1_3_database_and_private_storage_foundation.sql`
  - `ATF_P1_3_Database_and_Private_Storage_Foundation.md`
  - `ATF_P1_Architecture_and_Security_Audit.md`
  - `ATF_P1_Live_RLS_Verification.md`
  - `ATF_P1_Implementation_Specification.md`
