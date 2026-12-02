-- Security hardening (audit block C, point 15): per-user quotas so a single
-- account (sign-up is open) cannot flood the database through the Data API.
-- Limits: 500 companies, 200 templates, 120 processing batches per hour.
-- Violations raise SQLSTATE 54000 (program_limit_exceeded), mapped in the app
-- to a neutral "limit reached" message.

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
  if window_interval is null then
    execute format('select count(*) from %I.%I where owner_id = $1', tg_table_schema, tg_table_name)
      into current_count
      using new.owner_id;
  else
    execute format(
      'select count(*) from %I.%I where owner_id = $1 and created_at > now() - $2',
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

create trigger companies_owner_quota
  before insert on public.companies
  for each row
  execute function public.enforce_owner_quota('500', '');

create trigger spreadsheet_templates_owner_quota
  before insert on public.spreadsheet_templates
  for each row
  execute function public.enforce_owner_quota('200', '');

create trigger processing_batches_owner_quota
  before insert on public.processing_batches
  for each row
  execute function public.enforce_owner_quota('120', '1 hour');
