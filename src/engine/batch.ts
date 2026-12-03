import { allocateNfse } from './allocate';
import { parseDiscriminacao } from './discriminacao';
import { filterNfseDocs } from './filters';
import { assertXmlSize, assertZipUpload, UPLOAD_LIMITS } from '@/lib/fileGuards';
import { parseNfseXml } from './nfse';
import { rowNeedsReview } from './flags';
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
      try {
        assertXmlSize(file.name, file.size);
        inputs.push({ name: file.name, content: await file.text() });
      } catch (err) {
        errors.push({ arquivo: file.name, erro: err instanceof Error ? err.message : 'XML inválido' });
      }
      continue;
    }

    if (lower.endsWith('.zip')) {
      try {
        const buffer = await file.arrayBuffer();
        assertZipUpload(file.name, buffer);
        // jszip só é baixado quando o lote tem um .zip
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(buffer);
        const xmlEntries = Object.values(zip.files).filter((entry) =>
          isZipXmlEntry(entry.name, entry.dir),
        );
        if (xmlEntries.length > UPLOAD_LIMITS.zipEntries) {
          throw new Error(
            `O ZIP tem ${xmlEntries.length} XMLs; o limite é ${UPLOAD_LIMITS.zipEntries} por arquivo.`,
          );
        }
        // Guard against decompression bombs: cap the total uncompressed size
        let uncompressedTotal = 0;
        for (const entry of xmlEntries) {
          const declared = (entry as unknown as { _data?: { uncompressedSize?: number } })._data
            ?.uncompressedSize;
          if (declared !== undefined) {
            assertXmlSize(entry.name, declared);
          }
          const content = await entry.async('string');
          assertXmlSize(entry.name, content.length);
          uncompressedTotal += content.length;
          if (uncompressedTotal > UPLOAD_LIMITS.zipUncompressedBytes) {
            throw new Error('O conteúdo descompactado do ZIP excede o limite permitido.');
          }
          inputs.push({ name: entry.name, content });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'ZIP inválido ou corrompido';
        errors.push({ arquivo: file.name, erro: message });
      }
    }
  }

  return { inputs, errors };
}

interface ParsedInputs {
  allDocs: NfseDoc[];
  cancelEventKeys: Set<string>;
  errors: BatchError[];
}

function createParsedInputs(): ParsedInputs {
  return { allDocs: [], cancelEventKeys: new Set<string>(), errors: [] };
}

function parseInputInto(acc: ParsedInputs, input: BatchFileInput): void {
  const parsed = parseNfseXml(input.content, input.name);
  if (parsed.error) {
    acc.errors.push({ arquivo: input.name, erro: parsed.error });
  }
  for (const key of parsed.cancelEventKeys) {
    acc.cancelEventKeys.add(key);
  }
  for (const doc of parsed.docs) {
    acc.allDocs.push(doc);
  }
}

function finishBatch(
  inputs: BatchFileInput[],
  { allDocs, cancelEventKeys, errors }: ParsedInputs,
  settings: ParserSettings,
): BatchResult {
  const { valid, skipped } = filterNfseDocs(allDocs, cancelEventKeys);
  const rows: DmedRow[] = [];
  let valorTotalCents = 0;

  for (const doc of valid) {
    const parsedDisc = parseDiscriminacao(doc.discriminacao, doc.tomador.nome, doc.tomador.doc);
    rows.push(...allocateNfse(doc, parsedDisc, settings));
    valorTotalCents += doc.valorTotalCents;
  }

  const arquivosLidos = inputs.filter((i) => i.name.toLowerCase().endsWith('.xml')).length;
  const linhasComRevisao = rows.filter(rowNeedsReview).length;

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

/** Run the full parse -> filter -> discriminacao -> allocate pipeline on XML inputs. */
export function processBatchInputs(
  inputs: BatchFileInput[],
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): BatchResult {
  const acc = createParsedInputs();
  for (const input of inputs) {
    parseInputInto(acc, input);
  }
  return finishBatch(inputs, acc, settings);
}

/** Tempo máximo de trabalho contínuo antes de devolver a vez ao navegador. */
const YIELD_BUDGET_MS = 40;

function yieldToBrowser(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Mesmo resultado de `processBatchInputs`, mas lê os XMLs em fatias e cede a
 * vez ao navegador entre elas, para a tela não congelar em lotes grandes.
 * (O DOMParser não existe em Web Workers, por isso não dá para tirar da thread principal.)
 */
export async function processBatchInputsAsync(
  inputs: BatchFileInput[],
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): Promise<BatchResult> {
  const acc = createParsedInputs();
  let sliceStart = performance.now();
  for (const input of inputs) {
    parseInputInto(acc, input);
    if (performance.now() - sliceStart > YIELD_BUDGET_MS) {
      await yieldToBrowser();
      sliceStart = performance.now();
    }
  }
  return finishBatch(inputs, acc, settings);
}

/** Expand .xml/.zip File objects and process the resulting batch. */
export async function processBatchFiles(
  files: File[],
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): Promise<BatchResult> {
  const { inputs, errors: expandErrors } = await expandUploadedFiles(files);
  const result = await processBatchInputsAsync(inputs, settings);
  if (expandErrors.length === 0) {
    return result;
  }
  return {
    ...result,
    errors: [...expandErrors, ...result.errors],
  };
}
