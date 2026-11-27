/**
 * Google Identity Services (GIS) token client — used to connect ADDITIONAL
 * Google inboxes (read-only Gmail) via a popup, without touching the Supabase
 * login session. Each connect returns a short-lived access token for the chosen
 * account; tokens live in memory only (reconnect per session).
 *
 * Requires VITE_GOOGLE_CLIENT_ID (the OAuth *Web* client id) and that client's
 * "Authorized JavaScript origins" to include this app's origin.
 */
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

interface GisTokenResponse {
  access_token?: string;
  error?: string;
}
interface GisTokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
}
interface GoogleGis {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        prompt?: string;
        callback: (resp: GisTokenResponse) => void;
        error_callback?: (err: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
    };
  };
}
declare global {
  interface Window {
    google?: GoogleGis;
  }
}

let scriptPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load Google sign-in.'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export const clientId = (): string | undefined => import.meta.env.VITE_GOOGLE_CLIENT_ID;
export const gmailConnectConfigured = (): boolean => Boolean(clientId());

/** Open Google's account chooser and return a Gmail-read token + the chosen address. */
export async function connectGoogleInbox(): Promise<{ email: string; token: string }> {
  const id = clientId();
  if (!id) throw new Error('Connecting extra inboxes needs VITE_GOOGLE_CLIENT_ID set (see SUPABASE_SETUP.md).');
  await loadGis();
  const g = window.google;
  if (!g) throw new Error('Google sign-in is unavailable.');

  const token = await new Promise<string>((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: GMAIL_SCOPE,
      prompt: 'select_account',
      callback: (resp) => (resp.access_token ? resolve(resp.access_token) : reject(new Error(resp.error || 'Connection failed.'))),
      error_callback: (err) => reject(new Error(err.message || 'Connection cancelled.')),
    });
    client.requestAccessToken();
  });

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Connected, but could not read the account address.');
  const data = (await res.json()) as { emailAddress?: string };
  return { email: data.emailAddress || 'connected account', token };
}
