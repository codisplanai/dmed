import { describe, it, expect } from 'vitest';
import { createSupabaseClient, createSupabaseClientFromEnv } from '@/lib/supabase';

describe('createSupabaseClient', () => {
  it('returns null when env vars are missing or blank', () => {
    expect(createSupabaseClient(undefined, undefined)).toBeNull();
    expect(createSupabaseClient('', 'key')).toBeNull();
    expect(createSupabaseClient('https://example.supabase.co', '')).toBeNull();
  });

  it('returns client when url and anon key are provided', () => {
    const client = createSupabaseClient('https://example.supabase.co', 'anon-key');
    expect(client).not.toBeNull();
  });
});

describe('createSupabaseClientFromEnv', () => {
  it('falls back to NEXT_PUBLIC_SUPABASE_* when VITE_* vars are absent or blank', () => {
    expect(
      createSupabaseClientFromEnv({
        VITE_SUPABASE_URL: '',
        VITE_SUPABASE_ANON_KEY: '   ',
        NEXT_PUBLIC_SUPABASE_URL: 'https://vercel-integration.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'next-public-anon',
      }),
    ).not.toBeNull();

    expect(
      createSupabaseClientFromEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'https://vercel-publishable.supabase.co',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      }),
    ).not.toBeNull();
  });

  it('returns null when both VITE_* and NEXT_PUBLIC_* are missing', () => {
    expect(createSupabaseClientFromEnv({})).toBeNull();
  });
});
