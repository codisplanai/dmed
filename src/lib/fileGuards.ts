/**
 * Upload guards (security audit, point 11): size limits and a check of the real
 * file type by its first bytes, so a renamed file is not handed to the parsers.
 */
const MB = 1024 * 1024;

export const UPLOAD_LIMITS = {
  /** Spreadsheet templates (.xlsx / .csv); matches the Storage bucket limit. */
  templateBytes: 5 * MB,
  /** A single NFS-e XML file (batch files can hold many notes). */
  xmlBytes: 20 * MB,
  zipBytes: 100 * MB,
  zipEntries: 5000,
  /** Sum of uncompressed XML read from all ZIP entries. */
  zipUncompressedBytes: 500 * MB,
} as const;

export class UploadRejectedError extends Error {}

function formatMb(bytes: number): string {
  return `${Math.round(bytes / MB)} MB`;
}

/** XLSX files are ZIP containers and start with "PK\x03\x04". */
function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** CSV must be text: no NUL bytes in the first 8 KB. */
function looksLikeText(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length, 8192);
  for (let i = 0; i < end; i++) {
    if (bytes[i] === 0) return false;
  }
  return true;
}

/** Throws UploadRejectedError when a template file is too large or its content does not match the extension. */
export function assertSpreadsheetUpload(
  fileName: string,
  buffer: ArrayBuffer,
  fileType: 'xlsx' | 'csv',
): void {
  if (buffer.byteLength > UPLOAD_LIMITS.templateBytes) {
    throw new UploadRejectedError(
      `O arquivo ${fileName} tem mais de ${formatMb(UPLOAD_LIMITS.templateBytes)}. Envie um modelo menor.`,
    );
  }
  const head = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 8192));
  const valid = fileType === 'xlsx' ? hasZipSignature(head) : looksLikeText(head);
  if (!valid) {
    throw new UploadRejectedError(
      `O conteúdo de ${fileName} não corresponde a um arquivo .${fileType} válido.`,
    );
  }
}

export function assertXmlSize(fileName: string, bytes: number): void {
  if (bytes > UPLOAD_LIMITS.xmlBytes) {
    throw new UploadRejectedError(
      `O XML ${fileName} tem mais de ${formatMb(UPLOAD_LIMITS.xmlBytes)} e foi ignorado.`,
    );
  }
}

export function assertZipUpload(fileName: string, buffer: ArrayBuffer): void {
  if (buffer.byteLength > UPLOAD_LIMITS.zipBytes) {
    throw new UploadRejectedError(
      `O ZIP ${fileName} tem mais de ${formatMb(UPLOAD_LIMITS.zipBytes)}. Divida o lote em arquivos menores.`,
    );
  }
  if (!hasZipSignature(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4)))) {
    throw new UploadRejectedError(`O arquivo ${fileName} não é um ZIP válido.`);
  }
}
