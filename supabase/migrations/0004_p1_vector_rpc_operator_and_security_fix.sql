-- Migration: 0004_p1_vector_rpc_operator_and_security_fix.sql
-- Description: Correct the vector distance-operator resolution and harden the
--              SECURITY DEFINER search_path for match_document_chunks.
--
-- Background:
--   0002 installs pgvector into the "extensions" schema on Supabase. 0003
--   defined match_document_chunks with "set search_path = public", so the
--   distance operator (extensions.<=>) was not visible at execution time and
--   retrieval failed with:
--     operator does not exist: extensions.vector <=> extensions.vector
--
-- Strategy:
--   Keep the 0003 function signature and return contract, but:
--     * set search_path = '' (no mutable schema is implicitly searched),
--     * schema-qualify the vector type as extensions.vector(768),
--     * schema-qualify the operator explicitly as OPERATOR(extensions.<=>),
--     * fully qualify tables/functions,
--     * only return chunks for indexed documents.
--
-- This migration is additive. It does not modify 0001, 0002 or 0003, and it has
-- NOT been applied to any live/production database.
--
-- If an environment installed pgvector in a schema other than "extensions",
-- this migration fails loudly (see the guard below) rather than silently
-- creating a broken function. Create a follow-up migration for that layout.

-- ---------------------------------------------------------------------------
-- 0. Guard: require the expected pgvector namespace.
-- ---------------------------------------------------------------------------
do $$
declare
  v_namespace text;
begin
  select n.nspname
    into v_namespace
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'vector';

  if v_namespace is null then
    raise exception 'pgvector extension is not installed; apply migration 0002 first.';
  end if;

  if v_namespace <> 'extensions' then
    raise exception
      'pgvector is installed in schema "%", but this migration expects "extensions". '
      'Create an environment-specific operator-qualified migration instead.',
      v_namespace;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Remove the legacy four-argument overload if 0002 was applied without 0003.
--    Signatures are schema-qualified so resolution does not depend on the
--    migration session search_path.
-- ---------------------------------------------------------------------------
drop function if exists public.match_document_chunks(
  extensions.vector(768),
  float,
  int,
  uuid
);

-- ---------------------------------------------------------------------------
-- 2. Recreate the five-argument function with a safe, fixed search path.
--    Return columns MUST remain identical to 0003 for application callers.
-- ---------------------------------------------------------------------------
create or replace function public.match_document_chunks(
  query_embedding extensions.vector(768),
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
set search_path = ''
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
    1 - (dc.embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.document_chunks dc
  join public.documents d
    on d.id = dc.document_id
   and d.owner_id = dc.owner_id
  where dc.owner_id = auth.uid()
    and dc.project_id = filter_project_id
    and d.owner_id = auth.uid()
    and d.project_id = filter_project_id
    and d.status = 'indexed'
    and (filter_document_ids is null or dc.document_id = any(filter_document_ids))
    and (1 - (dc.embedding OPERATOR(extensions.<=>) query_embedding)) > v_threshold
  order by dc.embedding OPERATOR(extensions.<=>) query_embedding asc
  limit v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Preserve 0003 grant posture: authenticated only.
-- ---------------------------------------------------------------------------
revoke execute on function public.match_document_chunks(
  extensions.vector(768), float, int, uuid, uuid[]
) from public;
revoke execute on function public.match_document_chunks(
  extensions.vector(768), float, int, uuid, uuid[]
) from anon;
grant execute on function public.match_document_chunks(
  extensions.vector(768), float, int, uuid, uuid[]
) to authenticated;

-- Static verification helper (read-only):
--   select extname, extnamespace::regnamespace
--   from pg_extension where extname = 'vector';
--   select p.oid::regprocedure, p.proconfig
--   from pg_proc p
--   where p.pronamespace = 'public'::regnamespace
--     and p.proname = 'match_document_chunks';
