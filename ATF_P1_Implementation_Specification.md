# ATF Universal Task Manager — P1 Project Document Intelligence
## Architecture and Implementation Specification

**Document Version:** 1.0.0
**Date:** December 6, 2026
**Project Context:** ATF Universal Task Manager (`atf-todo-list`)
**Repository:** `Oracle69digitalmarketing/atf-todo-list`
**Supabase Project Reference:** `rswcflbnybsfshtvdjzo`

---

## Status Definitions

To maintain absolute clarity, all components, features, and capabilities in this specification are classified using the following standard states:
- **CURRENT:** Existing in the P0 baseline implementation.
- **PLANNED:** Designed and specified for P1 implementation.
- **IMPLEMENTED:** Code written but not yet deployed/verified.
- **TESTED:** Executed against test suites (unit or integration).
- **VERIFIED:** Confirmed working in staging or production.
- **UNKNOWN:** Requires further investigation or live database/API introspection.

---

## 1. Executive Summary & Architecture Overview

The P1 Project Document Intelligence upgrade transforms ATF from a task and project tracker into an intelligent, project-aware workspace assistant. P1 introduces two distinct RAG-powered operational modes:
1. **Mode 1 (Documents Only):** Answers questions relying exclusively on documents explicitly attached to a project document collection, providing strict source citations and enforced abstention when evidence is absent.
2. **Mode 2 (Project Workspace):** Answers questions combining authorized project documents and live execution context (tasks, subtasks, priorities, and deadlines), grounding answers with explicit citations while distinguishing verified facts from inferred suggestions.

---

## 2. Database Schema & Migration Specification

### A. Required Database Extensions (`PLANNED`)
- `pgvector`: Required for storing and querying high-dimensional vector embeddings.
  ```sql
  create extension if not exists vector;
  ```

### B. `documents` Table (`PLANNED`)
Tracks metadata for all uploaded project documents.
```sql
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null,
  name varchar(255) not null,
  file_path varchar(512) not null,
  file_size integer not null,
  mime_type varchar(128) not null,
  status varchar(32) default 'pending' not null, -- pending, processing, indexed, failed
  error_message text,
  chunk_count integer default 0 not null,
  sha256_hash varchar(64) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint fk_documents_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);
```

### C. `document_chunks` Table (`PLANNED`)
Stores text chunks and vector embeddings for semantic retrieval.
```sql
create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  project_id uuid not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  embedding vector(768) not null, -- 768 dimensions for Gemini text-embedding-004
  chunk_index integer not null,
  token_count integer not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint fk_chunks_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);
```

### D. Indexes & Constraints (`PLANNED`)
```sql
create index if not exists documents_owner_id_idx on public.documents(owner_id);
create index if not exists documents_project_id_idx on public.documents(project_id);
create index if not exists document_chunks_project_id_idx on public.document_chunks(project_id);
create index if not exists document_chunks_owner_id_idx on public.document_chunks(owner_id);
-- HNSW index for fast approximate nearest neighbor search
create index if not exists document_chunks_embedding_hnsw_idx
  on public.document_chunks
  using hnsw (embedding vector_cosine_ops);
```

### E. Row Level Security & Policies (`PLANNED`)
```sql
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;

-- Documents RLS
create policy "Users can CRUD own documents" on public.documents
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Document Chunks RLS
create policy "Users can CRUD own document chunks" on public.document_chunks
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
```

---

## 3. Storage Architecture (`PLANNED`)

- **Bucket Name:** `project-documents` (Private access).
- **Object Path Structure:** `projects/{project_id}/documents/{document_id}/{filename}`.
- **Storage RLS Policies:**
  - `INSERT / SELECT / DELETE`: Enforced by checking that the authenticated user owns the project referenced in the storage object path prefix (`bucket_id = 'project-documents'` and path matches project ownership).

---

## 4. Ingestion & Document Processing Pipeline (`PLANNED`)

1. **File Validation:**
   - Allowed MIME types: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `text/plain`, `text/markdown`.
   - Maximum file size: 10 MB per file.
2. **Text Extraction:**
   - PDF: `pdf-parse`.
   - DOCX: `mammoth`.
   - TXT/Markdown: Direct string decoding.
3. **Chunking & Metadata:**
   - Recursive character text splitting (target chunk size: 500 tokens, overlap: 50 tokens).
   - Compute SHA-256 hash for duplicate detection.
4. **Status & Failure Handling:**
   - Initial status `pending` → `processing` → `indexed` (on success) or `failed` (with `error_message` recorded on exception).

---

## 5. AI & RAG Retrieval Architecture (`PLANNED`)

- **Embedding Model:** Gemini Embedding (`text-embedding-004`, 768 dimensions).
- **Secure Similarity Search RPC (`match_document_chunks`):**
  ```sql
  create or replace function public.match_document_chunks(
    query_embedding vector(768),
    match_threshold float,
    match_count int,
    filter_project_id uuid
  )
  returns table (
    id uuid,
    document_id uuid,
    content text,
    similarity float
  )
  language plpgsql
  security definer
  as $$
  begin
    return query
    select
      document_chunks.id,
      document_chunks.document_id,
      document_chunks.content,
      1 - (document_chunks.embedding <=> query_embedding) as similarity
    from document_chunks
    where document_chunks.owner_id = auth.uid()
      and document_chunks.project_id = filter_project_id
      and (1 - (document_chunks.embedding <=> query_embedding)) > match_threshold
    order by document_chunks.embedding <=> query_embedding
    asc
    limit match_count;
  end;
  $$;
  ```
- **Abstention Logic:** If no chunks exceed `match_threshold` (e.g. 0.70), return an empty context and trigger strict abstention: *"I cannot answer this question based on the provided project documents."*

---

## 6. Product Experience & Modes (`PLANNED`)

### Mode 1: Documents Only
- Searches *only* `document_chunks` for the active project.
- Generates responses citing exact document names and quoted passages.
- Refuses to reference tasks, project metadata, or general world knowledge.

### Mode 2: Project Workspace
- Searches `document_chunks` AND queries project metadata, tasks, and subtasks.
- Synthesizes document facts with live project execution context.
- Explicitly distinguishes documented facts from inferred suggestions.

---

## 7. Security & Compliance Findings (`CURRENT` vs `PLANNED`)

- **CURRENT P0 Findings:**
  - RLS enabled on `profiles`, `projects`, `tasks`, `subtasks` (`VERIFIED` in migration).
  - Anonymous table privileges revoked (`VERIFIED`).
  - Cross-account read isolation tested successfully for projects and tasks (`VERIFIED`).
  - Subtask isolation verified via relational exists checks (`VERIFIED`).
- **P1 Additional Security Requirements:**
  - Enforce project-level scoping on all storage policies and vector search RPCs.
  - Rate-limit document uploads and AI query server actions to prevent API abuse.

---

## 8. Implementation Milestones (`PLANNED`)

### Milestone 1: Database Schema & Storage Setup
- **Changes:** Add migration `0002_p1_document_intelligence.sql` (`pgvector`, `documents`, `document_chunks`, RLS policies, `match_document_chunks` RPC). Create private storage bucket `project-documents`.
- **Dependencies:** None.
- **Verification:** Run migration against staging DB; test RLS via authenticated client queries.

### Milestone 2: Ingestion & Embedding Pipeline
- **Changes:** Implement document extraction utility (`pdf-parse`, `mammoth`), chunking logic, and Gemini embedding generation.
- **Dependencies:** Milestone 1.
- **Verification:** Unit tests for chunking and hashing; integration test uploading sample PDF.

### Milestone 3: RAG Retrieval & AI Assistant Actions
- **Changes:** Implement Server Actions for document upload, deletion, and RAG querying (Mode 1 & Mode 2).
- **Dependencies:** Milestone 2.
- **Verification:** Integration tests verifying two-account isolation and correct abstention behavior.

### Milestone 4: Frontend UI & Chat Panel
- **Changes:** Add document upload modal, document list view, and AI Assistant chat panel with mode toggling and citation rendering.
- **Dependencies:** Milestone 3.
- **Verification:** End-to-end user testing.

---

## 9. Cost & Infrastructure Recommendations

- **Storage & Vector DB:** Fully hosted inside Supabase PostgreSQL (`pgvector` and Supabase Storage), utilizing existing infrastructure without external SaaS vector databases (zero new monthly SaaS costs).
- **AI Models:** Gemini Flash for cost-effective RAG reasoning and `text-embedding-004` for embeddings.
