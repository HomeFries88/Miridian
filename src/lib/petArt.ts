// Pixel-art pets, built from simple shapes on a small grid and outlined automatically.
// Every pose faces right; the pet is flipped to walk left. Original art for Miridian.
//
// A pose is put together from parts — which step of the walk, where the tail is, eyes
// open / blinking / happy (^ ^), an ear twitch, a happy open mouth — so the pets get
// many more frames than a fixed walk cycle. Each combination is drawn once and cached.

export type PetKind = 'cat' | 'dog' | 'fox' | 'dragon';

export interface Pose {
  pose: 'walk' | 'sit' | 'sleep' | 'jump';
  /** Walk: which of the 4 steps (the dragon: wing position, 0 up · 1 level · 2 down · 3 level). */
  step?: number;
  /** Tail position, 0–2. */
  tail?: number;
  eyes?: 'open' | 'blink' | 'happy';
  /** One ear perks up. */
  ear?: boolean;
  /** Happy open mouth (the dog sticks its tongue out). */
  mouth?: boolean;
  /** Dragon: a puff of fire. */
  fire?: boolean;
}

export const ART_W = 22;
export const ART_H = 16;

type Grid = (string | null)[][];
type XY = [number, number];

class Pix {
  g: Grid = Array.from({ length: ART_H }, () => Array<string | null>(ART_W).fill(null));
  px(x: number, y: number, c: string) {
    if (x >= 0 && y >= 0 && x < ART_W && y < ART_H) this.g[y][x] = c;
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, c);
    return this;
  }
  /** Filled ellipse: every pixel whose center falls inside. */
  ell(cx: number, cy: number, rx: number, ry: number, c: string) {
    for (let y = 0; y < ART_H; y++)
      for (let x = 0; x < ART_W; x++) {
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
  /** Ring every shape with a 1px outline (empty pixels touching a filled one, sideways or up/down). */
  outline(c: string) {
    const src = this.g.map((r) => [...r]);
    for (let y = 0; y < ART_H; y++)
      for (let x = 0; x < ART_W; x++) {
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
function toSvg(p: Pix): string {
  const byColor = new Map<string, string[]>();
  p.g.forEach((row, y) =>
    row.forEach((c, x) => {
      if (!c) return;
      if (!byColor.has(c)) byColor.set(c, []);
      byColor.get(c)!.push(`M${x} ${y}h1v1h-1z`);
    }),
  );
  const paths = [...byColor]
    .map(([c, d]) => (c.startsWith('var(') ? `<path style="fill:${c}" d="${d.join('')}"/>` : `<path fill="${c}" d="${d.join('')}"/>`))
    .join('');
  return `<svg viewBox="0 0 ${ART_W} ${ART_H}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
}

const MOUTH = '#7a2230';
const TONGUE = '#ff7a8a';

/** Eyes: open (a dot), blinking (a lid in the body's shade) or happy (^). */
function eye(p: Pix, [x, y]: XY, eyes: Pose['eyes'], ink: string, lid: string) {
  if (eyes === 'blink') p.px(x, y, lid);
  else if (eyes === 'happy') p.pts([[x - 1, y], [x, y - 1], [x + 1, y]], ink);
  else p.px(x, y, ink);
}

/** Four-legged walk: leg x positions per step, and which are lifted mid-stride (one pixel shorter). */
const STEPS: [number, boolean][][] = [
  [[6, false], [8, false], [12, false], [14, false]],
  [[7, true], [8, false], [12, false], [13, true]],
  [[5, false], [9, false], [11, false], [15, false]],
  [[7, false], [8, true], [12, true], [13, false]],
];
function walkLegs(p: Pix, step: number, c: string, jump: boolean, shift = 0, paw?: string) {
  const set = jump ? STEPS[2].map(([x]) => [x, true] as [number, boolean]) : STEPS[step % 4];
  for (const [x0, lifted] of set) {
    const x = x0 + shift;
    const foot = lifted ? 13 : 14;
    p.rect(x, 11, 1, foot - 10, c);
    if (paw) p.px(x, foot, paw);
  }
}

// ── Cat: orange tabby ──
function cat(s: Pose): Pix {
  const o = '#f2a65a', d = '#cf7a2e', w = '#fff1dc', e = '#2a1a10', pk = '#ff8a9a', k = '#3a2414';
  const p = new Pix();
  const tail = s.tail ?? 0;
  if (s.pose === 'sit') {
    p.pts(([[[6, 14], [5, 14], [4, 14], [3, 13]], [[6, 14], [5, 14], [4, 13], [3, 12]], [[6, 14], [5, 14], [4, 14], [3, 14], [2, 14]]] as XY[][])[tail], o);
    p.ell(10, 10.6, 3.6, 3.3, o).pts([[8, 9], [8, 11], [9, 12]], d);
    p.ell(12.5, 5.6, 2.8, 2.5, o).pts(s.ear ? [[11, 3], [14, 3], [15, 2]] : [[11, 3], [14, 3]], o);
    p.rect(12, 11, 1, 4, o).rect(13, 11, 1, 4, o);
    eye(p, [13, 5], s.eyes, e, d);
    p.px(14, 6, s.mouth ? MOUTH : w).px(15, 6, pk);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(10, 12.2, 5.6, 2.5, o).pts([[7, 10], [9, 10], [11, 10]], d);
    p.ell(15.2, 11.6, 2.6, 2.3, o).pts([[14, 9], [16, 9]], o);
    p.pts([[16, 11], [17, 11]], d).px(17, 12, w); // eyes shut
    p.pts([[4, 14], [5, 14], [6, 14], [7, 14], [8, 14]], d); // tail tucked round
    return p.outline(k);
  }
  const tails: XY[][] = [
    [[5, 9], [4, 8], [3, 7], [3, 6], [3, 5], [4, 4]],
    [[5, 9], [4, 8], [3, 7], [2, 6], [2, 5], [3, 4]],
    [[5, 9], [4, 8], [4, 7], [4, 6], [4, 5], [5, 4]],
  ];
  p.pts(tails[tail], o);
  walkLegs(p, s.step ?? 0, o, s.pose === 'jump');
  p.ell(10, 10, 5.2, 2.6, o).pts([[8, 8], [10, 8], [12, 8]], d);
  p.ell(15.5, 7, 2.8, 2.5, o).pts(s.ear ? [[14, 4], [17, 4], [18, 3]] : [[14, 4], [17, 4]], o);
  eye(p, [16, 6], s.eyes, e, d);
  p.px(17, 8, s.mouth ? MOUTH : w).px(18, 7, pk);
  return p.outline(k);
}

// ── Dog: brown pup with a collar in the theme's accent color ──
function dog(s: Pose): Pix {
  const b = '#c08552', D = '#7b4a2a', w = '#f6e3c8', e = '#1f140c', n = '#2a1a12', k = '#3a2312', collar = 'var(--sky)';
  const p = new Pix();
  const tail = s.tail ?? 0;
  if (s.pose === 'sit') {
    p.pts(([[[6, 13], [5, 12], [4, 11]], [[6, 13], [5, 13], [4, 12]], [[6, 13], [6, 12], [6, 11]]] as XY[][])[tail], b);
    p.ell(10, 10.6, 3.7, 3.4, b).pts([[8, 10], [8, 11], [9, 11]], D);
    p.ell(12.6, 5.6, 2.9, 2.6, b);
    p.rect(15, 6, 2, 2, w).px(16, 6, n);
    if (s.mouth) p.px(15, 8, TONGUE);
    p.rect(10, s.ear ? 3 : 4, 2, s.ear ? 3 : 4, D); // floppy ear
    eye(p, [13, 5], s.eyes, e, D);
    p.rect(11, 8, 3, 1, collar);
    p.rect(12, 11, 1, 4, b).rect(13, 11, 1, 4, b);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(10, 12.6, 6, 2.3, b).pts([[8, 11], [9, 11], [8, 12]], D);
    p.ell(16, 12, 2.8, 2.2, b);
    p.rect(18, 12, 2, 2, w).px(19, 12, n);
    p.rect(14, 10, 2, 4, D);
    p.px(17, 11, D); // eye shut
    p.pts([[3, 14], [4, 14]], b);
    return p.outline(k);
  }
  const tails: XY[][] = [
    [[5, 8], [4, 7], [4, 6], [4, 5]],
    [[5, 8], [4, 7], [3, 6], [2, 6]],
    [[5, 8], [5, 7], [5, 6], [6, 5]],
  ];
  p.pts(tails[tail], b);
  walkLegs(p, s.step ?? 0, b, s.pose === 'jump');
  p.ell(10, 10, 5.5, 2.8, b).pts([[8, 9], [9, 9], [8, 10]], D);
  p.ell(15.5, 6.5, 2.9, 2.6, b);
  p.rect(18, 7, 2, 2, w).px(19, 7, n);
  if (s.mouth) p.px(18, 9, TONGUE);
  p.rect(13, s.ear ? 4 : 5, 2, s.ear ? 3 : 4, D); // floppy ear
  eye(p, [16, 6], s.eyes, e, D);
  p.rect(13, 9, 2, 1, collar);
  return p.outline(k);
}

// ── Fox: orange with a big white-tipped tail ──
function fox(s: Pose): Pix {
  const o = '#e8742c', w = '#fff4e6', D = '#3b2417', e = '#1d120a', k = '#3b1f10', lid = '#b8541a';
  const p = new Pix();
  const tail = s.tail ?? 0;
  if (s.pose === 'sit') {
    const [cx, cy] = ([[5, 12.6], [4.5, 12.2], [5.5, 13]] as XY[])[tail];
    p.ell(cx, cy, 3.4, 1.7, o).pts([[Math.round(cx) - 3, 12], [Math.round(cx) - 3, 13]], w); // tail swept round
    p.ell(10, 10.6, 3.4, 3.3, o).pts([[12, 9], [12, 10], [12, 11]], w);
    p.ell(12.5, 5.6, 2.6, 2.4, o).pts([[11, 3], [14, 3]], o).pts(s.ear ? [[11, 2], [15, 2]] : [[11, 2], [14, 2]], D);
    p.pts([[14, 6], [13, 6]], w).px(15, 6, e);
    if (s.mouth) p.px(14, 7, MOUTH);
    eye(p, [13, 5], s.eyes, e, lid);
    p.rect(12, 12, 1, 3, o).rect(13, 12, 1, 3, o).pts([[12, 14], [13, 14]], D);
    return p.outline(k);
  }
  if (s.pose === 'sleep') {
    p.ell(10, 12.3, 5, 2.4, o);
    p.ell(10.5, 13.6, 5.2, 1.2, o).pts([[15, 13], [15, 14]], w); // tail wrapped round the front
    p.ell(15, 11.4, 2.5, 2.2, o).pts([[14, 8], [16, 8]], D).pts([[14, 9], [16, 9]], o);
    p.px(16, 11, D).px(17, 12, w);
    return p.outline(k);
  }
  const cy = [8.6, 9.6, 7.8][tail];
  p.ell(4.5, cy, 3.2, 1.8, o).pts([[1, Math.floor(cy)], [1, Math.floor(cy) + 1]], w); // bushy tail
  walkLegs(p, s.step ?? 0, o, s.pose === 'jump', 1, D);
  p.ell(10.5, 10, 4.8, 2.4, o).pts([[13, 10], [14, 10], [13, 11]], w);
  p.ell(15.5, 7, 2.6, 2.3, o).pts([[14, 4], [17, 4]], o).pts(s.ear ? [[14, 3], [18, 3]] : [[14, 3], [17, 3]], D);
  p.pts([[17, 8], [18, 8]], w).px(19, 8, e);
  if (s.mouth) p.px(18, 9, MOUTH);
  eye(p, [16, 6], s.eyes, e, lid);
  return p.outline(k);
}

// ── Dragon: a little green one that flies (and breathes a puff of fire when happy) ──
function dragon(s: Pose): Pix {
  const g = '#5bbf7a', G = '#2f8a57', y = '#f4d35e', e = '#1a1a1a', h = '#f4ecd8', k = '#173d28';
  const p = new Pix();
  if (s.pose === 'sleep') {
    p.pts([[5, 14], [4, 14], [3, 13], [3, 12]], g).px(3, 11, G); // tail curled round
    p.ell(10, 12.2, 4.6, 2.4, g).ell(10.5, 13.4, 3, 1, y);
    p.rect(8, 10, 4, 1, G).rect(9, 9, 2, 1, G); // wings folded
    p.ell(14.6, 12, 2.4, 2, g).pts([[13, 9], [12, 9]], h);
    p.px(15, 12, G).px(17, 12, g);
    return p.outline(k);
  }
  const wing = (s.step ?? 0) % 4; // 0 up · 1 level · 2 down · 3 level
  if (wing === 2) p.rect(7, 11, 4, 1, G).rect(7, 12, 3, 1, G).rect(6, 13, 2, 1, G); // wings down (behind the body)
  const tails: [XY[], XY[]][] = [
    [[[5, 10], [4, 11], [3, 11], [2, 10], [1, 9]], [[0, 9], [1, 8]]],
    [[[5, 10], [4, 11], [3, 12], [2, 12], [1, 12]], [[0, 12], [1, 11]]],
    [[[5, 10], [4, 10], [3, 9], [2, 9], [1, 8]], [[0, 8], [1, 7]]],
  ];
  const [tl, tip] = tails[s.tail ?? 0];
  p.pts(tl, g).pts(tip, G); // tail with an arrow tip
  p.ell(10, 9, 4.6, 2.5, g).ell(10.6, 10, 3, 1.1, y);
  p.pts([[9, 12], [12, 12]], g); // tucked legs
  p.ell(15.5, 6.5, 2.6, 2.2, g).px(18, 7, g);
  p.pts(s.ear ? [[14, 4], [14, 3]] : [[14, 4], [13, 3]], h); // horn
  if (s.mouth) p.px(18, 8, MOUTH);
  eye(p, [16, 6], s.eyes, e, G);
  if (wing === 0) p.rect(8, 6, 4, 1, G).rect(7, 5, 4, 1, G).rect(7, 4, 3, 1, G).rect(6, 3, 3, 1, G).rect(6, 2, 2, 1, G).px(6, 1, G);
  if (wing === 1 || wing === 3) p.rect(6, 6, 6, 1, G).rect(4, 5, 6, 1, G).rect(3, 4, 4, 1, G);
  p.outline(k);
  if (s.fire) p.pts([[19, 7]], '#ff8a3d').pts([[20, 6], [20, 8]], '#ffd166').pts([[21, 7]], '#ff5a3d'); // a puff of fire
  return p;
}

const DRAW: Record<PetKind, (s: Pose) => Pix> = { cat, dog, fox, dragon };

export interface PetInfo {
  id: PetKind;
  name: string;
  /** What it says when you click it. */
  sound: string;
  hint: string;
  /** Pixels per second when walking (or flying). */
  speed: number;
  flies?: boolean;
}

export const PETS: PetInfo[] = [
  { id: 'cat', name: 'Cat', sound: 'meow', hint: 'Strolls, sits, curls up to nap', speed: 28 },
  { id: 'dog', name: 'Dog', sound: 'woof!', hint: 'Trots and wags its tail', speed: 40 },
  { id: 'fox', name: 'Fox', sound: 'yip!', hint: 'Quick, with a big bushy tail', speed: 46 },
  { id: 'dragon', name: 'Dragon', sound: 'rawr~', hint: 'Flies overhead, lands to nap', speed: 36, flies: true },
];

const cache = new Map<string, string>();
const poseKey = (s: Pose) => `${s.pose}|${s.step ?? 0}|${s.tail ?? 0}|${s.eyes ?? 'open'}|${s.ear ? 1 : 0}|${s.mouth ? 1 : 0}|${s.fire ? 1 : 0}`;
/** The SVG for one pose of one pet (drawn once, then cached). */
export function petSvg(kind: PetKind, pose: Pose): string {
  const key = `${kind}:${poseKey(pose)}`;
  let svg = cache.get(key);
  if (!svg) cache.set(key, (svg = toSvg(DRAW[kind](pose))));
  return svg;
}
export { poseKey };

// ── Poof: a little pixel cloud for when a pet pops in or out ──
const POOF_FRAMES = 5;
export const POOF_COUNT = POOF_FRAMES;
const poofCache: string[] = [];
export function poofSvg(i: number): string {
  if (poofCache[i]) return poofCache[i];
  const c = '#f5f7fa', s = '#c9d3dc', k = '#7d8b97';
  const p = new Pix();
  if (i === 0) p.ell(11, 10, 3, 2.6, c).ell(11, 11, 2.4, 1.4, s);
  if (i === 1) p.ell(8, 10, 3.4, 3, c).ell(14, 10, 3.4, 3, c).ell(11, 7.6, 3.4, 3, c).ell(11, 12, 4, 1.6, s);
  if (i === 2) p.ell(5.6, 10.4, 3.8, 3, c).ell(16.4, 10.4, 3.8, 3, c).ell(11, 6.6, 4.4, 3.4, c).ell(11, 11.2, 5.2, 2.6, c).ell(11, 12.6, 6, 1.4, s);
  if (i === 3) p.ell(3.6, 11.4, 2.6, 2, c).ell(18.4, 11.4, 2.6, 2, c).ell(7.6, 4.8, 2.4, 2, c).ell(14.6, 4.6, 2.2, 1.8, c).ell(11, 12.4, 2.2, 1.6, s);
  if (i === 4) p.ell(2.4, 12.4, 1.6, 1.3, c).ell(19.6, 12.4, 1.6, 1.3, c).ell(11, 2.6, 1.6, 1.3, c);
  return (poofCache[i] = toSvg(p.outline(k)));
}
