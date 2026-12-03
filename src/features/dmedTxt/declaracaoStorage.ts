import { digitsOnly } from '@/engine/br';
import type { DeclaracaoInfo } from '@/dmed/types';

/**
 * Guarda neste navegador os dados do declarante e do responsável pelo preenchimento,
 * por CNPJ, para não precisar digitar de novo. Não são dados de paciente.
 */
const KEY_PREFIX = 'dmedcheck:declaracao:';

type Stored = Omit<DeclaracaoInfo, 'anoCalendario' | 'retificadora' | 'numeroRecibo' | 'situacaoEspecial' | 'dataEvento'>;

export function loadDeclaracao(cnpj: string): Partial<Stored> | undefined {
  const key = KEY_PREFIX + digitsOnly(cnpj);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return undefined;
    const out: Partial<Stored> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') (out as Record<string, string>)[k] = v;
    }
    return out;
  } catch {
    return undefined;
  }
}

export function saveDeclaracao(info: DeclaracaoInfo): void {
  const stored: Stored = {
    cnpj: info.cnpj,
    nomeEmpresarial: info.nomeEmpresarial,
    cnes: info.cnes,
    cpfResponsavelCnpj: info.cpfResponsavelCnpj,
    respoCpf: info.respoCpf,
    respoNome: info.respoNome,
    respoDdd: info.respoDdd,
    respoTelefone: info.respoTelefone,
    respoRamal: info.respoRamal,
    respoFax: info.respoFax,
    respoEmail: info.respoEmail,
  };
  try {
    window.localStorage.setItem(KEY_PREFIX + digitsOnly(info.cnpj), JSON.stringify(stored));
  } catch {
    // Sem armazenamento (aba anônima, bloqueio): segue sem lembrar.
  }
}
