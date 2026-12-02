import { formatShortNfseNumber } from './br';
import type { NfseDoc, SkipEntry } from './types';

function buildSubstitutedByMap(docs: NfseDoc[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const doc of docs) {
    const target = doc.substituiNumero?.trim();
    if (!target) {
      continue;
    }
    const substitutingShort = doc.numero || formatShortNfseNumber(doc.numeroCompleto);
    map.set(target, substitutingShort);
    const targetShort = formatShortNfseNumber(target);
    if (targetShort) {
      map.set(targetShort, substitutingShort);
    }
  }
  return map;
}

function resolveSkipMotivo(
  doc: NfseDoc,
  cancelEventKeys: Set<string>,
  substitutedByMap: Map<string, string>,
  seenKeys: Set<string>,
): string | null {
  if (doc.cancelada || (doc.chaveAcesso !== undefined && cancelEventKeys.has(doc.chaveAcesso))) {
    return 'Cancelada';
  }

  const substituidoraRaw =
    substitutedByMap.get(doc.numeroCompleto) ??
    substitutedByMap.get(doc.numero) ??
    doc.substituidaPor;
  const substituidoraShort = substituidoraRaw ? formatShortNfseNumber(substituidoraRaw) : '';
  if (substituidoraShort) {
    return `Substituída pela nota ${substituidoraShort}`;
  }

  if (doc.tomador.tipo === 'CNPJ') {
    return 'Tomador CNPJ';
  }

  if (doc.tomador.tipo !== 'CPF' || !doc.tomador.doc) {
    return 'Tomador sem CPF';
  }

  const dedupKeys: string[] = [];
  if (doc.chaveAcesso) {
    dedupKeys.push(`chave:${doc.chaveAcesso}`);
  }
  if (doc.numeroCompleto) {
    dedupKeys.push(`pn:${doc.prestadorCnpj ?? ''}:${doc.numeroCompleto}`);
  }
  if (dedupKeys.some((k) => seenKeys.has(k))) {
    return 'Duplicada';
  }
  for (const k of dedupKeys) {
    seenKeys.add(k);
  }

  return null;
}

/** Apply spec exclusion filters (Cancelada, Substituida, CNPJ, sem CPF, Duplicada) in priority order. */
export function filterNfseDocs(
  docs: NfseDoc[],
  cancelEventKeys: Set<string>,
): { valid: NfseDoc[]; skipped: SkipEntry[] } {
  const substitutedByMap = buildSubstitutedByMap(docs);
  const seenKeys = new Set<string>();
  const valid: NfseDoc[] = [];
  const skipped: SkipEntry[] = [];

  for (const doc of docs) {
    const motivo = resolveSkipMotivo(doc, cancelEventKeys, substitutedByMap, seenKeys);
    if (motivo) {
      skipped.push({
        arquivo: doc.fileName,
        nota: doc.numero,
        numeroCompleto: doc.numeroCompleto,
        motivo,
        mensagem: `Nota ${doc.numero} ignorada: ${motivo}`,
      });
    } else {
      valid.push(doc);
    }
  }

  return { valid, skipped };
}
