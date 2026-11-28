/**
 * Parse text copied from the Google Classroom "To-do" list into assignment
 * candidates. No API, no sign-in — it just reads text the student already has.
 *
 * Each assignment copies out as: a title line, a class line (always carries a
 * "Per NN" / section code), and an optional date line. A bare weekday+date
 * ("Sunday, Dec 6") is the DUE date; a "Posted …" line is NOT a due date.
 */

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};
const pad = (n: number) => String(n).padStart(2, '0');

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export interface ParsedAssignment {
  sourceId: string; // 'classroom:<assignmentId or hash>'
  title: string;
  course: string;
  dueDate: string | null; // 'YYYY-MM-DD', or null when there's no due date
}

const WEEKDAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * "Today" / "Tomorrow" / "Monday" / "Sunday, Dec 6" / "Dec 6" → 'YYYY-MM-DD'.
 * Classroom shows the next couple of days as relative words, so handle those too.
 * Null if unparseable.
 */
export function parseClassroomDate(text: string, now: Date = new Date()): string | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const s = text.trim().toLowerCase().replace(/^due\s+/, '');

  // Relative words.
  if (/^today\b/.test(s)) return fmtDate(today);
  if (/^tomorrow\b/.test(s)) return fmtDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  if (/^yesterday\b/.test(s)) return fmtDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));

  const m = text.match(/([A-Za-z]{3,})\s+(\d{1,2})/); // "Month Day" somewhere in the line
  if (m) {
    const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (mon == null) return null;
    const day = parseInt(m[2], 10);
    if (!(day >= 1 && day <= 31)) return null;
    let year = now.getFullYear();
    let d = new Date(year, mon, day);
    if (d.getTime() < today.getTime() - 86_400_000) {
      year++;
      d = new Date(year, mon, day);
    }
    return `${year}-${pad(mon + 1)}-${pad(day)}`;
  }

  // Bare weekday with no month/day ("Monday") → its next upcoming occurrence.
  const wd = s.match(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/);
  if (wd && !/\d/.test(s)) {
    const target = WEEKDAYS[wd[1]];
    let add = (target - today.getDay() + 7) % 7;
    if (add === 0) add = 7; // Classroom wouldn't show a bare weekday for today
    return fmtDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + add));
  }

  return null;
}

interface Tok {
  text: string;
  url?: string;
}

function tokenize(raw: string): Tok[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      l = l.replace(/^\d{1,3}[.)]\s+/, ''); // list marker "1. " / "2) " (space required so "1.1" survives)
      const md = l.match(/^\[([^\]]*)\]\((https?:\/\/[^)]+)\)$/); // markdown link → text (+ url)
      if (md) return { text: md[1].trim(), url: md[2] };
      return { text: l };
    })
    .filter((t) => t.text && !['assignment', 'material', 'question'].includes(t.text.toLowerCase()));
}

const isCourse = (t: string) => /\bper\s*\d+\b/i.test(t) || /\b\d{3}-\d{4}\b/.test(t);
const isDateish = (t: string) => {
  const s = t.trim().toLowerCase().replace(/^due\s+/, '');
  if (/^(today|tomorrow|yesterday)\b/.test(s)) return true;
  // "Weekday, Mon D" / "Mon D"
  if (/[A-Za-z]{3,}\s+\d{1,2}\b/.test(t) && /(mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(t)) return true;
  // bare weekday ("Monday") with no digits
  if (/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/.test(s) && !/\d/.test(s)) return true;
  return false;
};
const assignmentId = (u?: string): string | undefined => u?.match(/\/a\/([^/?]+)/)?.[1];

/** Parse a Classroom to-do paste. Anchors on class lines: the line before is the title. */
export function parseClassroomPaste(raw: string, now: Date = new Date()): ParsedAssignment[] {
  const t = tokenize(raw);
  const out: ParsedAssignment[] = [];
  for (let i = 0; i < t.length; i++) {
    if (!isCourse(t[i].text)) continue;
    const titleTok = t[i - 1];
    if (!titleTok || isCourse(titleTok.text)) continue; // need a real title line before the class
    const next = t[i + 1];
    let dueDate: string | null = null;
    if (next && isDateish(next.text) && !/^posted\b/i.test(next.text)) dueDate = parseClassroomDate(next.text, now);
    const id = assignmentId(t[i].url) || assignmentId(titleTok.url) || assignmentId(next?.url);
    const sourceId = id ? `classroom:${id}` : `classroom:${hash(titleTok.text + '|' + t[i].text)}`;
    out.push({ sourceId, title: titleTok.text, course: t[i].text, dueDate });
  }
  const seen = new Set<string>();
  return out.filter((a) => (seen.has(a.sourceId) ? false : (seen.add(a.sourceId), true)));
}
