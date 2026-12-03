import { digitsOnly } from '@/engine/br';
import type { DeclaracaoInfo } from './types';

/**
 * Dados fixos do declarante e do responsável pelo preenchimento, guardados no
 * cadastro da empresa (coluna companies.dmed_declarante) para preencher o
 * formulário da Dmed em qualquer computador.
 */
export type DmedDeclarante = Partial<
  Pick<
    DeclaracaoInfo,
    | 'cnes'
    | 'cpfResponsavelCnpj'
    | 'respoCpf'
    | 'respoNome'
    | 'respoDdd'
    | 'respoTelefone'
    | 'respoRamal'
    | 'respoFax'
    | 'respoEmail'
  >
>;

const DIGIT_FIELDS = ['cnes', 'cpfResponsavelCnpj', 'respoCpf', 'respoDdd', 'respoTelefone', 'respoRamal', 'respoFax'] as const;
/** Coerce a stored (jsonb) or typed value into DmedDeclarante: digits only, trimmed text, no empty keys. */
export function normalizeDmedDeclarante(raw: unknown): DmedDeclarante {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: DmedDeclarante = {};
  for (const key of DIGIT_FIELDS) {
    const v = obj[key];
    if (typeof v === 'string') {
      // Sem cortar: um telefone com DDD junto deve aparecer como erro na conferência, não ser truncado.
      const d = digitsOnly(v).slice(0, 20);
      if (d) out[key] = d;
    }
  }
  if (typeof obj.respoNome === 'string' && obj.respoNome.trim()) {
    out.respoNome = obj.respoNome.trim().replace(/\s+/g, ' ').slice(0, 60);
  }
  if (typeof obj.respoEmail === 'string' && obj.respoEmail.trim()) {
    out.respoEmail = obj.respoEmail.trim().slice(0, 50);
  }
  return out;
}

export function sameDmedDeclarante(a: DmedDeclarante | undefined, b: DmedDeclarante | undefined): boolean {
  const x = normalizeDmedDeclarante(a);
  const y = normalizeDmedDeclarante(b);
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]) as Set<keyof DmedDeclarante>;
  for (const k of keys) if (x[k] !== y[k]) return false;
  return true;
}
