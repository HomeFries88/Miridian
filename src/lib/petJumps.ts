/**
 * How the pets on the ground get up onto a window, and back down again. Each one goes about it its own way:
 * cats, raccoons and red pandas claw their way up the front and haul themselves over the edge; the
 * fox bounds up it from side to side; the frog sticks to it between leaps; the kitsune bounds up steps of fox
 * fire, and the raiju up flashes of lightning. (Fliers use their wings: see Pets.tsx. Nobody else can get up there.)
 *
 * Going down, most of them crouch, push off, and come down front paws first. The wendigo turns round, lets itself over
 * the edge by its long arms and scrapes down the front; the raccoon slides; red pandas climb down nose first.
 *
 * The front of a window faces you, so anything going up or down it has its belly to the wall and its back to you
 * (the `climb` pose, drawn in petBacks.ts). It turns to face the wall first, and turns back once it's on top.
 */
import { arc, clamp, ease, type Frame } from './petActs';
import type { PetKind, Pose } from './petArt';
import { GATHERED, HANGING, STRETCHED } from './petBacks';

/** A trip from (x0, height y0) to (x1, height y1). */
export interface Trip {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The window went from under it: no time to look, it just falls. */
  fall?: boolean;
  /** Wendigo: how much it has grown (see Pose.tall): it hangs that much further down. */
  tall?: number;
  big?: number;
  /** What's already happened (dust kicked up, and so on). */
  mem: Record<string, number>;
}
export interface JumpFx {
  /** Dust (or sparks, in a colour) flying off its paws at (x, height y). */
  kick(x: number, y: number, color?: string): void;
  /** Something heavy landing. */
  thud(x: number, y: number): void;
}
export interface JumpFrame extends Frame {
  x: number;
  y: number;
  dir?: 1 | -1;
}

const MID = 32; // from the left edge of a sprite to its middle
/** Turning round the middle of the body. */
const ORIGIN = '50% 62%';
/** Nose to the sky. */
const UP = -84;
/** How far below the edge its feet are while it hangs on by its front paws. */
const HANG = 42;
/** Seconds to turn round, from side on to facing the wall or back again. */
const TURN = 0.17;
const EMBERS = ['#ff6a2b', '#ffa63d'];
const FOXFIRE = ['#7fd6ff', '#c9f1ff'];
const BOLTS = ['#ffe14d', '#fffbe0'];

interface Climber {
  up: 'claw' | 'kick' | 'stick' | 'steps';
  down: 'drop' | 'dive' | 'headfirst' | 'slide' | 'float' | 'lower';
  /** Seconds spent crouching before the jump. */
  wind: number;
  /** claw: how high the first spring goes. Then px per pull, and seconds each takes. */
  spring: number;
  step: number;
  beat: number;
  /** Goes up in bounds, both front paws and then both back ones, instead of paw over paw. */
  bounds?: boolean;
  /** How far it hangs below the edge, if it isn't HANG. */
  hang?: number;
}
/** Everyone who can climb: the same ones as `climbs` in PETS. */
export const CLIMBERS: Partial<Record<PetKind, Climber>> = {
  cat: { up: 'claw', down: 'drop', wind: 0.6, spring: 150, step: 46, beat: 0.25, bounds: true },
  raccoon: { up: 'claw', down: 'slide', wind: 0.36, spring: 70, step: 26, beat: 0.19 },
  redpanda: { up: 'claw', down: 'headfirst', wind: 0.36, spring: 56, step: 25, beat: 0.2 },
  fox: { up: 'kick', down: 'dive', wind: 0.36, spring: 0, step: 92, beat: 0.09 },
  frog: { up: 'stick', down: 'drop', wind: 0.42, spring: 0, step: 130, beat: 0.26 },
  kitsune: { up: 'steps', down: 'float', wind: 0.3, spring: 0, step: 76, beat: 0.03 },
  raiju: { up: 'steps', down: 'drop', wind: 0.26, spring: 0, step: 96, beat: 0.03 },
  xiuhcoatl: { up: 'claw', down: 'headfirst', wind: 0.4, spring: 46, step: 26, beat: 0.21 },
  wendigo: { up: 'claw', down: 'lower', wind: 0.5, spring: 120, step: 44, beat: 0.33, hang: 74 },
};

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const first = (trip: Trip, key: string) => !trip.mem[key] && !!(trip.mem[key] = 1);

/** A real jump: rises `h`, going `over` px higher on the way, under gravity `g`. How long it takes, where it is at `t`, and how fast it's rising (1 as it leaves the ground). */
function toss(h: number, over: number, g: number) {
  const top = Math.max(h, 0) + over;
  const v = Math.sqrt(2 * g * top);
  return {
    time: v / g + Math.sqrt((2 * (top - h)) / g),
    y: (t: number) => v * t - (g * t * t) / 2,
    speed: (t: number) => (v - g * t) / v,
  };
}

/** Down on its haunches, gathering itself. `u` 0–1. */
function crouch(kind: PetKind, u: number, t: number): Frame {
  const k = ease(u * 2.2);
  return {
    pose: { pose: 'sit', tail: Math.floor(t * 9) % 3, eyes: 'open' },
    sx: 1 + 0.16 * k,
    sy: 1 - 0.22 * k,
    rot: -5 * k + (kind === 'cat' && u > 0.35 ? Math.sin(t * 42) * 3 : 0), // (the cat's wiggle)
  };
}
/** Its back to you, on the wall. */
const back = (step: number, f: Omit<Frame, 'pose'> = {}): Frame => ({ origin: ORIGIN, ...f, pose: { pose: 'climb', step } });
/** Turning round: `from` narrows to nothing, and `to` opens out. `u` 0–1. */
function turning(from: Frame, to: Frame, u: number): Frame {
  const f = u < 0.5 ? from : to;
  return { ...f, sx: (f.sx ?? 1) * Math.max(Math.abs(Math.cos(Math.PI * clamp(u, 0, 1))), 0.42) };
}
/** Paw over paw: which drawing, `v` (0–1) of the way through pull number `i`. */
const pawOverPaw = (i: number, v: number) => (i % 2) * 4 + Math.min(Math.floor(v * 4), 3);
/** Landing: squashed, then springing back up. Null once it's over. */
function settle(s: number, hard: number): Frame | null {
  const u = s / 0.26;
  if (u >= 1) return null;
  const k = (1 - ease(u)) * hard;
  return { pose: { pose: 'sit', tail: 1, eyes: u < 0.5 ? 'blink' : 'open' }, sx: 1 + 0.24 * k, sy: 1 - 0.28 * k };
}

/** Landing on its front paws, then the rest of it: they take its weight, its back end comes down, and it sits up. Null once it's over. */
function touchdown(kind: PetKind, s: number, hard: number): Frame | null {
  if (kind === 'frog' || kind === 'xiuhcoatl' || kind === 'wendigo') return settle(s, hard);
  const ROCK = 0.12, SINK = 0.2, SIT = 0.16;
  if (s < ROCK) return { pose: { pose: 'run', step: 5, eyes: 'open' }, rot: 17 * (1 - ease(s / ROCK)), origin: '74% 96%', sx: 1.03, sy: 0.96 };
  if (s < ROCK + SINK) {
    const k = arc((s - ROCK) / SINK + 0.12) * hard;
    return { pose: { pose: 'walk', step: 1, tail: 1, eyes: 'blink' }, sx: 1 + 0.16 * k, sy: 1 - 0.26 * k };
  }
  const u = (s - ROCK - SINK) / SIT;
  return u >= 1 ? null : { pose: { pose: 'sit', tail: 1, eyes: 'open' }, sx: 1 - 0.05 * arc(u), sy: 1 + 0.07 * arc(u) };
}

/** One frame of the way up, `t` seconds in. Null when it's there. */
function climb(kind: PetKind, t: number, trip: Trip, fx: JumpFx): JumpFrame | null {
  const who = CLIMBERS[kind]!;
  const { x0, y0, x1 } = trip;
  const H = trip.y1 - y0;
  const put = (f: Frame, x: number, up: number, dir?: 1 | -1): JumpFrame => {
    // The wendigo goes about upright, so it reaches up and hangs by its arms rather than tipping back.
    if (kind === 'wendigo' && Math.abs(f.rot ?? 0) > 20 && f.pose.pose !== 'run') f = { ...f, pose: { ...f.pose, pose: 'jump' }, rot: (f.rot ?? 0) * 0.12 };
    if (f.pose.pose === 'climb') dir = way;
    return { ...f, x, y: y0 + up, ...(dir && { dir }) };
  };
  const sparks = kind === 'xiuhcoatl' ? EMBERS : undefined;
  const glow = kind === 'raiju' ? BOLTS : FOXFIRE;
  const kick = (x: number, up: number) => fx.kick(x, y0 + up, sparks?.[Math.floor(t * 50) % 2]);

  const under = ((who.hang ?? HANG) + 64 * (trip.tall ?? 0)) * (trip.big ?? 1);
  const claws = who.up === 'claw' && H > under + 46;
  const hops = who.step && who.up !== 'claw' ? Math.max(Math.round(H / who.step), 1) : 1;
  /** It goes up the wall itself (rather than one leap, or through the air). */
  const wall = claws || ((who.up === 'kick' || who.up === 'stick') && hops > 1);
  const way = x1 >= x0 ? 1 : -1;

  if (t < who.wind) {
    const f = crouch(kind, t / who.wind, t);
    const left = who.wind - t;
    return put(wall && left < TURN ? turning({ ...f, rot: 0 }, back(GATHERED, { origin: '50% 100%', sy: 0.9 }), 1 - left / TURN) : f, x0, 0);
  }
  let s = t - who.wind;
  if (first(trip, 'push')) kick(x0 + MID, 2), kick(x0 + MID - 8, 2);

  if (claws) {
    // Springs as high as it can…
    const h1 = Math.min(H - under, who.spring);
    const T = Math.sqrt((2 * h1) / 1700);
    if (s < T) {
      const u = s / T;
      return put(back(STRETCHED, { sx: 1 - 0.1 * (1 - u), sy: 1 + 0.14 * (1 - u) }), x0, h1 * (1 - (1 - u) ** 2));
    }
    s -= T;
    // …digs its claws in and goes up: paw over paw, or both front paws and then both back ones…
    const rest = H - under - h1;
    const n = rest < 10 ? 0 : Math.max(Math.round(rest / who.step), 1);
    if (s < n * who.beat) {
      const i = Math.floor(s / who.beat);
      const v = s / who.beat - i;
      const side = i % 2 ? 1 : -1;
      if (who.bounds) {
        const up = h1 + (rest * (i + ease((v - 0.25) / 0.75))) / n;
        if (first(trip, `grip${i}`)) for (const d of [-12, 12]) kick(x0 + MID + d, up + 4);
        const push = arc((v - 0.25) / 0.75);
        return put(back(v < 0.3 || v > 0.9 ? GATHERED : STRETCHED, { sy: v < 0.25 ? 1 - 0.08 * arc(v / 0.25) : 1 + 0.07 * push, rot: side * 3 * push }), x0 + side * 2 * push, up);
      }
      const up = h1 + (rest * (i + 0.45 * v + 0.55 * ease(v))) / n;
      if (first(trip, `grip${i}`)) kick(x0 + MID + side * 12, up + 40);
      return put(back(pawOverPaw(i, v), { rot: side * 4 * arc(v) }), x0 + side * 2 * arc(v), up);
    }
    s -= n * who.beat;
    // …hangs from the edge a moment, back legs scrabbling…
    const DANGLE = 0.5;
    if (s < DANGLE) {
      if (first(trip, 'edge')) for (const d of [-10, 10]) kick(x0 + MID + d, H);
      return put(back(HANGING + (Math.floor(s * 9) % 2), { rot: 5 * Math.sin(s * 14) * (1 - s / DANGLE), origin: '50% 10%' }), x0, H - under - 4 * arc(s / DANGLE));
    }
    s -= DANGLE;
    // …hauls itself up over it, and turns round.
    const HAUL = 0.5;
    if (s < HAUL) {
      const u = s / HAUL;
      const up = H - under + under * ease(u / 0.7) + 5 * arc((u - 0.45) / 0.55);
      const on = back(u < 0.18 ? HANGING : GATHERED, { sy: 1 - 0.14 * arc(u / 0.7) });
      const f = u < 0.62 ? on : turning(on, { pose: { pose: 'sit', tail: 1, eyes: 'open' } }, (u - 0.62) / 0.38);
      return put(f, mix(x0, x1, ease((u - 0.3) / 0.7)), up, way);
    }
    s -= HAUL;
    const f = settle(s, 0.45);
    return f && put(f, x1, H, way);
  }

  // In leaps: one, or as many as it takes.
  const swing = { kick: 21, steps: 17, stick: 7, claw: 0 }[who.up];
  const spot = (i: number) => (i <= 0 ? x0 : i >= hops ? x1 : mix(x0, x1, i / hops) + (i % 2 ? way : -way) * swing);
  for (let i = 0; i < hops; i++) {
    const last = i === hops - 1;
    const from = (H * i) / hops;
    const j = toss(H / hops, last ? 24 : who.up === 'steps' ? 14 : 7, who.up === 'steps' ? 1050 : 1750);
    const dir: 1 | -1 = spot(i + 1) >= spot(i) ? 1 : -1;
    if (s < j.time) {
      const u = s / j.time;
      const v = j.speed(s);
      const x = mix(spot(i), spot(i + 1), u);
      const up = from + j.y(s);
      if (who.up === 'steps') {
        if (first(trip, `step${i}`)) for (let k = 0; k < 2; k++) fx.kick(x + MID, y0 + from + 3, glow[k]);
        if (Math.floor(s * 22) % 2 && first(trip, `trail${i}.${Math.floor(s * 22)}`)) fx.kick(x + MID - dir * 16, y0 + up + 10, glow[i % 2]);
        return put({ pose: { pose: 'run', step: Math.min(Math.floor(u * 24) / 6, 3.8), eyes: 'happy' }, rot: -34 * v, origin: ORIGIN }, x, up, dir);
      }
      const pose: Pose = { pose: 'jump', eyes: v > 0.2 ? 'open' : 'happy', mouth: true, tail: 0 };
      if (wall) {
        // From one hold to the next, leaning the way it's going; off the last one it goes over the edge and turns round in the air.
        const lean = dir * way * 15 * arc(u * 0.9 + 0.1);
        const on = back(u < 0.82 || last ? STRETCHED : GATHERED, { rot: last ? lean * (1 - u) : lean, sx: 1 - 0.06 * Math.max(v, 0), sy: 1 + 0.08 * Math.max(v, 0) });
        const q = (s - (j.time - TURN - 0.1)) / TURN;
        return put(last && q > 0 ? turning(on, { pose, rot: 10 * (1 - ease(q - 0.4)), origin: ORIGIN }, q) : on, x, up, way);
      }
      const steep = clamp(-58 * v, -58, 16);
      return put({ pose, rot: last && u > 0.75 ? steep * (1 - ease((u - 0.75) / 0.2)) : steep, origin: ORIGIN, sx: 1 - 0.08 * Math.max(v, 0), sy: 1 + 0.1 * Math.max(v, 0) }, x, up, dir);
    }
    s -= j.time;
    if (!last && s < who.beat) {
      // Touching the wall: the fox kicks off again at once, the frog sticks there.
      const at = (H * (i + 1)) / hops;
      if (first(trip, `touch${i}`) && wall) for (const d of [-12, 12]) fx.kick(spot(i + 1) + MID + d, y0 + at + 6);
      if (wall) {
        const k = 1 - ease(s / 0.14);
        const slip = who.up === 'stick' ? 5 * ease(s / who.beat) : 0; // (slipping a little)
        return put(back(GATHERED, { sx: 1 + 0.14 * k, sy: 1 - 0.12 * k }), spot(i + 1), at - slip, way);
      }
      return put({ pose: { pose: 'run', step: 0, eyes: 'open' }, rot: -20, origin: ORIGIN, sx: 0.88, sy: 1.08 }, spot(i + 1), at, dir);
    }
    if (!last) s -= who.beat;
  }
  if (first(trip, 'land')) kick(x1 + MID, H + 2);
  const f = settle(s, 0.8);
  return f && put(f, x1, H, way);
}

/** One frame of the way down. Null when it's on its feet. */
function dropDown(kind: PetKind, t: number, trip: Trip, fx: JumpFx): JumpFrame | null {
  const who = CLIMBERS[kind]!;
  const { x0, x1, y1 } = trip;
  const H = trip.y0 - y1;
  const way = x1 >= x0 ? 1 : -1;
  const put = (f: Frame, x: number, up: number, dir: 1 | -1 = way): JumpFrame => ({ ...f, ...(f.pose.pose === 'climb' && f.rot && Math.abs(f.rot) > 90 && { pose: { ...f.pose, down: 1 } }), x, y: y1 + up, dir });
  const style = trip.fall ? 'drop' : H < 110 && who.down !== 'float' && who.down !== 'lower' ? 'drop' : who.down;
  let s = t;

  // Leans out and looks before it goes.
  const PEEK = 0.5;
  if (!trip.fall) {
    if (s < PEEK) {
      const k = ease((s / PEEK) * 1.6);
      return put({ pose: { pose: 'sit', tail: Math.floor(t * 7) % 3, eyes: 'open' }, rot: 13 * k, origin: '70% 92%', sx: 1 + 0.06 * k, sy: 1 - 0.1 * k }, x0 + way * 4 * k, H);
    }
    s -= PEEK;
    // Those that jump sink back on their haunches first.
    const GATHER = 0.2;
    if (style === 'drop' || style === 'dive' || style === 'float') {
      if (s < GATHER) {
        const k = ease((s / GATHER) * 1.5);
        return put({ pose: { pose: 'sit', tail: 0, eyes: 'open' }, rot: mix(13, -7, k), origin: '40% 94%', sx: 1.06 + 0.08 * k, sy: 0.9 - 0.1 * k }, x0 + way * (4 - 5 * k), H);
      }
      s -= GATHER;
    }
  }
  const from = trip.fall ? x0 : style === 'drop' || style === 'dive' || style === 'float' ? x0 - way : x0 + way * 4;
  const land = (hard: number) => {
    if (first(trip, 'land')) {
      for (const d of [-12, 12]) fx.kick(x1 + MID + d, y1 + 2);
    }
    const f = touchdown(kind, s, hard);
    return f && put(f, x1, 0);
  };

  if (style === 'lower') {
    // Turns its back on the drop, and lets itself down over the edge to the full length of its arms…
    const ROUND = 0.34, OVER = 0.85, HOLD = 0.3, RISE = 0.3, AWAY = 0.36;
    const under = Math.min(((who.hang ?? HANG) + 64 * (trip.tall ?? 0)) * (trip.big ?? 1), H);
    const sit: Frame = { pose: { pose: 'sit', tail: 1, eyes: 'open' } };
    if (s < ROUND) return put(turning({ ...sit, rot: 13 * (1 - ease((s / ROUND) * 2)), origin: '70% 92%' }, back(GATHERED, { origin: '50% 100%' }), s / ROUND), mix(from, x0, s / ROUND), H);
    s -= ROUND;
    if (s < OVER) {
      const u = s / OVER;
      if (u > 0.2 && first(trip, 'edge')) for (const d of [-12, 12]) fx.kick(x0 + MID + d, y1 + H);
      const pose = u < 0.3 ? back(GATHERED) : back(HANGING + (Math.floor(s * 5) % 2));
      return put({ ...pose, rot: 2.5 * Math.sin(s * 7) * arc(u), origin: '50% 100%' }, x0, H - under * ease(u));
    }
    s -= OVER;
    const left = H - under;
    if (left > 6) {
      // …hangs there a moment, then lets go: down the front of the window, claws scraping all the way.
      if (s < HOLD) return put({ ...back(HANGING), rot: 2 * Math.sin(s * 12) * (1 - s / HOLD), origin: '50% 10%' }, x0, left);
      s -= HOLD;
      const G = 1200, FAST = 380;
      const t1 = FAST / G, d1 = (FAST * t1) / 2;
      const T = left < d1 ? Math.sqrt((2 * left) / G) : t1 + (left - d1) / FAST;
      if (s < T) {
        const y = left - (s < t1 ? (G * s * s) / 2 : d1 + FAST * (s - t1));
        const i = Math.floor(s * 16);
        if (first(trip, `scrape${i}`)) fx.kick(x0 + MID + (i % 2 ? 14 : -14) * (trip.big ?? 1), y1 + y + under, i % 3 ? undefined : '#cfeefa');
        return put({ ...back(STRETCHED), rot: Math.sin(s * 40), origin: '50% 100%' }, x0, Math.max(y, 0));
      }
      s -= T;
    }
    // Lands folded right up, unfolds, and turns round.
    if (first(trip, 'land')) {
      for (const d of [-14, -6, 6, 14]) fx.kick(x0 + MID + d * (trip.big ?? 1), y1 + 2);
      if (left > 60) fx.thud(x0 + MID, y1);
    }
    const heavy = left > 6 ? 1 : 0.3;
    if (s < RISE) {
      const k = s < 0.09 ? ease(s / 0.09) : 1 - ease((s - 0.09) / (RISE - 0.09));
      return put({ ...back(GATHERED, { sx: 1 + 0.12 * k * heavy, sy: 1 - 0.24 * k * heavy }), origin: '50% 100%' }, x0, 0);
    }
    s -= RISE;
    if (s < AWAY) return put(turning(back(GATHERED, { origin: '50% 100%' }), sit, s / AWAY), mix(x0, x1, ease(s / AWAY)), 0);
    return null;
  }

  if (style === 'float') {
    // Drifts down like a leaf, with little blue flames falling away behind it.
    const T = 0.5 + H / 215;
    if (s < T) {
      const u = s / T;
      const sway = Math.sin(s * 3.6) * 15 * arc(u);
      if (first(trip, `trail${Math.floor(s * 9)}`)) fx.kick(mix(from, x1, u) + sway + MID, y1 + H * (1 - u) + 14, FOXFIRE[Math.floor(s * 9) % 2]);
const V = 1 / 0.825; // gathers speed, drifts steadily, and slows before it lands
      const y = H * (1 - (u < 0.15 ? (V * u * u) / 0.3 : u < 0.8 ? V * (u - 0.075) : 1 - (V * (1 - u) ** 2) / 0.4));
      return put({ pose: { pose: 'jump', tail: Math.floor(s * 5) % 3, eyes: 'happy' }, rot: Math.cos(s * 3.6) * 9 * arc(u), origin: ORIGIN }, mix(from, x1, u) + sway, Math.max(y, 0));
    }
    s -= T;
    return land(0.35);
  }

  let h = H; // how high it lets go from
  /** How it was on the wall when it let go. */
  let off: Frame | null = null;
  const sitting: Frame = { pose: { pose: 'sit', tail: 1, eyes: 'open' } };
  if (style === 'headfirst') {
    // Red pandas can turn their ankles right round, so they climb down trees nose first. Over the edge it goes…
    const TIP = 0.46, OFF = 46;
    if (s < TIP) {
      const u = s / TIP;
      if (u < 0.35) return put(turning({ ...sitting, rot: 13 }, back(GATHERED), (u / 0.35) * 0.6), from, H);
      // (seen from in front, tipping over the edge is getting shorter, and then longer the other way up)
      const c = Math.cos(Math.PI * ease((u - 0.35) / 0.65));
      return put(back(GATHERED, { rot: c > 0 ? 0 : 180, sy: Math.max(Math.abs(c), 0.24) }), from, H - 34 * ease((u - 0.35) / 0.65));
    }
    s -= TIP;
    const rest = H - 34 - OFF;
    const n = Math.max(Math.round(rest / Math.max(25, rest / 16)), 1);
    const beat = 0.18;
    if (s < n * beat) {
      const i = Math.floor(s / beat);
      const v = s / beat - i;
      const side = i % 2 ? 1 : -1;
      if (first(trip, `grip${i}`)) fx.kick(from + MID + side * 12, y1 + H - 34 - (rest * i) / n);
      return put(back(pawOverPaw(i, v), { rot: 180 + side * 4 * arc(v) }), from + side * 2 * arc(v), H - 34 - (rest * (i + 0.45 * v + 0.55 * ease(v))) / n);
    }
    s -= n * beat;
    (h = OFF), (off = back(STRETCHED, { rot: 180 }));
  } else if (style === 'slide') {
    // The raccoon turns round, lets itself down over the edge… and slides, claws scraping.
    const OVER = 0.6, OFF = 34;
    if (s < OVER) {
      const u = s / OVER;
      const down = ease((u - 0.3) / 0.7);
      return put(u < 0.3 ? turning({ ...sitting, rot: 13 * (1 - u / 0.3) }, back(GATHERED), u / 0.3) : back(down < 0.5 ? GATHERED : HANGING + (Math.floor(s * 9) % 2)), from, H - HANG * down);
    }
    s -= OVER;
    const rest = H - HANG - OFF;
    const T = 0.3 + rest / 300;
    if (s < T) {
      const u = s / T;
      const y = H - HANG - rest * u * (0.45 + 0.55 * u);
      if (first(trip, `scrape${Math.floor(s * 14)}`)) fx.kick(from + MID + (Math.floor(s * 14) % 2 ? 12 : -12), y1 + y + 40);
      return put(back(STRETCHED, { rot: Math.sin(s * 44) * 2.5 }), from + Math.sin(s * 37), y);
    }
    s -= T;
    (h = OFF), (off = back(STRETCHED));
  }

  const j = toss(-h, trip.fall ? 2 : off ? 4 : style === 'dive' ? 30 : 15, 1450);
  if (s < j.time) {
    const u = s / j.time;
    const left = j.time - s; // brings its feet round under it just before it lands
    const level = ease(1 - left / 0.15);
    const x = mix(from, x1, u);
    const up = h + j.y(s);
    if (!trip.fall && !off && first(trip, 'push')) fx.kick(from + MID - way * 8, y1 + H + 2);
    let pose: Pose = { pose: 'jump', eyes: 'open', mouth: !!trip.fall, tail: 2 };
    let rot = mix(-18, 34, ease(u * 1.5));
    if (kind !== 'xiuhcoatl' && !off) {
      // Stretched right out as it pushes off, its back end tucked up at the top, then front paws reaching down for the ground.
      const step = j.speed(s) > 0.45 ? 2 : j.speed(s) > 0 ? 3 : 4;
      pose = { pose: 'run', step, eyes: 'open' };
      rot = mix(-26, 40, ease((u - 0.08) / 0.62));
    }
    if (trip.fall) {
      // Whoa! Legs going, getting nowhere. (Nobody on two legs goes head over heels.)
      rot = Math.sin(s * 13) * (kind === 'wendigo' ? 5 : 15);
      if (kind !== 'xiuhcoatl') pose = { pose: 'run', step: Math.floor(s * 16) % 6, eyes: 'open', mouth: true };
    } else if (style === 'dive') {
      // Up, over, and nose first: the way a fox pounces on something under the snow.
      rot = mix(-30, 62, ease(u * 1.6));
      if (u > 0.35) pose = { pose: 'reach', eyes: 'open' };
    } else if (kind === 'frog') (pose = { pose: 'run', step: 2, eyes: 'open' }), (rot = mix(-14, 12, u) + Math.sin(s * 11) * 6); // arms and legs out
    if (off && s < TURN) {
      // Lets go of the wall, and turns to face the way it's off to. (Upside down, it comes round nose first.)
      return put(turning(off, { pose, rot: off.rot ? -UP * (1 - ease(s / TURN - 0.5)) : 0, origin: ORIGIN }, s / TURN), x, Math.max(up, 0));
    }
    if (off) rot = off.rot ? -UP * (1 - ease(s / TURN - 0.5)) : 0;
    const fast = clamp(u, 0, 1);
    return put({ pose, rot: off || trip.fall || kind === 'frog' || kind === 'xiuhcoatl' ? rot * (1 - level) : mix(rot, 17, level), origin: ORIGIN, sx: 1 - 0.07 * fast, sy: 1 + 0.09 * fast }, x, Math.max(up, 0));
  }
  s -= j.time;
  return land(Math.min(0.45 + H / 400, 1) * (kind === 'frog' ? 1.25 : 1));
}

/** One frame of a trip up onto a window or down off it, `t` seconds in (climbers only). Null when it's done. */
export const jump = (kind: PetKind, t: number, trip: Trip, fx: JumpFx): JumpFrame | null => (trip.y1 > trip.y0 ? climb : dropDown)(kind, t, trip, fx);
