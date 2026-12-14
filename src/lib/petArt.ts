// Pixel-art pets, built from simple shapes on a small grid and outlined automatically.
// Every frame faces right; the pet is flipped to walk left. Original art for Miridian.

export type PetKind = 'cat' | 'dog' | 'fox' | 'dragon';
export type Frame = 'walk0' | 'walk1' | 'sit' | 'sleep' | 'jump';

export const ART_W = 22;
export const ART_H = 16;

type Grid = (string | null)[][];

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
  pts(list: [number, number][], c: string) {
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

const legs = (p: Pix, xs: number[], c: string, from = 12, to = 14) => xs.forEach((x) => p.rect(x, from, 1, to - from + 1, c));

// ── Cat: orange tabby ──
function cat(f: Frame): Pix {
  const o = '#f2a65a', d = '#cf7a2e', w = '#fff1dc', e = '#2a1a10', pk = '#ff8a9a', k = '#3a2414';
  const p = new Pix();
  if (f === 'sit') {
    p.pts([[6, 14], [5, 14], [4, 14], [3, 13]], o); // tail resting on the ground
    p.ell(10, 10.6, 3.6, 3.3, o).pts([[8, 9], [8, 11], [9, 12]], d);
    p.ell(12.5, 5.6, 2.8, 2.5, o).pts([[11, 3], [14, 3]], o);
    legs(p, [12, 13], o, 11, 14);
    p.px(13, 5, e).px(14, 6, w).px(15, 6, pk);
    return p.outline(k);
  }
  if (f === 'sleep') {
    p.ell(10, 12.2, 5.6, 2.5, o).pts([[7, 10], [9, 10], [11, 10]], d);
    p.ell(15.2, 11.6, 2.6, 2.3, o).pts([[14, 9], [16, 9]], o);
    p.pts([[16, 11], [17, 11]], d).px(17, 12, w); // eyes shut
    p.pts([[4, 14], [5, 14], [6, 14], [7, 14], [8, 14]], d); // tail tucked round
    return p.outline(k);
  }
  const a = f !== 'walk1';
  p.pts(a ? [[5, 9], [4, 8], [3, 7], [3, 6], [3, 5], [4, 4]] : [[5, 9], [4, 8], [3, 7], [2, 6], [2, 5], [3, 4]], o);
  legs(p, a ? [6, 8, 12, 14] : [5, 9, 11, 15], o, 11, f === 'jump' ? 13 : 14);
  p.ell(10, 10, 5.2, 2.6, o).pts([[8, 8], [10, 8], [12, 8]], d);
  p.ell(15.5, 7, 2.8, 2.5, o).pts([[14, 4], [17, 4]], o);
  p.px(16, 6, e).px(17, 8, w).px(18, 7, pk);
  return p.outline(k);
}

// ── Dog: brown pup with a collar in the theme's accent color ──
function dog(f: Frame): Pix {
  const b = '#c08552', D = '#7b4a2a', w = '#f6e3c8', e = '#1f140c', n = '#2a1a12', k = '#3a2312', collar = 'var(--sky)';
  const p = new Pix();
  if (f === 'sit') {
    p.pts([[6, 13], [5, 12], [4, 11]], b); // tail up
    p.ell(10, 10.6, 3.7, 3.4, b).pts([[8, 10], [8, 11], [9, 11]], D);
    p.ell(12.6, 5.6, 2.9, 2.6, b);
    p.rect(15, 6, 2, 2, w).px(16, 6, n);
    p.rect(10, 4, 2, 4, D); // floppy ear
    p.px(13, 5, e);
    p.rect(11, 8, 3, 1, collar);
    legs(p, [12, 13], b, 11, 14);
    return p.outline(k);
  }
  if (f === 'sleep') {
    p.ell(10, 12.6, 6, 2.3, b).pts([[8, 11], [9, 11], [8, 12]], D);
    p.ell(16, 12, 2.8, 2.2, b);
    p.rect(18, 12, 2, 2, w).px(19, 12, n);
    p.rect(14, 10, 2, 4, D);
    p.px(17, 11, D); // eye shut
    p.pts([[3, 14], [4, 14]], b);
    return p.outline(k);
  }
  const a = f !== 'walk1';
  p.pts(a ? [[5, 8], [4, 7], [4, 6], [4, 5]] : [[5, 8], [4, 7], [3, 6], [2, 6]], b); // wagging tail
  legs(p, a ? [6, 8, 12, 14] : [5, 9, 11, 15], b, 11, f === 'jump' ? 13 : 14);
  p.ell(10, 10, 5.5, 2.8, b).pts([[8, 9], [9, 9], [8, 10]], D);
  p.ell(15.5, 6.5, 2.9, 2.6, b);
  p.rect(18, 7, 2, 2, w).px(19, 7, n);
  p.rect(13, 5, 2, 4, D); // floppy ear
  p.px(16, 6, e);
  p.rect(13, 9, 2, 1, collar);
  return p.outline(k);
}

// ── Fox: orange with a big white-tipped tail ──
function fox(f: Frame): Pix {
  const o = '#e8742c', w = '#fff4e6', D = '#3b2417', e = '#1d120a', k = '#3b1f10';
  const p = new Pix();
  if (f === 'sit') {
    p.ell(5, 12.6, 3.4, 1.7, o).pts([[2, 12], [2, 13]], w); // tail swept round
    p.ell(10, 10.6, 3.4, 3.3, o).pts([[12, 9], [12, 10], [12, 11]], w);
    p.ell(12.5, 5.6, 2.6, 2.4, o).pts([[11, 3], [14, 3]], o).pts([[11, 2], [14, 2]], D);
    p.pts([[14, 6], [13, 6]], w).px(15, 6, e).px(13, 5, e);
    legs(p, [12, 13], o, 12, 14);
    p.pts([[12, 14], [13, 14]], D);
    return p.outline(k);
  }
  if (f === 'sleep') {
    p.ell(10, 12.3, 5, 2.4, o);
    p.ell(10.5, 13.6, 5.2, 1.2, o).pts([[15, 13], [15, 14]], w); // tail wrapped round the front
    p.ell(15, 11.4, 2.5, 2.2, o).pts([[14, 8], [16, 8]], D).pts([[14, 9], [16, 9]], o);
    p.px(16, 11, D).px(17, 12, w);
    return p.outline(k);
  }
  const a = f !== 'walk1';
  p.ell(4.5, a ? 8.6 : 9.6, 3.2, 1.8, o).pts(a ? [[1, 8], [1, 9]] : [[1, 9], [1, 10]], w); // bushy tail
  const lx = a ? [7, 9, 12, 14] : [6, 10, 11, 15];
  const foot = f === 'jump' ? 13 : 14;
  legs(p, lx, o, 11, foot);
  lx.forEach((x) => p.px(x, foot, D)); // dark paws
  p.ell(10.5, 10, 4.8, 2.4, o).pts([[13, 10], [14, 10], [13, 11]], w);
  p.ell(15.5, 7, 2.6, 2.3, o).pts([[14, 4], [17, 4]], o).pts([[14, 3], [17, 3]], D);
  p.pts([[17, 8], [18, 8]], w).px(19, 8, e).px(16, 6, e);
  return p.outline(k);
}

// ── Dragon: a little green one that flies (and breathes a puff of fire when happy) ──
function dragon(f: Frame): Pix {
  const g = '#5bbf7a', G = '#2f8a57', y = '#f4d35e', e = '#1a1a1a', h = '#f4ecd8', k = '#173d28';
  const p = new Pix();
  if (f === 'sleep') {
    p.pts([[5, 14], [4, 14], [3, 13], [3, 12]], g).px(3, 11, G); // tail curled round
    p.ell(10, 12.2, 4.6, 2.4, g).ell(10.5, 13.4, 3, 1, y);
    p.rect(8, 10, 4, 1, G).rect(9, 9, 2, 1, G); // wings folded
    p.ell(14.6, 12, 2.4, 2, g).pts([[13, 9], [12, 9]], h);
    p.px(15, 12, G).px(17, 12, g);
    return p.outline(k);
  }
  const up = f !== 'walk1';
  if (!up) p.rect(7, 11, 4, 1, G).rect(7, 12, 3, 1, G).rect(6, 13, 2, 1, G); // wings down (drawn behind the body)
  p.pts([[5, 10], [4, 11], [3, 11], [2, 10], [1, 9]], g).pts([[0, 9], [1, 8]], G); // tail with an arrow tip
  p.ell(10, 9, 4.6, 2.5, g).ell(10.6, 10, 3, 1.1, y);
  p.pts([[9, 12], [12, 12]], g); // tucked legs
  p.ell(15.5, 6.5, 2.6, 2.2, g).px(18, 7, g);
  p.pts([[14, 4], [13, 3]], h); // horn
  p.px(16, 6, e);
  if (up) p.rect(8, 6, 4, 1, G).rect(7, 5, 4, 1, G).rect(7, 4, 3, 1, G).rect(6, 3, 3, 1, G).rect(6, 2, 2, 1, G).px(6, 1, G); // wings up
  p.outline(k);
  if (f === 'jump') p.pts([[19, 7]], '#ff8a3d').pts([[20, 6], [20, 8]], '#ffd166').pts([[21, 7]], '#ff5a3d'); // a puff of fire
  return p;
}

const DRAW: Record<PetKind, (f: Frame) => Pix> = { cat, dog, fox, dragon };
const FRAMES: Frame[] = ['walk0', 'walk1', 'sit', 'sleep', 'jump'];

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
/** The SVG for one frame of one pet (built once, then cached). */
export function petSvg(kind: PetKind, frame: Frame): string {
  const key = `${kind}:${frame}`;
  let s = cache.get(key);
  if (!s) cache.set(key, (s = toSvg(DRAW[kind](frame))));
  return s;
}
export const ALL_FRAMES = FRAMES;
