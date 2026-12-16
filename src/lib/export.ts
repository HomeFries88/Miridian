import type { Assignment, DailyPlan, PersistedState, Settings } from '../types';
import { fmt12, fmtMinutes, prettyDate } from './dates';
import { QUADRANT_META, TYPE_META, linesOf, score } from './scoring';

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(assignments: Assignment[], settings: Settings, today: string): string {
  const head = ['title', 'type', 'due_date', 'days_remaining', 'est_minutes', 'minutes_logged', 'importance', 'urgency', 'priority', 'quadrant', 'completed'];
  const rows = assignments.map((a) => {
    const s = score(a, today, settings.dailyStudyMinutes, undefined, linesOf(settings));
    return [a.title, TYPE_META[a.type].label, a.dueDate, s.d, a.estimatedMinutes, a.minutesLogged, s.I.toFixed(1), s.U.toFixed(1), s.P.toFixed(1), QUADRANT_META[s.quadrant].label, a.completed ? 'yes' : 'no'];
  });
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function planLines(plan: DailyPlan | undefined, byId: Map<string, Assignment>): string[] {
  if (!plan || !plan.blocks.length) return ['  (nothing scheduled)'];
  return plan.blocks.map((b) => {
    const t = `${fmt12(b.start)}–${fmt12(b.end)}`;
    if (b.kind === 'break') return `  ${t}  break`;
    if (b.kind === 'event') return `  ${t}  ${byId.get(b.segments[0]?.assignmentId ?? '')?.title ?? '?'}`;
    const what = b.segments.map((s) => `[${b.done || s.done ? 'x' : ' '}] ${byId.get(s.assignmentId)?.title ?? '?'} (${s.minutes}m)`).join(' + ');
    return `  ${t}  ${what}`;
  });
}

export function toTXT(assignments: Assignment[], settings: Settings, today: string, plan?: DailyPlan): string {
  const byId = new Map(assignments.map((a) => [a.id, a]));
  const lines = [`ASSIGNMENTS — ${prettyDate(today)}`, ''];
  for (const q of ['do', 'plan', 'quick', 'later'] as const) {
    const items = assignments
      .filter((a) => !a.completed)
      .map((a) => ({ a, s: score(a, today, settings.dailyStudyMinutes, undefined, linesOf(settings)) }))
      .filter((x) => x.s.quadrant === q)
      .sort((x, y) => y.s.P - x.s.P);
    lines.push(`== ${QUADRANT_META[q].label} ==`);
    if (!items.length) lines.push('  —');
    for (const { a, s } of items) lines.push(`  [ ] ${a.title} · ${TYPE_META[a.type].short} · due ${a.dueDate} · ${fmtMinutes(s.remaining)} left · P ${s.P.toFixed(1)}`);
    lines.push('');
  }
  const done = assignments.filter((a) => a.completed);
  if (done.length) {
    lines.push('== COMPLETED ==');
    done.forEach((a) => lines.push(`  [x] ${a.title}`));
    lines.push('');
  }
  lines.push(`TODAY'S PLAN`, ...planLines(plan, byId));
  return lines.join('\n');
}

export const toJSON = (state: PersistedState) => JSON.stringify(state, null, 2);

/** All data as one copy-pasteable save code (base64 of the JSON backup). UTF-8 safe. */
export const toCode = (state: PersistedState): string => btoa(unescape(encodeURIComponent(JSON.stringify(state))));

/** Decode a save code back to its JSON text, or null if it isn't a valid code. */
export const parseCode = (code: string): string | null => {
  try {
    const json = decodeURIComponent(escape(atob(code.trim().replace(/\s+/g, ''))));
    JSON.parse(json); // validate it's JSON before handing back
    return json;
  } catch {
    return null;
  }
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Light, print-ready page of the daily plan (used where window.print is unavailable). */
export function printableHTML(plan: DailyPlan | undefined, assignments: Assignment[]): string {
  const byId = new Map(assignments.map((a) => [a.id, a]));
  const study = plan?.blocks.filter((b) => b.kind === 'study') ?? [];
  const total = study.reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  const rows = (plan?.blocks ?? [])
    .map((b) => {
      const t = `${fmt12(b.start)} – ${fmt12(b.end)}`;
      if (b.kind === 'break') return `<tr class="brk"><td>${t}</td><td>Break</td></tr>`;
      if (b.kind === 'event') return `<tr><td>${t}</td><td>${esc(byId.get(b.segments[0]?.assignmentId ?? '')?.title ?? '?')}</td></tr>`;
      // One box per task, so each can be ticked off on paper too.
      const what = b.segments.map((s) => `<b class="box">${b.done || s.done ? '✓' : ''}</b>${esc(byId.get(s.assignmentId)?.title ?? '?')} <span>${s.minutes}m</span>`).join('<br>');
      return `<tr><td>${t}</td><td>${what}</td></tr>`;
    })
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Daily Action Plan</title><style>
body{font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#000;background:#fff;margin:32px}
h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:#444}table{border-collapse:collapse;width:100%}
td{border-bottom:1px solid #ccc;padding:8px 6px;vertical-align:top}td:first-child{white-space:nowrap;width:12em}
.brk td{color:#888;font-size:12px;padding:3px 6px}.box{display:inline-block;width:14px;height:14px;border:1px solid #000;margin-right:8px;text-align:center;line-height:14px;font-size:11px}
span{color:#666}tr{break-inside:avoid}</style></head><body>
<h1>Daily Action Plan — ${esc(plan ? prettyDate(plan.date) : '')}</h1><p>${fmtMinutes(total)} of study in ${study.length} blocks</p>
<table>${rows || '<tr><td colspan="2">Nothing scheduled.</td></tr>'}</table>
<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`;
}
