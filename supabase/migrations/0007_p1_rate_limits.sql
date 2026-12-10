-- Migration: 0007_p1_rate_limits.sql
-- Description: Persistent, atomic, per-user rate limiting for uploads and AI
--              requests without a paid dependency or service-role client.
--
-- Design:
--   * fixed-window counters keyed by (owner_id, action, window_start),
--   * public.consume_rate_limit() performs an atomic INSERT ... ON CONFLICT
--     DO UPDATE ... WHERE count < limit and returns the decision,
--   * executed as SECURITY DEFINER with search_path = '' and schema-qualified
--     references,
--   * direct table access is revoked from anon/authenticated; only the
--     authenticated role may execute the function.
--
-- Additive only. NOT applied to production.

create table if not exists public.action_rate_limits (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (owner_id, action, window_start)
);

alter table public.action_rate_limits enable row level security;

revoke all on public.action_rate_limits from anon;
revoke all on public.action_rate_limits from authenticated;

create or replace function public.consume_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_window timestamptz;
  v_count integer;
begin
  if v_owner is null then
    raise exception 'authentication required';
  end if;

  if p_action not in ('upload', 'ai') then
    raise exception 'unsupported rate-limit action: %', p_action;
  end if;

  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate-limit configuration';
  end if;

  v_window := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  insert into public.action_rate_limits (owner_id, action, window_start, count)
  values (v_owner, p_action, v_window, 1)
  on conflict (owner_id, action, window_start)
  do update set count = public.action_rate_limits.count + 1
  where public.action_rate_limits.count < p_limit
  returning public.action_rate_limits.count into v_count;

  if v_count is null then
    -- Limit already reached for this window.
    select arl.count
      into v_count
    from public.action_rate_limits arl
    where arl.owner_id = v_owner
      and arl.action = p_action
      and arl.window_start = v_window;

    return query
    select
      false,
      greatest(p_limit - coalesce(v_count, 0), 0),
      greatest(
        ceil(extract(epoch from (v_window + make_interval(secs => p_window_seconds) - v_now)))::integer,
        1
      );
  end if;

  return query
  select true, greatest(p_limit - v_count, 0), 0;
end;
$$;

revoke execute on function public.consume_rate_limit(text, integer, integer) from public;
revoke execute on function public.consume_rate_limit(text, integer, integer) from anon;
grant execute on function public.consume_rate_limit(text, integer, integer) to authenticated;

-- Operational note: rows are small and can be cleaned up periodically, e.g.
--   delete from public.action_rate_limits
--   where window_start < now() - interval '2 days';
