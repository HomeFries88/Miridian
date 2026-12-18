// Pixel-art pets, built from simple shapes on a small grid and outlined automatically.
// Every pose faces right; the pet is flipped to walk left. Original art for Miridian.
//
// A pose is put together from parts — which step of the walk, where the tail is, eyes
// open / blinking / happy (^ ^), an ear twitch, a happy open mouth — so the pets get
// many more frames than a fixed walk cycle. Each combination is drawn once and cached.

import { ANTLER, BACKS } from './petBacks';

export type PetKind =
  | 'cat'
  | 'dog'
  | 'fox'
  | 'dragon'
  | 'redpanda'
  | 'bunny'
  | 'capybara'
  | 'frog'
  | 'kitsune'
  | 'bird'
  | 'owl'
  | 'penguin'
  | 'phoenix'
  | 'unicorn'
  | 'ghost'
  | 'cerberus'
  | 'duck'
  | 'raccoon'
  | 'axolotl'
  | 'panda'
  | 'otter'
  | 'bat'
  | 'baku'
  | 'mimic'
  | 'bakunawa'
  | 'raiju'
  | 'xiuhcoatl'
  | 'wendigo';

export interface Pose {
  /** run: flat out (see GAITS). slide: the penguin's belly slide. roll: the panda in a ball. ash: what the phoenix is reborn from.
   *  glide: the dragon, swooping. stand: the red panda, up on its hind legs with its arms in the air. reach, tuck: the fox, front paws stretched out to tag something, and curled up mid-flip.
   *  rise: the dragon, climbing hard (step 0–7: a great stroke down, then its wings half folded on the way back up).
   *  float: the otter, on its back in the water, juggling a pebble (fire: paws free, up on odd steps). chest: the mimic, pretending (step 1: peeking out).
   *  climb: going up a wall, seen from behind (steps: see petBacks.ts). */
  pose: 'walk' | 'run' | 'sit' | 'sleep' | 'jump' | 'slide' | 'roll' | 'ash' | 'glide' | 'stand' | 'reach' | 'tuck' | 'rise' | 'float' | 'chest' | 'climb';
  /** Asleep: 1 while it's still settling down (see SETTLES).
   *  Run: which of the 6 frames of the stride. Walk: which of the 4 steps (the dragon: wing position, 0 up · 1 level · 2 down · 3 level). */
  step?: number;
  /** Tail position, 0–2. */
  tail?: number;
  eyes?: 'open' | 'blink' | 'happy';
  /** One ear perks up. */
  ear?: boolean;
  /** Happy open mouth (the dog sticks its tongue out). */
  mouth?: boolean;
  /**
   * Each creature's own extra. Dragon: a puff of fire. Kitsune: its spirit flames. Frog: tongue out.
   * Phoenix: embers. Unicorn: horn glowing. Raccoon / panda: a cookie / bamboo in its paws.
   * Cerberus: its right head blinks (asleep: keeps watch). Cat: a paw reaching out. Owl: glasses on, reading.
   * Baku: trunk up, breathing something in. Mimic: lid thrown wide open. Bakunawa: jaws open wide enough for a moon.
   * Raiju: charged up, its fur on end. Xiuhcoatl: ablaze. Wendigo: its jaws wide open.
   */
  fire?: boolean;
  /** What it's wearing for the season (see OUTFITS): drawn on its head, wherever its head is. */
  wear?: Season;
  /** Cerberus, split into three one-headed wolves: 1 carries the sword, 2 doesn't. */
  solo?: 1 | 2;
  /** Dragon, gliding: how far its neck is stretched out (0–1), and how steeply it points down (pixels down per pixel across). */
  neck?: number;
  down?: number;
  /** Kitsune: how many tails it has grown (3–9). */
  tails?: number;
  /** Axolotl: how much of its tail has grown back (0–1; left out: all of it).
   *  Bakunawa: where the moon it swallowed is (1 in its neck – 0 in its belly; left out: it hasn't). */
  grow?: number;
  /** Wendigo: how much it has grown with what it's eaten today (0: not at all; 1: to about twice its height, sitting; see buildOf). It shoots up far more than it fills out, so it's as gaunt as ever. */
  tall?: number;
  /** Wendigo: where it reaches out to with its near hand, standing still (step 0) or crouched (pixels). */
  hand?: [number, number];
}

export const ART_W = 32;
export const ART_H = 24;
/** The row the feet stand on. */
const GROUND = 22;

type Grid = (string | null)[][];
type XY = [number, number];
type Palette = Record<string, string>;

export class Pix {
  g: Grid;
  /** `pad`: extra columns to the left of the sprite, for things that trail out behind it. `more`: the same, in front. `over`, `under`: extra rows above and below. */
  constructor(
    readonly pad = 0,
    readonly more = 0,
    readonly over = 0,
    readonly under = 0,
  ) {
    this.g = Array.from({ length: ART_H + over + under }, () => Array<string | null>(ART_W + pad + more).fill(null));
  }
  px(x: number, y: number, c: string) {
    if (x >= -this.pad && y >= -this.over && x < ART_W + this.more && y < ART_H + this.under) this.g[y + this.over][x + this.pad] = c;
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, c);
    return this;
  }
  /** Filled ellipse: every pixel whose center falls inside. */
  ell(cx: number, cy: number, rx: number, ry: number, c: string) {
    for (let y = -this.over; y < ART_H + this.under; y++)
      for (let x = -this.pad; x < ART_W + this.more; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.px(x, y, c);
      }
    return this;
  }
  pts(list: XY[], c: string) {
    for (const [x, y] of list) this.px(x, y, c);
    return this;
  }
  /** A 2px-thick line through the points (tails). `tip` colors the last few points. */
  thick(list: XY[], c: string, tip?: string, tipLen = 2) {
    list.forEach(([x, y], i) => this.rect(x, y, 2, 2, tip && i >= list.length - tipLen ? tip : c));
    return this;
  }
  /** A fluffy 3px-thick line through the points, in alternating bands (ringed tails). */
  fluffy(list: XY[], bands: string[], every = 2) {
    list.forEach(([x, y], i) => this.rect(x - 1, y - 1, 3, 3, bands[Math.floor(i / every) % bands.length]));
    return this;
  }
  /** Filled polygon: every pixel whose center falls inside. */
  poly(pts: [number, number][], c: string) {
    for (let y = -this.over; y < ART_H + this.under; y++)
      for (let x = -this.pad; x < ART_W + this.more; x++) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i];
          const [xj, yj] = pts[j];
          if (yi > y + 0.5 !== yj > y + 0.5 && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) this.px(x, y, c);
      }
    return this;
  }
  /** A 1px line. */
  line([x0, y0]: [number, number], [x1, y1]: [number, number], c: string) {
    const n = Math.max(Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))), 1);
    for (let i = 0; i <= n; i++) this.px(Math.floor(x0 + ((x1 - x0) * i) / n), Math.floor(y0 + ((y1 - y0) * i) / n), c);
    return this;
  }
  /** Stamp a little drawing: one string per row, one character per pixel, '.' left empty. */
  stamp(x: number, y: number, rows: string[], pal: Palette) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && pal[ch] && this.px(x + i, y + j, pal[ch])));
    return this;
  }
  /** Stamp a little drawing the other way round, rimmed in `rim` to stand out from what's behind it: a head curled back against its body. */
  tuck(x: number, y: number, rows: string[], pal: Palette, rim: string) {
    const back = rows.map((row) => [...row].reverse().join(''));
    const edge = Object.fromEntries(Object.keys(pal).map((c) => [c, rim]));
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) this.stamp(x + dx, y + dy, back, edge);
    return this.stamp(x, y, back, pal);
  }
  /** Ring every shape with a 1px outline (empty pixels touching a filled one, sideways or up/down). */
  outline(c: string) {
    const src = this.g.map((r) => [...r]);
    for (let y = 0; y < src.length; y++)
      for (let x = 0; x < src[y].length; x++) {
        if (src[y][x]) continue;
        const near = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ].some(([i, j]) => src[j]?.[i]);
        if (near) this.g[y][x] = c;
      }
    return this;
  }
}

/** One <path> per color; theme colors (var(--…)) go in a style so they follow the theme. */
function toSvg(p: Pix, w = ART_W, h = ART_H): string {
  const byColor = new Map<string, string[]>();
  p.g.forEach((row, y) =>
    row.forEach((c, x) => {
      if (!c) return;
      if (!byColor.has(c)) byColor.set(c, []);
      byColor.get(c)!.push(`M${x - p.pad} ${y - p.over}h1v1h-1z`);
    }),
  );
  const paths = [...byColor]
    .map(([c, d]) => (c.startsWith('var(') ? `<path style="fill:${c}" d="${d.join('')}"/>` : `<path fill="${c}" d="${d.join('')}"/>`))
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}"${p.pad || p.more || p.over || p.under ? ' style="overflow:visible"' : ''} shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
}

const MOUTH = '#7a2230';
const TONGUE = '#ff7a8a';

/** Eyes: open (a dot with a glint above), blinking (a closed line) or happy (^). */
function eye(p: Pix, [x, y]: XY, eyes: Pose['eyes'], ink: string) {
  if (eyes === 'blink') p.pts([[x - 1, y], [x, y]], ink);
  else if (eyes === 'happy') p.pts([[x - 1, y], [x, y - 1], [x + 1, y]], ink);
  else p.rect(x, y - 1, 1, 2, ink);
}

/** Small eyes for small creatures: one pixel, a closed line, or a happy ^. */
function dot(p: Pix, [x, y]: XY, eyes: Pose['eyes'], ink: string) {
  if (eyes === 'blink') p.pts([[x - 1, y], [x, y]], ink);
  else if (eyes === 'happy') p.pts([[x - 1, y], [x, y - 1], [x + 1, y]], ink);
  else p.px(x, y, ink);
}

/**
 * A leg from the hip down to the ground, 2px wide, leaning so the foot lands `dx` pixels
 * ahead (or behind) the hip. A lifted leg stops short and its paw tucks back.
 */
function leg(p: Pix, hx: number, hy: number, dx: number, lifted: boolean, c: string, paw?: string) {
  const bottom = lifted ? GROUND - 2 : GROUND;
  const n = bottom - hy;
  for (let r = 0; r <= n; r++) {
    const x = hx + Math.round((dx * r) / n) - (lifted && r === n ? 1 : 0);
    p.rect(x, hy + r, 2, 1, r === n && paw ? paw : c);
  }
}

/** A trotting gait: diagonal pairs move together. [near back, far back, near front, far front]. */
const GAIT: [number, boolean][][] = [
  [[2, false], [-2, false], [-2, false], [2, false]],
  [[0, false], [0, true], [0, true], [0, false]],
  [[-2, false], [2, false], [2, false], [-2, false]],
  [[0, true], [0, false], [0, false], [0, true]],
];
const LEAP: [number, boolean][] = [[-3, true], [-2, true], [3, true], [2, true]];

interface Build {
  /** Hip and shoulder x of the near legs, and where the legs start. */
  back: number;
  front: number;
  top: number;
  near: string;
  far: string;
  paw?: string;
  farPaw?: string;
}
function legs(p: Pix, s: Pose, b: Build, layer: 'far' | 'near') {
  const set = s.pose === 'jump' ? LEAP : GAIT[(s.step ?? 0) % 4];
  if (layer === 'far') {
    leg(p, b.back + 2, b.top, set[1][0], set[1][1], b.far, b.farPaw);
    leg(p, b.front + 2, b.top, set[3][0], set[3][1], b.far, b.farPaw);
  } else {
    leg(p, b.back, b.top, set[0][0], set[0][1], b.near, b.paw);
    leg(p, b.front, b.top, set[2][0], set[2][1], b.near, b.paw);
  }
}

// ── Running ──
// A run isn't a fast walk: the legs work in pairs (hind pair, then front pair), the back bends
// and straightens, and for part of every stride no foot is on the ground. Each frame below says
// where the hips, shoulders, head and feet are; each animal then adds its own build and style.
/** Frames: 0 gathered · 1 hind feet land · 2 push off · 3 stretched out · 4 front feet land · 5 hind legs swing through. */
export const RUN_FRAMES = 6;
interface Stride {
  hip: [number, number];
  sh: [number, number];
  /** How far the middle of the back bows up (negative) or sags. */
  arch: number;
  head: [number, number];
  /** [near, far] feet: how far ahead of the hip / shoulder, and how high off the ground. */
  hind: [[number, number], [number, number]];
  fore: [[number, number], [number, number]];
}
/** Cats, dogs, foxes, rabbits: a supple back that folds up and flings out, off the ground twice a stride. */
const SUPPLE: Stride[] = [
  { hip: [3, 0.4], sh: [-1, 0.2], arch: -2.2, head: [-1, 1], hind: [[8, 3], [6, 2]], fore: [[-7, 3], [-5, 2]] },
  { hip: [2.6, 1], sh: [-0.4, -1], arch: -1.2, head: [-0.6, 0], hind: [[5, 0], [7, 0]], fore: [[-1, 4], [1, 5]] },
  { hip: [1, 0.6], sh: [0.4, -1.8], arch: 0, head: [0.4, -1], hind: [[-2, 0], [0, 0]], fore: [[5, 5], [6, 4]] },
  { hip: [0, -0.6], sh: [1, -0.8], arch: 0.3, head: [1, 0], hind: [[-7, 4], [-6, 3]], fore: [[8, 4], [7, 3]] },
  { hip: [0.6, -1.8], sh: [0.8, 0.8], arch: 0, head: [0.8, 1], hind: [[-5, 7], [-6, 6]], fore: [[3, 0], [5, 0]] },
  { hip: [2, -1.4], sh: [0, 0.8], arch: -1.8, head: [0, 1], hind: [[2, 5], [4, 5]], fore: [[-3, 0], [-1, 0]] },
];
/** Horses (and capybaras): a stiff, level back, the feet landing one after another, gathered under it in the air. */
const GALLOP: Stride[] = [
  { hip: [0, -0.6], sh: [0, -0.6], arch: 0, head: [-0.6, 0], hind: [[5, 4], [3, 3]], fore: [[-4, 4], [-2, 3]] },
  { hip: [0, 0.6], sh: [0, -1], arch: 0, head: [-1, -1], hind: [[6, 2], [3, 0]], fore: [[1, 6], [3, 5]] },
  { hip: [0, 0.8], sh: [0, -1], arch: 0, head: [-0.4, -1], hind: [[2, 0], [-2, 0]], fore: [[6, 6], [6, 3]] },
  { hip: [0, 0], sh: [0, 0], arch: 0, head: [0.6, 0], hind: [[-4, 0], [-7, 3]], fore: [[8, 3], [3, 0]] },
  { hip: [0, -0.8], sh: [0, 0.8], arch: 0, head: [1, 1], hind: [[-7, 4], [-5, 6]], fore: [[4, 0], [-3, 0]] },
  { hip: [0, -1], sh: [0, 0.6], arch: 0, head: [0.4, 1], hind: [[-1, 6], [-1, 5]], fore: [[-1, 0], [-5, 4]] },
];
interface Runner {
  /** Where the hips and shoulders are when it stands, and how thick it is at the hips, middle and shoulders. */
  hip: [number, number];
  sh: [number, number];
  r: [number, number, number];
  /** Leg length (hind, front), how far the feet reach, how much the back bends, and how much it rocks. */
  legs: [number, number];
  reach: number;
  flex: number;
  rock: number;
  coat: string;
  near: string;
  far: string;
  paw?: string;
  farPaw?: string;
}
/** A jointed leg from the hip to the foot (its bottom row), 2px thick. `bend`: 1 knees forward (front legs), -1 hocks back (hind legs). */
function limb(p: Pix, hx: number, hy: number, fx: number, fy: number, len: number, bend: 1 | -1, c: string, paw?: string) {
  const ty = fy - 1;
  const dx = fx - hx, dy = ty - hy;
  const d = Math.max(Math.hypot(dx, dy), 0.01);
  const h = Math.min(d < len ? Math.sqrt(len * len - d * d) / 2 : 0, 2.6) * bend;
  const joint: [number, number] = [hx + dx / 2 + (dy / d) * h, hy + dy / 2 - (dx / d) * h];
  const seg = ([ax, ay]: [number, number], [bx, by]: [number, number]) => {
    const n = Math.max(Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))), 1);
    for (let i = 0; i <= n; i++) p.rect(Math.round(ax + ((bx - ax) * i) / n), Math.round(ay + ((by - ay) * i) / n), 2, 2, c);
  };
  seg([hx, hy], joint);
  seg(joint, [fx, ty]);
  if (paw) p.rect(Math.round(fx), Math.round(ty) + 1, 2, 1, paw);
}
/** The run at any moment, easing through the frames on either side (2.5: halfway from frame 2 to 3) so nothing jerks. */
function strideAt(table: Stride[], at: number): Stride {
  const i = Math.floor(at), u = at - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => table[(i + k + RUN_FRAMES) % RUN_FRAMES]);
  if (!u) return b;
  const n = (f: (s: Stride) => number) => {
    const [w, x, y, z] = [f(a), f(b), f(c), f(d)];
    return x + 0.5 * u * (y - w + u * (2 * w - 5 * x + 4 * y - z + u * (3 * (x - y) + z - w)));
  };
  const pt = (f: (s: Stride) => [number, number]): [number, number] => [n((q) => f(q)[0]), n((q) => f(q)[1])];
  const foot = (f: (s: Stride) => [number, number]): [number, number] => [n((q) => f(q)[0]), Math.max(n((q) => f(q)[1]), 0)]; // (never below the ground)
  return {
    hip: pt((q) => q.hip),
    sh: pt((q) => q.sh),
    arch: n((q) => q.arch),
    head: pt((q) => q.head),
    hind: [foot((q) => q.hind[0]), foot((q) => q.hind[1])],
    fore: [foot((q) => q.fore[0]), foot((q) => q.fore[1])],
  };
}
/** Work out one frame of an animal's run, ready to draw a layer at a time. */
function running(p: Pix, s: Pose, table: Stride[], b: Runner) {
  const f = strideAt(table, (s.step ?? 0) % RUN_FRAMES);
  const hip: [number, number] = [b.hip[0] + f.hip[0] * b.flex, b.hip[1] + f.hip[1] * b.rock];
  const sh: [number, number] = [b.sh[0] + f.sh[0] * b.flex, b.sh[1] + f.sh[1] * b.rock];
  const foot = ([x, up]: [number, number], from: number): [number, number] => [Math.round(from + x * b.reach), GROUND - Math.round(up * Math.min(b.reach, 1))];
  const feet = { hind: f.hind.map((q) => foot(q, b.hip[0] - 1)), fore: f.fore.map((q) => foot(q, b.sh[0] - 0.5)) };
  return {
    hip,
    sh,
    feet,
    /** How far to move the head. */
    head: [Math.round(f.head[0]), Math.round(f.head[1] * b.rock)] as XY,
    legs(layer: 'near' | 'far') {
      const i = layer === 'near' ? 0 : 1;
      const c = layer === 'near' ? b.near : b.far;
      const paw = layer === 'near' ? b.paw : b.farPaw;
      limb(p, hip[0] - 1 + i, hip[1], ...feet.hind[i], b.legs[0], -1, c, paw);
      limb(p, sh[0] - 1 + i, sh[1] + 0.6, ...feet.fore[i], b.legs[1], 1, c, paw);
    },
    /** Along the back, 0 at the hips to 1 at the shoulders. */
    back(t: number): [number, number] {
      return [hip[0] + (sh[0] - hip[0]) * t, hip[1] + (sh[1] - hip[1]) * t + f.arch * b.flex * 4 * t * (1 - t)];
    },
    body() {
      for (let t = 0; t <= 1.001; t += 1 / 14) {
        const [x, y] = this.back(t);
        const [a, m, c] = b.r;
        const q = t < 0.5 ? a + (m - a) * t * 2 : m + (c - m) * (t * 2 - 1);
        p.ell(x, y, q, q * 0.96, b.coat);
      }
    },
    /** Marks that ride along with the back: [how far along, how far up from the middle]. */
    marks(list: [number, number][], c: string) {
      for (const [t, up] of list) {
        const [x, y] = this.back(t);
        p.px(Math.floor(x), Math.floor(y - up), c);
      }
    },
  };
}
/** A tail streaming out behind, rippling: points from the hips back. */
function stream(from: [number, number], n: number, gap: number, rise: number, wave: number, step: number, lag = 0.9): [number, number][] {
  return Array.from({ length: n }, (_, i) => [from[0] - i * gap, from[1] - i * rise + Math.sin((step / RUN_FRAMES) * Math.PI * 2 - i * lag) * wave * (i / n)]);
}
const snap = (list: [number, number][]): XY[] => list.map(([x, y]) => [Math.round(x), Math.round(y)]);
/** Little flames or sparks around the feet (drawn after the outline, so they glow). */
function feetAlight(p: Pix, feet: { hind: [number, number][]; fore: [number, number][] }, step: number, a: string, b: string) {
  [...feet.hind, ...feet.fore].forEach(([x, y], i) => {
    const t = (Math.floor(step * 2) + i) % 2;
    const spots: [XY, string][] = [[[x - 1, y + (t ? 0 : 1)], a], [[x - 2, y - t], b], [[x - 3, y - 1 + t], a]];
    for (const [[px, py], c] of spots) p.px(px, py, c);
  });
}

// ── Cat: orange tabby ──
const CAT_HEAD = [
  '...o....o...',
  '..ooo..opo..',
  '..ooooooooo.',
  '.ddoooooooo.',
  '.ddoooooooowp',
  '..oooooowwww',
  '...oooowwww.',
  '.....oooo...',
];
const CAT_EAR = ['...o........', '..ooo...opo.'];
function catHead(p: Pix, x: number, y: number, s: Pose, pal: Palette, asleep = false) {
  p.stamp(x, y, CAT_HEAD, pal);
  if (s.ear) p.rect(x + 7, y, 3, 2, '').stamp(x, y, CAT_EAR, pal);
  if (asleep) p.pts([[x + 7, y + 4], [x + 8, y + 4]], pal.e);
  else eye(p, [x + 8, y + 4], s.eyes, pal.e);
  if (s.mouth) p.pts([[x + 10, y + 6], [x + 11, y + 6]], MOUTH);
}
function cat(s: Pose): Pix {
  const pal: Palette = { o: '#f2a65a', d: '#cf7a2e', w: '#fff1dc', p: '#ff8a9a', e: '#2a1a10' };
  const { o, d, w } = pal;
  const k = '#3a2414';
  const p = new Pix();
  const tail = s.tail ?? 0;
  if (s.pose === 'sit') {
    // Tail lies along the ground behind, tip curling up.
    const tails: XY[][] = [
      [[11, 20], [9, 20], [7, 20], [5, 20], [3, 19], [2, 17]],
      [[11, 20], [9, 20], [7, 20], [5, 19], [4, 17], [4, 15]],
      [[11, 20], [9, 20], [7, 20], [5, 20], [3, 20], [1, 19]],
    ];
    p.thick(tails[tail], o, d);
    p.ell(14, 17.6, 5, 4.8, o); // haunch
    p.pts([[11, 15], [12, 14], [11, 17], [12, 16]], d); // stripes on the haunch
    p.ell(18.5, 13.5, 3.6, 5.4, o); // chest, upright
    p.rect(19, 16, 2, 7, d).rect(19, 22, 3, 1, d); // far front leg
    if (s.fire) p.thick([[18, 14], [20, 15], [22, 15], [24, 14]], o).rect(25, 13, 3, 3, w); // a paw reaching out to push
    else p.rect(17, 16, 2, 7, o).rect(17, 22, 3, 1, w); // near front leg + paw
    p.rect(12, 21, 4, 2, o).rect(14, 22, 2, 1, w); // back foot on the ground
    p.ell(20.4, 12.6, 1.3, 2.4, w); // cream chest
    catHead(p, 13, 3, s, pal);
    return p.outline(k);
  }
  if (s.pose === 'sleep' && !s.step) {
    // Curled up nose to tail: its back a round hump, its head brought round against its side.
    p.ell(16.6, 17.2, 9, 5.6, o);
    for (const x of [15, 18, 21, 24]) p.pts([[x, x > 22 ? 14 : 12], [x, x > 22 ? 15 : 13], [x, x > 22 ? 16 : 14]], d);
    p.tuck(9, 12, CAT_HEAD, pal, '#a8581e').pts([[12, 16], [13, 16]], pal.e).px(13, 13, pal.p).px(17, 13, pal.p);
    p.ell(7.4, 19, 2, 2.6, o).thick([[7, 21], [9, 21], [11, 21], [13, 21], [15, 21], [17, 21], [19, 21], [20, 20]], d); // tail wrapped round to its chin
    p.rect(9, 21, 1, 2, o).rect(12, 21, 1, 2, o).rect(15, 21, 1, 2, o);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(14.5, 18.6, 8.2, 4.2, o); // curled-up body
    p.pts([[9, 15], [9, 16], [12, 14], [12, 15], [15, 14], [15, 15]], d);
    p.thick([[7, 20], [9, 21], [11, 21], [13, 21], [15, 21], [17, 21], [19, 21]], o, d); // tail wrapped round
    p.rect(9, 21, 2, 1, d).rect(13, 21, 2, 1, d);
    catHead(p, 17, 11, { ...s, ear: false }, pal, true);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // A cat's sprint: the back folds right up and springs straight, tail out behind for balance.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [8.4, 14], sh: [17.6, 13.6], r: [3.1, 2.8, 2.9], legs: [9, 8.5], reach: 1, flex: 1, rock: 1, coat: o, near: o, far: d, paw: w, farPaw: d });
    p.thick(snap(stream([g.hip[0] - 3, g.hip[1] - 2], 7, 1.3, 0.5, 2.2, st)), o, d);
    g.legs('far');
    g.body();
    g.marks([[0.15, 3], [0.15, 2], [0.45, 2.6], [0.45, 1.6], [0.75, 2.6], [0.75, 1.6]], d);
    g.legs('near');
    p.ell(g.sh[0] + 2.6, g.sh[1] - 1.4, 2.6, 2.6, o); // neck, stretched forward
    catHead(p, 18 + g.head[0], 6 + g.head[1], { ...s, mouth: false }, pal);
    return p.outline(k);
  }
  const tails: XY[][] = [
    [[6, 12], [5, 11], [4, 10], [3, 9], [3, 7], [3, 5], [4, 4], [5, 3]],
    [[6, 12], [5, 11], [4, 10], [3, 9], [2, 8], [1, 6], [1, 5], [2, 4]],
    [[6, 12], [5, 11], [5, 10], [5, 8], [5, 6], [5, 5], [6, 4], [7, 3]],
  ];
  p.thick(tails[tail], o, d);
  const b: Build = { back: 8, front: 18, top: 15, near: o, far: d, paw: w, farPaw: d };
  legs(p, s, b, 'far');
  p.ell(14.4, 13.4, 8, 3.6, o); // body
  p.ell(10, 14.6, 3.6, 2.6, o); // haunch
  p.pts([[10, 10], [10, 11], [13, 10], [13, 11], [16, 10], [16, 11]], d); // tabby stripes
  p.ell(16.6, 16.6, 3, 0.8, w); // belly
  legs(p, s, b, 'near');
  p.ell(21, 11.5, 2.6, 3, o); // neck
  catHead(p, 19, 4, s, pal);
  return p.outline(k);
}

// ── Dog: brown pup with a collar in the theme's accent color ──
const DOG_HEAD = [
  '...ooooo......',
  '..ooooooo.....',
  '.DDDoooooooo..',
  '.DDDDoooooooon',
  '.DDDDoooowwwww',
  '..DDDooowwwww.',
  '..DDD.oowww...',
  '...D..........',
];
const DOG_EAR = [
  '..DDooooo.....',
  '.DDDDoooo.....',
  '.DDDDooooooo..',
  '..DDDoooooooon',
  '...DDoooowwwww',
  '.....ooowwwww.',
  '......oowww...',
  '..............',
];
function dogHead(p: Pix, x: number, y: number, s: Pose, pal: Palette, asleep = false) {
  p.stamp(x, y, s.ear ? DOG_EAR : DOG_HEAD, pal);
  if (asleep) p.pts([[x + 7, y + 3], [x + 8, y + 3]], pal.e);
  else eye(p, [x + 8, y + 3], s.eyes, pal.e);
  if (s.mouth) p.pts([[x + 9, y + 6], [x + 10, y + 6], [x + 10, y + 7]], TONGUE).px(x + 9, y + 5, MOUTH);
}
function dog(s: Pose): Pix {
  const pal: Palette = { o: '#c08552', D: '#7b4a2a', w: '#f6e3c8', n: '#2a1a12', e: '#1f140c' };
  const { o, D, w } = pal;
  const k = '#3a2312', collar = 'var(--sky)';
  const p = new Pix();
  const tail = s.tail ?? 0;
  if (s.pose === 'sit') {
    const tails: XY[][] = [
      [[10, 20], [8, 19], [7, 18], [6, 17]],
      [[10, 20], [8, 20], [6, 19], [5, 18]],
      [[10, 20], [8, 19], [7, 17], [7, 15]],
    ];
    p.thick(tails[tail], o);
    p.ell(14, 17.6, 5, 4.8, o).pts([[11, 15], [12, 15], [11, 16]], D); // haunch
    p.ell(18.6, 13.4, 3.8, 5.6, o); // chest
    p.rect(19, 15, 2, 8, D).rect(19, 22, 3, 1, D); // far front leg
    p.rect(17, 15, 2, 8, o).rect(17, 22, 3, 1, w); // near front leg
    p.rect(12, 21, 4, 2, o).rect(14, 22, 2, 1, w); // back foot
    p.ell(20.6, 14, 1.4, 3, w); // pale chest
    dogHead(p, 12, 2, s, pal);
    p.rect(16, 10, 5, 1, collar);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.thick([[6, 20], [4, 20], [3, 19]], o);
    p.ell(14, 18.8, 8, 3.8, o).pts([[11, 16], [12, 16], [11, 17]], D);
    p.rect(19, 21, 6, 1, o).rect(23, 21, 2, 1, w); // front paws stretched out
    dogHead(p, 16, 13, { ...s, ear: false }, pal, true);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // Zoomies: big loose bounds, ears flying up, tongue out, tail high.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [8.2, 13.6], sh: [17, 13], r: [3.2, 3, 3.4], legs: [9.5, 9], reach: 0.95, flex: 0.8, rock: 1.2, coat: o, near: o, far: D, paw: w, farPaw: D });
    p.thick(snap(stream([g.hip[0] - 3, g.hip[1] - 3], 5, 0.9, 1.3, 2.4, st, 0.6)), o);
    g.legs('far');
    g.body();
    g.marks([[0.1, 2], [0.18, 2], [0.1, 1]], D);
    g.legs('near');
    p.ell(g.sh[0] + 2.8, g.sh[1] - 2, 2.8, 3, o); // neck
    const [hx, hy] = [17 + g.head[0], 4 + g.head[1]];
    dogHead(p, hx, hy, { ...s, ear: st === 4 || st === 5 || st === 0, mouth: true }, pal);
    if (st >= 3) p.px(hx + 8, hy + 7, TONGUE); // …and the tongue flaps back
    p.rect(hx + 2, hy + 8, 4, 1, collar);
    return p.outline(k);
  }
  const tails: XY[][] = [
    [[6, 12], [5, 11], [4, 10], [4, 8], [4, 7]],
    [[6, 12], [5, 11], [3, 10], [2, 9], [1, 8]],
    [[6, 12], [5, 11], [5, 9], [6, 8], [7, 7]],
  ];
  p.thick(tails[tail], o);
  const b: Build = { back: 8, front: 18, top: 15, near: o, far: D, paw: w, farPaw: D };
  legs(p, s, b, 'far');
  p.ell(14.2, 13.2, 8.4, 3.8, o); // body
  p.ell(10, 14.4, 3.8, 2.8, o).pts([[9, 12], [10, 12], [9, 13]], D); // haunch with a patch
  legs(p, s, b, 'near');
  p.ell(20.6, 11, 3, 3.4, o); // neck
  dogHead(p, 17, 3, s, pal);
  p.rect(19, 11, 4, 1, collar);
  return p.outline(k);
}

// ── Fox: orange with dark socks and a big white-tipped tail ──
const FOX_HEAD = [
  '..D....D....',
  '..oD..oD....',
  '.ooo.ooo....',
  '.ooooooo....',
  'ooooooooooo.',
  'oooooooooooD',
  '.oowwwwwwww.',
  '..wwwwww....',
];
const FOX_EAR = [
  '..D.....D...',
  '..oD...oD...',
  '.ooo..ooo...',
  '.ooooooo....',
  'ooooooooooo.',
  'oooooooooooD',
  '.oowwwwwwww.',
  '..wwwwww....',
];
function foxHead(p: Pix, x: number, y: number, s: Pose, pal: Palette, asleep = false) {
  p.stamp(x, y, s.ear ? FOX_EAR : FOX_HEAD, pal);
  if (asleep) p.pts([[x + 6, y + 4], [x + 7, y + 4]], pal.e);
  else eye(p, [x + 7, y + 4], s.eyes, pal.e);
  if (s.mouth) p.pts([[x + 8, y + 6], [x + 9, y + 6], [x + 10, y + 6]], MOUTH);
}
const WISP = ['#7fd6ff', '#c9f1ff'];
/** Kitsune: little blue spirit flames that drift around it. */
function wisps(p: Pix, s: Pose) {
  if (!s.fire) return;
  const t = (s.step ?? 0) + (s.tail ?? 0);
  const spots: XY[] = [[3, 3 + (t % 2)], [10, 2 + ((t + 1) % 2)], [27, 14 + (t % 2)]];
  for (const [x, y] of spots) p.px(x, y, WISP[1]).px(x, y + 1, WISP[1]).pts([[x - 1, y + 2], [x, y + 2], [x + 1, y + 2], [x, y + 3]], WISP[0]);
}
function fox(s: Pose): Pix {
  const pal: Palette = { o: '#e8742c', w: '#fff4e6', D: '#3b2417', e: '#1d120a' };
  const { o, w, D } = pal;
  const far = '#b8541a', k = '#3b1f10';
  const p = new Pix();
  const tail = s.tail ?? 0;
  if (s.pose === 'sit') {
    const [tx, ty] = ([[7, 19.4], [6.6, 18.8], [7.4, 19.8]] as XY[])[tail];
    p.ell(tx, ty, 5, 2.6, o).ell(tx - 4, ty, 1.8, 2, w); // bushy tail swept round, white tip
    p.ell(14, 17.6, 4.6, 4.6, o); // haunch
    p.ell(18.4, 13.6, 3.2, 5.4, o); // chest
    p.rect(19, 16, 2, 7, far).rect(19, 21, 2, 2, D); // far front leg, dark sock
    p.rect(17, 16, 2, 7, o).rect(17, 20, 2, 3, D); // near front leg, dark sock
    p.rect(13, 21, 3, 2, o).rect(14, 22, 2, 1, D); // back foot
    p.ell(20, 13, 1.6, 3.4, w); // white chest
    foxHead(p, 13, 2, s, pal);
    return p.outline(k);
  }
  if (s.pose === 'sleep' && !s.step) {
    // Curled up tight, its nose on its brush.
    const edge = '#8a3a10';
    p.ell(16.8, 16.8, 8.8, 5.6, o);
    p.tuck(10, 11, FOX_HEAD, pal, edge).pts([[14, 15], [15, 15]], pal.e);
    p.ell(8, 19.4, 3, 2.4, o).ell(13, 20.8, 7, 2, o).ell(20.4, 20.6, 3, 2.1, w).line([8, 18], [19, 18], edge).pts([[18, 19], [17, 20], [18, 21]], w);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(14, 18.6, 7.4, 4, o);
    p.ell(15, 21, 8.4, 1.8, o).ell(22, 21, 1.8, 1.5, w); // tail wrapped round the front
    foxHead(p, 16, 11, s, pal, true);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // Low and flat out, the brush streaming level behind as a counterweight.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [9.6, 14.6], sh: [18, 14.2], r: [2.7, 2.5, 2.6], legs: [8.5, 8], reach: 1.05, flex: 0.85, rock: 0.8, coat: o, near: o, far, paw: D, farPaw: D });
    const t = stream([g.hip[0] - 3, g.hip[1] - 0.6], 6, 1.25, 0.1, 2.4, st, 0.7);
    t.forEach(([x, y], i) => p.ell(x, y, 1.6, [1.3, 1.8, 2.2, 2.3, 2, 1.5][i], i > 3 ? w : o));
    g.legs('far');
    g.body();
    p.ell(g.sh[0], g.sh[1] + 1.6, 2.4, 1.1, w); // white chest
    g.legs('near');
    p.ell(g.sh[0] + 2, g.sh[1] - 1.4, 2.4, 2.4, o); // neck held low
    foxHead(p, 19 + g.head[0], 7 + g.head[1], { ...s, mouth: false }, pal);
    return p.outline(k);
  }
  if (s.pose === 'reach') {
    // In the air, body upright, both front paws stretched out ahead; back legs and tail trailing.
    p.ell(5.4, 18.4, 4.2, 2.4, o).ell(2, 19.6, 1.8, 1.8, w);
    p.thick([[12, 18], [13, 20], [12, 21]], far).px(12, 22, D).px(13, 22, D); // far back leg
    p.rect(17, 13, 9, 2, far).rect(26, 13, 2, 2, D); // far front leg
    p.ell(11, 16.6, 3.8, 3.4, o); // haunch
    p.ell(13.6, 13.8, 3.6, 3.6, o).ell(16, 11.6, 3.2, 3.8, o); // body, up to the chest
    p.ell(18, 12.6, 1.6, 2.4, w); // white chest
    p.thick([[10, 18], [9, 20], [8, 21]], o).rect(7, 21, 2, 2, D); // near back leg
    p.rect(16, 11, 11, 2, o).rect(27, 11, 2, 2, D); // near front leg
    foxHead(p, 12, 1, s, pal);
    return p.outline(k);
  }
  if (s.pose === 'tuck') {
    // Curled into a ball: nose down, paws in, tail wrapped round underneath.
    p.ell(14.6, 14, 6.6, 5.8, o);
    p.ell(11, 19, 5, 2.2, o).ell(16.4, 20, 2, 1.6, w); // tail
    p.rect(18, 17, 3, 2, D).rect(16, 18, 2, 1, D); // paws
    foxHead(p, 12, 7, s, pal);
    return p.outline(k);
  }
  const cy = [11, 12.4, 9.6][tail];
  p.ell(5, cy, 4.8, 2.6, o).ell(1.6, cy - 0.2, 1.8, 2, w); // bushy tail, white tip
  const b: Build = { back: 9, front: 18, top: 15, near: o, far, paw: D, farPaw: D };
  legs(p, s, b, 'far');
  p.ell(14.4, 13.4, 7.4, 3.2, o); // body
  p.ell(10.4, 14.2, 3.2, 2.6, o); // haunch
  p.ell(18.6, 15, 3, 1.4, w); // white chest
  legs(p, s, b, 'near');
  p.ell(20.4, 11.2, 2.4, 2.8, o); // neck
  foxHead(p, 18, 3, s, pal);
  return p.outline(k);
}

// ── Kitsune: a white fox spirit with three red-tipped tails ──
/**
 * One plump tail along a path: thin at the base, fullest in the middle, tapering to a red
 * tip. The three tails are told apart by shade.
 */
function spiritTail(p: Pix, list: [number, number][], c: string, tip: string, size = 1) {
  const r = [1.3, 1.9, 2.3, 2.2, 1.8].map((q) => q * size);
  list.forEach(([x, y], i) => p.ell(x + 0.5, y + 0.5, r[i] ?? 1.6 * size, r[i] ?? 1.6 * size, c));
  const [tx, ty] = list[list.length - 1];
  const [px, py] = list[list.length - 2];
  p.ell(tx + 0.5 + (tx - px) * 0.25, ty + 0.5 + (ty - py) * 0.25, 1.5, 1.5, tip);
}
/**
 * Once it has grown more than three: a great fan of tails from `root`, from nearly upright round to
 * level behind it. The darker ones are drawn first, so each stands out against its neighbours.
 */
const LAYER = (i: number) => (i % 2 ? 0 : i % 4 ? 1 : 2);
function tailFan(p: Pix, n: number, root: [number, number], from: number, to: number, reach: number, sway: number, shades: string[], tip: string) {
  const size = n > 6 ? 0.76 : 0.86;
  for (const layer of [0, 1, 2])
    for (let i = 0; i < n; i++) {
      if (LAYER(i) !== layer) continue;
      const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
      const far = reach * (layer === 0 ? 1.06 : 1);
      const path = Array.from({ length: 6 }, (_, j): [number, number] => {
        const u = j / 5;
        const bend = a + (u - 0.4) * 0.28 + sway * 0.07 * u * (i % 2 ? 1 : -1); // each one curls a little, and sways
        return [root[0] + Math.cos(bend) * far * u, root[1] - Math.sin(bend) * far * u];
      });
      spiritTail(p, path, shades[layer], tip, size);
    }
}
function kitsune(s: Pose): Pix {
  const tails = s.tails ?? 3;
  const gold = tails >= 9; // the oldest and wisest turn gold
  const pal: Palette = { o: gold ? '#fbe6ae' : '#f3ebe0', w: '#ffffff', D: '#d8434a', e: '#3a1020' };
  const { o, w, D } = pal;
  const [sh, back, mid, k] = gold ? ['#e0b45e', '#c99a45', '#ecca7e', '#6b3a1e'] : ['#d3c3b1', '#c2ae99', '#ddd0c1', '#5e2a34'];
  const shades = [back, mid, o];
  let p = tails > 3 ? new Pix(10) : new Pix();
  const sway = [0, 1, -1][s.tail ?? 0];
  const head = (x: number, y: number, asleep = false) => {
    foxHead(p, x, y, s, pal, asleep);
    // A gentle face: a red mark on the forehead (not over the eye, which read as a frown),
    // big round eyes with a glint, and a little pink blush.
    p.px(x + 4, y + 3, D);
    if (!asleep && (s.eyes ?? 'open') === 'open') p.rect(x + 6, y + 3, 2, 2, pal.e).px(x + 7, y + 3, '#ffffff');
    if (!asleep) p.px(x + 8, y + 5, '#f6a7b2');
    p.px(x + 11, y + 5, '#a8485a'); // a soft rose nose
  };
  if (s.pose === 'sit') {
    if (tails > 3) tailFan(p, tails, [11.4, 18.4], 96, 182, 14.5, sway, shades, D);
    else {
      // Three tails fanned up behind: back-most darkest.
      spiritTail(p, [[10, 17], [9, 15], [8.4, 12.8], [8.4 + sway, 10.4], [9 + sway, 8]], back, D);
      spiritTail(p, [[10, 18], [8, 17], [6.2, 16], [4.6, 14.6 + sway], [3.6, 12.6 + sway]], mid, D);
      spiritTail(p, [[10.4, 20], [8.4, 20], [6.4, 20], [4.4, 19.6], [2.8, 18.6 + sway]], o, D);
    }
    p.ell(14, 17.6, 4.6, 4.6, o); // haunch
    p.ell(12.6, 19.6, 2.2, 1.8, sh); // shading on the haunch
    p.ell(18.4, 13.6, 3.2, 5.4, o); // chest
    p.rect(19, 16, 2, 7, sh); // far front leg
    p.rect(17, 16, 2, 7, o).pts([[17, 22], [18, 22]], sh); // near front leg
    p.rect(13, 21, 4, 2, o).rect(15, 22, 2, 1, sh); // back foot
    p.ell(20, 13, 1.6, 3.4, w); // chest ruff
    head(13, 2);
    wisps(p, s);
    return p.outline(k);
  }
  if (s.pose === 'sleep' && !s.step) {
    // Curled up like a fox, one tail round to its nose and the rest spread out behind it.
    if (tails > 3) tailFan(p, tails - 1, [11.4, 17.6], 104, 184, 13, sway * 0.5, shades, D);
    else {
      spiritTail(p, [[10, 15.4], [8.4, 13.4], [6.6, 11.8], [4.8, 10.8], [3.2, 10.4]], back, D);
      spiritTail(p, [[9, 17.6], [7, 16.4], [5, 15.8], [3.2, 15.8], [1.8, 16.2]], mid, D);
    }
    p.ell(16.8, 16.8, 8.6, 5.4, o);
    p.tuck(10, 11, FOX_HEAD, pal, back).px(17, 14, D).pts([[14, 15], [15, 15]], pal.e).px(10, 16, '#a8485a');
    p.ell(8, 19.4, 2.8, 2.4, o).ell(13, 20.8, 7, 2, o).ell(20.4, 20.6, 2.8, 2, D).line([8, 18], [19, 18], back);
    wisps(p, s);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    if (tails > 3) tailFan(p, tails - 1, [11.4, 17.6], 104, 184, 13.6, sway * 0.5, shades, D);
    else spiritTail(p, [[10, 15.4], [8.2, 13.2], [6.4, 11.6], [4.6, 10.6], [3, 10]], back, D);
    p.ell(14, 18.6, 7.4, 4, o).ell(14, 21.2, 6, 1, sh);
    spiritTail(p, [[8, 20.6], [10, 20.8], [12.4, 20.8], [15, 20.8], [17.6, 20.8]], mid, D); // curled round the front
    head(17, 11, true);
    wisps(p, s);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // The fox's run, but weightless: the same long, low body, floating from bound to bound, with
    // three silky tails trailing level behind it and fox fire at its paws.
    const st = s.step ?? 0;
    p = new Pix(12);
    const g = running(p, s, SUPPLE, { hip: [9.6, 14.2], sh: [18, 13.8], r: [2.7, 2.5, 2.6], legs: [8.5, 8], reach: 1.05, flex: 0.8, rock: 0.7, coat: o, near: o, far: sh, paw: sh, farPaw: sh });
    const [tx, ty] = [g.hip[0] - 2.6, g.hip[1] - 1];
    if (tails > 3) {
      for (const layer of [0, 1, 2])
        for (let i = 0; i < tails; i++)
          if (LAYER(i) === layer) spiritTail(p, stream([tx, ty], 6, 2.6, 1.5 - (2.1 * i) / (tails - 1), 2, st + i * 1.7, 0.75), shades[layer], D, 0.82);
    } else {
      spiritTail(p, stream([tx, ty - 0.6], 6, 2.5, 0.95, 2.4, st + 1, 0.75), back, D);
      spiritTail(p, stream([tx, ty + 0.6], 6, 2.5, -0.55, 2.4, st + 3, 0.75), mid, D);
      spiritTail(p, stream([tx, ty], 6, 2.8, 0.2, 2.4, st, 0.75), o, D);
    }
    g.legs('far');
    g.body();
    p.ell(g.sh[0], g.sh[1] + 1.6, 2.4, 1.1, w); // white chest
    g.legs('near');
    p.ell(g.sh[0] + 2, g.sh[1] - 1.4, 2.4, 2.4, o); // neck held low
    head(19 + g.head[0], 6 + g.head[1]);
    p.outline(k);
    feetAlight(p, g.feet, st, WISP[0], WISP[1]);
    return p;
  }
  // Walking: a fan of plump tails behind (with three: up, out, down), back-most darkest.
  if (tails > 3) tailFan(p, tails, [9.4, 13], 98, 208, 12.6, sway, shades, D);
  else {
    spiritTail(p, [[8.4, 11], [7.2, 9], [6.4, 7], [6 + sway, 4.8], [6.2 + sway, 2.8]], back, D);
    spiritTail(p, [[8, 12.4], [6.4, 11.6], [4.8, 10.8], [3.4, 10 + sway * 0.6], [2.4, 9.2 + sway]], mid, D);
    spiritTail(p, [[8, 13.6], [6.4, 14.4], [4.8, 15.2], [3.6, 16.2 + sway * 0.6], [2.8, 17.4 + sway]], o, D);
  }
  const b: Build = { back: 9, front: 18, top: 15, near: o, far: sh, paw: sh, farPaw: sh };
  legs(p, s, b, 'far');
  p.ell(14.4, 13.4, 7.2, 3.2, o); // body
  p.ell(10.6, 14.2, 3.2, 2.6, o); // haunch
  p.ell(14.6, 16, 5.2, 0.9, sh); // shading along the belly
  p.ell(19, 14.4, 2.2, 1.8, w); // chest ruff
  legs(p, s, b, 'near');
  p.ell(20.4, 11.2, 2.4, 2.8, o); // neck
  head(18, 3);
  wisps(p, s);
  return p.outline(k);
}

// ── Red panda: rusty red with a ringed tail, dark legs and a white-trimmed face ──
const RP_HEAD = [
  '.w....w.....',
  'wow..wow....',
  'ooooooooo...',
  'ooooooowooo.',
  'ooooooooowwn',
  '.oooooo.wwww',
  '..ooooowww..',
  '....DDDD....',
];
function redpanda(s: Pose): Pix {
  const pal: Palette = { o: '#c8552a', D: '#3b1d14', w: '#fbf1e6', e: '#1a0f0a', n: '#1a0f0a' };
  const { o, D } = pal;
  const ring = '#e8a066', far = '#24110b', k = '#2a130c';
  const p = new Pix(s.pose === 'sleep' ? 6 : 0);
  const tail = s.tail ?? 0;
  const head = (x: number, y: number, asleep = false) => {
    p.stamp(x, y, RP_HEAD, pal);
    if (s.ear) p.rect(x + 5, y, 3, 2, '').stamp(x + 6, y, ['w', 'ow'], pal);
    p.px(x + 7, y + 5, D); // tear mark
    if (asleep) p.pts([[x + 6, y + 4], [x + 7, y + 4]], pal.e);
    else eye(p, [x + 7, y + 4], s.eyes, pal.e);
    if (s.mouth) p.pts([[x + 9, y + 6], [x + 10, y + 6]], MOUTH);
  };
  if (s.pose === 'stand') {
    // Up on its hind legs, arms in the air, as tall as it can make itself.
    const up = (s.step ?? 0) % 2;
    p.fluffy([[11, 20], [9, 21], [7, 21], [5, 21 - up], [3, 20 - up]], [o, ring]);
    p.thick([[12, 11], [10, 9], [8, 7 - up], [7 - up, 5 - up], [7 - up, 3 - up]], far); // far arm
    p.ell(15, 15.4, 4, 5.4, o).ell(15.8, 15.8, 2.4, 4.4, D); // body and dark belly
    p.rect(12, 20, 3, 3, D).rect(17, 20, 3, 3, D).px(20, 22, D); // hind feet
    head(10, 3);
    p.thick([[18, 11], [20, 10], [22, 8 - up], [23 + up, 6 - up], [23 + up, 4 - up]], D); // near arm
    return p.outline(k);
  }
  if (s.pose === 'sit') {
    const tails: XY[][] = [
      [[11, 20], [9, 20], [7, 20], [5, 19], [4, 17], [4, 15]],
      [[11, 20], [9, 20], [7, 20], [5, 20], [3, 19], [2, 17]],
      [[11, 20], [9, 20], [7, 19], [6, 17], [6, 15], [7, 13]],
    ];
    p.fluffy(tails[tail], [o, ring]);
    p.ell(14, 17.6, 4.8, 4.6, o); // haunch
    p.ell(18.4, 13.6, 3.4, 5.4, o); // chest
    p.ell(18.6, 16, 2.4, 3, D); // dark belly
    p.rect(19, 15, 2, 8, far); // far front leg
    p.rect(17, 15, 2, 8, D); // near front leg
    p.rect(12, 20, 4, 3, D); // back foot
    head(13, 2);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    // Flopped flat on its belly the way they drape themselves along a branch, legs any old how, chin down.
    p.fluffy([[7, 19], [5, 20], [3, 21], [1, 21], [-1, 21], [-3, 20]], [o, ring]);
    p.rect(21, 21, 7, 2, far); // far front leg
    p.ell(13.4, 18.6, 8, 3.4, o).ell(9.6, 18.4, 3.8, 3.6, o);
    p.rect(7, 21, 7, 2, D).rect(6, 22, 2, 1, D); // hind leg stuck out
    head(17, 14, true);
    p.rect(15, 21, 6, 2, D); // an arm hanging out in front
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // A bouncy scamper on short legs, front pair then back pair, the ringed tail bobbing behind.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [10, 15.2], sh: [18.4, 15], r: [3, 2.9, 2.9], legs: [7, 6.5], reach: 0.75, flex: 0.85, rock: 1.1, coat: o, near: D, far, paw: D, farPaw: far });
    p.fluffy(snap(stream([g.hip[0] - 3, g.hip[1] - 0.6], 6, 1.4, 0.3, 3, st, 0.6)), [o, ring]);
    g.legs('far');
    g.body();
    g.marks([[0.35, -2], [0.45, -2], [0.55, -2], [0.65, -2], [0.75, -2]], D); // dark belly
    g.legs('near');
    p.ell(g.sh[0] + 2.4, g.sh[1] - 1.8, 2.6, 2.8, o); // neck
    head(19 + g.head[0], 6 + g.head[1]);
    return p.outline(k);
  }
  // A thick tail carried out behind, gently drooping (red pandas don't hold it up like a cat).
  const tails: XY[][] = [
    [[8, 14], [6, 15], [5, 16], [3, 16], [2, 15], [2, 14]],
    [[8, 14], [6, 15], [5, 15], [3, 15], [2, 14], [2, 13]],
    [[8, 14], [6, 14], [5, 14], [3, 13], [2, 12], [2, 11]],
  ];
  p.fluffy(tails[tail], [o, ring]);
  const b: Build = { back: 9, front: 18, top: 17, near: D, far, paw: D, farPaw: far };
  legs(p, s, b, 'far');
  p.ell(15, 14.6, 7.2, 3.4, o); // long, low body
  p.ell(10.8, 15.4, 3.2, 2.6, o); // haunch
  p.ell(16, 17.4, 4.6, 1, D); // dark belly
  legs(p, s, b, 'near');
  p.ell(21, 12.6, 2.6, 3, o); // neck
  head(19, 5);
  return p.outline(k);
}

// ── Capybara: a big chill barrel with a boxy head ──
const CAPY_HEAD = [
  '..dd........',
  '.oooooooo...',
  'oooooooooooo',
  'oooooooooood',
  'oooooooooooo',
  '.oooooooodoo',
  '..ooooooooo.',
];
function capybara(s: Pose): Pix {
  const pal: Palette = { o: '#a9784a', d: '#6e4a2c', e: '#1b120b' };
  const { o, d } = pal;
  const far = '#7d5534', k = '#3a2616';
  const p = new Pix();
  const head = (x: number, y: number, asleep = false) => {
    p.stamp(x, y, CAPY_HEAD, pal);
    if (s.ear) p.rect(x + 2, y, 2, 1, '').pts([[x + 3, y], [x + 4, y]], d);
    if (asleep || s.eyes === 'blink') p.pts([[x + 4, y + 2], [x + 5, y + 2]], pal.e);
    else if (s.eyes === 'happy') p.pts([[x + 4, y + 2], [x + 5, y + 1], [x + 6, y + 2]], pal.e);
    else p.px(x + 5, y + 2, pal.e);
    if (s.mouth) p.pts([[x + 8, y + 5], [x + 9, y + 6]], MOUTH);
  };
  if (s.pose === 'sit' || s.pose === 'sleep') {
    // Lying down like a loaf, front paws out; asleep the head rests lower.
    const asleep = s.pose === 'sleep';
    p.ell(asleep ? 13 : 14, asleep ? 18.8 : 18.4, asleep ? 9.6 : 9, asleep ? 3.9 : 4.2, o); // body
    p.pts([[9, 15], [12, 15], [15, 15]], d); // fur texture
    if (asleep) p.rect(6, 22, 5, 1, o).pts([[6, 20], [7, 19], [8, 18], [9, 18]], d); // a hind foot and its thigh
    else p.rect(19, 21, 5, 2, far).rect(17, 21, 5, 2, o); // front paws
    head(18, asleep ? 16 : 10, asleep); // (asleep: chin on the ground)
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // Surprisingly quick: a barrel galloping on little legs, head perfectly level and calm.
    const g = running(p, s, GALLOP, { hip: [9.2, 14.6], sh: [17.6, 14.2], r: [4.3, 4.5, 4], legs: [6.5, 6], reach: 0.7, flex: 0, rock: 0.9, coat: o, near: o, far });
    g.legs('far');
    g.body();
    g.marks([[0.2, 3], [0.5, 4], [0.8, 3]], d);
    g.legs('near');
    s = { ...s, eyes: s.eyes === 'blink' ? 'blink' : 'open', mouth: false };
    head(19, 7);
    return p.outline(k);
  }
  const b: Build = { back: 8, front: 18, top: 17, near: o, far };
  legs(p, s, b, 'far');
  p.ell(14, 14, 9.2, 4.6, o); // body
  p.pts([[9, 11], [12, 10], [15, 10]], d);
  legs(p, s, b, 'near');
  head(19, 7);
  return p.outline(k);
}

// ── Bunny: hops, with long ears and a cotton tail ──
function bunny(s: Pose): Pix {
  const o = '#d6bf9e', d = '#b0926c', w = '#fffaf2', pk = '#ffb3c1', e = '#2a1d12', n = '#ff8fa3', k = '#4a3826';
  const p = new Pix();
  if (s.pose === 'jump') {
    p.ell(9, 15.4, 1.8, 1.8, w); // cotton tail
    p.thick([[10, 17], [8, 19], [6, 20]], o); // hind legs stretched back
    p.rect(5, 21, 3, 1, o);
    p.ell(15, 15.6, 6, 3, o); // body, stretched out
    p.pts([[21, 18], [22, 19], [23, 19]], o); // front paws reaching
    p.ell(21.4, 12, 3.2, 2.8, o); // head
    p.thick([[18, 9], [16, 8], [14, 7]], d).thick([[19, 10], [17, 9], [15, 8]], o).pts([[16, 9], [17, 10]], pk); // ears swept back
    dot(p, [22, 11], s.eyes, e);
    p.px(24, 12, n);
    if (s.mouth) p.px(23, 13, MOUTH);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    // Curled up in a loaf: its long hind feet tucked under it, pointing forward like its front paws, its head down on
    // them and its ears laid flat along its back.
    p.ell(8.6, 18.2, 1.8, 1.8, w); // cotton tail
    p.ell(14.2, 18.6, 5.8, 3.8, o).ell(11.6, 19, 3.2, 3.2, o).pts([[11, 19], [12, 20], [11, 20], [12, 18]], d); // round back, and its thigh
    p.rect(10, 21, 7, 2, d).rect(15, 22, 2, 1, w); // hind foot, tucked forward under it
    p.rect(18, 21, 6, 2, o).rect(22, 22, 2, 1, w); // front paws
    p.ell(20.6, 17.6, 3.5, 3, o).ell(22.4, 19, 1.7, 1.3, w); // head down on them
    p.thick([[18, 14], [16, 13], [14, 13], [12, 14]], d).thick([[19, 15], [17, 15], [15, 14], [13, 14], [11, 15]], o).pts([[17, 15], [16, 15], [15, 15], [14, 15]], pk); // ears laid back
    p.pts([[20, 17], [21, 18], [22, 17]], e).px(24, 18, n);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // Flat out: the long hind feet swing past the front ones, then fling it forward, ears pinned back.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [11, 16.4], sh: [17.4, 16.4], r: [3.5, 2.9, 2.5], legs: [8.5, 5.5], reach: 0.85, flex: 1, rock: 1, coat: o, near: o, far: d, farPaw: d });
    p.ell(g.hip[0] - 3.6, g.hip[1] - 1.6, 1.7, 1.7, w); // cotton tail
    g.legs('far');
    g.body();
    g.legs('near');
    const [fx, fy] = g.feet.hind[0];
    p.rect(st === 3 || st === 4 ? fx - 1 : fx, fy, 3, 1, o); // long hind foot
    const [hx, hy] = [g.sh[0] + 3.4, g.sh[1] - 3.8];
    const x = Math.round(hx), y = Math.round(hy), up = st === 4 || st === 5 ? 1 : 0;
    p.thick([[x - 2, y - 3], [x - 4, y - 5 - up], [x - 6, y - 6 - up]], d).thick([[x - 3, y - 2], [x - 5, y - 3 - up], [x - 7, y - 4 - up], [x - 8, y - 4 - up * 2]], o).pts([[x - 4, y - 2], [x - 5, y - 2 - up], [x - 6, y - 3 - up]], pk); // ears streaming back
    p.ell(hx, hy, 3.2, 2.7, o); // head
    dot(p, [x, y - 1], s.eyes, e);
    p.px(x + 2, y, n);
    return p.outline(k);
  }
  // Sitting (also between hops): a round rear, the back sloping up to the head.
  p.ell(9.4, 17, 1.8, 1.8, w); // cotton tail
  p.ell(13.4, 18.6, 4.4, 4, o); // haunch
  p.ell(16.4, 18.2, 4, 3.6, o); // body
  p.ell(18.8, 16, 2.4, 2.8, o); // chest
  p.ell(11.6, 19.6, 1.6, 1.6, d); // thigh shading
  p.rect(11, 21, 7, 2, o).rect(16, 22, 2, 1, w); // long hind foot
  p.rect(19, 19, 2, 4, o).px(20, 22, w); // front paw
  p.ell(20.6, 13.4, 3.4, 3, o); // head
  p.ell(21.8, 15, 1.6, 1.2, w); // muzzle
  // Ears angled back from the top of the head: the far one darker, the near one pink inside.
  p.thick([[17, 10], [16, 8], [16, 6], [15, 4]], d);
  if (s.ear) p.thick([[19, 10], [17, 9], [15, 9]], o).pts([[17, 10], [16, 10]], pk); // near ear flopped back
  else p.thick([[19, 10], [18, 8], [18, 6], [17, 4]], o).pts([[19, 8], [19, 7], [18, 6], [18, 5]], pk);
  dot(p, [21, 12], s.eyes, e);
  p.px(23, 14, n);
  if (s.mouth) p.px(22, 15, MOUTH);
  return p.outline(k);
}

// ── Frog: big leaps, and a long tongue for flies (`fire` = the tongue snapping out) ──
function frog(s: Pose): Pix {
  const g = '#6cc04a', G = '#3f8a2e', y = '#eef3a0', e = '#151515', W = '#ffffff', k = '#1f4a16';
  const p = new Pix();
  const eyes = (x: number, yy: number, asleep = false) => {
    p.ell(x + 0.5, yy + 0.5, 1.7, 1.7, g).ell(x + 3.5, yy + 0.5, 1.7, 1.7, g); // eye bumps
    if (asleep || s.eyes === 'blink') p.pts([[x - 1, yy], [x, yy], [x + 1, yy], [x + 2, yy], [x + 3, yy], [x + 4, yy]], G);
    else if (s.eyes === 'happy') p.pts([[x - 1, yy], [x, yy - 1], [x + 1, yy], [x + 2, yy], [x + 3, yy - 1], [x + 4, yy]], e);
    else p.pts([[x, yy], [x + 3, yy]], W).pts([[x, yy + 1], [x + 3, yy + 1]], e).pts([[x + 1, yy], [x + 4, yy]], e);
  };
  if (s.pose === 'jump') {
    p.thick([[11, 16], [9, 18], [7, 20]], g).rect(5, 21, 3, 1, g); // legs flung back
    p.ell(16, 15, 5.4, 3, g); // body
    p.ell(16.4, 16.8, 3.6, 1.2, y); // belly
    p.pts([[21, 17], [22, 18], [23, 18]], g); // arms out front
    p.pts([[13, 13], [15, 14]], G); // spots
    eyes(17, 12);
    if (s.mouth) p.pts([[20, 16], [21, 16]], MOUTH);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // Frogs don't run: one huge leap after another. Launch · full stretch · legs folding, arms out · landing.
    const st = s.step ?? 0;
    if (st === 0) {
      p.thick([[12, 15], [10, 17], [9, 18], [7, 20]], g).rect(4, 22, 5, 1, g); // hind legs shoving off
      p.thick([[13, 16], [12, 18], [10, 20]], G).rect(8, 22, 4, 1, G);
      p.ell(14.6, 13.6, 3.6, 2.8, g).ell(18, 11.4, 3.8, 2.8, g); // pitched up
      p.ell(17.4, 13.8, 2.8, 1.3, y);
      p.pts([[18, 15], [17, 16], [16, 16]], g); // arms pressed to its sides
      eyes(18, 8);
    } else if (st === 1) {
      p.thick([[11, 14], [9, 15], [7, 15], [5, 16], [3, 16]], g).rect(0, 16, 3, 1, g).px(0, 15, g).px(0, 17, g); // legs dead straight behind, toes spread
      p.thick([[11, 15], [8, 17], [5, 18]], G).rect(2, 19, 3, 1, G);
      p.ell(15, 14, 4.8, 2.4, g).ell(20, 13, 3.6, 2.5, g);
      p.ell(18, 15.2, 4, 1.1, y);
      p.pts([[17, 16], [16, 17], [15, 17]], g);
      eyes(20, 10);
    } else if (st === 2) {
      p.thick([[11, 14], [9, 13], [8, 15], [6, 17]], g).rect(4, 19, 3, 1, g); // knees folding back up
      p.ell(15, 14.4, 4.6, 2.8, g).ell(19.6, 14.6, 3.5, 2.6, g);
      p.ell(18, 16.2, 3.6, 1.1, y);
      p.thick([[21, 16], [23, 17]], g).rect(24, 19, 3, 1, g).px(27, 18, g); // arms reaching for the ground
      eyes(19, 11);
    } else {
      p.thick([[11, 15], [9, 16], [11, 18]], g).rect(8, 20, 4, 1, g);
      p.ell(14, 15.4, 4.4, 3, g).ell(18.6, 17.4, 3.6, 2.6, g); // tipped onto its arms
      p.ell(17, 19, 3.2, 1.1, y);
      p.rect(20, 18, 2, 4, g).rect(20, 22, 4, 1, g);
      eyes(18, 14);
    }
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    // Squatting low, hands and feet tucked under, eyes drawn down into its head.
    p.ell(15, 19.6, 6, 2.9, g).ell(19, 19, 3.6, 2.4, g);
    p.ell(11.6, 20, 3.2, 2.4, g).pts([[9, 19], [10, 18], [11, 18], [12, 18], [13, 19]], G); // folded leg
    p.rect(9, 22, 5, 1, g).rect(19, 22, 3, 1, g);
    p.ell(18, 21.4, 3.4, 0.9, y);
    p.pts([[14, 18], [16, 18]], G);
    eyes(17, 15, true);
    p.pts([[16, 16], [17, 16], [20, 16], [21, 16]], k).pts([[20, 20], [21, 20], [22, 19]], G);
    return p.outline(k);
  }
  p.ell(15.4, 19, 5.4, 3.4, g); // body
  p.ell(19.4, 17, 3.4, 2.4, g); // head
  p.ell(12, 19.8, 3.2, 2.4, g).pts([[10, 18], [11, 18], [12, 18]], G); // folded back leg
  p.rect(9, 22, 6, 1, g); // back foot
  p.rect(20, 20, 1, 3, g).rect(20, 22, 3, 1, g); // front leg
  p.ell(17.6, 20.8, 3.6, 1.2, y); // belly
  p.pts([[14, 16], [16, 16], [13, 17]], G); // spots
  eyes(17, 14);
  p.pts([[19, 18], [20, 18], [21, 18], [22, 17]], s.mouth || s.fire ? MOUTH : G); // a smile (open when happy)
  p.outline(k);
  // A tongue snapping out (for a fly) — drawn after the outline so it stays thin.
  if (s.fire) p.pts([[23, 17], [24, 17], [25, 17], [26, 17], [27, 17]], TONGUE).rect(28, 16, 2, 2, TONGUE);
  return p;
}

// ── Penguin: waddles, and belly-slides when excited ──
function penguin(s: Pose): Pix {
  const b = '#3c4658', B = '#2a3140', w = '#f4f6f8', o = '#f29b38', e = '#111111', k = '#141820';
  const p = new Pix();
  const face = (x: number, y: number, asleep = false) => {
    p.px(x - 1, y, w).px(x - 1, y - 1, w);
    if (asleep) p.pts([[x - 1, y], [x, y]], e);
    else dot(p, [x, y], s.eyes, e);
  };
  if (s.pose === 'sleep') {
    // On its feet, hunched, its bill tucked away behind a flipper.
    p.ell(16, 15.6, 5, 6.4, b).ell(18.2, 16.8, 2.7, 4.8, w);
    p.ell(15.4, 10.4, 3.4, 3, b);
    p.pts([[13, 11], [14, 12], [15, 12], [13, 12]], w).pts([[14, 10], [15, 10]], '#c9d2de').pts([[12, 11], [11, 12], [12, 12]], o);
    p.thick([[11, 13], [11, 15], [10, 17]], B);
    p.rect(13, 22, 3, 1, o).rect(17, 22, 3, 1, o);
    return p.outline(k);
  }
  if (s.pose === 'slide') {
    const asleep = false;
    p.ell(15, 19.6, 8, 2.8, b); // lying on its belly
    p.ell(15.6, 21, 6.4, 1.2, w);
    // Tobogganing: it rows itself along with its flippers and kicks with its feet.
    const row = asleep || s.step === undefined ? -1 : s.step % 4;
    if (row === 0) p.thick([[14, 17], [16, 15], [18, 14]], B); // flipper reaching forward
    else if (row === 1) p.thick([[13, 18], [14, 20], [15, 21]], B); // …digging in
    else if (row === 2) p.thick([[12, 18], [10, 19], [8, 20]], B); // …shoving back
    else p.thick([[11, 18], [9, 17]], B); // …swept back, gliding
    if (row === 1 || row === 2) p.pts([[6, 21], [5, 22], [4, 22], [7, 20], [5, 20]], o); // feet pushing
    else p.pts([[6, 21], [7, 21], [6, 20]], o); // feet trailing
    p.ell(22, 18.2, 2.8, 2.6, b); // head
    face(23, 17, asleep);
    p.pts([[25, 18], [26, 18], [25, 19]], o); // beak
    if (s.mouth) p.px(25, 19, MOUTH);
    return p.outline(k);
  }
  const st = s.pose === 'walk' ? (s.step ?? 0) % 4 : -1;
  p.ell(16, 15, 4.6, 6.8, b); // body
  p.ell(17.6, 16.2, 2.8, 5, w); // belly
  // Feet: they alternate as it waddles.
  p.rect(13, st === 1 ? 21 : 22, 3, 1, o).rect(17, st === 3 ? 21 : 22, 3, 1, o);
  // Flipper: down at its side, out when it hops or is happy.
  if (s.pose === 'jump' || s.mouth) p.thick([[12, 13], [10, 12], [9, 11]], B);
  else p.thick([[12, 13], [11, 15], [11, 17]], B);
  face(18, 10);
  p.pts([[20, 11], [21, 11], [22, 11], [20, 12], [21, 12]], o); // beak
  if (s.mouth) p.px(21, 12, MOUTH);
  return p.outline(k);
}

// ── Little bird: flutters about, perches on its friends ──
function bird(s: Pose): Pix {
  const b = '#4aa3df', B = '#2f78b0', y = '#f6d55c', w = '#ffffff', e = '#111111', o = '#f29b38', k = '#173a55';
  const p = new Pix();
  if (s.pose === 'walk') {
    // Flying: wing up · level · down · level.
    const wing = (s.step ?? 0) % 4;
    p.thick([[11, 14], [9, 14]], B); // tail
    p.ell(15.6, 14.4, 3.8, 2.4, b);
    p.ell(16, 15.6, 2.6, 1, y);
    p.ell(19.2, 12.8, 2.4, 2.2, b).px(19, 13, w);
    dot(p, [20, 12], s.eyes, e);
    p.pts([[22, 13], [23, 13]], o);
    if (wing === 0) p.pts([[14, 12], [14, 11], [13, 10], [13, 9], [12, 8], [15, 11], [14, 10]], B);
    else if (wing === 2) p.pts([[14, 16], [14, 17], [13, 18], [13, 19], [15, 17]], B);
    else p.pts([[11, 12], [12, 12], [13, 12], [14, 12], [15, 12], [12, 11]], B);
    if (s.mouth) p.px(22, 14, MOUTH);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    // Fluffed into a ball on one leg, its beak buried in the feathers of its back.
    p.ell(16, 17.8, 4.6, 3.8, b).ell(17.6, 19.4, 2.8, 1.8, y);
    p.ell(16.4, 14.6, 2.6, 2.3, b);
    p.pts([[14, 15], [15, 15]], w).pts([[15, 14], [16, 14]], e).px(13, 15, o);
    p.ell(13.4, 17.6, 2.4, 1.8, B).pts([[11, 19], [10, 20], [10, 19]], B); // wing and tail
    p.pts([[16, 22], [17, 22]], o);
    return p.outline(k);
  }
  // Perched.
  p.thick([[12, 19], [10, 20]], B); // tail
  p.ell(16, 19, 3.6, 2.8, b); // body
  p.ell(17, 20.2, 2.4, 1.4, y); // yellow belly
  p.ell(14.8, 18.6, 2.2, 1.4, B); // folded wing
  if (s.pose === 'jump') p.pts([[13, 16], [12, 15]], B); // wings flicked up
  p.ell(18.6, 15.8, 2.4, 2.2, b); // head
  p.px(19, 16, w);
  dot(p, [19, 15], s.eyes, e);
  p.pts([[21, 16], [22, 16]], o); // beak
  if (s.mouth) p.px(21, 17, MOUTH);
  p.pts([[15, 22], [17, 22]], o); // feet
  return p.outline(k);
}

// ── Owl: sleeps by day, flies at night ──
/** The left wing (the right one is its mirror): [top row, drawing]. Up · level · down. */
const OWL_WINGS: [number, string[]][] = [
  [4, ['.dd.........', 'dddd........', 'ddddd.......', '.ddddd......', '..dldddd....', '...ddlddddd.', '.....ddddddd', '.......ddddd']],
  [10, ['ddd.........', 'dddddddddd..', '.ddldldldddd', '...ddddddddd', '.....ddddddd']],
  [11, ['.......ddddd', '.....dddddd.', '...ddldddd..', '..dddddd....', '..dddd......', '..ddd.......', '...d........']],
];
function owl(s: Pose): Pix {
  const o = '#8b6844', l = '#d8bc92', d = '#5e432a', y = '#f4c84a', e = '#111111', bk = '#e09a3a', k = '#2e2014';
  const p = new Pix();
  const face = (asleep: boolean, top: number) => {
    p.ell(14, top + 4.4, 2.4, 2.3, l).ell(18, top + 4.4, 2.4, 2.3, l); // face discs
    if (asleep || s.eyes === 'blink') p.pts([[13, top + 4], [14, top + 4], [17, top + 4], [18, top + 4]], d);
    else if (s.eyes === 'happy') p.pts([[12, top + 4], [13, top + 3], [14, top + 4], [17, top + 4], [18, top + 3], [19, top + 4]], e);
    else p.rect(13, top + 3, 2, 2, y).rect(17, top + 3, 2, 2, y).px(14, top + 4, e).px(18, top + 4, e);
    p.pts([[16, top + 5], [16, top + 6]], bk); // beak
    if (s.mouth) p.px(16, top + 7, MOUTH);
    const tuft = s.ear ? 1 : 0;
    p.pts([[12, top - tuft], [12, top + 1], [13, top + 1], [20, top - tuft], [20, top + 1], [19, top + 1]], d); // ear tufts
  };
  if (s.pose === 'walk') {
    // Flying, wings spread: up · level · down · level.
    const wing = (s.step ?? 0) % 4;
    const [wy, rows] = OWL_WINGS[wing === 3 ? 1 : wing];
    p.stamp(1, wy, rows, { d, l }).stamp(32 - 1 - rows[0].length, wy, rows.map((r) => [...r].reverse().join('')), { d, l });
    p.ell(16, 14.6, 4.6, 5, o).ell(16, 15.8, 2.8, 3.4, l);
    p.ell(16, 9.6, 4.6, 3.8, o);
    face(false, 6);
    p.pts([[15, 15], [17, 16], [15, 17]], d); // speckles
    p.pts([[14, 20], [15, 20], [17, 20], [18, 20]], bk); // talons tucked
    return p.outline(k);
  }
  const asleep = s.pose === 'sleep';
  p.ell(16, 17.4, asleep ? 5.4 : 5, 5.4, o); // body
  p.ell(16, 18.6, 3.2, 3.6, l); // belly
  p.pts([[15, 17], [17, 18], [15, 19], [17, 20]], d); // speckles
  const out = s.pose === 'jump' ? 1 : 0;
  p.ell(11.4 - out, 17, 1.6, 3.6, d).ell(20.6 + out, 17, 1.6, 3.6, d); // wings at its sides
  p.ell(16, asleep ? 12.4 : 10.6, 5, 4, o); // head (asleep, sunk into its feathers)
  face(asleep, asleep ? 8 : 6);
  p.pts([[14, 22], [15, 22], [17, 22], [18, 22]], bk); // feet
  if (!s.fire) return p.outline(k);
  // Reading: round glasses, and a book held open in front of it (now and then it turns a page).
  for (const x of [12, 16]) p.rect(x, 8, 4, 1, k).rect(x, 11, 4, 1, k).rect(x, 9, 1, 2, k).rect(x + 3, 9, 1, 2, k);
  p.px(11, 9, k).px(20, 9, k);
  const cover = '#b5483a', paper = '#fbf6e6', ink = '#b9ae94';
  p.rect(9, 17, 15, 6, cover).rect(10, 16, 6, 6, paper).rect(17, 16, 6, 6, paper).rect(16, 17, 1, 6, cover);
  for (const y of [17, 19]) p.rect(11, y, 4, 1, ink).rect(18, y, 4, 1, ink);
  if ((s.step ?? 0) % 2) p.thick([[17, 15], [16, 14]], paper).rect(16, 16, 2, 5, paper); // the page coming over
  return p.outline(k);
}


// ── Dragon: a great old wyrm in miniature: long neck, crocodile snout, swept-back horns, spines,
//    huge bat wings and two legs. Jade with copper wings. `fire` = its chest glowing as the fire builds ──
const DRAGON_HEAD = [
  'hh.........',
  '.hhh.......',
  '..hhhgGg...',
  'hhhggggggGg',
  '..Ggggggggg',
];
/** Where its mouth is, in pixels from the top left of the sprite (for the fire). */
export const DRAGON_MOUTH = { fly: [30, 7], sit: [28, 7] } as const;
/** The same while it glides with its neck stretched out, pointing `down` (see Pose). */
export const glideMouth = (down: number): [number, number] => [35, NECK_Y + (35 - NECK_X) * down];
/** Where its outstretched neck leaves its chest. */
const NECK_X = 17.5;
const NECK_Y = 12;
function dragonHead(p: Pix, x: number, y: number, s: Pose, pal: Palette, asleep = false) {
  p.stamp(x, y, DRAGON_HEAD, pal);
  if (s.ear) p.px(x, y, '').px(x + 1, y, pal.h); // a horn flicks
  if (asleep || s.eyes === 'blink') p.pts([[x + 5, y + 3], [x + 6, y + 3]], pal.e);
  else if (s.eyes === 'happy') p.pts([[x + 5, y + 3], [x + 6, y + 2], [x + 7, y + 3]], pal.e);
  else p.px(x + 5, y + 3, '#ffe04a').px(x + 6, y + 3, pal.e); // a golden, slit-pupilled eye
  if (s.mouth) {
    // Jaws open: teeth above, the lower jaw dropped.
    p.pts([[x + 5, y + 5], [x + 6, y + 5], [x + 7, y + 5], [x + 9, y + 5]], s.fire ? '#ff9a3d' : MOUTH).pts([[x + 8, y + 5], [x + 10, y + 5]], pal.h);
    p.pts([[x + 3, y + 5], [x + 4, y + 5], [x + 4, y + 6], [x + 5, y + 6], [x + 6, y + 6], [x + 7, y + 6], [x + 8, y + 6]], pal.y);
  } else p.pts([[x + 3, y + 5], [x + 4, y + 5], [x + 5, y + 5], [x + 6, y + 5], [x + 7, y + 5], [x + 8, y + 5], [x + 9, y + 5]], pal.y);
}
type Pt = [number, number];
/** A bat wing: an arm from the shoulder to the wrist, fingers fanning back, and skin scalloped between. */
function batWing(p: Pix, shoulder: Pt, wrist: Pt, tips: Pt[], root: Pt, bone: string, skin: string) {
  const edge: Pt[] = [];
  tips.forEach((t, i) => {
    edge.push(t);
    const n = tips[i + 1] ?? root;
    const mid: Pt = [(t[0] + n[0]) / 2, (t[1] + n[1]) / 2];
    edge.push([mid[0] + (wrist[0] - mid[0]) * 0.28, mid[1] + (wrist[1] - mid[1]) * 0.28]);
  });
  p.poly([shoulder, wrist, ...edge, root], skin);
  for (const t of tips) p.line(wrist, t, bone);
  p.line(shoulder, wrist, bone).line([shoulder[0] - 1, shoulder[1]], [wrist[0] - 1, wrist[1]], bone);
}
/** Wing beats: up · level · down. [wrist, finger tips] */
const BEATS: [Pt, Pt[]][] = [
  [[12.5, 1.5], [[2.5, 0.5], [0.5, 6], [4, 11]]],
  [[9.5, 6], [[0.5, 5], [0.5, 10], [5, 13]]],
  [[11, 19], [[3.5, 22.5], [1.5, 18.5], [4.5, 15]]],
];
/** Climbing hard: wings thrown right up, swept all the way down, then brought back up half folded. */
const STROKES: [Pt, Pt[]][] = [
  [[13.5, 0], [[6.5, -7.5], [1, -3.5], [4, 5.5]]],
  [[9.5, 2.5], [[-2.5, -3.5], [-5, 3.5], [2, 9.5]]],
  [[7.5, 8.5], [[-8, 7], [-6, 12.5], [2.5, 14]]],
  [[9, 16.5], [[-4, 20.5], [-1.5, 23.5], [5, 18.5]]],
  [[12.5, 20.5], [[6.5, 27.5], [2.5, 24.5], [6, 18]]],
  [[9.5, 17], [[4, 25], [2, 21], [6.5, 16.5]]],
  [[8, 10.5], [[2.5, 18], [1, 14], [6, 14]]],
  [[10.5, 3.5], [[2, 8.5], [1.5, 4], [6, 11.5]]],
];
/** Wings spread to glide, riding the air: [near wrist, near tips, far wrist, far tips], rising a touch and settling. */
const GLIDES: [Pt, Pt[], Pt, Pt[]][] = [
  [[9.5, 6], [[-7.5, 5], [-7, 8.5], [-1, 11.5]], [21, 5], [[8, 2], [8.5, 5.5], [12, 9]]],
  [[9.5, 7], [[-7.5, 7], [-6.5, 10], [0, 12.5]], [21, 6], [[8, 3.5], [8.5, 6.5], [12, 9.5]]],
];
function dragon(s: Pose): Pix {
  const pal: Palette = { g: '#35ab9a', G: '#1d7173', y: s.fire ? '#ffb02e' : '#e9c07a', e: '#0c1f22', h: '#f3e6c8' };
  const { g, G, y, h } = pal;
  const skin = '#c9774a', farSkin = '#8a4a30', farBone = '#164f54', k = '#0b2a2f';
  let p = new Pix();
  /** The fire building: light between the scales of its chest and up its throat. */
  const ember = (list: XY[]) => s.fire && p.pts(list, '#ff6a2b');
  const neck = (list: [number, number, number][]) => list.forEach(([x, yy, r]) => p.ell(x, yy, r, r, g));
  if (s.pose === 'sleep' && !s.step) {
    // Coiled up like something asleep on its gold: a wing over its back, its neck brought round, its tail in front of its nose.
    p.ell(15.4, 17.4, 9.6, 5.2, g);
    p.pts([[18, 11], [21, 12], [23, 13]], h);
    batWing(p, [22, 14], [16.5, 9.5], [[4.5, 13.5], [5, 17.5], [10, 18.5]], [18, 18], G, skin); // a wing for a blanket
    neck([[23, 16, 2.4], [24, 18, 2.3], [23, 20, 2], [21.4, 20.4, 1.8]]);
    const jaw = Object.fromEntries([...'hgG'].map((c) => [c, k]));
    for (const [dx, dy] of [[-1, 0], [0, -1]]) p.stamp(11 + dx, 17 + dy, DRAGON_HEAD.map((row) => [...row].reverse().join('')), jaw);
    p.tuck(11, 17, DRAGON_HEAD, pal, G).pts([[12, 22], [13, 22], [14, 22], [15, 22], [16, 22], [17, 22], [18, 22]], y).pts([[15, 20], [16, 20]], pal.e);
    p.line([6, 20], [10, 19], G).thick([[5, 18], [4, 19], [3, 20], [4, 21], [6, 21], [8, 21]], g).pts([[5, 20], [6, 20], [7, 20], [10, 22], [10, 21], [10, 20], [11, 22]], G); // tail wrapped round the front
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(13.4, 18.6, 7, 3.8, g); // curled up
    p.pts([[17, 14]], h);
    batWing(p, [16, 16], [12, 12.5], [[3.5, 15], [4, 18.5], [8, 20]], [14, 19], G, skin); // a wing for a blanket
    neck([[18.6, 18, 2.2], [20, 19, 1.8]]);
    p.thick([[6, 20], [8, 21], [10, 21], [12, 21], [14, 21], [16, 21]], g).pts([[18, 22], [19, 21], [19, 22]], G); // tail wrapped round the front
    dragonHead(p, 18, 16, { ...s, ear: false, mouth: false }, pal, true);
    return p.outline(k);
  }
  const sway = [0, 1, -1][s.tail ?? 0];
  if (s.pose === 'sit') {
    // Perched upright on its two legs, wings folded, neck held high.
    p.thick([[10, 20], [8, 20], [6, 21], [4, 21]], g).pts([[3, 21], [2, 20], [2, 21], [1, 19 + sway], [1, 20], [0, 18 + sway]], G); // long tail on the ground
    batWing(p, [16, 12], [13.5, 5.5], [[5.5, 14], [4.5, 18], [8, 19]], [12, 17], farBone, farSkin); // far wing
    p.ell(13, 18, 4, 4, g); // haunch
    p.ell(16, 14.6, 3, 4.4, g); // chest
    neck([[17.6, 10.6, 2], [18.2, 8.6, 1.7], [18.4, 7, 1.6]]);
    p.ell(17.6, 15.4, 1.5, 3.2, y).pts([[17, 14], [18, 16], [17, 18]], '#c99a52'); // plated belly
    p.pts([[19, 12], [19, 11], [19, 10], [19, 9]], y); // throat
    ember([[18, 14], [17, 16], [18, 12], [19, 10]]);
    p.pts([[16, 6], [16, 8], [15, 10]], h); // spines down its neck
    batWing(p, [15.5, 13], [11, 6], [[3.5, 15], [3.5, 19], [8, 20]], [13, 18], G, skin); // near wing, folded
    p.rect(13, 19, 3, 3, g).rect(13, 22, 5, 1, g).pts([[15, 22], [17, 22]], h); // leg and claws
    dragonHead(p, 17, 2, s, pal);
    return p.outline(k);
  }
  // In the air. Swooping, it glides (step 4–5: wings spread and still) with its neck stretched out straight.
  const glide = s.pose === 'glide';
  const out = glide ? (s.neck ?? 1) : 0;
  const down = (s.down ?? 0) * out;
  const rise = s.pose === 'rise';
  if (glide) p = new Pix(8, 8);
  if (rise) p = new Pix(10, 6, 9, 6);
  const step = s.step ?? 0;
  const spread = glide && step >= 4 ? GLIDES[step % 2] : null;
  const wing = step % 4; // 0 up · 1 level · 2 down · 3 level
  const [wrist, tips] = spread ?? (rise ? STROKES[step % 8] : BEATS[wing === 3 ? 1 : wing]);
  const shift = ([x, yy]: Pt): Pt => [x + 4, yy + (!rise && wing === 2 ? -1 : 0.5)];
  if (spread) batWing(p, [18.5, 12], spread[2], spread[3], [13, 13], farBone, farSkin);
  else batWing(p, [18, 12], shift(wrist), tips.map(shift), [14, 13], farBone, farSkin); // far wing
  // A long tail, tapering to a barb.
  p.ell(9.6, 14, 2, 1.6, g).ell(7.4, 14.8 + sway * 0.3, 1.6, 1.3, g).rect(4, 15 + sway, 2, 2, g).rect(2, 15 + sway, 2, 1, g);
  p.pts([[1, 14 + sway], [0, 13 + sway], [0, 15 + sway], [1, 15 + sway]], G);
  p.ell(13.4, 13.2, 4.8, 2.6, g); // slim body
  p.ell(16.8, 12.8, 2.8, 2.8, g); // deep chest
  if (glide) p.thick([[11, 15], [9, 16], [7, 16]], G).pts([[5, 16], [5, 17], [6, 18]], h); // legs tucked back
  else p.thick([[12, 15], [10, 17], [9, 18]], G).pts([[8, 20], [9, 20], [10, 20]], h); // legs trailing
  if (out) {
    // From its usual curve to one straight line from chest to snout. Drawn level, then sloped to where it's aiming.
    const to = (x0: number, x1: number) => x0 + (x1 - x0) * out;
    const n = new Pix(8, 8);
    const spots: [Pt, Pt, number][] = [[[19, 11], [19.5, 12], 1.9], [[20.4, 9.4], [22.5, 12], 1.7], [[21, 7.8], [25.5, 12], 1.6]];
    const line = spots.map(([a, b, r]): [number, number, number] => [to(a[0], b[0]), to(a[1], b[1]), r]);
    line.forEach(([x, yy, r], i) => {
      const [nx, ny, nr] = line[i + 1] ?? [x, yy, r];
      for (let u = 0; u < 1; u += 0.25) n.ell(x + (nx - x) * u, yy + (ny - yy) * u, r + (nr - r) * u, r + (nr - r) * u, g);
    });
    for (let x = 18; x < 27; x++) {
      const low = [...Array(ART_H).keys()].reverse().find((yy) => n.g[yy][x + 8]);
      if (low !== undefined) n.px(x, low, s.fire && x % 2 ? '#ff6a2b' : y); // plated throat, the fire showing through
    }
    if (out > 0.6) n.pts([[19, 9], [21, 9]], h); // spines
    dragonHead(n, Math.round(to(19, 24)), Math.round(to(2, 8)), s, pal);
    n.g.forEach((row, yy) => row.forEach((c, i) => c && p.px(i - 8, yy + Math.round(Math.max(i - 8 + 0.5 - NECK_X, 0) * down), c)));
    p.pts([[12, 15], [13, 15], [14, 15], [15, 15], [16, 15], [17, 15], [18, 14]], y);
    ember([[15, 14], [17, 14], [18, 13]]);
    p.pts([[8, 12], [11, 10]], h);
  } else {
    neck([[19, 11, 1.9], [20.4, 9.4, 1.7], [21, 7.8, 1.6]]);
    p.pts([[12, 15], [13, 15], [14, 15], [15, 15], [16, 15], [17, 15], [18, 14], [19, 13]], y).pts([[20, 12], [21, 11], [22, 10], [22, 9]], y); // plated belly and throat
    ember([[15, 14], [17, 14], [18, 13], [20, 11], [21, 9]]);
    p.pts([[8, 12], [11, 10], [18, 8], [17, 10]], h); // spines
    dragonHead(p, 19, 2, s, pal);
  }
  batWing(p, [15.5, 12.5], wrist, tips, [10, 13.5], G, skin); // near wing
  return p.outline(k);
}

// ── Phoenix: a fire bird with a long flowing tail (`ash` = the pile it's reborn from) ──
const PHOENIX_WINGS: [number, number, string[]][] = [
  // up, level, down: [x, y, drawing]
  [6, 1, ['r..........', 'rr.r.......', 'rorrr......', '.roorr.r...', '.rgoorrr...', '..rgooorr..', '...rggooor.', '....rrgooo.', '......rooo.']],
  [5, 7, ['rrrr........', '.rroorrr....', '..rrgooorrr.', '....rggooooo', '......rrgooo', '........rrr.']],
  [9, 12, ['...rooo', '..rgooo', '..rgoor', '.rgoor.', '.rgor..', 'rgor...', 'ror....', 'rr.....']],
];
function phoenix(s: Pose): Pix {
  const o = '#f47a2f', r = '#cf3527', g = '#ffc93d', y = '#fff0a8', e = '#2a0d08', bk = '#f2b01e', k = '#5c1512';
  const p = new Pix();
  const sway = [0, 1, -1][s.tail ?? 0];
  /** A ribbon feather, tapering to a golden point. */
  const ribbon = (list: XY[], c: string) => {
    p.thick(list, c, g, 1);
    const [x, y2] = list[list.length - 1];
    p.px(x - 1, y2 + 1, g).px(x, y2, c);
  };
  if (s.pose === 'ash') {
    const st = (s.step ?? 0) % 4;
    if (st >= 2) {
      // A chick peeks out of the ashes.
      p.ell(16, 16.6, 2.8, 2.6, o).pts([[15, 13], [16, 12], [17, 13]], g);
      p.px(17, 16, e).pts([[19, 17], [20, 17]], bk);
      p.px(18, 18, '#ff9d8a');
    }
    p.ell(16, 21.6, 7, 2.2, '#8d8791').ell(15.4, 19.8, 4.2, 1.8, '#a9a3ad').ell(18, 21.8, 4, 1.2, '#6f6974');
    p.pts(st % 2 ? [[13, 20], [18, 21], [15, 22]] : [[12, 21], [16, 20], [19, 22]], '#ff8a3d'); // embers
    return p.outline('#332d38');
  }
  const head = (cx: number, cy: number, asleep = false) => {
    p.ell(cx, cy, 2.7, 2.5, o);
    // A crest of flame feathers.
    const x = Math.floor(cx), yy = Math.floor(cy);
    p.pts([[x - 2, yy - 2], [x - 3, yy - 3], [x - 3, yy - 4]], r).pts([[x - 1, yy - 3], [x - 1, yy - 4]], g).pts([[x, yy - 3], [x + 1, yy - 4]], s.ear ? r : g);
    p.px(x + 1, yy + 1, y); // pale cheek
    if (asleep) p.pts([[x, yy], [x + 1, yy]], e);
    else dot(p, [x + 1, yy - 1], s.eyes, e);
    p.pts([[x + 3, yy], [x + 4, yy], [x + 3, yy + 1]], bk); // beak
    if (s.mouth) p.px(x + 3, yy + 1, MOUTH);
  };
  if (s.pose === 'sleep') {
    // Roosting like any bird: head round, beak in the warm feathers of its back, its long tail let down.
    ribbon([[11, 19], [9, 20], [7, 21], [5, 21], [3, 21], [1, 20]], r);
    ribbon([[10, 18], [8, 18], [6, 19], [4, 19]], o);
    p.ell(16, 17.8, 5.6, 4.6, o).ell(18.8, 18.6, 2.8, 3.4, g).px(19, 16, y).px(20, 18, y);
    p.ell(16.6, 12.8, 2.8, 2.6, o);
    p.pts([[18, 10], [19, 9], [20, 9]], r).pts([[17, 9], [18, 8]], g).pts([[19, 11], [20, 11]], g); // crest
    p.pts([[15, 13], [16, 13]], e).px(15, 14, y).pts([[13, 13], [12, 14], [13, 14]], bk);
    p.ell(13, 17.4, 3.6, 3, r).pts([[11, 16], [12, 17], [13, 18], [14, 18], [11, 18], [12, 19]], o); // over it, a wing
    p.pts([[16, 22], [17, 22]], bk);
    return p.outline(k);
  }
  if (s.pose !== 'walk') {
    // Perched upright, its long tail trailing behind.
    ribbon([[12, 18], [10, 19], [8, 20], [6, 21], [4, 21], [2, 20 + Math.min(sway, 0)]], r);
    ribbon([[12, 16], [10, 17], [8, 18], [6, 18 + sway], [4, 17 + sway]], o);
    p.ell(15.6, 16.6, 3.9, 4.4, o); // body
    p.ell(18, 12.2, 2.3, 3.4, o); // neck
    p.ell(17.8, 16.4, 2, 3, g).px(18, 15, y); // golden chest
    p.ell(13.8, 16.8, 2.4, 3.2, r).pts([[13, 16], [14, 17], [13, 18], [12, 18]], o); // folded wing
    if (s.pose === 'jump' || s.fire) p.stamp(4, 6, PHOENIX_WINGS[0][2], { r, o, g }); // wings flared
    p.pts([[15, 21], [15, 22], [16, 22], [18, 21], [18, 22], [19, 22]], bk); // legs
    head(19.4, 8.6);
    p.outline(k);
    if (s.fire) embers(p, s);
    return p;
  }
  // Flying: three ribbon tail feathers streaming behind, golden at the tips.
  ribbon([[10, 13], [8, 12], [6, 12 + sway], [4, 11 + sway], [2, 10 + sway]], r);
  ribbon([[11, 15], [9, 16], [7, 17], [5, 17 - sway], [3, 18 - sway], [1, 18 - sway]], r);
  ribbon([[10, 14], [8, 14], [6, 14], [4, 14], [2, 14 + sway]], o);
  const wing = (s.step ?? 0) % 4;
  const [wx, wy, rows] = PHOENIX_WINGS[wing === 3 ? 1 : wing];
  const pal: Palette = { r, o, g };
  if (wing === 0) p.stamp(wx + 4, wy, rows.map((row) => row.replace(/[og]/g, 'r')), pal); // far wing
  p.ell(15.6, 13.6, 4.8, 2.9, o); // body
  p.ell(18.6, 14, 2.6, 1.9, g); // golden chest
  p.ell(20, 11.6, 2.2, 2.4, o); // neck
  p.pts([[13, 16], [14, 17], [16, 16], [17, 17]], bk); // feet tucked
  head(22, 9.4);
  p.stamp(wx, wy, rows, pal);
  p.outline(k);
  if (s.fire) embers(p, s);
  return p;
}
/** Sparks drifting off the phoenix. */
function embers(p: Pix, s: Pose) {
  const t = ((s.step ?? 0) + (s.tail ?? 0)) % 2;
  const free = (x: number, y: number, c: string) => !p.g[y]?.[x] && p.px(x, y, c);
  for (const [x, y] of [[4, 5], [27, 4], [12, 2], [28, 15], [7, 8], [24, 19]] as XY[]) free(x, y + t, '#ffd166'), free(x + 1, y + 1 - t, '#ff8a3d');
}

// ── Unicorn: a little white pony with a pastel mane (`fire` = its horn glowing) ──
const UNI_HEAD = [
  '.w..w......',
  '.wwwwww....',
  'wwwwwwwww..',
  'wwwwwwwwwww',
  'wwwwwwwwwww',
  '.wwwwwwwsss',
  '...www.sss.',
];
function unicorn(s: Pose): Pix {
  const w = '#fdf9ff', sh = '#d8cdea', pk = '#ff9ecb', li = '#b69bff', bl = '#8ed4ff', e = '#35264d', hoof = '#a98bd0', k = '#54436f';
  const gold = s.fire ? '#fff6b8' : '#ffcf57', gold2 = s.fire ? '#ffe27a' : '#e0a52f';
  const p = new Pix();
  const sway = [0, 1, -1][s.tail ?? 0];
  const head = (x: number, y: number, asleep = false) => {
    p.stamp(x, y, UNI_HEAD, { w, s: sh });
    if (s.ear) p.px(x + 1, y, '').px(x, y + 1, w);
    if (asleep) p.pts([[x + 5, y + 3], [x + 6, y + 3]], e);
    else eye(p, [x + 6, y + 3], s.eyes, e);
    p.px(x + 7, y + 4, '#ffc2d8'); // blush
    p.px(x + 10, y + 4, sh);
    if (s.mouth) p.pts([[x + 8, y + 6], [x + 9, y + 6]], MOUTH);
    p.pts([[x + 5, y], [x + 6, y], [x + 7, y - 2], [x + 8, y - 4]], gold).pts([[x + 6, y - 1], [x + 7, y - 1], [x + 7, y - 3]], gold2); // horn
    p.pts([[x + 2, y], [x + 3, y], [x + 3, y + 1], [x + 4, y + 1], [x + 4, y + 2]], pk); // forelock
  };
  const glow = () => {
    if (!s.fire) return p;
    const t = (s.tail ?? 0) % 2;
    for (const [x, y] of [[21, 1], [30, 1], [30, 6], [14, 3]] as XY[]) if (!p.g[y + t]?.[x]) p.px(x, y + t, '#fff6b8');
    return p;
  };
  if (s.pose === 'sit' || s.pose === 'sleep') {
    // Ponies rest lying down, legs folded under them.
    const asleep = s.pose === 'sleep';
    p.thick([[7, 18], [5, 19], [4, 20], [2, 21]], li).thick([[7, 17], [5, 17], [3, 18 + sway], [2, 19 + sway]], pk);
    p.ell(13.6, 18.4, 7.4, 4, w).ell(13, 21.4, 6, 1.1, sh); // body
    p.rect(asleep ? 14 : 17, 21, 5, 2, w).rect(asleep ? 18 : 21, 21, 2, 2, hoof); // front leg folded
    p.rect(asleep ? 7 : 9, 21, 4, 2, w).rect(asleep ? 10 : 13, 21, 2, 2, hoof); // back leg
    const [hx, hy] = asleep ? [19, 16] : [17, 7];
    if (asleep) p.ell(18.4, 17, 3.2, 3, w).ell(20.6, 18, 2.4, 2.4, w); // its nose right down on the grass
    else p.ell(18.6, 14.6, 2.6, 4.4, w);
    head(hx, hy, asleep);
    if (asleep) p.thick([[19, 15], [17, 14], [15, 14]], pk).thick([[16, 16], [14, 16]], li).thick([[15, 18], [14, 19]], bl);
    else p.thick([[17, 7], [16, 9], [15, 11]], pk).thick([[15, 12], [14, 14]], li).thick([[14, 15], [13, 16]], bl);
    p.outline(k);
    return glow();
  }
  if (s.pose === 'run') {
    // A storybook gallop: level back, neck driving forward and back, mane and tail streaming.
    const st = s.step ?? 0;
    const g = running(p, s, GALLOP, { hip: [9.8, 13], sh: [17.2, 12.6], r: [3.2, 2.9, 3], legs: [10, 9.5], reach: 0.95, flex: 0, rock: 1, coat: w, near: w, far: sh, paw: hoof, farPaw: hoof });
    const from: [number, number] = [g.hip[0] - 3.4, g.hip[1] - 2.2];
    p.thick(snap(stream([from[0], from[1] + 2], 6, 1.4, -0.3, 2.6, st + 3, 0.8)), bl);
    p.thick(snap(stream([from[0], from[1] + 1], 6, 1.4, 0.1, 2.6, st + 1.5, 0.8)), li);
    p.thick(snap(stream(from, 6, 1.4, 0.5, 2.6, st, 0.8)), pk);
    g.legs('far');
    g.body();
    g.legs('near');
    const [hx, hy] = [18 + g.head[0], 5 + g.head[1]];
    p.ell(g.sh[0] + 1.6, g.sh[1] - 1.4, 2.6, 3, w).ell(g.sh[0] + 2.6 + g.head[0] * 0.5, g.sh[1] - 3.6 + g.head[1] * 0.5, 2.4, 2.8, w); // neck
    head(hx, hy);
    // The mane blown straight back off its neck.
    const ripple = [0, -1, -1, 0, 1, 1][st % RUN_FRAMES];
    p.thick([[hx - 1, hy], [hx - 3, hy - 1 + ripple], [hx - 5, hy - 1 + ripple]], pk).thick([[hx - 2, hy + 2], [hx - 4, hy + 1 - ripple], [hx - 6, hy + 2 - ripple]], li).thick([[hx - 3, hy + 4], [hx - 5, hy + 4 + ripple]], bl);
    p.outline(k);
    return glow();
  }
  // Flowing tail: three pastel locks.
  p.thick([[7, 12], [5, 12], [4, 14], [3, 16 + sway], [3, 18 + sway]], bl);
  p.thick([[7, 11], [5, 11], [3, 12], [2, 14 + sway], [1, 16 + sway]], li);
  p.thick([[7, 10], [5, 9], [3, 10], [2, 12 + sway]], pk);
  const b: Build = { back: 8, front: 17, top: 14, near: w, far: sh, paw: hoof, farPaw: hoof };
  legs(p, s, b, 'far');
  p.ell(13.8, 13, 7, 3.2, w); // body
  p.ell(10, 13.2, 3.4, 2.9, w); // hindquarters
  p.ell(14, 15.6, 4, 0.8, sh); // belly
  legs(p, s, b, 'near');
  p.ell(19, 10.4, 2.6, 3.8, w); // neck
  head(18, 5);
  p.thick([[18, 5], [17, 7]], pk).thick([[16, 8], [16, 10]], li).thick([[15, 11], [14, 12]], bl); // mane
  p.outline(k);
  return glow();
}

// ── Ghost: floats along, its hem rippling (mouth open = boo!) ──
function ghost(s: Pose): Pix {
  const w = '#f6f8ff', sh = '#cbd5ee', e = '#2b3050', pk = '#ffb9cb', k = '#5a668f';
  const p = new Pix();
  const asleep = s.pose === 'sleep';
  const top = asleep ? 10 : 4;
  const t = ((s.step ?? 0) + (s.tail ?? 0)) % 4;
  const hem = asleep ? 21 : 18;
  p.ell(16.5, top + 5.5, 5.6, 5.6, w);
  p.rect(11, top + 5, 11, hem - top - 5, w);
  for (let i = 0; i < 11; i++) {
    const wave = (i + t) % 4 < 2;
    if (wave) p.rect(11 + i, hem, 1, 2, w);
  }
  if (!asleep) p.pts([[10, 17], [9, 18], [10, 18], [10, 19], [9, 19]], w); // trailing wisp
  p.rect(11, top + 6, 1, hem - top - 6, sh).rect(12, hem - 4, 1, 4, sh); // shade down the back
  if (!asleep && s.mouth) {
    p.pts([[10, top + 5], [9, top + 4], [9, top + 3], [22, top + 5], [23, top + 4], [23, top + 3]], w); // arms up: boo!
    p.rect(17, top + 8, 2, 3, e).px(17, top + 10, '#ff8fa8');
  } else if (!asleep) {
    p.pts([[22, top + 7], [23, top + 7], [10, top + 8]], w); // little arms
    p.px(18, top + 8, e);
  }
  const ey = top + 5;
  if (asleep || s.eyes === 'blink') p.pts([[15, ey + 1], [16, ey + 1], [19, ey + 1], [20, ey + 1]], e);
  else if (s.eyes === 'happy' && !s.mouth) p.pts([[14, ey + 1], [15, ey], [16, ey + 1], [19, ey + 1], [20, ey], [21, ey + 1]], e);
  else p.rect(15, ey - 1, 2, 3, e).rect(19, ey - 1, 2, 3, e).px(16, ey - 1, w).px(20, ey - 1, w);
  p.px(14, ey + 2, pk).px(21, ey + 2, pk);
  return p.outline(k);
}

// ── Cerberus pup: a shaggy three-headed wolf with ember eyes and a chained greatsword on its
//    back (it catches fire when the pup is excited) ──
const CERB_HEAD = [
  '..o...o...',
  '.oho.oho..',
  '.oooooooo.',
  'Doooooooon',
  'DDDoollll.',
  '.DDDlll...',
];
/** Where the two heads behind sit, from the front one: one peeks out either side. */
const BEHIND: XY[] = [[-3, -4], [3, -3]];
/** Fur shades for each head: the two behind, then the front one. */
const SHADES: Palette[] = [{ o: '#63546c', h: '#9a7f9a', l: '#63546c' }, { o: '#5c4d64', h: '#917791', l: '#a895a6' }, {}];
function cerberus(s: Pose): Pix {
  const pal: Palette = { o: '#776680', D: '#463a52', h: '#b99bb8', l: '#d3bfd0', n: '#140d16' };
  const { o, D, h } = pal;
  const ember = '#ffa63d', hot = '#ff6a2b', steel = '#d5dae2', dull = '#8d96a5', gold = '#d9a441', link = '#c4b08a', mid = '#93809b', k = '#1c1522';
  const p = new Pix();
  const tail = s.tail ?? 0;
  const lit = !!s.mouth;
  /** Head n (0 and 1 are the far ones): rimmed in the outline color so the three stay apart. */
  const head = (n: number, x: number, y: number, eyes: Pose['eyes']) => {
    const rim = Object.fromEntries(Object.keys(pal).map((c) => [c, k]));
    const shade = SHADES[n]; // the ones behind are in shadow, so the front one stands out
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.stamp(x + dx, y + dy, CERB_HEAD, rim);
    p.stamp(x, y, CERB_HEAD, { ...pal, ...shade });
    if (eyes === 'blink') p.pts([[x + 4, y + 3], [x + 5, y + 3]], k);
    else if (eyes === 'happy') p.pts([[x + 4, y + 3], [x + 5, y + 2], [x + 6, y + 3]], ember);
    else p.px(x + 5, y + 2, ember).px(x + 5, y + 3, hot); // glowing eyes
    if (s.mouth && n === 2 && tail) p.pts([[x + 6, y + 5], [x + 6, y + 6]], TONGUE); // the front one pants
  };
  /** The greatsword slung across its back, from the hilt at (x, y) back to the point. */
  const sword = (x: number, y: number, len: number) => {
    for (let i = 0; i < len; i++) {
      const yy = y - Math.round(i * 0.36);
      p.px(x - i, yy, i === len - 1 ? dull : steel);
      if (i < len - 1) p.px(x - i, yy + 1, dull);
      if (lit && i > 1) {
        // Flames licking up off the blade.
        const f = (i + tail) % 3;
        p.px(x - i, yy - 1, f ? hot : ember);
        if (f === 1) p.px(x - i, yy - 2, hot);
      }
    }
    p.rect(x, y - 1, 1, 4, gold); // guard
  };
  /** A bushy wolf's tail: full in the middle, tapering to a dark point, with a ragged underside. */
  const brush = (list: [number, number][]) => {
    const size = [1.3, 1.8, 2.2, 1.9, 1.2];
    list.forEach(([x, y], i) => p.ell(x + 0.5, y + 0.5, size[i], size[i], i === 4 ? D : o));
    const [mx, my] = list[2];
    p.pts([[Math.floor(mx), Math.floor(my) + 2], [Math.floor(list[3][0]), Math.floor(list[3][1]) + 2]], D);
  };
  /** Strands of shaggy fur: short slanted strokes. */
  const fur = (list: XY[]) => list.forEach(([x, y]) => p.px(x, y, mid).px(x - 1, y + 1, mid));
  const calm = s.eyes ?? 'open';
  const left: Pose['eyes'] = calm === 'happy' ? 'happy' : s.ear ? 'blink' : 'open';
  const right: Pose['eyes'] = calm === 'happy' ? 'happy' : s.fire ? 'blink' : 'open';
  const chain = (list: XY[]) => list.forEach(([x, y], i) => p.px(x, y, i % 2 ? dull : link));
  // Three heads at the front: one in front covering most of the other two, which are staggered
  // behind it so their ears, brows and eyes show. Split up, each wolf has just the one.
  const heads = (x: number, y: number, a: Pose['eyes'], b: Pose['eyes'], c: Pose['eyes']) => {
    head(1, x + BEHIND[1][0], y + BEHIND[1][1], b);
    head(0, x + BEHIND[0][0], y + BEHIND[0][1], a);
    head(2, x, y, c);
  };
  const solo = s.solo;
  const armed = solo !== 2;
  if (s.pose === 'sleep') {
    if (armed) p.rect(3, 13, 2, 10, steel).rect(4, 13, 1, 10, dull).rect(1, 12, 6, 1, gold).rect(3, 9, 2, 3, D).px(3, 8, gold).px(4, 8, gold); // its sword, planted in the ground
    p.ell(13, 18.6, 6.4, 4, o).ell(13, 21.6, 5, 0.9, D);
    fur([[10, 16], [9, 19], [12, 18]]);
    p.pts([[8, 14], [10, 14]], o); // ragged back
    p.thick([[8, 20], [10, 21], [12, 21]], D); // tail tucked round
    p.rect(14, 21, 11, 2, o).rect(24, 21, 2, 2, D);
    if (solo) head(2, 17, 15, 'blink');
    else {
      heads(17, 16, 'blink', s.fire ? 'open' : 'blink', 'blink'); // one always keeps half a watch
    }
    return p.outline(k);
  }
  if (s.pose === 'sit') {
    brush(([[[8, 20.4], [6.4, 20], [4.6, 19.4], [3.2, 18], [2.4, 16.2]], [[8, 20.4], [6.2, 20.2], [4.2, 19.8], [2.8, 18.8], [1.6, 17.6]], [[8, 20.4], [6.6, 19.8], [5, 18.6], [3.8, 16.8], [3, 14.8]]] as XY[][])[tail]);
    if (armed) sword(10, 13, 9);
    p.ell(11.6, 17.8, 4.4, 4.6, o); // haunch
    p.ell(15.4, 14.6, 4, 5.4, o); // chest
    p.rect(17, 16, 2, 7, D).rect(17, 22, 3, 1, D);
    p.rect(14, 16, 2, 7, o).rect(14, 22, 3, 1, h);
    p.rect(9, 21, 4, 2, o).rect(11, 22, 2, 1, h);
    fur([[9, 16], [8, 19], [12, 18], [16, 18]]);
    p.pts([[6, 14], [5, 16]], o); // ragged back
    if (solo) {
      p.ell(15.4, 10.4, 3, 3.4, o);
      head(2, 12, 4, calm);
    } else {
      p.ell(16, 11, 3.6, 3.2, o); // one thick, shaggy neck
      heads(15, 7, left, right, calm);
    }
    if (armed) chain([[10, 14], [11, 15], [12, 16], [13, 16], [14, 16], [15, 16], [16, 16], [17, 16], [18, 15]]); // the sword's chain, round its chest
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // A hellhound's charge: heavy, driving bounds with its heads thrust low and forward, fire at its feet.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [8.6, 14.2], sh: [15.8, 13.4], r: [3, 3.1, 3.6], legs: [8.5, 8.5], reach: 0.95, flex: 0.7, rock: 1.1, coat: o, near: o, far: D, paw: h, farPaw: D });
    brush(stream([g.hip[0] - 3, g.hip[1] - 1.4], 5, 1.5, 0.3, 2.6, st, 0.7));
    g.legs('far');
    g.body();
    g.marks([[0.1, 3.6], [0.35, 4], [0.6, 4]], o); // hackles up
    g.marks([[0.25, -3.6], [0.45, -3.8], [0.6, -3.8]], D);
    g.legs('near');
    const [sx, sy] = [Math.round(g.sh[0]), Math.round(g.sh[1])];
    if (armed) sword(sx - 4, sy - 2, 9);
    const [hx, hy] = [17 + g.head[0], 8 + g.head[1]];
    p.ell(g.sh[0] + 2, g.sh[1] - 1, 3.2, 3.2, o); // thick neck
    if (solo) head(2, hx, hy - 1, calm);
    else heads(hx, hy, left, right, calm);
    if (armed) chain([[sx - 4, sy], [sx - 3, sy + 1], [sx - 2, sy + 2], [sx - 1, sy + 2], [sx, sy + 2], [sx + 1, sy + 2], [sx + 2, sy + 1]]);
    p.outline(k);
    feetAlight(p, g.feet, st, hot, ember);
    return p;
  }
  brush(([[[6.4, 12.4], [5, 13.2], [3.6, 14.6], [2.6, 16.4], [2, 18.2]], [[6.4, 12.4], [4.8, 13], [3.2, 14], [2.2, 15.4], [1.4, 17]], [[6.4, 12.4], [4.8, 12.6], [3.2, 13], [2.2, 13.8], [1.4, 15]]] as XY[][])[tail]);
  const b: Build = { back: 7, front: 15, top: 15, near: o, far: D, paw: h, farPaw: D };
  legs(p, s, b, 'far');
  p.ell(12.8, 14, 6.2, 3.4, o); // body
  p.ell(9.6, 14.6, 3, 2.9, o);
  p.ell(12, 17, 4, 0.8, D);
  p.pts([[8, 18], [10, 18], [11, 18], [13, 18]], D); // ragged belly fur
  p.pts([[8, 10], [10, 10], [7, 11]], o); // …and back
  fur([[10, 13], [12, 12], [9, 15], [12, 15]]);
  legs(p, s, b, 'near');
  p.ell(16, 12.8, 3.6, 3.6, o); // chest
  if (armed) sword(11, 11, 10);
  if (solo) {
    p.ell(17.4, 10.4, 2.8, 3.2, o);
    head(2, 16, 4, calm);
  } else {
    p.ell(17.6, 11, 3.6, 3.2, o); // one thick, shaggy neck
    heads(17, 7, left, right, calm);
  }
  if (armed) chain([[11, 13], [12, 14], [13, 15], [14, 15], [15, 15], [16, 15], [17, 15], [18, 15], [19, 14]]); // the sword's chain, round its chest
  return p.outline(k);
}

// ── Duck: a white duck (its two ducklings are drawn separately and follow along) ──
function duck(s: Pose): Pix {
  const w = '#fdfbf2', sh = '#d9d3be', o = '#f59b2d', e = '#1f1a12', k = '#5f563f';
  const p = new Pix();
  const head = (cx: number, cy: number) => {
    p.ell(cx, cy, 2.8, 2.6, w);
    const x = Math.floor(cx), y = Math.floor(cy);
    dot(p, [x + 1, y - 1], s.eyes, e);
    p.rect(x + 3, y, 3, 1, o).rect(x + 3, y + 1, 2, 1, '#d97f1a'); // flat bill
    if (s.mouth) p.px(x + 3, y + 1, MOUTH).rect(x + 3, y + 2, 2, 1, '#d97f1a');
  };
  if (s.pose === 'sleep') {
    // Sitting, its head laid back along itself and its bill under its wing.
    p.ell(14.4, 18.8, 7.4, 3.9, w).thick([[7, 16], [6, 15]], w); // body, tail
    p.ell(18.8, 16.6, 2.9, 3.2, w).ell(14.2, 21.8, 5, 0.9, sh);
    p.ell(16.4, 13.6, 2.9, 2.6, w).pts([[14, 16], [15, 16], [16, 16], [17, 16], [18, 15], [19, 14]], sh); // head turned right round
    p.pts([[15, 13], [16, 13]], e).pts([[13, 14], [12, 14], [12, 15], [11, 15]], o);
    p.ell(10.8, 17.4, 3.2, 1.6, w).pts([[8, 17], [9, 16], [10, 16], [11, 16], [12, 16], [9, 19], [10, 19], [11, 19], [12, 19], [13, 18]], sh); // wing
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // A mad dash: body tipped forward, neck out straight, wings beating, big feet slapping down in turn.
    const st = s.step ?? 0;
    const stepper = (hx: number, at: number, c: string) => {
      const a = ((st + at) / RUN_FRAMES) * Math.PI * 2;
      const fx = Math.round(hx + Math.cos(a) * 4), fy = GROUND - Math.round(Math.max(Math.sin(a), 0) * 4);
      p.line([hx, 18], [hx + (fx - hx) / 2 + 1, 18 + (fy - 18) / 2], c).line([hx + (fx - hx) / 2 + 1, 18 + (fy - 18) / 2], [fx, fy], c).rect(fx, fy, 3, 1, c);
    };
    const bob = st % 3 === 1 ? -1 : 0;
    stepper(14, 3, '#d97f1a');
    p.thick([[7, 13 + bob], [6, 12 + bob], [5, 11 + bob]], w); // tail up
    p.ell(12.4, 14.8 + bob, 5.6, 3.4, w).ell(16.4, 13.6 + bob, 3.2, 3, w); // tipped forward
    p.ell(13, 17.2 + bob, 4, 0.9, sh);
    stepper(12, 0, o);
    p.ell(19.4, 11.6 + bob, 2.6, 2, w).ell(21.4, 10.4 + bob, 2.2, 1.9, w); // neck stretched out in front
    const up = [0, 1, 2, 2, 1, 0][st % RUN_FRAMES];
    if (up === 2) p.poly([[9, 13 + bob], [16, 13 + bob], [9, 4 + bob], [4, 4 + bob]], w).line([4, 4 + bob], [9, 4 + bob], sh).line([9, 4 + bob], [15, 12 + bob], sh); // wings beating: up
    else if (up === 1) p.poly([[8, 12 + bob], [16, 12 + bob], [8, 9 + bob], [1, 9 + bob]], w).line([1, 9 + bob], [14, 11 + bob], sh); // level
    else p.poly([[9, 13 + bob], [16, 13 + bob], [9, 19 + bob], [5, 19 + bob]], w).line([9, 19 + bob], [15, 14 + bob], sh).line([5, 19 + bob], [9, 19 + bob], sh); // down
    const cx = 23, cy = 9 + bob;
    p.ell(cx + 0.4, cy + 0.4, 2.6, 2.4, w);
    dot(p, [cx + 1, cy - 1], s.eyes, e);
    p.rect(cx + 3, cy, 3, 1, o).px(cx + 3, cy + 1, MOUTH).rect(cx + 3, cy + 2, 2, 1, '#d97f1a');
    return p.outline(k);
  }
  const low = s.pose === 'sit' ? 2 : 0;
  const st = s.pose === 'walk' ? (s.step ?? 0) % 4 : -1;
  if (!low) {
    if (s.pose === 'jump') p.pts([[13, 20], [12, 21], [17, 20], [16, 21]], o);
    else {
      p.px(13, 20, o).px(17, 20, o);
      p.rect(st === 3 ? 12 : 13, st === 1 ? 21 : 22, 3, 1, o).rect(st === 1 ? 16 : 17, st === 3 ? 21 : 22, 3, 1, o); // webbed feet
      if (st !== 1) p.px(13, 21, o);
      if (st !== 3) p.px(17, 21, o);
    }
  }
  const wag = s.tail === 2 ? -1 : 0;
  p.thick([[8, 14 + low], [7, 13 + low], [6, 12 + low + wag]], w); // perky tail
  p.ell(14.2, 16.2 + low, 6.6, 3.7, w); // boat-shaped body
  p.ell(18.6, 15 + low, 2.8, 3, w); // breast
  p.ell(14, 18.8 + low, 4.6, 0.9, sh); // shade under the body
  if (s.pose === 'jump' || (s.mouth && !low)) p.stamp(7, 7, ['ww......', 'wwww....', '.wwwww..', '.swwwww.', '..swwwww', '...sswww', '.....sww'], { w, s: sh }); // wings out
  else p.pts([[10, 16 + low], [11, 17 + low], [12, 17 + low], [13, 17 + low], [14, 17 + low], [15, 16 + low], [9, 15 + low]], sh); // folded wing
  p.ell(19.2, 11.4 + low, 1.9, 3.6, w); // neck
  head(20, 7.6 + low);
  return p.outline(k);
}

// ── Raccoon: a masked night explorer (`fire` = nibbling a cookie it found) ──
const RACC_HEAD = [
  '.gw...gw....',
  '.ggg.ggg....',
  '.ggggggggg..',
  'ggggwwwwg...',
  'ggDDDDDDDw..',
  'gwDDDDDDwwwn',
  '.wwwwwwwwww.',
  '..wwwwwww...',
];
function raccoon(s: Pose): Pix {
  const pal: Palette = { g: '#9c9aa8', D: '#34303d', w: '#f2f0f4', n: '#17141c' };
  const { g, D, w } = pal;
  const far = '#24212b', lt = '#c3c0cc', k = '#1f1b26';
  const p = new Pix();
  const tail = s.tail ?? 0;
  const head = (x: number, y: number, asleep = false) => {
    p.stamp(x, y, RACC_HEAD, pal);
    if (s.ear) p.rect(x + 6, y, 2, 1, '').px(x + 8, y, w).px(x + 8, y + 1, g);
    if (asleep || s.eyes === 'blink') p.pts([[x + 5, y + 5], [x + 6, y + 5]], g);
    else if (s.eyes === 'happy') p.pts([[x + 5, y + 5], [x + 6, y + 4], [x + 7, y + 5]], w);
    else p.px(x + 6, y + 4, w); // a glint in the mask
    if (s.mouth) p.pts([[x + 8, y + 7], [x + 9, y + 6]], MOUTH);
  };
  if (s.pose === 'sit') {
    const tails: XY[][] = [
      [[11, 20], [9, 20], [7, 20], [5, 19], [4, 17], [4, 15]],
      [[11, 20], [9, 20], [7, 20], [5, 20], [3, 19], [2, 17]],
      [[11, 20], [9, 20], [7, 19], [6, 17], [6, 15], [6, 13]],
    ];
    p.fluffy(tails[tail], [g, D], 1);
    p.ell(14.4, 17.4, 5.2, 5, g); // round rear
    p.ell(18, 14.4, 3.6, 5, g); // chest
    p.ell(19, 16.4, 2, 3.6, lt); // pale belly
    p.rect(12, 21, 5, 2, D); // back foot
    if (s.fire) {
      p.ell(24.5, 15, 2.8, 2.9, '#e0ab62').pts([[24, 13], [26, 15], [24, 16]], '#6b3f22'); // a cookie
      if (s.mouth) p.pts([[23, 12], [22, 13], [23, 13], [22, 14]], ''); // a bite out of it
      p.rect(18, 15, 4, 2, D).rect(20, 17, 2, 1, D); // both paws holding it
      p.rect(17, 20, 4, 3, D);
    } else {
      p.rect(20, 16, 2, 7, far);
      p.rect(17, 16, 2, 7, D);
    }
    head(12, 3);
    return p.outline(k);
  }
  if (s.pose === 'sleep' && !s.step) {
    // Curled into a ball, its ringed tail pulled round its face.
    p.ell(16.2, 16.8, 9, 6, g).ell(16, 13.4, 6, 1.8, lt).ell(16.2, 15, 7.4, 2.8, g);
    p.tuck(11, 13, RACC_HEAD, pal, D).pts([[16, 18], [17, 18]], lt);
    p.fluffy([[7, 18], [7, 20], [9, 21], [11, 21], [13, 21], [15, 21], [17, 21], [19, 21]], [g, D], 1);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(14, 18.4, 7.8, 4.4, g);
    p.fluffy([[6, 20], [8, 21], [10, 21], [12, 21], [14, 21], [16, 21]], [g, D], 1); // tail as a blanket
    head(16, 13, true);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // The raccoon lope: hunched and humping along, rump high, like it's getting away with something.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [10.4, 14], sh: [17.8, 14.6], r: [3.8, 3.9, 3.1], legs: [7.5, 6.5], reach: 0.7, flex: 0.8, rock: 1.2, coat: pal.g, near: D, far, paw: D, farPaw: far });
    p.fluffy(snap(stream([g.hip[0] - 3.4, g.hip[1] + 0.4], 6, 1.4, -0.1, 2.6, st, 0.6)), [D, pal.g], 1);
    g.legs('far');
    g.body();
    g.marks([[0.3, -3], [0.4, -3], [0.5, -3], [0.6, -3], [0.7, -3]], lt); // pale belly
    g.legs('near');
    p.ell(g.sh[0] + 2.2, g.sh[1] - 1, 2.8, 2.8, pal.g); // neck
    head(18 + g.head[0], 8 + g.head[1]);
    return p.outline(k);
  }
  const tails: XY[][] = [
    [[9, 13], [7, 14], [5, 15], [3, 16], [1, 16]],
    [[9, 13], [7, 14], [5, 14], [3, 15], [1, 15]],
    [[9, 13], [7, 13], [5, 13], [3, 13], [1, 12]],
  ];
  p.fluffy(tails[tail], [D, g], 1);
  const b: Build = { back: 9, front: 18, top: 16, near: D, far, paw: D, farPaw: far };
  legs(p, s, b, 'far');
  p.ell(14.6, 13.4, 7.4, 4.2, g); // hunched body
  p.ell(11, 14.6, 3.8, 3.6, g); // high rump
  p.ell(15, 16.8, 4.6, 0.9, lt); // pale belly
  legs(p, s, b, 'near');
  p.ell(20.6, 12.6, 2.8, 3, g); // neck
  head(18, 6);
  return p.outline(k);
}

// ── Axolotl: pink and low, with feathery gills and a permanent smile ──
function axolotl(s: Pose): Pix {
  const o = '#ffb1c8', d = '#f089a8', gl = '#dd4f7c', b = '#ffe2ea', e = '#2c1822', k = '#7a2d49';
  const p = new Pix();
  const asleep = s.pose === 'sleep';
  const t = s.tail ?? 0;
  if (s.pose === 'run') {
    // Axolotls dart by swimming: legs folded flat, the whole body rippling from the head back to the tail.
    const st = s.step ?? 0;
    const wave = (i: number) => Math.sin((st / RUN_FRAMES) * Math.PI * 2 - i * 0.55) * (0.4 + i * 0.3);
    const spine = Array.from({ length: 10 }, (_, i) => [19 - i * 2, 16 + wave(i)] as [number, number]);
    spine.forEach(([x, y], i) => i > 3 && p.ell(x, y, 1.8, [0, 0, 0, 0, 3, 3.2, 3.2, 2.9, 2.2, 1.4][i], b)); // the fin
    spine.forEach(([x, y], i) => p.ell(x, y, 1.9, [2.8, 2.8, 2.7, 2.4, 1.8, 1.4, 1.2, 1, 0.9, 0.8][i], o));
    spine.slice(0, 3).forEach(([x, y]) => p.ell(x, y + 1.9, 1.4, 0.8, b)); // belly
    const at = (i: number): XY => [Math.round(spine[i][0]), Math.round(spine[i][1])];
    const [ax, ay] = at(1), [bx, by] = at(4);
    p.thick([[ax - 1, ay + 1], [ax - 3, ay + 2]], d).thick([[bx, by + 1], [bx - 2, by + 2]], d); // legs swept back
    p.pts([at(2), [at(3)[0], at(3)[1] - 1]], d);
    // Gills pressed back by the rush of water.
    const f = st % 2;
    const hy = Math.round(15 + wave(0));
    p.pts([[19, hy - 3], [18, hy - 4], [17, hy - 4 - f], [16, hy - 5]], gl).pts([[18, hy - 2], [17, hy - 2], [16, hy - 3], [15, hy - 3 + f]], gl).pts([[18, hy], [17, hy], [16, hy - 1], [15, hy - f]], gl);
    p.ell(22.5, hy + 0.5, 4.8, 3.3, o);
    if (s.eyes === 'happy') p.pts([[21, hy], [22, hy - 1], [23, hy], [25, hy], [26, hy - 1]], e);
    else p.rect(22, hy - 1, 1, 2, e).rect(26, hy - 1, 1, 2, e);
    p.pts([[22, hy + 1], [23, hy + 2], [24, hy + 2], [25, hy + 2], [26, hy + 1]], gl); // still smiling
    return p.outline(k);
  }
  const sway = s.pose === 'walk' ? [0, 1, 0, -1][(s.step ?? 0) % 4] : [0, 1, -1][t];
  const lift = s.pose === 'jump' ? -1 : 0;
  // A long finned tail, waving.
  const grown = s.grow ?? 1;
  if (grown >= 1) {
    p.ell(8.4, 18.2 + lift, 4.2, 2.6, b);
    p.ell(4.4, 17.8 + lift + sway * 0.7, 3.2, 1.4, b);
    p.thick([[10, 18 + lift], [8, 18 + lift], [6, 18 + lift], [4, 17 + lift + sway], [3, 17 + lift + sway]], o);
  } else if (grown > 0) {
    // Growing back: a stub, getting longer and finer.
    const n = Math.max(Math.round(grown * 8), 1);
    p.ell(10 - n / 2, 18.2 + lift, n / 2 + 1, 1.2 + grown * 1.4, b);
    for (let i = 0; i < n; i += 2) p.rect(10 - i, 18 + lift, 2, 2, o);
  }
  // Stubby legs, out to the sides.
  const st = s.pose === 'walk' ? (s.step ?? 0) % 4 : -1;
  const foot = (x: number, dx: number, c: string) => asleep ? p.rect(x + (x > 14 ? 1 : -3), 21, 4, 2, c) : p.rect(x, 20, 2, 2, c).rect(x + dx, 22 + lift, 3, 1, c);
  foot(11, st === 1 ? 1 : st === 3 ? -2 : -1, o);
  foot(17, st === 1 ? -2 : st === 3 ? 1 : 0, o);
  p.ell(14, 18.8 + lift, 5.8, 2.8, o); // body
  p.ell(14.6, 20.8 + lift, 4.4, 0.9, b); // belly
  p.pts([[11, 17 + lift], [14, 17 + lift], [12, 18 + lift]], d); // speckles
  // Feathery gills fanning back from the head.
  const g = s.ear || s.mouth ? 1 : 0;
  const y = lift + (asleep ? 1 : 0);
  p.pts([[19, 13 + y], [18, 12 + y], [18 - g, 11 + y], [17, 12 + y], [19, 11 + y]], gl);
  p.pts([[18, 14 + y], [17, 14 + y], [16, 13 + y], [15 - g, 13 + y], [16, 14 + y]], gl);
  p.pts([[17, 16 + y], [16, 16 + y], [15, 15 + y], [14 - g, 16 + y]], gl);
  p.pts([[25, 13 + y], [26, 12 + y], [26 + g, 11 + y], [27, 12 + y], [25, 11 + y]], gl);
  p.pts([[26, 14 + y], [27, 14 + y], [28, 13 + y], [28 + g, 14 + y]], gl);
  p.ell(22.5, 16.8 + y, 4.9, 3.5, o); // wide head
  const ey = 16 + y;
  if (asleep || s.eyes === 'blink') p.pts([[19, ey], [20, ey], [24, ey], [25, ey]], e);
  else if (s.eyes === 'happy') p.pts([[18, ey], [19, ey - 1], [20, ey], [24, ey], [25, ey - 1], [26, ey]], e);
  else p.rect(19, ey - 1, 1, 2, e).rect(25, ey - 1, 1, 2, e);
  p.px(18, ey + 1, d).px(26, ey + 1, d); // blush
  if (s.mouth) p.rect(21, ey + 1, 3, 1, MOUTH).px(22, ey + 2, TONGUE);
  else p.pts([[20, ey + 1], [21, ey + 2], [22, ey + 2], [23, ey + 2], [24, ey + 1]], gl); // the smile
  return p.outline(k);
}

// ── Panda: munches bamboo (`fire`) and goes for slow rolls ──
const PANDA_HEAD = [
  '.bb....bb.',
  'bbbwwwwbbb',
  'bbwwwwwwbb',
  '.wwwwwwww.',
  'wwbbwwbbww',
  'wbbbwwbbbw',
  'wbbwnnwbbw',
  '.wwwssww..',
  '..wwwwww..',
];
function panda(s: Pose): Pix {
  const w = '#f8f6f0', b = '#33333e', sh = '#d9d5ca', k = '#15151b', e = '#ffffff';
  const p = new Pix();
  const head = (x: number, y: number, asleep = false) => {
    p.stamp(x, y, PANDA_HEAD, { w, b, n: k, s: sh });
    if (s.ear) p.pts([[x + 7, y - 1], [x + 8, y - 1]], b);
    if (asleep || s.eyes === 'blink') p.pts([[x + 2, y + 5], [x + 3, y + 5], [x + 6, y + 5], [x + 7, y + 5]], '#9a97a6');
    else if (s.eyes === 'happy') p.pts([[x + 1, y + 5], [x + 2, y + 4], [x + 3, y + 5], [x + 6, y + 5], [x + 7, y + 4], [x + 8, y + 5]], e);
    else p.px(x + 3, y + 5, e).px(x + 7, y + 5, e);
    if (s.mouth) p.pts([[x + 4, y + 7], [x + 5, y + 7]], MOUTH);
  };
  if (s.pose === 'roll') {
    // Tucked into a ball, centred so it can spin.
    p.ell(16, 16.5, 6.5, 6.5, w);
    p.ell(12.4, 14, 1.8, 4, b); // shoulders
    p.ell(19.4, 20.4, 2.6, 2, b).ell(14.6, 21, 2.2, 1.6, b); // feet tucked in
    p.ell(16.6, 10.6, 1.4, 1.2, b).ell(21.4, 13.4, 1.3, 1.5, b); // ears
    p.ell(17, 14.4, 1.2, 1.3, b).ell(19.6, 16.4, 1.2, 1.3, b).px(19, 14, k);
    return p.outline(k);
  }
  if (s.pose === 'sit' || s.pose === 'sleep') {
    // Sitting up like a person, hind legs out in front.
    p.ell(8.8, 20.4, 1.5, 1.4, w); // tail
    p.ell(14.4, 16.8, 5.8, 5.8, w).ell(13, 21.6, 4, 1, sh); // round belly
    p.ell(15, 12.8, 5, 2.2, b); // black shoulders
    p.ell(17.4, 20.8, 3.8, 1.9, b).ell(21.6, 20.6, 1.8, 2.1, b).pts([[22, 20], [22, 21]], '#8a8794'); // legs and a sole
    if (s.pose === 'sleep') {
      // Asleep right where it sat: shoulders slumped, chin on its chest, its arms in its lap.
      p.ell(14.6, 14.6, 5.6, 2, b);
      head(11, 6, true);
      p.thick([[9, 15], [8, 17], [8, 18]], b).thick([[18, 15], [19, 17]], b);
      return p.outline(k);
    }
    head(11, 2);
    if (s.fire) {
      const up = s.mouth ? 0 : 1;
      p.thick([[18, 14], [20, 14 - 1 + up]], b); // arm bringing it up
      p.pts([[21, 10 + up], [21, 11 + up], [22, 12 + up], [22, 13 + up], [23, 14 + up], [23, 15 + up], [24, 16 + up]], '#6fbf4a').pts([[22, 11 + up], [23, 13 + up], [24, 15 + up]], '#4f9a35'); // bamboo
      p.pts([[24, 12 + up], [25, 11 + up], [26, 11 + up], [25, 14 + up], [26, 14 + up], [22, 9 + up], [23, 8 + up]], '#8fdc63'); // leaves
    } else p.thick([[18, 13], [19, 15], [19, 16]], b); // arm resting
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // A rocking-horse gallop: heavy front end plunging down, then the big round rear, head bobbing.
    const g = running(p, s, SUPPLE, { hip: [9.4, 14.6], sh: [16.8, 14.2], r: [4.2, 4.7, 4.2], legs: [6.5, 6.5], reach: 0.6, flex: 0.4, rock: 1.5, coat: w, near: b, far: '#22222b' });
    p.ell(g.hip[0] - 3.8, g.hip[1] - 2.6, 1.5, 1.4, w); // tail
    g.legs('far');
    g.body();
    p.ell(g.sh[0] + 1.2, g.sh[1], 2.8, 4.4, b); // black shoulders
    g.legs('near');
    head(18 + Math.min(g.head[0], 1), 6 + g.head[1]);
    return p.outline(k);
  }
  p.ell(5.8, 12.4, 1.5, 1.4, w); // tail
  const build: Build = { back: 8, front: 17, top: 17, near: b, far: '#22222b' };
  legs(p, s, build, 'far');
  p.ell(13.8, 13.6, 8, 4.9, w); // big round body
  p.ell(13, 17.4, 5, 1, sh);
  p.ell(18.4, 13.8, 2.8, 4.6, b); // black shoulders
  legs(p, s, build, 'near');
  p.rect(8, 16, 3, 3, b); // thigh
  head(18, 5);
  return p.outline(k);
}

/** A duckling, 12×11: the duck has two in tow. */
export const DUCKLING_W = 12;
export const DUCKLING_H = 11;
const ducklings = new Map<string, string>();
export function ducklingSvg(step: number, asleep: boolean, blink: boolean): string {
  const key = `${step % 4}|${asleep}|${blink}`;
  let svg = ducklings.get(key);
  if (!svg) {
    const y = '#ffd94f', d = '#e3ae2b', o = '#f08a24';
    const p = new Pix();
    const low = asleep ? 1 : 0;
    p.ell(5, 6.6 + low, 3.4, 2.4, y).px(1, 5 + low, y); // body and tail
    p.pts([[4, 7 + low], [5, 7 + low]], d); // wing
    p.ell(7.4, 3.6 + low * 2, 2, 1.9, y); // head
    if (asleep || blink) p.pts([[7, 3 + low * 2], [8, 3 + low * 2]], '#6b4a12');
    else p.px(8, 3, '#1f1a12');
    p.px(10, 4 + low * 2, o); // beak
    if (!asleep) p.px(step % 4 === 1 ? 3 : 4, 9, o).px(step % 4 === 3 ? 7 : 6, 9, o); // feet
    ducklings.set(key, (svg = toSvg(p.outline('#6b4a12'), DUCKLING_W, DUCKLING_H)));
  }
  return svg;
}

// ── Otter: long and sleek, with a thick tail. Lies on its back to eat, nap and juggle ──
const OTTER_HEAD = [
  '..oooooo..',
  '.oooooooo.',
  'doooooooo.',
  'ddooooookk',
  '.ooooowwkw',
  '.oooowwwww',
  '..oowwwww.',
  '....www...',
];
function otter(s: Pose): Pix {
  const pal: Palette = { o: '#8a5c3b', d: '#633d24', w: '#ecd2aa', k: '#24150d' };
  const { o, d, w } = pal;
  const far = '#6d4529', k = '#321d10', e = '#1c110a';
  const tail = s.tail ?? 0;
  if (s.pose === 'float' || s.pose === 'sleep') {
    // On its back: head up, paws on its chest, webbed feet in the air.
    const wet = s.pose === 'float';
    const p = new Pix(3, 3);
    const y = wet ? 0 : 1;
    const st = s.step ?? 0;
    p.thick([[5, 17 + y], [3, 18 + y], [1, 18 + y], [-1, 17 + y]], d); // tail
    p.ell(13.6, 17.6 + y, 8.6, 3.5, o);
    p.ell(14, 16 + y, 6.6, 1.9, w); // tummy
    p.rect(5, 12 + y, 2, 4, d).rect(4, 12 + y, 1, 1, d).rect(8, 13 + y, 2, 3, far).px(7, 13 + y, far); // feet
    p.ell(23.6, 15.4 + y, 4, 3.7, o); // head, face up to the sky
    p.px(20, 12 + y, d).px(27, 12 + y, d); // ears
    p.ell(24, 16.6 + y, 3, 2, w).rect(23, 15 + y, 2, 1, e);
    const ey = 14 + y;
    if (s.eyes === 'happy') p.pts([[21, ey], [22, ey - 1], [26, ey], [25, ey - 1]], e);
    else if (s.eyes === 'blink' || !wet) p.pts([[21, ey], [22, ey], [25, ey], [26, ey]], e);
    else p.rect(21, ey - 1, 1, 2, e).rect(26, ey - 1, 1, 2, e);
    if (s.mouth) p.rect(23, 17 + y, 2, 1, MOUTH);
    // Paws: up in the air, or folded on its chest.
    const up = wet && (s.fire ? st % 2 === 1 : st % 4 === 0 || st % 4 === 3);
    if (up) p.rect(14, 11, 2, 4, d).rect(18, 11, 2, 4, d);
    else p.rect(14, 13 + y, 2, 2, d).rect(18, 13 + y, 2, 2, d);
    p.outline(k);
    if (wet) {
      if (!s.fire) {
        // The pebble: up it goes, and down again.
        const h = [10, 6, 4, 6][st % 4];
        p.rect(16, h - 1, 2, 4, '#9aa5b1').rect(15, h, 4, 2, '#9aa5b1').px(16, h, '#eef1f5');
        for (const [x, yy] of [[16, h - 2], [17, h - 2], [15, h - 1], [18, h - 1], [14, h], [14, h + 1], [19, h], [19, h + 1], [15, h + 2], [18, h + 2], [16, h + 3], [17, h + 3]] as XY[]) p.px(x, yy, '#39424d');
      }
      // Its own little pool, lapping over its sides.
      const lap = st % 2;
      for (let x = -3; x < 35; x++) {
        const edge = Math.min(x + 3, 34 - x);
        const top = edge < 2 ? 21 : 19 + ((x + lap * 2) % 6 < 3 ? 1 : 0);
        for (let yy = top; yy < (edge < 1 ? 22 : 23); yy++) p.px(x, yy, yy === top ? '#d6f5fc' : '#5fc4dc');
      }
    }
    return p;
  }
  const p = new Pix();
  const head = (x: number, y: number) => {
    p.stamp(x, y, OTTER_HEAD, pal);
    if (s.ear) p.px(x, y + 1, d);
    if (s.eyes === 'blink') p.pts([[x + 5, y + 3], [x + 6, y + 3]], e);
    else if (s.eyes === 'happy') p.pts([[x + 4, y + 3], [x + 5, y + 2], [x + 6, y + 3]], e);
    else p.rect(x + 5, y + 2, 1, 2, e);
    if (s.mouth) p.pts([[x + 6, y + 6], [x + 7, y + 6], [x + 7, y + 7]], MOUTH);
    else p.px(x + 5, y + 5, d); // whiskers
  };
  if (s.pose === 'sit') {
    // Bolt upright on its haunches, paws together.
    const tails: XY[][] = [
      [[11, 20], [9, 21], [7, 21], [5, 21], [3, 20]],
      [[11, 20], [9, 21], [7, 21], [5, 20], [3, 19]],
      [[11, 20], [9, 21], [7, 21], [5, 21], [3, 21]],
    ];
    p.thick(tails[tail], o, d, 3);
    p.ell(14.6, 18.2, 4.6, 4.4, o);
    p.ell(16, 13.4, 3.6, 5.6, o);
    p.ell(17.6, 13.8, 2, 5, w);
    p.rect(14, 21, 6, 2, d);
    p.rect(17, 13, 4, 2, d).px(21, 13, d); // paws
    head(12, 2);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // An otter's lope: the long back humps right up, then flings out flat.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [9.4, 15], sh: [18, 15], r: [3.5, 3.4, 3], legs: [6, 5.6], reach: 0.66, flex: 1, rock: 1.2, coat: o, near: d, far });
    p.thick(snap(stream([g.hip[0] - 3.4, g.hip[1] - 0.6], 6, 1.5, -0.1, 2.4, st, 0.6)), o, d, 2);
    g.legs('far');
    g.body();
    g.marks([[0.4, -3], [0.5, -3], [0.6, -3], [0.7, -3]], w);
    g.legs('near');
    p.ell(g.sh[0] + 2.4, g.sh[1] - 1.4, 2.8, 2.8, o);
    head(19 + g.head[0], 8 + g.head[1]);
    return p.outline(k);
  }
  const tails: XY[][] = [
    [[7, 14], [5, 15], [3, 16], [1, 17], [0, 18]],
    [[7, 14], [5, 15], [3, 15], [1, 16], [0, 16]],
    [[7, 14], [5, 14], [3, 14], [1, 14], [0, 13]],
  ];
  p.thick(tails[tail], o, d).rect(5, 14, 3, 3, o);
  const b: Build = { back: 9, front: 18, top: 17, near: o, far, paw: d, farPaw: d };
  legs(p, s, b, 'far');
  p.ell(14.4, 15, 8, 3.4, o);
  p.ell(10.4, 14.8, 4, 3.6, o);
  p.ell(15, 17.6, 5, 0.9, w);
  legs(p, s, b, 'near');
  p.ell(20.4, 13, 3, 3.2, o).ell(21.6, 14.6, 1.6, 1.8, w);
  head(19, 6);
  return p.outline(k);
}

// ── Bat: big ears, big wings, tiny fangs. Brings its own twig to hang from ──
const BAT_WINGS: Record<'up' | 'level' | 'down', [number, number][]> = {
  up: [[13, 13], [9, 4], [1, 2], [3, 8], [6, 8], [7, 12], [10, 12], [13, 17]],
  level: [[13, 12], [8, 7], [0, 9], [3, 12], [5, 11.5], [7, 15], [10, 14], [13, 17]],
  down: [[13, 11], [7, 11], [1, 20], [5, 18], [7, 20], [9, 17], [11, 18.5], [13, 17]],
};
function bat(s: Pose): Pix {
  const o = '#6d5785', d = '#4a3a60', l = '#b79ccb', m = '#8c5f92', pk = '#f3a7bf', e = '#17101f', w = '#ffffff', k = '#241a33';
  const p = new Pix();
  /** Ears, face and all; `up` is 1 the right way up, -1 hanging upside down. */
  const face = (cx: number, cy: number, up: 1 | -1, asleep: boolean) => {
    const row = (dy: number) => cy + (up === 1 ? dy : -dy);
    p.ell(cx, cy + 0.5, 4.2, 3.4, o).ell(cx, cy + (up === 1 ? 0.9 : 0.1), 3.4, 2.1, l);
    for (const side of [-1, 1]) {
      const x = (dx: number) => (side === 1 ? cx + dx - 1 : cx - dx);
      const tall = s.ear && side === 1 ? 1 : 0;
      for (let i = 0; i < 5 - tall; i++) for (let j = i > 2 ? 3 : 2; j < (i < 2 ? 5 : 4) + (i === 4 ? 1 : 0); j++) p.px(x(j), row(-3 - i), o);
      p.pts([[x(3), row(-4)], [x(3), row(-5)]], pk);
      if (asleep || s.eyes === 'blink') p.pts([[x(2), row(0)], [x(3), row(0)]], e);
      else if (s.eyes === 'happy') p.pts([[x(1), row(0)], [x(2), row(-1)], [x(3), row(0)]], e);
      else p.rect(x(2), row(0) - 1, 1, 2, e).px(x(3), row(-1), w);
    }
    p.rect(cx - 1, Math.min(row(1), row(1)), 2, 1, pk); // nose
    if (s.mouth) p.rect(cx - 1, row(2), 2, 1, MOUTH).px(cx - 2, row(2), w).px(cx + 1, row(2), w);
    else if (!asleep) p.px(cx - 2, row(2), w).px(cx + 1, row(2), w); // fangs
  };
  if (s.pose === 'sleep') {
    const b = '#8a6038', bd = '#5f3f22';
    p.rect(6, 2, 2, 21, b).rect(7, 3, 1, 20, bd).rect(4, 22, 6, 1, bd); // the twig
    p.rect(6, 1, 18, 2, b).rect(8, 2, 16, 1, bd).px(24, 0, b).px(24, 1, b);
    p.pts([[25, 0], [26, 0], [26, 1], [4, 7], [5, 7], [4, 6], [5, 8]], '#7fbf5a'); // leaves
    p.pts([[14, 3], [17, 3], [14, 4], [17, 4]], d); // holding on by its toes
    face(16, 16, -1, true);
    p.ell(16, 9.4, 4.2, 5.4, m); // wrapped up in its wings
    p.line([15, 5], [17, 13], d).pts([[12, 8], [12, 9], [13, 11], [19, 7], [19, 8]], d);
    return p.outline(k);
  }
  if (s.pose === 'walk' || s.pose === 'jump' || s.pose === 'run') {
    const wing = (['up', 'level', 'down', 'level'] as const)[s.pose === 'jump' ? 0 : (s.step ?? 0) % 4];
    const left = BAT_WINGS[wing];
    const right = left.map(([x, y]): [number, number] => [32 - x, y]);
    for (const side of [left, right]) {
      p.poly(side, m);
      const [sh, wrist, tip, , a, , b] = side;
      p.line(sh, wrist, d).line(wrist, tip, d).line(wrist, a, d).line(wrist, b, d); // the arm and fingers
    }
    p.ell(16, 14.6, 3.4, 4, o).ell(16, 15.4, 2, 2.6, l);
    p.pts([[14, 19], [17, 19]], d);
    face(16, 9, 1, false);
    return p.outline(k);
  }
  p.ell(16, 17.4, 3.8, 4.6, o).ell(16, 18, 2.2, 3.4, l);
  p.ell(12, 17.6, 1.9, 4.6, m).ell(20, 17.6, 1.9, 4.6, m); // wings folded like a cape
  p.line([12, 13], [12, 21], d).line([19, 13], [19, 21], d);
  p.pts([[14, 22], [15, 22], [17, 22], [18, 22]], d);
  face(16, 10, 1, false);
  return p.outline(k);
}

// ── Baku: eats bad dreams. An elephant's trunk and tusks, a tiger's legs, an ox's tail and a mane like a cloud ──
const BAKU_HEAD = [
  '.............',
  '.....bbbb....',
  '....bbbbbbb..',
  '..dbbbbbbbbb.',
  '.dddbbbbbbbbb',
  '.dpddbbbbbbbb',
  '..dddbbbbbbbb',
  '...bbbbbbbbb.',
  '.....bbbbb...',
];
/** Where the end of its trunk is when it breathes in, in pixels from the top left of the sprite. */
export const BAKU_TRUNK: [number, number] = [32, 6];
function baku(s: Pose): Pix {
  const pal: Palette = { b: '#8587c4', B: '#6f71ad', d: '#5a5c98', m: '#ffd6e8', M: '#eaa3c8', w: '#fffaf0', p: '#f3a7bf' };
  const { b, B, d, m, M, w } = pal;
  const gold = '#f2b95c', farGold = '#bd8238', stripe = '#70431c', k = '#2b2950', e = '#1b1838';
  const p = new Pix(0, 9, 5);
  const t = s.tail ?? 0;
  const head = (x: number, y: number, asleep = false) => {
    // Its mane: curls of cloud from its brow right down its neck.
    const curls: [number, number, number][] = [[4.5, 0.6, 2.2], [1.4, 2, 2.4], [-0.8, 4.8, 2.5], [-1, 8, 2.4], [1, 10, 2]];
    for (const [cx, cy, q] of curls) p.ell(x + cx, y + cy, q, q, m);
    for (const [cx, cy] of curls) p.pts([[Math.floor(x + cx), Math.floor(y + cy)], [Math.floor(x + cx) - 1, Math.floor(y + cy)], [Math.floor(x + cx) - 1, Math.floor(y + cy) + 1]], M);
    p.stamp(x, y, BAKU_HEAD, pal);
    if (s.ear) p.px(x + 1, y + 3, d).px(x + 1, y + 2, d).px(x + 2, y + 6, b);
    const [tx, ty] = [x + 10, y + 5];
    // The trunk: hanging with a curl at the end, or stretched out to breathe something in.
    if (s.fire) p.rect(tx, ty - 2, 2, 3, b).thick([[tx + 1, ty - 2], [tx + 2, ty - 3], [tx + 3, ty - 4], [tx + 4, ty - 5], [tx + 5, ty - 6]], b).rect(tx + 6, ty - 8, 2, 3, B);
    else if (asleep) p.thick([[tx, ty + 1], [tx + 1, ty + 2], [tx + 3, ty + 2]], b, B, 1);
    else p.thick([[tx, ty], [tx + 1, ty + 1], [tx + 1, ty + 3], [tx + 2, ty + 4]], b, B, 1).px(tx + 4, ty + 4, B).px(tx + 4, ty + 3, B);
    p.pts([[x + 8, y + 7], [x + 8, y + 8], [x + 9, y + 9]], w); // tusk
    if (asleep || s.eyes === 'blink') p.pts([[x + 7, y + 4], [x + 8, y + 4]], e);
    else if (s.eyes === 'happy') p.pts([[x + 7, y + 4], [x + 8, y + 3], [x + 9, y + 4]], e);
    else p.rect(x + 8, y + 3, 1, 2, e).px(x + 8, y + 2, B);
    if (s.mouth) p.pts([[x + 6, y + 8], [x + 7, y + 8]], MOUTH);
  };
  /** A cloud on its side. */
  const swirl = (x: number, y: number) => p.pts([[x, y], [x + 1, y - 1], [x + 2, y - 1], [x + 3, y], [x + 2, y + 1], [x + 1, y + 1]], m).px(x + 1, y, M);
  const ox = (x: number, y: number, list: XY[]) => {
    p.pts(list.map(([a, c]): XY => [x + a, y + c]), B);
    const [a, c] = list[list.length - 1];
    p.ell(x + a, y + c + 1, 1.8, 2, m).px(x + a, y + c + 1, M);
  };
  if (s.pose === 'sit') {
    ox(9, 19, [[[0, 0], [-1, 0], [-2, 0], [-3, -1], [-4, -2]], [[0, 0], [-1, 0], [-2, -1], [-3, -2], [-3, -3]], [[0, 0], [-1, 0], [-2, 0], [-3, 0], [-4, 0]]][t] as XY[]);
    p.ell(13.6, 17.4, 5.6, 5, b);
    p.ell(17.4, 14.4, 4, 5.2, b);
    swirl(10, 17);
    p.rect(20, 16, 3, 7, farGold).rect(16, 16, 3, 7, gold).pts([[16, 18], [17, 18], [18, 20], [17, 20], [21, 18], [22, 18]], stripe);
    p.rect(11, 21, 5, 2, gold).pts([[12, 21], [14, 21]], stripe);
    head(12, 3);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    ox(7, 19, [[0, 0], [-1, 1], [-2, 1]]);
    p.ell(13.6, 18.2, 8, 4.6, b);
    swirl(8, 17);
    p.rect(15, 21, 5, 2, gold).pts([[16, 21], [18, 21]], stripe);
    head(15, 12, true);
    return p.outline(k);
  }
  if (s.pose === 'run') {
    // Trundles along like a small elephant, trunk in the air.
    const g = running(p, s, GALLOP, { hip: [9.6, 14.2], sh: [17, 13.8], r: [4.4, 4.6, 4.2], legs: [7, 6.6], reach: 0.72, flex: 0, rock: 1, coat: b, near: gold, far: farGold });
    ox(g.hip[0] - 4, Math.round(g.hip[1]) - 2, [[0, 0], [-1, 0], [-2, -1], [-3, -1]].map(([a, c]): XY => [Math.round(a), c]));
    g.legs('far');
    g.body();
    g.legs('near');
    swirl(Math.round(g.hip[0]) - 1, Math.round(g.hip[1]));
    for (const [x, y] of [...g.feet.hind.slice(0, 1), ...g.feet.fore.slice(0, 1)]) p.px(x, y - 2, stripe).px(x + 1, y - 2, stripe);
    s = { ...s, fire: true };
    head(16 + g.head[0], 4 + g.head[1]);
    return p.outline(k);
  }
  ox(6, 13, [[[0, 0], [-1, 0], [-2, 1], [-2, 2], [-3, 3]], [[0, 0], [-1, 0], [-2, 0], [-3, 1], [-4, 2]], [[0, 0], [-1, -1], [-2, -1], [-3, -1], [-4, -1]]][t] as XY[]);
  const bl: Build = { back: 8, front: 17, top: 16, near: gold, far: farGold };
  legs(p, s, bl, 'far');
  p.ell(13.4, 13.8, 7.4, 4.8, b);
  legs(p, s, bl, 'near');
  const set = s.pose === 'jump' ? LEAP : GAIT[(s.step ?? 0) % 4];
  for (const [hx, [dx, up]] of [[8, set[0]], [17, set[2]]] as const) if (!up) p.rect(hx + Math.round(dx * 0.4), 18, 2, 1, stripe).rect(hx + Math.round(dx * 0.75), 20, 2, 1, stripe);
  p.ell(13.4, 17.6, 4.4, 0.9, '#b9baea');
  swirl(9, 13);
  head(16, 4);
  return p.outline(k);
}

// ── Mimic: a treasure chest with too many teeth. `chest` is its disguise (step 1: peeking out) ──
function mimic(s: Pose): Pix {
  const o = '#a9682f', l = '#c98a48', d = '#744019', g = '#ffcf4d', gd = '#c98a1e', dark = '#2a1030', t = '#fffbe8', eye = '#ffe866', k = '#2f1808';
  const p = new Pix(0, 0, 3);
  const hidden = s.pose === 'chest';
  const asleep = s.pose === 'sleep';
  const air = s.pose === 'jump';
  const st = s.step ?? 0;
  /** How far the lid is open at the front (px). */
  const gape = hidden ? (st ? 2 : 0) : asleep ? 1 : s.fire ? 9 : air ? 6 : s.mouth ? 6 : s.pose === 'walk' || s.pose === 'run' ? (st % 2 ? 2 : 5) : s.ear ? 2 : 5;
  const low = hidden || asleep ? 2 : 0; // sat flat on the ground, feet tucked in
  const rim = 13 + low; // the top of the box
  const L = 6, R = 25;
  const lift = (x: number) => Math.round(gape * (0.45 + (0.55 * (Math.min(x, R - 4) - L)) / (R - L)));
  if (!low) {
    // Stubby clawed feet.
    const foot = (x: number, up: number) => p.rect(x, 20 - up, 3, 3, gd).px(x + 3, 22 - up, g).px(x + 1, 22 - up, g);
    const w = s.pose === 'walk' || s.pose === 'run';
    if (air) foot(8, -0).rect(7, 22, 2, 1, gd), foot(19, 0);
    else foot(8 + (w && st % 4 === 1 ? 2 : w && st % 4 === 3 ? -1 : 0), w && st % 4 === 0 ? 1 : 0), foot(19 + (w && st % 4 === 3 ? 2 : w && st % 4 === 1 ? -1 : 0), w && st % 4 === 2 ? 1 : 0);
  }
  for (let x = L; x <= R; x++) {
    const side = x < L + 4; // the end of the chest, in shadow
    const band = x === L + 4 || x === L + 5 || x === R - 1 || x === R;
    // The box.
    for (let y = rim; y < rim + 8; y++) p.px(x, y, y === rim || y === rim + 7 || band ? (side ? gd : y === rim ? g : gd) : side ? d : (y - rim) % 3 === 0 ? d : o);
    // The lid: rounded on top, tipping back as it opens.
    const up = lift(x);
    const round = x === L || x === R ? 2 : x === L + 1 || x === R - 1 ? 1 : 0;
    for (let y = rim - 6 + round; y < rim; y++) p.px(x, y - up, y === rim - 1 || band ? (side ? gd : y === rim - 1 ? gd : g) : side ? d : y < rim - 4 ? l : o);
    // What's inside…
    for (let y = rim - up; y < rim; y++) p.px(x, y, dark);
  }
  if (gape > 2) {
    // …teeth…
    for (let x = L + 5; x < R; x += 3) {
      const top = rim - lift(x);
      p.px(x, rim - 1, t);
      if (gape > 5) p.px(x + 1, top, t).px(x + 1, rim - 1, t).px(x, rim - 2, t).px(x, top, t).px(x + 1, top + 1, t);
    }
  }
  if (gape >= 2 && !asleep) {
    // …and eyes, in the dark.
    const y = rim - (gape > 5 ? Math.round(lift(16) * 0.55) + 1 : gape > 2 ? 3 : 1);
    for (const x of [14, 20]) {
      const yy = y - (gape > 2 && x === 20 ? 1 : 0);
      if (s.eyes === 'blink') p.rect(x, yy, 2, 1, gd);
      else if (s.eyes === 'happy' && gape > 2) p.px(x - 1, yy + 1, eye).px(x, yy, eye).px(x + 1, yy, eye).px(x + 2, yy + 1, eye);
      else p.rect(x, yy, 2, gape > 2 ? 2 : 1, eye).px(x + 1, yy + (gape > 2 ? 1 : 0), '#c22f2f');
    }
  }
  if (gape > 5 || asleep) {
    // A long tongue, lolling out over the front.
    const n = asleep ? 4 : s.fire ? 6 : 4;
    p.rect(17, rim - (asleep ? 1 : 2), 4, n + 1, '#ff7a8a').rect(18, rim, 1, n - 1, '#d9536a').rect(18, rim + n - 1, 3, 1, '#ff7a8a');
  } else p.rect(17, rim - (gape ? 0 : 1), 3, 3, g).px(18, rim + 1 - (gape ? 0 : 1), k).px(18, rim + 2 - (gape ? 0 : 1), k); // the lock
  return p.outline(k);
}

// ── The sea serpent, the thunder beast, the fire serpent and the winter spirit ──
/** A snake's body: overlapping rounds along `at(t)`, from the tip of its tail (0) to its neck (1), `girth(t)` thick. */
function snake(p: Pix, at: (t: number) => [number, number], girth: (t: number) => number, color: (t: number, i: number) => string, n = 34) {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [x, y] = at(t);
    p.ell(x, y, girth(t), girth(t), color(t, i));
  }
}
const mixTo = (a: number, b: number, u: number) => a + (b - a) * u;
/** A point on a curve from a to c, pulled toward b. */
const bend = (a: [number, number], b: [number, number], c: [number, number], u: number): [number, number] => [
  (1 - u) ** 2 * a[0] + 2 * u * (1 - u) * b[0] + u * u * c[0],
  (1 - u) ** 2 * a[1] + 2 * u * (1 - u) * b[1] + u * u * c[1],
];
/** These take a step in eight drawings instead of four, so they flow: how many screen px each one covers. */
const FLOWS: Partial<Record<PetKind, number>> = { bakunawa: 4, xiuhcoatl: 3.6, wendigo: 5.4 };
/**
 * The wendigo's build, at `size` (0: as it starts the day; up to 4). It shoots up (`tall`, see Pose), but on its own
 * that would leave a tiny head on a beanpole, so all of it gets bigger as well (`big`: how many times).
 */
export const buildOf = (size: number) => ({ tall: 0.3 * size, big: 1 + 0.37 * size });
/** How high it is then, on its feet, from its hooves to the tips of its antlers (screen px). */
export const highAt = (size: number) => (106 + 76 * buildOf(size).tall) * buildOf(size).big;
/** How much longer the wendigo's legs and strides are, having grown this much (see Pose.tall). */
export const longer = (tall: number) => 1 + 0.9 * tall;
/** Which step of its walk it's on after `dist` px, and how much it bobs (those that flow don't). */
export function walkStep(kind: PetKind, dist: number, tall = 0, big = 1): { step: number; bob: boolean } {
  const px = FLOWS[kind] && FLOWS[kind] * longer(tall) * big; // (the longer its legs, the further each step goes)
  if (px) {
    // Those on legs are drawn often enough that no picture moves it more than a couple of px, however long its strides.
    const fine = kind === 'wendigo' ? Math.max(Math.ceil(px / 2.4), 2) : 1;
    return { step: (Math.floor((dist / px) * fine) % (8 * fine)) / fine, bob: false };
  }
  const step = Math.floor(dist / 6) % 4;
  return { step, bob: step % 2 === 1 };
}

/** Where the bakunawa's open mouth is (pixels), in the air and coiled up. */
export const BAKUNAWA_MOUTH = { fly: [29, 11] as XY, sit: [26, 9] as XY };
/** Bakunawa: the moon-eating serpent of the Philippine seas. Deep blue, finned like a fish, a crescent on its brow. */
function bakunawa(s: Pose): Pix {
  const o = '#3d5fae', d = '#2a4385', b = '#bfe9ee', f = '#3fc6c4', fd = '#23939c', g = '#ffe08a', k = '#111c3d', e = '#0d1530';
  const p = new Pix(9, 4, 3, 1);
  const glow = s.grow; // where the moon is on its way down (1 neck – 0 belly); undefined: it hasn't got one
  const st = s.step ?? 0;
  /** Its head: (x, y) is the back of it. */
  const head = (x: number, y: number, up = 0) => {
    // Gill fins fanned out behind its jaw.
    const flare = s.ear || s.fire ? 1 : 0;
    p.line([x + 2, y + 3], [x - 2 - flare, y - 1 - flare], f).line([x + 2, y + 4], [x - 3 - flare, y + 2], f).line([x + 2, y + 5], [x - 2 - flare, y + 5 + flare], f);
    p.line([x + 2, y + 2], [x, y - 1 - flare], fd).line([x + 2, y + 4], [x - 2, y + 3], fd).line([x + 2, y + 6], [x, y + 6 + flare], fd);
    const wide = s.fire;
    p.ell(x + 5, y + 3.4, 4.2, 3.7, o);
    p.rect(x + 6, y + 2, 5, 3, o).rect(x + 10, y + 1, 2, 1, o).px(x + 11, y + 2, o); // a blunt muzzle, nostrils raised
    if (wide) {
      // The mouth that swallows moons.
      p.rect(x + 7, y + 4, 5, 5, MOUTH).rect(x + 6, y + 5, 2, 4, MOUTH).rect(x + 8, y + 7, 3, 1, TONGUE);
      p.rect(x + 4, y + 9, 8, 1, b).rect(x + 5, y + 10, 6, 1, b).rect(x + 4, y + 7, 2, 3, b).px(x + 11, y + 8, '#ffffff').px(x + 8, y + 4, '#ffffff').px(x + 11, y + 4, '#ffffff');
    } else if (s.mouth) {
      p.rect(x + 7, y + 5, 4, 1, MOUTH).rect(x + 4, y + 6, 7, 2, b).px(x + 10, y + 5, '#ffffff').px(x + 8, y + 6, TONGUE);
    } else p.rect(x + 4, y + 5, 7, 2, b).px(x + 10, y + 4, d).px(x + 9, y + 5, d).px(x + 10, y + 5, '#ffffff');
    // A crest of two small horns, and the crescent.
    p.pts([[x + 2, y - 1], [x + 1, y - 2], [x + 4, y - 1], [x + 3, y - 2], [x + 3, y - 3 + up]], f);
    p.pts([[x + 3, y + 1], [x + 2, y + 2], [x + 3, y + 3]], g);
    const [ex, ey] = [x + 7, y + 2];
    if (s.eyes === 'blink') p.rect(ex - 1, ey, 3, 1, g);
    else if (s.eyes === 'happy') p.pts([[ex - 1, ey], [ex, ey - 1], [ex + 1, ey]], g);
    else p.rect(ex - 1, ey - 1, 2, 2, g).rect(ex, ey - 1, 1, 2, e);
  };
  /** A whisker trailing off its nose. */
  const whisker = (x: number, y: number, lag: number) => {
    const w = Math.round(Math.sin((st / 8) * Math.PI * 2 + lag));
    p.pts([[x, y], [x - 1, y + 1], [x - 2, y + 2], [x - 3, y + 2 + w], [x - 4, y + 2 + w]], g);
  };
  const lit = (t: number) => glow !== undefined && Math.abs(t - mixTo(0.5, 0.95, glow)) < 0.12;
  const skin = (t: number, i: number) => (lit(t) ? '#b9ccff' : i % 6 < 2 ? d : o);
  if (s.pose === 'sleep' || s.pose === 'sit') {
    const nap = s.pose === 'sleep';
    const tail = s.tail ?? 0;
    // Coiled up: the tail curls out in front, flukes fanning.
    const tip: [number, number] = [27.5, 18.4 - tail];
    const out = (t: number) => bend(tip, [25, 22.5], [16, 20.4], t);
    const [tx, ty] = tip;
    p.poly([[tx - 1, ty + 1], [tx + 4, ty - 3], [tx + 2.4, ty], [tx + 4.6, ty + 2.4], [tx, ty + 2]], f);
    snake(p, out, (t) => 1 + t * 1.6, skin, 16);
    p.ell(14, 19.6, 10.4, 3.5, o).ell(14, 20.8, 9, 1.9, b);
    for (const x of [6, 10, 14, 18, 22]) p.px(x, 18, d).px(x - 1, 19, d);
    if (nap) {
      p.ell(14, 16.2, 8, 2.8, o).ell(14, 17.6, 7, 1, d);
      for (const x of [8, 11]) p.pts([[x, 13], [x + 1, 13], [x, 12]], f);
      s = { ...s, eyes: 'blink', fire: false, mouth: false };
      head(14, 11);
      return p.outline(k);
    }
    p.ell(13.6, 15.6, 7.6, 2.9, glow !== undefined && glow < 0.5 ? '#b9ccff' : o).ell(13.6, 17, 6.6, 1.1, d);
    // Neck rising in an S.
    const neck = (t: number): [number, number] => (t < 0.5 ? bend([12, 15], [6.5, 13.5], [10, 10], t * 2) : bend([10, 10], [12.4, 7.6], [17, 8], t * 2 - 1));
    for (const t of [0.2, 0.42, 0.6, 0.78]) {
      const [x, y] = neck(t);
      p.poly([[x - 1, y - 2], [x - 4.4, y - 3.4], [x - 2, y + 1.5]], f);
    }
    snake(p, neck, (t) => 2.9 - t * 0.3, (t, i) => (glow !== undefined && Math.abs(t - glow) < 0.14 ? '#b9ccff' : i % 6 < 2 ? d : o), 24);
    for (const t of [0.12, 0.24, 0.36, 0.48, 0.6]) {
      const [x, y] = neck(t);
      p.rect(Math.round(x + 0.6), Math.round(y - 0.4), 2, 2, b);
    }
    head(14, 4);
    p.outline(k);
    whisker(25, 10, 0);
    return p;
  }
  // Swimming through the air: a wave runs down its body from head to tail.
  const leap = s.pose === 'jump';
  const ph = (st / 8) * Math.PI * 2;
  const at = (t: number): [number, number] => [mixTo(-7, 19, t), 13.4 + (leap ? (1 - t) * 4 - 1 : 0) + Math.sin(t * 7 + ph) * mixTo(4.2, 1.2, t)];
  const girth = (t: number) => (t < 0.65 ? mixTo(0.9, 3.5, (t / 0.65) ** 0.8) : mixTo(3.5, 3, (t - 0.65) / 0.35));
  // Flukes, and a ragged sail along its back.
  const [tx, ty] = at(0);
  const [nx, ny] = at(0.1);
  const a = Math.atan2(ty - ny, tx - nx);
  const fluke = (da: number, r: number): [number, number] => [tx + Math.cos(a + da) * r, ty + Math.sin(a + da) * r];
  p.poly([[nx, ny], fluke(0.75, 5.4), fluke(0, 1.8), fluke(-0.75, 5.4)], f);
  for (let i = 3; i < 13; i++) {
    const t = i / 14;
    const [x, y] = at(t);
    const tall = i % 2 ? 2.8 : 1.6;
    p.poly([[x - 1.6, y - girth(t) + 1], [x - 2.4, y - girth(t) - tall], [x + 1.6, y - girth(t) + 1]], i % 2 ? f : fd);
  }
  snake(p, at, girth, skin, 44);
  for (let i = 8; i <= 40; i++) {
    const t = i / 42;
    const [x, y] = at(t);
    p.ell(x, y + girth(t) * 0.55, girth(t) * 0.6, girth(t) * 0.45, lit(t) ? '#fff6d0' : b);
  }
  // Two fins to steer by, the near one sculling.
  const [sx, sy] = at(0.7);
  const down = Math.sin(ph) * 2;
  p.poly([[sx + 1.5, sy + 0.5], [sx - 6, sy + 4.5 + down], [sx - 3.4, sy + 5.6 + down], [sx - 2, sy + 2.5]], f);
  p.line([sx, sy + 1], [sx - 5, sy + 4 + down], fd);
  const [hx, hy] = at(1);
  head(Math.round(hx - 2), Math.round(hy - 4.4));
  p.outline(k);
  if (!s.fire) whisker(Math.round(hx + 9), Math.round(hy + 2), 1);
  return p;
}

const RAIJU_HEAD = [
  '..a..aa.....',
  '.yaa.oaa....',
  '..oaooooo...',
  'yyooooooooo.',
  '.yooooooooo.',
  'yyowwoooooon',
  '.yywwwwwwww.',
  '...ywwwwww..',
];
/** Raiju: the beast that comes down with the lightning. Storm-grey fur, a bolt for a tail. */
function raiju(s: Pose): Pix {
  const pal: Palette = { o: '#8a9fdc', a: '#5d71b8', w: '#e8efff', y: '#ffe14d', n: '#232a4a' };
  const { o, a, w, y } = pal;
  const far = '#4f61a4', hot = '#fffbe0', k = '#1f2648', e = '#171d38';
  const p = new Pix(7, 2, 3);
  const tail = s.tail ?? 0;
  const on = !!s.fire; // crackling: its fur stands on end
  const head = (x: number, yy: number) => {
    p.stamp(x, yy, RAIJU_HEAD, pal);
    if (s.ear) p.px(x + 2, yy - 1, a);
    const [ex, ey] = [x + 7, yy + 4];
    if (s.eyes === 'blink') p.rect(ex - 1, ey, 2, 1, e);
    else if (s.eyes === 'happy') p.pts([[ex - 1, ey], [ex, ey - 1], [ex + 1, ey]], e);
    else p.rect(ex, ey - 1, 1, 2, e).px(ex - 1, ey - 1, y);
    if (s.mouth) p.rect(x + 7, yy + 7, 3, 1, MOUTH).px(x + 8, yy + 8, TONGUE).px(x + 9, yy + 6, '#ffffff');
  };
  /** A bolt of lightning through these points: thick where it starts, sharp where it ends. */
  const bolt = (list: [number, number][]) => {
    const n = list.length - 1;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = list[i];
      const [x1, y1] = list[i + 1];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const [nx, ny] = [-(y1 - y0) / l, (x1 - x0) / l];
      const [r0, r1] = [1.9 * (1 - i / n) + 0.5, 1.9 * (1 - (i + 1) / n) + 0.3];
      p.poly([[x0 + nx * r0, y0 + ny * r0], [x1 + nx * r1, y1 + ny * r1], [x1 - nx * r1, y1 - ny * r1], [x0 - nx * r0, y0 - ny * r0]], y).line([x0, y0], [x1, y1], y);
    }
  };
  /** Hackles up along the back. */
  const hackles = (list: [number, number][]) => list.forEach(([x, yy], i) => p.poly([[x - 1.5, yy + 1.5], [x - 2.5, yy - (on ? 3.5 : 1.6) - (i % 2)], [x + 1.5, yy + 1.5]], on ? y : a));
  const sparks = (list: XY[]) => {
    if (on) list.forEach(([x, yy], i) => (i + (s.step ?? 0) + tail) % 2 === 0 && p.pts([[x, yy], [x + 1, yy - 1], [x + 1, yy + 1]], i % 2 ? hot : y));
  };
  if (s.pose === 'sleep' && !s.step) {
    // Curled up round its own lightning. (They say it likes to sleep in people's navels.)
    p.ell(16, 17.4, 9.6, 5.4, o);
    hackles([[11, 13.2], [14, 12.2], [17, 12], [20, 12.8]]);
    p.pts([[20, 16], [21, 15], [22, 16], [23, 15]], y);
    p.tuck(10, 13, RAIJU_HEAD, pal, a).pts([[14, 17], [15, 17]], e);
    bolt([[7, 16], [4.5, 20.4], [10, 19.4], [11, 22], [17, 20.4], [22, 21.6]]);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    // Curled round itself, tail over its nose. (They say it sleeps in people's navels.)
    p.ell(15, 18, 9.2, 4.8, o).ell(14, 20.4, 7, 2, a);
    hackles([[9, 14], [12, 13], [15, 13]]);
    s = { ...s, eyes: 'blink', mouth: false };
    head(15, 13);
    bolt([[6, 19], [10, 21], [13, 19], [18, 21], [22, 20]]);
    return p.outline(k);
  }
  const bolts: [number, number][][] = [
    [[9, 17], [2, 14.5], [5.5, 10.5], [-1.5, 8], [1.5, 1.5]],
    [[9, 17], [2, 13.5], [6, 10], [0, 6.5], [4, 0.5]],
    [[9, 17], [1.5, 15.5], [4.5, 11.5], [-3, 9.5], [-1.5, 3]],
  ];
  if (s.pose === 'sit') {
    bolt(bolts[tail]);
    p.ell(12.6, 17.6, 5, 5, o); // haunches
    p.poly([[10, 16], [15, 7], [21, 10], [21, 18], [14, 21]], o);
    p.ell(19.4, 13.4, 2.3, 4, w);
    leg(p, 20, 15, 0, false, far);
    leg(p, 17, 15, 0, false, o);
    p.rect(17, 22, 3, 1, w).rect(10, 21, 7, 2, a).rect(15, 22, 2, 1, w);
    hackles([[9.5, 14], [11.5, 11], [13.5, 8.5]]);
    p.pts([[11, 17], [12, 16], [13, 17], [14, 16], [15, 17]], y);
    head(14, 2);
    p.outline(k);
    sparks([[6, 9], [23, 3], [12, 3], [25, 13], [3, 18]]);
    return p;
  }
  if (s.pose === 'run') {
    // Flat out: a streak, its tail cracking behind it.
    const st = s.step ?? 0;
    const g = running(p, s, SUPPLE, { hip: [9.4, 14.2], sh: [19, 14], r: [3.5, 3, 3.6], legs: [8, 7.4], reach: 0.95, flex: 1.1, rock: 1, coat: o, near: o, far, paw: w, farPaw: w });
    const flick = st % 2 ? 2 : -1;
    g.legs('far');
    bolt([[g.hip[0] - 2, g.hip[1] - 1], [g.hip[0] - 6, g.hip[1] - 3 + flick], [g.hip[0] - 7, g.hip[1] + flick * 0.5], [g.hip[0] - 12, g.hip[1] - 2], [g.hip[0] - 15, g.hip[1] + flick]]);
    g.body();
    hackles([0.1, 0.35, 0.6, 0.85].map((t) => [g.back(t)[0], g.back(t)[1] - 3] as [number, number]));
    g.marks([[0.1, -0.5], [0.22, 0.5], [0.34, -0.5], [0.46, 0.5], [0.58, -0.5]], y);
    g.legs('near');
    head(Math.round(18 + g.head[0]), Math.round(6 + g.head[1]));
    p.outline(k);
    feetAlight(p, g.feet, st, y, hot);
    return p;
  }
  // Standing, walking, jumping.
  const b: Build = { back: 9, front: 18, top: 15, near: o, far, paw: w, farPaw: w };
  legs(p, s, b, 'far');
  bolt(bolts[tail].map(([x, yy]) => [x, yy - 3]));
  p.ell(11, 14, 4, 3.8, o).ell(15, 13.8, 5, 3.2, o).ell(19, 13.2, 4, 4.3, o);
  p.ell(16, 16, 4, 1.2, w);
  hackles([[9, 10.6], [12, 10.8], [15, 10.6], [18, 9]]);
  p.pts([[10, 14], [11, 13], [12, 14], [13, 13], [14, 14]], y);
  legs(p, s, b, 'near');
  head(17, 4);
  p.outline(k);
  sparks([[4, 6], [27, 4], [14, 5], [28, 16], [2, 16]]);
  return p;
}

/** Xiuhcoatl: the Aztec fire serpent that carries the sun. Turquoise, banded like a mosaic, its snout curled back over its brow. */
function xiuhcoatl(s: Pose): Pix {
  const o = '#2fbcae', d = '#1b8d8c', c = '#f7e6bd', r = '#e0503c', g = '#ffc23d', k = '#0d3639', e = '#0a2527';
  const p = new Pix(8, 3, 4);
  const st = s.step ?? 0;
  const band = (_t: number, i: number) => (i % 9 === 0 ? c : i % 3 === 0 ? d : o);
  const flames: [number, number, number][] = [];
  /** Tongues of fire: where, and how tall (drawn last, so they glow). */
  const fireUp = () => {
    const pulse = Math.floor(st * 1.5) + (s.tail ?? 0);
    flames.forEach(([x, y, h], i) => {
      const lean = (pulse + i) % 2;
      const X = Math.round(x), Y = Math.round(y);
      for (let j = 0; j < h; j++) p.rect(X - (j < h - 2 ? 1 : 0) - (j === h - 1 ? lean : 0), Y - j, j < h - 2 ? 3 : 1, 1, j < h * 0.3 ? g : j < h * 0.65 ? '#ff8a2b' : r);
      p.px(X, Y, '#fff3c4');
    });
  };
  const head = (x: number, y: number) => {
    // The snout: up, and curled right back, with stars along it.
    p.thick(snap([[x + 8, y + 4], [x + 9, y + 3], [x + 10, y + 1], [x + 9, y - 1], [x + 7, y - 2], [x + 6, y - 1]]), r);
    p.ell(x + 4.6, y + 4, 4.4, 3.6, o).rect(x + 5, y + 3, 5, 3, o);
    p.pts([[x + 10, y + 2], [x + 10, y], [x + 8, y - 2]], c);
    // A plumed ruff behind the jaw.
    p.pts([[x - 1, y + 1], [x - 2, y], [x - 1, y + 3], [x - 2, y + 3], [x - 3, y + 3], [x - 1, y + 5], [x - 2, y + 6]], g);
    p.pts([[x, y + 1], [x, y + 2], [x, y + 3], [x, y + 4], [x, y + 5]], r);
    if (s.mouth || s.fire) {
      p.rect(x + 5, y + 6, 5, 2, MOUTH).rect(x + 4, y + 8, 5, 1, c).px(x + 9, y + 6, '#ffffff').px(x + 6, y + 6, '#ffffff').px(x + 7, y + 7, TONGUE);
    } else p.rect(x + 4, y + 6, 6, 1, c).rect(x + 5, y + 7, 3, 1, c).px(x + 9, y + 7, '#ffffff');
    // A heavy brow over a round eye, the way the stone carvings have it.
    const [ex, ey] = [x + 5, y + 4];
    const brow = s.eyes === 'happy' ? 3 : 2; // (raised when it's pleased, so it doesn't look cross)
    p.rect(ex - 2, ey - brow, 4, 1, g).px(ex + 2, ey - brow + 1, g);
    if (s.eyes === 'blink') p.rect(ex - 1, ey, 3, 1, e);
    else if (s.eyes === 'happy') p.pts([[ex - 1, ey], [ex, ey - 1], [ex + 1, ey]], e);
    else p.rect(ex - 1, ey - 1, 2, 2, '#ffffff').rect(ex, ey - 1, 1, 2, e);
  };
  if (s.pose === 'sit' || s.pose === 'sleep') {
    const nap = s.pose === 'sleep';
    const tail = s.tail ?? 0;
    const tip: [number, number] = [3.5 - tail * 0.5, nap ? 18 : 11 - tail];
    // Tail up behind it like a torch.
    snake(p, (t) => bend(tip, [0, 20], [10, 20], t), (t) => 1.1 + t * 1.4, band, 18);
    p.ell(14.5, 19.8, 9.6, 3.2, o);
    for (const x of [7, 12, 17, 22]) p.rect(x, 18, 1, 4, c).rect(x + 1, 18, 2, 4, d);
    if (nap) {
      p.ell(13.6, 16.6, 6.6, 2.4, o).rect(10, 15, 1, 3, c).rect(11, 15, 2, 3, d);
      s = { ...s, eyes: 'blink', mouth: false, fire: false };
      head(14, 12);
      p.outline(k);
      flames.push([tip[0], tip[1] - 2, 3]);
      fireUp();
      return p;
    }
    p.ell(13.6, 16, 6.8, 2.7, o).rect(9, 14, 1, 4, c).rect(10, 14, 2, 4, d).rect(16, 14, 1, 4, c);
    const neck = (t: number) => bend([12, 15.5], [8, 8.5], [17, 8.4], t);
    for (const t of [0.15, 0.4, 0.62]) {
      const [x, y] = neck(t);
      p.poly([[x, y - 2], [x - 4.6, y - 2.6], [x - 1.6, y + 1.6]], r);
    }
    snake(p, neck, (t) => 2.8 - t * 0.2, band, 20);
    head(14, 4);
    p.outline(k);
    flames.push([tip[0], tip[1] - 2, s.fire ? 7 : 5]);
    if (s.fire) flames.push([7, 12, 5], [11, 3, 4], [24, 17, 4]);
    fireUp();
    return p;
  }
  // Along the ground: the body ripples back from its neck in loops.
  const fast = s.pose === 'run';
  const leap = s.pose === 'jump';
  const ph = (st / (fast ? RUN_FRAMES : 8)) * Math.PI * 2;
  const nk: [number, number] = [fast ? 18 : 16.5, leap ? 15 : 18.6];
  const top: [number, number] = fast ? [22, 13] : [20, 10.5];
  const tall = fast ? 5.4 : leap ? 1.5 : 3.6;
  const at = (t: number): [number, number] => {
    if (t > 0.76) return bend(nk, [nk[0] + (fast ? 3.5 : 4.6), nk[1] - 0.6], top, (t - 0.76) / 0.24);
    const u = t / 0.76;
    const hump = (0.5 + 0.5 * Math.sin(u * 9.4 + ph)) * tall * Math.sin(Math.PI * Math.min(u * 0.9 + 0.1, 1)) ** 0.6;
    return [mixTo(-5, nk[0], u), (leap ? mixTo(20, nk[1], u) : nk[1] + (1 - u) * 1.6) - hump];
  };
  const girth = (t: number) => mixTo(1.1, 2.9, Math.min(t / 0.55, 1));
  for (let i = 2; i < 11; i++) {
    const t = i / 12.5;
    const [x, y] = at(t);
    p.poly([[x + 1.2, y - girth(t) + 1], [x - 2.6, y - girth(t) - 2], [x - 1.6, y - girth(t) + 1]], r);
  }
  snake(p, at, girth, band, 44);
  head(Math.round(top[0] - 3), Math.round(top[1] - 4.5));
  p.outline(k);
  const [tx, ty] = at(0);
  flames.push([tx - 1, ty - 1, fast || s.fire ? 6 : 5]);
  if (fast || s.fire) flames.push([at(0.3)[0], at(0.3)[1] - 4, 4], [at(0.58)[0], at(0.58)[1] - 4, 3]);
  fireUp();
  return p;
}

/** A deer's skull, worn like a mask over the top of its head and drawn out to a point: h bone, w where the light falls, s in shadow, k the hollows of its eye and nose, t teeth. */
const WENDIGO_SKULL = [
  '..hwwh........',
  '.hwwwwwh......',
  'hwkkkwwwwh....',
  'hwkkkhwwwwwh..',
  'shkkkshhwwwwh.',
  '.sskksshhhkkhh',
  '...s..t.t.hhhh',
  '............s.',
];
/** The wendigo on its hind legs, having grown this much (`tall`): its hips, its shoulders, and how long its neck is. */
const wendigoStands = (T: number) => ({ hip: [8.6, 6 - 24 * T] as [number, number], sh: [13.8 + 4 * T, -4 - 34 * T] as [number, number], neck: 8 + 4 * T });
/** …and where its mouth is then (pixels). */
export const wendigoMaw = (T: number, sit = false): [number, number] => {
  if (sit) return [12.4 + 10, 2.6 - 21 * T - 7.4 - 4 * T + 2];
  const { sh, neck } = wendigoStands(T);
  return [sh[0] + 9, sh[1] - neck + 2];
};
/** Where a wendigo's arms join on: the middle of its ribcage (its spine from `hip` through `by` to `sh`), where that's deepest. */
const ribs = (hip: [number, number], by: [number, number], sh: [number, number]): [number, number] => {
  const [x, y] = bend(hip, by, sh, 0.74);
  return [x - 0.2, y + 0.8];
};
/** The wendigo's near arm, standing still or crouched: where it hangs from (pixels), and how far it reaches. */
export function wendigoArm(T: number, sit = false): { from: [number, number]; len: number } {
  const R = longer(T);
  const len = (UPPER + FORE) * R;
  if (sit) return { from: ribs([8.4, 18.4], [5 - T, 8 - 14 * T], [12.4, 2.6 - 21 * T]), len };
  const at = wendigoStands(T);
  const hip: [number, number] = [at.hip[0], at.hip[1] + 1.2 * R];
  const sh: [number, number] = [at.sh[0], at.sh[1] + 1.2 * R];
  return { from: ribs(hip, [hip[0] - 1 - 2 * T, mixTo(hip[1], sh[1], 0.7)], sh), len };
}
/** Its upper arm and forearm (pixels, before it grows). */
const UPPER = 7.4;
const FORE = 7.2;
/** Wendigo: a hungry spirit of the northern winter. Broad shoulders on a starved frame, a long shaggy neck, a deer's skull for a face and a heart of ice. */
function wendigo(s: Pose): Pix {
  const o = '#262432', d = '#191722', hi = '#4d4a63', v = '#33313f', rib = '#676480', rim = '#646887', claw = '#b9b19c', frost = '#cfeefa', glow = '#8ce9ff';
  const bone = { h: '#e6ddc6', w: '#faf5e6', s: '#b3a88d', k: '#14121b', t: '#f3ecd8' };
  const T = s.tall ?? 0;
  const p = new Pix(8 + Math.ceil(T * 8), 8 + Math.ceil(T * 10), 32 + Math.ceil(T * 40));
  const st = s.step ?? 0;
  const lights = [] as [XY, string][]; // (drawn after the outline)
  /** Locks of its ragged mane, standing out from its back: [x, y, which way, how long]. Frost on the ends. */
  const mane = (list: [number, number, number, number][]) => {
    for (const [x, y, a, n] of list) {
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      p.poly([[x - dy * 1.8, y + dx * 1.8], [x + dx * n, y + dy * n], [x + dy * 1.8, y - dx * 1.8]], o);
      lights.push([[Math.floor(x + dx * (n - 1)), Math.floor(y + dy * (n - 1))], frost]);
    }
  };
  /** (Drawn after the outline too: there'd be no daylight between the points with one round each.) */
  const antler = (x: number, y: number, way: 1 | -1, c: string, tip: string) => {
    ANTLER.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '.') lights.push([[x - (9 - i) * way, y - 12 + j], ch === 'i' ? tip : c]);
    }));
  };
  /** `droop`: how far the end of its nose hangs. */
  const head = (x: number, y: number, droop = 0) => {
    const open = s.fire ? 3 : s.mouth ? 1 : 0;
    // Everything the skull doesn't cover is black: the back of its head, an ear, and the whole lower jaw.
    p.ell(x + 1.2, y + 3.8, 2.6, 3.4, d);
    p.poly([[x + 1, y + 1.2], [x - 4, y + 2.2], [x - 0.4, y + 4]], o);
    p.poly([[x + 1, y + 4.4], [x + 11, y + 7 + open + droop * 0.8], [x + 10, y + 8.2 + open + droop * 0.6], [x + 5.4, y + 8 + open], [x + 1.4, y + 8]], d);
    if (open) p.rect(x + 4, y + 6, 7, open + 1, '#4a1f2b');
    if (open > 2) p.pts([[x + 5, y + 8], [x + 7, y + 9], [x + 9, y + 9]], bone.t);
    for (let i = 0; i < 14; i++) p.stamp(x + i, y + Math.round((i / 13) * droop), WENDIGO_SKULL.map((row) => row[i]), bone);
    const up = y - (s.ear ? 1 : 0);
    antler(x + 4, up, -1, '#7d6c50', '#9a8764'); // the far one
    antler(x + 3, up, 1, '#a38f69', '#c8b68c');
    if (s.eyes === 'blink') lights.push([[x + 2, y + 4], '#4d93b5'], [[x + 3, y + 4], '#4d93b5'], [[x + 4, y + 4], '#4d93b5']);
    else if (s.eyes === 'happy') lights.push([[x + 2, y + 4], glow], [[x + 3, y + 3], glow], [[x + 4, y + 4], glow]);
    else lights.push([[x + 3, y + 3], '#ffffff'], [[x + 4, y + 3], glow], [[x + 3, y + 4], glow]);
  };
  /** A long, sinewy limb through these joints: thickest at the top, down to skin and bone. */
  const rod = (pts: [number, number][], c: string) => {
    const n = (pts.length - 1) * 24;
    for (let i = 0; i <= n; i++) {
      const k = Math.min(Math.floor(i / 24), pts.length - 2);
      const t = i / 24 - k;
      const w = Math.round(mixTo(3 + 0.6 * T, 2, Math.min((i / n) * 2.4, 1)));
      const [x, y] = [mixTo(pts[k][0], pts[k + 1][0], t), mixTo(pts[k][1], pts[k + 1][1], t)];
      p.rect(Math.round(x - (w - 2) / 2), Math.round(y - (w - 2) / 2), w, 2, c);
    }
  };
  const R = longer(T); // how much longer its legs are
  /** A deer's hind leg: the knee forward, the hock back, down to a hoof. */
  const leg = ([hx, hy]: [number, number], [fx, fy]: [number, number], c: string) => {
    rod([[hx, hy], [mixTo(hx, fx, 0.4) + 2.8 * R, mixTo(hy, fy, 0.4)], [mixTo(hx, fx, 0.72) - 1.8 * R, mixTo(hy, fy, 0.72)], [fx, fy - 1]], c);
    p.rect(Math.round(fx), Math.round(fy), 3, 1, claw);
  };
  const hand = (x: number, y: number) => p.rect(x - 1, y, 1, 2, claw).rect(x + 1, y, 1, 3, claw).rect(x + 3, y - 1, 1, 2, claw).rect(x, y - 1, 3, 1, hi);
  /** An arm, the elbow back, with long bony fingers. */
  const arm = ([x, y]: [number, number], [hx, hy]: [number, number], c: string, bend = 2.4) => {
    rod([[x, y], [mixTo(x, hx, 0.48) - bend, mixTo(y, hy, 0.48)], [hx, hy]], c);
    hand(Math.round(hx), Math.round(hy) + 1);
  };
  const heart = (x: number, y: number) => {
    lights.push([[x, y], '#ffffff'], [[x + 1, y], glow], [[x, y + 1], glow], [[x + 1, y + 1], '#4fa9c9']);
  };
  /** Its trunk, from its hips up along a spine through `by`: a starved waist under a great deep ribcage, with the ribs showing. */
  const trunk = (hip: [number, number], by: [number, number], sh: [number, number]) => {
    const n = Math.round(Math.hypot(sh[0] - hip[0], sh[1] - hip[1]));
    const on = (t: number) => bend(hip, by, sh, t);
    for (let i = 0; i <= n * 2; i++) {
      const t = i / (n * 2);
      const w = t < 0.3 ? mixTo(2.1, 1.25, t / 0.3) : mixTo(1.25, 3.6, Math.sin(Math.min((t - 0.3) / 0.45, 1) * (Math.PI / 2)));
      p.ell(...on(t), w * (1 + 0.35 * T), 2.2, o);
    }
    for (let i = Math.round(n * 0.46); i < n * 0.92; i += 3) {
      const [x, y] = on(i / n).map(Math.round);
      p.pts([[x - 1, y], [x, y], [x + 1, y + 1], [x + 2, y + 1]], hi);
      if (T > 0.4) p.px(x + 3, y + 1, hi).px(x - 2, y, hi);
    }
    const [x, y] = on(0.74);
    heart(Math.floor(x + 2.6 + 0.6 * T), Math.round(y - 1)); // (just in front of its shoulder)
  };
  /** Where its arms join on: the middle of its ribcage, where that's deepest. (Any further up or forward and they seem to grow out of its neck.) */
  const shoulder = ribs;
  /** Its near arm, reaching from (x, y) to `to`: the elbow bent down and out of the way, the hand open around whatever's there. */
  const reach = ([x, y]: [number, number], to: [number, number], c: string) => {
    const [a, b] = [UPPER * R, FORE * R];
    const [dx, dy] = [to[0] - x, to[1] - y];
    const d = Math.max(Math.hypot(dx, dy), 0.01);
    const [ux, uy] = [dx / d, dy / d];
    // (Further than it reaches, it stretches: there's not much to it but sinew.)
    const along = d >= a + b ? (a / (a + b)) * d : (a * a + d * d - b * b) / (2 * d);
    const off = Math.sqrt(Math.max(a * a - along * along, 0));
    const side = ux >= 0 ? 1 : -1;
    rod([[x, y], [x + ux * along - uy * off * side, y + uy * along + ux * off * side], to], c);
    p.rect(Math.round(to[0]) - 1, Math.round(to[1]) - 1, 3, 1, hi).rect(Math.round(to[0]) - 2, Math.round(to[1]), 1, 2, claw).rect(Math.round(to[0]) + 2, Math.round(to[1]) - 2, 1, 2, claw).rect(Math.round(to[0]) + 2, Math.round(to[1]) + 1, 1, 2, claw);
  };
  const done = () => {
    p.outline(rim); // (pale as moonlight, or a black spirit would be lost on a dark theme)
    for (const [[x, y], c] of lights) p.px(x, y, c);
    return p;
  };
  /**
   * Everything above its shoulders: a long shaggy neck, thick at the bottom and leaning forward, and its head well clear at the top of it.
   * `n`: how long the neck is. `lean`: how far forward it carries its head. `droop`: see `head`.
   */
  const bust = ([x0, y0]: [number, number], n: number, lean: number, droop = 0) => {
    const [x1, y1] = [x0 + lean, y0 - n];
    const on = (t: number) => bend([x0 - 0.4, y0], [x0 + lean * 0.2, y0 - n * 0.6], [x1, y1], t);
    for (let t = 0; t <= 1; t += 0.05) p.ell(...on(t), mixTo(3.4, 1.6, t ** 0.55) * (1 + 0.15 * T), 1.7, o);
    // Its mane: longest over its shoulders, and down its throat.
    mane([[x0 - 2.6, y0 + 1.6, -2.9, 4.4], [on(0.2)[0] - 1.8, on(0.2)[1], -2.8, 4], [on(0.55)[0] - 0.6, on(0.55)[1], -2.7, 3], [on(0.9)[0] - 0.6, on(0.9)[1], -2.6, 2.6]]);
    p.poly([[x0 + 1, y0 - 0.6], [x0 + 4.2, y0 + 1], [x0 + 3.4, y0 + 4.4], [x0 + 0.6, y0 + 2]], o);
    for (const t of [0.15, 0.45, 0.75]) {
      const [x, y] = on(t).map(Math.round);
      p.pts([[x, y], [x, y + 1], [x + 2 - (t > 0.6 ? 1 : 0), y + 1]], hi);
    }
    head(Math.round(x1 - 1), Math.round(y1 - 5), droop);
  };
  if (s.pose === 'sleep') {
    // Sitting on the ground, its arms round its shins and its skull on its knees.
    const knee = 11 - 10 * T;
    const sh: [number, number] = [9.6, 9 - 13 * T];
    rod([[10, 19], [23, knee], [22, 20]], v); // far leg
    p.rect(22, 22, 3, 1, claw);
    mane([[3.8, 15 - 4 * T, -3, 3], [4.2, 11.6 - 9 * T, -2.8, 4.2]]);
    trunk([8.4, 19.4], [4.6, 13 - 6 * T], sh);
    s = { ...s, eyes: 'blink', mouth: false, fire: false };
    rod([[8, 20], [20, knee], [18, 20]], hi);
    p.rect(18, 22, 3, 1, claw);
    bust(sh, 4 - T, 5.4, 2);
    rod([shoulder([8.4, 19.4], [4.6, 13 - 6 * T], sh), [12, 16 - 5 * T], [20, 16]], rib); // arm round its shins
    p.rect(21, 16, 2, 1, claw).rect(21, 18, 2, 1, claw);
    p.ell(sh[0] - 1.4, sh[1] - 1.6, 1.6, 0.8, '#f4fbff'); // (a little snow has settled on it)
    return done();
  }
  if (s.pose === 'sit') {
    // Crouched, as if it's stalking something: knees up by its chest, long arms down to the ground.
    const breath = s.tail === 1 ? 0.5 : 0;
    const knee = 10 - 13 * T;
    const sh: [number, number] = [12.4, 2.6 - 21 * T - breath];
    rod([[9, 17], [20, knee + 2], [18 + T, 20]], v); // far leg
    p.rect(18 + Math.round(T), 22, 3, 1, claw);
    const ch = shoulder([8.4, 18.4], [5 - T, 8 - 14 * T], sh);
    arm([ch[0] + 1.6, ch[1] - 0.2], [25 + 3 * T, 18], v, -2 - 2 * T);
    mane([[sh[0] - 5.4, sh[1] + 9 + T * 7, -2.95, 3], [sh[0] - 4.4, sh[1] + 5 + T * 3, -2.8, 4.2]]);
    trunk([8.4, 18.4], [5 - T, 8 - 14 * T], sh);
    rod([[8, 18], [17, knee], [13, 20]], hi);
    p.rect(13, 22, 3, 1, claw);
    bust(sh, 7.4 + 4 * T, 3.6);
    if (s.hand) reach(ch, s.hand, rib);
    else arm(ch, [18, knee], rib, 3 + 2 * T); // (resting on its knee)
    return done();
  }
  // On its hind legs, stooped, its long arms swinging. Running, it throws itself forward: great long strides, knees high, arms pumping.
  const leap = s.pose === 'jump';
  const fast = s.pose === 'run';
  const ph = (st / (fast ? RUN_FRAMES : 8)) * Math.PI * 2;
  /** A leg, walking: planted, its foot goes back exactly as fast as the body goes forward, and then swings through: how far forward (-1 to 1), and how high. */
  const stride = (a: number): [number, number] => {
    const u = (((ph + a) / (Math.PI * 2)) % 1 + 1) % 1;
    return u < 0.5 ? [1 - 4 * u, 0] : [-Math.cos((2 * u - 1) * Math.PI), Math.sin((2 * u - 1) * Math.PI)];
  };
  const open = fast ? Math.abs(Math.cos(ph)) : Math.abs(stride(0)[0]);
  const dip = leap ? 0 : (fast ? (1 - open) * 1.8 : open * 1.2) * R; // walking, lower as its stride opens; running, as its weight comes down on a leg
  const at = wendigoStands(T);
  const hip: [number, number] = [at.hip[0], at.hip[1] + dip];
  const sh: [number, number] = fast ? [hip[0] + 8 + 6 * T, hip[1] - 8 - 9 * T] : [at.sh[0], at.sh[1] + dip];
  const foot = (a: number): [number, number] => (leap ? (a ? [6, 19] : [12, 22]) : fast ? [10 + Math.cos(ph + a) * 9 * R, GROUND - (Math.max(-Math.sin(ph + a), 0) * 7 + Math.max(-Math.cos(ph + a), 0) * 2) * R] : [9.8 + stride(a)[0] * 5.4 * R, GROUND - stride(a)[1] * 3.2 * R]);
  const spine: [number, number] = [hip[0] - 1 - 2 * T, mixTo(hip[1], sh[1], 0.7)];
  const ch = shoulder(hip, spine, sh);
  const wrist = (a: number): [number, number] => {
    const c = Math.cos(ph + a);
    if (leap) return [ch[0] + (a ? 11 : 9) * R, ch[1] + (a ? -0.8 : 3.2)]; // (reaching out)
    return [ch[0] + 2 - c * 8.4 * R, ch[1] - 1.8 + (12 - Math.max(-c, 0) * 6 - Math.max(c, 0) * 1.6) * R];
  };
  /** An arm hanging from shoulder (x, y). Walking, it swings like a pendulum, well out in front and right back behind, with a loose elbow that folds as it comes forward. */
  const swing = (x: number, y: number, a: number, c: string, bend: number) => {
    if (leap || fast) return arm([x, y], wrist(a), c, bend);
    const back = Math.cos(ph + a);
    const upper = -0.02 - back * 0.56;
    const fore = upper + 0.22 - back * 0.18;
    const elbow: [number, number] = [x + Math.sin(upper) * 7.4 * R, y + Math.cos(upper) * 7.4 * R];
    const hx = elbow[0] + Math.sin(fore) * 7.2 * R, hy = elbow[1] + Math.cos(fore) * 7.2 * R;
    rod([[x, y], elbow, [hx, hy]], c);
    hand(Math.round(hx), Math.round(hy) + 1);
  };
  swing(ch[0] + 1.6, ch[1] - 0.2, Math.PI, v, 2 * R);
  leg(hip, foot(Math.PI), v);
  mane([[sh[0] - 4, sh[1] + 8 + 5 * T, -2.95, 3], [sh[0] - 3.6, sh[1] + 4.8 + 2 * T, -2.8, 4]]);
  trunk(hip, spine, sh);
  leg([hip[0] - 0.6, hip[1]], foot(0), hi);
  bust(sh, at.neck - (fast ? 1.6 : 0), fast ? 5 : 2.6);
  if (s.hand && !leap && !fast) reach(ch, s.hand, rib);
  else swing(ch[0], ch[1], 0, rib, -0.6 * R);
  return done();
}

/** Those that lie down first and only then curl up (see Pose.step). */
export const SETTLES: PetKind[] = ['cat', 'fox', 'kitsune', 'raccoon', 'raiju', 'dragon'];

const DRAW: Record<PetKind, (s: Pose) => Pix> = { cat, dog, fox, dragon, redpanda, bunny, capybara, frog, kitsune, bird, owl, penguin, phoenix, unicorn, ghost, cerberus, duck, raccoon, axolotl, panda, otter, bat, baku, mimic, bakunawa, raiju, xiuhcoatl, wendigo };
/** Draw a pose: from behind if it's climbing a wall, or else from the side. */
const draw = (kind: PetKind, s: Pose): Pix => {
  const back = s.pose === 'climb' && BACKS[kind];
  return back ? back(new Pix(6, 6, 30 + Math.ceil((s.tall ?? 0) * 42), 12), s) : DRAW[kind](s);
};

export interface PetInfo {
  id: PetKind;
  name: string;
  /** A creature of myth or legend, not an everyday animal: listed separately. */
  myth?: boolean;
  /** What it says when you click it. */
  sound: string;
  hint: string;
  /** What you do to set off its special move, and what it does (see moments.ts). */
  show: string;
  /** Pixels per second when walking (or flying). */
  speed: number;
  /** How it gets around. */
  move: 'walk' | 'hop' | 'waddle' | 'fly';
  /** When it's most awake: night creatures sleep through the day, day creatures through the night. */
  awake: 'day' | 'night' | 'any';
  /** Flying creatures that land and sit (and the bird perches on friends). */
  lands?: boolean;
  /** Can climb up onto the tops of windows (see CLIMBERS in petJumps.ts). Fliers land on them instead; everyone else stays on the ground. */
  climbs?: boolean;
}

export const PETS: PetInfo[] = [
  { id: 'cat', name: 'Cat', sound: 'meow', hint: 'Does as it pleases. Climbs your windows, finds the best spot, and curls up in it', show: 'Move a due date and it looks you in the eye, then nudges the old date off a ledge', speed: 28, move: 'walk', awake: 'any', climbs: true },
  { id: 'dog', name: 'Dog', sound: 'woof!', hint: 'Your biggest fan. Trots everywhere with its tail going, and is always glad to see you', show: 'Finish a daily assignment or a to-do and it races off to fetch a ball', speed: 40, move: 'walk', awake: 'day' },
  { id: 'fox', name: 'Fox', sound: 'yip!', hint: 'Quick and clever, with a tail nearly as big as it is. A nimble climber', show: 'Add an assignment and it pounces on it, headfirst, like a fox into snow', speed: 46, move: 'walk', awake: 'any', climbs: true },
  { id: 'redpanda', name: 'Red Panda', sound: 'squeak!', hint: 'A gentle climber with a ringed tail. Tries to look fierce; only ever looks huggable', show: 'Finish a project and it stands up tall with both arms in the air', speed: 30, move: 'walk', awake: 'any', climbs: true },
  { id: 'raccoon', name: 'Raccoon', sound: 'chrrr!', hint: 'A masked night owl with busy little paws. There’s always a snack somewhere', show: 'Import from email or a calendar and it rummages through the box to see what you got', speed: 34, move: 'walk', awake: 'night', climbs: true },
  { id: 'panda', name: 'Panda', sound: '*munch*', hint: 'In no hurry at all. Munches bamboo, then rolls over for the fun of it', show: 'Start a study block and it starts a bamboo stalk: what’s left of it is the time you have left', speed: 18, move: 'walk', awake: 'any' },
  { id: 'capybara', name: 'Capybara', sound: '…chill', hint: 'The calmest one here. Nothing bothers it, and everybody wants to sit next to it', show: 'When a break starts, it opens a hot spring and the others climb in', speed: 18, move: 'walk', awake: 'any' },
  { id: 'bunny', name: 'Bunny', sound: '*thump*', hint: 'Never walks when it can hop. Early to rise, and quick to bolt if something startles it', show: 'Finish something in Quick Wins and it does a binky: a twisting leap for joy', speed: 44, move: 'hop', awake: 'day' },
  { id: 'frog', name: 'Frog', sound: 'ribbit', hint: 'Sits very still, then goes a very long way at once. Sticky toes can climb anything', show: 'Delete an assignment and its tongue snaps it right up', speed: 54, move: 'hop', awake: 'any', climbs: true },
  { id: 'duck', name: 'Duck', sound: 'quack!', hint: 'A proud parent, with two ducklings paddling along behind in a perfect line', show: 'Add a repeating assignment and more ducklings join the line', speed: 22, move: 'waddle', awake: 'day' },
  { id: 'penguin', name: 'Penguin', sound: 'squawk!', hint: 'Waddles when it’s calm, and toboggans on its belly when it’s not', show: 'Each study block you finish adds a pebble to today’s nest', speed: 22, move: 'waddle', awake: 'day' },
  { id: 'axolotl', name: 'Axolotl', sound: 'blub!', hint: 'Frilly, wiggly and always smiling. Takes life slowly and blows bubbles at it', show: 'Regenerate your plan and it regrows its tail, good as new', speed: 16, move: 'walk', awake: 'any' },
  { id: 'otter', name: 'Otter', sound: 'eek eek!', hint: 'Playful all day long. Lies back as if it’s floating and juggles its favorite pebble', show: 'Check off one task in a shared block and it cracks open a clam', speed: 36, move: 'walk', awake: 'day' },
  { id: 'bird', name: 'Little Bird', sound: 'tweet!', hint: 'Flits about by day and likes to ride on its friends’ heads', show: 'Open Miridian for the first time each day and it sings you what’s due', speed: 50, move: 'fly', awake: 'day', lands: true },
  { id: 'owl', name: 'Owl', sound: 'hoo hoo', hint: 'Wise, quiet, and asleep until dark. Then it glides about on silent wings', show: 'Pop out the timer and it gets out a book and reads beside you until you’re done', speed: 34, move: 'fly', awake: 'night', lands: true },
  { id: 'bat', name: 'Bat', sound: 'eep eep!', hint: 'Spends the day upside down on a twig it brought itself. Out and about after dark', show: 'Search your list and it finds the matches by echo', speed: 48, move: 'fly', awake: 'night', lands: true },
  { id: 'dragon', name: 'Dragon', sound: 'rawr~', hint: 'An old fire-breather with a glowing chest. Swoops low over the ground, and its wings whip up the wind', show: 'Finish something in Do Now and it burns it to nothing', myth: true, speed: 36, move: 'fly', awake: 'any', lands: true },
  { id: 'phoenix', name: 'Phoenix', sound: 'kreee!', hint: 'A bird of living flame. Trails embers wherever it flies, and never stays gone for long', show: 'Finish something overdue and it bursts into flames, then rises from the ashes: a fresh start', myth: true, speed: 40, move: 'fly', awake: 'any', lands: true },
  { id: 'kitsune', name: 'Kitsune', sound: 'kon kon!', hint: 'Japan’s fox spirit. Conjures blue fox fire, borrows its friends’ shapes, and glows after dark', show: 'Finished work earns it more tails, all the way up to nine', myth: true, speed: 40, move: 'walk', awake: 'night', climbs: true },
  { id: 'unicorn', name: 'Unicorn', sound: 'neigh~', hint: 'Proud, shy and a little bit magic. Its horn glows, and it leaves sparkles where it steps', show: 'Finish everything planned for today and it gallops out a rainbow', myth: true, speed: 42, move: 'walk', awake: 'day' },
  { id: 'ghost', name: 'Ghost', sound: 'boo!', hint: 'Friendly, mostly. Fades in and out after dark, and can’t resist a good “boo!”', show: 'Undo a delete or a check-off and it brings it back from the dead', myth: true, speed: 24, move: 'fly', awake: 'night' },
  { id: 'cerberus', name: 'Cerberus Pup', sound: 'woof! arf! WOOF!', hint: 'Guards the gates of the underworld, when it isn’t chasing its tails. Three heads, one fiery sword', show: 'Finish an exam and it splits into three wolves to howl about it', myth: true, speed: 38, move: 'walk', awake: 'any' },
  { id: 'baku', name: 'Baku', sound: 'pfff~', hint: 'Japan’s dream eater. Pads about at night, nibbling the z’s off sleeping friends', show: 'Finish your last overdue assignment and it swallows the nightmare whole', myth: true, speed: 24, move: 'walk', awake: 'night' },
  { id: 'mimic', name: 'Mimic', sound: '*creak*', hint: 'An ordinary treasure chest. Nothing to see here. Go on, open it…', show: 'Export or print and it coughs up the pages', myth: true, speed: 38, move: 'hop', awake: 'any' },
  { id: 'bakunawa', name: 'Bakunawa', sound: 'ssshhh~', hint: 'The moon-eating sea serpent of the Philippines. Swims through the night air, and gives the moon back if its friends make enough noise', show: 'Change the theme and it swallows the old moon, then brings up a new one', myth: true, speed: 36, move: 'fly', awake: 'night', lands: true },
  { id: 'raiju', name: 'Raiju', sound: 'krrr-KOW!', hint: 'Japan’s thunder beast. Its fur crackles when a storm is near, and it’s the one who calls the storm', show: 'Finish something two or more days early and it strikes like lightning', myth: true, speed: 48, move: 'walk', awake: 'any', climbs: true },
  { id: 'xiuhcoatl', name: 'Xiuhcoatl', sound: 'tssss!', hint: 'The Aztec fire serpent, a weapon of the sun itself. Its tail never goes out, so friends coil up close to keep warm', show: 'The first assignment you finish each day lights a new sun', myth: true, speed: 30, move: 'walk', awake: 'day', climbs: true },
  { id: 'wendigo', name: 'Wendigo', sound: 'hooo…', hint: 'A gaunt winter spirit from Algonquian legend, with a deer’s skull and a heart of ice. The more it eats, the bigger and hungrier it gets', show: 'Finish an assignment and it eats the node right off your Matrix, towering higher with every one until midnight', myth: true, speed: 28, move: 'walk', awake: 'night', climbs: true },
];

/** How each creature runs: its 6-frame stride, and what its feet kick up. (Fliers don't run; the penguin toboggans.) */
export interface Gait {
  /** Screen px covered per stride, and how high it bounds. */
  stride: number;
  lift: number;
  /** Times it's off the ground each stride: 2 for a supple back (gathered and stretched), 1 for a stiff one. 0: it swims or sprints. */
  air: 0 | 1 | 2;
  /** Floats: it glides along, barely rising and falling, and is drawn with six times the frames. */
  floats?: boolean;
  /** On two legs: one step is as high as the next. */
  even?: boolean;
  /** Runs faster than its walking speed would suggest. */
  pace?: number;
  kicks: 'dust' | 'foxfire' | 'embers' | 'sparkles' | 'bubbles' | 'bolts' | 'snow';
}
export const GAITS: Partial<Record<PetKind, Gait>> = {
  cat: { stride: 56, lift: 6, air: 2, pace: 1.35, kicks: 'dust' },
  dog: { stride: 66, lift: 9, air: 2, pace: 1.1, kicks: 'dust' },
  fox: { stride: 68, lift: 4, air: 2, pace: 1.1, kicks: 'dust' },
  bunny: { stride: 64, lift: 10, air: 2, pace: 1.1, kicks: 'dust' },
  redpanda: { stride: 46, lift: 7, air: 2, pace: 1.15, kicks: 'dust' },
  raccoon: { stride: 48, lift: 5, air: 2, pace: 1.1, kicks: 'dust' },
  panda: { stride: 40, lift: 4, air: 2, pace: 1.3, kicks: 'dust' },
  capybara: { stride: 42, lift: 4, air: 1, pace: 1.5, kicks: 'dust' },
  duck: { stride: 30, lift: 0, air: 0, pace: 1.3, kicks: 'dust' },
  axolotl: { stride: 36, lift: 0, air: 0, pace: 1.5, kicks: 'bubbles' },
  otter: { stride: 54, lift: 7, air: 2, pace: 1.15, kicks: 'dust' },
  baku: { stride: 44, lift: 4, air: 1, pace: 1.5, kicks: 'dust' },
  kitsune: { stride: 200, lift: 9, air: 2, floats: true, pace: 1.1, kicks: 'foxfire' },
  unicorn: { stride: 78, lift: 8, air: 1, pace: 1.15, kicks: 'sparkles' },
  cerberus: { stride: 66, lift: 7, air: 2, pace: 1.1, kicks: 'embers' },
  raiju: { stride: 78, lift: 5, air: 2, pace: 1.35, kicks: 'bolts' },
  xiuhcoatl: { stride: 58, lift: 0, air: 0, floats: true, pace: 1.25, kicks: 'embers' },
  wendigo: { stride: 104, lift: 9, air: 2, floats: true, even: true, pace: 1.35, kicks: 'snow' },
};
/** Which frame to draw, `u` (0–1) of the way through its stride. */
export const runFrame = ({ floats }: Gait, u: number) => (floats ? Math.floor(u * RUN_FRAMES * 6) / 6 : Math.floor(u * RUN_FRAMES));
/** How high a runner is, `u` (0–1) of the way through its stride. */
export function runHeight({ lift, air, floats, even }: Gait, u: number): number {
  const v = u - 0.5 / RUN_FRAMES; // gathered in the middle of frame 0, stretched in the middle of frame 3
  if (floats) return (0.5 + 0.5 * Math.cos(v * Math.PI * 4)) * lift * (even || (u > 1 / 3 && u < 5 / 6) ? 1 : 0.7);
  if (air === 1) return Math.max(Math.cos(v * Math.PI * 2), 0) * lift;
  if (air === 2) return Math.max(Math.cos(v * Math.PI * 4), 0) * lift * (u > 0.33 && u < 0.83 ? 1 : 0.6);
  return 0;
}

const tops = new Map<string, { x: number; y: number }>();
/**
 * Where the top of a creature's head is in a pose: px above the bottom of its sprite and
 * px from its left edge (facing right). It's where the little bird lands.
 */
export function headTop(kind: PetKind, pose: Pose['pose'], scale: number, tall = 0): { x: number; y: number } {
  const key = `${kind}:${pose}:${tall}`;
  let t = tops.get(key);
  if (!t) {
    const { g, pad, over } = draw(kind, { pose, tall });
    const top = Math.max(g.findIndex((row) => row.some(Boolean)), 0);
    const xs: number[] = [];
    for (let y = top; y < top + 3; y++) g[y].forEach((c, x) => c && xs.push(x - pad));
    const x = xs.length ? (Math.min(...xs) + Math.max(...xs) + 1) / 2 : ART_W / 2;
    tops.set(key, (t = { x, y: ART_H - (top - over) - 1 }));
  }
  return { x: t.x * scale, y: t.y * scale };
}

const cache = new Map<string, string>();
const poseKey = (s: Pose) => `${s.pose}|${s.step ?? 0}|${s.tail ?? 0}|${s.eyes ?? 'open'}|${s.ear ? 1 : 0}|${s.mouth ? 1 : 0}|${s.fire ? 1 : 0}|${s.solo ?? 0}|${s.neck ?? 0}|${s.down ?? 0}|${s.tails ?? 0}|${s.grow ?? '-'}|${s.tall ?? 0}|${s.hand ?? '-'}|${s.wear ?? '-'}`;
// ── Looks: a new coat for each creature, earned (see lib/milestones). Each one is the same drawing in new colors. ──
export interface Look {
  id: string;
  /** What it's called (whole, as in "the gold-hoard dragon"), and a line about it. */
  name: string;
  about: string;
  /** Its colors: each of the creature's own, and what it becomes. */
  swap: Record<string, string>;
}
export const LOOKS: Partial<Record<PetKind, Look>> = {
  dog: {
    id: 'husky', name: 'Snow husky', about: 'A month of mornings by your side, and it’s grown a thick winter coat (and ice-blue eyes) to keep them going.',
    swap: { '#c08552': '#8d97a6', '#7b4a2a': '#4b5361', '#f6e3c8': '#f4f7fb', '#3a2312': '#1f242c', '#1f140c': '#2f8fe0', '#2a1a12': '#15181d' },
  },
  dragon: {
    id: 'hoard', name: 'Gold-hoard dragon', about: 'It has slept on its treasure so long its scales have turned to gold.',
    swap: { '#35ab9a': '#e6b83f', '#1d7173': '#b9852a', '#164f54': '#8c5d1d', '#0b2a2f': '#3d2508', '#0c1f22': '#2b1906', '#c9774a': '#f3d98a', '#8a4a30': '#a8762a', '#e9c07a': '#fff1b8', '#c99a52': '#e8c060' },
  },
  cerberus: {
    id: 'underworld', name: 'Underworld cerberus', about: 'Fresh from the gates below: ash-black fur, and embers that glow blue.',
    swap: { '#776680': '#3a4058', '#463a52': '#1d2133', '#63546c': '#30364d', '#5c4d64': '#2a3046', '#93809b': '#4f8fd6', '#1c1522': '#07080f', '#d3bfd0': '#bfe3ff', '#b99bb8': '#8fc7f0', '#a895a6': '#7fa0c8', '#9a7f9a': '#5d7aa6', '#917791': '#55709a', '#ffa63d': '#7fd6ff', '#ff6a2b': '#3d8bff', '#d9a441': '#9fe0ff' },
  },
  phoenix: {
    id: 'whitehot', name: 'White-hot phoenix', about: 'Reborn so many times that it burns white, like the hottest part of a flame.',
    swap: { '#5c1512': '#7a5418', '#f47a2f': '#fff1c2', '#cf3527': '#ffcf5a', '#ffc93d': '#ffffff', '#f2b01e': '#ffe9a0', '#fff0a8': '#ffffff', '#2a0d08': '#3d2a0c' },
  },
  raiju: {
    id: 'storm', name: 'Storm raiju', about: 'Charged up with a whole thunderstorm: deep violet, crackling yellow.',
    swap: { '#8a9fdc': '#a98be0', '#1f2648': '#2b1a4d', '#5d71b8': '#7350b8', '#4f61a4': '#5e3f9e', '#e8efff': '#f2e8ff', '#171d38': '#1c1033', '#232a4a': '#2e1f4f' },
  },
  bunny: {
    id: 'moon', name: 'Moon rabbit', about: 'The rabbit in the moon, come down for a visit: silver fur, pale as moonlight.',
    swap: { '#d6bf9e': '#e8ecf6', '#b0926c': '#b7bed6', '#4a3826': '#3d4362', '#2a1d12': '#1f2340', '#fffaf2': '#ffffff' },
  },
  redpanda: {
    id: 'golden', name: 'Golden red panda', about: 'A rare golden coat, the color of honey.',
    swap: { '#c8552a': '#e3a548', '#e8a066': '#f7d998', '#3b1d14': '#7a4c22', '#2a130c': '#4a2d14', '#24110b': '#3d2410', '#1a0f0a': '#2e1b0b' },
  },
  unicorn: {
    id: 'rainbow', name: 'Rainbow unicorn', about: 'Every color there is, all down its mane and tail.',
    swap: { '#ff9ecb': '#ff6f6f', '#ffc2d8': '#ffb05c', '#b69bff': '#5fd38a', '#8ed4ff': '#5aa8ff', '#a98bd0': '#b77cff' },
  },
  xiuhcoatl: {
    id: 'obsidian', name: 'Obsidian xiuhcoatl', about: 'Scales of black volcanic glass, banded in turquoise.',
    swap: { '#2fbcae': '#2c2d3c', '#1b8d8c': '#1b1c27', '#0d3639': '#09090f', '#0a2527': '#050508', '#f7e6bd': '#3fd8c6' },
  },
  baku: {
    id: 'nightsky', name: 'Night-sky baku', about: 'Full of all the good dreams it has kept: deep blue, like the sky at night.',
    swap: { '#8587c4': '#33407e', '#5a5c98': '#232c62', '#6f71ad': '#2a356f', '#b9baea': '#8fa2f0', '#2b2950': '#0d1031', '#1b1838': '#080a22', '#ffd6e8': '#ffe9a8', '#eaa3c8': '#f2c766' },
  },
  wendigo: {
    id: 'frost', name: 'Frost wendigo', about: 'So long out in the cold that the frost has got right into it.',
    swap: { '#262432': '#9fb4c6', '#33313f': '#8aa1b5', '#191722': '#6d859b', '#4d4a63': '#c9d9e6', '#676480': '#e4eff7', '#646887': '#3f566c', '#14121b': '#4b6176', '#a38f69': '#d6e4ec', '#7d6c50': '#a8bccb', '#c8b68c': '#eef6fa', '#9a8764': '#c0d2de' },
  },
  kitsune: {
    id: 'celestial', name: 'Celestial kitsune', about: 'A fox that has lived a thousand years turns gold, say the old stories.',
    swap: { '#f3ebe0': '#ffe7a3', '#c2ae99': '#d9a948', '#d3c3b1': '#ebc46c', '#ddd0c1': '#f4d684', '#5e2a34': '#6b3f10', '#3a1020': '#3d2208', '#d8434a': '#ffffff', '#a8485a': '#f6e2b0' },
  },
};
/** A look's colors put onto a drawing. */
// ── The seasons: something to wear while each one lasts, and a coat in its colors to earn (see lib/seasons) ──
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export const SEASONS: Season[] = ['winter', 'spring', 'summer', 'autumn'];

/** Each season's outfit, facing right, drawn so its bottom row sits on the top of the head. */
/**
 * Each season's outfit, facing right, drawn so its bottom row sits on the top of the head. `main` is what has to stand
 * out from the head under it, and `alts` are other colors for it when its own are too like the head's (see fitHat).
 */
const OUTFITS: Record<Season, { name: string; short: string; rows: string[]; pal: Palette; main: string; alts: Palette[]; gold: Palette }> = {
  // A red knit beanie with a white pompom and turn-up.
  winter: { name: 'a knit beanie', short: 'Knit beanie', rows: ['...w...', '..rRr..', '.rRrRr.', 'rRrRrRr', 'wwwwwww'], pal: { r: '#d0403f', R: '#b02e33', w: '#f4f6f8' }, main: 'rR',
    alts: [{ r: '#2f8a46', R: '#23703a' }, { r: '#3a63c4', R: '#2b4c9e' }, { r: '#f4f6f8', R: '#d8dde3', w: '#d0403f' }],
    gold: { r: '#ecb83c', R: '#c99526', w: '#fff6dc' } },
  // Three little flowers on a green vine.
  spring: { name: 'a flower crown', short: 'Flower crown', rows: ['.p..y..p.', 'pYpyOypYp', '.ggggggg.'], pal: { p: '#ff8fbf', Y: '#ffe36b', y: '#fff4b0', O: '#ff9f43', g: '#5fb35f' }, main: 'pg',
    alts: [{ p: '#9b6bff', g: '#2f7a3e' }, { p: '#ffffff', y: '#ffd84a', g: '#2f7a3e' }, { p: '#e0336e', g: '#7ccf5a' }],
    gold: { p: '#ffd34d', Y: '#fff6c2', y: '#fff6c2', O: '#e8a21a', g: '#c99526' } },
  // A straw sun hat with a red band.
  summer: { name: 'a straw sun hat', short: 'Sun hat', rows: ['...sSs...', '..sSsSs..', '..bbbbb..', 'sSsSsSsSs'], pal: { s: '#ecd07e', S: '#d9b45a', b: '#d9534f' }, main: 'sS',
    alts: [{ s: '#f6f3ec', S: '#dcd6c8', b: '#3a63c4' }, { s: '#9a6a36', S: '#7d5429', b: '#2f8a46' }, { s: '#3b3f63', S: '#2c2f4c', b: '#f2b630' }],
    gold: { s: '#f2c94c', S: '#d9ac2e', b: '#fff6dc' } },
  // Autumn leaves, and an acorn.
  autumn: { name: 'a crown of autumn leaves', short: 'Autumn leaves', rows: ['.o...y.', 'ooo.yyy', 'rOrnYyr'], pal: { o: '#e8832f', O: '#c96a1f', y: '#f2b630', Y: '#d99a1c', r: '#c8442a', n: '#7a4a26' }, main: 'oy',
    alts: [
      { o: '#b3262e', O: '#8f1d25', y: '#f2c94c', Y: '#d9ac2e', r: '#7a4a26' },
      { o: '#2f6b3a', O: '#24552e', y: '#9b2335', Y: '#7d1c2b', r: '#c8442a', n: '#5a3a22' }, // (evergreen and berries)
      { o: '#5b3a8a', O: '#472d6e', y: '#e8832f', Y: '#c96a1f', r: '#f2b630' },
    ],
    gold: { o: '#ecb83c', O: '#c99526', y: '#ffe07a', Y: '#e0b23a', r: '#d9a52c', n: '#8a5a22' } },
};
export const outfitName = (s: Season) => OUTFITS[s].name;
export const hatName = (s: Season) => OUTFITS[s].short;
/** Just the hat, on its own (for the hat picker). */
export function hatSvg(s: Season): string {
  const { rows, pal } = OUTFITS[s];
  const w = Math.max(...rows.map((r) => r.length));
  const byColor = new Map<string, string>();
  rows.forEach((row, y) => [...row].forEach((ch, x) => pal[ch] && byColor.set(pal[ch], (byColor.get(pal[ch]) ?? '') + `M${x} ${y}h1v1h-1z`)));
  return `<svg viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${[...byColor].map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('')}</svg>`;
}

const heads = new Map<string, XY | null>();
/** Which way it's looking in a pose, as far as its hat goes (1 right, -1 left): the ear on that side is the near one. */
const facing = new Map<string, 1 | -1>();
/**
 * The top of its head in a pose (picture px, facing right). Eyes are drawn differently open and shut, so the pixels that
 * change find its eye (the front one, if it has more than one head), and up from there is the top of its skull: the
 * highest row that's still head-wide, under its ears or horns (so a hat sits down on its head and they poke out round
 * it, not perched up on their tips). Asleep (or seen from behind), its eyes don't show: then it's its front half.
 */
function seatOf(kind: PetKind, s: Pose, asleep?: XY): { eye: XY | null; at: XY | null } {
  const open = draw(kind, { ...s, eyes: 'open', wear: undefined });
  const shut = draw(kind, { ...s, eyes: 'blink', wear: undefined });
  const { g, pad, over } = open;
  const SKULL = 4; // (wider than an ear or a horn)
  const run = (y: number, x: number): [number, number] => {
    if (!g[y]?.[x]) return [x, x - 1];
    let [a, b] = [x, x];
    while (g[y][a - 1]) a--;
    while (g[y][b + 1]) b++;
    return [a, b];
  };
  const wide = (y: number, x: number) => {
    const [a, b] = run(y, x);
    return b - a + 1 >= SKULL;
  };
  // On its skull: centered over the head (not the whole body, where the head's as tall as it), the brim on the top row.
  const seat = (x: number, y: number): XY => {
    const [a, b] = run(y, x);
    const mid = Math.round((a + b) / 2);
    return [Math.min(Math.max(mid, x - 2), x + 1) - pad, y - over];
  };
  const diff: XY[] = [];
  g.forEach((row, y) => row.forEach((c, x) => c !== shut.g[y]?.[x] && diff.push([x, y])));
  let at: XY | null = null;
  let eyeAt: XY | null = null;
  let found: { x: number; top: number } | null = null;
  if (diff.length && diff.length < 40) {
    const front = Math.max(...diff.map((d) => d[0]));
    const eye = diff.filter((d) => d[0] >= front - 3);
    const top = Math.min(...eye.map((d) => d[1]));
    eyeAt = [front - pad, top - over]; // (its front eye's front edge: steady, even when its far eye's hidden)
    found = { x: Math.round(eye.reduce((n, d) => n + d[0], 0) / eye.length), top };
  } else if (asleep) found = { x: asleep[0] + pad, top: asleep[1] + over }; // (its shut eye, found for it)
  if (found) {
    const { x, top } = found;
    let y = top;
    while (y > 0 && g[y - 1][x]) y--; // (up through its head…)
    while (!wide(y, x) && y < g.length - 1 && g[y + 1][x]) y++; // (…and back down off the tips of its ears)
    let x2 = x; // (an ear right over the eye: the skull's top is the widest bit under it)
    if (!wide(y, x)) for (let d = 1; d <= 3; d++) for (const c of [x - d, x + d]) if (x2 === x && wide(y, c)) x2 = c;
    // Pulled down to its brow, the way a hat's worn: tall ears (a bunny's, a bat's, a fox's) then poke up out of it,
    // instead of holding it up off its head.
    y = Math.max(y, top - 1);
    at = seat(x2, y);
  } else {
    const filled = g.map((row) => row.map(Boolean));
    const xs = filled.flatMap((row) => row.flatMap((f, x) => (f ? [x] : [])));
    if (xs.length) {
      const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
      let best: XY | null = null;
      for (let x = Math.floor((lo + hi) / 2); x <= hi; x++) {
        const y = filled.findIndex((row) => row[x]);
        if (y >= 0 && (!best || y <= best[1])) best = [x, y];
      }
      if (best) {
        let [x, y] = best;
        // A head's row is mostly head, not outline (a row of spines, a bakunawa's, is mostly outline between them).
        const solid = (yy: number, xx: number) => {
          const [a1, b1] = run(yy, xx);
          let ink = 0;
          for (let i = a1; i <= b1; i++) if (g[yy][i]?.startsWith('#') && toHsl(g[yy][i]!)[2] < 0.16) ink++;
          return ink * 2 < b1 - a1 + 1;
        };
        const head = (yy: number, xx: number) => wide(yy, xx) && wide(yy + 1, xx) && solid(yy, xx);
        // (down to a head: wide two rows running, which an antler's branches aren't)
        while (!head(y, x) && y < g.length - 2 && g[y + 1][x]) y++;
        // Still up in its antlers (gaps and all): the first row down that's broad enough for a skull, over its front half.
        if (!head(y, x))
          scan: for (let r = 0; r < g.length - 1; r++)
            for (let c = Math.floor((lo + hi) / 2); c <= hi; c++) {
              const [a1, b1] = run(r, c);
              const [a2, b2] = run(r + 1, c);
              if (b1 - a1 >= 5 && b2 - a2 >= 5) {
                [x, y] = [c, r];
                break scan;
              }
            }
        // Down over the top of its skull, the way a hat's worn, not perched on it.
        const [hx, hy] = seat(x, y);
        at = [hx, hy + 2];
      }
    }
  }
  return { eye: eyeAt, at };
}

/** The everyday poses a hat's place on the head is worked out from. */
const SEAT_POSES: Pose[] = [{ pose: 'sit' }, ...[0, 1, 2, 3].map((step) => ({ pose: 'walk' as const, step })), ...[0, 2, 4].map((step) => ({ pose: 'run' as const, step }))];
const seats = new Map<PetKind, XY | null>();
/** Where a creature's hat sits, from its (front) eye: the same in every pose, the one most of its everyday poses agree on. */
function seatFromEye(kind: PetKind): XY | null {
  if (seats.has(kind)) return seats.get(kind)!;
  const votes = new Map<string, number>();
  for (const pose of SEAT_POSES) {
    const { eye, at } = seatOf(kind, pose);
    if (eye && at) {
      const k = `${at[0] - eye[0]},${at[1] - eye[1]}`;
      votes.set(k, (votes.get(k) ?? 0) + 1);
    }
  }
  const best = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  const off = best ? (best.split(',').map(Number) as XY) : null;
  seats.set(kind, off);
  return off;
}
/** A shut eye: its color, how long a line it is, and where the open eye is (front, top) from the line's front end. */
interface Lid {
  color: string;
  len: number;
  to: XY;
}
const lids = new Map<PetKind, Lid | null>();
/** How a creature's eye looks shut, learnt from it blinking in its everyday poses (so it can be found asleep). */
function lidOf(kind: PetKind): Lid | null {
  if (lids.has(kind)) return lids.get(kind)!;
  let lid: Lid | null = null;
  for (const pose of SEAT_POSES) {
    const open = draw(kind, { ...pose, eyes: 'open' });
    const shut = draw(kind, { ...pose, eyes: 'blink' });
    const diff: XY[] = [];
    open.g.forEach((row, y) => row.forEach((c, x) => c !== shut.g[y]?.[x] && diff.push([x, y])));
    if (!diff.length || diff.length >= 40) continue;
    const front = Math.max(...diff.map((d) => d[0]));
    const eye = diff.filter((d) => d[0] >= front - 3);
    const top = Math.min(...eye.map((d) => d[1]));
    // The line it shuts to: the darkest of what blinking draws over its front eye (the rest is just fur where the open
    // eye was), and the run of that color it's part of.
    const ink = (c: string | null | undefined) => (c && c.startsWith('#') ? toHsl(c)[2] : 2);
    const lined = eye.filter(([x, y]) => shut.g[y][x]).sort((p, q) => ink(shut.g[p[1]][p[0]]) - ink(shut.g[q[1]][q[0]]) || q[0] - p[0])[0];
    if (!lined) continue;
    const [lx, ly] = lined;
    const color = shut.g[ly][lx]!;
    let [a, b] = [lx, lx];
    while (shut.g[ly][a - 1] === color) a--;
    while (shut.g[ly][b + 1] === color) b++;
    // (Not a lid: an outline it's part of, or fur drawn over the eye, the same as the fur round it, a kitsune's.)
    if (b - a + 1 > 6 || shut.g[ly - 1]?.[lx] === color || shut.g[ly + 1]?.[lx] === color) continue;
    lid = { color, len: b - a + 1, to: [front - b, top - ly] };
    break;
  }
  lids.set(kind, lid);
  return lid;
}
/**
 * Where its (front) eye would be, asleep: found by its shut eye, a short line (or dot) in its lid color with its face
 * above and below it (so not a bit of outline). Null if it can't be found (its face tucked away).
 */
function sleepingEye(kind: PetKind, s: Pose): XY | null {
  const lid = lidOf(kind);
  if (!lid) return null;
  const { g, pad, over } = draw(kind, { ...s, wear: undefined });
  let best: XY | null = null;
  g.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== lid.color || row[x - 1] === lid.color) continue;
      let b = x;
      while (row[b + 1] === lid.color) b++;
      const face = (yy: number) => [...Array(b - x + 1).keys()].every((i) => g[yy]?.[x + i] && g[yy][x + i] !== lid.color);
      if (b - x + 1 <= lid.len && face(y - 1) && face(y + 1) && (!best || b > best[0])) best = [b, y]; // (a line, or shut to a dot, a bunny's)
      x = b;
    }
  });
  return best && [best[0] + lid.to[0] - pad, best[1] + lid.to[1] - over];
}

/**
 * The top of its head in a pose, where its hat goes (picture px, facing right): pinned to its eye, so the hat moves just
 * as its head does, and a wing raised beside its head, or an ear, can't nudge it about from one frame to the next.
 * Asleep, its head's turned and tucked differently, so it goes by the shape of its head over its shut eye; if that's
 * hidden, by the shape of its head alone.
 */
function headAt(kind: PetKind, s: Pose): XY | null {
  const key = `${kind}:${poseKey({ ...s, eyes: undefined, wear: undefined })}`;
  if (heads.has(key)) return heads.get(key)!;
  const { eye: open, at } = seatOf(kind, s);
  let got = at;
  let face: 1 | -1 = 1;
  const off = open && seatFromEye(kind);
  if (open && off) got = [open[0] + off[0], open[1] + off[1]];
  else if (!open) {
    const shut = sleepingEye(kind, s);
    const by = shut && seatOf(kind, s, shut).at;
    if (shut && by) {
      got = by;
      face = shut[0] >= by[0] ? 1 : -1; // (curled up, it may be looking back the other way)
    }
  }
  heads.set(key, got);
  facing.set(key, face);
  return got;
}
/** Its outfit, added to the picture: on top of everything, in its own colors. */
/** How different two colors look (0 the same, ~765 black and white): weighted for the eye. */
function colorGap(a: string, b: string): number {
  const [r1, g1, b1] = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const [r2, g2, b2] = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}
/** Enough of a difference that a hat stands out from the head under it. */
const HAT_GAP = 150;
const HAT_INK = '#241c2c';

/** The picture's pixels and their colors ('' for theme colors), from its SVG. */
function pixelsOf(svg: string): Map<string, string> {
  const pix = new Map<string, string>();
  for (const m of svg.matchAll(/<path (?:fill="(#[0-9a-fA-F]{6})"|style="[^"]*") d="([^"]*)"/g))
    for (const q of m[2].matchAll(/M(-?\d+) (-?\d+)h/g)) pix.set(`${q[1]},${q[2]}`, m[1]?.toLowerCase() ?? '');
  return pix;
}

/** Where the hat goes in a pose: its top-left corner (null: no head to put it on). */
function hatAt(kind: PetKind, s: Pose & { wear: Season }): XY | null {
  if (kind === 'bat' && s.pose === 'sleep') return null; // (not while it hangs upside down: it'd fall off)
  const head = headAt(kind, s);
  if (!head) return null;
  const rows = OUTFITS[s.wear].rows;
  return [head[0] - Math.floor(Math.max(...rows.map((r) => r.length)) / 2), head[1] - rows.length + 1]; // (its bottom row over the top row of the head)
}

/** The head's two main colors round where the hat sits in a pose (under it, and just below): not its eyes or outline. */
function headColors(kind: PetKind, s: Pose & { wear: Season }, look?: string, coat?: Season): string[] {
  const at = hatAt(kind, s);
  if (!at) return [];
  const pix = pixelsOf(petSvg(kind, { ...s, wear: undefined }, look, coat));
  const o = OUTFITS[s.wear];
  const w = Math.max(...o.rows.map((r) => r.length));
  const count = new Map<string, number>();
  for (let y = at[1]; y <= at[1] + o.rows.length + 1; y++)
    for (let x = at[0] - 1; x <= at[0] + w; x++) {
      const c = pix.get(`${x},${y}`);
      if (c && toHsl(c)[2] >= 0.16) count.set(c, (count.get(c) ?? 0) + 1);
    }
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
}

/** The poses a hat's colors are picked against (so they stand out in all of them). */
const HAT_POSES: Pose[] = [{ pose: 'sit' }, ...[0, 1, 2, 3].map((step) => ({ pose: 'walk' as const, step })), ...[0, 2, 4].map((step) => ({ pose: 'run' as const, step })), { pose: 'sleep' }];
const hatPals = new Map<string, { pal: Palette; gap: number }>();
/**
 * A pet's hat colors: its own, unless they're too like its head's (a straw hat on a sandy bunny, autumn leaves on a
 * fox, a red beanie on a red coat), and then whichever of its other colors stands out most. Picked once for the pet
 * (in its look and coat), against all its poses, so the hat doesn't change color as it walks, sits and sleeps. Also how
 * well it stands out: the smallest gap, in any of those poses, between the hat's main colors and the head's.
 */
function hatFor(kind: PetKind, wear: Season, look?: string, coat?: Season): { pal: Palette; gap: number } {
  const key = `${kind}:${wear}:${look ?? ''}:${coat ?? ''}`;
  const known = hatPals.get(key);
  if (known) return known;
  const o = OUTFITS[wear];
  const heads = HAT_POSES.map((p) => headColors(kind, { ...p, wear }, look, coat)).filter((h) => h.length);
  // (Each of its main colors against the head color it's nearest, on average: a hat of two colors stands out if they do.)
  const gapIn = (pal: Palette, head: string[]) => [...o.main].reduce((n, ch) => n + Math.min(...head.map((c) => colorGap(pal[ch], c))), 0) / o.main.length;
  const gapOf = (pal: Palette) => (heads.length ? Math.min(...heads.map((h) => gapIn(pal, h))) : Infinity);
  // (In the festive coat, red and green, every hat's gold, like an ornament.)
  const options = coat === 'winter' ? [{ ...o.pal, ...o.gold }] : [o.pal, ...o.alts.map((alt) => ({ ...o.pal, ...alt }))];
  const scored = options.map((pal) => ({ pal, gap: gapOf(pal) }));
  const got = scored.find((x) => x.gap >= HAT_GAP) ?? scored.reduce((best, x) => (x.gap > best.gap ? x : best));
  hatPals.set(key, got);
  return got;
}

/** A pet's hat colors and how well they stand out (for the tests). */
export const hatFit = (kind: PetKind, wear: Season, look?: string, coat?: Season) => {
  const { pal, gap } = hatFor(kind, wear, look, coat);
  return { gap, main: [...OUTFITS[wear].main].map((ch) => pal[ch]), gold: OUTFITS[wear].gold };
};

function dress(svg: string, kind: PetKind, s: Pose, look?: string, coat?: Season): string {
  const at = s.wear && hatAt(kind, { ...s, wear: s.wear });
  if (!s.wear || !at) return svg;
  const { rows } = OUTFITS[s.wear];
  const [x0, y0] = at;
  const pix = pixelsOf(svg);
  const { pal } = hatFor(kind, s.wear, look, coat);
  // Worn, not perched: whatever pokes up off its skull under the hat (its ears, horns) is behind the hat on the far
  // side, and in front of it on the side it's looking, the near ear standing up in front of the hat.
  const span = (x: number, y: number): [number, number] => {
    if (!pix.has(`${x},${y}`)) return [x, x - 1];
    let [a, b] = [x, x];
    while (pix.has(`${a - 1},${y}`)) a--;
    while (pix.has(`${b + 1},${y}`)) b++;
    return [a, b];
  };
  const across = (x: number, y: number) => span(x, y)[1] - span(x, y)[0] + 1;
  const cx = x0 + Math.floor(Math.max(...rows.map((r) => r.length)) / 2);
  let skull = y0 + rows.length - 1; // (up from the brim, while it's still the width of a head)
  if (across(cx, skull) >= 5) while (skull > y0 && across(cx, skull - 1) >= 5) skull--;
  else skull = -Infinity; // (no head under its middle: nothing to tell)
  const face = facing.get(`${kind}:${poseKey({ ...s, eyes: undefined, wear: undefined })}`) ?? 1;
  // An ear (or horn) is apart from the middle of its head, or sticks up out of the top of the hat: not just the round
  // top of a small head, a duck's, which the hat covers.
  const ears: XY[][] = [];
  const seen = new Set<string>();
  for (let y = y0; y < skull; y++)
    for (let x = x0; x < x0 + 2 * (cx - x0) + 1; x++) {
      if (seen.has(`${x},${y}`) || !pix.has(`${x},${y}`)) continue;
      const part: XY[] = [];
      let apart = true, tall = false;
      const todo: XY[] = [[x, y]];
      seen.add(`${x},${y}`);
      while (todo.length) {
        const [px, py] = todo.pop()!;
        part.push([px, py]);
        const [a, b] = span(px, py);
        if (a <= cx && cx <= b) apart = false;
        if (py < y0) tall = true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = `${px + dx},${py + dy}`;
          if (py + dy < skull && pix.has(k) && !seen.has(k)) (seen.add(k), todo.push([px + dx, py + dy]));
        }
      }
      if (apart || tall) ears.push(part);
    }
  // The near one's in front: the one furthest the way it's looking. One on its own (a unicorn's horn) is in front if
  // it's on that side of its head; behind (a dragon's horn, swept back), the hat's over it.
  const fore = new Set<string>();
  const mid = (part: XY[]) => part.reduce((n, [x]) => n + x, 0) / part.length;
  const front = ears.sort((p, q) => (mid(q) - mid(p)) * face)[0];
  if (front && (ears.length > 1 || (mid(front) - cx) * face > 0)) for (const [x, y] of front) fore.add(`${x},${y}`);
  const near = (x: number, y: number) => fore.has(`${x},${y}`);
  const byColor = new Map<string, string[]>();
  const hat = new Set<string>();
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (!pal[ch] || near(x0 + i, y0 + j)) return;
      byColor.set(pal[ch], [...(byColor.get(pal[ch]) ?? []), `M${x0 + i} ${y0 + j}h1v1h-1z`]);
      hat.add(`${x0 + i},${y0 + j}`);
    }),
  );
  // A dark outline round it, like the creatures have, wherever it's against the background (not over its head).
  const ink: string[] = [];
  for (const at of hat) {
    const [x, y] = at.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx},${y + dy}`;
      if (!hat.has(k) && !pix.has(k) && !ink.includes(k)) ink.push(k);
    }
  }
  const outline = ink.length ? `<path fill="${HAT_INK}" d="${ink.map((k) => { const [x, y] = k.split(','); return `M${x} ${y}h1v1h-1z`; }).join('')}"/>` : '';
  const paths = outline + [...byColor].map(([c, d]) => `<path fill="${c}" d="${d.join('')}"/>`).join('');
  const open = svg.includes('overflow:visible') ? svg : svg.replace('<svg ', '<svg style="overflow:visible" ');
  return open.replace('</svg>', `${paths}</svg>`);
}

/** Each season's coat: the creature's own colors, turned toward the season's (its darkest ones, like eyes and outlines, stay as they are). */
export const COATS: Record<Season, { name: string; about: string; hue: number; sat: number; mix: number; light: number; swatch?: string }> = {
  // (Winter's is three colors, not one: see festive.)
  winter: { name: 'Festive coat', about: 'Christmas red and pine green, with snowy white trim.', hue: 354, sat: 0.7, mix: 1, light: 0, swatch: 'linear-gradient(90deg, #c8282f 0 50%, #2f7a3e 50%)' },
  spring: { name: 'Blossom coat', about: 'Soft cherry-blossom pinks.', hue: 336, sat: 0.6, mix: 0.62, light: 0.08 },
  summer: { name: 'Sunkissed coat', about: 'Warm and golden, like a long day in the sun.', hue: 42, sat: 0.72, mix: 0.58, light: 0.04 },
  autumn: { name: 'Harvest coat', about: 'Russet and amber, the colors of falling leaves.', hue: 20, sat: 0.66, mix: 0.62, light: -0.02 },
};
const toHsl = (hex: string): [number, number, number] => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
};
const toHex = (h: number, s: number, l: number) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
};
/** One color, in a season's coat: the same lightness in the season's tone, blended over the original (so every creature turns the same way). */
export function coatColor(hex: string, season: Season): string {
  const [, , l] = toHsl(hex);
  if (l < 0.16) return hex; // (eyes, noses, outlines)
  const c = COATS[season];
  const tone = toHex(c.hue, c.sat, Math.min(Math.max(l + c.light * (1 - l), 0), 0.96));
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - c.mix) + parseInt(tone.slice(i, i + 2), 16) * c.mix);
  return '#' + [1, 3, 5].map((i) => mix(i).toString(16).padStart(2, '0')).join('');
}
/** The poses a creature's festive colors are worked out from (all together, so they're the same in every pose). */
const COAT_POSES: Pose[] = [{ pose: 'sit' }, ...[0, 1, 2, 3].map((step) => ({ pose: 'walk' as const, step })), ...[0, 2, 4].map((step) => ({ pose: 'run' as const, step })), { pose: 'sleep' }];
const festives = new Map<string, (c: string) => string>();
/**
 * Winter's coat, in Christmas colors: its main color (the one it has most of, and its shades) goes red, its lightest
 * ones snowy white, and the rest pine green. Which is its main color is worked out once for the creature (in its look),
 * over its everyday poses together, and then every pose is colored the same way: otherwise a pose where something else
 * shows more (the dragon's wings, spread wide on a wingbeat) would turn it a different color for a moment.
 */
function festiveFor(kind: PetKind, look?: string): (c: string) => string {
  const key = `${kind}:${look ?? ''}`;
  const known = festives.get(key);
  if (known) return known;
  const area = new Map<string, number>();
  for (const pose of COAT_POSES)
    for (const m of petSvg(kind, pose, look).matchAll(/fill="(#[0-9a-fA-F]{6})" d="([^"]*)"/g)) {
      const c = m[1].toLowerCase();
      area.set(c, (area.get(c) ?? 0) + (m[2].match(/M/g)?.length ?? 0));
    }
  // Its main color: the most of it that isn't white (a ghost's, a panda's) or an eye or an outline.
  const body = [...area].filter(([c]) => toHsl(c)[2] >= 0.16 && toHsl(c)[2] < 0.8).sort((x, y) => y[1] - x[1])[0]?.[0];
  const [bh, bs, bl] = body ? toHsl(body) : [0, 0, 0.5];
  const family = (h: number, s: number, l: number) =>
    bs < 0.15 ? s < 0.18 && Math.abs(l - bl) < 0.22 : s >= 0.12 && Math.abs(((h - bh + 540) % 360) - 180) < 22 && Math.abs(l - bl) < 0.3;
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  const to = new Map<string, string>();
  const turn = (c: string): string => {
    const got = to.get(c);
    if (got) return got;
    const [h, s, l] = toHsl(c);
    let out: string;
    if (l < 0.12) out = c; // (eyes, noses, outlines: but not its dark fur, a red panda's legs, which go pine)
    else if (family(h, s, l) && l < bl - 0.1) out = toHex(138, 0.5, clamp(0.34 + (l - bl) * 0.6, 0.18, 0.36)); // its shading and stripes: pine, like a Christmas sweater
    else if (family(h, s, l)) out = toHex(354, 0.68, clamp(0.46 + (l - bl) * 0.9, 0.3, 0.66)); // red
    else if (l >= 0.7) out = toHex(40, 0.25, clamp(0.9 + (l - 0.85) * 0.5, 0.86, 0.98)); // snow
    else out = toHex(138, 0.5, clamp(l * 0.75, 0.2, 0.42)); // pine
    to.set(c, out);
    return out;
  };
  festives.set(key, turn);
  return turn;
}
const coated = (svg: string, season: Season, kind: PetKind, look?: string) => {
  const turn = season === 'winter' ? festiveFor(kind, look) : (c: string) => coatColor(c, season);
  return svg.replace(/fill="(#[0-9a-fA-F]{6})"/g, (_, c: string) => `fill="${turn(c.toLowerCase())}"`);
};

const recolor = (svg: string, swap: Record<string, string>) => svg.replace(/fill="(#[0-9a-fA-F]{6})"/g, (all, c: string) => (swap[c.toLowerCase()] ? `fill="${swap[c.toLowerCase()]}"` : all));

/**
 * The SVG for one pose of one pet (drawn once, then cached): in its own colors or in `look`'s (by id), in a season's
 * `coat` if it has one on, and wearing the season's outfit if the pose says so.
 */
export function petSvg(kind: PetKind, pose: Pose, look?: string, coat?: Season): string {
  const swap = look && LOOKS[kind]?.id === look ? LOOKS[kind]!.swap : null;
  const key = `${kind}:${poseKey(pose)}${swap ? `:${look}` : ''}${coat ? `:${coat}` : ''}`;
  let svg = cache.get(key);
  if (svg) return svg;
  if (pose.wear) svg = dress(petSvg(kind, { ...pose, wear: undefined }, look, coat), kind, pose, look, coat);
  else if (coat) svg = coated(petSvg(kind, pose, look), coat, kind, look);
  else svg = swap ? recolor(petSvg(kind, pose), swap) : toSvg(draw(kind, pose));
  cache.set(key, svg);
  return svg;
}
export { poseKey };
const heights = new Map<string, number>();
/** How tall it stands in this pose (in pixels of the picture, from the ground to the top of its head). */
export function poseHeight(kind: PetKind, pose: Pose): number {
  const key = `${kind}:${poseKey(pose)}`;
  let tall = heights.get(key);
  if (tall === undefined) {
    let top = ART_H - 1;
    for (const m of petSvg(kind, pose).matchAll(/M-?\d+ (-?\d+)h/g)) top = Math.min(top, +m[1]);
    heights.set(key, (tall = ART_H - top));
  }
  return tall;
}

// ── Poof: a little pixel cloud for when a pet pops in or out ──
const POOF_FRAMES = 5;
export const POOF_COUNT = POOF_FRAMES;
const poofCache: Record<string, string> = {};
/** `fiery`: a burst of flame instead of cloud (the phoenix). */
export function poofSvg(i: number, fiery = false): string {
  const key = `${i}${fiery ? 'f' : ''}`;
  if (poofCache[key]) return poofCache[key];
  const [c, s, k] = fiery ? ['#ffd166', '#ff7a2f', '#c4302b'] : ['#f5f7fa', '#c9d3dc', '#7d8b97'];
  const p = new Pix();
  if (i === 0) p.ell(16, 15, 4.3, 3.9, c).ell(16, 16.5, 3.5, 2.1, s);
  if (i === 1) p.ell(11.6, 15, 4.9, 4.5, c).ell(20.4, 15, 4.9, 4.5, c).ell(16, 11.4, 4.9, 4.5, c).ell(16, 18, 5.8, 2.4, s);
  if (i === 2) p.ell(8.1, 15.6, 5.5, 4.5, c).ell(23.9, 15.6, 5.5, 4.5, c).ell(16, 9.9, 6.4, 5.1, c).ell(16, 16.8, 7.5, 3.9, c).ell(16, 18.9, 8.7, 2.1, s);
  if (i === 3) p.ell(5.2, 17.1, 3.8, 3, c).ell(26.8, 17.1, 3.8, 3, c).ell(11.1, 7.2, 3.5, 3, c).ell(21.2, 6.9, 3.2, 2.7, c).ell(16, 18.6, 3.2, 2.4, s);
  if (i === 4) p.ell(3.5, 18.6, 2.3, 2, c).ell(28.5, 18.6, 2.3, 2, c).ell(16, 3.9, 2.3, 2, c);
  return (poofCache[key] = toSvg(p.outline(k)));
}

// ── Fox fire: the blue flames the kitsune conjures (three flickering frames) ──
const FLAMES = [
  ['...m...', '..mm...', '..mlm..', '.mllm..', '.mlwlm.', 'dmlwwmd', 'dmlwlmd', '.ddmdd.'],
  ['..m....', '..mm...', '.mllm..', '.mllmm.', '.mlwlm.', 'dmwwlmd', 'dmlwlmd', '.ddmdd.'],
  ['....m..', '...mm..', '..mllm.', '.mmllm.', '.mlwlm.', 'dmlwwmd', 'dmlwlmd', '.ddmdd.'],
];
export const FLAME_COUNT = FLAMES.length;
export const FLAME_W = 7;
export const FLAME_H = 8;
/** Blue fox fire, or (`fiery`) the ordinary kind the dragon leaves burning on the ground. */
export function flameSvg(i: number, fiery = false): string {
  const pal: Record<string, string> = fiery ? { d: '#d8402a', m: '#ff7a2b', l: '#ffc23d', w: '#fff3c4' } : { d: '#2f7fe0', m: '#4fb8ff', l: '#a5e6ff', w: '#ffffff' };
  let out = '';
  FLAMES[i % FLAMES.length].forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (pal[c]) out += `<rect x="${x}" y="${y}" width="1" height="1" fill="${pal[c]}"/>`;
    }),
  );
  return `<svg viewBox="0 0 ${FLAME_W} ${FLAME_H}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
}

/** How far the dragon's fire reaches (see petFire). */
export const BREATH_W = 30;

// ── Wind: a curling gust, drawn blowing to the right ──
export const GUST_W = 18;
export const GUST_H = 9;
const GUSTS = [
  ['...........www....', '..........w...w...', '..............w...', '.wwwwwwwwwwwww....', '..................', '....wwwwwwwwwww...', '...............w..', '............w..w..', '.............ww...'],
  ['..................', '........www.......', '.......w...w......', '...........w......', 'wwwwwwwwwww.......', '..................', '..wwwwwwwwwwwww...', '..................', '......wwwww.......'],
];
export function gustSvg(i: number): string {
  return toSvg(new Pix().stamp(0, 0, GUSTS[i % GUSTS.length], { w: 'currentColor' }), GUST_W, GUST_H);
}
