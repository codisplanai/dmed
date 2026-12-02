-- Harden search_path on trigger function, wrap auth.uid() in (select auth.uid()), and index foreign keys

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create index if not exists idx_spreadsheet_templates_owner_id
  on public.spreadsheet_templates (owner_id);

create index if not exists idx_spreadsheet_templates_company_id
  on public.spreadsheet_templates (company_id);

create index if not exists idx_processing_batches_owner_id
  on public.processing_batches (owner_id);

create index if not exists idx_processing_batches_company_id
  on public.processing_batches (company_id);

create index if not exists idx_processing_batches_template_id
  on public.processing_batches (template_id);

alter policy companies_owner_all
  on public.companies
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

alter policy processing_batches_owner_all
  on public.processing_batches
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

alter policy spreadsheet_templates_select
  on public.spreadsheet_templates
  to authenticated
  using (owner_id = (select auth.uid()) or owner_id is null);

alter policy spreadsheet_templates_insert
  on public.spreadsheet_templates
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      company_id is null
      or exists (
        select 1
        from public.companies c
        where c.id = company_id
          and c.owner_id = (select auth.uid())
      )
    )
  );

alter policy spreadsheet_templates_update
  on public.spreadsheet_templates
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (
      company_id is null
      or exists (
        select 1
        from public.companies c
        where c.id = company_id
          and c.owner_id = (select auth.uid())
      )
    )
  );

alter policy spreadsheet_templates_delete
  on public.spreadsheet_templates
  to authenticated
  using (owner_id = (select auth.uid()));

alter policy column_mappings_select
  on public.column_mappings
  to authenticated
  using (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and (t.owner_id = (select auth.uid()) or t.owner_id is null)
    )
  );

alter policy column_mappings_insert
  on public.column_mappings
  to authenticated
  with check (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = (select auth.uid())
    )
  );

alter policy column_mappings_update
  on public.column_mappings
  to authenticated
  using (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = (select auth.uid())
    )
  );

alter policy column_mappings_delete
  on public.column_mappings
  to authenticated
  using (
    exists (
      select 1
      from public.spreadsheet_templates t
      where t.id = template_id
        and t.owner_id = (select auth.uid())
    )
  );
