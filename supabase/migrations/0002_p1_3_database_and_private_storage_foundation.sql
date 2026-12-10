-- Migration: 0002_p1_3_database_and_private_storage_foundation.sql
-- Description: P1.3 Database and Private Storage Foundation for Project Document Intelligence
-- Scope: pgvector extension, documents table, document_chunks table, RLS policies, storage bucket, storage policies, secure match RPC.

-- Enable pgvector extension
create extension if not exists vector schema extensions;
-- Fallback if extensions schema is not standard in target environment
create extension if not exists vector;

-- Documents table
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null,
  name varchar(255) not null,
  file_path varchar(512) not null,
  mime_type varchar(128) not null,
  file_size integer not null,
  status varchar(32) default 'pending' not null,
  error_message text,
  sha256_hash varchar(64) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint documents_status_check check (status in ('pending', 'processing', 'indexed', 'failed')),
  constraint fk_documents_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

-- Document chunks table (768 dimensions for Gemini text-embedding-004)
create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  project_id uuid not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  embedding vector(768) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint document_chunks_doc_id_chunk_index_unique unique (document_id, chunk_index),
  constraint fk_chunks_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

-- Indexes
create index if not exists documents_owner_id_idx on public.documents(owner_id);
create index if not exists documents_project_id_idx on public.documents(project_id);
create index if not exists documents_status_idx on public.documents(status);

create index if not exists document_chunks_document_id_idx on public.document_chunks(document_id);
create index if not exists document_chunks_project_id_idx on public.document_chunks(project_id);
create index if not exists document_chunks_owner_id_idx on public.document_chunks(owner_id);

-- HNSW vector index for cosine similarity search
create index if not exists document_chunks_embedding_hnsw_idx
  on public.document_chunks
  using hnsw (embedding vector_cosine_ops);

-- Enable Row Level Security
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;

-- RLS Policies for Documents
drop policy if exists "Users can CRUD own documents" on public.documents;
create policy "Users can CRUD own documents" on public.documents
  for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- RLS Policies for Document Chunks
drop policy if exists "Users can CRUD own document chunks" on public.document_chunks;
create policy "Users can CRUD own document chunks" on public.document_chunks
  for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Updated_at trigger for documents
drop trigger if exists update_documents_updated_at on public.documents;
create trigger update_documents_updated_at
  before update on public.documents
  for each row execute function public.update_updated_at_column();

-- Private Storage Bucket Setup (idempotent)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-documents',
  'project-documents',
  false,
  10485760, -- 10MB limit
  array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown'];

-- Storage RLS Policies for private bucket 'project-documents'
-- Objects path convention: projects/{project_id}/documents/{document_id}/{filename}
drop policy if exists "Users can CRUD own project documents storage" on storage.objects;
create policy "Users can CRUD own project documents storage" on storage.objects
  for all
  using (
    bucket_id = 'project-documents'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] in (
      select id::text from public.projects where owner_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'project-documents'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] in (
      select id::text from public.projects where owner_id = auth.uid()
    )
  );

-- Secure Vector Similarity Retrieval RPC Function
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
security definer set search_path = public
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
  order by document_chunks.embedding <=> query_embedding asc
  limit match_count;
end;
$$;

-- Revoke execute from public/anon, grant only to authenticated
revoke execute on function public.match_document_chunks(vector(768), float, int, uuid) from public;
revoke execute on function public.match_document_chunks(vector(768), float, int, uuid) from anon;
grant execute on function public.match_document_chunks(vector(768), float, int, uuid) to authenticated;
