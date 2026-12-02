-- Per-company parser behavior settings. Empty object = original parser behavior.
alter table public.companies
  add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.companies
  add constraint companies_settings_is_object check (jsonb_typeof(settings) = 'object');
