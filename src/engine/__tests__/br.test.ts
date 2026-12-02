import { describe, expect, it } from 'vitest';
import {
  digitsOnly,
  formatBrl,
  formatCnpj,
  formatCpf,
  formatCsvMoney,
  formatShortNfseNumber,
  isValidCnpj,
  isValidCpf,
  normalizeAsciiUpper,
  parseBrDate,
  parseBrMoneyCents,
  parseXmlMoneyCents,
} from '../br';

describe('digitsOnly', () => {
  it('removes all non-digit characters', () => {
    expect(digitsOnly('529.982.247-25')).toBe('52998224725');
    expect(digitsOnly('11.222.333/0001-81')).toBe('11222333000181');
    expect(digitsOnly('abc123def')).toBe('123');
    expect(digitsOnly('')).toBe('');
  });
});

describe('isValidCpf & formatCpf', () => {
  it('validates synthetic valid CPFs (digits and formatted)', () => {
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('11144477735')).toBe(true);
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529 982 247 25')).toBe(true);
  });

  it('rejects invalid check digits, repeated digits, and wrong lengths', () => {
    expect(isValidCpf('52998224726')).toBe(false);
    expect(isValidCpf('52998224715')).toBe(false);
    expect(isValidCpf('11111111111')).toBe(false);
    expect(isValidCpf('00000000000')).toBe(false);
    expect(isValidCpf('1234567890')).toBe(false);
    expect(isValidCpf('123456789012')).toBe(false);
    expect(isValidCpf('')).toBe(false);
  });

  it('formats 11-digit CPFs as 000.000.000-00 and leaves non-11-digit inputs untouched', () => {
    expect(formatCpf('52998224725')).toBe('529.982.247-25');
    expect(formatCpf('529.982.247-25')).toBe('529.982.247-25');
    expect(formatCpf('12345')).toBe('12345');
    expect(formatCpf('')).toBe('');
  });
});

describe('isValidCnpj & formatCnpj', () => {
  it('validates valid CNPJs and rejects invalid DV or repeated digits', () => {
    expect(isValidCnpj('11222333000181')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11222333000182')).toBe(false);
    expect(isValidCnpj('11222333000191')).toBe(false);
    expect(isValidCnpj('11111111111111')).toBe(false);
    expect(isValidCnpj('1122233300018')).toBe(false);
  });

  it('formats 14-digit CNPJs as 00.000.000/0000-00', () => {
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatCnpj('11.222.333/0001-81')).toBe('11.222.333/0001-81');
    expect(formatCnpj('123')).toBe('123');
  });
});

describe('parseBrDate', () => {
  it('parses DD/MM/AAAA with /, -, and . separators', () => {
    expect(parseBrDate('15/02/1999')).toBe('15/02/1999');
    expect(parseBrDate('08-02-2025')).toBe('08/02/2025');
    expect(parseBrDate('22.04.2016')).toBe('22/04/2016');
    expect(parseBrDate('8/2/2025')).toBe('08/02/2025');
  });

  it('expands 2-digit year relative to refYear % 100', () => {
    expect(parseBrDate('15/03/21', 2026)).toBe('15/03/2021');
    expect(parseBrDate('22/09/59', 2026)).toBe('22/09/1959');
    expect(parseBrDate('01/01/26', 2026)).toBe('01/01/2026');
    expect(parseBrDate('01/01/27', 2026)).toBe('01/01/1927');
  });

  it('rejects invalid calendar dates and validates leap years', () => {
    expect(parseBrDate('31/02/2025')).toBeUndefined();
    expect(parseBrDate('29/02/2025')).toBeUndefined();
    expect(parseBrDate('32/01/2020')).toBeUndefined();
    expect(parseBrDate('00/01/2020')).toBeUndefined();
    expect(parseBrDate('10/13/2020')).toBeUndefined();
    expect(parseBrDate('29/02/2024')).toBe('29/02/2024');
    expect(parseBrDate('invalid')).toBeUndefined();
    expect(parseBrDate('')).toBeUndefined();
  });
});

describe('parseBrMoneyCents', () => {
  it('parses Brazilian currency strings into integer cents', () => {
    expect(parseBrMoneyCents('770,00')).toBe(77000);
    expect(parseBrMoneyCents('1.270,50')).toBe(127050);
    expect(parseBrMoneyCents('500,00')).toBe(50000);
    expect(parseBrMoneyCents('0,00')).toBe(0);
    expect(parseBrMoneyCents('R$ 1.270,50')).toBe(127050);
    expect(parseBrMoneyCents('500')).toBe(50000);
    expect(parseBrMoneyCents('1270,5')).toBe(127050);
  });

  it('returns undefined for invalid money strings', () => {
    expect(parseBrMoneyCents('')).toBeUndefined();
    expect(parseBrMoneyCents('abc')).toBeUndefined();
    expect(parseBrMoneyCents('1.23')).toBeUndefined();
    expect(parseBrMoneyCents('12,34,56')).toBeUndefined();
    expect(parseBrMoneyCents('-50,00')).toBeUndefined();
  });
});

describe('parseXmlMoneyCents', () => {
  it('parses XML decimal money strings into integer cents', () => {
    expect(parseXmlMoneyCents('1270')).toBe(127000);
    expect(parseXmlMoneyCents('950.5')).toBe(95050);
    expect(parseXmlMoneyCents('38.10')).toBe(3810);
    expect(parseXmlMoneyCents('0.00')).toBe(0);
    expect(parseXmlMoneyCents(' 1270.55 ')).toBe(127055);
  });

  it('returns undefined for non-XML-decimal money strings', () => {
    expect(parseXmlMoneyCents('1,270.00')).toBeUndefined();
    expect(parseXmlMoneyCents('')).toBeUndefined();
    expect(parseXmlMoneyCents('abc')).toBeUndefined();
  });
});

describe('formatBrl & formatCsvMoney', () => {
  it('formats cents as BRL currency string', () => {
    expect(formatBrl(127050)).toBe('R$ 1.270,50');
    expect(formatBrl(0)).toBe('R$ 0,00');
    expect(formatBrl(5)).toBe('R$ 0,05');
  });

  it('formats cents for CSV with comma decimal and no thousands separator', () => {
    expect(formatCsvMoney(127050)).toBe('1270,50');
    expect(formatCsvMoney(77000)).toBe('770,00');
    expect(formatCsvMoney(0)).toBe('0,00');
    expect(formatCsvMoney(5)).toBe('0,05');
  });
});

describe('formatShortNfseNumber', () => {
  it('strips 4-digit 20xx year prefix and leading zeros on 15-digit and 13-digit numbers', () => {
    expect(formatShortNfseNumber('202600000000008')).toBe('8');
    expect(formatShortNfseNumber('202600000000313')).toBe('313');
    expect(formatShortNfseNumber('202600000000000')).toBe('0');
    expect(formatShortNfseNumber('2026000001313')).toBe('1313');
    expect(formatShortNfseNumber('2026000001328')).toBe('1328');
    expect(formatShortNfseNumber('2026001313')).toBe('1313');
  });

  it('strips leading zeros on other numbers, leaves short 20xx numbers intact, and preserves 0 for all-zeros', () => {
    expect(formatShortNfseNumber('00001045')).toBe('1045');
    expect(formatShortNfseNumber('20001')).toBe('20001');
    expect(formatShortNfseNumber('202601')).toBe('202601');
    expect(formatShortNfseNumber('0')).toBe('0');
    expect(formatShortNfseNumber('0000')).toBe('0');
    expect(formatShortNfseNumber('')).toBe('');
  });
});

describe('normalizeAsciiUpper', () => {
  it('removes diacritics, collapses horizontal spaces, and uppercases', () => {
    expect(normalizeAsciiUpper('João  Pedro — Atenção')).toBe('JOAO PEDRO — ATENCAO');
    expect(normalizeAsciiUpper('  Ágata\t\tBárbara  ')).toBe('AGATA BARBARA');
    expect(normalizeAsciiUpper('ação\nsegunda  linha')).toBe('ACAO\nSEGUNDA LINHA');
  });
});
