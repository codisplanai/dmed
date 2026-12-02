-- Dmed NFS-e initial schema, RLS policies, and storage bucket

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cnpj text not null check (cnpj ~ '^\d{14}$'),
  razao_social text not null,
  nome_fantasia text,
  municipio text,
  uf char(2),
  padrao_xml text not null default 'auto' check (padrao_xml in ('auto', 'abrasf_1', 'abrasf_2', 'nacional')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, cnpj)
);

create trigger companies_set_updated_at
  before update on public.companies
  for each row
  execute function public.set_updated_at();

create table public.spreadsheet_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid null references public.companies(id) on delete cascade,
  name text not null,
  storage_path text,
  file_type text check (file_type in ('xlsx', 'csv')),
  sheet_name text,
  header_row int not null default 1,
  data_start_row int not null default 2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger spreadsheet_templates_set_updated_at
  before update on public.spreadsheet_templates
  for each row
  execute function public.set_updated_at();

create table public.column_mappings (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.spreadsheet_templates(id) on delete cascade,
  field text not null check (
    field in (
      'nota',
      'cpf_titular',
      'nome_titular',
      'valor_titular',
      'nasc_dependente',
      'cpf_dependente',
      'nome_dependente',
      'valor_dependente'
    )
  ),
  column_letter text not null check (column_letter ~ '^[A-Z]{1,3}$'),
  header_label text,
  unique (template_id, field)
);

create table public.processing_batches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id uuid null references public.companies(id) on delete set null,
  template_id uuid null references public.spreadsheet_templates(id) on delete set null,
  total_files int not null,
  valid_notes int not null,
  skipped_notes int not null,
  flagged_rows int not null,
  total_value numeric(14,2) not null,
  created_at timestamptz not null default now()
);

alter table public.companies enable row level security;
alter table public.spreadsheet_templates enable row level security;
alter table public.column_mappings enable row level security;
alter table public.processing_batches enable row level security;

create policy companies_owner_all
  on public.companies
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy processing_batches_owner_all
  on public.processing_batches
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy spreadsheet_templates_select
  on public.spreadsheet_templates
  for select
  using (owner_id = auth.uid() or owner_id is null);

create policy spreadsheet_templates_insert
  on public.spreadsheet_templates
  for insert
  with check (
    owner_id = auth.uid()
    and (
      company_id is null
      or exists (
        select 1
        from public.companies c
        where c.id = company_id
          and c.owner_id = auth.uid()
      )
    )
  );

create policy spreadsheet_templates_update
  on public.spreadsheet_templates
  for update
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and (
      company_id is null
      or exists (
        select 1
        from public.companies c
        where c.id = company_id
          and c.owner_id = auth.uid()
      )
    )
  );

create policy spreadsheet_templates_delete
  on public.spreadsheet_templates
  for delete
  using (owner_id = auth.uid());

create policy column_mappings_select
  on public.column_mappings
  for select
  using (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and (t.owner_id = auth.uid() or t.owner_id is null)
    )
  );

create policy column_mappings_insert
  on public.column_mappings
  for insert
  with check (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = auth.uid()
    )
  );

create policy column_mappings_update
  on public.column_mappings
  for update
  using (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = auth.uid()
    )
  );

create policy column_mappings_delete
  on public.column_mappings
  for delete
  using (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = auth.uid()
    )
  );

insert into storage.buckets (id, name, public)
values ('templates', 'templates', false)
on conflict (id) do nothing;

create policy templates_storage_select
  on storage.objects
  for select
  using (
    bucket_id = 'templates'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy templates_storage_insert
  on storage.objects
  for insert
  with check (
    bucket_id = 'templates'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy templates_storage_update
  on storage.objects
  for update
  using (
    bucket_id = 'templates'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'templates'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy templates_storage_delete
  on storage.objects
  for delete
  using (
    bucket_id = 'templates'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
