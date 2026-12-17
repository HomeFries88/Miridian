/**
 * The pets' special moves: what each one does in the moment that's its own (see moments.ts).
 * A move is a function called once a frame with how long it's been going (`c.t`, in seconds). It moves
 * the pet and its props about and says how to draw the pet, or returns null when it's finished.
 * Three use the engine's own big moves instead (dragon's swoop, phoenix's rebirth, duck's ducklings),
 * and the capybara's hot spring is part of the breaks: see Pets.tsx.
 */
import { ART_H, ART_W, BAKUNAWA_MOUTH, BAKU_TRUNK, GAITS, runFrame, runHeight, walkStep, type PetInfo, type PetKind, type Pose, longer, wendigoArm, wendigoMaw } from './petArt';
import { drawing, type PropName } from './petProps';

export const SCALE = 2;
const W = ART_W * SCALE;
const H = ART_H * SCALE;

/** The parts of a pet a move can touch. */
export interface Actor {
  kind: PetKind;
  info: PetInfo;
  x: number;
  y: number;
  base: number;
  dir: 1 | -1;
  dist: number;
  seed: number;
  /** Wendigo: how much it has grown (see Pose.tall). */
  tall?: number;
  /** …and how many times bigger all of it is. */
  big?: number;
}
export interface PropAt {
  rot?: number;
  sx?: number;
  sy?: number;
  opacity?: number;
  /** Behind the pets instead of in front. */
  behind?: boolean;
}
export interface Stage {
  p: Actor;
  t: number;
  dt: number;
  now: number;
  /** Where it may go (its sprite's left edge). */
  lo: number;
  hi: number;
  /** How many things this is about. */
  n: number;
  /** Notes the move keeps for itself between frames. */
  mem: Record<string, number>;
  /** Show a prop with its bottom middle at (x, height y); made the first time it's asked for. */
  prop(id: string, name: PropName, x: number, y: number, at?: PropAt): void;
  drop(id: string): void;
  say(text: string, ms?: number): void;
  float(cls: 'pet-heart' | 'pet-spark' | 'pet-bub', text: string, color?: string): void;
  poof(x: number, y: number): void;
  /** Bits flying off at (x, height y): snow, crumbs. */
  kick(x: number, y: number, color: string): void;
  /** Frog: its tongue, from (x, y) reaching to (x1, y1). */
  tongue(x: number, y: number, x1: number, y1: number): void;
  /** Bat: a call going out from (x, height y), the way it's facing. */
  sonar(x: number, y: number): void;
  /** Unicorn: a strip of rainbow at (x, height y). */
  rainbow(x: number, y: number): void;
  /** Kitsune: light its ring of fox fire. */
  foxFire(): void;
  /** Cerberus: split into three, until `ms` from now; are they back together? */
  split(ms: number): void;
  whole(): boolean;
  /** Owl: is the pop-out timer still open? Panda: is there still a study block going? */
  carryOn(): boolean;
  /** Penguin: the nest is at this x; add the pebble. Kitsune: how many tails it has, and one more. */
  nestX: number;
  addPebble(): void;
  tails(): number;
  growTail(): void;
  /** Raiju: lightning from (x0, height y0) to (x1, y1). */
  bolt(x0: number, y0: number, x1: number, y1: number): void;
  /** Wendigo: it's swallowed it (or it's a new day): from now on it grows, or shrinks, to its right size. */
  resize(): void;
  /** In a habit: anyone near may react now (see petReacts). */
  notice(power: 'thunder' | 'moon' | 'sunfire' | 'grow'): void;
}
export interface Frame {
  pose: Pose;
  sx?: number;
  sy?: number;
  rot?: number;
  origin?: string;
  bob?: number;
}

export const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
export const ease = (u: number) => {
  const v = clamp(u, 0, 1);
  return v * v * (3 - 2 * v);
};
export const arc = (u: number) => Math.sin(Math.PI * clamp(u, 0, 1));
/** True once, the first time it's asked after `when`. */
export const once = (c: Stage, key: string, when: boolean) => when && !c.mem[key] && !!(c.mem[key] = 1);
/** Where pixel (cx, cy) of its picture is on screen: x, and height. */
export const at = (p: Actor, cx: number, cy: number): [number, number] => {
  const k = p.big ?? 1; // (it grows from the middle of its feet)
  return [p.x + W / 2 + p.dir * (cx * SCALE - W / 2) * k, p.base + p.y + (H - cy * SCALE) * k];
};
/** The wendigo's open mouth, standing up, however tall it is just now. */
export const maw = (p: Actor) => at(p, ...wendigoMaw(p.tall ?? 0));
/** Turn to face whichever way has more room, if there isn't `need` px ahead. */
export const faceRoom = (c: Stage, need: number) => {
  const ahead = c.p.dir === 1 ? c.hi - c.p.x : c.p.x - c.lo;
  if (ahead < need) c.p.dir = c.hi - c.p.x > c.p.x - c.lo ? 1 : -1;
};
/** Run (or, for those that don't, waddle) toward x = goal. Null once it's there. */
export function go(c: Stage, goal: number, speed: number, extra: Partial<Pose> = {}): Frame | null {
  const { p } = c;
  const to = clamp(goal, c.lo, c.hi);
  const dx = to - p.x;
  if (Math.abs(dx) < 2) {
    p.x = to;
    p.y = 0;
    return null;
  }
  p.dir = dx > 0 ? 1 : -1;
  const d = Math.min(Math.abs(dx), speed * c.dt);
  p.x += p.dir * d;
  p.dist += d;
  const gait = GAITS[p.kind];
  if (gait && p.info.move !== 'waddle' && speed > 100) {
    const u = (p.dist / (gait.stride * longer(p.tall ?? 0) * (p.big ?? 1))) % 1;
    p.y = runHeight(gait, u);
    return { pose: { pose: 'run', step: runFrame(gait, u), eyes: 'happy', mouth: true, ...extra } };
  }
  const { step: s, bob } = walkStep(p.kind, p.dist, p.tall, p.big);
  return { pose: { pose: 'walk', step: s, eyes: 'open', ...extra }, bob: bob ? SCALE : 0, rot: p.info.move === 'waddle' ? (s === 1 ? 7 : s === 3 ? -7 : 0) : 0 };
}
export const wag = (c: Stage, ms = 130) => [0, 1, 2, 1][Math.floor(c.now / ms) % 4];
/** A happy little hop on the spot. */
export const hop = (c: Stage, t: number, high = 12): Frame => {
  const h = Math.abs(Math.sin(t * 6));
  c.p.y = h * high;
  return { pose: { pose: c.p.y > 3 ? 'jump' : 'sit', tail: wag(c), eyes: 'happy', mouth: true }, sx: h < 0.15 ? 1.12 : 0.96, sy: h < 0.15 ? 0.88 : 1.05 };
};
const ORDINAL = ['', '', '', 'a third', 'a fourth', 'a fifth', 'a sixth', 'a seventh', 'an eighth', 'a ninth'];

/** The otter's paws go up and down with the pebble: 1 is up. */
const high01 = (taps: number[], t: number) => (taps.some((a) => Math.abs(t - a) < 0.1) ? 0 : 1);
/** Baku: where the end of its trunk is, held out to breathe something in. */
export const trunk = (p: Actor) => at(p, BAKU_TRUNK[0], BAKU_TRUNK[1]);
/** Baku: breathing in from `from` to `gulp`, full up, and then nothing but sweet dreams. Null when it's over. */
export function digest(c: Stage, t: number, from: number, gulp: number): Frame | null {
  const s = t - gulp;
  if (t < from) return { pose: { pose: 'sit', tail: wag(c, 100), eyes: 'open', ear: true } };
  if (s < 0) return { pose: { pose: 'sit', tail: 1, eyes: 'open', fire: true }, sx: 1 + 0.05 * Math.sin(t * 34), sy: 1 + 0.04 * Math.sin(t * 34 + 1) };
  const full = 1 - ease((s - 0.9) / 0.5);
  if (once(c, 'sweet', s > 1.1)) {
    c.say('sweet dreams ♥', 1800);
    for (let i = 0; i < 5; i++) c.float('pet-spark', i % 2 ? '✦' : '☾', ['#ffd6e8', '#b69bff', '#ffd166'][i % 3]);
  }
  return s > 3 ? null : { pose: { pose: 'sit', tail: wag(c), eyes: s < 0.9 ? 'blink' : 'happy', mouth: s > 1.1 }, sx: 1 + 0.2 * full, sy: 1 + 0.08 * full };
}

type Act = (c: Stage) => Frame | null;
export const ACTS: Partial<Record<PetKind, Act>> = {
  /** A daily assignment or to-do done: fetches a ball and brings it back. */
  dog(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) {
      faceRoom(c, 300);
      m.home = p.x;
      m.to = clamp(p.x + p.dir * 300, c.lo, c.hi);
      m.way = p.dir;
      c.say('ball!', 900);
    }
    const FLY = 0.95;
    const ballX = m.to + (m.way === 1 ? W - 8 : 8);
    if (!m.got) {
      // The ball sails off, bouncing, and the dog tears after it.
      const u = Math.min(t / FLY, 1);
      const x0 = m.home + W / 2;
      c.prop('ball', 'ball', x0 + (ballX - x0) * u, u < 0.6 ? 30 + arc(u / 0.6) * 70 - 30 * ease(u / 0.6) : arc((u - 0.6) / 0.4) * 22, { rot: m.way * t * 700 * (u < 1 ? 1 : 0) });
      if (t < 0.4) return hop(c, t);
      const f = go(c, m.to, 330);
      if (f) return f;
      m.got = t;
    }
    const [bx, by] = at(p, 30, 14);
    if (!m.back) {
      c.prop('ball', 'ball', bx, by - 8);
      const f = go(c, m.home, 260, { mouth: false });
      if (f) return f;
      m.back = t;
      p.dir = m.way as 1 | -1;
    }
    const since = t - m.back;
    if (once(c, 'proud', true)) c.say(['good dog!', 'fetched it!', 'again?'][Math.floor(p.seed) % 3], 1500), c.float('pet-heart', '♥');
    c.prop('ball', 'ball', at(p, 29, 20)[0], Math.max(24 - since * 120, 0)); // dropped at its feet
    return since > 1.6 ? null : { pose: { pose: 'sit', tail: wag(c, 70), eyes: 'happy', mouth: true } };
  },

  /** A quick win: binkies, the leap-and-twist of a very happy rabbit. */
  bunny(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) faceRoom(c, 210), c.say('quick win!', 1300);
    const EACH = 0.82;
    const i = Math.floor(t / EACH);
    if (i >= 3) {
      p.y = 0;
      return t > 3 * EACH + 0.9 ? null : { pose: { pose: 'sit', eyes: 'happy', mouth: true, ear: t % 0.4 < 0.2 } };
    }
    const u = (t / EACH) % 1;
    if (u < 0.22) {
      p.y = 0;
      return { pose: { pose: 'sit', eyes: 'happy' }, sx: 1.14, sy: 0.82 };
    }
    const v = (u - 0.22) / 0.78;
    if (m.hop !== i + 1) (m.hop = i + 1), c.float('pet-spark', '✦'), c.kick(p.x + W / 2, p.base + 2, '');
    p.y = arc(v) * (40 + i * 8);
    p.x = clamp(p.x + p.dir * 95 * c.dt, c.lo, c.hi);
    // Head one way, heels the other, then back again.
    const twist = Math.sin(v * Math.PI * 2);
    return { pose: { pose: 'jump', eyes: 'happy', mouth: true }, rot: (i % 2 ? -1 : 1) * twist * 42, sx: v > 0.35 && v < 0.65 ? -1 : 1, origin: '50% 62%' };
  },

  /** A project done: up on its hind legs, arms in the air. */
  redpanda(c) {
    const { p, t } = c;
    p.y = 0;
    if (t < 0.25) return { pose: { pose: 'sit', eyes: 'open' }, sx: 1.1, sy: 0.85 };
    if (once(c, 'up', true)) c.say('TA-DAAA!', 1800);
    if (Math.random() < c.dt * 7) c.float('pet-spark', '✦', ['#ffd166', '#ff9ecb', '#8ed4ff', '#b6f09c'][Math.floor(Math.random() * 4)]);
    if (t > 3.4) return null;
    const grow = t < 0.5 ? 0.85 + ease((t - 0.25) / 0.25) * 0.3 : 1.06;
    return { pose: { pose: 'stand', step: Math.floor(t * 5) % 2, eyes: 'happy', mouth: true }, sy: grow * (1 + Math.sin(t * 10) * 0.02), rot: Math.sin(t * 5) * 5 };
  },

  /** An exam done: splits into three wolves that sit and howl together. */
  cerberus(c) {
    const { p, mem: m } = c;
    // Steps in from the edge first, so there's room for all three.
    if (once(c, 'go', true)) m.to = clamp(p.x, Math.min(c.lo + 96, c.hi), Math.max(c.hi - 96, c.lo));
    if (!m.there) {
      const f = go(c, m.to, 170);
      if (f) return f;
      m.there = c.t + 0.001;
    }
    p.y = 0;
    const t = c.t - m.there;
    if (once(c, 'split', true)) c.split(4600);
    if (t > 0.3 && c.whole()) return null;
    const howling = t > 1.1 && t < 3.7;
    if (once(c, 'howl', howling)) c.say('AWOOOOO!', 2400);
    if (howling && Math.random() < c.dt * 5) c.float('pet-spark', '♪', '#ffa63d');
    return { pose: { pose: 'sit', tail: wag(c), eyes: 'happy', mouth: howling }, rot: howling ? -13 - Math.sin(t * 9) * 2 : 0 };
  },

  /** Everything planned for today done: gallops across, trailing a rainbow. */
  unicorn(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) {
      // From one side to the other, starting with the shorter run-up.
      m.way = c.hi - p.x > p.x - c.lo ? 1 : -1;
      m.to = clamp(p.x + m.way * 820, c.lo, c.hi);
      m.laid = p.x;
      c.say('all done today!', 1600);
    }
    if (t < 0.5) {
      p.dir = m.way as 1 | -1;
      p.y = 0;
      return { pose: { pose: 'sit', eyes: 'happy', mouth: true, fire: true }, rot: -18 * arc(t / 0.5), origin: '30% 92%' }; // rears up
    }
    if (!m.there) {
      const f = go(c, m.to, 330, { fire: true });
      if (f) {
        const tail = p.x + W / 2 - p.dir * 14;
        while (Math.abs(tail - m.laid) >= 6 && Math.sign(tail - m.laid) === p.dir) {
          m.laid += p.dir * 6;
          c.rainbow(m.laid, p.base + 12 + Math.sin(m.laid / 34) * 3);
        }
        return f;
      }
      m.there = t;
      p.dir = -m.way as 1 | -1;
      c.say('✨', 1300);
    }
    if (Math.random() < c.dt * 8) c.float('pet-spark', '✦', ['#ff9ecb', '#b69bff', '#8ed4ff', '#ffd166'][Math.floor(Math.random() * 4)]);
    return t - m.there > 1.6 ? null : { pose: { pose: 'sit', tail: wag(c), eyes: 'happy', mouth: true, fire: true }, rot: -16 * arc((t - m.there) / 0.8), origin: '30% 92%' };
  },

  /** Enough finished work: fox fire circles it and a new tail unfurls. */
  kitsune(c) {
    const { p, t, mem: m } = c;
    p.y = 0;
    if (once(c, 'go', true)) m.more = Math.max(c.n, 1), c.foxFire();
    const each = m.more > 2 ? 0.45 : 0.8;
    const i = Math.floor((t - 1.3) / each);
    if (t > 1.3 && (m.grown ?? 0) < m.more && i >= (m.grown ?? 0)) {
      m.grown = (m.grown ?? 0) + 1;
      m.at = t;
      c.growTail();
      for (let j = 0; j < 4; j++) c.float('pet-spark', '✦', j % 2 ? '#7fd6ff' : '#ffd166');
      if (m.grown === m.more) c.say(c.tails() >= 9 ? 'nine tails!!' : `${ORDINAL[c.tails()]} tail!`, 2200);
    }
    const pop = m.at ? Math.max(1 - (t - m.at) / 0.35, 0) : 0;
    return t > 1.3 + m.more * each + 2 ? null : { pose: { pose: 'sit', tail: wag(c, 200), eyes: t < 1.3 ? 'blink' : 'happy', mouth: t > 1.3 }, sx: 1 + pop * 0.16, sy: 1 + pop * 0.12 };
  },

  /** A study block done: carries a pebble over and adds it to its nest. */
  penguin(c) {
    const { p, t, mem: m } = c;
    const hold = () => c.prop('pebble', 'pebble', ...(([x, y]): [number, number] => [x + p.dir * 2, y - 8])(at(p, 23, 11)));
    if (once(c, 'go', true)) {
      m.side = p.x + W / 2 < c.nestX ? -1 : 1;
      if (Math.abs(p.x + W / 2 - c.nestX) < 90) m.side = -m.side; // already beside it: comes round from the other side
      m.to = clamp(c.nestX - W / 2 + m.side * 56, c.lo, c.hi);
      m.speed = Math.max(Math.abs(m.to - p.x) / 3.4, 46);
      c.say('a pebble!', 1300);
    }
    p.y = 0;
    if (t < 0.6) {
      c.prop('pebble', 'pebble', at(p, 24, 22)[0], 0);
      return { pose: { pose: 'sit', eyes: 'open' }, rot: 26 * arc(t / 0.6), origin: '50% 92%' }; // bends down for it
    }
    if (!m.there) {
      hold();
      const f = go(c, m.to, m.speed);
      if (f) return f;
      m.there = t;
    }
    p.dir = -m.side as 1 | -1;
    const since = t - m.there;
    if (since < 0.35) hold();
    if (once(c, 'put', since >= 0.35)) c.drop('pebble'), c.addPebble(), c.say('♥', 1500), c.float('pet-heart', '♥');
    if (since < 0.7) return { pose: { pose: 'sit', eyes: 'happy' }, rot: 24 * arc(since / 0.7), origin: '50% 92%' };
    return since > 2.2 ? null : hop(c, since - 0.7, 9);
  },

  /** While a study block runs: back to its bamboo for another munch. (The stalk gets shorter as the time goes.) */
  panda(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) {
      m.side = p.x + W / 2 < c.nestX ? -1 : 1;
      m.to = clamp(c.nestX - W / 2 + m.side * 40, c.lo, c.hi);
      m.for = 7 + Math.random() * 4;
    }
    if (!m.there) {
      const f = go(c, m.to, 62);
      if (f) return f;
      m.there = t;
    }
    p.y = 0;
    p.dir = -m.side as 1 | -1;
    if (!c.carryOn() || t - m.there > m.for) return null;
    if (Math.random() < c.dt * 0.45) c.say(['*munch*', '*crunch*', 'you got this', '*nom*'][Math.floor(Math.random() * 4)], 1100);
    const chew = Math.floor((c.now + p.seed) / 230) % 2 === 0;
    if (chew && Math.random() < c.dt * 3) c.kick(...at(p, 22, 13), '#8fdc63');
    return { pose: { pose: 'sit', tail: 0, eyes: (c.now + p.seed) % 3600 < 140 ? 'blink' : 'open', mouth: chew, fire: true } };
  },

  /** The pop-out timer is open: glasses on, reading beside you until it closes. */
  owl(c) {
    const { p, t, mem: m } = c;
    if (p.y > 1) {
      p.y = Math.max(p.y - Math.max(p.y * 2.4, 26) * c.dt, 0); // glides down first
      return { pose: { pose: 'walk', step: Math.floor(c.now / 110) % 4, eyes: 'open' } };
    }
    p.y = 0;
    m.down ??= t;
    if (!c.carryOn()) {
      m.shut ??= t;
      if (once(c, 'bye', true)) c.say('good work!', 1500);
      return t - m.shut > 1.5 ? null : { pose: { pose: 'sit', eyes: 'happy', mouth: true } };
    }
    if (once(c, 'hi', true)) c.say('let’s study', 1600);
    else if (Math.random() < c.dt * 0.02) c.say(['hmm…', 'hoo, interesting', '…'][Math.floor(Math.random() * 3)], 1500);
    const turning = (c.now + p.seed) % 5200 < 260;
    return { pose: { pose: 'sit', step: turning ? 1 : 0, eyes: (c.now + p.seed) % 4100 < 140 ? 'blink' : 'open', fire: true }, sy: 1 + Math.sin(c.now / 420) * 0.015 };
  },

  /** Something new to do: it drops into the snow, and the fox dives in after it. */
  fox(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) {
      faceRoom(c, 150);
      m.from = p.x;
      m.to = clamp(p.x + p.dir * 96, c.lo, c.hi);
      m.mid = m.to + W / 2 + p.dir * 12;
      c.poof(m.mid - W / 2, 0);
    }
    const FALL = 1.1, WIGGLE = 1.6, LAND = 2.25, OUT = 3.3, BACK = 3.75;
    if (t > 0.1) c.prop('snow', 'snow', m.mid, 0, { opacity: t > BACK + 1 ? Math.max(1 - (t - BACK - 1) / 0.4, 0) : 1 });
    if (t < FALL) c.prop('page', 'page', m.mid + Math.sin(t * 6) * 12, 108 - 92 * ease(t / FALL) - 16 * (t / FALL), { rot: Math.sin(t * 6 + 1) * 20, behind: t > FALL * 0.75 });
    else if (t < OUT) c.drop('page');
    if (t < FALL) {
      p.y = 0;
      if (once(c, 'see', t > 0.35)) c.say('!', 800);
      return { pose: { pose: 'sit', tail: wag(c), eyes: 'open', ear: t > 0.35 } };
    }
    if (t < WIGGLE) return { pose: { pose: 'walk', step: Math.floor(t * 14) % 2 ? 1 : 3, tail: wag(c, 60), eyes: 'open' }, sy: 0.82, sx: 1.06 }; // crouches, wiggling
    if (t < LAND) {
      // Up and over, nose first.
      const u = (t - WIGGLE) / (LAND - WIGGLE);
      p.x = m.from + (m.to - m.from) * u;
      p.y = arc(u) * 74 - 4 * u;
      return { pose: { pose: 'jump', tail: 0, eyes: 'open' }, rot: -32 + 112 * ease(u * 1.1), origin: '55% 60%' };
    }
    if (t < OUT) {
      // Head down in the snow, tail and back legs waving.
      if (once(c, 'splash', true)) for (let i = 0; i < 3; i++) c.kick(m.mid, 16, '#f4f8ff');
      if (Math.random() < c.dt * 6) c.kick(m.mid, 14, '#f4f8ff');
      p.x = m.to;
      p.y = -4;
      return { pose: { pose: 'jump', tail: wag(c, 70), eyes: 'blink' }, rot: 82 + Math.sin(t * 22) * 5, origin: '55% 60%' };
    }
    if (t < BACK) {
      const u = (t - OUT) / (BACK - OUT);
      if (once(c, 'out', true)) for (let i = 0; i < 3; i++) c.kick(m.mid, 18, '#f4f8ff');
      p.x = m.to + (m.from - m.to) * 0.75 * u;
      p.y = arc(u) * 34;
      c.prop('page', 'page', at(p, 27, 14)[0], at(p, 27, 14)[1] - 8, { rot: 10 });
      return { pose: { pose: 'jump', tail: 1, eyes: 'happy', mouth: true }, rot: -10 };
    }
    p.y = 0;
    if (once(c, 'got', true)) c.say('got it!', 1500);
    const gone = clamp((t - BACK - 1) / 0.4, 0, 1);
    c.prop('page', 'page', at(p, 25, 14)[0], at(p, 25, 14)[1] - 6, { rot: 8, opacity: 1 - gone });
    return gone >= 1 ? null : { pose: { pose: 'sit', tail: wag(c, 80), eyes: 'happy' } };
  },

  /** Things brought in from email or a calendar: rummages through a box of them. */
  raccoon(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) {
      faceRoom(c, 130);
      m.x = p.x + W / 2 + p.dir * 44;
      m.items = clamp(c.n, 1, 5);
      c.poof(m.x - W / 2, 0);
      c.say('ooh, a delivery!', 1300);
    }
    p.y = 0;
    const START = 1, EACH = 0.5;
    const end = START + m.items * EACH + 0.5;
    if (t > 0.1) c.prop('box', 'box', m.x, 0, { rot: t > START && t < end - 0.4 ? Math.sin(t * 34) * 2.5 : 0, opacity: 1 - clamp((t - end - 1.4) / 0.4, 0, 1) });
    for (let i = 0; i < m.items; i++) {
      const u = (t - START - i * EACH) / 0.55;
      if (u <= 0) continue;
      // Tossed over its shoulder onto a pile.
      const x1 = p.x + W / 2 - p.dir * (46 + (i % 2) * 8);
      const v = Math.min(u, 1);
      if (once(c, `item${i}`, true)) c.kick(m.x, 20, '#cf9a5b');
      c.prop(`page${i}`, 'page', m.x + (x1 - m.x) * v, 12 * (1 - v) + arc(v) * 64 + i * 3 * v, { rot: v < 1 ? -p.dir * v * 360 : (i % 2 ? 1 : -1) * 8 + 90, opacity: 1 - clamp((t - end - 1.4) / 0.4, 0, 1) });
    }
    if (t < START - 0.3) return { pose: { pose: 'sit', tail: wag(c), eyes: 'open', ear: true } };
    if (t < end - 0.4) return { pose: { pose: 'walk', step: Math.floor(t * 9) % 2 ? 1 : 3, tail: wag(c, 70), eyes: 'blink' }, rot: 17 + Math.sin(t * 20) * 4, origin: '35% 92%' }; // head down in the box
    if (once(c, 'count', true)) c.say(`${c.n} new thing${c.n === 1 ? '' : 's'}!`, 1700);
    return t > end + 1.8 ? null : { pose: { pose: 'sit', tail: wag(c), eyes: 'happy', mouth: true } };
  },

  /** A due date moved: slowly, deliberately, pushes a calendar page off a ledge. */
  cat(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) faceRoom(c, 130), (m.x = p.x + W / 2 + p.dir * 40), c.poof(m.x - W / 2, 0);
    p.y = 0;
    const NUDGES = [1, 1.7, 2.4];
    const DROP = 2.5;
    const END = 4.4;
    const fade = 1 - clamp((t - END + 0.4) / 0.4, 0, 1);
    if (t > 0.1) c.prop('crate', 'crate', m.x, 0, { opacity: fade });
    const pushed = NUDGES.reduce((n, a) => n + ease((t - a) / 0.18) * 5, 0);
    const u = clamp((t - DROP) / 0.45, 0, 1);
    const bounce = t > DROP + 0.45 ? arc((t - DROP - 0.45) / 0.25) * 6 : 0;
    if (t > 0.1) c.prop('cal', 'calendar', m.x - p.dir * 3 + p.dir * (pushed + u * 16), 18 * (1 - u * u) + bounce, { rot: p.dir * (u * 90), opacity: fade });
    if (once(c, 'thud', u >= 1)) c.say('…oops.', 1500), c.kick(m.x + p.dir * 28, 2, '');
    const reach = NUDGES.some((a) => t > a - 0.14 && t < a + 0.3);
    // It looks right at you the whole time.
    return t > END ? null : { pose: { pose: 'sit', tail: wag(c, 320), eyes: u >= 1 ? 'happy' : t % 1.9 < 0.12 ? 'blink' : 'open', fire: reach } };
  },

  /** Something deleted: snapped out of the air. */
  frog(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) faceRoom(c, 150), (m.items = clamp(c.n, 1, 3));
    p.y = 0;
    const EACH = 1.15;
    const i = Math.floor(t / EACH);
    if (i >= m.items) {
      const since = t - m.items * EACH;
      c.drop('page');
      c.tongue(0, 0, 0, 0);
      if (once(c, 'yum', true)) c.say(m.items > 1 ? '*burp*' : '*gulp*', 1300);
      const full = 1 + 0.16 * (1 - ease(since / 1.1));
      return since > 1.4 ? null : { pose: { pose: 'sit', eyes: 'happy' }, sx: full, sy: 0.96 };
    }
    const u = t - i * EACH;
    const [mx, my] = at(p, 23, 18);
    const tx = mx + p.dir * (62 + Math.sin(i * 2) * 8);
    const ty = 50 + i * 4 + Math.sin(t * 7) * 4;
    const OUT = 0.62, IN = 0.72, HOME = 0.9;
    const reach = u < OUT ? 0 : u < IN ? (u - OUT) / (IN - OUT) : u < HOME ? 1 - (u - IN) / (HOME - IN) : 0;
    const [ex, ey] = [mx + (tx - mx) * reach, my + (ty + 10 - my) * reach];
    c.tongue(mx, my, ex, ey);
    if (u < IN) c.prop('page', 'page', tx + (u < 0.4 ? p.dir * 60 * (1 - ease(u / 0.4)) : 0), ty + (u < 0.4 ? 26 * (1 - ease(u / 0.4)) : 0), { rot: Math.sin(t * 8) * 14, opacity: clamp(u / 0.15, 0, 1) });
    else if (u < HOME) c.prop('page', 'page', ex, ey - 8, { sx: 0.3 + reach * 0.7, sy: 0.3 + reach * 0.7, rot: p.dir * 40 * (1 - reach) });
    else c.drop('page');
    return { pose: { pose: 'sit', eyes: u >= HOME ? 'blink' : 'open', mouth: reach > 0 }, sx: u >= HOME ? 1.14 : 1, sy: u >= HOME ? 0.92 : 1 };
  },

  /** A delete undone: raises it from the dead. */
  ghost(c) {
    const { p, t } = c;
    if (once(c, 'go', true)) faceRoom(c, 70), c.say('riiise…', 1600);
    p.y += (38 - p.y) * Math.min(c.dt * 4, 1);
    const up = ease((t - 0.7) / 1.5);
    const away = ease((t - 2.9) / 0.6);
    const x = p.x + W / 2 + p.dir * 42;
    if (t > 0.6) c.prop('page', 'page', x, -22 + up * 46 + away * 46 + Math.sin(t * 4) * 2, { opacity: up < 1 ? 0.2 + 0.5 * up + 0.15 * Math.sin(t * 30) : 1 - away, sx: up < 1 ? 1 + Math.sin(t * 24) * 0.08 : 1 });
    if (t > 0.6 && t < 2.2 && Math.random() < c.dt * 7) c.kick(x, 4, '#cbd5ee');
    if (once(c, 'alive', t > 2.2)) c.say('it lives!', 1500), c.float('pet-spark', '✦'), c.float('pet-spark', '✦');
    return t > 3.9 ? null : { pose: { pose: 'walk', step: Math.floor(t * 8) % 4, eyes: t > 2.2 ? 'happy' : 'open', mouth: true }, rot: t < 2.2 ? -8 * arc((t - 0.5) / 1.7) : 0, bob: Math.sin(t * 4) * 3 };
  },

  /** A fresh plan: drops its tail and grows a new one (axolotls really can). */
  axolotl(c) {
    const { p, t } = c;
    p.y = 0;
    if (once(c, 'go', true)) c.say('new plan…', 1100);
    const OFF = 0.7, GROW = 1.3, DONE = 2.9;
    if (once(c, 'off', t > OFF)) for (let i = 0; i < 5; i++) c.kick(...at(p, 6, 18), '#ffb1c8'), c.float('pet-bub', '○');
    if (t > GROW && t < DONE && Math.random() < c.dt * 6) c.float('pet-bub', '○');
    if (once(c, 'new', t > DONE)) c.say('…new tail!', 1600), c.float('pet-spark', '✦'), c.float('pet-heart', '♥');
    const grow = t < OFF ? 1 : t < GROW ? 0 : clamp((t - GROW) / (DONE - GROW), 0, 1);
    const strain = t > GROW && t < DONE ? Math.sin(t * 26) * 0.025 : 0;
    if (t > DONE) return t > DONE + 1.6 ? null : { pose: { pose: 'sit', tail: wag(c, 70), eyes: 'happy', mouth: true }, sx: 1 + 0.1 * Math.max(1 - (t - DONE) / 0.3, 0) };
    return { pose: { pose: 'sit', tail: wag(c), eyes: t > GROW ? 'blink' : 'open', grow: Math.round(grow * 8) / 8 }, sx: 1 + strain, sy: 1 - strain };
  },

  /** One task of a shared block done: onto its back, and a clam cracked open on its tummy. */
  otter(c) {
    const { p, t } = c;
    const IN = 0.5, TAPS = [1.3, 1.75, 2.2], OPEN = 2.35, UP = 3.3, END = 4.8;
    if (once(c, 'go', true)) faceRoom(c, 40), c.say('a clam!', 1200);
    if (t < IN) {
      // Flops over backwards into its pool.
      p.y = arc(t / IN) * 18;
      return { pose: { pose: 'sit', tail: 1, eyes: 'happy', mouth: true }, rot: -82 * ease(t / IN), origin: '50% 75%' };
    }
    p.y = 0;
    if (once(c, 'splash', true)) p.dir = -p.dir as 1 | -1;
    if (once(c, 'wet', true)) for (const dx of [-26, 0, 26]) c.kick(p.x + W / 2 + dx, p.base + 8, '#a5e6ff');
    const bob = Math.sin(t * 3) * 1.5;
    const [x, y] = at(p, 16, 15);
    const tap = TAPS.findIndex((a) => t > a - 0.22 && t < a + 0.1);
    const open = t > OPEN;
    c.prop('clam', open ? 'clamopen' : 'clam', x, y + bob, { rot: TAPS.some((a) => t > a && t < a + 0.12) ? Math.sin(t * 90) * 8 : 0 });
    TAPS.forEach((a, i) => {
      if (once(c, `tok${i}`, t > a)) c.say(i < 2 ? '*tok*' : '*CRACK*', 420), c.kick(x, y + 12, i < 2 ? '#e7b7a6' : '#ffffff');
    });
    if (!open) {
      // Its favourite pebble makes a good hammer.
      const high = t < TAPS[0] - 0.4 ? ease((t - IN) / 0.3) : tap >= 0 ? clamp(Math.abs(t - TAPS[tap]) / 0.16, 0, 1) : 1;
      c.prop('rock', 'pebble', x, y + 13 + high * 11 + bob, { rot: high * -20 });
    } else c.drop('rock');
    if (open) {
      const u = ease((t - OPEN) / 0.6);
      c.prop('pearl', 'pearl', x, y + 8 + u * 11 + Math.sin(t * 5) * 1.5 + bob, { sx: 0.6 + 0.4 * u, sy: 0.6 + 0.4 * u });
      if (Math.random() < c.dt * 6) c.float('pet-spark', '✦', '#dbe6f4');
    }
    if (once(c, 'pearl', t > OPEN + 0.4)) c.say('a pearl!', 900);
    if (once(c, 'left', t > UP)) c.say(c.n ? `${c.n} more to go!` : 'all of them done!', 1500);
    return t > END ? null : { pose: { pose: 'float', fire: true, step: open ? 1 : high01(TAPS, t), eyes: open ? 'happy' : 'open', mouth: open }, bob };
  },

  /** Looked something up: calls out, and listens for what comes back. */
  bat(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) faceRoom(c, 160), c.say(c.n ? 'on it!' : 'hmm…', 900);
    p.y += (46 - p.y) * Math.min(c.dt * 4, 1);
    const CALLS = [0.9, 1.5, 2.1];
    CALLS.forEach((a, i) => once(c, `eep${i}`, t > a) && (c.sonar(...at(p, 24, 10)), c.say('eep!', 380), (m.at = t)));
    if (once(c, 'found', t > 3)) c.say(c.n ? `found ${c.n}!` : 'nothing there…', 1700);
    if (c.n && once(c, 'joy', t > 3)) c.float('pet-spark', '✦'), c.float('pet-spark', '✦');
    const calling = !!m.at && t - m.at < 0.3;
    return t > 4.6 ? null : { pose: { pose: 'walk', step: Math.floor(c.now / 85) % 4, eyes: t > 3 && c.n ? 'happy' : 'open', mouth: calling || t > 3, ear: !calling && t < 3 }, sx: calling ? 1.1 : 1, sy: calling ? 0.94 : 1, bob: Math.sin(t * 7) * 3 };
  },

  /** Nothing overdue any more: breathes in the nightmare, whole. */
  baku(c) {
    const { p, t, mem: m } = c;
    p.y = 0;
    if (once(c, 'go', true)) faceRoom(c, 150), (m.x = p.x + W / 2 + p.dir * 92), c.say('a nightmare!', 1300);
    const IN = 1.2, GULP = 2.6;
    const [tx, ty] = trunk(p);
    if (t < GULP) {
      // It shivers, stretches, and goes round and round into its trunk.
      const u = ease((t - IN) / (GULP - IN));
      const shake = t < IN ? Math.sin(t * 46) * (1 + t * 2) : 0;
      const turn = u * u * 14;
      const r = (1 - u) * 20 * u * 4 * 0.5;
      c.prop('bad', 'nightmare', m.x + (tx - m.x) * u + shake + Math.sin(turn) * r * 0.5, 10 + (ty - 18) * u + Math.cos(turn) * r * 0.5 + arc(clamp(t / 0.4, 0, 1)) * 8, {
        sx: (t < 0.3 ? ease(t / 0.3) : 1) * (1 - 0.86 * u), sy: (t < 0.3 ? ease(t / 0.3) : 1) * (1 - 0.8 * u), rot: -p.dir * u * 420,
      });
      if (t > IN && Math.random() < c.dt * 16) c.kick(tx + p.dir * 26, ty, '#8f7fc9');
    } else c.drop('bad');
    if (once(c, 'suck', t > IN)) c.say('*SLUUURP*', 1300);
    if (once(c, 'gulp', t > GULP)) c.say('*gulp*', 800);
    return digest(c, t, IN, GULP);
  },

  /** Exported or printed: spits out the pages. */
  mimic(c) {
    const { p, t, mem: m } = c;
    if (once(c, 'go', true)) faceRoom(c, 150), (m.pages = clamp(c.n, 1, 5)), c.say('*rumble*', 900);
    p.y = 0;
    const START = 1, EACH = 0.42;
    const end = START + m.pages * EACH;
    const gone = clamp((t - end - 1.6) / 0.4, 0, 1);
    let push = 0;
    for (let i = 0; i < m.pages; i++) {
      const u = (t - START - i * EACH) / 0.6;
      if (u <= 0) continue;
      if (once(c, `ptoo${i}`, true)) c.say('*ptoo*', 380), c.kick(...at(p, 24, 10), '#fdfcf5');
      if (u < 0.35) push = 1 - u / 0.35;
      // Out of its mouth and onto a neat pile.
      const v = Math.min(u, 1);
      const [x0, y0] = at(p, 20, 12);
      c.prop(`page${i}`, 'page', x0 + (p.x + W / 2 + p.dir * 66 - x0) * v, (y0 - 14) * (1 - v) + arc(v) * 46 + i * 3 * v, { rot: v < 1 ? p.dir * v * 450 : 90 + (i % 2 ? 5 : -5), opacity: 1 - gone });
    }
    if (t < START) return { pose: { pose: 'chest' }, rot: Math.sin(t * 52) * 3 * ease(t / 0.8), sx: 1 + 0.08 * ease(t), sy: 1 + 0.06 * ease(t) };
    if (t < end) return { pose: { pose: 'sit', fire: true, eyes: 'open' }, rot: -9 * push, origin: '30% 92%', sx: 1 + 0.1 * push, sy: 1 - 0.06 * push };
    if (once(c, 'done', true)) c.say('only chewed a little', 1800);
    return gone >= 1 ? null : { pose: { pose: 'sit', eyes: 'happy', mouth: Math.floor(t * 6) % 2 === 0 } };
  },

  /** You changed the theme: that's one moon gone, and a new one in its place. */
  bakunawa: (c) => eatMoon(c, 3.1, 'newmoon', 'a new moon!'),

  /** Finished with days to spare: there and gone in a flash. */
  raiju(c) {
    const { p, t, mem: m } = c;
    const GO = 0.75, FAR = 190, DASH = 0.34;
    if (once(c, 'go', true)) faceRoom(c, FAR + 60), (m.x = p.x), (m.way = p.dir), c.say('krrr…', 700);
    const px = m.x + W / 2 + m.way * FAR * 0.55;
    const hit = GO + DASH * 0.55;
    // The assignment hasn't a chance.
    if (t < hit) c.prop('page', 'page', px, 0, { sx: ease(t / 0.25), sy: ease(t / 0.25) });
    else if (t < hit + 0.7) {
      const u = (t - hit) / 0.7;
      c.prop('page', 'page', px + m.way * 26 * u, arc(u * 0.9) * 74, { rot: m.way * 900 * u, opacity: 1 - u * u });
    } else c.drop('page');
    if (once(c, 'zap', t > hit)) c.bolt(px, 150, px, 4), c.kick(px, 8, '#ffe14d'), c.kick(px, 8, '#ffffff'), c.say('KRA-KOOM!', 1100);
    p.y = 0;
    if (t < GO) return { pose: { pose: 'walk', step: 0, tail: wag(c, 50), eyes: 'open', fire: t > 0.2 }, sx: 1 + 0.1 * ease(t / GO) + Math.sin(t * 60) * 0.02, sy: 1 - 0.16 * ease(t / GO) };
    const u = (t - GO) / DASH;
    if (u < 1) {
      p.x = m.x + m.way * FAR * u;
      c.kick(p.x + W / 2 - m.way * 24, 12, Math.random() < 0.5 ? '#ffe14d' : '#fffbe0');
      return { pose: { pose: 'run', step: 3, eyes: 'open', mouth: true }, sx: 1.3, sy: 0.8 };
    }
    if (once(c, 'skid', true)) p.dir = -m.way as 1 | -1;
    if (once(c, 'early', t > GO + DASH + 0.6)) c.say(`${c.n} days early!`, 1900), c.float('pet-spark', '✦'), c.float('pet-spark', '✦');
    const skid = t - GO - DASH;
    p.x = m.x + m.way * (FAR + 26 * ease(skid / 0.35));
    return skid > 2.6 ? null : skid < 0.35 ? { pose: { pose: 'walk', step: 0, eyes: 'open', fire: true }, rot: 10 * (1 - skid / 0.35) } : { pose: { pose: 'sit', tail: wag(c, 80), eyes: 'happy', mouth: true, fire: skid < 1.1 } };
  },

  /** The first thing you've finished today: kindles the new fire, and up comes the sun. */
  xiuhcoatl: (c) => newSun(c, true),

  /** An assignment done: eats its node out of the air, and grows. (`n` is 0: it's a new day, and it shrinks back to its usual size.) */
  wendigo(c) {
    if (!c.n) return dwindle(c);
    const { p, t, mem: m } = c;
    if (once(c, 'node', true)) {
      faceRoom(c, 190);
      m.nx = clamp(p.x + W / 2 + p.dir * 150, c.lo + W, c.hi);
      m.ny = maw(p)[1] - p.base + 58;
    }
    return devour(
      c,
      [m.nx, m.ny],
      (x, y, k) => c.prop('node', 'node', x, p.base + y - 10 * k + (m.there ? 0 : Math.sin(t * 5) * 3), { sx: k * ease(t / 0.3), sy: k * ease(t / 0.3) }),
      () => c.drop('node'),
    );
  },

  /** First look at Miridian today: sings what's due. */
  bird(c) {
    const { p, t, mem: m } = c;
    if (p.y > 1) {
      p.y = Math.max(p.y - Math.max(p.y * 2.6, 24) * c.dt, 0);
      return { pose: { pose: 'walk', step: Math.floor(c.now / 70) % 4, eyes: 'open' } };
    }
    p.y = 0;
    m.down ??= t;
    const u = t - m.down;
    const [today, late] = [c.n % 1000, Math.floor(c.n / 1000)];
    if (once(c, 'sing', u > 0.3)) c.say('♪ tweet tweet ♪', 1500);
    if (once(c, 'due', u > 1.9)) c.say(today ? `♪ ${today} due today ♪` : '♪ nothing due today ♪', 2600);
    if (late && once(c, 'late', u > 4.6)) c.say(`…and ${late} overdue`, 2200);
    if (Math.random() < c.dt * 3) c.float('pet-spark', '♪', ['#4aa3df', '#f6d55c', '#ff9ecb'][Math.floor(Math.random() * 3)]);
    const open = Math.floor(u * 5) % 2 === 0;
    return u > (late ? 6.8 : 4.8) ? null : { pose: { pose: 'sit', tail: wag(c), eyes: open ? 'happy' : 'open', mouth: open }, sy: open ? 1.07 : 0.98, rot: open ? -7 : 0 };
  },
};

/** Bakunawa: swallows the moon, and gives it back (or a new one). `back`: when it starts to bring it up again (s). */
function eatMoon(c: Stage, back: number, gives: 'moon' | 'newmoon', words: string): Frame | null {
  const { p, t, mem: m } = c;
  const SEEN = 0.9, GULP = 1.55;
  if (once(c, 'go', true)) {
    faceRoom(c, 170);
    m.x0 = p.x;
    m.y0 = p.y;
    m.y = Math.max(p.y, 34);
    m.x = p.x + p.dir * 54; // where it'll be when it gets there
    c.say('the moon…', 1000);
  }
  // Up off the ground, eyeing it; then a lunge.
  const lunge = ease((t - SEEN) / (GULP - SEEN));
  p.y = mixed(m.y0, m.y, ease(t / SEEN)) + Math.sin(t * 2.4) * 2 * ease(t) + arc((t - SEEN) / 0.9) * 10;
  p.x = mixed(m.x0, m.x, lunge);
  const [jx, jy] = at(p, ...BAKUNAWA_MOUTH.fly);
  const [mx, my] = [m.x + W / 2 + p.dir * 46, m.y + 22];
  if (t < GULP) {
    const u = ease((t - GULP + 0.16) / 0.16);
    c.prop('moon', 'moon', mixed(mx, jx, u), mixed(my + Math.sin(t * 3) * 2, jy - 12, u), { opacity: ease(t / 0.5), sx: 1 - 0.5 * u, sy: 1 - 0.5 * u });
  } else if (once(c, 'gulp', true)) {
    c.drop('moon');
    c.say('*GULP*', 900);
    for (let i = 0; i < 3; i++) c.kick(jx, jy, '#ffe9a8');
    m.on = 1;
    c.notice('moon');
  }
  const s = t - back;
  if (s < 0) {
    const open = t > SEEN && t < GULP + 0.05;
    const down = clamp((t - GULP) / 1.1, 0, 1);
    return { pose: { pose: 'walk', eyes: t > GULP + 0.2 ? 'happy' : 'open', fire: open, ear: open, ...(t > GULP && { grow: 1 - Math.round(down * 8) / 8 }) }, rot: t > SEEN && t < GULP ? -10 * arc((t - SEEN) / (GULP - SEEN)) : 0, origin: '50% 50%' };
  }
  // Up it comes…
  const UP = 0.6, RISE = 1.5;
  if (s < UP) return { pose: { pose: 'walk', eyes: 'blink', grow: Math.round((s / UP) * 8) / 8 }, sx: 1 + Math.sin(s * 40) * 0.03 };
  if (once(c, 'out', true)) (m.on = 0), c.say(words, 1700), c.kick(jx, jy, '#ffffff');
  const u = (s - UP) / RISE;
  if (u < 1) {
    if (once(c, 'mouth', true)) (m.bx = jx), (m.by = jy);
    c.prop('moon', gives, m.bx + p.dir * (10 + 62 * ease(u)), m.by - 14 + 58 * u * u, { sx: 0.5 + 0.6 * ease(u * 2), sy: 0.5 + 0.6 * ease(u * 2), opacity: clamp((1 - u) / 0.25, 0, 1) });
    if (Math.random() < c.dt * 7) c.float('pet-spark', '✦', gives === 'moon' ? '#ffe9a8' : 'var(--sky)');
  } else c.drop('moon');
  return u > 1.25 ? null : { pose: { pose: 'walk', eyes: u > 0.2 ? 'happy' : 'open', fire: u < 0.18, mouth: u >= 0.18 } };
}
const mixed = (a: number, b: number, u: number) => a + (b - a) * u;

/** Its height changing in three goes, as each mouthful goes down. */
export const spurts = (u: number) => {
  const v = clamp(u, 0, 1) * 3;
  return Math.min((Math.floor(v) + ease((v % 1) / 0.75)) / 3, 1);
};
/** How long the wendigo takes to grow, and to shrink (s). */
export const GROWS = 1.7;
export const SHRINKS = 2.8;
/** Standing still, its ribs going in and out. */
const looming = (c: Stage, extra: Partial<Pose>): Frame => {
  const breath = 0.014 * Math.sin(c.t * 4);
  return { pose: { pose: 'walk', step: 0, eyes: 'open', ...extra }, sx: 1 - breath, sy: 1 + breath };
};
/**
 * Wendigo: gets under the node at `spot` (x, and height above the ground), springs up and snaps it out of the air
 * (or just reaches for it, once it's tall enough), crunches it up, and grows.
 * `show` draws the node at (x, height), so big. `bite`: it's gone.
 */
export function devour(c: Stage, spot: [number, number], show: (x: number, y: number, k: number) => void, bite: () => void): Frame | null {
  const { p, t, mem: m } = c;
  const [nx, ny] = spot;
  // Tall enough that it's within arm's reach (standing, or crouched for one down low)? It just grabs it.
  if (!m.there && !m.how) m.how = grabFrom(p, ny) ?? -1;
  if (m.how > 0) return grab(c, spot, show, bite);
  if (!m.there) {
    // Where to stand, for its mouth to be right at the node: from the side it's on, unless there's no room there.
    const reach = Math.abs(maw(p)[0] - (p.x + W / 2));
    const from = (way: number) => nx - way * reach - W / 2;
    m.way ||= nx > p.x + W / 2 ? 1 : -1;
    if (from(m.way) < c.lo || from(m.way) > c.hi) m.way = -m.way;
    if (once(c, 'go', true)) c.say('…food.', 1100);
    show(nx, ny, 1);
    if (t < 0.5) return (p.y = 0), { pose: { pose: 'sit', tail: 0, eyes: 'open', ear: true } };
    m.speed ||= Math.max(Math.abs(from(m.way) - p.x) / 1.1, 240);
    const f = go(c, from(m.way), m.speed);
    if (f) return f;
    m.there = t;
    p.dir = m.way as 1 | -1;
    m.up = Math.max(ny - (maw(p)[1] - p.base), 0);
  }
  const s = t - m.there;
  const CROUCH = 0.4, UP = m.up ? 0.26 + Math.sqrt(m.up) / 48 : 0.4, HANG = 0.1, DOWN = m.up ? 0.2 + Math.sqrt(m.up) / 52 : 0.1;
  const BITE = CROUCH + UP, LAND = BITE + HANG + DOWN, GROW = LAND + 0.95, BIG = GROW + GROWS, END = BIG + 2.5;
  if (s < BITE) {
    const u = clamp((s - CROUCH) / UP, 0, 1);
    p.y = m.up * Math.sin((u * Math.PI) / 2);
    // (Any it's too tall for, it hooks up to its mouth.)
    const [mx, my] = maw(p);
    const k = ease((u - 0.45) / 0.55);
    show(mixed(nx, mx, k) + Math.sin(t * 50) * 1.4 * (1 - k), mixed(ny, my - p.base, k), 1 - 0.3 * k);
    if (s < CROUCH) return { pose: { pose: 'sit', tail: 0, eyes: 'open', fire: s > 0.2 }, sy: 1 - 0.14 * ease(s / CROUCH), sx: 1 + 0.07 * ease(s / CROUCH) };
    return { pose: { pose: 'jump', eyes: 'open', fire: true } };
  }
  if (once(c, 'bite', true)) {
    bite();
    c.say('*CHOMP*', 800);
    for (let i = 0; i < 5; i++) c.kick(...maw(p), i % 2 ? '#ffffff' : 'var(--sky)');
  }
  if (s < LAND) {
    p.y = m.up * (1 - clamp((s - BITE - HANG) / DOWN, 0, 1) ** 2);
    return { pose: { pose: 'jump', eyes: 'open' } };
  }
  p.y = 0;
  if (once(c, 'land', !!m.up)) c.kick(p.x + W / 2 - 8, p.base + 2, ''), c.kick(p.x + W / 2 + 8, p.base + 2, '');
  if (s < GROW) {
    if (m.up && s < LAND + 0.18) return { pose: { pose: 'sit', eyes: 'blink' }, sx: 1.08, sy: 0.88 };
    const chew = s < GROW - 0.2 && Math.floor((s - LAND) / 0.12) % 2 === 1;
    if (chew && Math.random() < c.dt * 26) c.kick(...maw(p), Math.random() < 0.5 ? '#ffffff' : 'var(--sky)');
    if (once(c, 'crunch', s > LAND + 0.2)) c.say('*crunch crunch*', 900);
    return looming(c, { mouth: chew });
  }
  if (once(c, 'grow', true)) c.resize(), c.say('more…', 1300), (m.on = 1), c.notice('grow');
  if (once(c, 'still', s > BIG + 0.1)) c.say('…STILL hungry.', 1800);
  // (Somebody threw it a snack.)
  if (m.noise) m.fed ??= s;
  if (once(c, 'fed', s > (m.fed ?? Infinity) + 0.1)) c.say('…MORE.', 1300);
  if (s > END - 0.6) m.on = 0;
  return s > END ? null : looming(c, { fire: s < BIG + 1.2, mouth: s >= BIG + 1.2 });
}

/** Screen px (from the middle of its feet, and up from them) to the wendigo's pixels, as it is now. */
const toArt = (p: Actor, x: number, y: number): [number, number] => {
  const k = p.big ?? 1;
  return [Math.round(((W / 2 + ((x - p.x - W / 2) * p.dir) / k) / SCALE) * 2) / 2, Math.round(((H - (y - p.base - p.y) / k) / SCALE) * 2) / 2];
};
/** The wendigo's arm, in screen px: where its shoulder is (across from the middle of its feet, and up), and how far it reaches. */
const armOf = (p: Actor, sit: boolean) => {
  const k = p.big ?? 1;
  const { from, len } = wendigoArm(p.tall ?? 0, sit);
  const [x, y, reach] = [(from[0] * SCALE - W / 2) * k, (H - from[1] * SCALE) * k, len * SCALE * k];
  // How far out in front its hand has to be for `up` px above its shoulder: well clear of its face and antlers, up high.
  const clear = (wendigoMaw(p.tall ?? 0, sit)[0] + 5 - from[0]) * SCALE * k;
  const ahead = (up: number) => (up > reach * 0.3 ? Math.max(clear, reach * 0.25) : reach * 0.4);
  return { x, y, len: reach, ahead };
};
/** Can the wendigo reach a node `y` px up without jumping? 1: standing; 2: crouched (it's down low); null: no. */
export function grabFrom(p: Actor, y: number): 1 | 2 | null {
  const up = armOf(p, false);
  const dy = y - up.y;
  if (dy <= 0 ? -dy <= up.len * 0.88 : Math.hypot(up.ahead(dy), dy) <= up.len * 1.15) return 1; // (reaching up, it stretches: it's all sinew)
  if (y < up.y && y - armOf(p, true).y <= armOf(p, true).len * 0.88) return 2;
  return null;
}
/** Wendigo: walks up to the node, reaches out a long arm and snatches it, brings it to its mouth, crunches it up, and grows. */
function grab(c: Stage, [nx, ny]: [number, number], show: (x: number, y: number, k: number) => void, bite: () => void): Frame | null {
  const { p, t, mem: m } = c;
  const sit = m.how === 2;
  const T = () => Math.round((p.tall ?? 0) * 36) / 36; // (as it's drawn)
  if (!m.there) {
    // Where to stand: with the node out in front of its shoulder, nearly at arm's length.
    const arm = armOf(p, sit);
    const dy = ny - arm.y;
    const across = arm.x + Math.max(Math.sqrt(Math.max((arm.len * 0.85) ** 2 - dy * dy, 0)), arm.ahead(dy));
    const from = (way: number) => nx - way * across - W / 2;
    m.way ||= nx > p.x + W / 2 ? 1 : -1;
    if (from(m.way) < c.lo || from(m.way) > c.hi) m.way = -m.way;
    if (once(c, 'go', true)) c.say('…food.', 1100);
    show(nx, ny, 1);
    if (t < 0.5) return (p.y = 0), { pose: { pose: 'sit', tail: 0, eyes: 'open', ear: true } };
    m.speed ||= Math.max(Math.abs(from(m.way) - p.x) / 1.1, 240);
    const f = go(c, from(m.way), m.speed);
    if (f) return f;
    m.there = t;
    p.dir = m.way as 1 | -1;
  }
  p.y = 0;
  const s = t - m.there;
  const SET = sit ? 0.45 : 0.3, OUT = 0.45, HOLD = 0.2, IN = 0.55;
  const SNATCH = SET + OUT, MOUTH = SNATCH + HOLD + IN, GROW = MOUTH + 0.95, BIG = GROW + GROWS, END = BIG + 2.5;
  const still = (extra: Partial<Pose>): Frame => ({ pose: sit ? { pose: 'sit', tail: 0, eyes: 'open', ...extra } : { pose: 'walk', step: 0, eyes: 'open', ...extra } });
  // Where its hand is (pixels): hanging at its side (or on its knee) → out at the node → up at its mouth.
  const { from: sh, len } = wendigoArm(T(), sit);
  const rest: [number, number] = sit ? [18, 10 - 13 * T()] : [sh[0] + 3, sh[1] + len * 0.85];
  const node = toArt(p, nx, ny + p.base);
  const [mx, my] = wendigoMaw(T(), sit);
  const lips: [number, number] = [mx - 1, my + 1];
  if (s < SET) {
    show(nx, ny, 1);
    return still({ ear: s < 0.15 });
  }
  if (s < SNATCH) {
    const u = ease((s - SET) / OUT);
    show(nx, ny, 1);
    return still({ hand: [Math.round((rest[0] + (node[0] - rest[0]) * u) * 2) / 2, Math.round((rest[1] + (node[1] - rest[1]) * u - arc(u) * 2) * 2) / 2] });
  }
  if (once(c, 'snatch', true)) {
    c.say('*snatch*', 800);
    for (let i = 0; i < 3; i++) c.kick(nx, ny + p.base, i % 2 ? '#ffffff' : 'var(--sky)');
  }
  const h = s - SNATCH;
  if (s < MOUTH) {
    // Holds it up a moment (it wriggles), then brings it in.
    const u = h < HOLD ? 0 : ease((h - HOLD) / IN);
    const hand: [number, number] = [Math.round((node[0] + (lips[0] - node[0]) * u) * 2) / 2, Math.round((node[1] + (lips[1] - node[1]) * u - arc(u) * 3) * 2) / 2];
    const [x, y] = at(p, ...hand);
    show(x + (h < HOLD ? Math.sin(t * 50) * 1.5 : 0), y - p.base, 1 - 0.3 * u);
    return still({ hand, fire: u > 0.5, eyes: h < HOLD ? 'happy' : 'open' });
  }
  if (once(c, 'bite', true)) {
    bite();
    c.say('*CHOMP*', 800);
    for (let i = 0; i < 5; i++) c.kick(...at(p, mx, my), i % 2 ? '#ffffff' : 'var(--sky)');
  }
  if (s < GROW) {
    const chew = s < GROW - 0.2 && Math.floor((s - MOUTH) / 0.12) % 2 === 1;
    if (chew && Math.random() < c.dt * 26) c.kick(...maw(p), Math.random() < 0.5 ? '#ffffff' : 'var(--sky)');
    if (once(c, 'crunch', s > MOUTH + 0.2)) c.say('*crunch crunch*', 900);
    return s < MOUTH + 0.15 ? still({ hand: lips }) : looming(c, { mouth: chew });
  }
  if (once(c, 'grow', true)) c.resize(), c.say('more…', 1300), (m.on = 1), c.notice('grow');
  if (once(c, 'still', s > BIG + 0.1)) c.say('…STILL hungry.', 1800);
  if (m.noise) m.fed ??= s;
  if (once(c, 'fed', s > (m.fed ?? Infinity) + 0.1)) c.say('…MORE.', 1300);
  if (s > END - 0.6) m.on = 0;
  return s > END ? null : looming(c, { fire: s < BIG + 1.2, mouth: s >= BIG + 1.2 });
}

/** Wendigo: a new day. Everything it ate yesterday has worn off, and it dwindles back to its usual size. */
function dwindle(c: Stage): Frame | null {
  const { p, t } = c;
  const GO = 1.5, SMALL = GO + SHRINKS, END = SMALL + 2.4;
  p.y = 0;
  if (once(c, 'day', true)) c.say('…a new day?', 1500);
  if (t < GO) return looming(c, { mouth: t > 0.9 });
  if (once(c, 'go', true)) c.resize(), c.say('hoooooo…', 2000);
  if (t < SMALL) {
    // Shivering, its breath and the cold going out of it.
    if (Math.random() < c.dt * 16) c.kick(p.x + W / 2 + (Math.random() - 0.5) * 34, p.base + Math.random() * (maw(p)[1] - p.base), Math.random() < 0.5 ? '#cfeefa' : '#8fd6f2');
    const f = looming(c, { eyes: t < GO + 0.5 ? 'open' : 'blink', fire: t < SMALL - 1 });
    return { ...f, sx: f.sx! + Math.sin(t * 58) * 0.02, rot: Math.sin(t * 3) * 1.5, origin: '50% 100%' };
  }
  if (once(c, 'small', t > SMALL + 0.3)) c.say('…hungry again.', 1800);
  return t > END ? null : { pose: { pose: 'sit', tail: wag(c, 420), eyes: 'open', ear: t < SMALL + 0.5 } };
}

/**
 * What some of them do now and then just because: the bakunawa, raiju, xiuhcoatl and wendigo.
 * (`mem.on` is 1 while the thing others react to is going on.)
 */
export const HABITS: Partial<Record<PetKind, (c: Stage) => Frame | null>> = {
  /** Swallows the moon. If anybody makes enough noise about it, it lets go sooner (`mem.noise`). */
  bakunawa(c) {
    const { t, mem: m } = c;
    m.back ??= 6.5;
    if (m.noise && m.back > 6) (m.back = Math.max(t + 0.9, 3.6)), (m.told = 1);
    return eatMoon(c, m.back, 'moon', m.told ? 'alright, alright!' : 'still delicious');
  },

  /** A cloud gathers, its fur stands up, and down comes the lightning. */
  raiju(c) {
    const { p, t, mem: m } = c;
    const HIT = 1.25, END = 3.4;
    p.y = 0;
    const x = p.x + W / 2;
    const top = p.base + 128;
    if (once(c, 'go', true)) c.say('*crackle*', 1000);
    const there = ease(t / 0.8) * (1 - ease((t - 2.1) / 0.8));
    if (t < 2.95) c.prop('cloud', 'cloud', x + (1 - ease(t / 0.8)) * -p.dir * 30 + (t > HIT - 0.3 && t < HIT ? Math.sin(t * 70) * 2 : 0), top, { opacity: there, behind: true });
    else c.drop('cloud');
    if (once(c, 'hit', t > HIT)) {
      c.bolt(x, top + 4, x, p.base + 34);
      c.say('KRA-KOOM!', 1300);
      for (const d of [-14, 0, 14]) c.kick(x + d, p.base + 3, '#ffe14d');
      m.on = 1;
      c.notice('thunder');
    }
    if (once(c, 'again', t > HIT + 0.2)) c.bolt(x + p.dir * 4, top + 4, x, p.base + 34);
    if (t > HIT + 1.1) m.on = 0;
    const s = t - HIT;
    if (s < 0) return { pose: { pose: 'walk', step: 0, tail: wag(c, 70), eyes: 'open', fire: t > 0.35 }, sy: 1 - 0.08 * ease(t / HIT), sx: 1 + 0.06 * ease(t / HIT) + (t > 0.6 ? Math.sin(t * 60) * 0.02 : 0) };
    if (s < 0.5) return { pose: { pose: 'sit', tail: wag(c, 50), eyes: 'open', fire: true, mouth: true }, sx: 1 + Math.sin(t * 70) * 0.05, sy: 1.08 };
    return t > END ? null : { pose: { pose: 'sit', tail: wag(c, 90), eyes: 'happy', fire: t < HIT + 1.3, mouth: true } };
  },

  /** Coils up and blazes like a little sun, for anyone who's cold. */
  xiuhcoatl(c) {
    const { p, t, mem: m } = c;
    const LIT = 0.8, OUT = 5;
    p.y = 0;
    if (once(c, 'go', true)) c.say('tsss…', 1000);
    if (once(c, 'lit', t > LIT)) c.say('warm yourselves', 1700), (m.on = m.blaze = 1), c.notice('sunfire');
    if (t > OUT) m.on = m.blaze = 0;
    if (m.on && Math.random() < c.dt * 7) c.float('pet-bub', '▪', ['#ffc23d', '#ff8a2b', '#e0503c'][Math.floor(Math.random() * 3)]);
    const beat = Math.sin(t * 2.6);
    return t > OUT + 0.8 ? null : { pose: { pose: 'sit', tail: wag(c, m.on ? 120 : 260), eyes: m.on ? 'blink' : 'open', fire: !!m.on }, sx: 1 + (m.on ? 0.025 * beat : 0), sy: 1 + (m.on ? 0.035 * beat : 0) };
  },

  /**
   * Catches the scent of something, and stalks about after it in great slow strides. At the end of where it can go (a
   * window's edge, say) it stops, sniffs, and turns back; where there's no room to stalk at all, it just sniffs the air.
   */
  wendigo(c) {
    const { p, t, mem: m } = c;
    const UP = 1.5, END = 5.6, TURN = 0.55;
    p.y = 0;
    if (once(c, 'go', true)) faceRoom(c, 150), c.say('*sniff sniff*', 1300);
    if (t < UP) return { pose: { pose: 'sit', tail: 0, eyes: 'open', ear: t % 0.5 < 0.25 }, rot: -3 * Math.abs(Math.sin(t * 6)), origin: '50% 92%' };
    if (once(c, 'hoo', t > UP + 0.4)) c.say('HOOOOO…', 1500);
    const fire = t > UP + 0.3 && t < UP + 1.9;
    if (c.hi - c.lo < 40) return t > END ? null : looming(c, { fire, ear: t % 0.8 < 0.3 });
    // Stopped at the edge: a moment's pause, and round it turns.
    if (m.stop) {
      if (t - m.stop < TURN || t > END - 0.6) return t > END ? null : looming(c, { fire, ear: t - m.stop < 0.3 }); // (too late to set off again)
      p.dir = -p.dir as 1 | -1;
      (m.stop = 0), (m.from = t), (m.off = p.dist); // (off from a standing start)
    }
    // (Slow to get going, from a standstill, and slow to stop.)
    const speed = 34 * longer(p.tall ?? 0) * (p.big ?? 1) * ease((t - (m.from ?? UP)) / 0.5) * (1 - ease((t - END + 0.6) / 0.5));
    const was = p.x;
    const room = p.dir === 1 ? c.hi - p.x : p.x - c.lo;
    m.off ??= p.dist;
    // Slowing as it comes up to the edge. (Already past it, if it's just grown? Not one step further.)
    const next = p.x + p.dir * speed * clamp(room / 30 + 0.2, 0, 1) * c.dt;
    p.x = p.dir === 1 ? Math.min(next, Math.max(p.x, c.hi)) : Math.max(next, Math.min(p.x, c.lo));
    p.dist += Math.abs(p.x - was);
    if (room < 1.5) m.stop = t;
    return t > END ? null : looming(c, { step: walkStep(p.kind, p.dist - (m.off ?? 0), p.tall, p.big).step, fire });
  },
};

/** Xiuhcoatl: strikes sparks off its own tail, and a sun climbs out of them. `own`: with a sun of its own (otherwise the dot is it). */
export function newSun(c: Stage, own: boolean): Frame | null {
  const { p, t, mem: m } = c;
  const CATCH = 1, RISE = 2.4, END = 5.2;
  p.y = 0;
  if (once(c, 'go', true)) c.say('*strike* *strike*', 1000);
  const [tx, ty] = at(p, 3, 8);
  for (const a of [0.25, 0.55, 0.85]) if (once(c, `s${a}`, t > a)) c.kick(tx, ty, '#ffc23d'), c.kick(tx, ty, '#ff8a2b');
  if (once(c, 'catch', t > CATCH)) (m.blaze = 1);
  if (own && t > CATCH) {
    const u = ease((t - CATCH) / RISE);
    const gone = ease((t - END + 0.7) / 0.7);
    const size = 0.2 + 0.9 * ease((t - CATCH) / 1.6);
    const a = Math.PI * (0.5 - u * 0.5);
    c.prop('sun', Math.floor(t * 3.2) % 2 ? 'sun' : 'sun2', mixed(tx, p.x + W / 2, 1 - Math.sin(a)), mixed(ty, p.base + 92, u) - 23 * size + gone * 26, { sx: size, sy: size, opacity: 1 - gone, behind: true });
  }
  if (t > CATCH && t < END - 0.8 && Math.random() < c.dt * 6) c.float('pet-bub', '▪', '#ffc23d');
  if (once(c, 'first', t > CATCH + RISE - 0.5)) c.say('first one today!', 1900); // (once the sun's clear of it)
  if (t > END - 0.5) m.blaze = 0;
  const hit = t < CATCH && [0.25, 0.55, 0.85].some((a) => t > a && t < a + 0.12);
  return t > END ? null : { pose: { pose: 'sit', tail: t < CATCH ? (hit ? 2 : 0) : wag(c, 130), eyes: t > CATCH + 0.5 ? 'happy' : 'open', mouth: t > CATCH, fire: t > CATCH && t < END - 0.5 }, sx: hit ? 1.06 : 1, rot: t > CATCH ? -5 * ease((t - CATCH) / 0.8) * (1 - ease((t - END + 0.6) / 0.6)) : 0, origin: '50% 92%' };
}

/** For anyone who prefers less motion: the same moment, in words. */
export const WORDS: Partial<Record<PetKind, string>> = {
  dog: 'good dog!', bunny: 'quick win!', redpanda: 'TA-DAAA!', dragon: 'RAWR! done!', cerberus: 'AWOOOO!', phoenix: 'a fresh start!', unicorn: 'all done today!', kitsune: 'a new tail!', penguin: 'a pebble!',
  fox: 'got it!', raccoon: 'new things!', duck: 'quack! (x4)', cat: '…oops.', frog: '*gulp*', ghost: 'it lives!', axolotl: 'new tail!', bird: '♪ tweet ♪', otter: 'a pearl!', bat: 'found it!', baku: 'sweet dreams ♥', mimic: '*ptoo* pages!', bakunawa: 'a new moon!', raiju: 'early! KRA-KOOM!', xiuhcoatl: 'a new sun!', wendigo: '…still hungry.',
};
export { drawing };
