import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Default Supabase project URL derived from configured Supabase database host
const DEFAULT_SUPABASE_URL = 'https://fhhundcyytqsijydtcwd.supabase.co';

export const SUPABASE_URL: string =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;

export const SUPABASE_ANON_KEY: string =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// Create real client only when valid configuration is present.
// Never fallback to a dummy key that fails closed with runtime 401s during OAuth exchange.
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        // We manage OAuth PKCE callback processing explicitly in AuthContext
        // to prevent race conditions and guarantee single code exchange.
        detectSessionInUrl: false,
        storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase client is not configured. Missing required VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
    );
  }
  return supabase;
}
