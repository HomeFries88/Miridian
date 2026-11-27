/**
 * Gmail import. Reuses the Google access token Supabase returns after signing in
 * with the `gmail.readonly` scope (session.provider_token) and calls the Gmail
 * REST API directly from the browser (Google allows CORS for authorized
 * requests, so no backend is needed).
 *
 * Deliberately NON-automatic: this only ever reads your recent inbox when you
 * open the importer, and nothing becomes a task until you tick it in the review
 * list. We never read full message bodies — just subject/sender/snippet.
 */
import type { AssignmentType } from '../types';
import { addDays, todayISO } from './dates';
import { guessType } from './gcal';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface EmailCandidate {
  sourceId: string; // 'gmail:<account>:<messageId>'
  account: string; // which connected inbox this came from
  title: string; // subject
  from: string; // sender display name / address
  when: string; // human-readable received time
  receivedMs: number; // for sorting across accounts
  snippet: string; // short preview Gmail provides
  dueDate: string; // default; the importer lets you set the real one
  estimatedMinutes: number;
  type: AssignmentType;
}

export interface InboxSource {
  email: string;
  token: string;
}
export interface MultiResult {
  candidates: EmailCandidate[];
  failures: { email: string; message: string; needsReconnect: boolean }[];
}

export class GmailError extends Error {
  needsReconnect: boolean;
  constructor(message: string, needsReconnect = false) {
    super(message);
    this.needsReconnect = needsReconnect;
  }
}

interface GmailHeader {
  name: string;
  value: string;
}
interface GmailMessage {
  id: string;
  snippet?: string;
  internalDate?: string;
  payload?: { headers?: GmailHeader[] };
}

const header = (m: GmailMessage, name: string) =>
  m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

/** "Jane Doe <jane@x.com>" → "Jane Doe"; "bob@x.com" → "bob@x.com". */
function senderName(from: string): string {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return (m[1].trim() || m[2].trim());
  return from.trim();
}

async function call<T>(url: string, token: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new GmailError('Could not reach Gmail. Check your connection and try again.');
  }
  if (!res.ok) {
    if (res.status === 401) throw new GmailError('Google access expired — reconnect Google.', true);
    if (res.status === 403)
      throw new GmailError(
        'Google denied the request. Enable the "Gmail API" in your Google Cloud project and add the gmail.readonly scope, then reconnect.',
        true,
      );
    throw new GmailError(`Gmail request failed (${res.status}).`);
  }
  return (await res.json()) as T;
}

/** Fetch one inbox's most recent messages (metadata only) and map them to candidates. */
export async function fetchEmailCandidates(token: string, accountEmail: string, max = 25): Promise<EmailCandidate[]> {
  const list = await call<{ messages?: { id: string }[] }>(
    `${GMAIL}/messages?maxResults=${max}&labelIds=INBOX`,
    token,
  );
  const ids = (list.messages ?? []).map((m) => m.id);
  if (!ids.length) return [];

  const metaUrl = (id: string) =>
    `${GMAIL}/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`;
  const msgs = await Promise.all(ids.map((id) => call<GmailMessage>(metaUrl(id), token)));

  const defaultDue = addDays(todayISO(), 3);
  return msgs.map((m) => {
    const title = (header(m, 'Subject') || '(no subject)').trim();
    const from = senderName(header(m, 'From'));
    const receivedMs = m.internalDate ? Number(m.internalDate) : 0;
    const when = receivedMs
      ? new Date(receivedMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : '';
    return {
      sourceId: `gmail:${accountEmail}:${m.id}`,
      account: accountEmail,
      title,
      from,
      when,
      receivedMs,
      snippet: (m.snippet ?? '').trim(),
      dueDate: defaultDue,
      estimatedMinutes: 30,
      type: guessType(title),
    };
  });
}

/** Fetch across several connected inboxes; collects per-inbox failures instead of failing all. */
export async function fetchEmailCandidatesMulti(sources: InboxSource[], max = 25): Promise<MultiResult> {
  const settled = await Promise.allSettled(sources.map((s) => fetchEmailCandidates(s.token, s.email, max)));
  const candidates: EmailCandidate[] = [];
  const failures: MultiResult['failures'] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') candidates.push(...r.value);
    else {
      const e = r.reason as GmailError;
      failures.push({ email: sources[i].email, message: e?.message || 'Could not load this inbox.', needsReconnect: Boolean(e?.needsReconnect) });
    }
  });
  candidates.sort((a, b) => b.receivedMs - a.receivedMs); // newest first across all inboxes
  return { candidates, failures };
}
