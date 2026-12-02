-- Security hardening (audit block A): server-side input limits, ownership of
-- processing_batches references, storage bucket limits and storage policy roles.
--
-- CHECK constraints are added NOT VALID: they are enforced for every new insert
-- and update, without failing on rows that may already exist. After confirming
-- there are no violating rows, they can be validated with
--   alter table <t> validate constraint <name>;

-- 1. Text length and value ranges (audit point 3)
alter table public.companies
  add constraint companies_razao_social_len check (char_length(razao_social) between 1 and 200) not valid,
  add constraint companies_nome_fantasia_len check (nome_fantasia is null or char_length(nome_fantasia) <= 200) not valid,
  add constraint companies_municipio_len check (municipio is null or char_length(municipio) <= 100) not valid,
  add constraint companies_uf_format check (uf is null or uf ~ '^[A-Z]{2}$') not valid,
  add constraint companies_settings_size check (pg_column_size(settings) <= 2048) not valid;

alter table public.spreadsheet_templates
  add constraint spreadsheet_templates_name_len check (char_length(name) between 1 and 120) not valid,
  add constraint spreadsheet_templates_sheet_name_len check (sheet_name is null or char_length(sheet_name) <= 100) not valid,
  add constraint spreadsheet_templates_storage_path_len check (storage_path is null or char_length(storage_path) <= 300) not valid,
  add constraint spreadsheet_templates_rows_positive check (header_row >= 1 and data_start_row >= 1) not valid;

alter table public.column_mappings
  add constraint column_mappings_header_label_len check (header_label is null or char_length(header_label) <= 200) not valid;

alter table public.processing_batches
  add constraint processing_batches_counts_non_negative check (
    total_files >= 0 and valid_notes >= 0 and skipped_notes >= 0 and flagged_rows >= 0 and total_value >= 0
  ) not valid;

-- 2. processing_batches may only reference the caller's own company and
--    the caller's own or a global template (audit point 6)
alter policy processing_batches_owner_all
  on public.processing_batches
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
    and (
      template_id is null
      or exists (
        select 1
        from public.spreadsheet_templates t
        where t.id = template_id
          and (t.owner_id = (select auth.uid()) or t.owner_id is null)
      )
    )
  );

-- 3. Storage bucket: max 5 MB, spreadsheet types only (audit points 3 and 11)
update storage.buckets
set
  file_size_limit = 5242880,
  allowed_mime_types = array[
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv'
  ]
where id = 'templates';

-- 4. Storage policies apply to signed-in users only (extra finding E5)
alter policy templates_storage_select on storage.objects to authenticated;
alter policy templates_storage_insert on storage.objects to authenticated;
alter policy templates_storage_update on storage.objects to authenticated;
alter policy templates_storage_delete on storage.objects to authenticated;
