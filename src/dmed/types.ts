/**
 * Tipos do gerador do arquivo de importação do PGD Dmed (leiaute ADE Cofis nº 27/2025).
 * Nada aqui sai do navegador: a planilha e o .txt são processados só em memória.
 */

/** Uma linha útil da planilha corrigida, já convertida (CPFs só dígitos, valores em centavos). */
export interface SheetEntry {
  /** Número da linha na planilha (1-based), para apontar o erro ao usuário. */
  linha: number;
  nota: string;
  cpfTitular: string;
  nomeTitular: string;
  valorTitularCents?: number;
  /** Data no formato DD/MM/AAAA. */
  nascDependente?: string;
  cpfDependente?: string;
  nomeDependente?: string;
  valorDependenteCents?: number;
}

export type IssueLevel = 'erro' | 'aviso';

export interface DmedIssue {
  nivel: IssueLevel;
  mensagem: string;
  /** Linha da planilha, quando o problema é de uma linha específica. */
  linha?: number;
  /** Campo do formulário da declaração, quando o problema é de um dado do declarante. */
  campo?: keyof DeclaracaoInfo;
}

export interface SheetReadResult {
  entries: SheetEntry[];
  issues: DmedIssue[];
  /** Linhas totalmente vazias ignoradas dentro da área de dados. */
  linhasVazias: number;
  /** Soma de todos os valores lidos da planilha (titular + dependente), em centavos. */
  totalPlanilhaCents: number;
}

/** Dados da declaração que não vêm da planilha (cadastro da empresa + formulário). */
export interface DeclaracaoInfo {
  /** Ano-calendário dos serviços (ex.: 2025). */
  anoCalendario: number;
  /**
   * Ano-referência = versão do programa da Receita que vai importar o arquivo
   * (PGD Dmed 2026 só aceita ano-referência 2026). Normalmente ano-calendário + 1.
   */
  anoReferencia: number;
  retificadora: boolean;
  /** Recibo da última declaração entregue (12 dígitos), só para retificadora. */
  numeroRecibo?: string;
  /** Declaração de situação especial (encerramento, cisão, fusão, incorporação). */
  situacaoEspecial: boolean;
  /** Data do evento da situação especial, DD/MM/AAAA. */
  dataEvento?: string;

  // DECPJ
  cnpj: string;
  nomeEmpresarial: string;
  cnes?: string;
  cpfResponsavelCnpj: string;

  // RESPO
  respoCpf: string;
  respoNome: string;
  respoDdd: string;
  respoTelefone: string;
  respoRamal?: string;
  respoFax?: string;
  respoEmail?: string;
}

export interface BeneficiarioResumo {
  cpf?: string;
  /** AAAAMMDD */
  nascimento?: string;
  nome: string;
  valorCents: number;
}

export interface ResponsavelResumo {
  cpf: string;
  nome: string;
  valorProprioCents: number;
  beneficiarios: BeneficiarioResumo[];
}

export interface DmedTxtResult {
  issues: DmedIssue[];
  /** Conteúdo do arquivo; só existe quando não há nenhum erro. */
  txt?: string;
  responsaveis: ResponsavelResumo[];
  resumo: {
    responsaveis: number;
    beneficiarios: number;
    totalArquivoCents: number;
    totalPlanilhaCents: number;
  };
}
