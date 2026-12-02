/**
 * Neutral, user-facing error messages (security audit, point 12).
 * Raw Supabase / PostgREST messages reveal table and constraint names and, on
 * sign-up, can tell whether an e-mail already has an account. They are mapped
 * here to fixed Portuguese texts by error code; the raw message is never shown.
 */
type SupabaseLikeError =
  | {
      message?: string;
      code?: string;
      status?: number;
      statusCode?: string | number;
    }
  | null
  | undefined;

const RATE_LIMITED = 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';

/** Shown for every sign-up outcome that could reveal whether the e-mail exists. */
export const SIGNUP_NEUTRAL_INFO =
  'Se o e-mail puder ser cadastrado, você receberá um link de confirmação. Verifique sua caixa de entrada.';

function isRateLimited(err: SupabaseLikeError): boolean {
  return err?.status === 429 || Boolean(err?.code?.startsWith('over_'));
}

export function signInErrorMessage(err: SupabaseLikeError): string {
  if (isRateLimited(err)) return RATE_LIMITED;
  if (err?.code === 'email_not_confirmed') {
    return 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.';
  }
  return 'E-mail ou senha inválidos.';
}

/** Returns an error text, or null when the outcome must be reported as the neutral info. */
export function signUpErrorMessage(err: SupabaseLikeError): string | null {
  if (isRateLimited(err)) return RATE_LIMITED;
  if (err?.code === 'user_already_exists' || err?.code === 'email_exists') return null;
  if (err?.code === 'weak_password') {
    return 'Senha fraca. Use pelo menos 8 caracteres, combinando letras, números e símbolos.';
  }
  if (err?.code === 'signup_disabled') return 'O cadastro de novas contas está desativado.';
  if (err?.code === 'email_address_invalid' || err?.code === 'validation_failed') {
    return 'Informe um e-mail válido.';
  }
  return 'Não foi possível criar a conta. Tente novamente.';
}

/** Database (PostgREST) errors: `action` completes the sentence, e.g. "salvar a empresa". */
export function dataErrorMessage(err: SupabaseLikeError, action: string): string {
  switch (err?.code) {
    case '23514':
      return `Não foi possível ${action}: algum campo excede o tamanho permitido ou está em formato inválido.`;
    case '23503':
      return `Não foi possível ${action}: um registro relacionado não foi encontrado.`;
    case '54000':
      return `Não foi possível ${action}: a conta atingiu o limite de registros permitido.`;
    case '42501':
      return `Não foi possível ${action}: operação não permitida para esta conta.`;
    case 'PGRST301':
    case 'PGRST303':
      return 'Sua sessão expirou. Entre novamente.';
    default:
      return `Não foi possível ${action}. Tente novamente.`;
  }
}

/** Storage errors: size and type limits come from the bucket configuration. */
export function storageErrorMessage(err: SupabaseLikeError, action: string): string {
  const status = String(err?.statusCode ?? err?.status ?? '');
  const raw = (err?.message ?? '').toLowerCase();
  if (status === '413' || raw.includes('maximum allowed size') || raw.includes('too large')) {
    return `Não foi possível ${action}: o arquivo passa de 5 MB.`;
  }
  if (status === '415' || raw.includes('mime type')) {
    return `Não foi possível ${action}: tipo de arquivo não permitido (use .xlsx ou .csv).`;
  }
  if (status === '404' || raw.includes('not found')) {
    return `Não foi possível ${action}: arquivo não encontrado.`;
  }
  return `Não foi possível ${action}. Tente novamente.`;
}
