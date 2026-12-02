import { describe, it, expect } from 'vitest';
import { createSupabaseClient } from '@/lib/supabase';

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
