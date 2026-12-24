import { createClient } from '@supabase/supabase-js';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { expandUploadedFiles } from '@/engine/batch';
import {
  dataErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
  storageErrorMessage,
} from '../errors';
import { assertSpreadsheetUpload, UPLOAD_LIMITS, UploadRejectedError } from '../fileGuards';

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe('upload guards (point 11)', () => {
  it('accepts a real XLSX signature and plain-text CSV', () => {
    const xlsx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]).buffer;
    expect(() => assertSpreadsheetUpload('m.xlsx', xlsx, 'xlsx')).not.toThrow();
    expect(() => assertSpreadsheetUpload('m.csv', enc('NFS;CPF\n1;2'), 'csv')).not.toThrow();
  });

  it('rejects a renamed file, binary CSV and oversized templates', () => {
    expect(() => assertSpreadsheetUpload('falso.xlsx', enc('<script>x</script>'), 'xlsx')).toThrow(
      UploadRejectedError,
    );
    const binary = new Uint8Array([0x41, 0x00, 0x42]).buffer;
    expect(() => assertSpreadsheetUpload('b.csv', binary, 'csv')).toThrow(/não corresponde/);
    const big = new ArrayBuffer(UPLOAD_LIMITS.templateBytes + 1);
    expect(() => assertSpreadsheetUpload('g.csv', big, 'csv')).toThrow(/mais de 5 MB/);
  });

  it('reports oversized XML and non-ZIP .zip files as errors without aborting the batch', async () => {
    const bigXml = new File(['<a/>'], 'grande.xml');
    Object.defineProperty(bigXml, 'size', { value: UPLOAD_LIMITS.xmlBytes + 1 });
    const fakeZip = new File(['isto nao e zip'], 'lote.zip');
    const okXml = new File(['<Nfse/>'], 'ok.xml');

    const { inputs, errors } = await expandUploadedFiles([bigXml, fakeZip, okXml]);
    expect(inputs.map((i) => i.name)).toEqual(['ok.xml']);
    expect(errors.map((e) => e.arquivo)).toEqual(['grande.xml', 'lote.zip']);
    expect(errors[1].erro).toMatch(/não é um ZIP válido/);
  });

  it('still expands a normal ZIP with XML entries', async () => {
    const zip = new JSZip();
    zip.file('notas/a.xml', '<Nfse/>');
    zip.file('notas/leia.txt', 'x');
    const bytes = await zip.generateAsync({ type: 'arraybuffer' });
    const { inputs, errors } = await expandUploadedFiles([new File([bytes], 'lote.zip')]);
    expect(errors).toEqual([]);
    expect(inputs.map((i) => i.name)).toEqual(['notas/a.xml']);
  });
});

describe('neutral error messages (point 12)', () => {
  it('sign-in never distinguishes unknown e-mail from wrong password', () => {
    expect(signInErrorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe(
      'E-mail ou senha inválidos.',
    );
    expect(signInErrorMessage({ code: 'user_not_found' })).toBe('E-mail ou senha inválidos.');
    expect(signInErrorMessage({ status: 429 })).toMatch(/aguarde/i);
  });

  it('sign-up hides whether the e-mail already exists', () => {
    expect(signUpErrorMessage({ code: 'user_already_exists', message: 'User already registered' })).toBeNull();
    expect(signUpErrorMessage({ code: 'weak_password' })).toMatch(/senha fraca/i);
  });

  it.each([
    ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['503', () => Promise.resolve(new Response('{"message":"unavailable"}', { status: 503 }))],
    ['540 (project paused)', () => Promise.resolve(new Response('{"message":"Project paused"}', { status: 540 }))],
    ['540 with an HTML body', () => Promise.resolve(new Response('<html></html>', { status: 540 }))],
  ])('server failure is not reported as a wrong password: %s', async (_name, fetchMock) => {
    const client = createClient('https://example.supabase.co', 'anon', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchMock },
    });
    const credentials = { email: 'a@clinica.com.br', password: 'abc12345' };
    const signIn = await client.auth.signInWithPassword(credentials);
    expect(signInErrorMessage(signIn.error)).toMatch(/servidor indisponível/i);
    const signUp = await client.auth.signUp(credentials);
    expect(signUpErrorMessage(signUp.error)).toMatch(/servidor indisponível/i);
  });

  it('a refused password answered by the real client keeps the neutral text', async () => {
    const client = createClient('https://example.supabase.co', 'anon', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async () =>
          new Response('{"code":"invalid_credentials","message":"Invalid login credentials"}', {
            status: 400,
            headers: { 'x-supabase-api-version': '2024-01-01' },
          }),
      },
    });
    const { error } = await client.auth.signInWithPassword({ email: 'a@clinica.com.br', password: 'x' });
    expect(signInErrorMessage(error)).toBe('E-mail ou senha inválidos.');
  });

  it('database and storage errors do not leak table or constraint names', () => {
    const raw = {
      code: '23514',
      message: 'new row for relation "companies" violates check constraint "companies_razao_social_len"',
    };
    const msg = dataErrorMessage(raw, 'salvar a empresa');
    expect(msg).not.toMatch(/companies|constraint|relation/);
    expect(msg).toMatch(/tamanho permitido/);
    expect(dataErrorMessage({ code: '42501', message: 'row-level security policy for table "x"' }, 'salvar')).not.toMatch(
      /row-level|table/,
    );
    expect(storageErrorMessage({ statusCode: '413', message: 'Payload too large' }, 'enviar')).toMatch(/5 MB/);
  });
});
