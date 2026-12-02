import type { ParserSettings } from './types';

/** No configuration = original parser behavior. */
export const DEFAULT_PARSER_SETTINGS: ParserSettings = Object.freeze({
  dividirMultiplosDependentes: false,
});

/** Coerce a stored (jsonb) value into ParserSettings, defaulting unknown/missing keys. */
export function normalizeParserSettings(raw: unknown): ParserSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    dividirMultiplosDependentes: obj.dividirMultiplosDependentes === true,
  };
}
