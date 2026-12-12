import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = !!url && !!anon;

let client: SupabaseClient | null = null;
/** Browser/server client with the public anon key. Never the service role. */
export function supabase(): SupabaseClient {
  if (!url || !anon) throw new Error('Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  client ??= createClient(url, anon, { auth: { persistSession: typeof window !== 'undefined', detectSessionInUrl: true, flowType: 'implicit' } });
  return client;
}

export const appStoreUrl = process.env.NEXT_PUBLIC_APP_STORE_URL || null;
