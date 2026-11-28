/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string; // OAuth Web client id, for connecting extra Gmail inboxes
  readonly VITE_SYNC_URL?: string; // standalone build only: Supabase URL for sync (sign-in stays off)
  readonly VITE_SYNC_KEY?: string; // standalone build only: Supabase anon key for sync
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
