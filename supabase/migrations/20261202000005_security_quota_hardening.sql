-- Fix for the per-user quotas (migration 20261202000004):
-- 1. The rolling-window quota counted rows by created_at, which the client
--    could set to a past date so new rows never counted. The trigger now
--    forces created_at to the server time before counting.
-- 2. Concurrent inserts could all pass the count before any of them was
--    stored. A transaction-scoped advisory lock per (table, owner) now
--    serializes the check for each user.

create or replace function public.enforce_owner_quota()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_count integer;
  max_rows integer := tg_argv[0]::integer;
  window_interval interval := nullif(tg_argv[1], '')::interval;
begin
  -- Serialize quota checks for this user on this table until the transaction ends
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(tg_table_name),
    pg_catalog.hashtext(coalesce(new.owner_id::text, ''))
  );

  if window_interval is null then
    execute format('select count(*) from %I.%I where owner_id = $1', tg_table_schema, tg_table_name)
      into current_count
      using new.owner_id;
  else
    -- Never trust a client-supplied timestamp for the rolling window
    new.created_at := pg_catalog.now();
    execute format(
      'select count(*) from %I.%I where owner_id = $1 and created_at > pg_catalog.now() - $2',
      tg_table_schema,
      tg_table_name
    )
      into current_count
      using new.owner_id, window_interval;
  end if;

  if current_count >= max_rows then
    raise exception 'quota exceeded for %', tg_table_name
      using errcode = '54000';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_owner_quota() from public, anon, authenticated;

-- 3. The owner policy on processing_batches allows UPDATE, so a client could
--    backdate created_at on rows it already inserted and free up quota.
--    created_at is now immutable after insert. (A column-level REVOKE would
--    not work: the table-level UPDATE grant to authenticated still applies.)
create or replace function public.keep_created_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.created_at := old.created_at;
  return new;
end;
$$;

revoke execute on function public.keep_created_at() from public, anon, authenticated;

create trigger processing_batches_keep_created_at
  before update on public.processing_batches
  for each row
  execute function public.keep_created_at();
