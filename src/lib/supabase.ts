/**
 * Supabase client — the signed-in cloud backend.
 *
 * Reads its URL + anon key from Vite env vars (see `.env.example`). The anon
 * key is a *public* key and is safe to ship in the browser; per-user data
 * isolation is enforced server-side by Row-Level Security (see supabase/schema.sql),
 * never by this client. When the env vars are absent the app stays fully
 * local (localStorage only) and no sign-in UI appears.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (client) return client;
  if (!url || !anonKey) return null;
  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true, // completes OAuth / magic-link redirects
      // Implicit flow carries the session in the redirect URL itself, so a magic
      // link signs you in whichever browser opens it — no per-browser code
      // verifier required (PKCE breaks when the email opens in another browser).
      flowType: 'implicit',
    },
  });
  return client;
}

/** True when Supabase is configured for this build (shows the sign-in UI). */
export const supabaseConfigured = () => Boolean(url && anonKey);

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
}
