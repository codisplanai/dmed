-- Idempotent global default template matching Nape DMED spreadsheet layout
insert into public.spreadsheet_templates (
  id,
  owner_id,
  company_id,
  name,
  storage_path,
  file_type,
  sheet_name,
  header_row,
  data_start_row
)
values (
  '00000000-0000-0000-0000-000000000001',
  null,
  null,
  'Dmed padrão (Nape)',
  null,
  'xlsx',
  null,
  4,
  5
)
on conflict (id) do nothing;

insert into public.column_mappings (
  template_id,
  field,
  column_letter,
  header_label
)
values
  ('00000000-0000-0000-0000-000000000001', 'nota', 'A', 'NFS'),
  ('00000000-0000-0000-0000-000000000001', 'cpf_titular', 'B', 'CPF TITULAR'),
  ('00000000-0000-0000-0000-000000000001', 'nome_titular', 'C', 'NOME TITULAR'),
  ('00000000-0000-0000-0000-000000000001', 'valor_titular', 'D', 'VALOR'),
  ('00000000-0000-0000-0000-000000000001', 'nasc_dependente', 'E', 'DT NASC.DEP.'),
  ('00000000-0000-0000-0000-000000000001', 'cpf_dependente', 'F', 'CPF/DEP.'),
  ('00000000-0000-0000-0000-000000000001', 'nome_dependente', 'G', 'NOME DEPENDENTE'),
  ('00000000-0000-0000-0000-000000000001', 'valor_dependente', 'H', 'VALOR')
on conflict (template_id, field) do nothing;
