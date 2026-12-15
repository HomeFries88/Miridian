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
  p.ell(16, 16.4, 4.5, 1, w); // belly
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
  '..D....D.....',
  '..oD..oD.....',
  '.ooo.ooo.....',
  '.ooooooo.....',
  'oooooooooo...',
  'ooooooooooooD',
  '.oowwwwwww...',
  '..wwwww......',
];
const FOX_EAR = [
  '..D.....D....',
  '..oD...oD....',
  '.ooo..ooo....',
  '.ooooooo.....',
  'oooooooooo...',
  'ooooooooooooD',
  '.oowwwwwww...',
  '..wwwww......',
];
function foxHead(p: Pix, x: number, y: number, s: Pose, pal: Palette, asleep = false) {
  p.stamp(x, y, s.ear ? FOX_EAR : FOX_HEAD, pal);
  if (asleep) p.pts([[x + 6, y + 4], [x + 7, y + 4]], pal.e);
  else eye(p, [x + 7, y + 4], s.eyes, pal.e);
  if (s.mouth) p.pts([[x + 9, y + 6], [x + 10, y + 6], [x + 11, y + 6]], MOUTH);
}
function fox(s: Pose): Pix {
  const pal: Palette = { o: '#e8742c', w: '#fff4e6', D: '#3b2417', e: '#1d120a' };
  const { o, w, D } = pal;
  const k = '#3b1f10', far = '#b8541a';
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
    foxHead(p, 16, 11, { ...s, ear: false }, pal, true);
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
  if (i === 0) p.ell(16, 15, 4.3, 3.9, c).ell(16, 16.5, 3.5, 2.1, s);
  if (i === 1) p.ell(11.6, 15, 4.9, 4.5, c).ell(20.4, 15, 4.9, 4.5, c).ell(16, 11.4, 4.9, 4.5, c).ell(16, 18, 5.8, 2.4, s);
  if (i === 2) p.ell(8.1, 15.6, 5.5, 4.5, c).ell(23.9, 15.6, 5.5, 4.5, c).ell(16, 9.9, 6.4, 5.1, c).ell(16, 16.8, 7.5, 3.9, c).ell(16, 18.9, 8.7, 2.1, s);
  if (i === 3) p.ell(5.2, 17.1, 3.8, 3, c).ell(26.8, 17.1, 3.8, 3, c).ell(11.1, 7.2, 3.5, 3, c).ell(21.2, 6.9, 3.2, 2.7, c).ell(16, 18.6, 3.2, 2.4, s);
  if (i === 4) p.ell(3.5, 18.6, 2.3, 2, c).ell(28.5, 18.6, 2.3, 2, c).ell(16, 3.9, 2.3, 2, c);
  return (poofCache[i] = toSvg(p.outline(k)));
}
