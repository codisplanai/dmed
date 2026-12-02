import { formatCpf } from './br';
import { haveSameService } from './servico';
import { DEFAULT_PARSER_SETTINGS } from './settings';
import type {
  DiscriminacaoResult,
  DmedRow,
  ExtractedDependent,
  Flag,
  NfseDoc,
  ParserSettings,
} from './types';

function dedupeFlags(flags: Flag[]): Flag[] {
  return Array.from(new Set(flags));
}

function makeTitularRow(
  doc: NfseDoc,
  cpfTitular: string,
  idx: number,
  valorTitularCents: number,
  flags: Flag[],
): DmedRow {
  return {
    id: `${doc.fileName}:${doc.numeroCompleto}:${idx}`,
    nota: doc.numero,
    numeroCompleto: doc.numeroCompleto,
    cpfTitular,
    nomeTitular: doc.tomador.nome,
    valorTitularCents,
    flags: dedupeFlags(flags),
    discriminacao: doc.discriminacao,
    arquivo: doc.fileName,
  };
}

function makeDependentRow(
  doc: NfseDoc,
  cpfTitular: string,
  idx: number,
  dep: ExtractedDependent,
  valorDependenteCents: number | undefined,
  extraFlags: Flag[],
): DmedRow {
  return {
    id: `${doc.fileName}:${doc.numeroCompleto}:${idx}`,
    nota: doc.numero,
    numeroCompleto: doc.numeroCompleto,
    cpfTitular,
    nomeTitular: doc.tomador.nome,
    ...(dep.nascimento ? { nascDependente: dep.nascimento } : {}),
    ...(dep.cpf ? { cpfDependente: dep.cpf } : {}),
    nomeDependente: dep.nome,
    ...(valorDependenteCents !== undefined ? { valorDependenteCents } : {}),
    flags: dedupeFlags([...dep.flags, ...extraFlags]),
    discriminacao: doc.discriminacao,
    arquivo: doc.fileName,
    ...(dep.invalidCpfs && dep.invalidCpfs.length > 0 ? { invalidCpfs: dep.invalidCpfs } : {}),
  };
}

/** Split the total equally among dependents; leftover cents go to the first ones. */
function splitEqually(
  doc: NfseDoc,
  cpfTitular: string,
  deps: ExtractedDependent[],
  total: number,
): DmedRow[] {
  const base = Math.floor(total / deps.length);
  const remainder = total - base * deps.length;
  return deps.map((dep, i) =>
    makeDependentRow(doc, cpfTitular, i, dep, base + (i < remainder ? 1 : 0), ['rateio_igual']),
  );
}

/**
 * Allocate NFS-e total value across titular and extracted dependents into DMED rows.
 * Without settings (or with DEFAULT_PARSER_SETTINGS) the original behavior is kept.
 */
export function allocateNfse(
  doc: NfseDoc,
  parsed: DiscriminacaoResult,
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): DmedRow[] {
  const cpfTitular = doc.tomador.doc ? formatCpf(doc.tomador.doc) : '';
  const total = doc.valorTotalCents;
  const deps = parsed.dependentes;

  if (deps.length === 0) {
    return [makeTitularRow(doc, cpfTitular, 0, total, [])];
  }

  const definedSum = deps.reduce((sum, dep) => sum + (dep.valorCents ?? 0), 0);
  const withValueCount = deps.filter((dep) => dep.valorCents !== undefined).length;
  const overflow = definedSum > total;

  if (withValueCount === 0 || overflow) {
    if (deps.length === 1) {
      const flags: Flag[] = overflow
        ? ['valor_total_atribuido', 'soma_excede_total']
        : ['valor_total_atribuido'];
      return [makeDependentRow(doc, cpfTitular, 0, deps[0], total, flags)];
    }

    if (!overflow && settings.dividirMultiplosDependentes) {
      if (haveSameService(deps)) {
        return splitEqually(doc, cpfTitular, deps, total);
      }
      const flags: Flag[] = ['multiplos_sem_valor', 'consultar_emitente'];
      const rows: DmedRow[] = [makeTitularRow(doc, cpfTitular, 0, total, flags)];
      deps.forEach((dep, i) => {
        rows.push(makeDependentRow(doc, cpfTitular, i + 1, dep, undefined, flags));
      });
      return rows;
    }

    const flags: Flag[] = overflow
      ? ['multiplos_sem_valor', 'soma_excede_total']
      : ['multiplos_sem_valor'];
    const rows: DmedRow[] = [makeTitularRow(doc, cpfTitular, 0, total, flags)];
    deps.forEach((dep, i) => {
      rows.push(makeDependentRow(doc, cpfTitular, i + 1, dep, undefined, flags));
    });
    return rows;
  }

  const allHaveValues = withValueCount === deps.length;
  const extraDepFlags: Flag[] = allHaveValues ? [] : ['valores_parciais'];
  const titularDiffFlags: Flag[] = allHaveValues ? ['rateio_diferenca'] : ['valores_parciais'];

  const rows = deps.map((dep, i) =>
    makeDependentRow(doc, cpfTitular, i, dep, dep.valorCents, extraDepFlags),
  );

  const diff = total - definedSum;
  if (diff > 0) {
    rows.push(makeTitularRow(doc, cpfTitular, rows.length, diff, titularDiffFlags));
  }

  return rows;
}
