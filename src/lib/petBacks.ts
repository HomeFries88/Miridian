/**
 * The climbers seen from behind, belly to the wall, for going up and down the front of a window (the `climb` pose).
 *
 * Steps 0–7 go paw over paw. 8 and 9 hang by both front paws, kicking with one back leg and then the other.
 * 10 is gathered up, paws under it, and 11 is stretched right out, springing. (`down`: it's going down headfirst.)
 */
import type { PetKind, Pix, Pose } from './petArt';

export const HANGING = 8;
export const GATHERED = 10;
export const STRETCHED = 11;

type XY = [number, number];
type Side = -1 | 1;
const SIDES: Side[] = [-1, 1];
/** The middle of the drawing, and where the shoulders and hips are. */
const CX = 16;
const SHOULDER = 10;
const HIP = 18;
const mix = (a: number, b: number, u: number) => a + (b - a) * u;

/** How far each arm and leg is stretched out (0–1). */
function stretch(step: number): Record<'arm' | 'leg', Record<Side, number>> {
  if (step === HANGING) return { arm: { [-1]: 1, 1: 1 }, leg: { [-1]: 1, 1: 0.2 } };
  if (step === HANGING + 1) return { arm: { [-1]: 1, 1: 1 }, leg: { [-1]: 0.2, 1: 1 } };
  if (step === GATHERED) return { arm: { [-1]: 0.35, 1: 0.35 }, leg: { [-1]: 0, 1: 0 } };
  if (step === STRETCHED) return { arm: { [-1]: 1, 1: 1 }, leg: { [-1]: 1, 1: 1 } };
  const a = 0.5 + 0.5 * Math.cos((step / 8) * Math.PI * 2);
  // The leg on the other side from the reaching arm is the one drawn up.
  return { arm: { [-1]: a, 1: 1 - a }, leg: { [-1]: a, 1: 1 - a } };
}

/** A limb `w` px thick through these joints, each so far out from the middle on one side. The two sides mirror each other exactly. */
function rod(p: Pix, side: Side, joints: XY[], w: number, c: string) {
  for (let i = 1; i < joints.length; i++) {
    const [[ax, ay], [bx, by]] = [joints[i - 1], joints[i]];
    const n = Math.max(Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))), 1);
    for (let j = 0; j <= n; j++) slab(p, side, mix(ax, bx, j / n), mix(ay, by, j / n), w, 2, c);
  }
}
function slab(p: Pix, side: Side, out: number, y: number, w: number, h: number, c: string) {
  const o = Math.round(out);
  p.rect(side > 0 ? CX + o : CX - o - w, Math.round(y), w, h, c);
}

interface Back {
  coat: string;
  arms: string;
  paw: string;
  /** Half as wide as its body is at the shoulders, and at the hips. */
  chest: number;
  rump: number;
  thick?: number;
  /** How much further out its arms and legs go. */
  wide?: number;
}
/** Arms, legs and body. The head, the markings and the tail go on top. */
function body(p: Pix, s: Pose, b: Back) {
  const out = stretch(s.step ?? 0);
  const w = b.thick ?? 2;
  const wide = b.wide ?? 0;
  for (const side of SIDES) {
    const r = out.arm[side];
    const hand: XY = [mix(6.4, 5.6, r) + wide, mix(SHOULDER + 1, SHOULDER - 8, r)];
    rod(p, side, [[b.chest - 1.6, SHOULDER + 2], [mix(7, 6, r) + wide, mix(SHOULDER + 4, SHOULDER - 2, r)], hand], w, b.arms);
    slab(p, side, hand[0], hand[1] - 1, w, 2, b.paw);
    const q = out.leg[side];
    const foot: XY = [mix(6.4, 4.4, q) + wide, mix(HIP + 2, HIP + 5, q)];
    rod(p, side, [[b.rump - 2, HIP], [mix(7, 5.2, q) + wide, mix(HIP - 2, HIP + 1.6, q)], foot], w, b.arms);
    slab(p, side, foot[0], foot[1] + 1, w, 2, b.paw);
  }
  for (let t = 0; t <= 1; t += 0.1) p.ell(CX, mix(SHOULDER + 2, HIP, t), mix(b.chest, b.rump, t), 3, b.coat);
}
/** A head from behind, `y` its top row, with a shadow under it where it meets the back. */
function head(p: Pix, rows: string[], cx: number, y: number, pal: Record<string, string>, shade: string) {
  const x = cx - Math.floor(rows[0].length / 2);
  const under = Object.fromEntries(Object.keys(pal).map((c) => [c, shade]));
  p.stamp(x, y + 1, rows, under).stamp(x, y, rows, pal);
}
/** Where a tail hangs: down from the hips, swinging from side to side, `n` points `gap` apart. */
function hang(s: Pose, n: number, gap: number, swing: number, from = HIP + 1): XY[] {
  const step = s.step ?? 0;
  const way = step < HANGING ? Math.sin((step / 8) * Math.PI * 2) : step === HANGING ? 0.9 : step === HANGING + 1 ? -0.9 : 0.3;
  return Array.from({ length: n }, (_, i) => [CX + way * swing * (i / n) ** 1.4 + Math.sin(i * 0.8) * 0.6, from + i * gap]);
}

const CAT = ['.o.....o.', '.oo...oo.', '.ooooooo.', 'oodododoo', 'oodododoo', 'ooooooooo', '.ooooooo.'];
function cat(p: Pix, s: Pose) {
  const o = '#f2a65a', d = '#cf7a2e', k = '#3a2414';
  body(p, s, { coat: o, arms: o, paw: '#fff1dc', chest: 4, rump: 4.4 });
  for (const y of [11, 14, 17]) p.rect(12, y, 2, 1, d).rect(18, y, 2, 1, d).rect(15, y, 2, 1, d);
  head(p, CAT, CX, 3, { o, d }, d);
  hang(s, 10, 1.1, 5).forEach(([x, y], i) => p.rect(Math.round(x) - 1, Math.round(y), 2, 2, i > 7 || i % 4 === 2 ? d : o));
  return p.outline(k);
}

const FOX = ['.D.....D.', '.Do...oD.', '.oo...oo.', '.ooooooo.', 'wooooooow', 'wooooooow', '.ooooooo.'];
function fox(p: Pix, s: Pose) {
  const o = '#e8742c', D = '#3b2417', w = '#fff4e6', d = '#b8541a', k = '#3b1f10';
  body(p, s, { coat: o, arms: o, paw: D, chest: 3.6, rump: 3.8 });
  p.rect(15, 12, 2, 4, d);
  head(p, FOX, CX, 2, { o, D, w }, d);
  // The brush, hanging down behind it.
  const t = hang(s, 8, 1.4, 6);
  t.forEach(([x, y], i) => p.ell(x, y, [1.6, 2, 2.6, 3, 3.2, 2.8, 2.3, 1.6][i] + 0.5, 1.8, d));
  t.forEach(([x, y], i) => p.ell(x, y, [1.2, 1.7, 2.3, 2.7, 2.9, 2.6, 2.1, 1.4][i], 1.8, i > 5 ? w : o));
  return p.outline(k);
}

const RED = ['ww.....ww', 'wow...wow', '.ooooooo.', 'ooooooooo', 'wooooooow', 'ooooooooo', '.ooooooo.'];
function redpanda(p: Pix, s: Pose) {
  const o = '#c8552a', D = '#3b1d14', w = '#fbf1e6', d = '#9c3d1b', ring = '#e8a066';
  body(p, s, { coat: o, arms: D, paw: D, chest: 4.4, rump: 4.8 });
  p.rect(15, 11, 2, 5, d);
  head(p, RED, CX, 3, { o, w }, d);
  p.fluffy(hang(s, 8, 1.5, 5, HIP + 2).map(([x, y]) => [Math.round(x), Math.round(y)]), [o, ring]);
  return p.outline('#2a130c');
}

const BUN = ['.oo...oo.', '.oo...oo.', '.oo...oo.', '.oo...oo.', '.oo...oo.', '.ooooooo.', 'ooooooooo', 'ooooooooo', 'ooooooooo', '.ooooooo.'];
function bunny(p: Pix, s: Pose) {
  const o = '#d6bf9e', d = '#b0926c', w = '#fffaf2';
  body(p, s, { coat: o, arms: o, paw: w, chest: 3.8, rump: 4.8 });
  p.rect(15, 12, 2, 4, d);
  head(p, BUN, CX, -1, { o }, d);
  p.rect(13, 0, 1, 3, d).rect(18, 0, 1, 3, d); // down the middle of its ears
  p.ell(CX, HIP + 1.6, 2.7, 2.5, d).ell(CX, HIP + 1.4, 2.1, 2, w); // cotton tail
  return p.outline('#4a3826');
}

const COON = ['.wg...gw.', '.gg...gg.', '.ggggggg.', 'ggggggggg', 'DgglllggD', 'DwggggggD'.replace(' ', 'g'), '.ggggggg.'];
function raccoon(p: Pix, s: Pose) {
  const g = '#9c9aa8', D = '#34303d', w = '#f2f0f4', l = '#83818f';
  body(p, s, { coat: g, arms: D, paw: D, chest: 4.6, rump: 5.4 });
  p.rect(15, 12, 2, 6, l).px(14, 13, l).px(17, 15, l);
  head(p, COON, CX, 3, { g, D, w, l }, l);
  p.fluffy(hang(s, 7, 1.5, 5, HIP + 2).map(([x, y]) => [Math.round(x), Math.round(y)]), [g, D], 1);
  return p.outline('#1f1b26');
}

/** Flat against the glass, all four feet spread, seen from above the way you'd see a tree frog on a window. */
function frog(p: Pix, s: Pose) {
  const g = '#6cc04a', G = '#3f8a2e', y = '#eef3a0';
  const st = s.step ?? 0;
  const out = stretch(st);
  const flying = st === STRETCHED;
  for (const side of SIDES) {
    const r = st === GATHERED ? 0.45 : out.arm[side] * (flying ? 1 : 0.75);
    const hand: XY = [mix(8, 5, r), mix(12, 3, r)];
    rod(p, side, [[2.6, 11], [mix(7, 5.4, r), mix(13, 8, r)], hand], 1, g);
    slab(p, side, hand[0] - 1, hand[1], 3, 1, y); // sticky toes
    slab(p, side, hand[0], hand[1] - 1, 1, 1, y);
    const q = flying ? 1 : st === GATHERED ? 0.1 : out.leg[side] * 0.5;
    const foot: XY = [mix(7.4, 3.4, q), mix(21, 26, q)];
    rod(p, side, [[2, 17], [mix(8, 4, q), mix(15, 20, q)], foot], 2, g);
    slab(p, side, foot[0] - 1, foot[1] + 2, 4, 1, y);
  }
  p.ell(CX, 14.4, 4.4, 5, g).ell(CX, 9.8, 3.6, 3.2, g);
  for (const side of SIDES) {
    slab(p, side, 2, 5, 3, 3, g); // eyes, up on the corners of its head
    slab(p, side, 3, 5, 1, 2, s.eyes === 'blink' ? G : '#151515');
  }
  p.pts([[14, 12], [17, 11], [18, 15], [13, 16], [16, 17]], G).px(15, 12, G).px(17, 15, G);
  return p.outline('#1f4a16');
}

const PUP = ['.h....h.', '.oo..oo.', '.oooooo.', 'oommmmoo', 'oooooooo', '.oooooo.'];
function cerberus(p: Pix, s: Pose) {
  const o = '#776680', D = '#463a52', h = '#b99bb8', m = '#93809b', k = '#1c1522';
  const steel = '#d5dae2', dull = '#8d96a5', gold = '#d9a441', link = '#c4b08a';
  body(p, s, { coat: o, arms: o, paw: h, chest: 5.2, rump: 4.4, thick: 3, wide: s.solo ? 0 : 1 });
  for (const [x, y] of [[12, 14], [18, 13], [14, 17], [18, 18], [13, 19]]) p.px(x, y, m).px(x - 1, y + 1, m);
  if (s.solo !== 2) {
    // The greatsword slung across its back, on its chain.
    for (const [x, y] of [[11, 17], [12, 16], [13, 15], [18, 12], [19, 11], [20, 10]]) p.px(x, y, (x + y) % 2 ? link : dull);
    for (let i = 0; i < 12; i++) p.rect(11 + i, 11 + i, 2, 1, steel).px(11 + i, 12 + i, dull);
    p.pts([[13, 10], [12, 11], [11, 12], [10, 13]], gold).pts([[10, 10], [9, 9]], D);
  }
  // Its front head is the furthest from you now; the other two are either side of it, nearer.
  const one = (cx: number, y: number) => {
    const rim = Object.fromEntries(['h', 'o', 'm'].map((c) => [c, k]));
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) p.stamp(cx - 4 + dx, y + dy, PUP, rim);
    p.stamp(cx - 4, y, PUP, { h, o, m });
  };
  if (!s.solo) one(CX, 1), one(CX - 5, 4), one(CX + 5, 4);
  else one(CX, 3);
  hang(s, 6, 1.5, 4).forEach(([x, y], i) => p.ell(x, y, [1.4, 1.9, 2.3, 2.3, 1.8, 1.2][i], 1.7, i > 4 ? D : o));
  return p.outline(k);
}

/** No legs to climb with: it winds its way up, its burning tail trailing below. */
function xiuhcoatl(p: Pix, s: Pose) {
  const o = '#2fbcae', d = '#1b8d8c', c = '#f7e6bd', r = '#e0503c', g = '#ffc23d';
  const st = s.step ?? 0;
  const ph = st < HANGING ? (st / 8) * Math.PI * 2 : st === HANGING ? 0.8 : st === HANGING + 1 ? 2.4 : 0;
  const tight = st === GATHERED ? 1.35 : st === STRETCHED ? 0.5 : 1;
  const at = (t: number): XY => [CX + Math.sin(t * 8.4 + ph) * 4.6 * tight * Math.sin(Math.PI * Math.min(t * 0.8 + 0.2, 1)) ** 0.7, mix(st === GATHERED ? 26 : 30, 8, t)];
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    const [x, y] = at(t);
    const w = mix(1.1, 2.9, Math.min(t / 0.5, 1));
    p.ell(x, y, w, w, i % 9 === 0 ? c : i % 3 === 0 ? d : o);
  }
  for (const t of [0.3, 0.46, 0.62, 0.78]) {
    const [x, y] = at(t);
    p.rect(Math.round(x) - 1, Math.round(y), 2, 2, r).px(Math.round(x) - 1, Math.round(y) - 1, r); // plates down its spine
  }
  // The ruff, fanned out round the back of its head, and the tip of its snout curling up over the top.
  for (const side of SIDES) for (const [out, y] of [[4, 3], [5, 5], [6, 7], [5, 9], [4, 11]]) slab(p, side, out - 1, y, 2, 1, g), slab(p, side, out - 2, y, 1, 2, r);
  p.rect(14, 1, 4, 2, r).px(13, 1, c).px(18, 1, c);
  p.ell(CX, 6.6, 4.2, 4, o).rect(13, 6, 6, 1, d).rect(14, 8, 4, 1, d).rect(15, 4, 2, 1, c);
  p.outline('#0d3639');
  const [x, y] = at(0).map(Math.round);
  const up = s.down ? 1 : -1; // (flames always rise, even when it's on its way down, upside down)
  for (let j = 0; j < 5; j++) p.rect(x - (j < 3 ? 1 : 0) - (j === 4 ? st % 2 : 0), y + 1 + j * up, j < 3 ? 3 : 1, 1, j < 2 ? g : j < 3 ? '#ff8a2b' : r);
  return p.px(x, y + 1, '#fff3c4');
}

/** The wendigo's near antler, swept up and back, growing from its bottom right corner (the far one's its mirror image). */
export const ANTLER = [
  '.....i....',
  '.i...a....',
  '.a...a..i.',
  '..a.aa..a.',
  '..aaa...a.',
  'i..aa..a..',
  'a..aa.aa..',
  '.aa.aaa...',
  '..aaaa....',
  '....aaa...',
  '.....aaa..',
  '......aaa.',
  '.......aaa',
];
/** All long arms and shaggy back, hauling itself up by its claws. */
function wendigo(p: Pix, s: Pose) {
  const o = '#262432', d = '#191722', hi = '#4a475f', v = '#2c2a3a', claw = '#b9b19c', frost = '#cfeefa';
  const out = stretch(s.step ?? 0);
  const [sh, hip] = [-4, 10];
  for (const side of SIDES) {
    const r = out.arm[side];
    const hand: XY = [mix(8.6, 7, r), mix(sh + 3, sh - 11, r)];
    rod(p, side, [[3.4, sh], [mix(10.4, 8.6, r), mix(sh + 8, sh - 2, r)], hand], 2, r > 0.5 ? hi : v);
    for (const f of [-1, 1, 3]) slab(p, side, hand[0] + f - 0.5, hand[1] - 2 + (f === 1 ? -1 : 0), 1, 3, claw);
    const q = out.leg[side];
    const foot: XY = [mix(6, 3.4, q), mix(hip + 6, hip + 12, q)];
    rod(p, side, [[1.6, hip], [mix(8, 5, q), mix(hip + 1, hip + 6, q)], foot], 2, v);
    slab(p, side, foot[0], foot[1] + 1, 3, 1, claw);
  }
  for (let t = 0; t <= 1; t += 0.05) p.ell(CX, mix(sh + 1, hip, t), mix(5.4, 2.8, t ** 0.8), 2.6, o);
  const ice: XY[] = [];
  for (const side of SIDES)
    for (const [x, y, n] of [[5, -4, 4], [4.6, 0, 4], [3.8, 4, 4], [2.8, 8, 3]]) {
      // Shaggy locks standing out down both sides of it.
      const X = CX + side * x;
      p.poly([[X - side * 2.6, y - 1.6], [X + side * n * 0.6, y + n], [X - side * 2.6, y + 2.6]], o);
      ice.push([Math.floor(X + side * n * 0.3), y + n - 1]);
    }
  for (let y = -3; y < 11; y += 3) for (const x of [13, 15, 17]) p.rect(x + (y % 2 ? 1 : 0), y, 1, 2, hi); // fur down its back
  p.ell(CX, sh - 4, 3.4, 4, d).ell(CX, sh - 1.4, 3.8, 2.4, o); // the back of its head
  for (const side of SIDES) slab(p, side, 3, sh - 4, 2, 1, o), slab(p, side, 4, sh - 5, 2, 1, o); // ears
  p.outline('#646887');
  for (const side of SIDES)
    ANTLER.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && p.px(side > 0 ? CX + 1 + (9 - i) : CX - 2 - (9 - i), sh - 19 + j, ch === 'i' ? '#c8b68c' : '#a38f69')));
  return p.pts(ice, frost);
}

export const BACKS: Partial<Record<PetKind, (p: Pix, s: Pose) => Pix>> = { cat, fox, redpanda, bunny, raccoon, frog, cerberus, xiuhcoatl, wendigo };
