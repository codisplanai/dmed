const CPF_WEIGHTS_1 = [10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CPF_WEIGHTS_2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/** Strip all non-digit characters from a string. */
export function digitsOnly(raw: string): string {
  return raw.replace(/\D+/g, '');
}

function mod11CheckDigit(digits: string, weights: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += Number(digits[i]) * weights[i];
  }
  const rem = sum % 11;
  return rem < 2 ? 0 : 11 - rem;
}

/** Validate a Brazilian CPF using Receita Federal modulo-11 rules. */
export function isValidCpf(raw: string): boolean {
  const d = digitsOnly(raw);
  if (d.length !== 11 || /^(.)\1{10}$/.test(d)) {
    return false;
  }
  return (
    mod11CheckDigit(d, CPF_WEIGHTS_1) === Number(d[9]) &&
    mod11CheckDigit(d, CPF_WEIGHTS_2) === Number(d[10])
  );
}

/** Format an 11-digit CPF as 000.000.000-00; returns raw if not 11 digits. */
export function formatCpf(raw: string): string {
  const d = digitsOnly(raw);
  if (d.length !== 11) {
    return raw;
  }
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Validate a Brazilian CNPJ using Receita Federal modulo-11 rules. */
export function isValidCnpj(raw: string): boolean {
  const d = digitsOnly(raw);
  if (d.length !== 14 || /^(.)\1{13}$/.test(d)) {
    return false;
  }
  return (
    mod11CheckDigit(d, CNPJ_WEIGHTS_1) === Number(d[12]) &&
    mod11CheckDigit(d, CNPJ_WEIGHTS_2) === Number(d[13])
  );
}

/** Format a 14-digit CNPJ as 00.000.000/0000-00; returns raw if not 14 digits. */
export function formatCnpj(raw: string): string {
  const d = digitsOnly(raw);
  if (d.length !== 14) {
    return raw;
  }
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Parse a Brazilian date (DD/MM/AAAA or DD/MM/AA with /, -, .) into DD/MM/AAAA. */
export function parseBrDate(raw: string, refYear?: number): string | undefined {
  const match = raw.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/);
  if (!match) {
    return undefined;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const yearToken = match[3];
  const cutoff = (refYear ?? new Date().getFullYear()) % 100;
  const year =
    yearToken.length === 2
      ? Number(yearToken) <= cutoff
        ? 2000 + Number(yearToken)
        : 1900 + Number(yearToken)
      : Number(yearToken);

  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return undefined;
  }

  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return undefined;
  }

  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(year).padStart(4, '0')}`;
}

/** Parse a Brazilian formatted money string (e.g. "1.270,50") into integer cents. */
export function parseBrMoneyCents(raw: string): number | undefined {
  const cleaned = raw.trim().replace(/^R\$\s*/i, '');
  if (!/^(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)$/.test(cleaned)) {
    return undefined;
  }
  const normalized = cleaned.replace(/\./g, '').replace(',', '.');
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : undefined;
}

/** Parse an XML dot-decimal money string (e.g. "950.5") into integer cents. */
export function parseXmlMoneyCents(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return undefined;
  }
  const cents = Math.round(Number(trimmed) * 100);
  return Number.isSafeInteger(cents) ? cents : undefined;
}

/** Format integer cents as BRL currency ("R$ 1.270,50"). */
export function formatBrl(cents: number): string {
  return brlFormatter.format(cents / 100).replace(/\u00a0/g, ' ');
}

/** Format integer cents for CSV with comma decimal and no thousands separator ("1270,50"). */
export function formatCsvMoney(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** Shorten an NFS-e number: strip 20xx year prefix (13/15-digit or zero-padded) and leading zeros. */
export function formatShortNfseNumber(full: string): string {
  const trimmed = full.trim();
  if (!trimmed) {
    return '';
  }
  const body = /^20\d{2}(?:0+\d{5,}|\d{9}|\d{11})$/.test(trimmed) ? trimmed.slice(4) : trimmed;
  return body.replace(/^0+/, '') || '0';
}

/** Remove diacritics, collapse horizontal spaces/tabs, trim, and uppercase. */
export function normalizeAsciiUpper(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .toUpperCase();
}
