import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cloudEnabled, supabaseAnonKey, supabaseUrl } from '@/lib/config';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!cloudEnabled) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
