import type { ColumnMapping, DmedField, TemplateOption } from '@/engine/types';
import { dataErrorMessage, storageErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

interface ColumnMappingRow {
  field: DmedField;
  column_letter: string;
  header_label: string | null;
}

interface SpreadsheetTemplateRow {
  id: string;
  owner_id: string | null;
  company_id: string | null;
  name: string;
  storage_path: string | null;
  file_type: 'xlsx' | 'csv' | null;
  sheet_name: string | null;
  header_row: number;
  data_start_row: number;
  column_mappings?: ColumnMappingRow[];
}

const TEMPLATE_SELECT =
  'id, owner_id, company_id, name, storage_path, file_type, sheet_name, header_row, data_start_row, column_mappings(field, column_letter, header_label)';

/** Mirrors the database CHECK constraints (migration 20261202000003). */
export const TEMPLATE_NAME_MAX = 100;

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }
  return supabase;
}

function mapTemplateRow(row: SpreadsheetTemplateRow): TemplateOption {
  return {
    id: row.id,
    companyId: row.company_id ?? null,
    name: row.name,
    storagePath: row.storage_path ?? null,
    fileType: row.file_type === 'csv' ? 'csv' : 'xlsx',
    sheetName: row.sheet_name ?? undefined,
    headerRow: row.header_row,
    dataStartRow: row.data_start_row,
    isGlobal: row.owner_id === null,
    mappings: (row.column_mappings ?? []).map((m) => ({
      field: m.field,
      columnLetter: m.column_letter,
      headerLabel: m.header_label ?? undefined,
    })),
  };
}

export async function listTemplates(): Promise<TemplateOption[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('spreadsheet_templates')
    .select(TEMPLATE_SELECT)
    .order('owner_id', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true });

  if (error) {
    throw new Error(dataErrorMessage(error, 'carregar os modelos de planilha'));
  }

  return ((data ?? []) as SpreadsheetTemplateRow[]).map(mapTemplateRow);
}

export async function uploadAndSaveTemplate(params: {
  userId: string;
  name: string;
  companyId?: string | null;
  file: File;
  fileType: 'xlsx' | 'csv';
  sheetName?: string;
  headerRow: number;
  dataStartRow: number;
  mappings: ColumnMapping[];
}): Promise<TemplateOption> {
  const client = requireSupabase();
  const cleanName = params.name.trim();
  if (!cleanName) {
    throw new Error('Nome do modelo é obrigatório.');
  }
  if (cleanName.length > TEMPLATE_NAME_MAX) {
    throw new Error(`Nome do modelo deve ter no máximo ${TEMPLATE_NAME_MAX} caracteres.`);
  }

  const storagePath = `${params.userId}/${crypto.randomUUID()}.${params.fileType}`;
  const contentType =
    params.fileType === 'csv'
      ? 'text/csv'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  const { error: uploadError } = await client.storage
    .from('templates')
    .upload(storagePath, params.file, { contentType, upsert: false });

  if (uploadError) {
    throw new Error(storageErrorMessage(uploadError, 'enviar o arquivo do modelo'));
  }

  const { data: insertedTemplate, error: templateError } = await client
    .from('spreadsheet_templates')
    .insert({
      owner_id: params.userId,
      company_id: params.companyId || null,
      name: cleanName,
      storage_path: storagePath,
      file_type: params.fileType,
      sheet_name: params.sheetName || null,
      header_row: params.headerRow,
      data_start_row: params.dataStartRow,
    })
    .select(
      'id, owner_id, company_id, name, storage_path, file_type, sheet_name, header_row, data_start_row',
    )
    .single();

  if (templateError || !insertedTemplate) {
    await client.storage.from('templates').remove([storagePath]);
    throw new Error(`Erro ao salvar metadados do modelo. ${dataErrorMessage(templateError, 'salvar o modelo')}`);
  }

  const mappingRows = params.mappings.map((m) => ({
    template_id: insertedTemplate.id as string,
    field: m.field,
    column_letter: m.columnLetter,
    header_label: m.headerLabel ?? null,
  }));

  if (mappingRows.length > 0) {
    const { error: mappingsError } = await client.from('column_mappings').insert(mappingRows);
    if (mappingsError) {
      await client.from('spreadsheet_templates').delete().eq('id', insertedTemplate.id);
      await client.storage.from('templates').remove([storagePath]);
      throw new Error(dataErrorMessage(mappingsError, 'salvar o mapeamento de colunas'));
    }
  }

  return mapTemplateRow({
    ...(insertedTemplate as SpreadsheetTemplateRow),
    column_mappings: mappingRows,
  });
}

export async function downloadTemplateBuffer(storagePath: string): Promise<ArrayBuffer> {
  const client = requireSupabase();
  const { data, error } = await client.storage.from('templates').download(storagePath);
  if (error || !data) {
    throw new Error(storageErrorMessage(error, 'baixar o arquivo do modelo'));
  }
  return await data.arrayBuffer();
}

export async function deleteTemplate(id: string, storagePath?: string | null): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('spreadsheet_templates').delete().eq('id', id);
  if (error) {
    throw new Error(dataErrorMessage(error, 'excluir o modelo'));
  }

  if (storagePath) {
    const { error: storageError } = await client.storage.from('templates').remove([storagePath]);
    if (storageError) {
      throw new Error(
        `Modelo removido, mas ${storageErrorMessage(storageError, 'limpar o arquivo no Storage').toLowerCase()}`,
      );
    }
  }
}
