-- Dados do declarante e do responsável pelo preenchimento usados para gerar o
-- arquivo .txt de importação do PGD Dmed (CNES, CPF do responsável perante o
-- CNPJ, nome/CPF/telefone/e-mail de quem preenche). Não são dados de paciente.
-- Guardados como jsonb, como `settings`, e normalizados no cliente
-- (src/dmed/declarante.ts).

alter table public.companies
  add column if not exists dmed_declarante jsonb not null default '{}'::jsonb;

alter table public.companies
  add constraint companies_dmed_declarante_object check (jsonb_typeof(dmed_declarante) = 'object') not valid,
  add constraint companies_dmed_declarante_size check (pg_column_size(dmed_declarante) <= 2048) not valid;
