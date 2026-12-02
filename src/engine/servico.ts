import { normalizeAsciiUpper } from './br';
import {
  COUNCIL_SPAN_RE,
  CPF_RE,
  DN_RE,
  GENERIC_DATE_RE,
  MONEY_RE,
  PERSON_NOUNS,
} from './discriminacao';
import type { ExtractedDependent } from './types';

/** Words that identify people/markers rather than the service itself. */
const IGNORED_TOKENS = new Set([
  ...PERSON_NOUNS.split('|'),
  'A',
  'O',
  'AS',
  'OS',
  'DE',
  'DA',
  'DO',
  'DOS',
  'DAS',
  'E',
  'EM',
  'PARA',
  'ATENDIMENTO',
  'DEP',
  'BENEFICIARIO',
  'BENEFICIARIA',
  'TITULAR',
  'TOMADOR',
  'TOMADORA',
  'CPF',
  'DN',
  'NASC',
  'NASCIDO',
  'NASCIDA',
  'NASCIMENTO',
  'R',
  'RS',
  'VALOR',
  'TOTAL',
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Reduce a dependent's discriminacao excerpt to a normalized service signature:
 * the dependent's name, CPF, birth date, other dates, council numbers, money values
 * and person markers are removed; remaining tokens are de-duplicated and sorted.
 */
export function serviceSignature(trecho: string, nome: string): string {
  let text = normalizeAsciiUpper(trecho);
  const normNome = normalizeAsciiUpper(nome).trim();
  if (normNome) {
    text = text.replace(new RegExp(escapeRegExp(normNome).replace(/\s+/g, '\\s+'), 'g'), ' ');
  }

  for (const re of [CPF_RE, DN_RE, GENERIC_DATE_RE, COUNCIL_SPAN_RE, MONEY_RE]) {
    text = text.replace(re, ' ');
  }

  const tokens = new Set(
    (text.match(/[A-Z0-9]+/g) ?? []).filter((token) => !IGNORED_TOKENS.has(token)),
  );
  return Array.from(tokens).sort().join(' ');
}

/** True when every dependent carries the same service signature (all empty counts as equal). */
export function haveSameService(dependentes: ExtractedDependent[]): boolean {
  if (dependentes.length < 2) {
    return true;
  }
  const signatures = dependentes.map((dep) => serviceSignature(dep.trecho, dep.nome));
  return signatures.every((sig) => sig === signatures[0]);
}
