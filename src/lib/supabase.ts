import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseEnv = Record<string, string | undefined>;

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

export function createSupabaseClient(
  url?: string,
  anonKey?: string,
): SupabaseClient | null {
  const cleanUrl = url?.trim();
  const cleanKey = anonKey?.trim();
  if (!cleanUrl || !cleanKey) {
    return null;
  }
  // PKCE keeps tokens out of the URL in e-mail confirmation links (audit point 14)
  return createClient(cleanUrl, cleanKey, { auth: { flowType: 'pkce' } });
}

export function createSupabaseClientFromEnv(env: SupabaseEnv): SupabaseClient | null {
  return createSupabaseClient(
    firstNonEmpty(env.VITE_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL),
    firstNonEmpty(
      env.VITE_SUPABASE_ANON_KEY,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
  );
}

export const supabase: SupabaseClient | null = createSupabaseClientFromEnv({
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_SUPABASE_URL: import.meta.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

export function isSupabaseConfigured(): boolean {
  return supabase !== null;
}
