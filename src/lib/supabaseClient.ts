import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseRuntimeConfig {
  url: string | null;
  anonKey: string | null;
  configured: boolean;
}

let cachedSupabaseClient: SupabaseClient | null = null;
let cachedConfigKey: string | null = null;

export function resolveSupabaseRuntimeConfig(env: Partial<ImportMetaEnv> = import.meta.env): SupabaseRuntimeConfig {
  const url = env.VITE_SUPABASE_URL?.trim() || null;
  const anonKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
    || env.VITE_SUPABASE_ANON_KEY?.trim()
    || null;

  return {
    url,
    anonKey,
    configured: url !== null && anonKey !== null,
  };
}

export function getSupabaseClient(env: Partial<ImportMetaEnv> = import.meta.env): SupabaseClient | null {
  const config = resolveSupabaseRuntimeConfig(env);
  if (!config.configured || config.url === null || config.anonKey === null) {
    return null;
  }

  const configKey = `${config.url}|${config.anonKey}`;
  if (cachedSupabaseClient !== null && cachedConfigKey === configKey) {
    return cachedSupabaseClient;
  }

  cachedSupabaseClient = createClient(config.url, config.anonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
    },
  });
  cachedConfigKey = configKey;

  return cachedSupabaseClient;
}

export function resetSupabaseClientCache() {
  cachedSupabaseClient = null;
  cachedConfigKey = null;
}

export const supabase = getSupabaseClient();