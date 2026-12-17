/**
 * Who does what when somebody near them uses a power. REACTS is the whole table: add a line to it to
 * give a pet a new reaction. Each one is a short move, run like the special moves in petActs (a function
 * called once a frame that says how to draw the pet, and returns null when it's finished).
 * A reaction never sets off another one, so two pets can't keep each other going for ever.
 */
import { ART_H, ART_W, BAKU_TRUNK, type PetKind, type Pose } from './petArt';
import { SCALE, arc, at, clamp, ease, go, hop, maw, once, trunk, wag, type Actor, type Frame, type Stage } from './petActs';
import type { PropName } from './petProps';

const W = ART_W * SCALE;
const H = ART_H * SCALE;

export type Power = 'fire' | 'foxfire' | 'rebirth' | 'howl' | 'boo' | 'horn' | 'bubbles' | 'echo' | 'juggle' | 'chest' | 'dream' | 'thunder' | 'moon' | 'sunfire' | 'grow';
export interface ReactStage extends Stage {
  // (Here, `n` is how many others are already reacting to the same thing.)
  /** Whose power it is. */
  from: Actor;
  /** Where it is right now: x, and height. (Dragon fire: the tip of it.) */
  spot(): [number, number];
  /** Is it happening right now? (Dragon fire: is it actually coming out, or burning on the ground?) */
  on(): boolean;
  /** The burning patch of ground nearest x, after a swoop. */
  patch(x: number): number | null;
  /** Eat the burning patches around x. */
  gobble(x: number): void;
  /** Breathe some fire of its own from (x, y), tipped `tilt`° down, this frame. */
  flame(x: number, y: number, dir: 1 | -1, size: number, tilt: number): void;
  /** Mimic: somebody looked inside. SNAP! */
  spring(): void;
  /** Bakunawa: somebody's making a racket about the moon. Wendigo: somebody's fed it. */
  racket(): void;
  /** The one that's asleep mumbles this (and sleeps on a while). */
  mumble(text: string): void;
  /** The other one turns to it, and (if it has nothing better to do) stays a while. */
  answer(text: string, heart?: boolean): void;
}
type Move = (c: ReactStage) => Frame | null;
export interface Reaction {
  /** In a few words, for people. */
  does: string;
  move: Move;
  /** Notices from this far away (px). */
  range?: number;
  /** Even wakes up for it. */
  wakes?: boolean;
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const mid = (p: Actor) => p.x + W / 2;
const face = (c: ReactStage) => {
  const [x] = c.spot();
  if (Math.abs(x - mid(c.p)) > 6) c.p.dir = x > mid(c.p) ? 1 : -1;
};
const flies = (c: ReactStage) => c.p.info.move === 'fly' && c.p.y > 3;
/** Just being there: sitting, or (fliers) hovering where it is. */
const rest = (c: ReactStage, extra: Partial<Pose> = {}): Frame =>
  flies(c) || c.p.kind === 'ghost'
    ? { pose: { pose: 'walk', step: Math.floor(c.now / 130) % 4, eyes: 'open', ...extra }, bob: Math.sin(c.t * 4) * 3 }
    : { pose: { pose: 'sit', tail: wag(c, 180), eyes: 'open', ...extra } };
/** Hurry to x (its middle) in about `time` seconds, however far. Null once it's there. */
const hurry = (c: ReactStage, key: string, x: number, time = 0.7) => {
  c.mem[key] ||= Math.max(Math.abs(x - mid(c.p)) / time, 200);
  return go(c, x - W / 2, c.mem[key]);
};
/** Fliers: ease over to (x, y), its middle. */
const drift = (c: ReactStage, x: number, y: number, rate = 4) => {
  const k = Math.min(c.dt * rate, 1);
  c.p.x += (x - mid(c.p)) * k;
  c.p.y += (Math.max(y - H / 2, 4) - c.p.y) * k;
};

// ── Fire ──
/** Hops out of the way of the fire and runs to a safe distance. */
const dodge = (words: string): Move => (c) => {
  const { p, t, mem: m } = c;
  if (!m.run) {
    face(c);
    if (once(c, '!', true)) c.say('!', 700);
    if (c.on() || t > 1.4) {
      m.run = t;
      const [x] = c.spot();
      // Away from it, unless that's into a wall.
      m.way = mid(p) >= x ? 1 : -1;
      if (m.way === 1 ? c.hi - p.x < 60 : p.x - c.lo < 60) m.way = -m.way;
      m.to = clamp(x + m.way * rand(105, 150) - W / 2, c.lo, c.hi);
      c.say(words, 1200);
    }
    return rest(c, { ear: true });
  }
  const u = (t - m.run) / 0.28;
  if (u < 1) {
    p.y = arc(u) * 26;
    return { pose: { pose: 'jump', eyes: 'open', mouth: true }, sy: 1.08, sx: 0.94 };
  }
  if (!m.safe) {
    const f = go(c, m.to, 250);
    if (f) return p.kind === 'penguin' ? { pose: { pose: 'slide', step: Math.floor(p.dist / 11) % 4, eyes: 'open', mouth: true } } : p.kind === 'panda' ? { pose: { pose: 'roll' }, rot: p.dist * 1.6, origin: '50% 69%' } : f;
    m.safe = t;
  }
  face(c);
  if (once(c, 'phew', t - m.safe > 0.3)) c.say('phew', 900);
  return t - m.safe > 1.4 ? null : rest(c, { mouth: true });
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Cerberus's front mouth on screen (it's drawn bigger than the others). */
const jaws = (p: Actor): [number, number] => [mid(p) + p.dir * 29, p.base + p.y + 36];
/** Cerberus: runs straight into it, eats it, and breathes some back. */
const feast: Move = (c) => {
  const { p, t, mem: m } = c;
  if (once(c, '!', true)) c.say('FIRE!', 900);
  if (t < 0.22) return (p.y = arc(t / 0.22) * 14), { pose: { pose: 'jump', eyes: 'happy', mouth: true } };
  if (!m.full) {
    const patch = c.patch(mid(p));
    if (patch !== null) {
      // The dragon swooped: snuffles the flames up off the ground, one lot after another.
      if (!m.eating) {
        m.side ||= patch > mid(p) ? 1 : -1;
        const f = hurry(c, 'run', patch - m.side * 26, 0.6);
        if (f) return f;
        m.eating = t;
        p.dir = m.side as 1 | -1;
      }
      if (once(c, 'nom', true)) c.say('*nom nom nom*', 1500);
      if (t - m.eating > 0.4) {
        c.gobble(patch);
        m.eating = m.side = m.run = 0;
        if ((m.ate = (m.ate || 0) + 1) >= 3) m.full = t;
      }
      const [x, y] = jaws(p);
      if (Math.random() < c.dt * 16) c.kick(x, y - 24, '#ffa63d');
      return { pose: { pose: 'sit', tail: wag(c, 70), eyes: 'happy', mouth: Math.floor(t * 12) % 2 === 0 }, rot: 13, origin: '60% 95%' };
    }
    // It's breathing fire: gets right in front, and drinks it in.
    const [x, y] = c.spot();
    if (!m.there) {
      const f = hurry(c, 'run', x + c.from.dir * 22, 0.6);
      if (f) return f;
      m.there = t;
    }
    p.dir = c.from.dir === 1 ? -1 : 1;
    if (c.on()) {
      m.ate = 1;
      if (once(c, 'nom', true)) c.say('*nom nom nom*', 1500);
      const high = clamp(y - p.base - 36, 0, 64);
      p.y = high > 8 ? high * Math.abs(Math.sin((t - m.there) * 5)) : 0; // up in the air: leaps at it
      const [jx, jy] = jaws(p);
      if (Math.random() < c.dt * 22) c.kick(jx, jy, Math.random() < 0.5 ? '#ffa63d' : '#ff6a2b');
      return { pose: { pose: p.y > 5 ? 'jump' : 'sit', tail: wag(c, 70), eyes: 'happy', mouth: Math.floor(t * 12) % 3 !== 0 }, sx: 1 + 0.03 * Math.sin(t * 26) };
    }
    if (m.ate) m.full = t;
    else if (t - m.there > 2.8) return null; // (it never came)
    p.y = 0;
    return hop(c, t, 5);
  }
  // Full of fire… and out it comes again.
  p.y = 0;
  const s = t - m.full;
  if (once(c, 'stay', true)) face(c), c.answer('…?');
  const GULP = 0.6, BLOW = 1.3;
  if (s < GULP) return { pose: { pose: 'sit', tail: 1, eyes: 'blink' }, sx: 1 + 0.12 * ease(s / GULP), sy: 1 + 0.07 * ease(s / GULP) };
  const b = (s - GULP) / BLOW;
  if (b < 1) {
    if (once(c, 'woof', true)) c.say('WOOF!', 1200);
    const [x, y] = jaws(p);
    if (b < 0.7) c.flame(x, y, p.dir, 0.85, -16);
    return { pose: { pose: 'sit', tail: wag(c, 60), eyes: 'open', mouth: b < 0.75 }, sx: 1.12 - 0.12 * b, sy: 1.07 - 0.07 * b };
  }
  if (once(c, 'pals', true)) c.answer('RAWR!', true), c.float('pet-heart', '♥');
  return s > GULP + BLOW + 1.6 ? null : { pose: { pose: 'sit', tail: wag(c, 70), eyes: 'happy', mouth: true } };
};
/** Phoenix: flies right into it for a bath, and comes out with a loop. */
const bathe: Move = (c) => {
  const { p, t, mem: m } = c;
  const [x, y] = c.spot();
  if (!m.out) {
    drift(c, x, Math.max(y, 22), 5);
    face(c);
    if (c.on()) {
      m.in = 1;
      if (once(c, 'ahh', t > 0.4)) c.say('ahh, toasty!', 1400);
      if (Math.random() < c.dt * 20) c.kick(mid(p), p.y + 20, '#ffd166');
    } else if (m.in || t > 3.4) (m.out = t), (m.y = p.y);
    return { pose: { pose: 'walk', step: Math.floor(c.now / 80) % 4, eyes: 'happy', mouth: true, fire: true }, rot: m.in ? Math.sin(t * 9) * 14 : 0, origin: '50% 50%' };
  }
  const u = (t - m.out) / 1;
  p.y = m.y + arc(u) * 46;
  return u >= 1 ? null : { pose: { pose: 'walk', step: Math.floor(c.now / 70) % 4, eyes: 'happy', mouth: true, fire: true }, rot: -360 * ease(u), origin: '50% 50%' };
};
/** Kitsune: shows that it has fire too. */
const answerFire: Move = (c) => {
  face(c);
  if (once(c, 'fire', c.on() || c.t > 1.4)) c.foxFire(), c.say('kon! mine’s blue', 1600);
  return c.t > 4 ? null : rest(c, { mouth: !!c.mem.fire, eyes: c.mem.fire ? 'happy' : 'open' });
};
/** Raccoon: never goes anywhere without a marshmallow. */
const toast: Move = (c) => {
  const { p, t, mem: m } = c;
  const [x] = c.spot();
  if (!m.there) {
    m.side ||= mid(p) < x ? 1 : -1;
    const f = hurry(c, 'run', x - m.side * 52);
    if (f) return f;
    m.there = t;
    p.dir = m.side as 1 | -1;
  }
  if (c.on()) m.lit ||= t;
  else if (!m.lit && t > 3.4) return null;
  const done = m.lit && t - m.lit > 1.5;
  if (!m.eat && done) (m.eat = t), c.say('mmm!', 1500);
  const [px, py] = at(p, 23, 17);
  const back = m.eat ? ease((t - m.eat) / 0.35) : 0;
  const bites = m.eat && t - m.eat > 0.9;
  if (!bites) c.prop('stick', m.lit && t - m.lit > 0.8 ? 'toasted' : 'marshmallow', px + p.dir * lerp(16, 4, back), py - 8 + back * 4, { sx: p.dir, rot: p.dir * (m.lit && !m.eat ? Math.sin(t * 7) * 5 : 0) - p.dir * back * 50 });
  else c.drop('stick');
  return m.eat && t - m.eat > 2 ? null : { pose: { pose: 'sit', tail: wag(c, 200), eyes: m.eat ? 'happy' : 'open', mouth: !!bites && Math.floor(t * 8) % 2 === 0 } };
};
/** Comes close, and enjoys the warmth. */
const bask = (words: string, pose: Pose['pose'] = 'sit', near = 58): Move => (c) => {
  const { p, t, mem: m } = c;
  if (!m.there) {
    const [x] = c.spot();
    if (near) {
      m.side ||= mid(p) < x ? -1 : 1;
      const f = hurry(c, 'run', x + m.side * (near + c.n * 34), 0.9);
      if (f) return f;
    }
    m.there = t + 0.001;
    c.say(words, 1600);
  }
  face(c);
  const s = t - m.there;
  return s > 3.2 ? null : { pose: { pose, tail: wag(c, 380), eyes: 'blink' }, sx: 1 + 0.02 * Math.sin(s * 3), sy: 1 + 0.03 * Math.sin(s * 3) };
};
/** Blows bubbles (or splashes water) at it until it's out. */
const cool = (bit: PropName, words: string): Move => (c) => {
  const { p, t } = c;
  face(c);
  const [x, y] = c.spot();
  const [mx, my] = at(p, 27, 14);
  if (once(c, 'blub', true)) c.say(words, 1500);
  for (let i = 0; i < 4; i++) {
    const u = (t - 0.3 - i * 0.4) / 0.8;
    if (u < 0 || u > 1) {
      if (u > 1 && once(c, `p${i}`, true)) c.drop(`b${i}`), c.kick(x, y, '#c9f1ff');
      continue;
    }
    c.prop(`b${i}`, bit, lerp(mx, x, u), lerp(my, y, u) + arc(u) * 24);
  }
  if (once(c, 'phew', t > 2.6)) c.say('all out!', 1200);
  return t > 3.6 ? null : rest(c, { mouth: t < 2.2, eyes: t > 2.6 ? 'happy' : 'open' });
};
/** Ghost: goes and stands in it. Nothing happens. */
const tickle: Move = (c) => {
  const { t } = c;
  const [x, y] = c.spot();
  drift(c, x, Math.max(y, 24));
  if (once(c, 'hee', c.on())) c.say('hee, tickles!', 1500);
  return t > 3.4 ? null : { pose: { pose: 'walk', step: Math.floor(t * 8) % 4, eyes: 'happy', mouth: true }, rot: c.on() ? Math.sin(t * 22) * 5 : 0, bob: Math.sin(t * 4) * 3 };
};

// ── Things drifting over from the other one: a bubble, or a lick of fox fire ──
/** Where the bit is, `u` of the way from the other one to (x, y). */
const float = (c: ReactStage, u: number, x: number, y: number): [number, number] => {
  const [fx, fy] = [mid(c.from), c.from.base + c.from.y + 34];
  return [lerp(fx, x, ease(u)), lerp(fy, y, u) + arc(u) * 30 + Math.sin(u * 14) * 3];
};
const COLOR: Partial<Record<PropName, string>> = { bubble: '#c9f1ff', wisp: '#7fd6ff', pebble: '#b4bcc6' };
/** Cat: bats at them. */
const swat = (bit: PropName): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const i = Math.floor(t / 1.5);
  if (i >= 2) return (c.drop('bit'), t > 3.6) ? null : rest(c, { eyes: 'happy' });
  const u = t - i * 1.5;
  const [x, y] = at(p, 29, 12);
  if (u < 1) c.prop('bit', bit, ...float(c, u, x, y));
  else {
    const v = clamp((u - 1) / 0.35, 0, 1);
    if (v < 1) c.prop('bit', bit, x + p.dir * 70 * v, y + 40 * v);
    else if (once(c, `pop${i}`, true)) c.drop('bit'), c.kick(x + p.dir * 70, y + 40, COLOR[bit]!);
  }
  return { pose: { pose: 'sit', tail: wag(c, 120), eyes: 'open', fire: u > 0.9 && u < 1.2 } };
};
/** Frog: snaps it out of the air. A lick of fire turns out to be a mistake. */
const snap = (bit: PropName): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const x = mid(p) + p.dir * 78;
  const y = p.base + 52;
  const [mx, my] = at(p, 23, 18);
  const r = t < 1.1 ? 0 : t < 1.22 ? (t - 1.1) / 0.12 : t < 1.45 ? 1 - (t - 1.22) / 0.23 : 0;
  const [tx, ty] = [lerp(mx, x, r), lerp(my, y, r)];
  if (t < 1.22) c.prop('bit', bit, ...float(c, Math.min(t / 1.1, 1), x, y - 8));
  else if (t < 1.45) c.prop('bit', bit, tx, ty - 8);
  else c.drop('bit');
  c.tongue(mx, my, tx, ty);
  if (bit === 'wisp' && once(c, 'hot', t > 1.6)) c.say('hot hot hot!', 1400);
  if (bit !== 'wisp' && once(c, 'hic', t > 1.9)) c.say('*hic*', 900), c.float('pet-bub', '○');
  if (bit === 'wisp' && t > 1.6) {
    if (Math.random() < c.dt * 7) c.float('pet-bub', '▪', '#c3c9d0');
    const f = hop(c, t, 16);
    return t > 3 ? ((p.y = 0), null) : f;
  }
  return t > 3 ? null : { pose: { pose: 'sit', eyes: t > 1.45 ? 'blink' : 'open', mouth: r > 0 }, sx: t > 1.45 && t < 1.7 ? 1.15 : 1 };
};
/** Dog: leaps up and pops them. */
const pop = (bit: PropName = 'bubble'): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const i = Math.floor(t / 1.3);
  if (i >= 2) return (c.drop('bit'), (p.y = 0), t > 3.4) ? null : rest(c, { eyes: 'happy', mouth: true });
  const u = t - i * 1.3;
  const x = mid(p) + p.dir * 20;
  if (u < 1) c.prop('bit', bit, ...float(c, u, x, 78));
  if (once(c, `pop${i}`, u >= 1)) c.drop('bit'), c.kick(x, 84, COLOR[bit]!), c.say(i ? 'got it!' : '*pop*', 800);
  p.y = u > 0.8 ? arc((u - 0.8) / 0.45) * 36 : 0;
  return { pose: { pose: p.y > 2 ? 'jump' : 'sit', tail: wag(c, 80), eyes: 'happy', mouth: true } };
};
/** One settles on its head… and it doesn't move a muscle. */
const balance = (cx: number, cy: number, words: string, extra: Partial<Pose> = {}): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const [x, y] = at(p, cx, cy);
  if (t < 1.3) c.prop('bit', 'bubble', ...float(c, t / 1.3, x, y));
  else if (t < 3) c.prop('bit', 'bubble', x, y, { sy: 1 + 0.06 * Math.sin(t * 9) });
  else if (once(c, 'pop', true)) c.drop('bit'), c.kick(x, y + 6, '#c9f1ff'), c.say(words, 1100);
  return t > 4 ? null : rest(c, { eyes: t > 3 && t < 3.3 ? 'blink' : 'open', tail: 1, ...extra });
};
/** Dragon: a little puff back. */
const puff = (words: string): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const b = (t - 0.8) / 1;
  if (b > 0 && b < 1) {
    if (once(c, 'r', true)) c.say(words, 1600);
    const [x, y] = at(p, p.y > 3 ? 30 : p.kind === 'xiuhcoatl' ? 24 : 28, p.kind === 'xiuhcoatl' ? 11 : 7);
    if (b < 0.65) c.flame(x, y, p.dir, p.kind === 'dragon' ? 1 : 0.55, 0);
  }
  return t > 2.8 ? null : rest(c, { mouth: b > 0 && b < 0.7, fire: t > 0.3 && b < 0.7 });
};
/** Flies round and round with them. */
const dance = (words: string): Move => (c) => {
  const { p, t } = c;
  const a = t * 2.6;
  drift(c, mid(c.from) + Math.cos(a) * 62, c.from.base + 44 + Math.sin(a) * 14);
  p.dir = Math.sin(a) > 0 ? -1 : 1;
  if (once(c, 'hi', t > 0.5)) c.say(words, 1500);
  return t > 3.4 ? null : { pose: { pose: 'walk', step: Math.floor(t * 8) % 4, eyes: 'happy', mouth: true }, bob: Math.sin(t * 6) * 3 };
};
/** Cerberus: each head has something to say about it. */
const bark: Move = (c) => {
  const { t } = c;
  if (t < 0.1) face(c);
  ['woof!', 'arf!', 'WOOF!'].forEach((s, i) => once(c, s, t > 0.3 + i * 0.6) && c.say(s, 550));
  const u = ((t - 0.3) % 0.6) / 0.6;
  c.p.y = t > 0.3 && t < 2.1 ? arc(u * 2) * 7 : 0;
  return t > 2.8 ? null : { pose: { pose: c.p.y > 2 ? 'jump' : 'sit', tail: wag(c, 70), eyes: 'happy', mouth: t > 0.3 && t < 2.1 && u < 0.5 } };
};

// ── The phoenix, burning up and coming back ──
/** Watches over the ashes: worried, and then so relieved. */
const vigil = (worry: string, cheer: string): Move => (c) => {
  const { p, t, mem: m } = c;
  if (!m.up) {
    face(c);
    if (once(c, 'oh', t > 1)) c.say(worry, 1800);
    if (!c.on()) (m.up = t), c.say(cheer, 1500), c.float('pet-heart', '♥');
    else if (t > 8) return null;
    return { pose: { pose: 'sit', tail: 1, eyes: 'open', ear: true }, sy: t > 1 ? 0.95 : 1 };
  }
  if (t - m.up > 1.5) return (p.y = 0), null;
  return hop(c, t - m.up, 16);
};
/** Ghost: was rather hoping for company. */
const company: Move = (c) => {
  const { t, mem: m } = c;
  if (!m.up) drift(c, c.spot()[0] - (m.side ||= mid(c.p) < c.spot()[0] ? 1 : -1) * 50, 40, 3);
  face(c);
  if (once(c, 'new', t > 1.6)) c.say('are you… one of us?', 1900);
  if (!c.on()) m.up ||= t;
  if (once(c, 'aww', !!m.up)) c.say('aww.', 1300);
  return (m.up && t - m.up > 1.5) || t > 8 ? null : { pose: { pose: 'walk', step: Math.floor(t * 6) % 4, eyes: m.up ? 'blink' : 'open', mouth: !m.up && t > 1.6 && t < 3 }, bob: Math.sin(t * 4) * 3 };
};

// ── Howling, spooking, shining ──
/** Joins in. */
const join = (words: string): Move => (c) => {
  const { t } = c;
  if (t < 0.1) face(c);
  const s = t - 0.7;
  const at = s > 0 && s < 2;
  if (once(c, 'song', at)) c.say(words, 1900);
  if (at && Math.random() < c.dt * 3) c.float('pet-spark', '♪', '#ffa63d');
  return s > 2.6 ? null : { ...rest(c, { eyes: at ? 'happy' : 'open', mouth: at, ear: !at }), rot: at ? -13 - Math.sin(t * 9) * 2 : 0 };
};
/** Give it BACK. */
const demand = (words: string): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  if (once(c, '!', true)) c.say('!!', 600);
  const s = t - 0.7;
  const at = s > 0 && s < 1.7;
  if (once(c, 'shout', at)) c.say(words, 1600), c.racket();
  if (p.info.move !== 'fly') p.y = at ? Math.abs(Math.sin(s * 9)) * 9 : 0;
  if (once(c, 'yay', !c.on() && s > 1.8)) c.say('♪', 900);
  return s > 4.2 || (c.mem.yay && s > 3) ? null : rest(c, { pose: p.info.move !== 'fly' && p.y > 3 ? 'jump' : flies(c) ? 'walk' : 'sit', eyes: c.mem.yay ? 'happy' : 'open', mouth: at || !!c.mem.yay });
};
/** Raccoon: knows exactly what to do about it. Pots and pans! */
const clang: Move = (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  if (once(c, '!', true)) c.say('not the moon!', 900);
  const s = t - 0.7;
  const hits = [0.3, 0.7, 1.1, 1.5, 1.9];
  if (s > 0 && s < 2.5) {
    const [x, y] = at(p, 25, 18);
    const since = Math.min(...hits.map((h) => (s >= h ? s - h : 9)));
    const back = hits.some((h) => s < h && s > h - 0.2) ? 1 : 0;
    c.prop('pot', 'pot', x + p.dir * 10 + (since < 0.16 ? Math.sin(t * 90) * 1.6 : 0), y - 6);
    c.prop('spoon', 'spoon', x - p.dir * (4 + back * 8), y + 4 + back * 6, { rot: p.dir * (back ? -50 : 14) });
    hits.forEach((h, i) => once(c, `hit${i}`, s > h) && (c.say(i % 2 ? 'CLANG!' : 'BONG!', 360), c.kick(x + p.dir * 10, y + 6, '#ffd166'), i === 1 && c.racket()));
  } else c.drop('pot'), c.drop('spoon');
  if (once(c, 'ha', !c.on() && s > 2.5)) c.say('works every time', 1500);
  return s > 4.4 ? null : { pose: { pose: 'sit', tail: wag(c, 110), eyes: c.mem.ha ? 'happy' : 'open', mouth: s > 0 && s < 2.5 } };
};
/** Cat: puffs up to twice its size and hops backwards. */
const bristle: Move = (c) => {
  const { p, t, mem: m } = c;
  if (once(c, 'go', true)) face(c), (m.x = p.x), (m.way = -p.dir), c.say('HSSS!', 1300);
  const u = clamp(t / 0.4, 0, 1);
  p.x = m.x + m.way * 34 * u;
  p.y = arc(u) * 22;
  const big = t < 1.8 ? ease(t / 0.15) : 1 - ease((t - 1.8) / 0.6);
  return t > 2.8 ? null : { pose: { pose: t < 1.8 ? 'jump' : 'sit', tail: 0, eyes: 'open', mouth: t < 1.4 }, sx: 1 + 0.16 * big + (t < 1.6 ? Math.sin(t * 60) * 0.02 : 0), sy: 1 + 0.22 * big };
};
/** Penguin: falls flat on its back. */
const faint: Move = (c) => {
  const { p, t } = c;
  if (once(c, 'go', true)) face(c), c.say('!!', 700);
  const down = ease((t - 0.25) / 0.3) * (1 - ease((t - 2) / 0.4));
  if (once(c, 'thud', t > 0.55)) c.kick(mid(p), p.base + 2, '');
  p.y = t < 0.25 ? arc(t / 0.25) * 14 : 0;
  if (once(c, 'ok', t > 2.5)) c.say('…i’m ok', 1100);
  return t > 3.4 ? null : { pose: { pose: 'sit', eyes: down > 0.8 ? 'blink' : 'open' }, rot: -84 * down, origin: '40% 90%' };
};
/** Panda: rolls itself up and away. */
const rollOff: Move = (c) => {
  const { p, t, mem: m } = c;
  if (once(c, 'go', true)) {
    m.way = mid(p) >= mid(c.from) ? 1 : -1;
    if (m.way === 1 ? c.hi - p.x < 80 : p.x - c.lo < 80) m.way = -m.way;
    p.dir = m.way as 1 | -1;
    m.x = p.x;
    c.say('nope!', 1000);
  }
  const u = t / 1.3;
  if (u < 1) return (p.x = m.x + m.way * 150 * ease(u)), { pose: { pose: 'roll' }, rot: 360 * ease(u), origin: '50% 69%' };
  face(c);
  return t > 2.6 ? null : rest(c, { ear: true });
};
/** Frog: straight up. */
const leap: Move = (c) => {
  const { p, t } = c;
  if (once(c, 'go', true)) c.say('RIBBIT!', 1100);
  const u = t / 0.9;
  p.y = arc(u) * 120;
  return t > 1.8 ? null : { pose: { pose: u < 1 ? 'jump' : 'sit', eyes: 'open', mouth: u < 1 }, sx: u > 1 && u < 1.15 ? 1.2 : 1, sy: u > 1 && u < 1.15 ? 0.8 : 1 };
};
/** Capybara: has seen it all before. */
const unmoved = (words: string): Move => (c) => {
  if (c.t < 0.1) face(c);
  if (once(c, 'hm', c.t > 0.9)) c.say(words, 1500);
  return c.t > 3 ? null : { pose: { pose: 'sit', tail: 1, eyes: c.t > 0.5 && c.t < 0.9 ? 'blink' : 'open' } };
};
/** Cerberus: guards the underworld, so the ghost is an old friend. */
const oldFriend: Move = (c) => {
  const { t } = c;
  if (t < 0.1) face(c);
  if (once(c, 'w', t > 0.3)) c.say('woof! it’s you!', 1500), c.float('pet-heart', '♥');
  if (once(c, 'pat', t > 1.2)) c.answer('good boys', true);
  return t > 3 ? null : hop(c, t, 8);
};
/** Does a better one. */
const booBack = (words: string): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  if (once(c, 'b', t > 0.8)) c.poof(p.x, p.base), c.say(words, 1200);
  if (once(c, 'eep', t > 1.1)) c.answer('EEP!');
  const big = t > 0.8 ? 0.3 * Math.exp(-3 * (t - 0.8)) : 0;
  return t > 2.8 ? null : { pose: { pose: 'sit', tail: wag(c, 100), eyes: t > 1.3 ? 'happy' : 'open', mouth: t > 0.8 }, sx: 1 + big, sy: 1 + big };
};
/** Comes to look at the shiny thing. */
const admire = (words: string, color = '#ffd166'): Move => (c) => {
  const { p, t, mem: m } = c;
  if (!m.there) {
    const x = mid(c.from);
    m.side ||= mid(p) < x ? -1 : 1;
    if (p.info.move !== 'fly' && Math.abs(x - mid(p)) > 70) {
      const f = hurry(c, 'run', x + m.side * 62, 0.8);
      if (f) return f;
    }
    m.there = t + 0.001;
    c.say(words, 1600);
  }
  face(c);
  if (Math.random() < c.dt * 4) c.float('pet-spark', '✦', color);
  return t - m.there > 2.4 ? null : rest(c, { eyes: 'happy', mouth: true });
};
/** Jumps for joy, with a twist. */
const binky = (words: string): Move => (c) => {
  const { p, t } = c;
  if (once(c, 'go', true)) c.say(words, 1300);
  const i = Math.floor(t / 0.75);
  const u = (t % 0.75) / 0.75;
  if (i >= 3) return (p.y = 0), t > 2.9 ? null : rest(c, { eyes: 'happy' });
  p.y = arc(u / 0.8) * 38;
  if (once(c, `s${i}`, u > 0.4)) c.float('pet-spark', '✦', ['#ff9ecb', '#b69bff', '#8ed4ff'][i]);
  return { pose: { pose: p.y > 3 ? 'jump' : 'sit', eyes: 'happy' }, rot: p.y > 3 ? Math.sin(u * 8) * 22 * (i % 2 ? -1 : 1) : 0 };
};

// ── The otter, bat, baku and mimic ──
/** Baku: gets a trunkful of smoke. */
const sneeze: Move = (c) => {
  const { p, t, mem: m } = c;
  if (t < 0.1) face(c);
  if (c.on() || t > 2) m.in ||= t;
  const s = m.in ? t - m.in : -1;
  if (s < 0) return t > 4 ? null : rest(c, { ear: true });
  const BLOW = 1.5;
  if (once(c, 'ah', s > 0.5)) c.say('ah… ahh…', 950);
  if (once(c, 'choo', s > BLOW)) {
    c.say('CHOO!!', 1200);
    const [x, y] = trunk(p);
    for (let i = 0; i < 4; i++) c.kick(x, y, i % 2 ? '#c3c9d0' : '#9aa3ad');
    m.x = p.x;
  }
  if (s > BLOW) {
    const u = clamp((s - BLOW) / 0.35, 0, 1);
    p.x = clamp(m.x - p.dir * 26 * ease(u), c.lo, c.hi); // (knocked back by it)
    p.y = arc(u) * 12;
    return s > BLOW + 1.8 ? null : { pose: { pose: 'sit', fire: u < 1, eyes: u < 1 ? 'blink' : 'open', mouth: u < 1 }, sx: 1 - 0.1 * arc(u) };
  }
  return { pose: { pose: 'sit', fire: true, eyes: s > 0.5 ? 'blink' : 'open' }, rot: -10 * ease((s - 0.5) / 0.9), sx: 1 + 0.14 * ease(s / BLOW), sy: 1 + 0.06 * ease(s / BLOW) };
};
/** Mimic: just a chest. Nothing to burn here. */
const shut: Move = (c) => {
  const { t, mem: m } = c;
  if (once(c, 'clap', true)) c.say('*SLAM*', 800), c.kick(mid(c.p), c.p.base + 4, '');
  if (c.on()) m.lit = t;
  const safe = t - (m.lit ?? 0);
  if (safe > 1.6 && t > 2.4) m.out ||= t;
  if (once(c, 'phew', !!m.out)) c.say('…safe?', 1200);
  if (m.out) return t - m.out > 1.4 ? null : { pose: { pose: 'sit', ear: t - m.out < 0.7, eyes: 'open' } };
  return { pose: { pose: 'chest', step: safe > 0.9 && t > 1.7 ? 1 : 0 }, sx: t < 0.14 ? 1.1 : 1, sy: t < 0.14 ? 0.88 : 1 };
};
/** Baku: it looks like a bad dream, so… */
const mistake = (reply: string): Move => (c) => {
  const { t } = c;
  if (t < 0.1) face(c);
  if (once(c, 'yum', t > 0.4)) c.say('a nightmare! yum', 1200);
  const pull = t > 0.9 && t < 2;
  if (pull && Math.random() < c.dt * 14) c.kick(trunk(c.p)[0] + c.p.dir * 18, trunk(c.p)[1], '#cbd5ee');
  if (once(c, 'hey', t > 1.5)) c.answer(reply);
  if (once(c, 'oh', t > 2.2)) c.say('oh. sorry.', 1200);
  return t > 3.6 ? null : { pose: { pose: 'sit', fire: pull, eyes: t > 2.2 ? 'blink' : 'open' }, sx: pull ? 1 + 0.05 * Math.sin(t * 34) : 1 };
};
/** Otter: there goes its pebble. */
const fumble: Move = (c) => {
  const { p, t } = c;
  if (once(c, 'go', true)) face(c), c.say('EEK!', 900);
  p.y = t < 0.5 ? arc(t / 0.5) * 34 : 0;
  const u = clamp(t / 0.9, 0, 1);
  const x = mid(p) - p.dir * 30 * u;
  if (t < 2.2) c.prop('rock', 'pebble', x, p.base + (u < 0.65 ? 20 * (1 - (u / 0.65) ** 2) + arc(u / 0.65) * 44 : arc((u - 0.65) / 0.35) * 8), { rot: t < 0.9 ? t * 500 : 0 });
  else if (once(c, 'mine', true)) c.drop('rock'), c.say('…my pebble', 1200);
  return t > 3.4 ? null : { pose: { pose: p.y > 3 ? 'jump' : 'sit', eyes: t > 2.2 ? 'happy' : 'open', mouth: t < 0.8 }, rot: t > 1.7 && t < 2.2 ? -24 * arc((t - 1.7) / 0.5) : 0, origin: '50% 92%' };
};
/** Heard something. */
const perk = (words: string): Move => (c) => {
  const { t } = c;
  if (t < 0.1) face(c);
  if (once(c, 'q', t > 0.6)) c.say(words, 1500);
  const tilt = Math.floor(t / 0.7) % 2 ? 11 : -11;
  return t > 2.8 ? null : { ...rest(c, { ear: true, eyes: 'open', tail: 1 }), rot: flies(c) ? 0 : t > 0.4 ? tilt * ease(((t - 0.4) % 0.7) / 0.2) : 0, origin: '50% 92%' };
};
/** Red panda: gets up on its hind legs with its arms in the air, which is what they do when something big comes along. */
const standUp = (words: string): Move => (c) => {
  const { t } = c;
  face(c);
  if (once(c, 'w', t > 0.35)) c.say(words, 1600);
  const up = t > 0.3 && t < 2.7;
  return t > 3.2 ? null : up ? { pose: { pose: 'stand', tail: wag(c, 240), eyes: 'open', mouth: t < 1.8 }, sy: 1 + 0.05 * ease((t - 0.3) / 0.2) + 0.015 * Math.sin(t * 9) } : rest(c, { ear: true });
};
/** Raccoon: hopes it'll go away if it's fed. It doesn't work like that. */
const feed = (offer: string, after: string): Move => (c) => {
  const { p, t } = c;
  const THROW = 1, EAT = 1.7;
  face(c);
  if (once(c, 'o', t > 0.3)) c.say(offer, 1400);
  const [x0, y0] = at(p, 25, 10);
  if (t < EAT) {
    const u = clamp((t - THROW) / (EAT - THROW), 0, 1);
    const [x1, y1] = maw(c.from);
    const k = ease(t / 0.25) * (u > 0.85 ? 0.6 : 1);
    c.prop('food', 'marshmallow', lerp(x0, x1, u), lerp(y0, y1 - 6, u) + arc(u) * 30, { rot: u * 400, sx: k, sy: k });
  } else if (once(c, 'fed', true)) c.drop('food'), c.racket();
  if (once(c, 'oh', t > EAT + 0.9)) c.say(after, 1500);
  return t > EAT + 2.4 ? null : t < THROW || t > THROW + 0.3 ? rest(c, { mouth: t > EAT + 0.9 }) : { pose: { pose: 'sit', eyes: 'happy', mouth: true }, rot: -10 * arc((t - THROW) / 0.3), origin: '50% 92%' };
};
/** Frog: if it can't hear me, it can't eat me. */
const flat: Move = (c) => {
  const { t } = c;
  if (t < 0.1) face(c);
  if (once(c, 'sh', t > 0.3)) c.say('…', 1800);
  const k = ease(t / 0.15) * (1 - ease((t - 2.4) / 0.2));
  if (once(c, 'ok', t > 2.6)) c.say('phew', 900);
  return t > 3.4 ? null : { pose: { pose: 'sit', eyes: t % 1.3 < 0.12 ? 'blink' : 'open' }, sx: 1 + 0.24 * k, sy: 1 - 0.42 * k };
};
/** What's in the chest? It leans in for a look… */
const peek = (words: string, shriek: string): Move => (c) => {
  const { p, t, mem: m } = c;
  if (!m.there) {
    const x = mid(c.from);
    m.side ||= mid(p) < x ? -1 : 1;
    if (m.side === 1 ? x + 60 + W / 2 > c.hi + W : x - 60 - W / 2 < c.lo) m.side = -m.side;
    const f = hurry(c, 'run', x + m.side * (54 + c.n * 40), 1);
    if (f) return f;
    m.there = t + 0.001;
    c.say(words, 1500);
  }
  if (!m.bitten) face(c);
  const s = t - m.there;
  const SNAP = 1.7 + c.n * 0.15;
  if (s < SNAP) return { pose: { pose: 'sit', tail: wag(c, 90), eyes: 'open', ear: s > 0.9 }, rot: 16 * ease((s - 0.5) / 0.6), origin: '50% 92%' };
  if (once(c, 'snap', true)) {
    c.spring();
    c.say(shriek, 1200);
    m.x = p.x;
    m.bitten = t;
  }
  // …and is off backwards a good deal faster.
  const u = clamp((s - SNAP) / 0.5, 0, 1);
  p.x = clamp(m.x + m.side * 70 * ease(u), c.lo, c.hi);
  p.y = arc(u) * 44;
  if (once(c, 'never', s > SNAP + 1.5)) c.say('not again…', 1100);
  return s > SNAP + 2.6 ? null : { pose: { pose: u < 1 ? 'jump' : 'sit', tail: 1, eyes: s < SNAP + 1.2 ? 'open' : 'blink', mouth: u < 1 }, sx: 1 + (u >= 1 && s < SNAP + 1.2 ? Math.sin(t * 60) * 0.03 : 0) };
};
/** Ghost: it knows what that thing eats. */
const shoo: Move = (c) => {
  const { p, t, mem: m } = c;
  if (once(c, 'go', true)) (m.way = mid(p) >= mid(c.from) ? 1 : -1), c.say('i’m NOT a dream!', 1600);
  if (t < 1.8) p.x = clamp(p.x + m.way * 120 * c.dt, c.lo, c.hi);
  p.dir = (t < 1.8 ? m.way : -m.way) as 1 | -1;
  return t > 2.8 ? null : { pose: { pose: 'walk', step: Math.floor(t * 10) % 4, eyes: 'open', mouth: t < 1.6 }, bob: Math.sin(t * 9) * 3 };
};
/** Baku's own habit: nibbles the z's off somebody asleep (`from`), and leaves them a better dream. */
export const NIBBLE: Reaction = {
  does: 'nibbles the z’s',
  move: (c) => {
    const { p, t, mem: m } = c;
    const x = mid(c.from);
    if (!m.there) {
      m.side ||= mid(p) < x ? 1 : -1;
      if (m.side === 1 ? x - 62 - W / 2 < c.lo : x + 62 - W / 2 > c.hi) m.side = -m.side;
      const f = go(c, x - m.side * 62 - W / 2, 44); // (on tiptoe)
      if (!c.on()) return c.say('aw, awake', 1200), null;
      if (f) return f;
      m.there = t + 0.001;
      c.say('ooh, a dream', 1200);
    }
    p.y = 0;
    p.dir = m.side as 1 | -1;
    const s = t - m.there;
    const START = 0.9, EACH = 0.8, N = 3;
    const end = START + N * EACH + 0.3;
    const [tx, ty] = trunk(p);
    if (s < end && once(c, `shh${Math.floor(s)}`, true)) c.mumble('');
    for (let i = 0; i < N; i++) {
      const u = (s - START - i * EACH) / 1.0;
      if (u <= 0) continue;
      if (u >= 1) {
        if (once(c, `nom${i}`, true)) c.drop(`z${i}`), c.say('*nom*', 500), c.kick(tx, ty, '#efe6ff');
        continue;
      }
      const v = ease(u);
      c.prop(`z${i}`, 'zed', lerp(x, tx, v) + Math.sin(u * 9) * 5, lerp(c.from.base + 34, ty - 6, v) + arc(u) * 26, { sx: 1.1 - 0.7 * v, sy: 1.1 - 0.7 * v, rot: Math.sin(u * 7) * 16, opacity: clamp(u / 0.15, 0, 1) });
    }
    if (s < START - 0.2) return { pose: { pose: 'sit', tail: wag(c, 200), eyes: 'open', ear: true } };
    if (s < end) return { pose: { pose: 'sit', tail: 1, eyes: 'open', fire: true }, sx: 1 + 0.03 * Math.sin(t * 22) };
    if (once(c, 'sweet', true)) c.mumble('♥ zz'), c.say('delicious', 1500), c.float('pet-heart', '♥');
    return s > end + 2 ? null : { pose: { pose: 'sit', tail: wag(c), eyes: 'happy', mouth: true } };
  },
};

/** The table: power → who → what they do. Anyone not listed just carries on (or says "ooh!"). */
export const REACTS: Record<Power, Partial<Record<PetKind, Reaction>>> = {
  /** Dragon: breathing fire, or setting the ground alight in a swoop. */
  fire: {
    cerberus: { does: 'runs into the fire, eats it, and breathes some back', move: feast, range: 520, wakes: true },
    phoenix: { does: 'bathes in the flames', move: bathe, range: 420 },
    raccoon: { does: 'toasts a marshmallow', move: toast, range: 260 },
    kitsune: { does: 'answers with blue fox fire', move: answerFire, range: 300 },
    redpanda: { does: 'warms its paws', move: bask('toasty paws', 'stand', 66), range: 190 },
    cat: { does: 'comes to sit in the warmth', move: bask('mrrr… warm'), range: 190 },
    capybara: { does: 'doesn’t move. It’s warm', move: bask('…warm.', 'sit', 0), range: 120 },
    ghost: { does: 'floats into it; it only tickles', move: tickle, range: 260 },
    axolotl: { does: 'puts it out with bubbles', move: cool('bubble', 'blub blub!'), range: 190 },
    otter: { does: 'splashes water on it', move: cool('splash', 'splish splash!'), range: 190 },
    bakunawa: { does: 'spits seawater at it', move: cool('splash', 'pssshhh!'), range: 190 },
    xiuhcoatl: { does: 'comes to lie beside it, like home', move: bask('mm, home fires'), range: 260 },
    raiju: { does: 'is gone in a flash', move: dodge('zip!') },
    wendigo: { does: 'backs away before it melts', move: dodge('too warm!') },
    baku: { does: 'breathes in the smoke. Achoo!', move: sneeze, range: 190 },
    mimic: { does: 'slams shut until it’s over', move: shut, range: 150 },
    dog: { does: 'jumps clear and runs', move: dodge('hot hot!') },
    fox: { does: 'jumps clear and runs', move: dodge('my tail!') },
    bunny: { does: 'jumps clear and runs', move: dodge('eep!') },
    frog: { does: 'jumps clear and runs', move: dodge('too dry!') },
    duck: { does: 'jumps clear and runs', move: dodge('QUACK!') },
    unicorn: { does: 'jumps clear and runs', move: dodge('my mane!') },
    panda: { does: 'rolls out of the way', move: dodge('my bamboo!') },
    penguin: { does: 'slides away on its belly', move: dodge('I’ll melt!') },
  },
  /** Kitsune: its ring of blue flames. */
  foxfire: {
    dragon: { does: 'puffs a little red flame back', move: puff('rawr~ mine’s red'), range: 300 },
    bakunawa: { does: 'swims round and round them', move: dance('little moons!'), range: 300 },
    xiuhcoatl: { does: 'has never seen fire so cold', move: admire('such cold little fires', '#7fd6ff') },
    raiju: { does: 'bats at a stray flame', move: swat('wisp') },
    cerberus: { does: 'all three heads bark at the flames', move: bark },
    ghost: { does: 'dances round with them', move: dance('friends!'), range: 300 },
    bat: { does: 'circles them. It likes a light', move: dance('ooh, lights!'), range: 300 },
    cat: { does: 'bats at a stray flame', move: swat('wisp') },
    frog: { does: 'eats one. Regrets it', move: snap('wisp') },
  },
  /** Phoenix: burning to ash and rising again. */
  rebirth: {
    cerberus: { does: 'guards the ashes', move: vigil('…stay.', 'WOOF!') },
    dog: { does: 'worries, then cheers', move: vigil('oh no…', 'you’re back!') },
    bunny: { does: 'worries, then cheers', move: vigil('oh no…', 'yay!') },
    otter: { does: 'worries, then cheers', move: vigil('oh no…', 'eek eek!!') },
    penguin: { does: 'worries, then cheers', move: vigil('…gone?', 'phew!') },
    raccoon: { does: 'toasts a marshmallow', move: toast },
    cat: { does: 'comes to sit in the warmth', move: bask('mrrr… warm') },
    xiuhcoatl: { does: 'waits: it knows how suns work', move: vigil('…patience.', 'a new sun!') },
    ghost: { does: 'hopes for a new friend', move: company, range: 260 },
  },
  /** Cerberus: split into three wolves. */
  howl: {
    dog: { does: 'howls along', move: join('awooo!'), range: 420 },
    fox: { does: 'howls along', move: join('yip yip yooo!'), range: 420 },
    kitsune: { does: 'howls along', move: join('kon-kooon!'), range: 420 },
    owl: { does: 'hoots along', move: join('hoo-hoooo!'), range: 420 },
    duck: { does: 'quacks along', move: join('quaaaack!'), range: 420 },
    bat: { does: 'takes the very high part', move: join('eeeeeeeee!'), range: 420 },
    mimic: { does: 'claps its lid in time', move: join('clack clack clack!'), range: 420 },
    raiju: { does: 'rumbles along', move: join('krrr-KOOOM!'), range: 420 },
    wendigo: { does: 'moans like the wind', move: join('hoooooooo…'), range: 420 },
    ghost: { does: 'sings the spooky part', move: join('oooOOOooo'), range: 420 },
    cat: { does: 'puffs up and hisses', move: bristle },
    bunny: { does: 'runs for it', move: dodge('wolves!!') },
  },
  /** Ghost: sneaking up on somebody. */
  boo: {
    cerberus: { does: 'is delighted: they’re old friends', move: oldFriend },
    capybara: { does: 'isn’t scared at all', move: unmoved('…hi.') },
    wendigo: { does: 'isn’t scared at all', move: unmoved('…boo.') },
    raiju: { does: 'shocks it right back', move: booBack('BZZZT!!') },
    kitsune: { does: 'spooks it right back', move: booBack('BOO!!') },
    mimic: { does: 'throws its lid open: BLEH!', move: booBack('BLEHHH!!') },
    baku: { does: 'takes it for a bad dream, and tries to eat it', move: mistake('HEY!! let go!') },
    otter: { does: 'jumps, and drops its pebble', move: fumble },
    cat: { does: 'puffs up and hisses', move: bristle },
    penguin: { does: 'faints', move: faint },
    panda: { does: 'rolls away', move: rollOff },
    frog: { does: 'leaps sky-high', move: leap },
  },
  /** Unicorn: its horn glowing. */
  horn: {
    bunny: { does: 'leaps for joy', move: binky('wheee!') },
    raccoon: { does: 'runs up for a look', move: admire('ooh, shiny!') },
    mimic: { does: 'wants it inside', move: admire('shiny… in you go?') },
    otter: { does: 'comes to look', move: admire('ooh, like a pearl!') },
    dragon: { does: 'wants it for its hoard', move: admire('…treasure?'), range: 260 },
    bakunawa: { does: 'wonders if that’s a very small moon', move: admire('…a tiny moon?', '#ffe9a8'), range: 260 },
    bird: { does: 'sings to it', move: admire('♪ tweet tweet ♪', '#8ed4ff'), range: 260 },
  },
  /** Axolotl: blowing bubbles. */
  bubbles: {
    cat: { does: 'bats them away', move: swat('bubble') },
    dog: { does: 'leaps up and pops them', move: pop() },
    raiju: { does: 'zaps them', move: pop() },
    bakunawa: { does: 'swims along with them', move: dance('just like home'), range: 260 },
    frog: { does: 'eats one and gets the hiccups', move: snap('bubble') },
    capybara: { does: 'lets one sit on its nose', move: balance(26, 11, '…pop.') },
    otter: { does: 'leaps up and pops them', move: pop() },
    baku: { does: 'catches one on its trunk', move: balance(BAKU_TRUNK[0], BAKU_TRUNK[1] - 1, 'pfff!', { fire: true }) },
    penguin: { does: 'balances one on its head', move: balance(17, 7, 'aw!') },
  },
  /** Bat: calling out in the dark. */
  echo: {
    dog: { does: 'tilts its head: it can hear that', move: perk('…what was that?') },
    cat: { does: 'pricks up its ears', move: perk('mrr?') },
    bunny: { does: 'listens hard', move: perk('!') },
    raiju: { does: 'thinks it heard thunder', move: perk('…thunder?') },
    owl: { does: 'answers', move: perk('hoo’s there?'), range: 260 },
    frog: { does: 'lies very flat', move: flat },
  },
  /** Otter: on its back, juggling its pebble. */
  juggle: {
    penguin: { does: 'has never seen a better pebble', move: admire('ooh, what a pebble!', '#b4bcc6') },
    dog: { does: 'waits for it to be thrown', move: admire('throw it! throw it!') },
    cat: { does: 'bats it away', move: swat('pebble') },
    axolotl: { does: 'claps', move: admire('again! again!', '#a5e6ff') },
  },
  /** Mimic: pretending to be a treasure chest. */
  chest: {
    raccoon: { does: 'looks inside. Regrets it', move: peek('jackpot!!', 'EEEK!'), range: 320 },
    otter: { does: 'tries to crack it open. Regrets it', move: peek('a giant clam?', 'EEK EEK!'), range: 260 },
    dog: { does: 'has a sniff. Regrets it', move: peek('*sniff sniff*', 'YIPE!'), range: 260 },
    raiju: { does: 'pokes its nose in. Regrets it', move: peek('what’s in here?', 'ZAP!!'), range: 260 },
    dragon: { does: 'adds it to its hoard', move: admire('mine. all mine.'), range: 300 },
  },
  /** Baku: nibbling the z's off someone asleep. */
  dream: {
    ghost: { does: 'keeps well away: it’s no dream', move: shoo, range: 260 },
  },
  /** Raiju: calling the lightning down. */
  thunder: {
    cat: { does: 'puffs up and hisses', move: bristle, range: 300 },
    bunny: { does: 'bolts', move: dodge('eep! thunder!'), range: 260 },
    dog: { does: 'lies flat until it’s passed', move: flat, range: 360 },
    penguin: { does: 'faints', move: faint, range: 260 },
    mimic: { does: 'slams shut until it’s over', move: shut, range: 260 },
    frog: { does: 'sings for rain', move: join('ribbit! rain! ribbit!'), range: 360 },
    duck: { does: 'sings for rain', move: join('quack! rain! quack!'), range: 360 },
    ghost: { does: 'couldn’t ask for better weather', move: join('mwoo-ha-haaa'), range: 360 },
    dragon: { does: 'is impressed, and dragons rarely are', move: admire('…not bad.', '#ffe14d'), range: 300 },
    bakunawa: { does: 'dances: a storm means rain', move: dance('a storm! a storm!'), range: 360 },
    cerberus: { does: 'all three heads bark at the sky', move: bark, range: 300 },
    wendigo: { does: 'doesn’t so much as blink', move: unmoved('…loud.'), range: 260 },
  },
  /** Bakunawa: the moon's gone. In the old stories, you make a racket until it spits it out. */
  moon: {
    raccoon: { does: 'bangs a pot until it gives it back', move: clang, range: 460 },
    dog: { does: 'barks until it gives it back', move: demand('WOOF! drop it!'), range: 460 },
    cat: { does: 'yowls until it gives it back', move: demand('MRROWW!!'), range: 460 },
    owl: { does: 'wants its moon back', move: demand('HOO! that’s mine!'), range: 460 },
    bat: { does: 'wants its moon back', move: demand('EEP! my light!'), range: 460 },
    duck: { does: 'quacks until it gives it back', move: demand('QUACK QUACK!'), range: 460 },
    kitsune: { does: 'wants its moon back', move: demand('KON! give it back!'), range: 460 },
    cerberus: { does: 'howls: what is it meant to howl at now?', move: demand('AWOO! hey!!'), range: 460 },
    mimic: { does: 'claps its lid until it gives it back', move: demand('CLACK CLACK!'), range: 460 },
    bunny: { does: 'is beside itself: the moon rabbit lives up there', move: demand('our cousin’s in there!'), range: 460 },
    raiju: { does: 'thunders until it gives it back', move: demand('KRA-KOOM!'), range: 460 },
    otter: { does: 'has never seen such a pearl', move: admire('the biggest pearl EVER', '#ffe9a8'), range: 260 },
    wendigo: { does: 'likes it better dark', move: unmoved('…leave it.'), range: 260 },
  },
  /** Xiuhcoatl: coiled up, blazing like a little sun. */
  sunfire: {
    cat: { does: 'comes to sit in the warmth', move: bask('mrrr… sunbeam'), range: 300 },
    dog: { does: 'comes to lie in the sun', move: bask('so warm!'), range: 260 },
    bunny: { does: 'comes to sit in the warmth', move: bask('cosy!'), range: 260 },
    redpanda: { does: 'warms its paws', move: bask('toasty paws', 'stand', 66), range: 260 },
    capybara: { does: 'doesn’t move. It’s warm', move: bask('…warm.', 'sit', 0), range: 190 },
    frog: { does: 'warms up its legs', move: bask('ribbit… sun'), range: 260 },
    raccoon: { does: 'toasts a marshmallow', move: toast, range: 260 },
    phoenix: { does: 'dances round it', move: dance('little sun!'), range: 360 },
    bird: { does: 'thinks it’s morning', move: join('♪ good morning! ♪'), range: 360 },
    owl: { does: 'thinks it’s morning, and isn’t pleased', move: perk('…morning? already?'), range: 300 },
    dragon: { does: 'puffs a little flame to match', move: puff('rawr~ same!'), range: 300 },
    axolotl: { does: 'blows bubbles to cool down', move: cool('bubble', 'blub! too hot!'), range: 190 },
    penguin: { does: 'slides off to find some shade', move: dodge('I’ll melt!') },
    wendigo: { does: 'starts dripping, and backs away', move: dodge('drip… drip…') },
  },
  /** Wendigo: shooting up after a meal, hungrier than ever. */
  grow: {
    raccoon: { does: 'tosses it a snack, which doesn’t help', move: feed('h-here, a snack?', '…it’s STILL hungry?'), range: 300 },
    redpanda: { does: 'stands up tall with its arms in the air, to look just as big', move: standUp('I’M big too!'), range: 300 },
    cerberus: { does: 'all three heads bark up at it', move: bark, range: 300 },
    baku: { does: 'takes it for a nightmare, and tries to eat it', move: mistake('…no. I eat.'), range: 190 },
    dragon: { does: 'puffs a flame to show it who’s bigger', move: puff('still bigger. rawr'), range: 300 },
    xiuhcoatl: { does: 'puffs a flame to keep it back', move: puff('tsss! stay back!'), range: 260 },
    bird: { does: 'takes its antlers for a tree', move: admire('♪ a tree! ♪', '#8ed4ff'), range: 320 },
    owl: { does: 'has to look up, for once', move: perk('hoo… how tall?'), range: 300 },
    kitsune: { does: 'knows a good trick when it sees one', move: admire('ooh, good trick!'), range: 260 },
    ghost: { does: 'is a big fan', move: admire('ooOOh, spooky!', '#cfeefa'), range: 300 },
    capybara: { does: 'isn’t bothered', move: unmoved('…you’ve grown.'), range: 260 },
    cat: { does: 'puffs up to look bigger too', move: bristle, range: 260 },
    otter: { does: 'jumps, and drops its pebble', move: fumble, range: 260 },
    mimic: { does: 'slams shut until it’s over', move: shut, range: 190 },
    penguin: { does: 'faints', move: faint, range: 260 },
    panda: { does: 'rolls away', move: rollOff, range: 260 },
    frog: { does: 'lies very flat', move: flat, range: 260 },
    dog: { does: 'runs for it', move: dodge('too tall!!'), range: 260 },
    fox: { does: 'runs for it', move: dodge('yip! eep!'), range: 260 },
    bunny: { does: 'runs for it', move: dodge('don’t eat me!'), range: 260 },
    duck: { does: 'runs for it', move: dodge('QUACK! a giant!'), range: 260 },
  },
};
/** Each power in words, and whose it is. */
export const POWERS: Record<Power, { who: PetKind; what: string }> = {
  fire: { who: 'dragon', what: 'breathes fire' },
  foxfire: { who: 'kitsune', what: 'lights its fox fire' },
  rebirth: { who: 'phoenix', what: 'burns up and is reborn' },
  howl: { who: 'cerberus', what: 'splits into three wolves' },
  boo: { who: 'ghost', what: 'sneaks up and says boo' },
  horn: { who: 'unicorn', what: 'makes its horn glow' },
  bubbles: { who: 'axolotl', what: 'blows bubbles' },
  echo: { who: 'bat', what: 'calls out in the dark' },
  juggle: { who: 'otter', what: 'juggles its pebble' },
  chest: { who: 'mimic', what: 'poses as a treasure chest' },
  dream: { who: 'baku', what: 'nibbles on a dream' },
  thunder: { who: 'raiju', what: 'calls down the lightning' },
  moon: { who: 'bakunawa', what: 'swallows the moon' },
  sunfire: { who: 'xiuhcoatl', what: 'blazes like a little sun' },
  grow: { who: 'wendigo', what: 'eats a node and grows' },
};
/** How near you have to be to notice, unless it says otherwise (px). */
export const NEAR = 190;
