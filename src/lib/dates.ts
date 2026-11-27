const pad = (n: number) => String(n).padStart(2, '0');

export const toISODate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Parse 'YYYY-MM-DD' as a LOCAL date (new Date('YYYY-MM-DD') would be UTC). */
export function parseLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export const todayISO = () => toISODate(new Date());

/** Whole calendar days from `fromISO` to `toISO` (DST-safe). */
export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((parseLocal(toISO).getTime() - parseLocal(fromISO).getTime()) / 86_400_000);
}

/**
 * Continuous days from `nowMs` until the deadline. With a `dueTime` ('HH:mm')
 * the deadline is that exact local minute; otherwise it's the END of the due
 * day (local 23:59:59.999). Decreases every hour so the matrix dots creep
 * toward "now" in real time. Negative once the deadline has passed.
 */
export function daysUntilDue(dueISO: string, nowMs: number, dueTime?: string): number {
  const due = parseLocal(dueISO);
  if (dueTime && /^\d{1,2}:\d{2}$/.test(dueTime)) {
    const [h, m] = dueTime.split(':').map(Number);
    due.setHours(h, m, 0, 0);
  } else {
    due.setHours(23, 59, 59, 999);
  }
  return (due.getTime() - nowMs) / 86_400_000;
}

export function addDays(iso: string, n: number): string {
  const d = parseLocal(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function dueLabel(d: number): string {
  if (d < 0) return `OVERDUE ${-d}d`;
  if (d === 0) return 'TODAY';
  if (d === 1) return 'TOMORROW';
  return `${d}d`;
}

export function prettyDate(iso: string): string {
  return parseLocal(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export const hhmmToMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const minToHHMM = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

export function fmt12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

export const nowMinutes = () => {
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
};

export function fmtMinutes(m: number): string {
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}
