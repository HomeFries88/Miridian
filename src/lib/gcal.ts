/**
 * Google Calendar import. Uses the Google access token that Supabase hands back
 * after signing in with the `calendar.readonly` scope (session.provider_token),
 * and calls the Calendar REST API directly from the browser (Google allows CORS
 * for authorized requests, so no backend is needed).
 */
import type { AssignmentType } from '../types';

const GCAL = 'https://www.googleapis.com/calendar/v3';

export interface CalCandidate {
  sourceId: string; // 'gcal:<eventId>'
  title: string;
  dueDate: string; // 'YYYY-MM-DD' local
  startTime?: string; // 'HH:mm' local start, for timed events (absent when all-day)
  estimatedMinutes: number; // the event's real length (end − start)
  type: AssignmentType;
  when: string; // human-readable for the preview
  allDay: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Light keyword guess so imported events land in a sensible type (user can change it). */
export function guessType(title: string): AssignmentType {
  const t = title.toLowerCase();
  if (/\b(exam|final|midterm|test)\b/.test(t)) return 'exam';
  if (/\b(quiz)\b/.test(t)) return 'quiz';
  if (/\b(project|essay|paper|report|presentation|lab|assignment|homework due|due)\b/.test(t)) return 'project';
  return 'daily';
}

export class CalendarError extends Error {
  needsReconnect: boolean;
  constructor(message: string, needsReconnect = false) {
    super(message);
    this.needsReconnect = needsReconnect;
  }
}

/** Fetch upcoming events from the user's primary calendar and map them to candidates. */
export async function fetchCalendarCandidates(token: string, daysAhead = 45): Promise<CalCandidate[]> {
  const now = new Date();
  const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const timeMax = new Date(now.getTime() + daysAhead * 86_400_000).toISOString();
  const url =
    `${GCAL}/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250` +
    `&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`;

  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new CalendarError('Could not reach Google Calendar. Check your connection and try again.');
  }
  if (!res.ok) {
    if (res.status === 401) throw new CalendarError('Google access expired — reconnect Google Calendar.', true);
    if (res.status === 403)
      throw new CalendarError(
        'Google denied the request. Enable the "Google Calendar API" in your Google Cloud project, then reconnect.',
        true,
      );
    throw new CalendarError(`Google Calendar request failed (${res.status}).`);
  }

  const data = (await res.json()) as { items?: GoogleEvent[] };
  const items = data.items ?? [];
  return items
    .filter((e) => e.status !== 'cancelled' && (e.start?.date || e.start?.dateTime))
    .map(mapEvent);
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

function mapEvent(e: GoogleEvent): CalCandidate {
  const allDay = Boolean(e.start?.date);
  let dueDate: string;
  let startTime: string | undefined;
  let estimatedMinutes = 30;
  let when: string;

  if (allDay) {
    dueDate = e.start!.date!; // already 'YYYY-MM-DD'
    estimatedMinutes = 60;
    when = new Date(`${dueDate}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  } else {
    const start = new Date(e.start!.dateTime!);
    dueDate = toLocalISODate(start);
    startTime = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
    if (e.end?.dateTime) {
      const mins = Math.round((new Date(e.end.dateTime).getTime() - start.getTime()) / 60_000);
      estimatedMinutes = Math.min(Math.max(mins, 15), 600);
    }
    when = start.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  const title = (e.summary || '(untitled event)').trim();
  // A timed calendar entry is a fixed commitment → default to the blocking 'event'
  // type so the plan schedules around it. All-day entries are more like deadlines.
  const type: AssignmentType = allDay ? guessType(title) : 'event';
  return { sourceId: `gcal:${e.id}`, title, dueDate, startTime, estimatedMinutes, type, when, allDay };
}
