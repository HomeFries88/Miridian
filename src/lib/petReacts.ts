/**
 * Who does what when somebody near them uses a power. REACTS is the whole table: add a line to it to
 * give a pet a new reaction. Each one is a short move, run like the special moves in petActs (a function
 * called once a frame that says how to draw the pet, and returns null when it's finished).
 * A reaction never sets off another one, so two pets can't keep each other going for ever.
 */
import { ART_H, ART_W, type PetKind, type Pose } from './petArt';
import { SCALE, arc, at, clamp, ease, go, hop, once, wag, type Actor, type Frame, type Stage } from './petActs';
import type { PropName } from './petProps';

const W = ART_W * SCALE;
const H = ART_H * SCALE;

export type Power = 'fire' | 'foxfire' | 'rebirth' | 'howl' | 'boo' | 'horn' | 'bubbles';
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
  /** Breathe some fire of its own from (x, y); `out` and `gone` say how far each end of it has got (0–1). */
  flame(x: number, y: number, dir: 1 | -1, size: number, tilt: number, out: number, gone: number): void;
  /** The window the other one is up on (its height, and where this one could stand on it), and getting onto it. */
  window(): { y: number; lo: number; hi: number } | null;
  mount(): void;
  /** Dragon: keeps breathing in until this one's ready. */
  hold(): void;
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
  /** Jumps up onto a window to get to it. (Otherwise, pets only notice what's about level with them.) */
  climbs?: boolean;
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
    const up = c.window();
    if (up && !m.there && p.base < up.y - 1) {
      // The dragon's up on a window: runs underneath, and jumps up to join it.
      m.to ||= clamp(x + c.from.dir * 22 - W / 2, up.lo, up.hi);
      const to = m.to;
      if (t < 3.5) c.hold();
      if (!m.jump) {
        const f = Math.abs(to - p.x) > 24 ? hurry(c, 'run', to + W / 2 - Math.sign(to - p.x) * 20, 0.5) : null;
        if (f) return f;
        m.jump = t;
        m.x = p.x;
      }
      const u = (t - m.jump) / (0.35 + Math.sqrt(up.y) / 36);
      if (u < 1) {
        p.x = lerp(m.x, to, u);
        p.y = up.y * Math.sin((u * Math.PI) / 2) + arc(u) * Math.max(22, up.y * 0.17);
        p.dir = to >= m.x ? 1 : -1;
        return { pose: { pose: 'jump', eyes: 'happy', mouth: true }, sx: 0.95, sy: 1.07 };
      }
      p.x = to;
      c.mount();
      m.there = t;
    } else if (m.jump && !up) return null; // (the window went away)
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
    c.flame(x, y, p.dir, 0.85, -16, ease(b / 0.25), ease((b - 0.6) / 0.4));
    return { pose: { pose: 'sit', tail: wag(c, 60), eyes: 'open', mouth: b < 0.75 }, sx: 1.12 - 0.12 * b, sy: 1.07 - 0.07 * b };
  }
  c.drop('flame');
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
/** Axolotl: blows bubbles at it until it's out. */
const cool: Move = (c) => {
  const { p, t } = c;
  face(c);
  const [x, y] = c.spot();
  const [mx, my] = at(p, 27, 14);
  if (once(c, 'blub', true)) c.say('blub blub!', 1500);
  for (let i = 0; i < 4; i++) {
    const u = (t - 0.3 - i * 0.4) / 0.8;
    if (u < 0 || u > 1) {
      if (u > 1 && once(c, `p${i}`, true)) c.drop(`b${i}`), c.kick(x, y, '#c9f1ff');
      continue;
    }
    c.prop(`b${i}`, 'bubble', lerp(mx, x, u), lerp(my, y, u) + arc(u) * 24);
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
const COLOR: Partial<Record<PropName, string>> = { bubble: '#c9f1ff', wisp: '#7fd6ff' };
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
const pop: Move = (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const i = Math.floor(t / 1.3);
  if (i >= 2) return (c.drop('bit'), (p.y = 0), t > 3.4) ? null : rest(c, { eyes: 'happy', mouth: true });
  const u = t - i * 1.3;
  const x = mid(p) + p.dir * 20;
  if (u < 1) c.prop('bit', 'bubble', ...float(c, u, x, 78));
  if (once(c, `pop${i}`, u >= 1)) c.drop('bit'), c.kick(x, 84, '#c9f1ff'), c.say(i ? 'got it!' : '*pop*', 800);
  p.y = u > 0.8 ? arc((u - 0.8) / 0.45) * 36 : 0;
  return { pose: { pose: p.y > 2 ? 'jump' : 'sit', tail: wag(c, 80), eyes: 'happy', mouth: true } };
};
/** One settles on its head… and it doesn't move a muscle. */
const balance = (cx: number, cy: number, words: string): Move => (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const [x, y] = at(p, cx, cy);
  if (t < 1.3) c.prop('bit', 'bubble', ...float(c, t / 1.3, x, y));
  else if (t < 3) c.prop('bit', 'bubble', x, y, { sy: 1 + 0.06 * Math.sin(t * 9) });
  else if (once(c, 'pop', true)) c.drop('bit'), c.kick(x, y + 6, '#c9f1ff'), c.say(words, 1100);
  return t > 4 ? null : rest(c, { eyes: t > 3 && t < 3.3 ? 'blink' : 'open', tail: 1 });
};
/** Dragon: a little puff back. */
const puff: Move = (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  const b = (t - 0.8) / 1;
  if (b > 0 && b < 1) {
    if (once(c, 'r', true)) c.say('rawr~ mine’s red', 1600);
    const [x, y] = at(p, p.y > 3 ? 30 : 28, 7);
    c.flame(x, y, p.dir, 0.55, 0, ease(b / 0.3), ease((b - 0.55) / 0.45));
  } else c.drop('flame');
  return t > 2.8 ? null : rest(c, { mouth: b > 0 && b < 0.7, fire: t > 0.3 && b < 0.7 });
};
/** Ghost: thinks the flames are little spirits, and dances round with them. */
const dance: Move = (c) => {
  const { p, t } = c;
  const a = t * 2.6;
  drift(c, mid(c.from) + Math.cos(a) * 62, c.from.base + 44 + Math.sin(a) * 14);
  p.dir = Math.sin(a) > 0 ? -1 : 1;
  if (once(c, 'hi', t > 0.5)) c.say('friends!', 1500);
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
/** Kitsune: does a better one. */
const booBack: Move = (c) => {
  const { p, t } = c;
  if (t < 0.1) face(c);
  if (once(c, 'b', t > 0.8)) c.poof(p.x, p.base), c.say('BOO!!', 1200);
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
const binky: Move = (c) => {
  const { p, t } = c;
  if (once(c, 'go', true)) c.say('wheee!', 1300);
  const i = Math.floor(t / 0.75);
  const u = (t % 0.75) / 0.75;
  if (i >= 3) return (p.y = 0), t > 2.9 ? null : rest(c, { eyes: 'happy' });
  p.y = arc(u / 0.8) * 38;
  if (once(c, `s${i}`, u > 0.4)) c.float('pet-spark', '✦', ['#ff9ecb', '#b69bff', '#8ed4ff'][i]);
  return { pose: { pose: p.y > 3 ? 'jump' : 'sit', eyes: 'happy' }, rot: p.y > 3 ? Math.sin(u * 8) * 22 * (i % 2 ? -1 : 1) : 0 };
};

/** The table: power → who → what they do. Anyone not listed just carries on (or says "ooh!"). */
export const REACTS: Record<Power, Partial<Record<PetKind, Reaction>>> = {
  /** Dragon: breathing fire, or setting the ground alight in a swoop. */
  fire: {
    cerberus: { does: 'runs into the fire, eats it, and breathes some back', move: feast, range: 520, wakes: true, climbs: true },
    phoenix: { does: 'bathes in the flames', move: bathe, range: 420 },
    raccoon: { does: 'toasts a marshmallow', move: toast, range: 260 },
    kitsune: { does: 'answers with blue fox fire', move: answerFire, range: 300 },
    redpanda: { does: 'warms its paws', move: bask('toasty paws', 'stand', 66), range: 190 },
    cat: { does: 'comes to sit in the warmth', move: bask('mrrr… warm'), range: 190 },
    capybara: { does: 'doesn’t move. It’s warm', move: bask('…warm.', 'sit', 0), range: 120 },
    ghost: { does: 'floats into it; it only tickles', move: tickle, range: 260 },
    axolotl: { does: 'puts it out with bubbles', move: cool, range: 190 },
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
    dragon: { does: 'puffs a little red flame back', move: puff, range: 300 },
    cerberus: { does: 'all three heads bark at the flames', move: bark },
    ghost: { does: 'dances round with them', move: dance, range: 300 },
    cat: { does: 'bats at a stray flame', move: swat('wisp') },
    frog: { does: 'eats one. Regrets it', move: snap('wisp') },
  },
  /** Phoenix: burning to ash and rising again. */
  rebirth: {
    cerberus: { does: 'guards the ashes', move: vigil('…stay.', 'WOOF!') },
    dog: { does: 'worries, then cheers', move: vigil('oh no…', 'you’re back!') },
    bunny: { does: 'worries, then cheers', move: vigil('oh no…', 'yay!') },
    penguin: { does: 'worries, then cheers', move: vigil('…gone?', 'phew!') },
    raccoon: { does: 'toasts a marshmallow', move: toast },
    cat: { does: 'comes to sit in the warmth', move: bask('mrrr… warm') },
    ghost: { does: 'hopes for a new friend', move: company, range: 260 },
  },
  /** Cerberus: split into three wolves. */
  howl: {
    dog: { does: 'howls along', move: join('awooo!'), range: 420 },
    fox: { does: 'howls along', move: join('yip yip yooo!'), range: 420 },
    kitsune: { does: 'howls along', move: join('kon-kooon!'), range: 420 },
    owl: { does: 'hoots along', move: join('hoo-hoooo!'), range: 420 },
    duck: { does: 'quacks along', move: join('quaaaack!'), range: 420 },
    ghost: { does: 'sings the spooky part', move: join('oooOOOooo'), range: 420 },
    cat: { does: 'puffs up and hisses', move: bristle },
    bunny: { does: 'runs for it', move: dodge('wolves!!') },
  },
  /** Ghost: sneaking up on somebody. */
  boo: {
    cerberus: { does: 'is delighted: they’re old friends', move: oldFriend },
    capybara: { does: 'isn’t scared at all', move: unmoved('…hi.') },
    kitsune: { does: 'spooks it right back', move: booBack },
    cat: { does: 'puffs up and hisses', move: bristle },
    penguin: { does: 'faints', move: faint },
    panda: { does: 'rolls away', move: rollOff },
    frog: { does: 'leaps sky-high', move: leap },
  },
  /** Unicorn: its horn glowing. */
  horn: {
    bunny: { does: 'leaps for joy', move: binky },
    raccoon: { does: 'runs up for a look', move: admire('ooh, shiny!') },
    dragon: { does: 'wants it for its hoard', move: admire('…treasure?'), range: 260 },
    bird: { does: 'sings to it', move: admire('♪ tweet tweet ♪', '#8ed4ff'), range: 260 },
  },
  /** Axolotl: blowing bubbles. */
  bubbles: {
    cat: { does: 'bats them away', move: swat('bubble') },
    dog: { does: 'leaps up and pops them', move: pop },
    frog: { does: 'eats one and gets the hiccups', move: snap('bubble') },
    capybara: { does: 'lets one sit on its nose', move: balance(26, 11, '…pop.') },
    penguin: { does: 'balances one on its head', move: balance(17, 7, 'aw!') },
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
};
/** How near you have to be to notice, unless it says otherwise (px). */
export const NEAR = 190;
