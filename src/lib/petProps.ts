/** Little things the pets play with in their special moves: pixel drawings, like the pets themselves. */
type Pal = Record<string, string>;
type Cell = string | undefined;

/** Turn rows of characters (or a painted grid) into an SVG. Colors starting with var( follow the theme. */
function svg(cells: Cell[][]): string {
  const w = Math.max(...cells.map((r) => r.length));
  const by = new Map<string, string>();
  cells.forEach((row, y) => row.forEach((c, x) => c && by.set(c, (by.get(c) ?? '') + `M${x} ${y}h1v1h-1z`)));
  const paths = [...by].map(([c, d]) => `<path style="fill:${c}" d="${d}"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${cells.length}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
}
const rows = (list: string[], pal: Pal): Cell[][] => list.map((r) => [...r].map((c) => pal[c]));
export interface Drawing {
  w: number;
  h: number;
  svg: string;
}
const make = (cells: Cell[][]): Drawing => ({ w: Math.max(...cells.map((r) => r.length)), h: cells.length, svg: svg(cells) });
/** A blank grid to paint on. */
const grid = (w: number, h: number): Cell[][] => Array.from({ length: h }, () => Array<Cell>(w).fill(undefined));
const put = (g: Cell[][], x: number, y: number, c: Cell) => {
  if (g[y] && x >= 0 && x < g[y].length) g[y][x] = c;
};
const oval = (g: Cell[][], cx: number, cy: number, rx: number, ry: number, c: string) => {
  g.forEach((row, y) => row.forEach((_, x) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1 && put(g, x, y, c)));
};
/** Ring everything with a dark outline, like the pets have. */
const outline = (g: Cell[][], k: string) => {
  const was = g.map((r) => [...r]);
  was.forEach((row, y) => row.forEach((c, x) => !c && (was[y][x - 1] || was[y][x + 1] || was[y - 1]?.[x] || was[y + 1]?.[x]) && put(g, x, y, k)));
  return g;
};

const PAGE: Pal = { k: '#2b3440', w: '#fdfcf5', h: 'var(--sky)', l: '#aab4bf', r: '#e2504f', b: '#8a93a0' };
/** An assignment: a sheet of paper, headed in the theme's color. */
const page = make(rows(['kkkkkkkkk', 'khhhhhhhk', 'khhhhhhhk', 'kwwwwwwwk', 'kwlllllwk', 'kwwwwwwwk', 'kwllllwwk', 'kwwwwwwwk', 'kwlllllwk', 'kwwwwwwwk', 'kkkkkkkkk'], PAGE));
/** A due date: a page off a calendar. */
const calendar = make(rows(['.b..b..b..', 'kkkkkkkkkk', 'krrrrrrrrk', 'krrrrrrrrk', 'kwwwwwwwwk', 'kwllwllwwk', 'kwwwwwwwwk', 'kwllwrrwwk', 'kwwwwrrwwk', 'kwwwwwwwwk', 'kkkkkkkkkk'], PAGE));
const ball = make(rows(['..kkkk..', '.krrrrk.', 'krrwrrrk', 'krwrrrrk', 'krrrrrrk', 'krrrrrdk', '.krrddk.', '..kkkk..'], { k: '#5c1512', r: '#e84b43', w: '#ffd0c8', d: '#b5302c' }));
/** The ledge the cat pushes things off: a small wooden crate. */
const crate = make(rows(['kkkkkkkkkkkkkk', 'kooooooooooook', 'kkkkkkkkkkkkkk', '.kodoooooodok.', '.kodoooooodok.', '.kkkkkkkkkkkk.', '.kodoooooodok.', '.kodoooooodok.', '.kkkkkkkkkkkk.'], { k: '#3f2813', o: '#b88247', d: '#8f6030' }));
const box = make(
  rows(
    ['kk................kk', 'kookk..........kkook', '.kooookkkkkkkkoooook'.slice(0, 20), '..kkkkddddddddkkkkk.', '..kodddddddddddddok.', '..kooooooooooooooook'.slice(0, 19) + '.', '..koooooottooooooook'.slice(0, 19) + '.', '..koooooottooooooook'.slice(0, 19) + '.', '..kooooooooooooooook'.slice(0, 19) + '.', '..kooooooooooooooook'.slice(0, 19) + '.', '..kkkkkkkkkkkkkkkkk.'],
    { k: '#4a3018', o: '#cf9a5b', d: '#6e4826', t: '#ecd3a4' },
  ),
);
/** A mound of fresh snow for the fox to dive into. */
const snow = (() => {
  const g = grid(40, 13);
  oval(g, 20, 14, 17, 9, '#f4f8ff');
  oval(g, 12, 14, 9, 6, '#f4f8ff');
  oval(g, 29, 14, 9, 7, '#f4f8ff');
  oval(g, 22, 15.5, 15, 5, '#cfdcf2');
  for (const [x, y] of [[13, 8], [19, 6], [27, 8], [23, 7]]) put(g, x, y, '#ffffff');
  return make(outline(g, '#7f93b8'));
})();
const STONES = ['#9aa5b1', '#7f8b98', '#b4bcc6', '#8c9aa8'];
const stone = (g: Cell[][], x: number, y: number, i: number) => {
  oval(g, x, y, 3.5, 2.5, STONES[i % STONES.length]);
  put(g, Math.floor(x) - 1, Math.floor(y) - 1, '#eef1f5');
  put(g, Math.floor(x), Math.floor(y) - 1, '#d9dee5');
};
const pebble = (() => {
  const g = grid(9, 7);
  stone(g, 4.5, 3.5, 0);
  return make(outline(g, '#39424d'));
})();
/** The penguin's nest: a pile of `n` pebbles, wide at the bottom. */
function nest(n: number): Drawing {
  const g = grid(44, 20);
  let i = 0;
  for (let layer = 0; layer < 4 && i < n; layer++) {
    const room = 5 - layer;
    const inRow = Math.min(Math.floor(room), n - i);
    for (let j = 0; j < inRow; j++, i++) {
      // From the middle outwards, so it grows evenly.
      const off = Math.ceil(j / 2) * (j % 2 ? 1 : -1) * 6.4;
      stone(g, 22.5 + off + (layer % 2 ? 3.2 : 0), 16.5 - layer * 4, i);
    }
  }
  return make(outline(g, '#39424d'));
}
/** Bamboo for a study block: `n` of 8 joints still to eat. */
function bamboo(n: number): Drawing {
  const g = grid(17, 36);
  const stalk = (x: number, joints: number) => {
    for (let j = 0; j < joints; j++) {
      const top = 35 - (j + 1) * 4;
      for (let y = top; y < top + 4; y++) put(g, x, y, '#8fd05a'), put(g, x + 1, y, '#6fbf4a'), put(g, x + 2, y, '#4f9a35');
      for (let i = 0; i < 3; i++) put(g, x + i, top, '#3d7d29');
    }
    const t = 35 - joints * 4;
    if (joints > 1) {
      for (const [dx, dy] of [[3, 1], [4, 0], [5, 0], [6, 1], [3, 2], [4, 1]]) put(g, x + dx, t + dy + 1, '#8fdc63');
      for (const [dx, dy] of [[-1, 5], [-2, 4], [-3, 4], [-2, 5]]) put(g, x + dx, t + dy, '#a9e87c');
    }
  };
  stalk(3, Math.max(n - 2, n > 0 ? 1 : 0));
  stalk(8, n);
  return make(outline(g, '#234a17'));
}
/** The capybara's hot spring. Back: the far rim and the water. Front: the near rim, in front of whoever's in it. */
const POOL_W = 92;
function pool(front: boolean): Drawing {
  const g = grid(POOL_W, 15);
  if (!front) {
    oval(g, POOL_W / 2, 9, 43, 6.5, '#5d6b78');
    oval(g, POOL_W / 2, 9.5, 39.5, 5, '#7fd3e6');
    for (let x = 16; x < POOL_W - 16; x += 9) put(g, x, 7 + (x % 2), '#d2f4fb'), put(g, x + 1, 7 + (x % 2), '#d2f4fb');
  } else {
    // Water up to their tummies, then a row of rocks along the front edge.
    for (let x = 5; x < POOL_W - 5; x++) {
      const dip = Math.round(4.6 * Math.sqrt(Math.max(1 - ((x + 0.5 - POOL_W / 2) / 41.5) ** 2, 0)));
      for (let y = 8; y < 9 + dip; y++) put(g, x, y, y === 8 ? 'rgba(214,245,252,0.95)' : 'rgba(95,196,220,0.82)');
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (i / 13);
      oval(g, POOL_W / 2 - Math.cos(a) * 42, 9.6 + Math.sin(a) * 3.6, 4, 2, ['#8592a0', '#6c7987', '#9ba7b3'][i % 3]);
      put(g, Math.floor(POOL_W / 2 - Math.cos(a) * 42) - 1, Math.floor(8.6 + Math.sin(a) * 3.6), '#c5ced6');
    }
  }
  return make(g);
}
const yuzu = make(rows(['...gg..', '..kgkk.', '.kyyyyk', 'kywyyyk', 'kyyyyyk', '.kyyyk.', '..kkk..'], { k: '#8a5a10', y: '#ffc93d', w: '#fff3b8', g: '#4f9a35' }));

/** For the pets' reactions to each other: a marshmallow on a stick, a bubble, a stray lick of fox fire. */
const stick = (w: string, d: string, k: string) =>
  make(rows(['...........kkkk.', '..........kwwwwk', 'sssssssssskwwwdk', '..........kwwddk', '...........kkkk.'], { s: '#a8743c', w, d, k }));
const marshmallow = stick('#ffffff', '#e6e2ea', '#8f8a9c');
const toasted = stick('#e8b36a', '#a8642a', '#5c3413');
const bubble = make(rows(['..kkk..', '.k...k.', 'k.ww..k', 'k.w...k', 'k.....k', '.k...k.', '..kkk..'], { k: '#a5e6ff', w: '#ffffff' }));
const wisp = make(rows(['...b..', '..bb..', '.bbwb.', 'bbwwb.', 'bwwwwb', '.bwwb.', '..bb..'], { b: '#4fb8ff', w: '#c9f1ff' }));

/** The otter's clam, shut and open, and what was in it. */
const SHELL: Pal = { k: '#5a3a3f', p: '#e7b7a6', q: '#c98f82', i: '#fff3ea', g: '#f3d9d2', w: '#ffffff', W: '#dfe9f5' };
const clam = make(rows(['...kkkkk...', '.kkpqpqpkk.', 'kpqpqpqpqpk', 'kkkkkkkkkkk', 'kpqpqpqpqpk', '.kkpqpqpkk.', '...kkkkk...'], SHELL));
const clamopen = make(rows(['...kkkkk...', '.kkgigigkk.', 'kgigigigigk', 'kigigigigik', '.kkiiiiikk.', '..kkkkkkk..', '.kiiiiiiik.', 'kpqpqpqpqpk', '.kkpqpqpkk.', '...kkkkk...'], SHELL));
const pearl = make(rows(['.kkk.', 'kwwWk', 'kwWWk', 'kWWWk', '.kkk.'], { k: '#8fa0b8', w: '#ffffff', W: '#dbe6f4' }));
const splash = make(rows(['..k..', '.kbk.', 'kbwbk', 'kbbbk', '.kkk.'], { k: '#2f8fae', b: '#7fd3e6', w: '#ffffff' }));
/** The z's the baku nibbles off whoever's asleep. */
const zed = make(rows(['kkkkkkk', 'kwwwwwk', 'kkkkwwk', '.kkwwk.', 'kwwkkkk', 'kwwwwwk', 'kkkkkkk'], { k: '#4a3f7d', w: '#efe6ff' }));
/** Something overdue, as it looks at three in the morning. */
const nightmare = (() => {
  const g = grid(24, 22);
  oval(g, 12, 10, 8.5, 7, '#3b2a5c');
  for (const [x, y, r] of [[5, 15, 3], [10, 17, 3], [15, 17, 3], [19, 15, 3], [5, 6, 2.5], [19, 6, 2.5]]) oval(g, x, y, r, r, '#3b2a5c');
  oval(g, 10, 7, 4, 2.5, '#54407d');
  for (const [x, y] of [[7, 8], [8, 9], [9, 9], [8, 8], [16, 8], [15, 9], [14, 9], [15, 8]]) put(g, x, y, '#ff5a5a');
  for (const [x, y] of [[8, 13], [9, 12], [10, 13], [11, 12], [12, 13], [13, 12], [14, 13], [15, 12]]) put(g, x, y, '#f4ecff');
  return make(outline(g, '#17102b'));
})();

/** A moon for the bakunawa to swallow… and the one it gives back, in the theme's own color. */
const moonIn = (w: string, d: string, k: string) => {
  const g = grid(15, 15);
  oval(g, 7.5, 7.5, 6.5, 6.5, d);
  oval(g, 6.6, 6.8, 5.4, 5.5, w);
  for (const [x, y] of [[5, 4], [9, 6], [8, 6], [9, 7], [4, 8], [5, 9], [8, 10]]) put(g, x, y, d);
  return make(outline(g, k));
};
const moon = moonIn('#fff6d0', '#e8d28e', '#6b5a2c');
const newmoon = moonIn('color-mix(in srgb, var(--sky) 45%, #ffffff)', 'var(--sky)', '#2b3440');
/** The xiuhcoatl's sun, with its rays at two lengths. */
const sunWith = (long: boolean) => {
  const g = grid(23, 23);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (long ? 0 : Math.PI / 8);
    for (let r = 7; r < (i % 2 === 0 ? 11 : 10); r += 0.5) put(g, Math.floor(11.5 + Math.cos(a) * r), Math.floor(11.5 + Math.sin(a) * r), r > 9 ? '#e0503c' : '#ff8a2b');
  }
  oval(g, 11.5, 11.5, 6.4, 6.4, '#ff8a2b');
  oval(g, 11.5, 11.5, 5.2, 5.2, '#ffc23d');
  oval(g, 10.8, 10.6, 3, 3, '#fff3c4');
  return make(g);
};
const sun = sunWith(true);
const sun2 = sunWith(false);
/** A thundercloud. */
const cloud = (() => {
  const g = grid(30, 14);
  for (const [x, y, r] of [[7, 9, 4.5], [13, 6, 5.5], [20, 7, 5], [24, 10, 3.8], [15, 10, 5]]) oval(g, x, y, r, Math.min(r, 13 - y), '#6d7aa6');
  for (const [x, y, r] of [[7, 8, 3], [12, 5, 3.6], [19, 6, 3]]) oval(g, x, y, r, r * 0.7, '#97a5d0');
  return make(outline(g, '#2a3154'));
})();
const flake = make(rows(['...w...', '.w.w.w.', '..wbw..', 'wwbwbww', '..wbw..', '.w.w.w.', '...w...'], { w: '#ffffff', b: '#8fd6f2' }));
/** Today's plan, frozen solid. */
const icepage = (() => {
  const g = grid(17, 17);
  for (let y = 1; y < 16; y++) for (let x = 1; x < 16; x++) if (!((x < 3 || x > 13) && (y < 3 || y > 14))) put(g, x, y, (x + y) % 9 < 2 ? '#e9fbff' : '#a9e1f5');
  rows(['rrrrrrrrr', 'rrrrrrrrr', 'wwwwwwwww', 'wllwllwww', 'wwwwwwwww', 'wllwrrwww', 'wwwwrrwww', 'wwwwwwwww', 'wwwwwwwww'], { r: '#b98fae', w: '#d5f1fb', l: '#8fb6cc' }).forEach((row, y) => row.forEach((c, x) => put(g, x + 4, y + 4, c)));
  for (const [x, y] of [[3, 3], [4, 2], [3, 4], [5, 2], [12, 13], [13, 12]]) put(g, x, y, '#ffffff');
  return make(outline(g, '#3f7f9c'));
})();
/** For making a racket with. */
const pot = make(rows(['.kkkkkkkkk.', 'kaaaaaaaaak', 'kwaaaaaaadk', 'kwaaaaaaadk', 'kaaaaaaaddk', '.kaaaaaddk.', '..kkkkkkk..'], { k: '#2f3843', a: '#a7b2bf', w: '#eef2f6', d: '#76828f' }));
const spoon = make(rows(['.kk........', 'kookkkkkkk.', 'koooooooook', 'kookkkkkkk.', '.kk........'], { k: '#4a3018', o: '#cf9a5b' }));

/** A bolt of lightning, `w` by `h` px, from the middle of the top to the middle of the bottom. Never the same twice. */
export function boltSvg(w: number, h: number): string {
  const cells = { hot: '', glow: '' };
  const [W, H] = [Math.ceil(w / 2), Math.ceil(h / 2)];
  const n = Math.max(Math.round(H / 10), 3);
  // (Uneven jogs, or it looks like a spring.)
  const cuts = Array.from({ length: n }, () => 0.5 + Math.random());
  const all = cuts.reduce((a, b) => a + b, 0);
  let gone = 0;
  let [x, y] = [W / 2, 0];
  for (let i = 1; i <= n; i++) {
    const tx = i === n ? W / 2 : W / 2 + (i % 2 ? 1 : -1) * (0.08 + Math.random() * 0.34) * W;
    const ty = (H * (gone += cuts[i - 1])) / all;
    const steps = Math.ceil(Math.max(Math.abs(tx - x), Math.abs(ty - y)));
    for (let j = 0; j < steps; j++) {
      const [px, py] = [Math.round(x + ((tx - x) * j) / steps), Math.round(y + ((ty - y) * j) / steps)];
      cells.glow += `M${px - 1} ${py}h3v1h-3z`;
      cells.hot += `M${px} ${py}h1v1h-1z`;
    }
    [x, y] = [tx, ty];
  }
  return `<svg viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><path fill="#ffe14d" d="${cells.glow}"/><path fill="#ffffff" d="${cells.hot}"/></svg>`;
}

const STILL = { moon, newmoon, sun, sun2, cloud, flake, icepage, pot, spoon, page, calendar, ball, crate, box, snow, pebble, yuzu, marshmallow, toasted, bubble, wisp, clam, clamopen, pearl, splash, zed, nightmare };
export type PropName = keyof typeof STILL | `nest${number}` | `bamboo${number}` | 'poolback' | 'poolfront';
const cache = new Map<string, Drawing>();
export function drawing(name: PropName): Drawing {
  if (name in STILL) return STILL[name as keyof typeof STILL];
  let d = cache.get(name);
  if (!d) {
    const n = parseInt(name.replace(/\D/g, ''), 10);
    d = name === 'poolback' ? pool(false) : name === 'poolfront' ? pool(true) : name.startsWith('nest') ? nest(n) : bamboo(n);
    cache.set(name, d);
  }
  return d;
}
