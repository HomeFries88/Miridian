/**
 * Pets and the Matrix's own dots (Settings → Pets → "The dots on the Matrix").
 * With this on, a special move that's about particular assignments happens to their real dots,
 * wherever they are on the chart, instead of to a little page at the bottom of the screen.
 *
 * The chart itself is never wrong for long: a dot that's gone (finished, deleted) lives on only as a
 * stand-in drawn over it, and a new one is dimmed at most until its pet is done. Off the Matrix, or
 * if the dot isn't in view, the pets do their usual moves (petActs).
 */
import { ART_H, ART_W, type PetKind } from './petArt';
import type { Assignment } from '../types';
import { blaze, crumble } from './petFire';
import { ACTS, devour, newSun, SCALE, arc, at, clamp, digest, ease, faceRoom, go, hop, once, trunk, wag, type Frame, type Stage } from './petActs';

const W = ART_W * SCALE;
const H = ART_H * SCALE;

/** What each pet's moment does to a dot: it's gone, it's moved, it's just being looked for, or it's new (and how visible it is while it waits). */
const ABOUT: Partial<Record<PetKind, { what: 'gone' | 'moved' | 'new' | 'seen'; dim?: number; max: number }>> = {
  dog: { what: 'gone', max: 1 },
  bunny: { what: 'gone', max: 1 },
  redpanda: { what: 'gone', max: 1 },
  dragon: { what: 'gone', max: 1 },
  cerberus: { what: 'gone', max: 1 },
  phoenix: { what: 'gone', max: 1 },
  frog: { what: 'gone', max: 4 },
  cat: { what: 'moved', dim: 0, max: 1 },
  fox: { what: 'new', max: 1 },
  raccoon: { what: 'new', dim: 0, max: 8 },
  ghost: { what: 'new', dim: 0.25, max: 5 },
  baku: { what: 'gone', max: 1 },
  raiju: { what: 'gone', max: 1 },
  xiuhcoatl: { what: 'gone', max: 1 },
  wendigo: { what: 'gone', max: 1 },
  bat: { what: 'seen', max: 24 },
};

/** These come to see an assignment; everyone else comes because it's finished (or deleted). */
const VISITS: PetKind[] = ['fox', 'raccoon', 'cat', 'ghost', 'duck'];
/**
 * You changed your mind before the pet got there: what it came to see has gone (deleted, or finished already),
 * or what it came to clear away is back (undone). `ids`: all the assignments it's about.
 */
export function calledOff(kind: PetKind, ids: string[] | undefined, assignments: Assignment[]): boolean {
  if (!ids?.length || kind === 'bat') return false; // (the bat only reads out what it found)
  const either = kind === 'ghost' || kind === 'frog'; // (deleting and undoing are about finished ones, too)
  const there = (id: string) => assignments.some((a) => a.id === id && (either || !a.completed));
  return VISITS.includes(kind) ? !ids.some(there) : ids.every(there);
}
/** …but by now it has already done it: it may as well finish. */
export const tooLate = (kind: PetKind, mem: Record<string, number>, refs?: DotRef[] | null) =>
  !refs ? kind !== 'fox' || !!mem.splash : VISITS.includes(kind) ? !!(mem.hit || mem.in || mem.in0 || mem.alive) : !refs.some((ref) => ref.stand);
/** What it says when it finds out. */
export const NEVER_MIND: Partial<Record<PetKind, string>> = {
  fox: '…where’d it go?',
  raccoon: 'aww, gone already?',
  cat: '…fine.',
  ghost: '…oh. bye again.',
  frog: 'hey, I wanted that',
  wendigo: '…gave it back.',
  dragon: 'hmph. next time.',
};

interface Spot {
  x: number; // on screen…
  y: number; // …and up from the bottom of it
  r: number;
}
export interface DotRef {
  id: string;
  from: Spot; // where it was when you did it
  look: string; // its drawing, for the stand-in
  stand: HTMLElement | null;
}

/** The dot for an assignment, if it's on screen. `shared`: several assignments make up this one. */
function find(id: string): (Spot & { el: SVGGElement; shared: boolean }) | null {
  const el = document.querySelector<SVGGElement>(`.matrix [data-dots~=${JSON.stringify(id)}]`);
  const box = el?.ownerSVGElement?.getBoundingClientRect();
  if (!el || !box?.width) return null;
  const [x, y, r] = (el.dataset.at ?? '').split(' ').map(Number);
  return { x: box.left + x, y: window.innerHeight - box.top - y, r, el, shared: el.dataset.dots!.includes(' ') };
}
const lookOf = (el: SVGGElement) => {
  const dot = el.querySelector('.dot');
  const full = Number(dot?.getAttribute('fill-opacity') ?? 0.8);
  // (At least half filled, so a faint one still shows up in a pet's paws.)
  return `<i class="${dot?.tagName === 'path' ? 'gem' : ''}" style="--full:${Math.max(full, 0.5)}"></i>`;
};

// ── Dimming and bouncing the real dots ──
const held = new Map<string, { opacity: number; el?: SVGGElement }>();
/** Every frame: the chart may have redrawn them. */
export function keepDots() {
  for (const [id, h] of held) {
    const dot = find(id);
    const el = dot && !dot.shared ? dot.el : undefined;
    if (h.el && h.el !== el) h.el.style.opacity = '';
    if (el) el.style.opacity = `${h.opacity}`;
    h.el = el;
  }
}
const hold = (id: string, opacity: number) => {
  const h = held.get(id);
  if (h) h.opacity = opacity;
  else held.set(id, { opacity });
};
const free = (id: string) => {
  const h = held.get(id);
  if (h?.el) h.el.style.opacity = '';
  held.delete(id);
};
function nudge(id: string, sx: number, sy: number, dy = 0) {
  const el = find(id)?.el;
  if (!el) return;
  const [x, y] = el.dataset.at!.split(' ');
  el.style.transformOrigin = `${x}px ${y}px`;
  el.style.transform = sx === 1 && sy === 1 && !dy ? '' : `translateY(${dy.toFixed(1)}px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
}

function stand(wrap: HTMLElement, ref: DotRef) {
  if (ref.stand) return ref.stand;
  const el = document.createElement('div');
  el.className = 'pet-dot';
  el.style.width = el.style.height = `${ref.from.r * 2}px`;
  el.innerHTML = ref.look;
  wrap.appendChild(el);
  return (ref.stand = el);
}
interface At {
  sx?: number;
  sy?: number;
  rot?: number;
  opacity?: number;
  glow?: boolean;
  /** …like the sun, not the moon. */
  sun?: boolean;
  /** On fire, and going black. */
  burnt?: boolean;
}
function put(wrap: HTMLElement, ref: DotRef, x: number, y: number, o: At = {}) {
  const el = stand(wrap, ref);
  el.style.transform = `translate(${(x - ref.from.r).toFixed(1)}px, ${(ref.from.r - y).toFixed(1)}px) rotate(${(o.rot ?? 0).toFixed(0)}deg) scale(${(o.sx ?? 1).toFixed(2)}, ${(o.sy ?? o.sx ?? 1).toFixed(2)})`;
  el.style.opacity = `${o.opacity ?? 1}`;
  el.classList.toggle('moon', !!o.glow);
  el.classList.toggle('sun', !!o.sun);
  el.classList.toggle('burnt', !!o.burnt);
}

/**
 * Something just happened to these assignments, and it's this pet's moment. Called before the chart
 * has redrawn, so a finished dot can be caught where it was. Null: not on the Matrix, or not in view.
 */
export function catchDots(wrap: HTMLElement | null, kind: PetKind, ids: string[]): DotRef[] | null {
  const about = ABOUT[kind];
  const chart = document.querySelector('.matrix > svg')?.getBoundingClientRect();
  if (!about || !wrap || !ids.length || !chart?.width) return null;
  const some = ids.slice(0, about.max);
  if (about.what === 'new') {
    if (about.dim !== undefined) some.forEach((id) => hold(id, about.dim!));
    return some.map((id) => ({ id, from: { x: 0, y: 0, r: 7 }, look: '<i style="--full:0.8"></i>', stand: null }));
  }
  const refs = some.flatMap((id): DotRef[] => {
    const dot = find(id);
    return dot ? [{ id, from: { x: dot.x, y: dot.y, r: dot.shared ? 7 : dot.r }, look: lookOf(dot.el), stand: null }] : [];
  });
  if (!refs.length) return null;
  if (about.what === 'seen') return refs; // (they stay right where they are)
  for (const ref of refs) {
    put(wrap, ref, ref.from.x, ref.from.y);
    if (about.what === 'moved') hold(ref.id, 0);
  }
  return refs;
}
/** The pet is ready: are the new ones really on the chart? (Filtered out, or an event's bar: no.) */
export function readyDots(kind: PetKind, refs: DotRef[]): DotRef[] | null {
  if (ABOUT[kind]!.what !== 'new') return refs;
  const there = refs.filter((ref) => {
    const dot = find(ref.id);
    if (!dot) return free(ref.id), false;
    ref.from = { x: dot.x, y: dot.y, r: dot.shared ? 7 : dot.r };
    ref.look = lookOf(dot.el);
    return true;
  });
  return there.length ? there : null;
}
/** All done (or interrupted): the chart is just the chart again. */
export function dropDots(refs: DotRef[] | null | undefined) {
  for (const ref of refs ?? []) {
    ref.stand?.remove();
    ref.stand = null;
    free(ref.id);
    nudge(ref.id, 1, 1);
  }
}

// ── The moves ──
export interface DotStage extends Stage {
  wrap: HTMLElement;
  dots: DotRef[];
  /** Dragon: breathe fire at the dot from here. Phoenix: burn up and be reborn. Both end the move. */
  breathe(ref: DotRef): void;
  reborn(ref: DotRef): void;
  /** Dragon: where to be, facing `dir`, for its fire to reach (x, y). */
  aimAt(x: number, y: number, dir: 1 | -1): [number, number];
}
/** So many a second: how many this frame. */
const every = (c: DotStage, rate: number) => Math.floor(rate * c.dt + Math.random());
/** A ripple and a few bits flying off at (x, y). */
function ring(c: DotStage, x: number, y: number, color = 'var(--sky)') {
  const el = document.createElement('div');
  el.className = 'pet-ring';
  el.style.left = `${Math.round(x)}px`;
  el.style.bottom = `${Math.round(y)}px`;
  el.style.color = color;
  c.wrap.appendChild(el);
  setTimeout(() => el.remove(), 700);
  for (let i = 0; i < 3; i++) c.kick(x, y, color);
}
/** The real dot boings, `t` seconds after something hit it. */
const boing = (c: DotStage, id: string, t: number) => {
  const s = t < 0 || t > 1 ? 0 : 0.7 * Math.exp(-5 * t) * Math.cos(20 * t);
  nudge(id, 1 + s, 1 - s * 0.6);
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** Seconds to jump up (or fall down) `h` px: quick, but you can follow it. */
const air = (h: number) => 0.3 + Math.sqrt(Math.max(h, 0)) / 45;
/** Run to x in about a second, however far it is. */
const dash = (c: DotStage, x: number): Frame | null => {
  c.mem.dash ??= Math.max(Math.abs(x - c.p.x) / 1.1, 280);
  return go(c, x, c.mem.dash);
};
/** How much to scale a dot to be this big (its radius) in a pet's paws, however big the assignment. */
const fit = (ref: DotRef, r: number) => ({ sx: r / ref.from.r });
const HELD = 8;
/** The dot drops from the chart to (x, y), in `time` seconds. */
const drop = (c: DotStage, ref: DotRef, t: number, time: number, x: number, y: number, r = HELD) => {
  const u = clamp(t / time, 0, 1);
  put(c.wrap, ref, lerp(ref.from.x, x, u), ref.from.y + (y - ref.from.y) * u * u + arc(u) * 26, { sx: lerp(1, r / ref.from.r, u) });
  return u >= 1;
};

type DotAct = (c: DotStage) => Frame | null;
export const DOT_ACTS: Partial<Record<PetKind, DotAct>> = {
  /** New: leaps up the chart, tags it with its front paws, and backflips off it. */
  fox(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    const on = find(dot.id) ?? dot.from;
    if (once(c, 'go', true)) c.say('!', 900);
    if (!m.there) {
      m.side ??= on.x > (c.lo + c.hi + W) / 2 ? 1 : -1; // comes at it from the middle
      const f = t < 0.35 ? ({ pose: { pose: 'sit', tail: wag(c), eyes: 'open', ear: true } } as Frame) : dash(c, on.x - W / 2 - m.side * 96);
      if (f) return f;
      m.there = t;
      m.x = p.x;
    }
    p.dir = m.side as 1 | -1;
    // Where it is when its front paws (pixel 29, 12 of that pose) are touching the near side of the dot.
    const x = m.side === 1 ? on.x - on.r - 58 : on.x + on.r + 58 - W;
    const y = Math.max(on.y - H + 24, 0);
    const u = t - m.there;
    const CROUCH = 0.42;
    const UP = air(y);
    if (u < CROUCH) return { pose: { pose: 'walk', step: Math.floor(t * 14) % 2 ? 1 : 3, tail: wag(c, 60), eyes: 'open' }, sy: 0.8, sx: 1.08 };
    if (u < CROUCH + UP) {
      const v = (u - CROUCH) / UP;
      p.x = lerp(m.x, x, v);
      p.y = y * Math.sin((v * Math.PI) / 2);
      // Springs up nose first, then straightens and reaches for it.
      return v < 0.55 ? { pose: { pose: 'jump', tail: 0, eyes: 'open' }, rot: -48, origin: '50% 60%' } : { pose: { pose: 'reach', eyes: 'open' }, rot: -14 * (1 - ease((v - 0.55) / 0.45)), origin: '50% 60%' };
    }
    const hit = u - CROUCH - UP;
    if (once(c, 'hit', true)) ring(c, on.x, on.y), c.say('tag!', 1300);
    // Squashed against its paws, then springs back as it pushes off.
    const PUSH = 0.2;
    const s = hit < PUSH ? 0.35 * ease(hit / 0.08) : hit > 1.2 ? 0 : -0.45 * Math.exp(-5 * (hit - PUSH)) * Math.cos(20 * (hit - PUSH));
    nudge(dot.id, 1 - s, 1 + s * 0.6);
    if (hit < PUSH) {
      p.x = x + m.side * 5 * arc(hit / PUSH); // leans in
      p.y = y;
      return { pose: { pose: 'reach', eyes: 'open' }, sx: 1 - 0.1 * arc(hit / PUSH), sy: 1 + 0.06 * arc(hit / PUSH), origin: '50% 60%' };
    }
    const DOWN = air(y) + 0.45;
    const v = (hit - PUSH) / DOWN;
    if (v < 1) {
      // Up and over backwards, then down to the ground on its feet.
      p.x = x - m.side * 110 * v;
      p.y = y * (1 - v * v) + arc(v) * 110;
      const spin = ease(v / 0.82);
      const rot = -360 * spin;
      const origin = '48% 58%';
      if (spin < 0.2) return { pose: { pose: 'reach', eyes: 'happy' }, rot, origin };
      if (spin < 0.8) return { pose: { pose: 'tuck', eyes: 'blink' }, rot, origin };
      return { pose: { pose: 'jump', tail: 1, eyes: 'happy', mouth: true }, rot: spin < 1 ? rot : 0, origin };
    }
    p.y = 0;
    const down = hit - PUSH - DOWN;
    if (once(c, 'land', true)) c.kick(p.x + W / 2, 2, '');
    if (down < 0.16) return { pose: { pose: 'walk', step: 1, tail: 2, eyes: 'blink' }, sx: 1.12, sy: 0.74 };
    if (once(c, 'proud', true)) c.say('got it!', 1400), c.float('pet-spark', '✦');
    return down > 1.5 ? null : { pose: { pose: 'sit', tail: wag(c, 80), eyes: 'happy', mouth: true } };
  },

  /** Brought in: digs them out of its box and tosses each one up to its place. */
  raccoon(c) {
    const { p, t, mem: m, dots } = c;
    if (once(c, 'go', true)) {
      faceRoom(c, 130);
      m.x = p.x + W / 2 + p.dir * 44;
      c.poof(m.x - W / 2, 0);
      c.say('ooh, a delivery!', 1300);
    }
    p.y = 0;
    const START = 0.9, EACH = Math.min(0.42, 2.6 / dots.length), FLY = 0.75;
    const end = START + (dots.length - 1) * EACH + FLY;
    const gone = clamp((t - end - 1.3) / 0.4, 0, 1);
    if (t > 0.1) c.prop('box', 'box', m.x, 0, { rot: t > START && t < end - 0.5 ? Math.sin(t * 34) * 2.5 : 0, opacity: 1 - gone });
    dots.forEach((dot, i) => {
      const u = (t - START - i * EACH) / FLY;
      if (u < 0) return;
      const to = find(dot.id);
      if (once(c, `out${i}`, true)) c.kick(m.x, 20, '#cf9a5b');
      if (u < 1 && to) put(c.wrap, dot, lerp(m.x, to.x, u), lerp(16, to.y, Math.sin((u * Math.PI) / 2)) + arc(u) * 24, { sx: lerp(1.7, 1, u), rot: u * 360 });
      else if (once(c, `in${i}`, true)) {
        dot.stand?.remove();
        dot.stand = null;
        free(dot.id);
        if (to) ring(c, to.x, to.y);
      }
      boing(c, dot.id, (u - 1) * FLY);
    });
    if (t < START - 0.3) return { pose: { pose: 'sit', tail: wag(c), eyes: 'open', ear: true } };
    if (t < end - 0.5) return { pose: { pose: 'walk', step: Math.floor(t * 9) % 2 ? 1 : 3, tail: wag(c, 70), eyes: 'blink' }, rot: 17 + Math.sin(t * 20) * 4, origin: '35% 92%' };
    if (once(c, 'count', true)) c.say(`${c.n} new thing${c.n === 1 ? '' : 's'}!`, 1700);
    return gone >= 1 ? null : { pose: { pose: 'sit', tail: wag(c), eyes: 'happy', mouth: true } };
  },

  /** Moved: hops up beside it and bats it along to its new date. */
  cat(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    const to = find(dot.id);
    m.way ??= !to || Math.abs(to.x - dot.from.x) < 4 ? p.dir : to.x > dot.from.x ? 1 : -1;
    const x = clamp(m.way === 1 ? dot.from.x - dot.from.r - 56 : dot.from.x + dot.from.r - 8, c.lo, c.hi);
    if (!m.there) {
      const f = dash(c, x);
      if (f) return f;
      m.there = t + 0.001;
    }
    p.dir = m.way as 1 | -1;
    const y = Math.max(dot.from.y - 19, 0);
    const UP = air(y);
    const u = t - m.there - 0.25;
    if (u < 0) return { pose: { pose: 'sit', tail: wag(c), eyes: 'open' }, sx: 1.12, sy: 0.82 };
    if (u < UP) {
      p.y = y * Math.sin(((u / UP) * Math.PI) / 2);
      return { pose: { pose: 'jump', tail: 0, eyes: 'open' }, rot: -24 * (1 - u / UP) };
    }
    const s = u - UP;
    const TAPS = [0.25, 0.75, 1.25];
    const OFF = 1.3, SLIDE = 0.65;
    if (s < OFF + SLIDE) {
      const v = clamp((s - OFF) / SLIDE, 0, 1);
      const pushed = m.way * TAPS.reduce((n, a) => n + ease((s - a) / 0.15) * 4, 0);
      const [x1, y1] = to ? [to.x, to.y] : [dot.from.x + m.way * 160, dot.from.y];
      put(c.wrap, dot, lerp(dot.from.x + pushed, x1, ease(v)), lerp(dot.from.y, y1, ease(v)) + arc(v) * 22, { rot: m.way * v * 360, opacity: to ? 1 : 1 - v });
    } else if (once(c, 'in', true)) {
      dot.stand?.remove();
      dot.stand = null;
      free(dot.id);
      if (to) ring(c, to.x, to.y);
    }
    boing(c, dot.id, s - OFF - SLIDE);
    if (s < OFF + 0.3) {
      p.y = y;
      // Sitting on nothing at all, and not bothered.
      return { pose: { pose: 'sit', tail: wag(c, 260), eyes: 'open', fire: TAPS.some((a) => s > a - 0.12 && s < a + 0.2) } };
    }
    const DOWN = air(y);
    const v = clamp((s - OFF - 0.3) / DOWN, 0, 1);
    p.y = y * (1 - v * v);
    if (v < 1) return { pose: { pose: 'jump', tail: 1, eyes: 'open' }, rot: 14 * arc(v) };
    if (once(c, 'oops', true)) c.say('…oops.', 1500);
    return s > Math.max(OFF + 0.3 + DOWN, OFF + SLIDE) + 1.4 ? null : { pose: { pose: 'sit', tail: wag(c, 320), eyes: 'happy' } };
  },

  /** Deleted: snaps it right off the chart. */
  frog(c) {
    const { p, t, dots } = c;
    p.y = 0;
    const EACH = 1.1;
    const i = Math.floor(t / EACH);
    if (i >= dots.length) {
      const since = t - dots.length * EACH;
      c.tongue(0, 0, 0, 0);
      if (once(c, 'yum', true)) c.say(c.n > 1 ? '*burp*' : '*gulp*', 1300);
      return since > 1.4 ? null : { pose: { pose: 'sit', eyes: 'happy' }, sx: 1 + 0.18 * (1 - ease(since / 1.1)), sy: 0.96 };
    }
    const u = t - i * EACH;
    const dot = dots[i];
    const { x, y } = dot.from;
    if (u < 0.1) p.dir = x > p.x + W / 2 ? 1 : -1;
    const [mx, my] = at(p, 23, 18);
    const AIM = 0.45, OUT = 0.6, STICK = 0.68, HOME = 0.9;
    const reach = u < AIM ? 0 : u < OUT ? (u - AIM) / (OUT - AIM) : u < STICK ? 1 : u < HOME ? 1 - ease((u - STICK) / (HOME - STICK)) : 0;
    const [ex, ey] = [lerp(mx, x, reach), lerp(my, y, reach)];
    c.tongue(mx, my, ex, ey);
    if (u < STICK) put(c.wrap, dot, x + Math.sin(t * 50) * (u < OUT ? 1.5 : 0), y); // it can see what's coming
    else if (u < HOME) put(c.wrap, dot, ex, ey, { sx: 0.5 + reach * 0.5 });
    else dot.stand?.remove(), (dot.stand = null);
    if (once(c, `hit${i}`, u >= OUT)) ring(c, x, y, '#ff7a8a');
    return { pose: { pose: 'sit', eyes: u >= HOME ? 'blink' : 'open', mouth: reach > 0 }, sx: u >= HOME ? 1.16 : u > AIM && u < OUT ? 0.92 : 1, sy: u >= HOME ? 0.9 : u > AIM && u < OUT ? 1.08 : 1 };
  },

  /** Undone: floats up to where it was and calls it back. */
  ghost(c) {
    const { p, t, mem: m, dots } = c;
    const first = find(dots[0].id) ?? dots[0].from;
    if (once(c, 'go', true)) c.say('riiise…', 1800), (m.side = first.x > p.x + W / 2 ? 1 : -1);
    if (m.side === 1 ? first.x - W - 14 < c.lo : first.x + 14 > c.hi) m.side = -m.side;
    const k = Math.min(c.dt * 3.6, 1);
    p.x += ((m.side === 1 ? first.x - W - 10 : first.x + 10) - p.x) * k;
    p.y += (Math.max(first.y - H / 2, 4) - p.y) * k;
    p.dir = m.side as 1 | -1;
    const RISE = 1.2, ALIVE = 2.2;
    const up = ease((t - RISE) / (ALIVE - RISE));
    if (!m.alive) {
      // Flickering on and off, then solid.
      dots.forEach((dot, i) => hold(dot.id, clamp(0.25 + 0.5 * up + 0.2 * Math.sin(t * 26 + i * 2), 0.1, 1)));
      if (t > RISE && Math.random() < c.dt * 9) c.kick(first.x, first.y - 4, '#cbd5ee');
    }
    if (once(c, 'alive', t > ALIVE)) {
      c.say('it lives!', 1500);
      for (const dot of dots) {
        free(dot.id);
        const on = find(dot.id);
        if (on) ring(c, on.x, on.y, '#cbd5ee');
      }
    }
    if (m.alive) for (const dot of dots) boing(c, dot.id, t - ALIVE);
    return t > ALIVE + 1.5 ? null : { pose: { pose: 'walk', step: Math.floor(t * 8) % 4, eyes: m.alive ? 'happy' : 'open', mouth: true }, rot: m.alive ? 0 : -8 * up, bob: Math.sin(t * 4) * 3 };
  },

  /** Done (Do Now): flies up and burns it off the chart. */
  dragon(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    if (!m.dir) {
      // From whichever side it's on, unless there's no room there.
      m.dir = dot.from.x > p.x + W / 2 ? 1 : -1;
      const [x] = c.aimAt(dot.from.x, dot.from.y, m.dir as 1 | -1);
      if (x < c.lo || x > c.hi) m.dir = -m.dir;
      [m.x0, m.y0] = [p.x, p.y];
    }
    const [x, y] = c.aimAt(dot.from.x, dot.from.y, m.dir as 1 | -1);
    const u = t / clamp(Math.hypot(x - m.x0, y - m.y0) / 420, 0.5, 1.5);
    p.x = lerp(m.x0, x, ease(u));
    p.y = lerp(m.y0, Math.max(y, 4), ease(u));
    p.dir = (u < 0.75 && Math.abs(x - m.x0) > 20 ? (x > m.x0 ? 1 : -1) : m.dir) as 1 | -1;
    put(c.wrap, dot, dot.from.x, dot.from.y);
    if (u >= 1) {
      c.breathe(dot);
      return null;
    }
    return { pose: { pose: 'walk', step: Math.floor(c.now / 80) % 4, eyes: 'open' }, rot: -8 * arc(u) };
  },

  /** Done (overdue): flies into it, and they go up in flames together. */
  phoenix(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    if (once(c, 'go', true)) [m.x0, m.y0] = [p.x, p.y], c.say('a fresh start…', 1600);
    const [x, y] = [dot.from.x - W / 2, Math.max(dot.from.y - H / 2, 4)];
    const u = t / clamp(Math.hypot(x - m.x0, y - m.y0) / 420, 0.5, 1.5);
    if (Math.abs(x - m.x0) > 6) p.dir = x > m.x0 ? 1 : -1;
    p.x = lerp(m.x0, x, ease(u));
    p.y = lerp(m.y0, y, ease(u));
    put(c.wrap, dot, dot.from.x, dot.from.y, { sx: 1 + 0.15 * Math.sin(t * 16) });
    if (Math.random() < c.dt * 14) c.kick(p.x + W / 2, p.y + 14, '#ff8a3d');
    if (u >= 1) {
      ring(c, dot.from.x, dot.from.y, '#ff8a3d');
      c.reborn(dot);
      return null;
    }
    return { pose: { pose: 'walk', step: Math.floor(c.now / 90) % 4, eyes: 'open' }, rot: -10 * arc(u) };
  },

  /** Done (daily, to-do): it drops off the chart, and the dog fetches it. */
  dog(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    if (once(c, 'go', true)) {
      m.home = p.x;
      m.way = dot.from.x > p.x + W / 2 ? 1 : -1;
      m.rest = clamp(dot.from.x + m.way * 34, c.lo + 10, c.hi + W - 10); // where it rolls to
      c.say('ball!', 900);
    }
    const FALL = air(dot.from.y) + 0.1;
    const ROLL = 0.7;
    if (!m.got) {
      if (t < FALL) drop(c, dot, t, FALL, lerp(dot.from.x, m.rest, 0.5), 10);
      else {
        const u = Math.min((t - FALL) / ROLL, 1);
        put(c.wrap, dot, lerp(lerp(dot.from.x, m.rest, 0.5), m.rest, u), 10 + (u < 0.6 ? arc(u / 0.6) * 34 : arc((u - 0.6) / 0.4) * 10), { ...fit(dot, HELD), rot: u * 300 });
        if (once(c, 'bounce', true)) c.kick(lerp(dot.from.x, m.rest, 0.5), 2, '');
      }
      if (t < 0.4) return hop(c, t);
      const f = dash(c, m.rest - W / 2 - m.way * 22);
      if (f) return f;
      p.dir = m.way as 1 | -1;
      if (t < FALL + ROLL) return hop(c, t);
      m.got = t;
      p.y = 0;
    }
    if (!m.back) {
      const f = go(c, m.home, Math.max(Math.abs(m.home - p.x) / 1.4, 240), { mouth: false });
      const [x, y] = at(p, 30, 14);
      put(c.wrap, dot, x, y - 2, fit(dot, HELD));
      if (f) return f;
      m.back = t;
    }
    const since = t - m.back;
    if (once(c, 'proud', true)) c.say(['good dog!', 'fetched it!', 'again?'][Math.floor(p.seed) % 3], 1500), c.float('pet-heart', '♥');
    const [x] = at(p, 31, 20);
    if (since < 1.1) put(c.wrap, dot, x, Math.max(26 - since * 130, 8), fit(dot, HELD));
    else if (once(c, 'pop', true)) ring(c, x, 10), dot.stand?.remove(), (dot.stand = null);
    return since > 1.8 ? null : { pose: { pose: 'sit', tail: wag(c, 70), eyes: 'happy', mouth: true } };
  },

  /** Found by a search: flies up, calls out, and each one it was looking for rings as the sound gets there. */
  bat(c) {
    const { p, t, mem: m, dots } = c;
    const spots = dots.map((dot) => find(dot.id) ?? dot.from);
    if (once(c, 'go', true)) {
      [m.x0, m.y0] = [p.x, p.y];
      // Somewhere in the middle of them, but below.
      m.x = clamp(spots.reduce((n, d) => n + d.x, 0) / spots.length - W / 2, c.lo, c.hi);
      m.y = Math.max(Math.min(...spots.map((d) => d.y)) - 104, 30);
      m.time = clamp(Math.hypot(m.x - p.x, m.y - p.y) / 420, 0.5, 1.4);
      c.say('on it!', 900);
    }
    const u = t / m.time;
    if (u < 1) {
      if (Math.abs(m.x - m.x0) > 8) p.dir = m.x > m.x0 ? 1 : -1;
      [p.x, p.y] = [lerp(m.x0, m.x, ease(u)), lerp(m.y0, m.y, ease(u))];
    }
    const s = t - m.time - 0.15;
    const [x, y] = [p.x + W / 2, p.y + H - 22];
    const SPEED = 430; // how fast the sound goes (px/s)
    const CALLS = [0, 0.28];
    const far = Math.max(...spots.map((d) => Math.hypot(d.x - x, d.y - y))) + 30;
    CALLS.forEach((a, i) => {
      if (!once(c, `eep${i}`, s > a)) return;
      const el = document.createElement('div');
      el.className = 'pet-wave';
      el.style.left = `${Math.round(x)}px`;
      el.style.bottom = `${Math.round(y)}px`;
      el.style.width = el.style.height = `${Math.round(far * 2)}px`;
      el.style.margin = `0 0 ${-Math.round(far)}px ${-Math.round(far)}px`;
      el.style.animationDuration = `${(far / SPEED).toFixed(2)}s`;
      c.wrap.appendChild(el);
      setTimeout(() => el.remove(), (far / SPEED) * 1000);
      c.say('eep!', 450);
    });
    const rung = new Set<string>();
    spots.forEach((d, i) => {
      const since = s - Math.hypot(d.x - x, d.y - y) / SPEED;
      boing(c, dots[i].id, since);
      const key = `${Math.round(d.x)},${Math.round(d.y)}`; // (one ring each, however many share the dot)
      if (since >= 0 && once(c, `hit${i}`, true) && !rung.has(key)) ring(c, d.x, d.y);
      rung.add(key);
    });
    const heard = far / SPEED + 0.3;
    if (once(c, 'found', s > heard)) c.say(`found ${c.n}!`, 1700), c.float('pet-spark', '✦'), c.float('pet-spark', '✦');
    const calling = CALLS.some((a) => s > a && s < a + 0.2);
    return s > heard + 1.6 ? null : { pose: { pose: 'walk', step: Math.floor(c.now / 85) % 4, eyes: s > heard ? 'happy' : 'open', mouth: calling || s > heard, ear: s > 0.5 && s < heard }, rot: u < 1 ? -8 * arc(u) : 0, sx: calling ? 1.1 : 1, bob: Math.sin(t * 7) * 3 };
  },

  /** Done (the last overdue one): breathes it in, off the chart and down its trunk. */
  baku(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    if (!m.there) {
      m.side ??= dot.from.x > p.x + W / 2 ? 1 : -1;
      if (m.side === 1 ? dot.from.x - 110 < c.lo : dot.from.x + 110 - W > c.hi) m.side = -m.side;
      // Getting darker all the time, and shivering.
      put(c.wrap, dot, dot.from.x + Math.sin(t * 46) * 1.5, dot.from.y);
      const f = dash(c, m.side === 1 ? dot.from.x - 110 : dot.from.x + 110 - W);
      if (f) return f;
      m.there = t + 0.001;
      c.say('a nightmare!', 1100);
    }
    p.y = 0;
    p.dir = m.side as 1 | -1;
    const s = t - m.there;
    const IN = 0.7;
    const GULP = IN + 0.8 + air(dot.from.y) * 0.6;
    const [tx, ty] = trunk(p);
    if (s < GULP) {
      const u = ease((s - IN) / (GULP - IN));
      const r = arc(u) * 30;
      const a = u * u * 16;
      put(c.wrap, dot, lerp(dot.from.x, tx, u) + Math.sin(a) * r + (s < IN ? Math.sin(t * 46) * 2 : 0), lerp(dot.from.y, ty, u) + Math.cos(a) * r * 0.6 - r * 0.6, { sx: lerp(1, 4 / dot.from.r, u * u) });
      if (s > IN && Math.random() < c.dt * 14) c.kick(tx + p.dir * 18, ty + 10, '#8f7fc9');
    } else if (dot.stand) dot.stand.remove(), (dot.stand = null), ring(c, tx, ty, '#b69bff');
    if (once(c, 'suck', s > IN)) c.say('*SLUUURP*', 1200);
    if (once(c, 'gulp', s > GULP)) c.say('*gulp*', 800);
    return digest(c, s, IN, GULP);
  },

  /** Done (the first one today): it catches light, swells, and climbs into the sky as today's sun. */
  xiuhcoatl(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    const goal = clamp(dot.from.x - W / 2 - 60, c.lo, c.hi);
    if (!m.there) {
      put(c.wrap, dot, dot.from.x, dot.from.y);
      const f = dash(c, goal);
      if (f) return f;
      m.there = t + 0.001;
      p.dir = dot.from.x > p.x + W / 2 ? 1 : -1;
    }
    const s = t - m.there;
    const lit = ease((s - 1) / 1.3);
    const set = ease((s - 4.4) / 0.8);
    if (once(c, 'lit', s > 1)) ring(c, dot.from.x, dot.from.y, '#ffc23d');
    put(c.wrap, dot, dot.from.x, dot.from.y + lit * 34 + set * 30, { sx: lerp(1, 20 / dot.from.r, lit) * (1 + (s > 2 ? 0.04 * Math.sin(s * 6) : 0)), opacity: 1 - set, sun: s > 1, rot: s * 30 });
    return newSun({ ...c, t: s }, false);
  },

  /** Done: springs up, snaps it right off the chart and eats it. */
  wendigo(c) {
    const { dots: [dot] } = c;
    return devour(
      c,
      [dot.from.x, dot.from.y],
      (x, y, k) => put(c.wrap, dot, x, y, { sx: k }),
      () => {
        dot.stand?.remove();
        dot.stand = null;
        ring(c, dot.from.x, dot.from.y);
      },
    );
  },

  /** Done (early): turns into lightning, goes straight through it, and comes down the other side. */
  raiju(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    if (!m.there) {
      m.side ??= dot.from.x > p.x + W / 2 ? 1 : -1;
      if (m.side === 1 ? dot.from.x - 90 < c.lo : dot.from.x + 90 - W > c.hi) m.side = -m.side;
      put(c.wrap, dot, dot.from.x, dot.from.y);
      const f = dash(c, m.side === 1 ? dot.from.x - 90 : dot.from.x + 90 - W);
      if (f) return f;
      m.there = t + 0.001;
      m.x = p.x;
      c.say('krrr…', 700);
    }
    p.dir = m.side as 1 | -1;
    const s = t - m.there;
    const CHARGE = 0.7, UP = 0.1, HANG = 0.42, DOWN = 0.1;
    const top = Math.max(dot.from.y - H * 0.45, 0);
    const over = clamp(dot.from.x - W / 2, c.lo, c.hi);
    const far = clamp(m.x + m.side * 150, c.lo, c.hi);
    const crackling = { pose: 'jump', eyes: 'open', mouth: true, fire: true, tail: wag(c, 50) } as const;
    if (s < CHARGE) {
      p.y = 0;
      put(c.wrap, dot, dot.from.x, dot.from.y);
      return { pose: { pose: 'walk', step: 0, tail: wag(c, 50), eyes: 'open', fire: s > 0.15 }, sx: 1 + 0.1 * ease(s / CHARGE) + Math.sin(t * 60) * 0.02, sy: 1 - 0.16 * ease(s / CHARGE) };
    }
    if (once(c, 'up', true)) c.bolt(m.x + W / 2, 20, dot.from.x, dot.from.y), c.kick(m.x + W / 2, 8, '#ffe14d');
    if (s < CHARGE + UP) {
      const u = (s - CHARGE) / UP;
      (p.x = lerp(m.x, over, u)), (p.y = top * u);
      return { pose: crackling, rot: -60, origin: '50% 60%', sx: 1.3, sy: 0.6 };
    }
    if (once(c, 'hit', true)) {
      ring(c, dot.from.x, dot.from.y, '#ffe14d');
      for (let i = 0; i < 4; i++) c.kick(dot.from.x, dot.from.y, i % 2 ? '#ffffff' : '#ffe14d');
      dot.stand?.remove();
      dot.stand = null;
      c.say('KRA-KOOM!', 1100);
    }
    const h = s - CHARGE - UP;
    if (h < HANG) {
      (p.x = over), (p.y = top + arc(h / HANG) * 14);
      return { pose: crackling, rot: 360 * ease(h / HANG), origin: '50% 60%' };
    }
    if (once(c, 'down', true)) c.bolt(over + W / 2, top + 20, far + W / 2, 4);
    const d = (h - HANG) / DOWN;
    if (d < 1) {
      (p.x = lerp(over, far, d)), (p.y = top * (1 - d));
      return { pose: crackling, rot: 60, origin: '50% 60%', sx: 1.3, sy: 0.6 };
    }
    (p.x = far), (p.y = 0);
    const e = h - HANG - DOWN;
    if (once(c, 'land', true)) for (const x of [-14, 0, 14]) c.kick(far + W / 2 + x, 3, '#ffe14d');
    if (once(c, 'early', e > 0.6)) c.say(`${c.n} days early!`, 1900), c.float('pet-spark', '✦'), c.float('pet-spark', '✦');
    return e > 2.6 ? null : { pose: { pose: 'sit', tail: wag(c, 80), eyes: e > 0.4 ? 'happy' : 'open', mouth: true, fire: e < 1.1 }, sx: e < 0.2 ? 1.2 : 1, sy: e < 0.2 ? 0.8 : 1 };
  },

  /** Done (Quick Wins): catches it on its nose and bounces it through its binkies. */
  bunny(c) {
    const { p, mem: m, dots: [dot] } = c;
    const FALL = air(dot.from.y) + 0.15;
    if (!m.there) {
      const f = dash(c, dot.from.x - W / 2);
      put(c.wrap, dot, dot.from.x, dot.from.y);
      if (f) return f;
      m.there = c.t + 0.001;
    }
    const t = c.t - m.there;
    const top = () => p.y + H + 6;
    if (t < FALL) {
      p.y = 0;
      drop(c, dot, t, FALL, p.x + W / 2, top());
      return { pose: { pose: 'sit', eyes: 'happy', ear: true } };
    }
    const f = ACTS.bunny!({ ...c, t: t - FALL });
    const HOPS = 3 * 0.82; // (as long as its three binkies)
    const u = (t - FALL) / 0.82;
    if (u < 3) put(c.wrap, dot, p.x + W / 2, top() + arc((u + 0.12) % 1) * 46, { ...fit(dot, HELD), rot: u * 360 });
    else if (once(c, 'pop', true)) ring(c, p.x + W / 2, top()), c.float('pet-spark', '✦'), c.float('pet-spark', '✦'), dot.stand?.remove(), (dot.stand = null);
    return t - FALL > HOPS + 0.9 ? null : f;
  },

  /** Done (project): catches it and holds it up like a trophy. */
  redpanda(c) {
    const { p, mem: m, dots: [dot] } = c;
    if (!m.there) {
      const f = dash(c, dot.from.x - W / 2);
      put(c.wrap, dot, dot.from.x, dot.from.y);
      if (f) return f;
      m.there = c.t + 0.001;
    }
    p.y = 0;
    const t = c.t - m.there;
    const FALL = air(dot.from.y) + 0.1;
    const x = p.x + W / 2;
    if (t < FALL) {
      drop(c, dot, t, FALL, x, H + 6, 10);
      return { pose: { pose: t > FALL - 0.25 ? 'stand' : 'sit', eyes: 'open' } };
    }
    const f = ACTS.redpanda!({ ...c, t: t - FALL + 0.25, say: () => {} }); // (its hands are full: says it after)
    if (f) put(c.wrap, dot, x + (f.rot ?? 0) * 0.9 * p.dir, H + 6 + Math.abs(Math.sin(t * 5)) * 4, { ...fit(dot, 10), glow: true });
    else ring(c, x, H + 6, '#ffd166'), c.say('TA-DAAA!', 1600);
    return f;
  },

  /** Done (exam): it swells into a moon, the three wolves howl at it, and it bursts into flames: all that's left is ash on the wind. */
  cerberus(c) {
    const { p, t, mem: m, dots: [dot] } = c;
    const f = ACTS.cerberus!(c);
    const u = ease((t - 0.2) / 1.5);
    m.x ??= dot.from.x;
    m.x += (p.x + W / 2 - m.x) * Math.min(c.dt * 2.5, 1);
    const s = m.there ? t - m.there : 0; // (since it split: it howls from 1.1 to 3.7)
    const CATCH = 1.8, CRUMBLE = 2.9;
    const R = 24;
    const y = lerp(dot.from.y, clamp(dot.from.y, 130, 190), u);
    if (s > CRUMBLE) {
      if (once(c, 'ash', true)) {
        dot.stand?.remove();
        dot.stand = null;
        crumble(m.x, y, R);
        [m.ax, m.ay] = [m.x, y];
      }
      if (s < CRUMBLE + 0.35) blaze(m.ax, m.ay, R * 0.8, every(c, 40)); // the last of the flames
      return f;
    }
    const lit = s - CATCH;
    if (lit > 0) {
      if (once(c, 'whoosh', true)) blaze(m.x, y, R, 46, 34);
      blaze(m.x, y, R, every(c, 95));
    }
    put(c.wrap, dot, m.x + (lit > 0 ? Math.sin(t * 58) * 1.2 : 0), y, { sx: lerp(1, R / dot.from.r, u), glow: u > 0.5 && lit < 0, burnt: lit > 0.1 });
    return f;
  },
};
