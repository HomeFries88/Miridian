/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string; // OAuth Web client id, for connecting extra Gmail inboxes
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
