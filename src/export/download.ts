function slugifyCompanyName(companyName: string | undefined): string {
  if (!companyName) return 'empresa';
  const slug = companyName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'empresa';
}

/** Build a standardized export filename `Dmed_{slug}_{AAAA-MM-DD}.{ext}` using local date. */
export function buildExportFilename(
  companyName: string | undefined,
  ext: 'xlsx' | 'csv' = 'xlsx',
  date: Date = new Date(),
): string {
  const slug = slugifyCompanyName(companyName);
  const yyyy = String(date.getFullYear()).padStart(4, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `Dmed_${slug}_${yyyy}-${mm}-${dd}.${ext}`;
}

/** Trigger a client-side file download from an in-memory buffer or string and revoke the object URL. */
export function triggerBrowserDownload(
  data: Uint8Array | string,
  filename: string,
  mimeType: string,
): void {
  const payload: BlobPart = data instanceof Uint8Array ? new Uint8Array(data) : data;
  const blob = new Blob([payload], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
