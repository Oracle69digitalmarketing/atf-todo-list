-- Migration: 0005_p1_chunk_ownership_consistency.sql
-- Description: Enforce that a document_chunks row cannot reference a document
--              while claiming a different project or owner.
--
-- 0002/0003 enforce chunk -> project/owner and chunk -> document separately,
-- but nothing prevents a chunk from pairing an owned document_id with a
-- different owned project_id/owner_id. This adds a composite foreign key:
--
--   document_chunks (document_id, project_id, owner_id)
--     references documents (id, project_id, owner_id) on delete cascade
--
-- Additive only. Does not modify 0001, 0002 or 0003. NOT applied to production.

-- ---------------------------------------------------------------------------
-- 1. Unique target for the composite foreign key.
-- ---------------------------------------------------------------------------
create unique index if not exists documents_id_project_owner_unique
  on public.documents (id, project_id, owner_id);

-- ---------------------------------------------------------------------------
-- 2. Composite foreign key (idempotent).
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'fk_chunks_document_owner_project'
      and conrelid = 'public.document_chunks'::regclass
  ) then
    alter table public.document_chunks
      add constraint fk_chunks_document_owner_project
      foreign key (document_id, project_id, owner_id)
      references public.documents (id, project_id, owner_id)
      on delete cascade;
  end if;
end;
$$;

-- Pre-activation check (read-only). Must return zero rows before applying:
--   select dc.id
--   from public.document_chunks dc
--   join public.documents d on d.id = dc.document_id
--   where dc.project_id <> d.project_id
--      or dc.owner_id <> d.owner_id;
