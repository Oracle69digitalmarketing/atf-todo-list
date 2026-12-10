-- Migration: 0006_p1_processing_recovery.sql
-- Description: Support atomic processing claims and stale-claim recovery.
--
-- Inline serverless processing can be interrupted, leaving a document in
-- "processing" forever. These columns let the application:
--   * record when a processing attempt started,
--   * hold a per-attempt lease id,
--   * atomically claim a document with a conditional UPDATE,
--   * allow the owner to recover only claims older than the stale timeout.
--
-- Additive only. NOT applied to production.

alter table public.documents
  add column if not exists processing_started_at timestamptz;

alter table public.documents
  add column if not exists processing_lease_id uuid;

create index if not exists documents_processing_started_at_idx
  on public.documents (processing_started_at)
  where status = 'processing';

-- The application uses a single conditional UPDATE as the atomic claim:
--   update public.documents
--      set status = 'processing',
--          processing_started_at = now(),
--          processing_lease_id = <lease>,
--          error_message = null
--    where id = <id>
--      and owner_id = auth.uid()
--      and (
--        status in ('pending','failed')
--        or (status = 'processing' and processing_started_at < now() - interval '10 minutes')
--        or (status = 'processing' and processing_started_at is null)
--      );
-- Only one concurrent request can commit that row transition.
