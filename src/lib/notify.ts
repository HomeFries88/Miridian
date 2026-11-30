/**
 * Lightweight browser reminders — a once-a-day summary notification of due /
 * overdue work. No backend: these fire while the app is open (or on load), not
 * when it's closed (that would need push infrastructure). Secure-context only
 * (localhost + https).
 */
import type { Assignment } from '../types';
import { score } from './scoring';

const LAST_KEY = 'eisen.lastNotified';

export const notifySupported = (): boolean => typeof window !== 'undefined' && 'Notification' in window;
export const notifyPermission = (): NotificationPermission => (notifySupported() ? Notification.permission : 'denied');

/** Ask for notification permission (must be called from a user gesture). */
export async function requestNotify(): Promise<boolean> {
  if (!notifySupported()) return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** Fire at most one summary notification per calendar day. */
export function maybeNotifyDueSoon(assignments: Assignment[], today: string, now: number, dailyStudyMinutes: number): void {
  if (notifyPermission() !== 'granted') return;
  try {
    if (localStorage.getItem(LAST_KEY) === today) return;
  } catch {
    /* ignore */
  }
  const active = assignments.filter((a) => !a.completed && a.type !== 'event').map((a) => score(a, today, dailyStudyMinutes, now));
  const overdue = active.filter((s) => s.dd < 0).length;
  const dueToday = active.filter((s) => s.dd >= 0 && s.d === 0).length;
  if (overdue + dueToday === 0) return;

  const parts: string[] = [];
  if (dueToday) parts.push(`${dueToday} due today`);
  if (overdue) parts.push(`${overdue} overdue`);
  try {
    const n = new Notification('Miridian daily reminder', { body: `${parts.join(' · ')}\n(Turn off: Settings → Reminders)`, tag: 'miridian-due' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    localStorage.setItem(LAST_KEY, today);
  } catch {
    /* notification construction can throw on some platforms */
  }
}
