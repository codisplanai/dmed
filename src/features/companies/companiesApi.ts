import { digitsOnly, isValidCnpj } from '@/engine/br';
import { normalizeDmedDeclarante, type DmedDeclarante } from '@/dmed/declarante';
import { normalizeParserSettings } from '@/engine/settings';
import type { BatchStats, ParserSettings } from '@/engine/types';
import { dataErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export type PadraoXml = 'auto' | 'abrasf_1' | 'abrasf_2' | 'nacional';

export type CompanyRecord = {
  id: string;
  ownerId: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  municipio?: string;
  uf?: string;
  padraoXml: PadraoXml;
  settings: ParserSettings;
  dmedDeclarante: DmedDeclarante;
};

export type CompanyInput = {
  id?: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  municipio?: string;
  uf?: string;
  padraoXml: PadraoXml;
  settings?: ParserSettings;
  dmedDeclarante?: DmedDeclarante;
};

interface CompanyRow {
  id: string;
  owner_id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  municipio: string | null;
  uf: string | null;
  padrao_xml: PadraoXml;
  settings: unknown;
  dmed_declarante?: unknown;
}

const COMPANY_COLUMNS =
  'id, owner_id, cnpj, razao_social, nome_fantasia, municipio, uf, padrao_xml, settings, dmed_declarante';

/** Mirrors the database CHECK constraints (migration 20261202000003), with margin. */
export const COMPANY_TEXT_LIMITS = { razaoSocial: 150, nomeFantasia: 150, municipio: 80 } as const;

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }
  return supabase;
}

function mapCompanyRow(row: CompanyRow): CompanyRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    cnpj: row.cnpj,
    razaoSocial: row.razao_social,
    nomeFantasia: row.nome_fantasia ?? undefined,
    municipio: row.municipio ?? undefined,
    uf: row.uf ?? undefined,
    padraoXml: row.padrao_xml,
    settings: normalizeParserSettings(row.settings),
    dmedDeclarante: normalizeDmedDeclarante(row.dmed_declarante),
  };
}

export async function listCompanies(): Promise<CompanyRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('companies')
    .select(COMPANY_COLUMNS)
    .order('razao_social', { ascending: true });

  if (error) {
    throw new Error(dataErrorMessage(error, 'carregar as empresas'));
  }

  return ((data ?? []) as CompanyRow[]).map(mapCompanyRow);
}

export async function upsertCompany(input: CompanyInput): Promise<CompanyRecord> {
  const client = requireSupabase();
  const cnpj = digitsOnly(input.cnpj);
  if (!isValidCnpj(cnpj)) {
    throw new Error('CNPJ inválido. Informe os 14 dígitos de um CNPJ válido.');
  }

  const razaoSocial = input.razaoSocial.trim();
  if (!razaoSocial) {
    throw new Error('Razão Social é obrigatória.');
  }
  if (
    razaoSocial.length > COMPANY_TEXT_LIMITS.razaoSocial ||
    (input.nomeFantasia?.trim().length ?? 0) > COMPANY_TEXT_LIMITS.nomeFantasia ||
    (input.municipio?.trim().length ?? 0) > COMPANY_TEXT_LIMITS.municipio
  ) {
    throw new Error('Um dos campos de texto excede o tamanho máximo permitido.');
  }

  const ufClean = input.uf?.trim().toUpperCase();
  if (ufClean && ufClean.length !== 2) {
    throw new Error('UF deve conter exatamente 2 letras.');
  }

  const payload = {
    cnpj,
    razao_social: razaoSocial,
    nome_fantasia: input.nomeFantasia?.trim() || null,
    municipio: input.municipio?.trim() || null,
    uf: ufClean || null,
    padrao_xml: input.padraoXml,
    ...(input.settings ? { settings: normalizeParserSettings(input.settings) } : {}),
    ...(input.dmedDeclarante ? { dmed_declarante: normalizeDmedDeclarante(input.dmedDeclarante) } : {}),
  };

  const query = input.id
    ? client.from('companies').update(payload).eq('id', input.id).select(COMPANY_COLUMNS).single()
    : client.from('companies').insert(payload).select(COMPANY_COLUMNS).single();

  const { data, error } = await query;

  if (error) {
    if (error.code === '23505') {
      throw new Error('Já existe uma empresa cadastrada com este CNPJ.');
    }
    throw new Error(dataErrorMessage(error, 'salvar a empresa'));
  }

  return mapCompanyRow(data as CompanyRow);
}

/** Atualiza só os dados da Dmed de uma empresa (usado pela tela de gerar o .txt). */
export async function updateCompanyDmedDeclarante(id: string, declarante: DmedDeclarante): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('companies')
    .update({ dmed_declarante: normalizeDmedDeclarante(declarante) })
    .eq('id', id);
  if (error) {
    throw new Error(dataErrorMessage(error, 'salvar os dados da Dmed da empresa'));
  }
}

export async function deleteCompany(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('companies').delete().eq('id', id);
  if (error) {
    throw new Error(dataErrorMessage(error, 'excluir a empresa'));
  }
}

/** Persist only aggregate numeric batch counters; never send XML or patient data. */
export async function recordProcessingBatch(meta: {
  companyId?: string;
  templateId?: string;
  stats: BatchStats;
}): Promise<void> {
  if (!supabase) return;

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return;

  const { error } = await supabase.from('processing_batches').insert({
    company_id: meta.companyId || null,
    template_id: meta.templateId || null,
    total_files: meta.stats.arquivosLidos,
    valid_notes: meta.stats.notasValidas,
    skipped_notes: meta.stats.notasIgnoradas,
    flagged_rows: meta.stats.linhasComRevisao,
    total_value: Number((meta.stats.valorTotalCents / 100).toFixed(2)),
  });

  if (error) {
    throw new Error(dataErrorMessage(error, 'registrar o resumo do lote'));
  }
}
