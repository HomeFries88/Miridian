// Pixel-art pets, built from simple shapes on a small grid and outlined automatically.
// Every pose faces right; the pet is flipped to walk left. Original art for Miridian.
//
// A pose is put together from parts — which step of the walk, where the tail is, eyes
// open / blinking / happy (^ ^), an ear twitch, a happy open mouth — so the pets get
// many more frames than a fixed walk cycle. Each combination is drawn once and cached.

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
  | 'penguin';

export interface Pose {
  /** slide: the penguin's belly slide. */
  pose: 'walk' | 'sit' | 'sleep' | 'jump' | 'slide';
  /** Walk: which of the 4 steps (the dragon: wing position, 0 up · 1 level · 2 down · 3 level). */
  step?: number;
  /** Tail position, 0–2. */
  tail?: number;
  eyes?: 'open' | 'blink' | 'happy';
  /** One ear perks up. */
  ear?: boolean;
  /** Happy open mouth (the dog sticks its tongue out). */
  mouth?: boolean;
  /** Dragon: a puff of fire. Kitsune: its spirit flames. */
  fire?: boolean;
}

export const ART_W = 32;
export const ART_H = 24;
/** The row the feet stand on. */
const GROUND = 22;

type Grid = (string | null)[][];
type XY = [number, number];
type Palette = Record<string, string>;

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
  /** Stamp a little drawing: one string per row, one character per pixel, '.' left empty. */
  stamp(x: number, y: number, rows: string[], pal: Palette) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && pal[ch] && this.px(x + i, y + j, pal[ch])));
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
    p.rect(17, 16, 2, 7, o).rect(17, 22, 3, 1, w); // near front leg + paw
    p.rect(12, 21, 4, 2, o).rect(14, 22, 2, 1, w); // back foot on the ground
    p.ell(20.4, 12.6, 1.3, 2.4, w); // cream chest
    catHead(p, 13, 3, s, pal);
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
  if (s.pose === 'sleep') {
    p.ell(14, 18.6, 7.4, 4, o);
    p.ell(15, 21, 8.4, 1.8, o).ell(22, 21, 1.8, 1.5, w); // tail wrapped round the front
    foxHead(p, 16, 11, s, pal, true);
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
function spiritTail(p: Pix, list: [number, number][], c: string, tip: string) {
  const r = [1.3, 1.9, 2.3, 2.2, 1.8];
  list.forEach(([x, y], i) => p.ell(x + 0.5, y + 0.5, r[i] ?? 1.6, r[i] ?? 1.6, c));
  const [tx, ty] = list[list.length - 1];
  const [px, py] = list[list.length - 2];
  p.ell(tx + 0.5 + (tx - px) * 0.25, ty + 0.5 + (ty - py) * 0.25, 1.5, 1.5, tip);
}
function kitsune(s: Pose): Pix {
  const pal: Palette = { o: '#f3ebe0', w: '#ffffff', D: '#d8434a', e: '#3a1020' };
  const { o, w, D } = pal;
  const sh = '#d3c3b1', back = '#c2ae99', mid = '#ddd0c1', k = '#5e2a34';
  const p = new Pix();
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
    // Three tails fanned up behind: back-most darkest.
    spiritTail(p, [[10, 17], [9, 15], [8.4, 12.8], [8.4 + sway, 10.4], [9 + sway, 8]], back, D);
    spiritTail(p, [[10, 18], [8, 17], [6.2, 16], [4.6, 14.6 + sway], [3.6, 12.6 + sway]], mid, D);
    spiritTail(p, [[10.4, 20], [8.4, 20], [6.4, 20], [4.4, 19.6], [2.8, 18.6 + sway]], o, D);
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
  if (s.pose === 'sleep') {
    spiritTail(p, [[8, 15.4], [10, 14.6], [12, 14.4], [14, 14.4], [16, 14.6]], back, D); // tails as a blanket
    p.ell(14, 18.6, 7.4, 4, o).ell(14, 21.2, 6, 1, sh);
    spiritTail(p, [[8, 20.6], [10, 20.8], [12.4, 20.8], [15, 20.8], [17.6, 20.8]], mid, D); // curled round the front
    head(17, 11, true);
    wisps(p, s);
    return p.outline(k);
  }
  // Walking: a fan of three plump tails behind (up, out, down), back-most darkest.
  spiritTail(p, [[8.4, 11], [7.2, 9], [6.4, 7], [6 + sway, 4.8], [6.2 + sway, 2.8]], back, D);
  spiritTail(p, [[8, 12.4], [6.4, 11.6], [4.8, 10.8], [3.4, 10 + sway * 0.6], [2.4, 9.2 + sway]], mid, D);
  spiritTail(p, [[8, 13.6], [6.4, 14.4], [4.8, 15.2], [3.6, 16.2 + sway * 0.6], [2.8, 17.4 + sway]], o, D);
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
  const p = new Pix();
  const tail = s.tail ?? 0;
  const head = (x: number, y: number, asleep = false) => {
    p.stamp(x, y, RP_HEAD, pal);
    if (s.ear) p.rect(x + 5, y, 3, 2, '').stamp(x + 6, y, ['w', 'ow'], pal);
    p.px(x + 7, y + 5, D); // tear mark
    if (asleep) p.pts([[x + 6, y + 4], [x + 7, y + 4]], pal.e);
    else eye(p, [x + 7, y + 4], s.eyes, pal.e);
    if (s.mouth) p.pts([[x + 9, y + 6], [x + 10, y + 6]], MOUTH);
  };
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
    p.ell(14.4, 18.6, 7.8, 4, o);
    p.fluffy([[7, 20], [9, 21], [11, 21], [13, 21], [15, 21], [17, 21], [19, 21]], [o, ring]); // tail as a blanket
    head(16, 11, true);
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
    p.ell(14, 18.4, 9, 4.2, o); // body
    p.pts([[9, 15], [12, 15], [15, 15]], d); // fur texture
    p.rect(19, 21, 5, 2, far).rect(17, 21, 5, 2, o); // front paws
    head(18, asleep ? 13 : 10, asleep);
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
    p.ell(10.6, 18, 1.8, 1.8, w);
    p.ell(15.6, 19.2, 6, 3.4, o);
    p.ell(20.6, 18.4, 3, 2.6, o);
    p.thick([[18, 16], [16, 15], [14, 15], [12, 15]], d).thick([[19, 16], [17, 16], [15, 16]], o); // ears laid back along the body
    p.pts([[20, 18], [21, 18]], e); // eyes shut
    p.px(23, 19, n);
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
  if (s.pose === 'sleep') {
    p.ell(15.5, 20, 5.8, 2.6, g).ell(16, 21.2, 4, 1, y);
    p.pts([[12, 19], [14, 18]], G);
    eyes(16, 17, true);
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
  if (s.pose === 'slide' || s.pose === 'sleep') {
    const asleep = s.pose === 'sleep';
    p.ell(15, 19.6, 8, 2.8, b); // lying on its belly
    p.ell(15.6, 21, 6.4, 1.2, w);
    p.thick([[11, 18], [9, 17]], B); // flipper swept back
    p.pts([[6, 21], [7, 21], [6, 20]], o); // feet trailing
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
    p.ell(16, 19.2, 4, 3.2, b).ell(16.4, 20.6, 2.8, 1.2, y); // puffed up
    p.ell(18.4, 17, 2.2, 2, b);
    p.pts([[18, 17], [19, 17]], e); // eyes shut
    p.pts([[13, 21], [12, 21]], B);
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
  p.ell(16, 10.6, 5, 4, o); // head
  face(asleep, 6);
  p.pts([[14, 22], [15, 22], [17, 22], [18, 22]], bk); // feet
  return p.outline(k);
}


// ── Dragon: a little green one that flies (and breathes a puff of fire when happy) ──
const DRAGON_HEAD = [
  'h...........',
  '.hh.........',
  '..hgggg.....',
  '.gggggggggg.',
  '.ggggggggGgg',
  '..ggggggggg.',
  '...yyyyy....',
];
const DRAGON_HORN = [
  '.h..........',
  '.h..........',
];
function dragonHead(p: Pix, x: number, y: number, s: Pose, pal: Palette, asleep = false) {
  p.stamp(x, y, DRAGON_HEAD, pal);
  if (s.ear) p.rect(x, y, 2, 2, '').stamp(x, y, DRAGON_HORN, pal);
  if (asleep) p.pts([[x + 6, y + 3], [x + 7, y + 3]], pal.e);
  else eye(p, [x + 7, y + 3], s.eyes, pal.e);
  if (s.mouth) p.pts([[x + 8, y + 5], [x + 9, y + 5], [x + 10, y + 5]], MOUTH);
}
/** A bat-like wing: bones from the shoulder fanning out with membrane between. */
const WINGS: string[][] = [
  // 0 up
  [
    '.......B.......',
    '......BmB......',
    '.....BmmB......',
    '....BmmmB......',
    '...BmmmmB......',
    '..BmmmmmmB.....',
    '...BBmmmmB.....',
    '.....BBmmB.....',
    '.......BBB.....',
  ],
  // 1 level
  [
    '...............',
    '...............',
    '...............',
    '...............',
    'BBBBB..........',
    '.BmmmBBBB......',
    '..BmmmmmmBB....',
    '...BBmmmmmB....',
    '.....BBBBBB....',
  ],
  // 2 down
  [
    '...............',
    '...............',
    '...............',
    '...............',
    '...............',
    '...............',
    '.......BBBB....',
    '.....BmmmmB....',
    '....BmmmmB.....',
    '...BmmmB.......',
    '...BBB.........',
  ],
];
function dragon(s: Pose): Pix {
  const pal: Palette = { g: '#5bbf7a', G: '#2f8a57', y: '#f4d35e', e: '#1a1a1a', h: '#f4ecd8', B: '#2f8a57', m: '#86d9a0' };
  const { g, G, y, h } = pal;
  const k = '#173d28';
  const p = new Pix();
  if (s.pose === 'sleep') {
    p.thick([[9, 20], [7, 21], [5, 20], [4, 18]], g, G); // tail curled round
    p.ell(14, 18.6, 6.6, 3.8, g).ell(15, 21, 5, 1.2, y); // body, belly
    p.stamp(9, 13, ['..BBBBB...', '.BmmmmmBB.', 'BmmmmmmmmB', '.BBBBBBBB.'], pal); // wings folded on the back
    p.pts([[11, 13], [14, 13]], h); // spines
    dragonHead(p, 17, 13, { ...s, ear: false }, pal, true);
    return p.outline(k);
  }
  const wing = (s.step ?? 0) % 4; // 0 up · 1 level · 2 down · 3 level
  const tails: XY[][] = [
    [[8, 14], [6, 15], [4, 15], [2, 14], [1, 12]],
    [[8, 14], [6, 15], [4, 16], [2, 16], [0, 16]],
    [[8, 14], [6, 14], [4, 13], [2, 12], [1, 10]],
  ];
  const tl = tails[s.tail ?? 0];
  p.thick(tl, g);
  const [ex, ey] = tl[tl.length - 1];
  p.pts([[ex - 1, ey], [ex, ey - 1], [ex + 1, ey - 1], [ex, ey + 2]], G); // arrow tip
  if (wing === 2) p.stamp(8, 4, WINGS[2], pal); // far wing below shows behind the body
  p.ell(14.6, 13, 6.4, 3.4, g); // body
  p.ell(15.6, 14.8, 4.6, 1.4, y); // belly plates
  p.pts([[13, 16], [16, 16]], y);
  p.rect(11, 16, 2, 2, g).rect(17, 16, 2, 2, g); // little legs tucked up
  p.pts([[11, 18], [12, 18], [17, 18], [18, 18]], h); // claws
  p.pts([[10, 9], [13, 9], [16, 9]], h); // spines down the back
  p.ell(20.4, 10.6, 2.2, 2.6, g); // neck
  dragonHead(p, 18, 4, s, pal);
  if (wing !== 2) p.stamp(6, wing === 0 ? 1 : 3, WINGS[wing === 0 ? 0 : 1], pal);
  p.outline(k);
  if (s.fire) p.pts([[30, 8]], '#ff8a3d').pts([[31, 7], [31, 9]], '#ffd166'); // a puff of fire
  return p;
}

const DRAW: Record<PetKind, (s: Pose) => Pix> = { cat, dog, fox, dragon, redpanda, bunny, capybara, frog, kitsune, bird, owl, penguin };

export interface PetInfo {
  id: PetKind;
  name: string;
  /** What it says when you click it. */
  sound: string;
  hint: string;
  /** Pixels per second when walking (or flying). */
  speed: number;
  /** How it gets around. */
  move: 'walk' | 'hop' | 'waddle' | 'fly';
  /** When it's most awake: night creatures sleep through the day, day creatures through the night. */
  awake: 'day' | 'night' | 'any';
  /** Flying creatures that land and sit (and the bird perches on friends). */
  lands?: boolean;
  /** Jumps up onto the tops of windows. (Fliers land on them anyway.) */
  climbs?: boolean;
}

export const PETS: PetInfo[] = [
  { id: 'cat', name: 'Cat', sound: 'meow', hint: 'Strolls, sits, curls up to nap', speed: 28, move: 'walk', awake: 'any', climbs: true },
  { id: 'dog', name: 'Dog', sound: 'woof!', hint: 'Trots and wags its tail', speed: 40, move: 'walk', awake: 'day' },
  { id: 'fox', name: 'Fox', sound: 'yip!', hint: 'Quick, with a big bushy tail', speed: 46, move: 'walk', awake: 'any', climbs: true },
  { id: 'redpanda', name: 'Red Panda', sound: 'squeak!', hint: 'Ambles about with its ringed tail', speed: 30, move: 'walk', awake: 'any', climbs: true },
  { id: 'capybara', name: 'Capybara', sound: '…chill', hint: 'Very calm. Everyone likes to sit by it', speed: 18, move: 'walk', awake: 'any' },
  { id: 'bunny', name: 'Bunny', sound: '*thump*', hint: 'Hops in little bursts', speed: 44, move: 'hop', awake: 'day', climbs: true },
  { id: 'frog', name: 'Frog', sound: 'ribbit', hint: 'Big leaps; snaps at flies', speed: 54, move: 'hop', awake: 'any', climbs: true },
  { id: 'penguin', name: 'Penguin', sound: 'squawk!', hint: 'Waddles, belly-slides when excited', speed: 22, move: 'waddle', awake: 'day' },
  { id: 'kitsune', name: 'Kitsune', sound: 'kon kon!', hint: 'Fox fire and disguises. Glows at night', speed: 40, move: 'walk', awake: 'night', climbs: true },
  { id: 'bird', name: 'Little Bird', sound: 'tweet!', hint: 'Flutters about, perches on friends', speed: 50, move: 'fly', awake: 'day', lands: true },
  { id: 'owl', name: 'Owl', sound: 'hoo hoo', hint: 'Sleeps by day, flies at night', speed: 34, move: 'fly', awake: 'night', lands: true },
  { id: 'dragon', name: 'Dragon', sound: 'rawr~', hint: 'Flies overhead, lands to nap', speed: 36, move: 'fly', awake: 'any' },
];

const tops = new Map<string, { x: number; y: number }>();
/**
 * Where the top of a creature's head is in a pose: px above the bottom of its sprite and
 * px from its left edge (facing right). It's where the little bird lands.
 */
export function headTop(kind: PetKind, pose: Pose['pose'], scale: number): { x: number; y: number } {
  const key = `${kind}:${pose}`;
  let t = tops.get(key);
  if (!t) {
    const g = DRAW[kind]({ pose }).g;
    const top = Math.max(g.findIndex((row) => row.some(Boolean)), 0);
    const xs: number[] = [];
    for (let y = top; y < top + 3; y++) g[y].forEach((c, x) => c && xs.push(x));
    const x = xs.length ? (Math.min(...xs) + Math.max(...xs) + 1) / 2 : ART_W / 2;
    tops.set(key, (t = { x, y: ART_H - top - 1 }));
  }
  return { x: t.x * scale, y: t.y * scale };
}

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
  if (i === 0) p.ell(16, 15, 4.3, 3.9, c).ell(16, 16.5, 3.5, 2.1, s);
  if (i === 1) p.ell(11.6, 15, 4.9, 4.5, c).ell(20.4, 15, 4.9, 4.5, c).ell(16, 11.4, 4.9, 4.5, c).ell(16, 18, 5.8, 2.4, s);
  if (i === 2) p.ell(8.1, 15.6, 5.5, 4.5, c).ell(23.9, 15.6, 5.5, 4.5, c).ell(16, 9.9, 6.4, 5.1, c).ell(16, 16.8, 7.5, 3.9, c).ell(16, 18.9, 8.7, 2.1, s);
  if (i === 3) p.ell(5.2, 17.1, 3.8, 3, c).ell(26.8, 17.1, 3.8, 3, c).ell(11.1, 7.2, 3.5, 3, c).ell(21.2, 6.9, 3.2, 2.7, c).ell(16, 18.6, 3.2, 2.4, s);
  if (i === 4) p.ell(3.5, 18.6, 2.3, 2, c).ell(28.5, 18.6, 2.3, 2, c).ell(16, 3.9, 2.3, 2, c);
  return (poofCache[i] = toSvg(p.outline(k)));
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
export function flameSvg(i: number): string {
  const pal: Record<string, string> = { d: '#2f7fe0', m: '#4fb8ff', l: '#a5e6ff', w: '#ffffff' };
  let out = '';
  FLAMES[i % FLAMES.length].forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (pal[c]) out += `<rect x="${x}" y="${y}" width="1" height="1" fill="${pal[c]}"/>`;
    }),
  );
  return `<svg viewBox="0 0 ${FLAME_W} ${FLAME_H}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
}
