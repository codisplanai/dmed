import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

export const supabase: SupabaseClient | null = createSupabaseClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);

export function isSupabaseConfigured(): boolean {
  return supabase !== null;
}
