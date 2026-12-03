import type { DmedDeclarante } from '@/dmed/declarante';

export type DmedField =
  | 'nota'
  | 'cpf_titular'
  | 'nome_titular'
  | 'valor_titular'
  | 'nasc_dependente'
  | 'cpf_dependente'
  | 'nome_dependente'
  | 'valor_dependente';

export type Flag =
  | 'so_nome'
  | 'cpf_invalido'
  | 'rateio_diferenca'
  | 'valor_total_atribuido'
  | 'multiplos_sem_valor'
  | 'valores_parciais'
  | 'soma_excede_total'
  | 'rateio_igual'
  | 'consultar_emitente'
  | 'evidencia_nao_vinculada';

export interface NfseDoc {
  fileName: string;
  numeroCompleto: string;
  numero: string;
  prestadorCnpj?: string;
  tomador: {
    tipo: 'CPF' | 'CNPJ' | null;
    doc?: string;
    nome: string;
  };
  valorTotalCents: number;
  discriminacao: string;
  cancelada: boolean;
  substituiNumero?: string;
  substituidaPor?: string;
  chaveAcesso?: string;
  layout: 'abrasf' | 'nacional';
}

export interface ExtractedDependent {
  nome: string;
  cpf?: string;
  nascimento?: string;
  valorCents?: number;
  trecho: string;
  flags: Flag[];
  invalidCpfs?: string[];
}

export interface DiscriminacaoResult {
  titularValorCents?: number;
  dependentes: ExtractedDependent[];
  titularFlags?: Flag[];
  titularInvalidCpfs?: string[];
}

export interface DmedRow {
  id: string;
  nota: string;
  numeroCompleto: string;
  cpfTitular: string;
  nomeTitular: string;
  valorTitularCents?: number;
  nascDependente?: string;
  cpfDependente?: string;
  nomeDependente?: string;
  valorDependenteCents?: number;
  valorNotaCents?: number;
  flags: Flag[];
  discriminacao: string;
  arquivo: string;
  invalidCpfs?: string[];
}

export interface SkipEntry {
  arquivo: string;
  nota: string;
  numeroCompleto: string;
  motivo: string;
  mensagem: string;
}

export interface BatchError {
  arquivo: string;
  erro: string;
}

export interface BatchStats {
  arquivosLidos: number;
  notasValidas: number;
  notasIgnoradas: number;
  linhasComRevisao: number;
  valorTotalCents: number;
}

export interface BatchResult {
  rows: DmedRow[];
  skipped: SkipEntry[];
  errors: BatchError[];
  stats: BatchStats;
}

export interface ColumnMapping {
  field: DmedField;
  columnLetter: string;
  headerLabel?: string;
}

export interface TemplateConfig {
  id?: string;
  name: string;
  fileType: 'xlsx' | 'csv';
  sheetName?: string;
  headerRow: number;
  dataStartRow: number;
  mappings: ColumnMapping[];
}

/** Optional parser behaviors; all disabled means the original parser behavior. */
export interface ParserSettings {
  /** Multiple dependents without individual values: split total equally when services match. */
  dividirMultiplosDependentes: boolean;
}

export interface CompanyOption {
  id: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  settings?: ParserSettings;
  /** Dados fixos para o .txt da Dmed (ver src/dmed/declarante.ts). */
  dmedDeclarante?: DmedDeclarante;
}

export type TemplateOption = TemplateConfig & {
  id: string;
  companyId?: string | null;
  storagePath?: string | null;
  isGlobal?: boolean;
};
