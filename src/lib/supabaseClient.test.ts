import { describe, expect, it } from 'vitest';
import { resolveSupabaseRuntimeConfig } from './supabaseClient';

describe('supabaseClient', () => {
  it('prefers the publishable key when both public key env vars are present', () => {
    expect(resolveSupabaseRuntimeConfig({
      VITE_SUPABASE_URL: ' https://example.supabase.co ',
      VITE_SUPABASE_PUBLISHABLE_KEY: ' publishable-key ',
      VITE_SUPABASE_ANON_KEY: ' anon-key ',
    })).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'publishable-key',
      configured: true,
    });
  });

  it('normalizes Supabase runtime config from Vite env values', () => {
    expect(resolveSupabaseRuntimeConfig({
      VITE_SUPABASE_URL: ' https://example.supabase.co ',
      VITE_SUPABASE_ANON_KEY: ' anon-key ',
    })).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'anon-key',
      configured: true,
    });
  });

  it('marks the client as unconfigured when either env value is missing', () => {
    expect(resolveSupabaseRuntimeConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' })).toEqual({
      url: 'https://example.supabase.co',
      anonKey: null,
      configured: false,
    });
  });
});