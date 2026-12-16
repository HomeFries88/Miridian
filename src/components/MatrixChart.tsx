import { useEffect, useMemo, useRef, useState } from 'react';
import type { Assignment, Scores } from '../types';
import { actions, useStore } from '../store';
import { dueLabel, fmt12, fmtMinutes, hhmmToMin, minToHHMM, prettyDate } from '../lib/dates';
import { IMPORTANT_THRESHOLD, QUADRANT_META, TYPE_META, URGENT_DAYS, nodeRadius, priorityColor, quadrantOf, score } from '../lib/scoring';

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
type View = { x0: number; x1: number; y0: number; y1: number };

const M = { l: 46, r: 18, t: 18, b: 40 };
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
}: {
  onEdit: (id: string) => void;
  showCompleted: boolean;
  showEvents?: boolean;
  touch?: boolean;
}) {
  const shown = (a: Assignment) => (showCompleted || !a.completed) && (showEvents || a.type !== 'event');
  const assignments = useStore((s) => s.assignments);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now);
  const daily = useStore((s) => s.settings.dailyStudyMinutes);
  const maxDays = useStore((s) => s.settings.matrixMaxDays);
  const theme = useStore((s) => s.settings.theme);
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
  const edgePad = isZoomed ? 0 : 16; // > the largest dot radius (12) plus its outline/glow

  const sx = (d: number) => M.l + ((clamp(d, 0, maxDays) - vx0) / (vx1 - vx0 || 1)) * iw;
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
        return { a, s, x: sx(s.dd), y: sy(s.Ieff) };
      });
    // Group items whose dots land on the same spot (same time + importance).
    const groups = new Map<string, Node[]>();
    for (const n of nodes) {
      const key = `${Math.round(n.x / 10)}|${Math.round(n.y / 10)}`;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignments, today, now, daily, maxDays, showCompleted, showEvents, W, H, vx0, vx1, vy0, vy1]);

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
        return { x: clamp(s.dd, 0, maxDays), y: clamp(s.I, 0, 10) };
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
  const zoomRef = useRef(zoomAround);
  zoomRef.current = zoomAround;
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomRef.current(e.deltaY > 0 ? 1.12 : 1 / 1.12, e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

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

  const xTicks = xAxisTicks(vx0, vx1, maxDays);
  const yTicks = ticks(vy0, vy1, 6);
  const narrow = W < 420;
  const fmtY = (v: number) => (Number.isInteger(v) ? `${v}` : v.toFixed(1));

  const qx = sx(URGENT_DAYS);
  const qy = sy(IMPORTANT_THRESHOLD);
  const inX = (d: number) => d >= vx0 - 1e-9 && d <= vx1 + 1e-9;
  const inY = (v: number) => v >= vy0 - 1e-9 && v <= vy1 + 1e-9;

  /** Lets the pets find a dot that's in view (see petDots). */
  const forPets = (x: number, y: number, r: number, items: Node[]) =>
    x >= M.l - edgePad && x <= W - M.r + edgePad && y >= M.t - edgePad && y <= H - M.b + edgePad
      ? { 'data-dots': items.map((n) => n.a.id).join(' '), 'data-at': `${x.toFixed(1)} ${y.toFixed(1)} ${r.toFixed(1)}` }
      : {};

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
          I {n.s.Ieff.toFixed(1)} · U {n.s.U.toFixed(1)} · P {n.s.P.toFixed(1)} · {QUADRANT_META[quadrantOf(n.s.Ieff, n.s.dd)].label}
        </span>
      </>
    );
  };

  const pickerLeft = picker ? Math.min(picker.x + 16, W - 250) : 0;
  const pickerTop = picker ? Math.min(picker.y, H - 200) : 0;

  return (
    <div className="matrix" ref={wrap}>
      <svg ref={svgRef} width={W} height={H} role="group" aria-label="Urgency and importance matrix">
        <defs>
          <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* At the full view nothing lies beyond the edges, so let dots at the edges (importance 10,
              overdue) show whole instead of cut in half. Zoomed in, clip strictly to the axes. */}
          <clipPath id="plot">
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
        <g clipPath="url(#plot)">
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
          {yTicks.map((v) => (
            <line key={`yg${v}`} x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} className="grid" />
          ))}
          {xTicks.map((t) => (
            <line key={`xg${t.d}`} x1={sx(t.d)} x2={sx(t.d)} y1={M.t} y2={H - M.b} className="grid" />
          ))}
          {inX(URGENT_DAYS) && <line x1={qx} x2={qx} y1={M.t} y2={H - M.b} className="qline" />}
          {inY(IMPORTANT_THRESHOLD) && <line x1={M.l} x2={W - M.r} y1={qy} y2={qy} className="qline" />}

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
                <text x={mid} y={M.t + 8} transform={`rotate(90 ${mid} ${M.t + 8})`} className="evt-bar-label">
                  {e.a.title}
                </text>
              </g>
            );
          })}

          {(hoverId ? [...singles].sort((p, q) => Number(p.a.id === hoverId) - Number(q.a.id === hoverId)) : singles).map((n) => {
            const r = nodeRadius(n.a.estimatedMinutes);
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
                    style={{ fill: n.a.completed ? 'transparent' : 'var(--sky)' }}
                    fillOpacity={n.a.completed ? undefined : Math.min(Math.max(n.s.P / 10, 0), 1)}
                    stroke={n.a.completed ? 'var(--sky)' : n.s.overdue ? 'var(--white)' : 'var(--sky)'}
                    strokeWidth={2}
                    filter={(n.s.P >= 8 || isHot) && !n.a.completed ? 'url(#glow)' : undefined}
                    className="dot"
                  />
                ) : (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={r}
                    style={{ fill: n.a.completed ? 'transparent' : 'var(--sky)' }}
                    fillOpacity={n.a.completed ? undefined : Math.min(Math.max(n.s.P / 10, 0), 1)}
                    stroke={n.a.completed ? 'var(--sky)' : n.s.overdue ? 'var(--white)' : 'var(--sky)'}
                    strokeWidth={2}
                    filter={(n.s.P >= 8 || isHot) && !n.a.completed ? 'url(#glow)' : undefined}
                    className="dot"
                  />
                )}
              </g>
            );
          })}
          {pies.map((c) => {
            const isHot = hoverId != null && c.items.some((it) => it.a.id === hoverId);
            const n = c.items.length;
            const R = Math.min(Math.max(Math.max(...c.items.map((it) => nodeRadius(it.a.estimatedMinutes))) + 2, 10), 14);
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
                      style={{ fill: 'var(--sky)' }}
                      fillOpacity={Math.min(Math.max(it.s.P / 10, 0.15), 1)}
                      stroke="var(--ink)"
                      strokeWidth={1}
                    />
                  );
                })}
                <circle cx={c.x} cy={c.y} r={R} fill="none" stroke="var(--sky)" strokeWidth={1.5} filter="url(#glow)" />
              </g>
            );
          })}
        </g>

        {/* quadrant corner labels + axis titles (unclipped) */}
        {!narrow && (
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

      <div className="zoom-ctrls no-print">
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
      </div>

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
              <i style={{ background: priorityColor(n.s.P, theme) }} />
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
