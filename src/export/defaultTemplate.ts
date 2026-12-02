import type { DmedField, DmedRow, TemplateConfig } from '@/engine/types';

export const DMED_FIELD_LABELS: Record<DmedField, string> = {
  nota: 'Número da Nota',
  cpf_titular: 'CPF do Titular',
  nome_titular: 'Nome do Titular',
  valor_titular: 'Valor do Serviço (Titular)',
  nasc_dependente: 'Data de Nascimento do Dependente',
  cpf_dependente: 'CPF do Dependente',
  nome_dependente: 'Nome do Dependente',
  valor_dependente: 'Valor do Serviço (Dependente)',
};

export const DEFAULT_TEMPLATE_CONFIG: TemplateConfig = {
  name: 'Dmed padrão (Nape)',
  fileType: 'xlsx',
  headerRow: 4,
  dataStartRow: 5,
  mappings: [
    { field: 'nota', columnLetter: 'A', headerLabel: 'NFS' },
    { field: 'cpf_titular', columnLetter: 'B', headerLabel: 'CPF TITULAR' },
    { field: 'nome_titular', columnLetter: 'C', headerLabel: 'NOME TITULAR' },
    { field: 'valor_titular', columnLetter: 'D', headerLabel: 'VALOR' },
    { field: 'nasc_dependente', columnLetter: 'E', headerLabel: 'DT NASC.DEP.' },
    { field: 'cpf_dependente', columnLetter: 'F', headerLabel: 'CPF/DEP.' },
    { field: 'nome_dependente', columnLetter: 'G', headerLabel: 'NOME DEPENDENTE' },
    { field: 'valor_dependente', columnLetter: 'H', headerLabel: 'VALOR' },
  ],
};

/** Return true when the mapped field holds integer cents to be exported as currency. */
export function isMonetaryField(field: DmedField): boolean {
  return field === 'valor_titular' || field === 'valor_dependente';
}

/** Extract a DmedRow field value, treating empty strings as undefined so missing cells stay blank. */
export function getDmedFieldValue(row: DmedRow, field: DmedField): string | number | undefined {
  switch (field) {
    case 'nota':
      return row.nota || undefined;
    case 'cpf_titular':
      return row.cpfTitular || undefined;
    case 'nome_titular':
      return row.nomeTitular || undefined;
    case 'valor_titular':
      return row.valorTitularCents;
    case 'nasc_dependente':
      return row.nascDependente || undefined;
    case 'cpf_dependente':
      return row.cpfDependente || undefined;
    case 'nome_dependente':
      return row.nomeDependente || undefined;
    case 'valor_dependente':
      return row.valorDependenteCents;
  }
}
