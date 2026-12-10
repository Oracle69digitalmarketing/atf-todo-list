-- Migration: 0003_p1_4_6_security_corrections.sql
-- Description: Corrective and additive changes required by P1.4 (ingestion),
--              P1.5 (RAG retrieval) and P1.6 (frontend).
--
-- This migration preserves the applied history of 0002 and corrects a defect in
-- the P1.3 storage policy, adds citation metadata, duplicate protection and an
-- extended, hardened vector retrieval RPC.
--
-- NOTE: This migration has NOT been applied to any live/production database.

-- ---------------------------------------------------------------------------
-- 1. Storage policy correction
--
-- 0002 checked (storage.foldername(name))[1], which is the literal path segment
-- 'projects' for the convention projects/{project_id}/documents/{document_id}/...
-- The project id is the SECOND path segment. As written, the policy failed
-- closed for every legitimate upload. This recreates the policy against the
-- correct segment and keeps ownership enforced by public.projects.
-- ---------------------------------------------------------------------------
drop policy if exists "Users can CRUD own project documents storage" on storage.objects;

create policy "Users can CRUD own project documents storage" on storage.objects
  for all
  using (
    bucket_id = 'project-documents'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = 'projects'
    and (storage.foldername(name))[2] in (
      select p.id::text
      from public.projects p
      where p.owner_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'project-documents'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = 'projects'
    and (storage.foldername(name))[2] in (
      select p.id::text
      from public.projects p
      where p.owner_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Citation metadata for document chunks
--    page_number is null when the source format has no reliable pagination.
-- ---------------------------------------------------------------------------
alter table public.document_chunks
  add column if not exists page_number integer;

alter table public.document_chunks
  add column if not exists token_count integer not null default 0;

-- ---------------------------------------------------------------------------
-- 3. Duplicate-document protection (per project, per checksum)
-- ---------------------------------------------------------------------------
create unique index if not exists documents_project_sha256_unique
  on public.documents (project_id, sha256_hash);

-- ---------------------------------------------------------------------------
-- 4. Extended, hardened vector retrieval RPC
--    - schema-qualified references
--    - explicit owner and project filtering (SECURITY DEFINER safe)
--    - optional document scoping for "Documents Only" mode
--    - clamped threshold/count inputs
--    - returns document identity + citation metadata
-- ---------------------------------------------------------------------------
drop function if exists public.match_document_chunks(vector(768), float, int, uuid);

create or replace function public.match_document_chunks(
  query_embedding vector(768),
  match_threshold float,
  match_count int,
  filter_project_id uuid,
  filter_document_ids uuid[] default null
)
returns table (
  id uuid,
  document_id uuid,
  document_name text,
  chunk_index integer,
  page_number integer,
  content text,
  similarity float
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_threshold float := least(greatest(coalesce(match_threshold, 0.0), 0.0), 1.0);
  v_count integer := least(greatest(coalesce(match_count, 10), 1), 50);
begin
  return query
  select
    dc.id,
    dc.document_id,
    d.name,
    dc.chunk_index,
    dc.page_number,
    dc.content,
    1 - (dc.embedding <=> query_embedding) as similarity
  from public.document_chunks dc
  join public.documents d
    on d.id = dc.document_id
   and d.owner_id = dc.owner_id
  where dc.owner_id = auth.uid()
    and dc.project_id = filter_project_id
    and d.owner_id = auth.uid()
    and d.project_id = filter_project_id
    and (filter_document_ids is null or dc.document_id = any(filter_document_ids))
    and (1 - (dc.embedding <=> query_embedding)) > v_threshold
  order by dc.embedding <=> query_embedding asc
  limit v_count;
end;
$$;

revoke execute on function public.match_document_chunks(vector(768), float, int, uuid, uuid[]) from public;
revoke execute on function public.match_document_chunks(vector(768), float, int, uuid, uuid[]) from anon;
grant execute on function public.match_document_chunks(vector(768), float, int, uuid, uuid[]) to authenticated;
