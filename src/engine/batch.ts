import JSZip from 'jszip';
import { allocateNfse } from './allocate';
import { parseDiscriminacao } from './discriminacao';
import { filterNfseDocs } from './filters';
import { parseNfseXml } from './nfse';
import { DEFAULT_PARSER_SETTINGS } from './settings';
import type { BatchError, BatchResult, DmedRow, NfseDoc, ParserSettings } from './types';

export interface BatchFileInput {
  name: string;
  content: string;
}

function isZipXmlEntry(name: string, isDir: boolean): boolean {
  return (
    !isDir &&
    !name.startsWith('__MACOSX/') &&
    !name.includes('/__MACOSX/') &&
    name.toLowerCase().endsWith('.xml')
  );
}

/** Expand uploaded .xml and .zip Files into XML inputs, ignoring non-XML entries silently. */
export async function expandUploadedFiles(
  files: File[],
): Promise<{ inputs: BatchFileInput[]; errors: BatchError[] }> {
  const inputs: BatchFileInput[] = [];
  const errors: BatchError[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xml')) {
      inputs.push({ name: file.name, content: await file.text() });
      continue;
    }

    if (lower.endsWith('.zip')) {
      try {
        const buffer = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(buffer);
        for (const entry of Object.values(zip.files)) {
          if (isZipXmlEntry(entry.name, entry.dir)) {
            inputs.push({ name: entry.name, content: await entry.async('string') });
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'ZIP inválido ou corrompido';
        errors.push({ arquivo: file.name, erro: message });
      }
    }
  }

  return { inputs, errors };
}

/** Run the full parse -> filter -> discriminacao -> allocate pipeline on XML inputs. */
export function processBatchInputs(
  inputs: BatchFileInput[],
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): BatchResult {
  const allDocs: NfseDoc[] = [];
  const cancelEventKeys = new Set<string>();
  const errors: BatchError[] = [];

  for (const input of inputs) {
    const parsed = parseNfseXml(input.content, input.name);
    if (parsed.error) {
      errors.push({ arquivo: input.name, erro: parsed.error });
    }
    for (const key of parsed.cancelEventKeys) {
      cancelEventKeys.add(key);
    }
    allDocs.push(...parsed.docs);
  }

  const { valid, skipped } = filterNfseDocs(allDocs, cancelEventKeys);
  const rows: DmedRow[] = [];
  let valorTotalCents = 0;

  for (const doc of valid) {
    const parsedDisc = parseDiscriminacao(doc.discriminacao, doc.tomador.nome);
    rows.push(...allocateNfse(doc, parsedDisc, settings));
    valorTotalCents += doc.valorTotalCents;
  }

  const arquivosLidos = inputs.filter((i) => i.name.toLowerCase().endsWith('.xml')).length;
  const linhasComRevisao = rows.filter((r) => r.flags.length > 0).length;

  return {
    rows,
    skipped,
    errors,
    stats: {
      arquivosLidos,
      notasValidas: valid.length,
      notasIgnoradas: skipped.length,
      linhasComRevisao,
      valorTotalCents,
    },
  };
}

/** Expand .xml/.zip File objects and process the resulting batch. */
export async function processBatchFiles(
  files: File[],
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): Promise<BatchResult> {
  const { inputs, errors: expandErrors } = await expandUploadedFiles(files);
  const result = processBatchInputs(inputs, settings);
  if (expandErrors.length === 0) {
    return result;
  }
  return {
    ...result,
    errors: [...expandErrors, ...result.errors],
  };
}
