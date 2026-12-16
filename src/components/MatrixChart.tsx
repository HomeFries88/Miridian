import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Assignment, AssignmentType, Scores } from '../types';
import { actions, useStore } from '../store';
import { dueLabel, fmt12, fmtMinutes, hhmmToMin, minToHHMM, prettyDate } from '../lib/dates';
import { QUADRANT_META, TYPE_META, alongAxis, dayAt, linesOf, nodeRadius, priorityColor, quadrantOf, score, typeColor } from '../lib/scoring';

interface Node {
  a: Assignment;
  s: Scores;
  x: number;
  y: number;
}
interface Cluster {
  key: string;
  x: number;
  y: number;
  items: Node[];
}
/** A time-blocking event, drawn as a full-height vertical band across its time window. */
interface EventBar {
  a: Assignment;
  s: Scores;
  xL: number; // left pixel (window end — nearer the deadline)
  xR: number; // right pixel (window start)
}
/** The part of the chart in view. Across, it's places along the axis (see alongAxis), not days. */
type View = { x0: number; x1: number; y0: number; y1: number };

const MARGIN = { l: 46, r: 18, t: 18, b: 40 };
const LEGEND_H = 18; // the row of type colors above the chart
const DOT_SCALE = { small: 0.75, medium: 1, large: 1.35 };
const TOP_LABELS = 5; // how many titles "the top few" is
const ZOOM_CTRL_W = 30; // width of the floating zoom buttons + their gap, kept clear of labels

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Slide a [a0,a1] window to fit inside [lo,hi], shrinking only if wider than the range. */
function clampRange(a0: number, a1: number, lo: number, hi: number): [number, number] {
  const w = Math.min(a1 - a0, hi - lo);
  if (w >= hi - lo) return [lo, hi];
  if (a0 < lo) return [lo, lo + w];
  if (a1 > hi) return [hi - w, hi];
  return [a0, a1];
}

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}
function ticks(lo: number, hi: number, count: number): number[] {
  const step = niceStep((hi - lo) / Math.max(count, 1));
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

/** Snap a raw hour step to a readable value (1,2,3,6,12,24…). */
function niceHourStep(raw: number): number {
  for (const c of [1, 2, 3, 6, 12, 24, 48, 72, 168]) if (c >= raw) return c;
  return 168;
}

/** Build x-axis ticks: whole days when the window is wide, hours once zoomed in
 *  far enough that day steps would go fractional (0.1 days reads badly). */
function xAxisTicks(vx0: number, vx1: number, maxDays: number): { d: number; label: string }[] {
  if (niceStep((vx1 - vx0) / 7) >= 1) {
    return ticks(vx0, vx1, 7).map((d) => ({ d, label: d >= maxDays ? `${maxDays}+` : `${Math.round(d)}` }));
  }
  const hStep = niceHourStep(((vx1 - vx0) * 24) / 7);
  const out: { d: number; label: string }[] = [];
  for (let h = Math.ceil((vx0 * 24) / hStep - 1e-9) * hStep; h <= vx1 * 24 + 1e-9; h += hStep) {
    const hr = Math.round(h);
    const label = hr <= 0 ? '0' : hr % 24 === 0 ? `${hr / 24}d` : hr < 24 ? `${hr}h` : `${Math.floor(hr / 24)}d ${hr % 24}h`;
    out.push({ d: h / 24, label });
  }
  return out;
}

/** The same for the axis with more room for what's due soon: days that spread out nicely on it, or the plain ones once zoomed in. */
function soonTicks(d0: number, d1: number, maxDays: number, at: (d: number) => number): { d: number; label: string }[] {
  const all =
    d0 < 0.5 && d1 - d0 >= 6
      ? [0, 1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60].filter((d) => d < maxDays && d <= d1).map((d) => ({ d, label: `${d}` }))
      : xAxisTicks(d0, d1, maxDays).filter((t) => t.d < maxDays);
  if (d1 >= maxDays - 1e-6) all.push({ d: maxDays, label: `${maxDays}+` });
  // None on top of each other; the far end and the near one always get theirs.
  const out: typeof all = [];
  for (const t of [...all].reverse()) if (!out.length || at(out[out.length - 1].d) - at(t.d) >= 26) out.push(t);
  return out.reverse();
}

type Spot = { id: string; x: number; y: number; r: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
const hits = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
/** How far a dot's edge is from a box. */
const gap = (b: Box, d: Spot) => Math.hypot(Math.max(b.x0 - d.x, d.x - b.x1, 0), Math.max(b.y0 - d.y, d.y - b.y1, 0)) - d.r;
const LABEL_CH = 6.1; // width of one letter of a label (they're all the same)
interface Label {
  id: string;
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
  text: string;
}
/** Find each title (or the shorter one after it) a spot beside its dot, most important first, clear of the other dots, titles and corners (and of the events' own titles, `bars`, if it can be). Those with no room go without. */
function placeLabels(list: (Spot & { texts: string[] })[], dots: Spot[], taken: Box[], bars: Box[], within: Box): Label[] {
  const out: Label[] = [];
  const full = [...taken];
  for (const own of list) {
    const { id, x, y, r, texts } = own;
    const spots: [number, number, Label['anchor']][] = [
      [x + r + 5, y, 'start'],
      [x - r - 5, y, 'end'],
      [x, y - r - 8, 'middle'],
      [x, y + r + 9, 'middle'],
      [x + r * 0.6, y + r + 8, 'start'],
      [x - r * 0.6, y + r + 8, 'end'],
      [x + r * 0.6, y - r - 7, 'start'],
      [x - r * 0.6, y - r - 7, 'end'],
    ];
    const tries = [bars, []].flatMap((avoid) => texts.flatMap((text) => spots.map((s) => [avoid, text, ...s] as const)));
    for (const [avoid, text, lx, ly, anchor] of tries) {
      const w = text.length * LABEL_CH;
      const x0 = anchor === 'start' ? lx : anchor === 'end' ? lx - w : lx - w / 2;
      const box = { x0, y0: ly - 6, x1: x0 + w, y1: ly + 6 };
      if (box.x0 < within.x0 || box.x1 > within.x1 || box.y0 < within.y0 || box.y1 > within.y1) continue;
      // (Clearly its own dot's: none of the others any nearer.)
      const near = Math.max(gap(box, own) + 1, 2);
      if (dots.some((d) => d.id !== id && gap(box, d) < near) || avoid.some((b) => hits(box, b)) || full.some((b) => hits(box, b))) continue;
      full.push(box);
      out.push({ id, x: lx, y: ly, anchor, text });
      break;
    }
  }
  return out;
}

/** Diamond path, used to mark event nodes apart from assignment circles. */
function diamond(cx: number, cy: number, r: number): string {
  return `M${cx},${(cy - r).toFixed(2)} L${(cx + r).toFixed(2)},${cy} L${cx},${(cy + r).toFixed(2)} L${(cx - r).toFixed(2)},${cy} Z`;
}
/** One pie slice path from the center (angles in radians). */
function slice(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${cx},${cy} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z`;
}

export function MatrixChart({
  onEdit,
  showCompleted,
  showEvents = true,
  touch = false,
  preview = false,
}: {
  onEdit: (id: string) => void;
  showCompleted: boolean;
  showEvents?: boolean;
  touch?: boolean;
  /** A picture of it for Settings: the same chart, with nothing to click. */
  preview?: boolean;
}) {
  const shown = (a: Assignment) => (showCompleted || !a.completed) && (showEvents || a.type !== 'event');
  const assignments = useStore((s) => s.assignments);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now);
  const settings = useStore((s) => s.settings);
  const { dailyStudyMinutes: daily, matrixMaxDays: maxDays, theme } = settings;
  const scale = settings.matrixScale ?? 'even';
  const lines = linesOf(settings);
  const climbs = settings.matrixClimb !== false;
  const labels = settings.matrixLabels ?? 'off';
  const byType = settings.matrixColor === 'type';
  const dotScale = DOT_SCALE[settings.matrixDots ?? 'medium'];
  /** How high on the chart it goes. */
  const height = (s: Scores) => (climbs ? s.Ieff : s.I);
  const radius = (a: Assignment) => (settings.matrixSameSize ? 8 : nodeRadius(a.estimatedMinutes)) * dotScale;
  const color = (a: Assignment) => (byType ? typeColor(a.type, theme) : 'var(--sky)');
  /** Brighter as it gets more pressing (with a color of its own, never too faint to tell which). */
  const strength = (P: number, least = 0) => Math.min(Math.max(byType ? 0.3 + (0.7 * P) / 10 : P / 10, least), 1);
  const ids = useId().replace(/[^\w-]/g, ''); // (there are two charts while Settings shows its preview)
  const hoverId = useStore((s) => s.hoverId);
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [hover, setHover] = useState<{ n: Node; px: number; py: number } | null>(null);
  const [picker, setPicker] = useState<Cluster | null>(null);
  const [pickHover, setPickHover] = useState<Node | null>(null); // item hovered inside the picker
  const [view, setView] = useState<View | null>(null); // null = full extents

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const types = byType ? (Object.keys(TYPE_META) as AssignmentType[]).filter((t) => assignments.some((a) => a.type === t && shown(a) && !(a.type === 'event' && a.dueTime))) : [];
  const M = types.length ? { ...MARGIN, t: MARGIN.t + LEGEND_H } : MARGIN;

  const W = Math.max(size.w, 200);
  const H = Math.max(size.h, 160);
  const iw = W - M.l - M.r;
  const ih = H - M.t - M.b;

  // Visible data window (clamped to the full extents in case maxDays shrank).
  const vx0 = clamp(view?.x0 ?? 0, 0, maxDays);
  const vx1 = clamp(view?.x1 ?? maxDays, 0, maxDays);
  const vy0 = clamp(view?.y0 ?? 0, 0, 10);
  const vy1 = clamp(view?.y1 ?? 10, 0, 10);
  const isZoomed = view != null;
  const edgePad = isZoomed ? 0 : Math.max(16, 12 * dotScale + 4); // > the largest dot radius plus its outline/glow

  const along = (d: number) => alongAxis(clamp(d, 0, maxDays), maxDays, scale);
  const sx = (d: number) => M.l + ((along(d) - vx0) / (vx1 - vx0 || 1)) * iw;
  const sy = (v: number) => M.t + (1 - (v - vy0) / (vy1 - vy0 || 1)) * ih;

  const { singles, pies, eventBars } = useMemo(() => {
    const visible = assignments.filter(shown);
    // Timed events become vertical bars; everything else (incl. timeless events) is a dot/diamond.
    const isTimedEvent = (a: Assignment) => a.type === 'event' && !!a.dueTime;
    const eventBars: EventBar[] = visible
      .filter(isTimedEvent)
      .map((a) => {
        const s = score(a, today, daily, now);
        const startDays = s.dd; // days until the event starts (left edge)
        const endDays = startDays + a.estimatedMinutes / 1440; // the end is later → more days remaining (right edge)
        return { a, s, xL: sx(startDays), xR: sx(endDays) };
      });
    const nodes: Node[] = visible
      .filter((a) => !isTimedEvent(a))
      .map((a) => {
        const s = score(a, today, daily, now);
        return { a, s, x: sx(s.dd), y: sy(height(s)) };
      });
    // Group items whose dots land on the same spot (same time + importance).
    const groups = new Map<string, Node[]>();
    for (const n of nodes) {
      const key = `${Math.round(n.x / (10 * dotScale))}|${Math.round(n.y / (10 * dotScale))}`;
      groups.set(key, [...(groups.get(key) ?? []), n]);
    }
    const singles: Node[] = [];
    const pies: Cluster[] = [];
    groups.forEach((items, key) => {
      if (items.length === 1) {
        singles.push(items[0]);
      } else {
        const cx = items.reduce((t, n) => t + n.x, 0) / items.length;
        const cy = items.reduce((t, n) => t + n.y, 0) / items.length;
        pies.push({ key, x: cx, y: cy, items: items.sort((p, q) => q.s.P - p.s.P) });
      }
    });
    singles.sort((p, q) => p.s.P - q.s.P); // highest priority drawn on top
    return { singles, pies, eventBars };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignments, today, now, daily, maxDays, scale, climbs, dotScale, M.t, showCompleted, showEvents, W, H, vx0, vx1, vy0, vy1]);

  const MINX = Math.max(maxDays * 0.04, 0.5);
  const MINY = 0.6;

  const applyWindow = (x0: number, x1: number, y0: number, y1: number) => {
    const full = Math.abs(x0) < 1e-6 && Math.abs(x1 - maxDays) < 1e-6 && Math.abs(y0) < 1e-6 && Math.abs(y1 - 10) < 1e-6;
    setView(full ? null : { x0, x1, y0, y1 });
  };

  // Zoom keeping the point under (px,py) pixel fixed. factor<1 zooms in.
  const zoomAround = (factor: number, px: number, py: number) => {
    const fx = clamp((px - M.l) / iw, 0, 1);
    const fy = clamp(1 - (py - M.t) / ih, 0, 1);
    const wx = vx1 - vx0;
    const wy = vy1 - vy0;
    const dataX = vx0 + fx * wx;
    const dataY = vy0 + fy * wy;
    const nwx = clamp(wx * factor, MINX, maxDays);
    const nwy = clamp(wy * factor, MINY, 10);
    const [x0, x1] = clampRange(dataX - fx * nwx, dataX - fx * nwx + nwx, 0, maxDays);
    const [y0, y1] = clampRange(dataY - fy * nwy, dataY - fy * nwy + nwy, 0, 10);
    applyWindow(x0, x1, y0, y1);
  };

  const zoomButton = (factor: number) => zoomAround(factor, M.l + iw / 2, M.t + ih / 2);

  const fit = () => {
    const pts = assignments
      .filter(shown)
      .map((a) => {
        const s = score(a, today, daily, now);
        return { x: along(s.dd), y: clamp(height(s), 0, 10) };
      });
    if (pts.length === 0) return setView(null);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const padX = Math.max((maxX - minX) * 0.15, MINX / 2, 0.75);
    const padY = Math.max((maxY - minY) * 0.15, MINY / 2, 0.75);
    const [x0, x1] = clampRange(minX - padX, maxX + padX, 0, maxDays);
    const [y0, y1] = clampRange(minY - padY, maxY + padY, 0, 10);
    applyWindow(x0, x1, y0, y1);
  };

  // Wheel to zoom (native listener so we can preventDefault without passive warnings).
  const wheel = settings.matrixWheel !== false;
  const zoomRef = useRef(zoomAround);
  zoomRef.current = zoomAround;
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !wheel || preview) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomRef.current(e.deltaY > 0 ? 1.12 : 1 / 1.12, e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [wheel, preview]);

  // Drag to pan (only meaningful when zoomed in).
  const drag = useRef<null | { px: number; py: number; win: View }>(null);
  const onPanDown = (e: React.PointerEvent) => {
    if (!isZoomed) return;
    drag.current = { px: e.clientX, py: e.clientY, win: { x0: vx0, x1: vx1, y0: vy0, y1: vy1 } };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onPanMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const wx = d.win.x1 - d.win.x0;
    const wy = d.win.y1 - d.win.y0;
    const dx = ((e.clientX - d.px) / iw) * wx;
    const dy = ((e.clientY - d.py) / ih) * wy;
    const [x0, x1] = clampRange(d.win.x0 - dx, d.win.x1 - dx, 0, maxDays);
    const [y0, y1] = clampRange(d.win.y0 + dy, d.win.y1 + dy, 0, 10);
    applyWindow(x0, x1, y0, y1);
  };
  const onPanUp = (e: React.PointerEvent) => {
    drag.current = null;
    try {
      (e.target as Element).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const [d0, d1] = [dayAt(vx0, maxDays, scale), dayAt(vx1, maxDays, scale)]; // the days in view
  const xTicks = scale === 'soon' ? soonTicks(d0, d1, maxDays, sx) : xAxisTicks(vx0, vx1, maxDays);
  const yTicks = ticks(vy0, vy1, 6);
  const narrow = W < 420;
  const fmtY = (v: number) => (Number.isInteger(v) ? `${v}` : v.toFixed(1));

  const qx = sx(lines.days);
  const qy = sy(lines.at);
  const inX = (d: number) => d >= d0 - 1e-9 && d <= d1 + 1e-9;
  const inY = (v: number) => v >= vy0 - 1e-9 && v <= vy1 + 1e-9;

  /** Lets the pets find a dot that's in view (see petDots). */
  const forPets = (x: number, y: number, r: number, items: Node[]) =>
    !preview && x >= M.l - edgePad && x <= W - M.r + edgePad && y >= M.t - edgePad && y <= H - M.b + edgePad
      ? { 'data-dots': items.map((n) => n.a.id).join(' '), 'data-at': `${x.toFixed(1)} ${y.toFixed(1)} ${r.toFixed(1)}` }
      : {};

  const grid = settings.matrixGrid !== false;
  const eventNames = settings.matrixEventNames !== false;
  const names = settings.matrixNames !== false && !narrow;
  const [cx, cy] = [clamp(qx, M.l, W - M.r), clamp(sy(lines.at), M.t, H - M.b)]; // where the quadrants meet
  const pieR = (c: Cluster) => Math.min(Math.max(Math.max(...c.items.map((it) => radius(it.a))) + 2, 10 * dotScale), 14 * dotScale);

  // Titles beside the dots: the ones in view, most pressing first.
  const titles = (() => {
    if (labels === 'off') return [];
    const within = { x0: M.l + 2, y0: M.t - 8, x1: W - M.r - 2, y1: H - M.b - 2 };
    const named = (n: Node) => !n.a.completed && (eventNames || n.a.type !== 'event');
    const spot = (items: Node[], x: number, y: number, r: number) => {
      const of = items.find(named); // the one to name it after
      return { id: (of ?? items[0]).a.id, x, y, r, P: (of ?? items[0]).s.P, named: !!of, title: of?.a.title ?? '', more: items.length - 1 };
    };
    const spots = [
      ...singles.map((n) => spot([n], n.x, n.y, radius(n.a))),
      ...pies.map((c) => spot(c.items, c.x, c.y, pieR(c))),
    ].filter((n) => n.x >= M.l - 1 && n.x <= W - M.r + 1 && n.y >= M.t - 1 && n.y <= H - M.b + 1);
    const cut = (n: { title: string; more: number }, most: number) => (n.title.length > most ? `${n.title.slice(0, most - 1).trimEnd()}…` : n.title) + (n.more ? ` +${n.more}` : '');
    const list = spots
      .filter((n) => n.named)
      .sort((a, b) => b.P - a.P)
      .slice(0, labels === 'top' ? TOP_LABELS : undefined)
      .map((n) => ({ ...n, texts: (narrow ? [14, 9] : [24, 14]).map((most) => cut(n, most)) }));
    const corner = (x0: number, y0: number, w: number) => ({ x0, y0, x1: x0 + w, y1: y0 + 18 });
    const taken = [
      { x0: W - 46, y0: 0, x1: W, y1: 130 }, // the zoom buttons
      ...(names ? [corner(M.l, M.t + 6, 70), corner(W - M.r - 80, M.t + 6, 80), corner(M.l, H - M.b - 20, 110), corner(W - M.r - 60, H - M.b - 20, 60)] : []),
    ];
    const bars = (eventNames ? eventBars : []).map((e) => ({ x0: (e.xL + e.xR) / 2 - 7, y0: M.t + 7, x1: (e.xL + e.xR) / 2 + 7, y1: M.t + 8 + e.a.title.length * 6.5 }));
    return placeLabels(list, spots, taken, bars, within);
  })();

  const closePicker = () => {
    setPicker(null);
    setPickHover(null);
    actions.hover(null);
  };

  // Shared tooltip body — used by the dot hover and the picker-row hover.
  const tipBody = (n: Node) => {
    if (n.a.type === 'event') {
      const end = n.a.dueTime ? minToHHMM(hhmmToMin(n.a.dueTime) + n.a.estimatedMinutes) : null;
      return (
        <>
          <b>{n.a.title}</b>
          <span>
            Event · {prettyDate(n.a.dueDate)} ({dueLabel(n.s.d)})
          </span>
          <span>
            {n.a.dueTime ? `${fmt12(n.a.dueTime)} – ${fmt12(end!)} · blocks ${fmtMinutes(n.a.estimatedMinutes)}` : 'No start time — add one to block your plan'}
          </span>
        </>
      );
    }
    return (
      <>
        <b>{n.a.title}</b>
        <span>
          {TYPE_META[n.a.type].label} · due {prettyDate(n.a.dueDate)}{n.a.dueTime ? ` at ${fmt12(n.a.dueTime)}` : ''} ({dueLabel(n.s.d)})
        </span>
        {n.a.type !== 'task' && (
          <span>
            {fmtMinutes(n.s.remaining)} left of {fmtMinutes(n.a.estimatedMinutes)}
          </span>
        )}
        <span className="tip-scores">
          I {height(n.s).toFixed(1)} · U {n.s.U.toFixed(1)} · P {n.s.P.toFixed(1)} · {QUADRANT_META[quadrantOf(height(n.s), n.s.dd, lines)].label}
        </span>
      </>
    );
  };

  const pickerLeft = picker ? Math.min(picker.x + 16, W - 250) : 0;
  const pickerTop = picker ? Math.min(picker.y, H - 200) : 0;

  return (
    <div className={`matrix ${preview ? 'matrix-preview' : ''}`} ref={wrap} inert={preview} aria-hidden={preview || undefined}>
      <svg ref={svgRef} width={W} height={H} role="group" aria-label="Urgency and importance matrix">
        <defs>
          <filter id={`glow${ids}`} x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* At the full view nothing lies beyond the edges, so let dots at the edges (importance 10,
              overdue) show whole instead of cut in half. Zoomed in, clip strictly to the axes. */}
          <clipPath id={`plot${ids}`}>
            <rect x={M.l - edgePad} y={M.t - edgePad} width={iw + edgePad * 2} height={ih + edgePad * 2} />
          </clipPath>
        </defs>

        {/* tick labels (outside the clip, in the margins) */}
        {yTicks.map((v) => (
          <text key={`yl${v}`} x={M.l - 8} y={sy(v)} className="tick" textAnchor="end" dominantBaseline="middle">
            {fmtY(v)}
          </text>
        ))}
        {xTicks.map((t) => (
          <text key={`xl${t.d}`} x={sx(t.d)} y={H - M.b + 16} className="tick" textAnchor="middle">
            {t.label}
          </text>
        ))}

        {/* plotted content, clipped to the axes box */}
        <g clipPath={`url(#plot${ids})`}>
          <rect
            x={M.l}
            y={M.t}
            width={iw}
            height={ih}
            fill="transparent"
            style={{ cursor: isZoomed ? 'grab' : 'default' }}
            onPointerDown={onPanDown}
            onPointerMove={onPanMove}
            onPointerUp={onPanUp}
            onPointerCancel={onPanUp}
            onClick={() => { if (touch) { setHover(null); actions.hover(null); } }}
          />
          {settings.matrixShade && (
            <g className="qshade">
              {([['do', M.l, M.t, cx, cy], ['plan', cx, M.t, W - M.r, cy], ['quick', M.l, cy, cx, H - M.b], ['later', cx, cy, W - M.r, H - M.b]] as const).map(([q, x0, y0, x1, y1]) => (
                <rect key={q} className={`qs-${q}`} x={x0} y={y0} width={Math.max(x1 - x0, 0)} height={Math.max(y1 - y0, 0)} />
              ))}
            </g>
          )}
          {grid && yTicks.map((v) => (
            <line key={`yg${v}`} x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} className="grid" />
          ))}
          {grid && xTicks.map((t) => (
            <line key={`xg${t.d}`} x1={sx(t.d)} x2={sx(t.d)} y1={M.t} y2={H - M.b} className="grid" />
          ))}
          {!grid && <rect x={M.l} y={M.t} width={iw} height={ih} className="edge" />}
          {inX(lines.days) && <line x1={qx} x2={qx} y1={M.t} y2={H - M.b} className="qline" />}
          {inY(lines.at) && <line x1={M.l} x2={W - M.r} y1={qy} y2={qy} className="qline" />}

          {eventBars.map((e) => {
            const bx = e.xL; // left edge sits at the start time; the block extends right to the end
            const bw = Math.max(e.xR - e.xL, 4);
            const mid = bx + bw / 2;
            const isHot = e.a.id === hoverId;
            const bn: Node = { a: e.a, s: e.s, x: mid, y: M.t + ih / 2 };
            return (
              <g
                key={e.a.id}
                className={`evt-bar ${e.a.completed ? 'node-done' : ''} ${isHot ? 'is-hot' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={`${e.a.title}, event, ${e.a.dueTime ? fmt12(e.a.dueTime) : ''} for ${fmtMinutes(e.a.estimatedMinutes)}`}
                onClick={() => (touch ? (setHover({ n: bn, px: mid, py: M.t + 40 }), actions.hover(e.a.id)) : onEdit(e.a.id))}
                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onEdit(e.a.id); } }}
                onMouseEnter={() => { if (!touch) { setHover({ n: bn, px: mid, py: M.t + 40 }); actions.hover(e.a.id); } }}
                onMouseLeave={() => { if (!touch) { setHover(null); actions.hover(null); } }}
                onFocus={() => { setHover({ n: bn, px: mid, py: M.t + 40 }); actions.hover(e.a.id); }}
                onBlur={() => { if (!touch) { setHover(null); actions.hover(null); } }}
              >
                <rect x={bx} y={M.t} width={bw} height={ih} className="evt-bar-fill" />
                {eventNames && (
                  <text x={mid} y={M.t + 8} transform={`rotate(90 ${mid} ${M.t + 8})`} className="evt-bar-label">
                    {e.a.title}
                  </text>
                )}
              </g>
            );
          })}

          {(hoverId ? [...singles].sort((p, q) => Number(p.a.id === hoverId) - Number(q.a.id === hoverId)) : singles).map((n) => {
            const r = radius(n.a);
            const c = color(n.a);
            const isHot = n.a.id === hoverId;
            const isDiamond = n.a.type === 'task' || n.a.type === 'event'; // 0-time markers
            const label = `${n.a.title}, ${TYPE_META[n.a.type].short.toLowerCase()}, ${n.s.d < 0 ? `overdue by ${-n.s.d} days` : `due in ${n.s.d} days`}, priority ${n.s.P.toFixed(1)}`;
            return (
              <g
                key={n.a.id}
                className={`node ${n.a.completed ? 'node-done' : ''} ${isHot ? 'is-hot' : ''}`}
                {...forPets(n.x, n.y, r, [n])}
                role="button"
                tabIndex={0}
                aria-label={label}
                onClick={() => (touch ? (setHover({ n, px: n.x, py: n.y }), actions.hover(n.a.id)) : onEdit(n.a.id))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onEdit(n.a.id);
                  }
                }}
                onMouseEnter={() => { if (!touch) { setHover({ n, px: n.x, py: n.y }); actions.hover(n.a.id); } }}
                onMouseLeave={() => { if (!touch) { setHover(null); actions.hover(null); } }}
                onFocus={() => { setHover({ n, px: n.x, py: n.y }); actions.hover(n.a.id); }}
                onBlur={() => { if (!touch) { setHover(null); actions.hover(null); } }}
              >
                {isHot && <circle cx={n.x} cy={n.y} r={Math.max(r, 7) + 6} className="node-halo" />}
                <circle cx={n.x} cy={n.y} r={Math.max(r + 6, 12)} fill="transparent" />
                {isDiamond ? (
                  <path
                    d={diamond(n.x, n.y, r * 1.2)}
                    style={{ fill: n.a.completed ? 'transparent' : c }}
                    fillOpacity={n.a.completed ? undefined : strength(n.s.P)}
                    stroke={n.s.overdue && !n.a.completed ? 'var(--white)' : c}
                    strokeWidth={2}
                    filter={(n.s.P >= 8 || isHot) && !n.a.completed ? `url(#glow${ids})` : undefined}
                    className="dot"
                  />
                ) : (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={r}
                    style={{ fill: n.a.completed ? 'transparent' : c }}
                    fillOpacity={n.a.completed ? undefined : strength(n.s.P)}
                    stroke={n.s.overdue && !n.a.completed ? 'var(--white)' : c}
                    strokeWidth={2}
                    filter={(n.s.P >= 8 || isHot) && !n.a.completed ? `url(#glow${ids})` : undefined}
                    className="dot"
                  />
                )}
              </g>
            );
          })}
          {pies.map((c) => {
            const isHot = hoverId != null && c.items.some((it) => it.a.id === hoverId);
            const n = c.items.length;
            const R = pieR(c);
            return (
              <g
                key={c.key}
                className={`node pie ${isHot ? 'is-hot' : ''}`}
                {...forPets(c.x, c.y, R, c.items)}
                role="button"
                tabIndex={0}
                aria-label={`${n} items at the same time`}
                onClick={() => setPicker(c)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPicker(c);
                  }
                }}
              >
                {isHot && <circle cx={c.x} cy={c.y} r={R + 6} className="node-halo" />}
                <circle cx={c.x} cy={c.y} r={R + 6} fill="transparent" />
                {c.items.map((it, i) => {
                  const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n;
                  const a1 = -Math.PI / 2 + ((i + 1) * 2 * Math.PI) / n;
                  return (
                    <path
                      key={it.a.id}
                      d={slice(c.x, c.y, R, a0, a1)}
                      style={{ fill: color(it.a) }}
                      fillOpacity={strength(it.s.P, 0.15)}
                      stroke="var(--ink)"
                      strokeWidth={1}
                    />
                  );
                })}
                <circle cx={c.x} cy={c.y} r={R} fill="none" stroke="var(--sky)" strokeWidth={1.5} filter={`url(#glow${ids})`} />
              </g>
            );
          })}
        </g>

        {titles.length > 0 && (
          <g className="dot-labels" aria-hidden>
            {titles.map((l) => (
              <text key={l.id} x={l.x} y={l.y} textAnchor={l.anchor} className={l.id === hoverId ? 'is-hot' : undefined}>
                {l.text}
              </text>
            ))}
          </g>
        )}

        {/* quadrant corner labels + axis titles (unclipped) */}
        {names && (
          <g className="qlabel">
            <text x={M.l + 6} y={M.t + 14}>{QUADRANT_META.do.label}</text>
            {/* top-right sits left of the zoom buttons (they float over that corner) */}
            <text x={W - M.r - 6 - ZOOM_CTRL_W} y={M.t + 14} textAnchor="end">{QUADRANT_META.plan.label}</text>
            <text x={M.l + 6} y={H - M.b - 8}>{QUADRANT_META.quick.label}</text>
            <text x={W - M.r - 6} y={H - M.b - 8} textAnchor="end">{QUADRANT_META.later.label}</text>
          </g>
        )}
        <text x={M.l + iw / 2} y={H - 6} className="axis" textAnchor="middle">
          DAYS REMAINING →
        </text>
        <text transform={`translate(13 ${M.t + ih / 2}) rotate(-90)`} className="axis" textAnchor="middle">
          IMPORTANCE →
        </text>
      </svg>

      {types.length > 0 && (
        <div className="type-legend" style={{ left: M.l, right: preview ? M.r : M.r + ZOOM_CTRL_W }}>
          {types.map((t) => (
            <span key={t}>
              <i className={t === 'task' || t === 'event' ? 'gem' : ''} style={{ background: typeColor(t, theme) }} />
              {TYPE_META[t].short}
            </span>
          ))}
        </div>
      )}

      {!preview && <div className="zoom-ctrls no-print">
        <button className="zbtn" onClick={() => zoomButton(1 / 1.4)} aria-label="Zoom in" title="Zoom in">
          +
        </button>
        <button className="zbtn" onClick={() => zoomButton(1.4)} aria-label="Zoom out" title="Zoom out">
          −
        </button>
        <button className="zbtn" onClick={fit} aria-label="Zoom to fit all assignments" title="Fit all (zoom extents)">
          ⤢
        </button>
        <button className="zbtn" onClick={() => setView(null)} disabled={!isZoomed} aria-label="Reset zoom" title="Reset zoom">
          ⤾
        </button>
      </div>}

      {assignments.filter((a) => !a.completed).length === 0 ? (
        <div className="matrix-empty">
          <p>No active assignments.</p>
          <p className="dim">Add one in the input panel and it will appear here.</p>
        </div>
      ) : (
        !showEvents &&
        assignments.filter((a) => !a.completed && a.type !== 'event').length === 0 && (
          <div className="matrix-empty">
            <p>Only events right now — and they’re hidden.</p>
            <p className="dim">Tick “show events” to see them.</p>
          </div>
        )
      )}

      {hover && !picker && (
        <div
          className={`tip ${touch ? 'tip-touch' : ''}`}
          style={{
            left: Math.min(Math.max(hover.px + 14, 4), W - 230),
            top: hover.py > H / 2 ? hover.py - 130 : hover.py + 14,
          }}
          role="tooltip"
        >
          {tipBody(hover.n)}
          {touch && (
            <button
              className="btn small tip-edit"
              onClick={() => {
                const id = hover.n.a.id;
                setHover(null);
                actions.hover(null);
                onEdit(id);
              }}
            >
              Edit
            </button>
          )}
        </div>
      )}

      {picker && (
        <div className="picker" style={{ left: pickerLeft, top: pickerTop }}>
          <div className="picker-head">
            <span>{picker.items.length} items here</span>
            <button className="x" onClick={closePicker} aria-label="Close">
              ×
            </button>
          </div>
          {picker.items.map((n) => (
            <button
              key={n.a.id}
              onMouseEnter={() => { setPickHover(n); actions.hover(n.a.id); }}
              onMouseLeave={() => { setPickHover(null); actions.hover(null); }}
              onFocus={() => { setPickHover(n); actions.hover(n.a.id); }}
              onBlur={() => { setPickHover(null); actions.hover(null); }}
              onClick={() => { closePicker(); onEdit(n.a.id); }}
            >
              <i style={{ background: byType ? color(n.a) : priorityColor(n.s.P, theme) }} />
              {n.a.title}
            </button>
          ))}
          <div className="picker-detail">
            {pickHover ? tipBody(pickHover) : <span className="dim small">Hover an item for its details.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
