/**
 * Fire, embers, smoke and ash, let loose in the air. Once a flame has left a pet it's on its own: it shoots
 * out, slows down, hangs about where it got to and burns out there, whichever way the pet goes next. So a
 * dragon flying along leaves its fire behind it, and one hovering in place builds up a great cloud of it.
 *
 * They're all drawn on one canvas over the pets (there only while something's burning), in blocks as big as
 * the pets' own pixels. Heights are up from the bottom of the window.
 */
interface Bit {
  kind: 'flame' | 'ember' | 'smoke' | 'ash';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number; // s (below 0: ash that hasn't come loose yet)
  life: number;
  size: number;
  color: string;
  /** Ash: how fast it ends up falling, and where it is in its fluttering. */
  fall: number;
  sway: number;
}
let bits: Bit[] = [];
let canvas: HTMLCanvasElement | null = null;

const PX = 2;
const MOST = 700;
const FLAME = ['#d8402a', '#ff7a2b', '#ffc23d', '#fff3c4'];
const ASH = ['#4a4443', '#6b6462', '#8d8683', '#b3aca8'];
/** How quickly the air stops a flame: after a moment it has gone its speed / DRAG px, and stays there. */
const DRAG = 7;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const smooth = (u: number) => {
  const v = Math.min(Math.max(u, 0), 1);
  return v * v * (3 - 2 * v);
};
function add(b: Partial<Bit> & Pick<Bit, 'kind' | 'x' | 'y' | 'life' | 'size'>) {
  if (bits.length < MOST) bits.push({ vx: 0, vy: 0, age: 0, color: '', fall: 0, sway: rand(0, 6), ...b });
}

/** Where a stream of fire is coming from, and when it was last there. */
export interface Nozzle {
  x: number;
  y: number;
  at: number;
  owed: number;
}
/**
 * Breathes fire for one frame from a mouth at (x, y), at `angle` (radians, up is positive; mirrored for `dir` -1).
 * `reach`: how far it gets (px). `vx`: how fast the mouth itself is going: it lends the fire a little of that, no more.
 * Pass back what it returns next frame, so that a fast mouth leaves no gaps.
 */
export function breatheFire(was: Nozzle | null, now: number, x: number, y: number, dir: 1 | -1, angle: number, reach: number, size = 1, vx = 0): Nozzle {
  const last = was && now - was.at < 130 ? was : null;
  const dt = last ? (now - last.at) / 1000 : 1 / 60;
  let owed = (last?.owed ?? 0) + dt * 105;
  for (const n = Math.floor(owed); owed >= 1; owed--) {
    const u = Math.min(owed / Math.max(n, 1), 1); // how long ago in this frame it came out
    const a = angle + (Math.random() - Math.random()) * 0.24;
    const v = reach * DRAG * rand(0.3, 1.05);
    add({
      kind: 'flame',
      x: x + ((last?.x ?? x) - x) * u,
      y: y + ((last?.y ?? y) - y) * u,
      vx: dir * Math.cos(a) * v + vx * 0.4,
      vy: Math.sin(a) * v,
      age: dt * u * 0.5,
      life: rand(0.55, 1.1),
      size: size * rand(4.5, 10),
    });
    if (Math.random() < 0.09) ember(x, y, { vx: dir * Math.cos(a) * v * 0.5, vy: Math.sin(a) * v * 0.5 + 30, life: 1.3 });
  }
  return { x, y, at: now, owed };
}
/** One glowing speck, at (x, y). */
export function ember(x: number, y: number, { vx = rand(-8, 8), vy = rand(-16, 4), life = rand(0.8, 1.4), colors = ['#ff8a3d', '#ffd166', '#e2504f'] }: { vx?: number; vy?: number; life?: number; colors?: string[] } = {}) {
  add({ kind: 'ember', x, y, vx, vy, life, size: pick([2, 4, 4]), color: pick(colors) });
}
/** A puff of smoke. */
export function smoke(x: number, y: number) {
  add({ kind: 'smoke', x, y, vx: rand(-14, 14), vy: rand(16, 34), life: rand(0.8, 1.4), size: rand(4, 7), color: pick(['#8d949d', '#aab1b9']) });
}
/** Something round at (x, y) going up in flames: `n` of them, licking up from all over it. `burst`: flying out from it as it catches. */
export function blaze(x: number, y: number, r: number, n: number, burst = 0) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const d = r * Math.sqrt(Math.random());
    add({
      kind: 'flame',
      x: x + Math.cos(a) * d,
      y: y + Math.sin(a) * d,
      vx: Math.cos(a) * burst * DRAG * rand(0.5, 1) + rand(-20, 20),
      vy: Math.sin(a) * burst * DRAG * rand(0.5, 1) + rand(60, 260),
      life: rand(0.45, 0.85),
      size: rand(0.28, 0.5) * r,
    });
  }
  if (Math.random() < n * 0.12) ember(x + rand(-r, r), y + r * 0.4, { vx: rand(-40, 40), vy: rand(40, 120), life: rand(0.9, 1.6) });
}
/** …and what's left of it: a ball of ash that crumbles from the top down, scatters on the air, and settles on the ground. */
export function crumble(x: number, y: number, r: number) {
  const cell = PX * 2;
  for (let dy = -r; dy <= r; dy += cell)
    for (let dx = -r; dx <= r; dx += cell) {
      if (Math.hypot(dx, dy) > r) continue;
      add({
        kind: 'ash',
        x: x + dx,
        y: y + dy,
        vx: (dx / r) * 90 + rand(-150, 150),
        vy: (dy / r) * 40 + rand(0, 110),
        age: -(((r - dy) / (2 * r)) * 0.55 + rand(0, 0.2)),
        life: rand(3.6, 6.4),
        size: cell,
        color: pick(ASH),
        fall: rand(26, 62),
      });
    }
}
/** Puts it all out (the window it was in front of has gone). */
export function douse() {
  bits = [];
  canvas?.remove();
  canvas = null;
}

/** A round of blocks. */
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  if (r < PX / 2) return;
  const [cx, cy] = [Math.round(x / PX) * PX, Math.round(y / PX) * PX];
  for (let j = -Math.floor(r / PX); j <= r / PX; j++) {
    const half = Math.round(Math.sqrt(Math.max(r * r - (j * PX) ** 2, 0)) / PX) * PX;
    g.fillRect(cx - half, cy + j * PX, Math.max(half * 2, PX), PX);
  }
}
/** Every frame: moves it all along by `dt` s and draws it. */
export function tickFire(wrap: HTMLElement | null, dt: number) {
  if (!wrap || !bits.length) {
    if (canvas) douse();
    return;
  }
  for (const b of bits) {
    b.age += dt;
    if (b.age < 0) continue;
    if (b.kind === 'ash') {
      if (b.y <= PX) continue; // come to rest
      const k = Math.exp(-1.7 * dt);
      b.vx *= k;
      b.vy = -b.fall + (b.vy + b.fall) * k;
      b.x += (b.vx + Math.sin(b.age * 2.6 + b.sway) * 16) * dt;
      b.y = Math.max(b.y + b.vy * dt, PX);
    } else {
      const k = Math.exp(-(b.kind === 'flame' ? DRAG : 2.2) * dt);
      const rise = b.kind === 'flame' ? 20 : b.kind === 'smoke' ? 16 : 0; // (hot air goes up)
      // Exactly as far as it would get with the air slowing it down all through the frame, however long that was.
      const far = (1 - k) / (b.kind === 'flame' ? DRAG : 2.2);
      b.x += b.vx * far;
      b.y = Math.max(b.y + b.vy * far + rise * dt, b.size * 0.4);
      b.vx *= k;
      b.vy *= k;
    }
  }
  bits = bits.filter((b) => b.age < b.life);
  if (!canvas?.isConnected) {
    canvas = document.createElement('canvas');
    canvas.className = 'pet-fire';
    wrap.appendChild(canvas);
  }
  const [w, h] = [window.innerWidth, window.innerHeight];
  if (canvas.width !== w || canvas.height !== h) (canvas.width = w), (canvas.height = h);
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  const each = (kind: Bit['kind'], draw: (b: Bit, u: number) => void) => bits.forEach((b) => b.kind === kind && draw(b, Math.max(b.age, 0) / b.life));
  each('smoke', (b, u) => {
    g.globalAlpha = 0.5 * (1 - u);
    g.fillStyle = b.color;
    disc(g, b.x, h - b.y, b.size * (0.6 + u));
  });
  g.globalAlpha = 1;
  // Flames in layers, so they run together into one fire: red outside, white hot in the middle, the young ones hottest.
  [1, 0.74, 0.5, 0.3].forEach((part, i) => {
    g.fillStyle = FLAME[i];
    each('flame', (b, u) => {
      if (u >= [1, 0.86, 0.6, 0.28][i]) return;
      const size = b.size * part * (0.3 + 0.7 * smooth(u / 0.35)) * (1 - smooth((u - 0.45) / 0.55)) * (1 + 0.14 * Math.sin(b.age * 24 + b.sway));
      disc(g, b.x, h - b.y, size);
      // Licking upward, more and more as it slows down.
      const lick = size * 0.95 * smooth(u / 0.4);
      const lean = Math.sin(b.age * 13 + b.sway) * size * 0.35;
      disc(g, b.x + lean * 0.5, h - b.y - lick, size * 0.62);
      disc(g, b.x + lean, h - b.y - lick * 1.75, size * 0.3);
    });
  });
  const speck = (b: Bit, size: number) => g.fillRect(Math.round(b.x / PX) * PX, h - Math.round(b.y / PX) * PX - size, size, size);
  each('ember', (b, u) => {
    g.globalAlpha = Math.min((1 - u) / 0.5, 1);
    g.fillStyle = b.color;
    speck(b, u > 0.6 ? PX : b.size);
  });
  each('ash', (b, u) => {
    // Still glowing where it breaks off; then grey.
    g.globalAlpha = Math.min((1 - u) / 0.35, 1);
    g.fillStyle = b.age > -0.12 && b.age < 0.28 && b.sway < 3.4 ? FLAME[b.sway < 1.6 ? 2 : 1] : b.age < 0 ? ASH[b.sway < 3 ? 0 : 1] : b.color;
    speck(b, u > 0.55 && b.sway < 4 ? PX : b.size);
  });
  g.globalAlpha = 1;
}
/** How much is in the air, and where (for tests). */
export const burning = () => bits.map(({ kind, x, y, age }) => ({ kind, x, y, age }));
