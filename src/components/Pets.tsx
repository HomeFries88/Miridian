import { useEffect, useLayoutEffect, useRef } from 'react';
import { actions, getState, useStore } from '../store';
import { hhmmToMin, nowMinutes } from '../lib/dates';
import { segDone } from '../lib/scheduler';
import { FIRST_TAILS, dueNow, mealsOn, onMoment, pebbles, sizeFor, studyLeft, tailsFor } from '../lib/moments';
import { ACTS, GROWS, HABITS, SHRINKS, WORDS, drawing, spurts, type Frame, type PropAt, type Stage } from '../lib/petActs';
import { boltSvg, type PropName } from '../lib/petProps';
import { popoutOpen } from '../lib/popout';
import { NEAR, NIBBLE, REACTS, type Power, type ReactStage, type Reaction } from '../lib/petReacts';
import { DOT_ACTS, NEVER_MIND, calledOff, catchDots, dropDots, keepDots, readyDots, tooLate, type DotRef, type DotStage } from '../lib/petDots';
import { breatheFire, douse, ember, smoke, tickFire, type Nozzle } from '../lib/petFire';
import { jump, type Trip } from '../lib/petJumps';
import { ART_H, ART_W, BREATH_W, DRAGON_MOUTH, DUCKLING_H, DUCKLING_W, FLAME_COUNT, FLAME_H, FLAME_W, GAITS, GUST_H, GUST_W, PETS, buildOf, highAt, POOF_COUNT, RUN_FRAMES, SETTLES, ducklingSvg, flameSvg, glideMouth, gustSvg, headTop, petSvg, poofSvg, poseHeight, poseKey, longer, runFrame, runHeight, walkStep, type Gait, type PetInfo, type PetKind, type Pose } from '../lib/petArt';
import type { AppState } from '../store';
import { outfitOf } from '../lib/seasons';

/*
 * Little pixel creatures that live along the bottom of the screen. Each gets around its own
 * way (walking, hopping, waddling or flying) and they form a little ecosystem:
 *  - they notice each other: say hi when they meet, sometimes play tag, wander over to sit
 *    by a friend (everyone likes the capybara), and the bird perches on friends' heads;
 *  - when they run (zoomies, tag) each has its own gait: see GAITS in petArt;
 *  - they keep to the clock: the owl and the kitsune come out at night and sleep by day,
 *    day creatures doze at night, the bird sings in the morning, the kitsune glows after dark;
 *  - some jump up onto the tops of windows to sit, stroll along or nap there, and the fliers
 *    land on them; if a window scrolls away or a dialog opens, they hop back down;
 *  - the kitsune has powers: it conjures rings of blue fox fire, and slips into the shape of a
 *    random other creature for a few seconds (moving like it too) before turning back;
 *  - the dragon's chest glows and it breathes fire: it climbs, dives, sprays the ground in a low
 *    pass that leaves it burning, and pulls back up. Its wings whip up wind as it takes off and lands;
 *  - others have their own habits: the phoenix burns up and is reborn from its ashes, the ghost
 *    fades in and out and spooks whoever it meets, the unicorn's horn glows, the cerberus pup's
 *    heads bark in turn (or it splits into three wolves for a few seconds), the raccoon finds snacks, the panda munches bamboo and rolls, the
 *    axolotl blows bubbles, and two ducklings follow the duck;
 *    the otter juggles a pebble on its back, the bat calls out in the dark, the baku nibbles the z's off whoever's
 *    asleep, and the mimic poses as a treasure chest until somebody looks inside;
 *    the bakunawa swallows the moon (until somebody makes a fuss), the raiju calls down lightning, the xiuhcoatl blazes
 *    like a little sun, and the wendigo stalks about, as tall as what it's eaten today has made it (see HABITS in petActs);
 *  - each has a special move, set off by one thing you do in Miridian (see moments and petActs): the
 *    dog fetches when you finish an assignment, the frog eats what you delete, and so on;
 *  - they gather into a pile to nap through your plan's breaks (in a hot spring, if the capybara's out), celebrate when you check off
 *    work, say hi when you click them, and pop into each window you switch to in a poof.
 * One animation loop moves them, writing straight to the DOM (no React render per frame).
 */

const SCALE = 2;
const W = ART_W * SCALE;
const H = ART_H * SCALE;
const DEFAULT_PETS: PetKind[] = ['cat'];
/** Where the perched bird's feet are, from the left of its sprite. */
const BIRD_FEET = 16.5 * SCALE;

type Mode =
  | 'walk'
  | 'idle'
  | 'sleep'
  | 'happy'
  | 'greet'
  | 'play'
  | 'zoom'
  | 'spawn'
  | 'chase' // playing tag: running after its friend
  | 'flee' // …and the one being chased
  | 'visit' // going over to sit by a friend
  | 'perch' // the bird, on a friend's head
  | 'gather' // heading to the nap pile on a break
  | 'climb' // walking over to a window to jump up onto it
  | 'leap' // in the air, jumping up onto a window or back down
  | 'land' // a flier heading for the top of a window
  | 'cast' // showing off: fox fire, dragon fire, a glowing horn, bubbles, three barks, a boo
  | 'swoop' // dragon: a low pass, spraying fire on the ground
  | 'munch' // raccoon, panda: sitting with a snack; otter: on its back, juggling
  | 'roll' // panda: a slow roll
  | 'act' // its special move (see petActs)
  | 'rebirth'; // phoenix: lands, burns to ash, and rises again
interface Pet {
  kind: PetKind;
  info: PetInfo;
  seed: number; // so they don't all blink and wag in step
  x: number;
  y: number; // height above the ground, px
  dir: 1 | -1;
  mode: Mode;
  until: number; // ms (performance.now) when this mode ends
  t: number; // seconds in this mode
  dist: number; // px travelled (drives the steps)
  alt: number; // fliers: the height they cruise at
  stride: number; // running: the frame of the stride it was last on
  phase: number; // hoppers: where they are in a hop
  napOnBreak: boolean; // asleep because the plan is on a break
  /** Falling asleep: how long it's been sitting there getting drowsy (s), and how far it has lain down (0 sitting, 1 asleep). */
  drowse: number;
  down: number;
  tired: boolean; // sitting down to get its breath back; a nap comes next
  lungs: number; // where it is in a breath (radians)
  /** On foot: dropping to the ground after a hop was cut short; how fast it was rising last frame (px/s). */
  falling: boolean;
  rise: number;
  glow: number; // kitsune after dark: how far it has drifted up (0–1)
  blinkAt: number;
  earAt: number;
  snapUntil: number; // frog: tongue out
  hop: number; // which hop of a bouncy mode we're on (they twirl between hops)
  arriveAt: number; // pop in (in a poof) at this time: on arrival, and after switching windows
  hidden: boolean;
  target?: Pet; // who it's with: chasing, fleeing, visiting, perched on, or just said hi to
  lead: boolean; // started the hello (decides what they do next)
  then: 'tag' | 'sit';
  goal: number; // gather: where in the pile it's heading
  socialAt: number; // won't start another hello before this
  pose: Pose['pose'];
  /** The window it's sitting on (null: the ground). Ground creatures stand at `base`, fliers fly. */
  ledge: Element | null;
  base: number;
  /** climb / land: the window it's heading for. */
  goalLedge: Element | null;
  /** leap: from and to (x, height above the bottom of the screen), and the window it's going to. */
  leap: (Trip & { to: Element | null }) | null;
  /** Kitsune powers. `as`: the creature it's disguised as right now. */
  as: PetKind | null;
  /** Shapeshifting: what into, when the picture swaps (mid-poof), and when it swaps back. */
  shift: { to: PetKind; at: number; back: number; poofedBack: boolean } | null;
  fireAt: number; // fox fire: when it was conjured (0: none)
  flames: HTMLElement[];
  powerAt: number; // next show of power
  ashAt: number; // phoenix: when it touched down to be reborn (0: not yet)
  burst: number; // …and how many bursts of flame there have been
  /** Cerberus, split into three wolves: when, until when, and the other two. */
  split: { at: number; end: number; merging: boolean; howl: boolean; twins: { el: HTMLElement; side: 1 | -1; x: number; dist: number; dir: 1 | -1; frame: string }[] } | null;
  /** Dragon: off the ground (or its window)? And how high the thing it last stood on is. */
  aloft: boolean;
  stood: number;
  /** land: it has climbed clear of the window's top edge, so it can come down onto it. */
  above: boolean;
  /** Fliers: sitting on something; when it started getting ready to take off (0: it isn't); when it last touched down. */
  grounded: boolean;
  launch: number;
  touchAt: number;
  /** Fliers: how fast it's rising (px/s), where it is in a wingbeat (counts up by 1 a beat), how hard it's working to climb (0–1), and how far it's leaning back. */
  vy: number;
  beat: number;
  effort: number;
  tilt: number;
  breath: boolean; // breathing fire this very moment
  nozzle: Nozzle | null; // …and where from (see petFire)
  neck: number; // how far its neck is stretched out to breathe fire in a swoop (0–1)
  /** …and its swoop: where it starts and ends (x), its height at the start and top, and where it last set alight. */
  swoop: { x0: number; x1: number; y0: number; top: number; burnt: number; pulledUp: boolean } | null;
  fusedAt: number; // cerberus: when the three last became one again
  barks: number; // cerberus: how many heads have barked
  calls: number; // bat: how many times it has called out
  sprungAt: number; // mimic: when somebody looked inside (0: nobody has)
  hushUntil: number; // the z's over its head have been eaten, until this time
  kids: { el: HTMLElement; x: number; dist: number; dir: 1 | -1; frame: string; born: number }[]; // the duck's ducklings
  /** Its moment has come: start its special move as soon as it's free (until this time, ms). */
  cue: { n: number; until: number; dots?: DotRef[] | null; /** The assignments it's about. */ ids?: string[] } | null;
  /** When it found out that what it was after is gone: it has a puzzled look round. */
  lostAt: number;
  /** The special move it's in the middle of. */
  act: { at: number; n: number; mem: Record<string, number>; props: Map<string, { el: HTMLElement; name: PropName }>; dots?: DotRef[] | null; ids?: string[]; habit?: boolean; react?: { how: Reaction; power: Power; from: Pet; x: number | null } } | null;
  reactAt: number; // won't react to anyone else's powers before this
  starredAt: number; // last time it got the stage (so they take turns)
  prey: { el: HTMLElement; x: number; y?: number } | null; // dragon: the assignment it's about to burn up
  brood: number; // duck: extra ducklings in tow…
  broodUntil: number; // …until this time
  fresh: boolean; // phoenix: reborn for something overdue you finished
  /** Wendigo: how much it has grown (see Pose.tall), what from and to, and since when (null: it's only just come out). */
  tall: number;
  big: number; // …(see buildOf)
  size: number;
  grow: { from: number; to: number; at: number } | null;
  stance: { pose: Pose['pose']; high: number; k: number }; // …and the last way it stood, so it gets up and sits down smoothly
  hover: number; // disguised as a flier: how far off the ground it flutters
  frame?: string;
  el?: HTMLDivElement | null;
  sprite?: HTMLDivElement | null;
  bubble?: HTMLSpanElement | null;
  bubbleUntil: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const CHEERS = ['nice!', 'yay!', 'great job!', 'woo!', 'you did it!', '★'];
const EMOTES = ['♪', '♥', '✦', '♪♪', '~', ':3'];
const HELLOS = ['hi!', '♪', '*poof*', 'ta-da!'];
const TAIL = [0, 1, 2, 1];
/** Falling asleep (s): how long it sits there with its eyes closing first (with a yawn in the middle), then how long it takes to lie down, and to get back up. */
const DROWSY = 2;
const YAWN = [0.75, 1.35];
const LIE = 0.55;
const RISE_UP = 0.34;
/** A pet on foot whose hop is cut short falls the rest of the way (px/s²). */
const GRAVITY = 1150;
/** Fox fire: how many flames, how long they circle, and how long they take to fly off (s). */
const FIRES = 5;
const FIRE_CIRCLE = 2.8;
const FIRE_OFF = 0.7;
/** Shapeshifting: ms from the start of the poof to the swap (when the cloud is biggest). */
const SWAP = 140;
/** Phoenix, from touching down (s): it blazes, burns to ash, a chick peeks out, it rises. */
const ASH = 1.1;
const PEEK = 2.8;
const RISE = 4;
/** Dragon: how long its chest glows before the fire comes, and how long it breathes it (s). */
const INHALE = 0.8;
const FIRE = 1.8;
/** Dragon, swooping (s): it climbs, dives, sprays the ground, and pulls up. LOW: how low the pass is (px). */
const CLIMB = 0.9;
const DIVE = 0.8;
const SPRAY = 1.7;
const PULL = 1;
const SWOOP = CLIMB + DIVE + SPRAY + PULL;
const LOW = 38;
/** …how long before it levels out it opens its mouth, and how much further its fire reaches then. */
const EARLY = 0.42;
const STRETCH = 1.25;
/** Dragon: how much bigger it is than everyone else, how far its fire reaches (px), and how big the flames are. */
const DRAGON = 1.5;
const FIRE_REACH = BREATH_W * SCALE * 1.7;
const FIRE_SIZE = 1.6;
/** How steeply it points its neck, and so its fire, at the ground in a swoop (px down per px across). */
const AT_GROUND = 0.5;
const smooth = (u: number) => {
  const v = Math.min(Math.max(u, 0), 1);
  return v * v * (3 - 2 * v);
};
/** How far along a swoop is, across (0–1), `t` seconds in. */
function swoopAcross(t: number): number {
  if (t < CLIMB) return 0.1 * (t / CLIMB) ** 2;
  if (t < CLIMB + DIVE) return 0.1 + (0.24 * (t - CLIMB)) / DIVE;
  if (t < CLIMB + DIVE + SPRAY) return 0.34 + (0.47 * (t - CLIMB - DIVE)) / SPRAY;
  const u = Math.min((t - CLIMB - DIVE - SPRAY) / PULL, 1);
  return 0.81 + 0.19 * (1.5 * u - 0.5 * u * u);
}
/** Panda: one turn of its roll (s). */
const TURN = 1.4;
/** When each creature next shows off its habit (ms). */
const nextShow = (kind: PetKind) =>
  // The biggest shows are rare on their own, so they mean something when you set them off.
  kind === 'phoenix' ? rand(240_000, 420_000) : kind === 'dragon' || kind === 'cerberus' ? rand(40_000, 80_000) : HABITS[kind] ? rand(28_000, 50_000) : rand(15_000, 30_000);
/** Cerberus, split up: how long the other two take to run out, and to run back in (s). */
const RUN = 0.8;
const PASTELS = ['#ff9ecb', '#b69bff', '#8ed4ff', '#ffd166'];
const DUCKLINGS = 2;
const RUNNING: Mode[] = ['zoom', 'chase', 'flee'];
/** Too worked up to drop straight off to sleep after these. */
/** Back on the ground. */
const LANDED: Partial<Record<PetKind, string[]>> = {
  cat: ['mrp', '…', 'nailed it'],
  fox: ['hup!', '♪'],
  raccoon: ['wheee', 'oof'],
  redpanda: ['phew', 'ta-da!'],
  frog: ['boing!', 'plop'],
  kitsune: ['♪', '~'],
  raiju: ['*zap*', 'hup!'],
  xiuhcoatl: ['tss!', '~'],
  wendigo: ['hhh…', '…'],
};
const LIVELY: Mode[] = [...RUNNING, 'happy', 'play', 'greet', 'cast', 'roll', 'spawn'];
/** Special moves that go on and off in the background, so they don't hold up anyone else's. */
const LONG: PetKind[] = ['panda', 'owl'];
/** Fliers that leave their window to do their special move. */
const fliesIn: PetKind[] = ['owl', 'bird', 'ghost', 'bat', 'bakunawa'];
/** Powers you can hear: they carry up to the windows and back down. */
const LOUD: Power[] = ['howl', 'thunder', 'moon'];
/** The last day the little bird sang its morning song (this browser). Pass a day to set it. */
const BIRD_KEY = 'eisen.birdDay';
let birdSang = '';
function birdDay(set?: string): string {
  if (set) birdSang = set;
  try {
    if (set) localStorage.setItem(BIRD_KEY, set);
    return localStorage.getItem(BIRD_KEY) ?? birdSang;
  } catch {
    return birdSang; // storage blocked
  }
}

/** How many assignments the wendigo has eaten today… */
const mealsNow = (s: AppState) => mealsOn(s.settings.petMeals, s.assignments, s.today);
/** …and how many it had eaten on some day before that, if it hasn't shrunk back since (on this browser). */
const THIN_KEY = 'eisen.wendigoThin';
let thin = '';
const oldMeals = (s: AppState) => {
  const day = s.settings.petMeals?.day;
  let was = thin;
  try {
    was = localStorage.getItem(THIN_KEY) ?? thin;
  } catch {
    // storage blocked
  }
  return !day || day >= s.today || day <= was ? 0 : mealsOn(s.settings.petMeals, s.assignments, day);
};
/** It has shrunk back: everything before today is forgotten. */
function digested(s: AppState) {
  const day = s.settings.petMeals?.day ?? '';
  if (day >= s.today || day <= thin) return;
  thin = day;
  try {
    localStorage.setItem(THIN_KEY, day);
  } catch {
    // storage blocked
  }
}

// ── The clock ──
const isNight = (h: number) => h >= 19 || h < 6;
const isMorning = (h: number) => h >= 6 && h < 10;
/** Should this creature be dozing at this hour? */
function drowsy(info: PetInfo, h: number): boolean {
  if (info.awake === 'night') return h >= 8 && h < 18;
  if (info.awake === 'day') return h >= 22 || h < 6;
  return h >= 23 || h < 5;
}

/** How much work is checked off: finished assignments + ticked tasks in today's plan. */
function doneCount(s: AppState): number {
  let n = s.assignments.filter((a) => a.completed).length;
  for (const b of s.plan?.blocks ?? []) if (b.kind === 'study') n += b.segments.filter((x) => segDone(b, x)).length;
  return n;
}

/** Is today's plan on a break right now? */
function onBreak(): boolean {
  const s = getState();
  if (!s.plan || s.plan.date !== s.today) return false;
  const now = nowMinutes();
  return s.plan.blocks.some((b) => b.kind === 'break' && hhmmToMin(b.start) <= now && now < hhmmToMin(b.end));
}

/** A prop at (x, height y), its bottom middle there. Makes the element if it isn't there yet. */
function place(wrap: HTMLElement | null, had: { el: HTMLElement; name: PropName } | undefined, name: PropName, x: number, y: number, at: PropAt = {}) {
  if (!wrap) return had;
  const d = drawing(name);
  const prop = had ?? { el: document.createElement('div'), name: '' as PropName };
  if (!had) wrap.appendChild(prop.el);
  if (prop.name !== name) {
    prop.name = name;
    prop.el.className = 'pet-prop';
    prop.el.innerHTML = d.svg;
    prop.el.style.width = `${d.w * SCALE}px`;
    prop.el.style.height = `${d.h * SCALE}px`;
  }
  prop.el.classList.toggle('behind', !!at.behind);
  prop.el.style.opacity = `${at.opacity ?? 1}`;
  prop.el.style.transform = `translate(${Math.round(x - (d.w * SCALE) / 2)}px, ${-Math.round(y)}px) rotate(${(at.rot ?? 0).toFixed(1)}deg) scale(${(at.sx ?? 1).toFixed(2)}, ${(at.sy ?? 1).toFixed(2)})`;
  return prop;
}
/** Sweep up after a special move. */
function endAct(p: Pet) {
  for (const { el } of p.act?.props.values() ?? []) el.remove();
  dropDots(p.act?.dots);
  p.act = null;
  p.prey?.el.remove();
  p.prey = null;
}
/** Its moment has passed (or there's a newer one). */
function endCue(p: Pet) {
  dropDots(p.cue?.dots);
  p.cue = null;
}
/** The dragon's fire reached it: it flares up and is gone. */
function char(wrap: HTMLElement | null, p: Pet) {
  const q = p.prey;
  if (!q) return;
  p.prey = null;
  q.el.classList.add('charred');
  if (q.y === undefined) burn(wrap, q.x, 1.5);
  else poof(wrap, q.x - W / 2, q.y - H / 2, true); // up on the chart
  setTimeout(() => q.el.remove(), 900);
}

/** A puff of pixel cloud at (x, height y). */
function poof(wrap: HTMLElement | null, x: number, y: number, fiery = false) {
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'pet-poof';
  // A bit bigger than the pet, centered on it, so it really hides the pop.
  el.style.width = `${W * 1.35}px`;
  el.style.height = `${H * 1.35}px`;
  el.style.transform = `translate(${Math.round(x - W * 0.175)}px, ${-Math.round(y - H * 0.12)}px)`;
  wrap.appendChild(el);
  let i = 0;
  const next = () => {
    if (i >= POOF_COUNT) return el.remove();
    el.innerHTML = poofSvg(i++, fiery);
    setTimeout(next, 70);
  };
  next();
}

/** Wind from the dragon's wings: gusts and dust rushing out both ways along the ground at (x, height y). */
function gust(wrap: HTMLElement | null, x: number, y: number, strong: boolean, big = 1) {
  if (!wrap) return;
  const puff = (cls: string, dir: 1 | -1, up: number, reach: number, delay: number, size: number, html: string) => {
    const el = document.createElement('div');
    el.className = cls;
    el.style.left = `${Math.round(x)}px`;
    el.style.bottom = `${Math.round(y + up)}px`;
    if (html) {
      el.style.width = `${GUST_W * size}px`;
      el.style.height = `${GUST_H * size}px`;
      el.style.marginLeft = `${(-GUST_W * size) / 2}px`;
      el.innerHTML = html;
    } else el.style.width = el.style.height = `${size}px`;
    el.style.setProperty('--dir', `${dir}`);
    el.style.setProperty('--reach', `${Math.round(dir * reach)}px`);
    el.style.setProperty('--rise', `${-Math.round(rand(4, 16))}px`);
    el.style.animationDelay = `${delay}ms`;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 1100 + delay);
  };
  for (const dir of [1, -1] as const) {
    for (let i = 0; i < (strong ? 3 : 2); i++) puff('pet-gust', dir, i * 7 * big, (rand(58, 84) + i * 10) * big, i * 110, SCALE * big, gustSvg(i));
    for (let i = 0; i < (strong ? 6 : 4); i++) puff('pet-dust', dir, rand(0, 5), rand(30, 95), rand(0, 220), pick([2, 2, 4]), '');
  }
}

/** One hard beat of a big pair of wings at (x, height y): a push of air, down and out to both sides. */
function downdraft(wrap: HTMLElement | null, x: number, y: number) {
  if (!wrap) return;
  for (const dir of [1, -1] as const) {
    const el = document.createElement('div');
    el.className = 'pet-gust draft';
    el.style.left = `${Math.round(x + dir * 10)}px`;
    el.style.bottom = `${Math.round(y)}px`;
    el.style.width = `${GUST_W * SCALE * 0.8}px`;
    el.style.height = `${GUST_H * SCALE * 0.8}px`;
    el.style.marginLeft = `${(-GUST_W * SCALE * 0.8) / 2}px`;
    el.innerHTML = gustSvg(0);
    el.style.setProperty('--dir', `${dir}`);
    el.style.setProperty('--reach', `${dir * 30}px`);
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 750);
  }
}

/**
 * How each flier gets up to a window and back down: seconds spent gathering itself before it takes off; how fast it
 * climbs and glides down (px/s); seconds for one wingbeat when it's working hard; how much each beat heaves it upward.
 */
const WINGS: Partial<Record<PetKind, { crouch: number; up: number; down: number; beat: number; heave: number }>> = {
  dragon: { crouch: 0.46, up: 165, down: 135, beat: 0.5, heave: 0.85 },
  phoenix: { crouch: 0.36, up: 180, down: 125, beat: 0.4, heave: 0.6 },
  owl: { crouch: 0.36, up: 145, down: 115, beat: 0.5, heave: 0.7 },
  bird: { crouch: 0.16, up: 190, down: 165, beat: 0.15, heave: 0.15 },
  bat: { crouch: 0.14, up: 175, down: 145, beat: 0.24, heave: 0.35 },
  bakunawa: { crouch: 0.3, up: 125, down: 100, beat: 0.9, heave: 0.15 },
  ghost: { crouch: 0, up: 95, down: 75, beat: 1.2, heave: 0.4 },
};

/** What a runner's feet kick up behind them at (x, height y) as they push off. */
const KICKS: Record<Gait['kicks'], string[]> = { dust: [''], foxfire: ['#7fd6ff', '#c9f1ff'], embers: ['#ff6a2b', '#ffa63d'], sparkles: PASTELS, bubbles: ['#a5e6ff'], bolts: ['#ffe14d', '#fffbe0'], snow: ['#ffffff', '#cfeaff'] };
function kick(wrap: HTMLElement | null, x: number, y: number, dir: 1 | -1, what: Gait['kicks'], color?: string) {
  if (!wrap) return;
  for (let i = 0; i < (what === 'dust' ? 3 : 4); i++) {
    const el = document.createElement('div');
    const size = pick([2, 2, 4]);
    el.className = 'pet-dust';
    el.style.left = `${Math.round(x + rand(-4, 4))}px`;
    el.style.bottom = `${Math.round(y + rand(0, 4))}px`;
    el.style.width = el.style.height = `${size}px`;
    el.style.color = color ?? pick(KICKS[what]);
    if (what === 'bubbles') el.style.borderRadius = '50%';
    el.style.setProperty('--reach', `${-dir * Math.round(rand(8, 26))}px`);
    el.style.setProperty('--rise', `${-Math.round(rand(3, what === 'bubbles' ? 30 : 14))}px`);
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
}

/** The bat's call: rings of sound going out from (x, height y). */
function sonar(wrap: HTMLElement | null, x: number, y: number, dir: 1 | -1) {
  if (!wrap) return;
  for (let i = 0; i < 3; i++) {
    const el = document.createElement('div');
    el.className = 'pet-sonar';
    el.style.left = `${Math.round(x)}px`;
    el.style.bottom = `${Math.round(y)}px`;
    el.style.setProperty('--dir', `${dir}`);
    el.style.animationDelay = `${i * 110}ms`;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 1000 + i * 110);
  }
}

/** Lightning from (x0, height y0) to (x1, y1). */
function strike(wrap: HTMLElement | null, x0: number, y0: number, x1: number, y1: number) {
  if (!wrap) return;
  const long = Math.max(Math.hypot(x1 - x0, y1 - y0), 8);
  const wide = 44;
  const el = document.createElement('div');
  el.className = 'pet-bolt';
  el.style.left = `${Math.round(x0 - wide / 2)}px`;
  el.style.bottom = `${Math.round(y0 - long)}px`;
  el.style.width = `${wide}px`;
  el.style.height = `${Math.round(long)}px`;
  el.style.transform = `rotate(${((Math.atan2(y0 - y1, x1 - x0) * 180) / Math.PI - 90).toFixed(1)}deg)`;
  el.innerHTML = boltSvg(wide, long);
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 430);
}
/** A snowflake drifting down to height `floor`. */
function snowflake(wrap: HTMLElement | null, x: number, y: number, floor: number) {
  if (!wrap) return;
  const el = document.createElement('div');
  const secs = rand(1.8, 2.8);
  el.className = 'pet-flake';
  el.style.left = `${Math.round(x)}px`;
  el.style.bottom = `${Math.round(y)}px`;
  el.style.setProperty('--fall', `${Math.round(y - floor - 2)}px`);
  el.style.animationDuration = `${secs.toFixed(2)}s`;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), secs * 1000);
}

/** A wisp of steam off the hot spring at x. */
function steam(wrap: HTMLElement | null, x: number) {
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'pet-steam';
  el.style.left = `${Math.round(x)}px`;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/** A patch of ground set alight at x: it flares up, burns a while, and dies down. */
function burn(wrap: HTMLElement | null, x: number, big = 1) {
  if (!wrap) return;
  const el = document.createElement('div');
  const size = pick([2, 2.5, 3]) * big;
  el.className = 'pet-burn';
  el.dataset.x = `${Math.round(x)}`;
  el.style.left = `${Math.round(x - (FLAME_W * size) / 2)}px`;
  el.style.width = `${FLAME_W * size}px`;
  el.style.height = `${FLAME_H * size}px`;
  wrap.appendChild(el);
  let i = Math.floor(rand(0, FLAME_COUNT));
  const end = performance.now() + 2000; // (as long as its animation)
  const next = () => {
    if (performance.now() >= end || !el.isConnected) return el.remove();
    el.innerHTML = flameSvg(i++, true);
    setTimeout(next, 95);
  };
  next();
}

/** Cerberus is this much bigger as one three-headed pup than the other pets; each wolf on its own is WOLF. */
const FUSED = 1.2;
const WOLF = 0.88;
/** Its size `t` seconds after the three fuse: swells from one wolf's size to its full size, and stays there. */
const fuseScale = (t: number) => WOLF + (FUSED - WOLF) * smooth(Math.min(t / 0.5, 1));

/** Pop-in scale for a pet arriving in a poof: hidden while the cloud swells, then springs up. */
function popScale(t: number): number {
  if (t < 0.1) return 0;
  if (t < 0.28) return ((t - 0.1) / 0.18) * 1.22;
  if (t < 0.45) return 1.22 - ((t - 0.28) / 0.17) * 0.3;
  if (t < 0.55) return 0.92 + ((t - 0.45) / 0.1) * 0.08;
  return 1;
}

/** The windows a creature can sit on: panels and cards, by their top edge. */
const WINDOWS = '.panel, .home-card, .home-stat, .feedback-card';
interface Ledge {
  el: Element;
  /** Where a creature can stand along it (its sprite's left edge). */
  left: number;
  right: number;
  /** Height of the top edge above the bottom of the screen. */
  y: number;
}
/** The top edge of a window, if a creature could sit there right now. */
function ledgeOf(el: Element, ceiling: number): Ledge | null {
  if (!el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width < W * 1.4 || r.top - H < ceiling || r.top > window.innerHeight - H - 30) return null;
  return { el, left: r.left + 2, right: r.right - W - 2, y: window.innerHeight - r.top - SCALE };
}

/** Where along it a pet this big (see Pet.big) can stand with all of it over the window: its sprite's left edge, from and to. */
function roomOn(l: { left: number; right: number }, big: number): [number, number] {
  const pad = Math.min(((big - 1) * W) / 2, (l.right - l.left) / 2);
  return [l.left + pad, l.right - pad];
}
/** How far past the end of its window a pet can be (px) before there's nothing under it. */
const FOOTING = 10;

/** Where the bird stands when perched on `host`'s head (its sprite's left edge and height). */
function perchSpot(host: Pet): { x: number; y: number } {
  const pose = host.pose === 'jump' || host.pose === 'run' || host.pose === 'glide' || host.pose === 'climb' ? 'walk' : host.pose;
  const t = headTop(host.as ?? host.kind, pose, SCALE, Math.round(host.tall * 36) / 36);
  const size = (host.as ?? host.kind) === 'cerberus' ? (host.split && performance.now() >= host.split.at ? WOLF : FUSED) : host.big;
  const hx = W / 2 + ((host.dir === 1 ? t.x : W - t.x) - W / 2) * size;
  return { x: host.x + hx - BIRD_FEET, y: host.base + host.y + t.y * size };
}

/** How far outside its drawing (px) a pet can still be clicked: with a mouse, and with a finger. */
const REACH = { mouse: 18, touch: 26 };
/** How much taller than the rest the wendigo stands. */
const UPRIGHT = 1.6;
/** …and how tall it is asleep, sitting with its head on its knees. */
const BOWED = 1.3;
/** …and how much taller still when it's grown as big as it gets (px). */
const GROWTH = 76;
/** Things drawn over the pets. */
const ABOVE = '[aria-modal="true"], .scrim, .tour, .toast';
/** Can this be clicked (or typed in) itself? */
const usable = (el: Element) =>
  !!el.closest('button, a, input, select, textarea, label, summary, [role="button"], [contenteditable="true"]') || !['auto', 'default', 'grab', 'grabbing', 'crosshair', 'text'].includes(getComputedStyle(el).cursor);

export function Pets({ page }: { page: string }) {
  const on = useStore((s) => !!s.settings.petsOn);
  const kindsKey = useStore((s) => (s.settings.pets?.length ? s.settings.pets : DEFAULT_PETS).join(','));
  const done = useStore(doneCount);
  const pets = useRef<Pet[]>([]);
  const wrap = useRef<HTMLDivElement | null>(null);
  /** The pet you're pointing at, where the pointer is, and when it last moved. */
  const near = useRef<{ p: Pet; x: number; at: number } | null>(null);
  const lastDone = useRef(done);
  const lastPage = useRef(page);
  const mountedAt = useRef(performance.now());
  /** Things that stay out on the ground: the penguin's nest, the panda's bamboo, the hot spring. */
  const ground = useRef(new Map<string, { el: HTMLElement; name: PropName }>());
  /** Pebbles in the nest, and tails on the kitsune, as shown so far (they catch up in their special moves). */
  const shown = useRef<{ nest: number; tails: number; meals: number }>({ nest: -1, tails: 0, meals: -1 });

  const kinds = on ? (kindsKey.split(',') as PetKind[]).filter((k) => PETS.some((p) => p.id === k)) : [];

  // (Re)build the pets when the line-up changes, keeping the ones still there where they are.
  // New ones arrive in a poof.
  if (pets.current.map((p) => p.kind).join(',') !== kinds.join(',')) {
    const old = new Map(pets.current.map((p) => [p.kind, p]));
    for (const p of pets.current) if (!kinds.includes(p.kind)) endAct(p), endCue(p);
    const now = performance.now();
    pets.current = kinds.map((kind, i) => {
      const keep = old.get(kind);
      if (keep) return keep;
      const info = PETS.find((p) => p.id === kind)!;
      return {
        kind,
        info,
        seed: Math.random() * 10000,
        x: 0,
        y: 0,
        dir: Math.random() < 0.5 ? 1 : -1,
        mode: 'idle',
        until: 0,
        t: 0,
        dist: 0,
        alt: rand(20, 48),
        stride: 0,
        phase: 0.7,
        napOnBreak: false,
        drowse: 0,
        down: 0,
        tired: false,
        lungs: Math.random() * 6,
        falling: false,
        rise: 0,
        glow: 0,
        blinkAt: now + rand(1500, 4000),
        earAt: now + rand(3000, 8000),
        snapUntil: 0,
        hop: 0,
        arriveAt: now + 250 + i * 140,
        hidden: true,
        lead: false,
        then: 'sit',
        goal: 0,
        socialAt: now + rand(4000, 9000),
        pose: 'sit',
        ledge: null,
        base: 0,
        goalLedge: null,
        leap: null,
        as: null,
        shift: null,
        fireAt: 0,
        flames: [],
        powerAt: now + (kind === 'phoenix' ? nextShow(kind) : rand(7000, 14_000)),
        ashAt: 0,
        burst: 0,
        split: null,
        aloft: false,
        stood: 0,
        above: false,
        grounded: false,
        launch: 0,
        touchAt: 0,
        vy: 0,
        beat: 0,
        effort: 0,
        tilt: 0,
        breath: false,
        nozzle: null,
        neck: 0,
        swoop: null,
        fusedAt: 0,
        barks: 0,
        calls: 0,
        sprungAt: 0,
        hushUntil: 0,
        kids: [],
        cue: null,
        lostAt: 0,
        act: null,
        starredAt: 0,
        reactAt: 0,
        prey: null,
        brood: 0,
        broodUntil: 0,
        fresh: false,
        tall: 0,
        big: kind === 'dragon' ? DRAGON : 1,
        size: 0,
        grow: null,
        stance: { pose: 'sit', high: 0, k: 1 },
        hover: 0,
        bubbleUntil: 0,
      } satisfies Pet;
    });
    // Anyone left pointing at a creature that just left forgets about it.
    for (const p of pets.current) if (p.target && !pets.current.includes(p.target)) p.target = undefined;
  }

  const say = (p: Pet, text: string, ms = 1600) => {
    if (!p.bubble) return;
    p.bubble.textContent = text;
    p.bubble.classList.add('on');
    p.bubbleUntil = performance.now() + ms;
  };
  const float = (p: Pet, cls: string, text: string, color?: string) => {
    if (!p.el) return;
    const h = document.createElement('span');
    h.className = cls;
    h.textContent = text;
    if (color) h.style.color = color;
    h.style.left = `${rand(W * 0.15, W * 0.7)}px`;
    h.style.animationDelay = `${rand(0, 0.25)}s`;
    p.el.appendChild(h);
    setTimeout(() => h.remove(), 1400);
  };
  const start = (p: Pet, mode: Mode, ms: number, target?: Pet) => {
    p.mode = mode;
    p.t = 0;
    p.hop = 0;
    p.until = performance.now() + ms;
    p.target = target;
    p.lead = false;
    p.tired = false;
  };

  /** Kitsune: a ring of blue flames, one after another. */
  const foxFire = (p: Pet) => {
    if (!p.el || p.fireAt || p.as || p.shift) return;
    p.fireAt = performance.now();
    p.flames = Array.from({ length: FIRES }, () => {
      const f = document.createElement('div');
      f.className = 'pet-flame';
      f.style.width = `${FLAME_W * SCALE}px`;
      f.style.height = `${FLAME_H * SCALE}px`;
      f.style.opacity = '0';
      p.el!.appendChild(f);
      return f;
    });
  };
  /** Kitsune: it has `n` more tails (remembered, so they're never lost). */
  const growTail = (n: number) => {
    shown.current.tails = Math.min(shown.current.tails + n, 9);
    actions.setPetTails(shown.current.tails);
  };
  /** Wendigo: shows what it's eaten today from now on (it grows or shrinks to fit). */
  const resize = () => {
    shown.current.meals = mealsNow(getState());
    digested(getState());
  };
  const endPowers = (p: Pet) => {
    for (const f of p.flames) f.remove();
    p.flames = [];
    p.fireAt = 0;
    p.as = p.shift = null;
    p.hover = 0;
    for (const w of p.split?.twins ?? []) w.el.remove();
    p.split = null;
    p.fusedAt = 0;
    p.breath = false;
    p.neck = 0;
    p.swoop = null;
    endAct(p);
  };

  // Switched windows → the pets vanish along with the old window (before it's even painted),
  // then pop into the new one somewhere new in a poof, one after another.
  useLayoutEffect(() => {
    if (lastPage.current === page) return;
    lastPage.current = page;
    const now = performance.now();
    wrap.current?.querySelectorAll('.pet-burn, .pet-rainbow').forEach((el) => el.remove());
    douse();
    pets.current.forEach((p, i) => {
      if (p.hidden) return;
      p.hidden = true;
      endAct(p);
      if (p.cue?.dots) dropDots(p.cue.dots), (p.cue.dots = null); // (that chart is gone)
      if (p.el) p.el.style.opacity = '0';
      p.arriveAt = now + 80 + i * 110;
    });
  }, [page]);

  // You did something that's one pet's moment: the rarest one that's out gets the stage.
  useEffect(
    () =>
      onMoment((stars, ids) => {
        const out = pets.current;
        if (!out.length || performance.now() - mountedAt.current < 1500 || onBreak()) return;
        for (const group of stars) {
          const able = group
            .flatMap((m) => out.filter((p) => p.kind === m.pet).map((p) => ({ p, n: m.n ?? 1 })))
            .sort((a, b) => a.p.starredAt - b.p.starredAt);
          if (!able.length) continue;
          const now = performance.now();
          able[0].p.starredAt = now;
          const star = able[0].p;
          endCue(star);
          const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const dots = getState().settings.petDots && !calm && !star.hidden ? catchDots(wrap.current, star.kind, ids) : null;
          star.cue = { n: able[0].n, until: now + (dots ? 8000 : 12_000), dots, ids };
          if (star.kind === 'wendigo' && ids[0]) actions.addPetMeal(ids[0]); // (however the rest of it goes, it's eaten it)
          return;
        }
      }),
    [],
  );

  /** Clicked: it says hi. */
  const poke = (p: Pet) => {
    const sound = p.as ? PETS.find((q) => q.id === p.as)!.sound : p.info.sound; // in disguise, it plays along
    if (p.napOnBreak) {
      say(p, 'zz… 5 more min', 1600);
      return;
    }
    if (p.mode === 'perch' || p.mode === 'leap' || p.mode === 'rebirth' || p.mode === 'swoop' || p.mode === 'act') {
      say(p, sound); // carries on with what it's doing
      float(p, 'pet-heart', '♥');
      return;
    }
    if (!p.split) p.powerAt = Math.min(p.powerAt, performance.now() + 1700); // those with a special habit show it off next
    start(p, 'greet', 1700);
    say(p, p.mode === 'sleep' && p.info.awake === 'night' ? `${sound}?` : sound);
    float(p, 'pet-heart', '♥');
  };
  const pokeRef = useRef(poke);
  pokeRef.current = poke;

  // Pointing at and clicking the pets. They're small and they move, so the nearest one within reach counts, not just
  // the one right under the pointer (but anything you can click beneath that margin comes first).
  useEffect(() => {
    if (!kinds.length) return;
    const root = document.documentElement;
    let press: { p: Pet; x: number; y: number; at: number } | null = null;
    let poked = 0;
    let asked: Element | null = null; // the last thing it checked, and the answer
    let taken = false;
    const find = (e: PointerEvent): Pet | null => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || el.closest(ABOVE)) return null;
      if (!el.closest('.pet-sprite')) {
        if (el !== asked) {
          root.classList.remove('pet-near'); // (so it sees the thing's own cursor)
          asked = el;
          taken = usable(el);
        }
        if (taken) return null;
      }
      const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
      const up = window.innerHeight - e.clientY;
      let best: Pet | null = null;
      let least = Infinity;
      for (const p of pets.current) {
        if (p.hidden) continue;
        const size = (p.as ?? p.kind) === 'cerberus' ? FUSED : p.big;
        const tall = (p.as ?? p.kind) === 'wendigo' ? (H * (p.down < 0.5 ? UPRIGHT : BOWED) + p.tall * GROWTH) * size : H * size;
        const dx = e.clientX - (p.x + W / 2);
        const dy = up - (p.base + p.y + p.hover + tall / 2);
        if (Math.abs(dx) > (W * size) / 2 + reach || Math.abs(dy) > tall / 2 + reach) continue;
        const d = Math.hypot(dx, dy);
        if (d < least) (least = d), (best = p);
      }
      return best;
    };
    const over = (p: Pet | null, x: number) => {
      if (near.current?.p !== p) {
        near.current?.p.el?.classList.remove('near');
        p?.el?.classList.add('near');
      }
      near.current = p && { p, x, at: performance.now() };
      root.classList.toggle('pet-near', !!p);
    };
    const move = (e: PointerEvent) => e.pointerType === 'mouse' && over(e.buttons ? null : find(e), e.clientX);
    const leave = () => over(null, 0);
    // Whoever was there when the button went down is the one that's clicked, even if it's walked on by the time it comes up.
    const down = (e: PointerEvent) => {
      poked = 0;
      const p = e.button === 0 && e.isPrimary ? find(e) : null;
      press = p && { p, x: e.clientX, y: e.clientY, at: performance.now() };
      if (e.pointerType === 'mouse') over(p, e.clientX);
    };
    const up = (e: PointerEvent) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 14 && performance.now() - press.at < 800) {
        poked = performance.now();
        pokeRef.current(press.p);
      }
      press = null;
    };
    const cancel = () => void (press = null); // (a finger scrolling the page)
    const hold = (e: MouseEvent) => press && e.preventDefault(); // (doesn't select text)
    const click = (e: MouseEvent) => {
      if (poked && performance.now() - poked < 400) e.stopPropagation(), e.preventDefault(); // (that was for the pet)
      poked = 0;
    };
    window.addEventListener('pointermove', move, { passive: true });
    root.addEventListener('pointerleave', leave);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('mousedown', hold, true);
    window.addEventListener('click', click, true);
    return () => {
      leave();
      window.removeEventListener('pointermove', move);
      root.removeEventListener('pointerleave', leave);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
      window.removeEventListener('mousedown', hold, true);
      window.removeEventListener('click', click, true);
    };
  }, [kinds.join(',')]);

  // A creature has earned its new look (see lib/milestones): if it's out, it shows it off.
  const earned = useStore((s) => Object.keys(s.settings.petProgress ?? {}).filter((k) => s.settings.petProgress?.[k as PetKind]?.at).sort().join(','));
  const lastEarned = useRef(earned);
  useEffect(() => {
    const was = new Set(lastEarned.current.split(','));
    lastEarned.current = earned;
    const timers: ReturnType<typeof setTimeout>[] = [];
    // (Busy with something of its own just then? It shows it off once it's done, if that's soon.)
    const show = (kind: string, tries: number) => {
      const p = pets.current.find((q) => q.kind === kind && !q.hidden);
      if (!p) return;
      if (p.act || p.cue || p.split || p.shift || ['leap', 'rebirth', 'cast', 'swoop', 'land', 'climb'].includes(p.mode)) {
        if (tries > 0) timers.push(setTimeout(() => show(kind, tries - 1), 1500));
        return;
      }
      start(p, 'happy', 2600);
      say(p, '✦ new look! ✦', 2200);
      for (let i = 0; i < 4; i++) float(p, 'pet-spark', '✦');
      float(p, 'pet-heart', '♥');
    };
    for (const kind of earned.split(',').filter((k) => k && !was.has(k))) show(kind, 12);
    return () => timers.forEach(clearTimeout);
  }, [earned]);

  // Checked something off → everyone celebrates. (Not on first load or a sign-in's data swap.)
  useEffect(() => {
    const gained = done - lastDone.current;
    lastDone.current = done;
    if (gained <= 0 || gained > 3 || performance.now() - mountedAt.current < 3000) return;
    for (const p of pets.current) {
      if (p.hidden || p.cue || p.act || p.swoop || p.split) continue; // (busy with its own moment)
      if (p.napOnBreak) {
        say(p, 'zz… nice', 1800);
        continue; // on a break: a sleepy thumbs-up, then back to the nap
      }
      if (p.mode !== 'leap' && p.mode !== 'rebirth') start(p, 'happy', 2400);
      if (p.kind === 'kitsune' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) foxFire(p); // its own fireworks
      say(p, pick(CHEERS), 1900);
      float(p, 'pet-heart', '♥');
      float(p, 'pet-spark', '✦');
      float(p, 'pet-spark', '✦');
    }
  }, [done]);

  // The animation loop.
  useEffect(() => {
    if (!kinds.length) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = performance.now();
    let bounds = { left: 0, right: window.innerWidth };
    let breakNow = false;
    let hour = new Date().getHours();
    let checkAt = 0;
    let pile: { host: Pet | null; spots: Map<Pet, number>; x: number } | null = null;
    let ledges: Ledge[] = [];
    let ceiling = 0;
    let modal = false;
    let perches = true; // whether they may use your windows (Settings)
    let study: { id: string; left: number } | null = null; // the study block running now
    let wasStudy = '';
    const world = ground.current;
    /** Show something on the ground (or, with no name, take it away). */
    const set = (id: string, name: PropName | null, x = 0, y = 0, at?: PropAt) => {
      if (name) world.set(id, place(wrap.current, world.get(id), name, x, y, at)!);
      else world.get(id)?.el.remove(), world.delete(id);
    };

    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const all = pets.current;
      const allowed = getState().settings.petWindows !== false;
      if (allowed !== perches) (perches = allowed), (checkAt = 0);
      if (now >= checkAt) {
        // Once a second: where they may roam (beside a sidebar, not under it), the hour, and whether it's a break.
        checkAt = now + 1000;
        const r = document.querySelector('.app-body')?.getBoundingClientRect();
        bounds = r && r.width > W ? { left: r.left, right: r.right } : { left: 0, right: window.innerWidth };
        breakNow = onBreak();
        hour = new Date().getHours();
        // The windows they could jump onto (none while a dialog is open).
        ceiling = r ? r.top : 0;
        modal = !!document.querySelector('[aria-modal="true"]');
        const hi = Math.max(bounds.right - W, bounds.left);
        ledges = modal || !perches
          ? []
          : [...document.querySelectorAll(WINDOWS)]
              .map((el) => ledgeOf(el, ceiling))
              .filter((l): l is Ledge => !!l && l.left >= bounds.left - 4 && l.right <= hi + 4 && l.right > l.left);
        if (!breakNow) pile = null;
        const st = getState();
        const d = new Date();
        study = studyLeft(st, d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
        const is = (k: PetKind) => all.find((p) => p.kind === k);
        // The penguin's nest: a pebble for every study block done today.
        const peng = is('penguin');
        const want = pebbles(st);
        if (shown.current.nest < 0 || !peng || (!peng.cue && !peng.act) || want < shown.current.nest) shown.current.nest = want;
        // The kitsune has earned another tail.
        const kit = is('kitsune');
        const has = st.settings.petTails ?? 0;
        if (has > shown.current.tails) shown.current.tails = has;
        const earned = tailsFor(st.assignments);
        if (!shown.current.tails) shown.current.tails = Math.max(has, earned, FIRST_TAILS);
        if (kit && earned > shown.current.tails && !kit.cue && !kit.act && !all.some((p) => p.act && !LONG.includes(p.kind)) && now - mountedAt.current > 3000) kit.cue = { n: earned - shown.current.tails, until: now + 12_000 };
        // The wendigo is as big as what it's eaten today. Once the day's over it shrinks back (if nobody was looking at midnight, the next time they are).
        const wen = is('wendigo');
        if (!wen) shown.current.meals = -1;
        else if (shown.current.meals < 0) shown.current.meals = oldMeals(st) || mealsNow(st);
        else if (!wen.act && (!wen.cue || (!wen.cue.n && mealsNow(st)))) {
          const due = mealsNow(st);
          if (due || !oldMeals(st)) shown.current.meals = due;
          else if (!wen.hidden && now - mountedAt.current > 3000) wen.cue = { n: 0, until: now + 30_000 };
          if (due) digested(st);
        }
        // The first look at Miridian today: the little bird sings what's due.
        const bird = is('bird');
        if (bird && !bird.hidden && !bird.cue && !bird.act && now - mountedAt.current > 3500 && !breakNow && birdDay() !== st.today) {
          const due = dueNow(st);
          bird.cue = { n: due.today + due.late * 1000, until: now + 12_000 };
        }
        // A study block is running: the panda keeps coming back to its bamboo.
        const panda = is('panda');
        if (panda && study && study.id !== wasStudy) panda.cue = { n: 1, until: now + 20_000 };
        if (panda && !study && wasStudy && !panda.hidden) say(panda, 'all gone!', 1500);
        wasStudy = study?.id ?? '';
        // The pop-out timer is open: the owl reads along.
        const owl = is('owl');
        if (owl && popoutOpen() && !owl.cue && !owl.act && !breakNow) owl.cue = { n: 1, until: now + 3000 };
      }
      const maxX = Math.max(bounds.right - W, bounds.left);
      const clampX = (x: number) => Math.min(Math.max(x, bounds.left), maxX);
      const seen = all.filter((p) => !p.hidden && !p.arriveAt);
      const nestX = bounds.left + (maxX + W - bounds.left) * 0.12 + 50;
      const bambooX = bounds.left + (maxX + W - bounds.left) * 0.86;
      const hasPenguin = all.some((p) => p.kind === 'penguin');
      set('nest', hasPenguin && shown.current.nest > 0 ? `nest${Math.min(shown.current.nest, 14)}` : null, nestX, 0);
      const joints = study && all.some((p) => p.kind === 'panda') ? Math.max(Math.ceil(study.left * 8), 1) : 0;
      set('bamboo', joints ? `bamboo${joints}` : null, bambooX, 0);
      // Break time with the capybara: a hot spring, with a yuzu on its head.
      const capy = breakNow ? seen.find((p) => p.kind === 'capybara' && p.napOnBreak && !p.ledge && p.mode === 'sleep') : undefined;
      if (capy && !world.has('poolfront')) poof(wrap.current, capy.x, 0);
      const mid = capy ? capy.x + W / 2 : 0;
      set('poolback', capy ? 'poolback' : null, mid, -4, { behind: true });
      set('poolfront', capy ? 'poolfront' : null, mid, -6);
      // (unless the little bird has taken that spot)
      const taken = capy && seen.some((p) => p.mode === 'perch' && p.target === capy);
      set('yuzu', capy && !taken ? 'yuzu' : null, capy ? capy.x + (capy.dir === 1 ? 46 : W - 46) : 0, 27 + (capy && !still ? Math.sin(now / 700) : 0));
      if (capy && !still && Math.random() < dt * 2.2) steam(wrap.current, mid + rand(-70, 70));
      const night = isNight(hour);

      /** Break time: everyone heads for one spot (the capybara, if it's out) to nap in a pile. */
      const makePile = () => {
        const ground = seen.filter((p) => p.info.move !== 'fly').sort((a, b) => a.x - b.x);
        const host = ground.find((p) => p.kind === 'capybara') ?? ground[Math.floor(ground.length / 2)] ?? null;
        // (The capybara's hot spring needs room around it, so that one settles in from the edge.)
        const room = host?.kind === 'capybara' ? Math.min(70, (maxX - bounds.left) / 2) : 0;
        const x = host ? Math.min(Math.max(host.x, bounds.left + room), maxX - room) : (bounds.left + maxX) / 2;
        const spots = new Map<Pet, number>();
        let k = 1;
        for (const p of seen) {
          if (p === host) spots.set(p, x);
          else if (!(p.kind === 'bird' && host)) {
            spots.set(p, clampX(x + Math.ceil(k / 2) * W * 0.55 * (k % 2 ? 1 : -1)));
            k++;
          }
        }
        return { host, spots, x };
      };

      /** Jump from where it is to (x1, height y1): onto window `to`, or down to the ground. */
      const leapTo = (p: Pet, x1: number, y1: number, to: Element | null, fall = false) => {
        if (to && !p.info.climbs) return start(p, 'idle', 3000); // (however it got the idea: it can't climb)
        const y0 = p.base + p.y;
        start(p, 'leap', 1e9);
        p.leap = { x0: p.x, y0, x1, y1, to, fall, tall: p.tall, big: p.big, mem: {} };
        p.base = 0;
        p.y = y0;
        p.ledge = null;
        p.goalLedge = null;
      };
      /** Long enough to get to `goal` (and a bit to spare). */
      const tripMs = (p: Pet, goal: number, mult: number) => (Math.abs(goal - p.x) / (p.info.speed * mult)) * 1000 + 6000;
      /** Ready for a nap, but it's been running about: sits and gets its breath back first. */
      const sitFirst = (p: Pet) => {
        start(p, 'idle', rand(2200, 4200));
        p.tired = true;
      };
      /** Hop down off its window. */
      const descend = (p: Pet) => leapTo(p, clampX(p.x + p.dir * rand(14, 34)), 0, null);
      /** Is there space for a flier this big between the window and the top of the screen? */
      const roomAbove = (l: Ledge, p: Pet) => window.innerHeight - l.y - ceiling >= H * p.big;
      /** Head for a window it can reach and jump up onto it. */
      const tryClimb = (p: Pet) => {
        const reach = ledges.filter((l) => l.y < window.innerHeight * 0.62 && (!p.tall || window.innerHeight - l.y > highAt(p.size) + 8)); // (and has the headroom for)
        if (!p.info.climbs || !reach.length) return false;
        const l = pick(reach);
        const goal = clampX(rand(...roomOn(l, p.big)));
        start(p, 'climb', tripMs(p, goal, 1.2));
        p.goalLedge = l.el;
        p.goal = goal;
        return true;
      };

      /** The dragon: climbs, dives and sprays the ground (if there's room). */
      const swoop = (p: Pet): boolean => {
        // Whichever way it has the most room.
        const way = maxX - p.x > p.x - bounds.left ? 1 : -1;
        const room = (way === 1 ? maxX - p.x : p.x - bounds.left) - FIRE_REACH * 0.7;
        if (room <= 240) return false;
        const y0 = p.y;
        p.ledge = null;
        p.dir = way;
        p.alt = rand(38, 58);
        p.swoop = { x0: p.x, x1: p.x + way * Math.min(room, 620), y0, top: Math.max(y0 + 16, Math.min(window.innerHeight * 0.28, 190)), burnt: NaN, pulledUp: false };
        start(p, 'swoop', SWOOP * 1000);
        return true;
      };
      /**
       * Somebody used a power at `x`: whoever's near and has something to say about it (see petReacts) says it.
       * `fixed`: it stays at x. (Otherwise it goes where they go.)
       */
      const notice = (from: Pet, power: Power, x: number, { only, fixed, within }: { only?: Pet; fixed?: boolean; within?: number } = {}) => {
        if (still || breakNow || modal) return;
        const high = fixed ? 0 : from.base + from.y;
        let n = 0; // (so they don't all sit in the same place)
        for (const q of only ? [only] : seen) {
          const how = REACTS[power][q.kind];
          if (!how || q === from || now < q.reactAt || q.cue || q.act || q.split || q.shift || q.breath || q.napOnBreak) continue;
          if (!['idle', 'walk', 'visit', 'zoom', 'play'].includes(q.mode) && !(how.wakes && q.mode === 'sleep')) continue;
          if (Math.abs(q.x + W / 2 - x) > (how.range ?? within ?? NEAR)) continue;
          // It has to be about level with them, unless it's a sound, or they can get to it (the phoenix and the ghost fly over).
          if (q.ledge && q.info.move !== 'fly') continue;
          if (!LOUD.includes(power) && q.kind !== 'phoenix' && q.kind !== 'ghost' && Math.abs(q.base + q.y - high) > 90) continue;
          for (const o of all) if (o.target === q && ['visit', 'perch'].includes(o.mode)) start(o, 'walk', rand(2000, 4000));
          q.ledge = null;
          q.goalLedge = null;
          q.reactAt = now + rand(12_000, 18_000);
          q.socialAt = Math.max(q.socialAt, now + 6000);
          q.act = { at: now, n: n++, mem: {}, props: new Map(), react: { how, power, from, x: fixed ? x : null } };
          start(q, 'act', 1e9);
        }
      };
      /** The tip of the dragon's fire (or where it's going to be): x, and height. */
      const fireTip = (p: Pet): [number, number] => {
        const [mx, my] = DRAGON_MOUTH[p.aloft ? 'fly' : 'sit'];
        const far = FIRE_REACH * 0.8;
        const tilt = ((p.aloft ? 14 : 4) * Math.PI) / 180;
        return [p.x + W / 2 + p.dir * ((mx * SCALE - W / 2) * p.big + far * Math.cos(tilt)), Math.max(p.y + (H - my * SCALE) * p.big - far * Math.sin(tilt), 6)];
      };
      /** …or breathes fire where it is, facing whichever way there's room. */
      const breathe = (p: Pet) => {
        const reach = FIRE_REACH;
        start(p, 'cast', (INHALE + FIRE) * 1000);
        // (Up on a window: along it, the way there's more of it.)
        const l = p.ledge && ledgeOf(p.ledge, ceiling);
        if (l) p.dir = l.right - p.x > p.x - l.left ? 1 : -1;
        else if (p.x + W + reach > bounds.right) p.dir = -1;
        else if (p.x - reach < bounds.left) p.dir = 1;
        notice(p, 'fire', fireTip(p)[0], { within: W * 1.5 });
      };
      /** Off it goes: its special move. */
      const beginAct = (p: Pet, others: Pet[]) => {
        const n = p.cue!.n;
        const { dots: caught, ids } = p.cue!;
        const dots = caught && readyDots(p.kind, caught);
        if (!dots) dropDots(caught);
        p.cue = null;
        if (p.kind === 'bird') birdDay(getState().today);
        if (still) {
          // Less motion: the same moment, in words.
          if (p.kind === 'penguin') shown.current.nest = pebbles(getState());
          if (p.kind === 'kitsune') growTail(n);
          if (p.kind === 'wendigo') resize();
          if (!LONG.includes(p.kind)) start(p, 'happy', 2000);
          const due = dueNow(getState()).today;
          const words = p.kind === 'bird' ? (due ? `♪ ${due} due today ♪` : '♪ nothing due today ♪') : p.kind === 'wendigo' && !n ? '…a new day.' : WORDS[p.kind];
          if (words) say(p, words, 2400);
          return;
        }
        if (p.target) p.target = undefined;
        for (const q of others) if (q.target === p && ['chase', 'flee', 'visit', 'perch'].includes(q.mode)) start(q, 'walk', rand(2000, 4000));
        p.powerAt = Math.max(p.powerAt, now + 12_000);
        if (dots) {
          // On the Matrix: it happens to the real dots.
          p.act = { at: now, n, mem: {}, props: new Map(), dots, ids };
          if (p.info.move === 'fly') p.ledge = null;
          start(p, 'act', 1e9);
        } else if (p.kind === 'dragon') {
          // Burns it up: in a swoop if there's room, or from where it is.
          const swooped = swoop(p);
          if (!swooped) breathe(p);
          const x = p.swoop ? p.swoop.x0 + (p.swoop.x1 - p.swoop.x0) * 0.6 + W / 2 + p.dir * 70 : p.x + W / 2 + p.dir * 78;
          const prop = place(wrap.current, undefined, 'page', x, swooped ? 0 : Math.max(p.y - 4, 0));
          if (prop) p.prey = { el: prop.el, x };
          poof(wrap.current, x - W / 2, swooped ? 0 : Math.max(p.y - 4, 0));
        } else if (p.kind === 'phoenix') {
          p.ashAt = p.burst = 0;
          p.fresh = true;
          start(p, 'rebirth', 1e9);
          say(p, 'a fresh start…', 1500);
        } else if (p.kind === 'duck') {
          // More ducklings fall in behind for a while.
          p.brood = Math.min(Math.max(n, 1), 5);
          p.broodUntil = now + 40_000;
          p.dir = maxX - p.x > p.x - bounds.left ? 1 : -1;
          start(p, 'walk', 11_000); // leads the parade
          say(p, 'quack quack!', 1800);
        } else if (ACTS[p.kind]) {
          p.act = { at: now, n, mem: {}, props: new Map(), ids };
          if (fliesIn.includes(p.kind)) p.ledge = null;
          start(p, 'act', 1e9);
        }
      };
      /** Everything a special move can do (see Stage). */
      const stageFor = (p: Pet, dt: number): Stage => {
        const a = p.act!;
        // Up on a window, that's all the ground there is.
        const l = p.info.move !== 'fly' && p.ledge ? ledgeOf(p.ledge, ceiling) : null;
        const [lo, hi] = l ? roomOn(l, p.big) : [bounds.left, maxX];
        return {
          p, dt, now, lo, hi, n: a.n, mem: a.mem, t: Math.max((now - a.at) / 1000, 0),
          prop: (id, name, x, y, at) => {
            const made = place(wrap.current, a.props.get(id), name, x, y, at);
            if (made) a.props.set(id, made);
          },
          drop: (id) => {
            a.props.get(id)?.el.remove();
            a.props.delete(id);
          },
          say: (text, ms) => say(p, text, ms),
          float: (cls, text, color) => float(p, cls, text, color),
          poof: (x, y) => poof(wrap.current, x, y),
          kick: (x, y, color) => kick(wrap.current, x, y, p.dir, 'dust', color),
          tongue: (x, y, x1, y1) => {
            let t = a.props.get('tongue');
            if (!t) {
              t = { el: document.createElement('div'), name: 'page' };
              t.el.className = 'pet-tongue';
              wrap.current?.appendChild(t.el);
              a.props.set('tongue', t);
            }
            const len = Math.hypot(x1 - x, y1 - y);
            t.el.style.width = `${len.toFixed(1)}px`;
            t.el.style.opacity = len > 2 ? '1' : '0';
            t.el.style.transform = `translate(${x.toFixed(1)}px, ${(-y).toFixed(1)}px) rotate(${((-Math.atan2(y1 - y, x1 - x) * 180) / Math.PI).toFixed(1)}deg)`;
          },
          sonar: (x, y) => sonar(wrap.current, x, y, p.dir),
          rainbow: (x, y) => {
            const el = document.createElement('div');
            el.className = 'pet-rainbow';
            el.style.transform = `translate(${Math.round(x - 4)}px, ${-Math.round(y)}px)`;
            wrap.current?.appendChild(el);
            setTimeout(() => el.remove(), 2400);
          },
          foxFire: () => foxFire(p),
          split: (ms) => {
            p.split = { at: now + SWAP, end: now + ms, merging: false, howl: true, twins: [] };
            poof(wrap.current, p.x, p.base + p.y, true);
            notice(p, 'howl', p.x + W / 2);
          },
          whole: () => !p.split,
          carryOn: () => (p.kind === 'owl' ? popoutOpen() : !!study),
          nestX: p.kind === 'panda' ? bambooX : nestX,
          addPebble: () => void (shown.current.nest = Math.min(shown.current.nest + 1, pebbles(getState()))),
          tails: () => shown.current.tails,
          growTail: () => growTail(1),
          bolt: (x0, y0, x1, y1) => strike(wrap.current, x0, y0, x1, y1),
          resize: () => resize(),
          notice: (power) => notice(p, power, p.x + W / 2),
        };
      };
      /** …and everything a reaction can do (see ReactStage). */
      const reactStageFor = (p: Pet, dt: number): ReactStage => {
        const a = p.act!;
        const { from, power, x } = a.react!;
        const burning = () => [...(wrap.current?.querySelectorAll<HTMLElement>('.pet-burn:not(.eaten)') ?? [])];
        const patch = (near: number) => {
          if (x === null) return null;
          const all = burning().map((el) => Number(el.dataset.x)).filter((b) => Math.abs(b - near) < 260);
          return all.length ? all.reduce((m, b) => (Math.abs(b - near) < Math.abs(m - near) ? b : m)) : null;
        };
        return {
          ...stageFor(p, dt),
          from,
          spot: () => (x !== null ? [x, 8] : power === 'fire' ? fireTip(from) : [from.x + W / 2, from.base + from.y + 20]),
          on: () => (power === 'fire' ? (x !== null ? patch(x) !== null : from.breath) : power === 'rebirth' ? from.mode === 'rebirth' : power === 'howl' ? !!from.split : power === 'dream' ? from.mode === 'sleep' && !from.hidden : HABITS[from.kind] ? !!from.act?.mem.on : true),
          racket: () => void (from.act && (from.act.mem.noise = 1)),
          spring: () => {
            if (from.kind !== 'mimic' || from.mode !== 'cast' || from.sprungAt) return; // (it's gone off, or somebody else got there first)
            from.sprungAt = now;
            from.until = now + 1500;
            from.dir = p.x > from.x ? 1 : -1;
            say(from, 'BLEHHH!!', 1300);
          },
          mumble: (text) => {
            if (from.mode !== 'sleep') return;
            from.until = Math.max(from.until, now + 2500); // (doesn't wake up)
            if (text) say(from, text, 1800);
            else from.hushUntil = now + 1200;
          },
          patch,
          gobble: (near) => {
            for (const el of burning())
              if (Math.abs(Number(el.dataset.x) - near) < 42) {
                el.classList.add('eaten');
                setTimeout(() => el.remove(), 260);
              }
          },
          flame: (fx, fy, dir, size, tilt) => {
            p.nozzle = breatheFire(p.nozzle, now, fx, fy, dir, (-tilt * Math.PI) / 180, BREATH_W * SCALE * size, size);
          },
          answer: (text, heart) => {
            if (from.hidden || !all.includes(from)) return;
            if ((['idle', 'walk', 'land', 'sleep'].includes(from.mode) || power === 'boo') && !from.act && !from.cue) {
              from.goalLedge = null;
              start(from, 'idle', 3600, p);
              from.dir = p.x > from.x ? 1 : -1;
            }
            say(from, text, 1400);
            if (heart) float(from, 'pet-heart', '♥');
          },
        };
      };
      const dotStageFor = (p: Pet, dt: number): DotStage => {
        /** It's leaving for one of the engine's own big moves. */
        const leave = (ref: DotRef) => {
          const el = ref.stand!;
          ref.stand = null;
          endAct(p);
          p.prey = { el, x: ref.from.x, y: ref.from.y };
        };
        return {
          ...stageFor(p, dt),
          wrap: wrap.current!,
          dots: p.act!.dots!,
          aimAt: (x, y, dir) => {
            const [mx, my] = DRAGON_MOUTH.fly;
            const far = FIRE_REACH * 0.62;
            const tilt = (14 * Math.PI) / 180;
            const mouth = x - dir * far * Math.cos(tilt);
            return [mouth - W / 2 - dir * (mx * SCALE - W / 2) * p.big, y - 14 + far * Math.sin(tilt) - (H - my * SCALE) * p.big]; // (a bit low: flames this big rise)
          },
          breathe: (ref) => {
            leave(ref);
            p.alt = p.y; // holds its height while it breathes
            p.aloft = true;
            start(p, 'cast', (INHALE + FIRE) * 1000);
          },
          reborn: (ref) => {
            leave(ref);
            char(wrap.current, p);
            p.ashAt = p.burst = 0;
            p.fresh = true;
            start(p, 'rebirth', 1e9);
          },
        };
      };

      keepDots();
      const dress = getState().settings.petLooks ?? {}; // (the looks they've earned and put on)
      const { wear, coat } = outfitOf(getState().settings, getState().today); // (this season's outfit, and the seasonal colors they have on)
      for (const p of all) {
        const info = p.info;
        const fly = info.move === 'fly';

        // ── Popping in (just arrived, or switched windows) ──
        if (p.arriveAt && now >= p.arriveAt) {
          p.arriveAt = 0;
          p.x = rand(bounds.left, maxX);
          const landed = fly && info.lands && drowsy(info, hour);
          p.y = fly && !landed ? p.alt : 0;
          p.aloft = p.y > 0;
          p.grounded = p.y === 0;
          p.launch = p.vy = p.effort = p.tilt = 0;
          p.stood = 0;
          p.dir = Math.random() < 0.5 ? 1 : -1;
          poof(wrap.current, p.x, p.y);
          p.hidden = false;
          p.napOnBreak = p.falling = false;
          p.drowse = p.down = 0;
          p.ledge = p.goalLedge = null;
          p.leap = null;
          p.base = 0;
          endPowers(p);
          for (const c of p.kids) c.x = p.x + W / 2;
          start(p, 'spawn', 900);
          if (Math.random() < 0.5) say(p, pick(HELLOS), 1100);
        }
        if (p.hidden) {
          if (p.el) p.el.style.opacity = '0';
          continue;
        }
        if (p.el) p.el.style.opacity = '';

        p.t += dt;
        const sleepy = drowsy(info, hour);
        const others = seen.filter((q) => q !== p);
        const friends = others.filter((q) => q.info.move !== 'fly' && !RUNNING.includes(q.mode) && !q.ledge && q.mode !== 'leap');

        // You'd rather they stayed off your windows: anyone heading for one forgets about it, and anyone up there gets down.
        if (!perches) {
          if (p.goalLedge && p.mode !== 'leap') p.goalLedge = null;
          if (p.ledge && !fly && p.mode !== 'leap' && p.mode !== 'act') {
            if (p.down <= 0) descend(p);
            else if (p.mode !== 'idle') start(p, 'idle', 3000); // (wakes up first)
          } else if (p.ledge && fly) {
            p.ledge = null;
            p.grounded = false;
            start(p, 'walk', rand(2000, 4000));
          }
        }

        // ── Up on a window: follow it as the page scrolls; hop down if it goes away ──
        let on: Ledge | null = null;
        if (p.ledge) {
          on = modal ? null : ledgeOf(p.ledge, ceiling);
          if (!on) {
            if (fly) {
              p.ledge = null;
              p.grounded = false;
              start(p, 'walk', rand(2000, 4000));
            } else leapTo(p, clampX(p.x), 0, null, true); // whoops: down it goes
          } else if (p.mode !== 'leap' && (p.x < on.left - FOOTING || p.x > on.right + FOOTING)) {
            // The window has moved, or shrunk, out from under it: nobody stands on thin air.
            on = null;
            if (fly) {
              p.ledge = null;
              p.grounded = false;
              start(p, 'walk', rand(2000, 4000));
            } else leapTo(p, clampX(p.x), 0, null, true);
          } else if (!fly) p.base = on.y;
        }

        // ── The plan's breaks: gather into a pile and nap; wake up when it's over ──
        if (breakNow && !p.napOnBreak && p.ledge && !fly && !['leap', 'happy', 'greet'].includes(p.mode)) {
          endAct(p);
          descend(p); // down from the window first, then off to the pile
        } else if (breakNow && !p.napOnBreak && !['greet', 'happy', 'spawn', 'gather', 'leap'].includes(p.mode)) {
          p.ledge = null;
          endAct(p);
          pile ??= makePile();
          if (p.kind === 'bird' && pile.host && !pile.host.hidden) {
            start(p, 'perch', 3_600_000, pile.host); // the bird naps on the host's head
            p.napOnBreak = true;
          } else {
            start(p, 'gather', 60_000);
            p.goal = pile.spots.get(p) ?? clampX(pile.x + rand(-W, W));
          }
        } else if (!breakNow && p.napOnBreak) {
          p.napOnBreak = false;
          start(p, fly ? 'walk' : 'play', 1100);
          say(p, '!', 900);
        }

        // You changed your mind (deleted what it's on its way to, say, or undid it): it stops, and has a look round for it.
        if (p.cue?.ids && calledOff(p.kind, p.cue.ids, getState().assignments)) endCue(p);
        if (p.mode === 'act' && p.act?.ids && calledOff(p.kind, p.act.ids, getState().assignments) && !tooLate(p.kind, p.act.mem, p.act.dots)) {
          endAct(p);
          p.rise = 0; // (if it's up in the air, it just drops)
          (p.grounded = false), (p.vy = 0);
          start(p, fly && !info.lands ? 'walk' : 'idle', 3600);
          p.lostAt = now;
          say(p, '?', 700);
        }
        if (p.lostAt && (p.mode === 'idle' || p.mode === 'walk')) {
          const since = now - p.lostAt;
          const glance = (ms: number) => since >= ms && since - dt * 1000 < ms;
          if (!fly && (glance(800) || glance(1400))) p.dir = p.dir === 1 ? -1 : 1;
          if (since > 1500) say(p, NEVER_MIND[p.kind] ?? 'oh. never mind!', 1700), (p.lostAt = 0);
        } else p.lostAt = 0;

        if (p.act && p.mode !== 'act') endAct(p); // (interrupted: tidy up)
        else if (!p.act && p.mode === 'act') start(p, 'idle', rand(1500, 3500)); // (its move was called off, say by a change to the line-up)
        // ── Its special move: starts once it's down on the ground with nothing else going on ──
        if (p.cue && p.act?.habit) endAct(p), start(p, 'idle', 500); // (drops what it was doing)
        if (p.cue && !p.act) {
          if (modal) p.cue.until = Math.max(p.cue.until, now + 4000); // (waits for a dialog to close)
          const busy = modal || breakNow || p.napOnBreak || !!p.split || !!p.shift || p.mode === 'spawn' || p.mode === 'leap' || p.mode === 'rebirth' || p.mode === 'swoop' || p.breath;
          // On its feet first: out of bed, and down from mid-hop.
          const ready = p.down <= 0 && (fly || p.y < 1);
          if (now > p.cue.until) endCue(p);
          else if (!busy && !ready) {
            if (p.mode === 'sleep' || !fly) if (p.mode !== 'idle') start(p, 'idle', 3000);
          }
          else if (!busy && p.ledge && !fly) descend(p);
          else if (!busy) beginAct(p, others);
        }

        // Lost the friend it was with (switched away, or taken out of the line-up)?
        if (p.target && (p.target.hidden || !all.includes(p.target)) && ['chase', 'flee', 'visit', 'perch'].includes(p.mode)) {
          p.napOnBreak = false;
          start(p, 'walk', rand(2000, 4000));
        }
        // The bird hops off a friend who starts running about.
        if (p.mode === 'perch' && !p.napOnBreak && p.target && (p.target.split || [...RUNNING, 'happy', 'play', 'roll'].includes(p.target.mode))) {
          start(p, 'walk', rand(2500, 4000));
          p.alt = rand(24, 52);
          say(p, '!', 700);
        }

        // ── Kitsune powers: fox fire, and slipping into another shape for a few seconds ──
        if (p.kind === 'kitsune') {
          const sh = p.shift;
          if (sh) {
            if (!p.as && now >= sh.at) {
              p.as = sh.to;
              sh.at = now;
              sh.back = now + rand(2000, 5000);
              say(p, PETS.find((q) => q.id === sh.to)!.sound, 1200);
            } else if (p.as && now >= sh.back) {
              p.as = p.shift = null;
              p.hover = 0;
              p.powerAt = now + nextShow(p.kind);
              say(p, pick(['hehe', 'kon!', 'ta-da!', '♪']), 1200);
            } else if (p.as && !sh.poofedBack && now >= sh.back - SWAP) {
              sh.poofedBack = true;
              poof(wrap.current, p.x, p.base + p.y + p.hover);
            }
          } else if (now >= p.powerAt && !still && !breakNow && !p.napOnBreak && !p.fireAt && (p.mode === 'idle' || p.mode === 'walk' || (p.mode === 'greet' && !p.target && now >= p.until))) {
            if (Math.random() < 0.5) {
              p.shift = { to: pick(PETS.filter((q) => q.id !== 'kitsune')).id, at: now + SWAP, back: Infinity, poofedBack: false };
              start(p, 'walk', 5500); // gets about in its new shape
              poof(wrap.current, p.x, p.base + p.y);
            } else {
              start(p, 'cast', (FIRE_CIRCLE + FIRE_OFF) * 1000);
              foxFire(p);
              notice(p, 'foxfire', p.x + W / 2);
              p.powerAt = now + nextShow(p.kind);
              say(p, pick(['✦', 'kon…', '~']), 1200);
              // Anyone close by is impressed.
              for (const q of others)
                if (q.ledge === p.ledge && (q.mode === 'idle' || q.mode === 'walk') && Math.abs(q.x - p.x) < W * 2.5) {
                  q.dir = q.x < p.x ? 1 : -1;
                  say(q, pick(['ooh!', '!', 'wow']), 1300);
                }
            }
          }
        }

        // ── Everyone else's habits ──
        const free = !still && !breakNow && !p.napOnBreak && (p.mode === 'idle' || p.mode === 'walk' || (p.mode === 'greet' && !p.target && now >= p.until));
        if (free && now >= p.powerAt && !p.split && p.kind !== 'kitsune') {
          p.powerAt = now + nextShow(p.kind);
          if (p.kind === 'phoenix') {
            p.ashAt = p.burst = 0;
            start(p, 'rebirth', 1e9);
          } else if (p.kind === 'panda' && study) p.cue = { n: 1, until: now + 8000 }; // back to its bamboo
          else if (p.kind === 'raccoon' || (p.kind === 'panda' && (p.ledge || Math.random() < 0.6))) {
            start(p, 'munch', rand(4500, 7500));
            say(p, p.kind === 'panda' ? 'bamboo!' : pick(['a cookie!', 'ooh, snack']), 1300);
          } else if (p.kind === 'panda') start(p, 'roll', TURN * 2000);
          else if (p.kind === 'otter') {
            start(p, 'munch', rand(5500, 8000));
            say(p, pick(['my best pebble', '♪', 'watch this']), 1300);
            notice(p, 'juggle', p.x + W / 2);
          } else if (p.kind === 'bat') {
            p.calls = 0;
            start(p, 'cast', 2400);
            notice(p, 'echo', p.x + W / 2);
          } else if (p.kind === 'mimic') {
            p.sprungAt = 0;
            start(p, 'cast', 7500);
            kick(wrap.current, p.x + W / 2, p.base + 2, p.dir, 'dust');
            notice(p, 'chest', p.x + W / 2);
          } else if (p.kind === 'baku') {
            // Is anybody dreaming?
            const dreamer = others
              .filter((q) => q.down >= 1 && !q.ledge && q.base + q.y < 3 && q.kind !== 'ghost')
              .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
            if (dreamer) {
              p.act = { at: now, n: 0, mem: {}, props: new Map(), react: { how: NIBBLE, power: 'dream', from: dreamer, x: null } };
              start(p, 'act', 1e9);
              notice(p, 'dream', p.x + W / 2);
            } else {
              start(p, 'munch', 2600); // has a sniff about for one
              say(p, pick(['any bad dreams?', '*sniff*', 'hungry…']), 1600);
              p.powerAt = now + rand(9000, 14_000);
            }
          }
          else if (HABITS[p.kind]) {
            p.act = { at: now, n: 0, mem: {}, props: new Map(), habit: true };
            if (fly) p.ledge = null;
            start(p, 'act', 1e9);
          } else if (p.kind === 'unicorn' || p.kind === 'axolotl') {
            start(p, 'cast', 2600);
            say(p, p.kind === 'unicorn' ? '✨' : 'blub blub', 1300);
            notice(p, p.kind === 'unicorn' ? 'horn' : 'bubbles', p.x + W / 2);
          } else if (p.kind === 'dragon') {
            if (Math.random() >= 0.2 || !swoop(p)) breathe(p); // mostly just breathes fire where it is
          } else if (p.kind === 'cerberus' && p.el && Math.random() < 0.2) {
            // A burst of flame, and it's three wolves.
            const at = now + SWAP;
            const end = at + rand(4000, 6500);
            p.split = { at, end, merging: false, howl: false, twins: [] };
            poof(wrap.current, p.x, p.base + p.y, true);
            start(p, 'walk', end - now + 600);
            p.socialAt = Math.max(p.socialAt, end + 2000); // busy running about
            p.powerAt = end + nextShow(p.kind);
            say(p, 'awoo!', 1300);
            notice(p, 'howl', p.x + W / 2);
          } else if (p.kind === 'cerberus') {
            p.barks = 0;
            start(p, 'cast', 2100);
          }
        }
        if (p.mode === 'cast' && p.kind === 'cerberus' && p.barks < 3 && p.t > 0.1 + p.barks * 0.6) say(p, ['woof!', 'arf!', 'WOOF!'][p.barks++], 550);
        if (p.mode === 'cast' && p.kind === 'bat' && p.calls < 3 && p.t > 0.25 + p.calls * 0.6) {
          p.calls++;
          sonar(wrap.current, p.x + W / 2 + p.dir * 16, p.base + p.y + H * 0.58, p.dir);
          say(p, 'eep!', 400);
        }
        // Nobody fell for it.
        if (p.mode === 'cast' && p.kind === 'mimic' && !p.sprungAt && now >= p.until - 60 && !others.some((o) => o.act?.react?.from === p)) say(p, pick(['hehe', '…nobody?', '*creak*']), 1200);
        if (p.split && !p.split.merging && now >= p.split.end - SWAP) {
          p.split.merging = true; // …and back to one
          poof(wrap.current, p.x, p.base + p.y, true);
        }
        if (p.split && now >= p.split.end) {
          for (const w of p.split.twins) w.el.remove();
          p.split = null;
          p.fusedAt = now;
          if (p.mode === 'walk') start(p, 'idle', 1500); // stands its ground while it swells
          say(p, 'woof! x3', 1200);
        }
        /** Split into three right now? (The flames hide the change.) */
        const three = !!p.split && now >= p.split.at;
        if (p.kind === 'otter' && p.mode === 'munch' && p.hop === -1 && p.t >= 0.4) {
          p.hop = 0; // …with its head where its back was
          p.dir = p.dir === 1 ? -1 : 1;
          kick(wrap.current, p.x + W / 2, p.base + 6, p.dir, 'bubbles');
        }
        if (p.mode === 'munch' && (p.kind === 'raccoon' || p.kind === 'panda') && Math.random() < dt * 0.5) say(p, pick(['*munch*', '*nom*', '*crunch*']), 800);
        // The ghost drifts up behind someone… boo!
        if (p.kind === 'ghost' && free && now >= p.socialAt) {
          const q = others.find((o) => o.info.move !== 'fly' && (o.mode === 'idle' || o.mode === 'walk') && Math.abs(o.x - p.x) < W * 0.7 && Math.abs(o.base + o.y - p.y) < H * 1.5);
          if (q) {
            p.socialAt = now + rand(14_000, 28_000);
            q.socialAt = Math.max(q.socialAt, now + 4000);
            p.dir = q.x >= p.x ? 1 : -1;
            start(p, 'cast', 1300);
            say(p, 'boo!', 1200);
            q.dir = q.x < p.x ? 1 : -1;
            notice(p, 'boo', p.x + W / 2, { only: q });
            if (!q.act) {
              start(q, 'play', 900);
              say(q, pick(['eek!', '!!', 'ah!']), 1100);
            }
          }
        }
        // The phoenix: lands, blazes, burns down to ash, peeks out, and rises again.
        if (p.mode === 'rebirth' && p.ashAt) {
          const at = (now - p.ashAt) / 1000;
          if (p.burst === 0 && at >= ASH - 0.14) (p.burst = 1), poof(wrap.current, p.x, p.y, true);
          else if (p.burst === 1 && at >= PEEK) (p.burst = 2), say(p, 'peep?', 900);
          else if (p.burst === 2 && at >= RISE - 0.14) (p.burst = 3), poof(wrap.current, p.x, p.y, true);
          else if (at >= RISE) {
            p.ledge = null;
            start(p, 'happy', 1800); // up with a loop-the-loop
            say(p, p.fresh ? 'fresh start!' : 'reborn!', 1400);
            p.fresh = false;
          }
        }
        /** What it looks like (and how that gets around): itself, unless it's a kitsune in disguise. */
        const look = p.as ?? p.kind;
        const lookInfo = p.as ? PETS.find((q) => q.id === p.as)! : info;
        const flutter = !!p.as && lookInfo.move === 'fly'; // disguised as a flier: flutters low over the ground
        const gait = flutter ? 'walk' : lookInfo.move;
        const gaits = !fly && !flutter && !still ? GAITS[look] : undefined;
        const runs = gaits && p.tall ? { ...gaits, stride: gaits.stride * longer(p.tall) * p.big } : gaits;

        // ── What to do next ──
        if (!p.napOnBreak && now >= p.until) {
          const r = Math.random();
          const q = p.target;
          if (p.mode === 'greet' && q && p.lead) {
            // Finished saying hi: a game of tag, or sit together a while.
            if (p.then === 'tag' && !still && !q.hidden) {
              start(p, 'chase', rand(2600, 4200), q);
              start(q, 'flee', p.until - now + 400, p);
            } else {
              start(p, 'idle', rand(3000, 6000), q);
              if (q.mode === 'greet') start(q, 'idle', rand(3000, 6000), p);
            }
          } else if (p.mode === 'swoop') {
            start(p, 'walk', rand(3000, 6000)); // flies on
          } else if (p.tired) {
            start(p, 'sleep', rand(8000, 18_000)); // it has got its breath back: time for that nap
          } else if (sleepy && (p.mode === 'sleep' ? r < 0.65 : r < 0.45)) {
            if (LIVELY.includes(p.mode)) sitFirst(p);
            else start(p, 'sleep', rand(10_000, 24_000)); // past its bedtime (or not up yet): dozes a lot
          } else if (p.mode === 'sleep') {
            start(p, 'idle', rand(1400, 2800)); // wakes up, and has a look round before it goes anywhere
          } else if (p.ledge && !fly) {
            // Up on a window: sit, nap, stroll along it, or hop back down.
            if (r < 0.38) start(p, 'idle', rand(4000, 10_000));
            else if (r < 0.5) start(p, 'sleep', rand(6000, 14_000));
            else if (r < 0.74 && !still) {
              start(p, 'walk', rand(1500, 4000));
              if (Math.random() < 0.5) p.dir = p.dir === 1 ? -1 : 1;
            } else descend(p);
          } else if (fly && p.ledge && r < 0.45) {
            start(p, 'idle', rand(4000, 9000)); // stays on its window a while
          } else if (fly && !p.ledge && r < 0.22 && ledges.some((l) => roomAbove(l, p))) {
            const l = pick(ledges.filter((l) => roomAbove(l, p))); // flies up to sit on top of a window
            const goal = clampX(rand(...roomOn(l, p.big)));
            start(p, 'land', tripMs(p, goal, 1.3) + (l.y / WINGS[p.kind]!.up) * 1000);
            p.goalLedge = l.el;
            p.goal = goal;
          } else if (fly) {
            p.ledge = null;
            if (info.lands && info.id === 'bird' && r < 0.3 && friends.length) start(p, 'perch', rand(7000, 14_000), pick(friends));
            else if (info.lands && r < 0.55) start(p, 'idle', rand(3000, 7000)); // lands and sits a while
            else {
              start(p, still ? 'idle' : 'walk', rand(3000, 7000));
              if (Math.random() < 0.5) p.dir = p.dir === 1 ? -1 : 1;
              p.alt = rand(16, 52);
            }
          } else if (['walk', 'zoom', 'visit', 'chase', 'flee'].includes(p.mode)) {
            if (r < 0.36) start(p, 'idle', rand(2200, 5500));
            else if (r < 0.46 && !still) start(p, 'play', 1300);
            else if (r < 0.55 && !still) start(p, 'zoom', rand(2000, 3400) * (runs?.floats ? 1.6 : 1));
            else if (r < 0.6) LIVELY.includes(p.mode) ? sitFirst(p) : start(p, 'sleep', rand(7000, 11_000)); // a short nap
            else if (r < 0.68 && tryClimb(p)) {
              // off to jump up onto a window
            } else if (r < 0.78 && friends.length) {
              // Wander over to sit by a friend; the capybara is everyone's favourite.
              const capy = friends.find((f) => f.kind === 'capybara');
              start(p, 'visit', 9000, capy && Math.random() < 0.6 ? capy : pick(friends));
            } else {
              start(p, 'walk', rand(3000, 7000));
              if (Math.random() < 0.4) p.dir = p.dir === 1 ? -1 : 1;
            }
          } else if (!(r < 0.12 && !still && tryClimb(p))) {
            start(p, still ? 'idle' : 'walk', rand(3000, 7000));
            if (Math.random() < 0.5) p.dir = p.dir === 1 ? -1 : 1;
          }
        }

        // ── Sitting around ──
        if (p.mode === 'idle' && !still && !p.tired && p.down <= 0) {
          if (Math.random() < dt * 0.12) {
            const emote =
              look === 'owl' && night
                ? pick(['hoo', 'hoo hoo'])
                : look === 'bird' && isMorning(hour)
                  ? pick(['♪ tweet', '♪♪', 'tweet!'])
                  : look === 'kitsune' && night
                    ? pick(['✦', '~', 'kon'])
                    : look === 'capybara'
                      ? pick(['…', '♨', '~'])
                      : p.target
                        ? '♥'
                        : pick(EMOTES);
            say(p, emote, 1200);
          }
          if (!p.target && Math.random() < dt * 0.08) p.dir = p.dir === 1 ? -1 : 1; // a look the other way
          if (!fly && Math.random() < dt * 0.05) start(p, 'play', 1100, p.target); // a happy wiggle
          if (look === 'frog' && Math.random() < dt * 0.12) {
            p.snapUntil = now + 320; // a fly!
            if (Math.random() < 0.4) say(p, '*snap*', 900);
          }
        }

        // ── Meeting a friend: they turn to each other and say hi ──
        if (!fly && !still && (p.mode === 'walk' || p.mode === 'idle') && p.down <= 0 && now >= p.socialAt) {
          const q = others.find(
            (o) =>
              o.info.move !== 'fly' &&
              o.ledge === p.ledge &&
              (o.mode === 'walk' || o.mode === 'idle') &&
              now >= o.socialAt &&
              Math.abs(o.x - p.x) < W * 0.8,
          );
          if (q) {
            start(p, 'greet', 1500, q);
            start(q, 'greet', 1500, p);
            p.lead = true;
            p.then = Math.random() < 0.4 ? 'tag' : 'sit';
            p.dir = q.x >= p.x ? 1 : -1;
            q.dir = p.dir === 1 ? -1 : 1;
            p.socialAt = now + rand(20_000, 40_000);
            q.socialAt = now + rand(20_000, 40_000);
            say(p, lookInfo.sound, 1300);
            float(p, 'pet-heart', '♥');
            float(q, 'pet-heart', '♥');
          }
        }

        // ── Move ──
        const mult = (runs && RUNNING.includes(p.mode) ? runs.pace ?? 1 : 1) * ({ zoom: 2.6, chase: 2.2, flee: 2.3, gather: 1.3, climb: 1.2, land: 1.3, roll: 3.2 }[p.mode as string] ?? (fly && p.mode === 'happy' ? 1.6 : 1));
        let moving = ['walk', 'zoom', 'chase', 'flee', 'visit', 'gather', 'climb', 'land', 'roll'].includes(p.mode) || (fly && p.mode === 'happy');
        if (fly) {
          if (p.ledge && ['walk', 'zoom', 'chase', 'flee', 'visit', 'gather', 'land', 'perch', 'swoop'].includes(p.mode)) p.ledge = on = null; // off it goes
          if (p.grounded && p.mode !== 'gather') moving = false; // (not till it's taken off)
        }
        if (p.down > 0) {
          moving = false; // getting up first
          if (p.mode !== 'sleep' && p.mode !== 'leap') p.t = 0;
        }
        // You're pointing at it: if it's only out for a stroll, it stops and looks at you (for a moment: a mouse left lying there doesn't hold it up).
        const eyed = near.current?.p === p ? near.current : null;
        if (eyed && now - eyed.at < 2500) {
          if (p.mode === 'walk') {
            moving = false;
            if (Math.abs(eyed.x - (p.x + W / 2)) > 12) p.dir = eyed.x > p.x + W / 2 ? 1 : -1;
          }
        } else if (eyed && Math.abs(eyed.x - (p.x + W / 2)) > W / 2 + REACH.mouse) {
          p.el?.classList.remove('near'); // it's wandered off
          near.current = null;
          document.documentElement.classList.remove('pet-near');
        }
        // Where it may walk: along its window, or the ground.
        const [lo, hi] = on && !fly ? roomOn(on, p.big) : roomOn({ left: bounds.left, right: maxX }, fly ? p.big : 1);
        const target = (p.mode === 'climb' || p.mode === 'land') && p.goalLedge ? ledgeOf(p.goalLedge, ceiling) : null;
        if ((p.mode === 'climb' || p.mode === 'land') && !target) start(p, 'walk', rand(2000, 4000)); // the window went away
        let goal: number | null = null;
        if (target) goal = p.goal;
        if (p.mode === 'visit' && p.target) goal = clampX(p.target.x + (p.x < p.target.x ? -W * 0.7 : W * 0.7));
        if (p.mode === 'gather') goal = p.goal;
        if (p.mode === 'chase' && p.target) goal = p.target.x;
        if (goal !== null && !target) goal = Math.min(Math.max(goal, lo), hi);
        if (goal !== null) {
          const dx = goal - p.x;
          if (p.mode === 'land' && target) {
            // Waits beside its spot until it's high enough to come down onto the window from above.
            if (p.y > target.y + 12) p.above = true;
            else if (p.y < target.y - 2) p.above = false;
            if (!p.above && Math.abs(dx) < 30) moving = false;
          }
          if (Math.abs(dx) < 3) {
            moving = false;
            if (p.mode === 'visit' && p.target) {
              const q = p.target;
              start(p, 'idle', rand(4000, 8000), q);
              p.dir = q.x >= p.x ? 1 : -1;
              if (Math.random() < 0.5) float(p, 'pet-heart', '♥');
            } else if (p.mode === 'gather' && (!fly || p.y < 3)) {
              p.mode = 'sleep';
              p.napOnBreak = true;
              p.t = 0;
            } else if (p.mode === 'climb' && target) {
              leapTo(p, Math.min(Math.max(p.x + p.dir * 6, roomOn(target, p.big)[0]), roomOn(target, p.big)[1]), target.y, target.el); // up, over the edge, and down onto it
              moving = false;
            } else if (p.mode === 'land' && target && p.above && p.y - target.y < 2) {
              on = target; // (from this very frame, or it'd start sinking to the ground)
              p.ledge = target.el; // touched down on the window
              p.goalLedge = null;
              p.y = target.y;
              start(p, p.kind === 'dragon' && Math.random() < 0.6 ? 'sleep' : 'idle', rand(5000, 12_000));
            }
          } else p.dir = dx > 0 ? 1 : -1;
        }
        // Tag: one sets off away from the other (and doubles back at the edge, rather than running on the spot); the other gives it a head start.
        if (p.mode === 'flee' && p.target && !p.hop) (p.hop = 1), (p.dir = p.x < p.target.x ? -1 : 1);
        if (p.mode === 'chase' && p.target && !p.hop) {
          if (p.t < 0.6 && Math.abs(p.target.x - p.x) < W * 0.6) moving = false;
          else p.hop = 1;
        }
        // Tag! (Caught.)
        if (p.mode === 'chase' && p.target && p.t > 0.6 && Math.abs(p.target.x - p.x) < W * 0.35) {
          const q = p.target;
          start(p, 'play', 1100, q);
          start(q, 'play', 1100, p);
          say(p, 'tag!', 1100);
          say(q, pick(['hehe', 'eep!', '♪']), 1100);
        }

        /** Running flat out right now? Its gait, and how far through the stride it is (0–1). */
        const run = runs && moving && RUNNING.includes(p.mode) ? runs : undefined;
        let hopH = 0;
        if (moving && !still) {
          let v = info.speed * mult * (1 + 0.25 * p.size); // (longer legs get there sooner)
          if (gait === 'hop' && !run) {
            // Hops: in the air 60% of the time, a little pause on the ground between.
            p.phase += dt * (mult > 1.5 ? 2.3 : 1.5);
            const f = p.phase % 1;
            hopH = f < 0.6 ? Math.sin((Math.PI * f) / 0.6) : 0;
            v = f < 0.6 ? v / 0.6 : 0;
          }
          const x = p.x;
          p.x += p.dir * v * dt;
          p.dist += v * dt;
          // At the edge it turns round. (Past it already, say because it has just grown? It walks back in.)
          if (p.x <= lo) (p.x = Math.max(p.x, Math.min(x, lo))), (p.dir = 1);
          if (p.x >= hi) (p.x = Math.min(p.x, Math.max(x, hi))), (p.dir = -1);
        } else if (gait === 'hop') p.phase = 0.7;
        if (p.mode !== 'leap' && p.mode !== 'act') {
          // Never a sudden jump back inside: it shuffles in.
          const step = 90 * dt;
          if (p.x < lo) p.x = Math.min(p.x + step, lo);
          else if (p.x > hi) p.x = Math.max(p.x - step, hi);
        }

        const stride = run ? (p.dist / run.stride) % 1 : 0;

        // ── Height, squash & stretch, tilt ──
        let bob = 0;
        let sx = 1;
        let sy = 1;
        let rot = 0;
        let perched = false;
        const bouncy = p.mode === 'happy' || p.mode === 'play' || p.mode === 'greet';
        /** Height of whatever a flier would land on here: its window, the one it's heading for, or the ground. */
        const floor = on ? on.y : p.mode === 'land' && target ? target.y : 0;
        const [x0, y0, was] = [p.x, p.y, p.mode]; // (last frame's place)
        /** Its special move says where it is and how to draw it, until it's finished. */
        let shot: Frame | null = null;
        if (p.mode === 'act') {
          shot = p.act && (p.act.react ? p.act.react.how.move(reactStageFor(p, dt)) : p.act.dots ? DOT_ACTS[p.kind]!(dotStageFor(p, dt)) : (p.act.habit ? HABITS : ACTS)[p.kind]!(stageFor(p, dt)));
          if (shot) {
            (sx = shot.sx ?? 1), (sy = shot.sy ?? 1), (rot = shot.rot ?? 0), (bob = shot.bob ?? 0);
            p.x = on && !fly ? Math.min(Math.max(p.x, Math.min(lo, x0)), Math.max(hi, x0)) : clampX(p.x); // (up on a window, it keeps to it)
          } else if (p.act) {
            endAct(p);
            if (!fly) p.y = 0;
            (p.grounded = false), (p.vy = 0);
            start(p, fly && !info.lands ? 'walk' : 'idle', rand(1500, 3500));
            if (p.kind === 'panda') p.powerAt = now + rand(22_000, 40_000);
          }
        }
        if (shot) {
          // (all done above)
        } else if (p.mode === 'leap' && p.leap) {
          // Jumping up onto a window (or down): an arc, following the window if the page scrolls.
          let lp = p.leap;
          if (lp.to) {
            const l = modal ? null : ledgeOf(lp.to, ceiling);
            if (l) lp.y1 = l.y;
            else {
              lp = p.leap = { x0: p.x, y0: p.y, x1: clampX(p.x), y1: 0, to: null, fall: true, tall: p.tall, big: p.big, mem: {} }; // it went away: down it goes
              p.t = 0;
            }
          }
          const f = still
            ? null
            : jump(p.kind, p.t, lp, {
                kick: (x, y, color) => kick(wrap.current, x, y, Math.random() < 0.5 ? 1 : -1, 'dust', color),
                thud: (x, y) => gust(wrap.current, x, y, false),
              });
          if (f) {
            (p.x = f.x), (p.y = f.y);
            if (f.dir) p.dir = f.dir;
            (sx = f.sx ?? 1), (sy = f.sy ?? 1), (rot = f.rot ?? 0);
            shot = p.as ? { ...f, pose: { ...f.pose, pose: f.pose.pose === 'sit' ? 'sit' : flutter ? 'walk' : 'jump', step: Math.floor(now / 90) % 4 } } : f; // (disguised, it may not know those moves)
          } else {
            p.x = lp.x1;
            p.ledge = lp.to;
            p.base = lp.to ? lp.y1 : 0;
            p.y = 0;
            p.leap = null;
            start(p, 'idle', rand(2500, 6000));
            if (p.ledge && Math.random() < 0.5) say(p, pick(['!', '♪', 'ta-da!', ':3']), 1000);
            else if (lp.fall) say(p, pick(['phew', '…meant to do that', 'whoa']), 1300);
            else if (!p.ledge && Math.random() < 0.4) say(p, pick(LANDED[p.kind] ?? ['hup!']), 1000);
          }
        } else if (fly && p.mode === 'perch' && p.target) {
          // Flutter over to the friend's head, then ride along.
          const spot = perchSpot(p.target);
          const dx = spot.x - p.x;
          const dy = spot.y - p.y;
          if (Math.hypot(dx, dy) < 3) {
            p.x = spot.x;
            p.y = spot.y;
            p.dir = p.target.dir;
            perched = true;
          } else {
            const k = Math.min(dt * 3, 1);
            const mx = dx * k + Math.sign(dx) * Math.min(Math.abs(dx), 30 * dt), my = dy * k;
            const slow = Math.min((230 * dt) / Math.max(Math.hypot(mx, my), 0.01), 1);
            p.x += mx * slow;
            p.y += my * slow;
            (p.grounded = false), (p.vy = 0);
            p.dir = dx >= 0 ? 1 : -1;
            if (!still) bob = Math.sin((now + p.seed) / 200) * 2;
          }
        } else if (fly) {
          const landing =
            p.mode === 'sleep' || p.mode === 'rebirth' || (info.lands && p.mode === 'idle') || (p.mode === 'cast' && !p.aloft && p.kind === 'dragon') || (p.ledge && p.mode === 'idle') || (p.mode === 'gather' && Math.abs(p.goal - p.x) < 24);
          const nearGoal = p.mode === 'land' && p.above && Math.abs(p.goal - p.x) < 30;
          const aim = landing || nearGoal ? floor : on ? on.y + (p.mode === 'happy' ? 40 : 18) : p.mode === 'happy' ? p.alt + 22 : p.mode === 'play' ? p.alt + 10 : Math.max(p.alt, p.mode === 'land' ? floor + 20 : 0);
          const down = landing || nearGoal;
          const w = WINGS[p.kind]!;
          if (p.mode === 'swoop' && p.swoop) {
            p.grounded = false;
            p.launch = p.vy = p.effort = p.tilt = 0;
            // Up, then down in a dive, level and low over the ground, and back up into the air.
            const sw = p.swoop;
            const t = SWOOP - (p.until - now) / 1000;
            const dive = (t - CLIMB) / DIVE;
            const pull = (t - CLIMB - DIVE - SPRAY) / PULL;
            p.x = sw.x0 + (sw.x1 - sw.x0) * swoopAcross(Math.max(t, 0));
            p.y = pull > 0 ? LOW + (p.alt - LOW) * smooth(pull) : dive > 0 ? sw.top + (LOW - sw.top) * smooth(dive) : sw.y0 + (sw.top - sw.y0) * smooth(t / CLIMB);
            // Nose up as it climbs, down in the dive.
            if (pull > 0) rot = -12 * Math.sin(Math.PI * Math.min(pull, 1));
            else if (dive > 0) rot = 9 * Math.sin(Math.PI * Math.min(dive, 1));
            else rot = -10 * Math.sin(Math.PI * Math.max(t / CLIMB, 0));
            if (pull > 0 && !sw.pulledUp) {
              sw.pulledUp = true;
              gust(wrap.current, p.x + W / 2, 0, true, 1.35); // its wings beat hard, right over the ground
            }
          } else {
            // Sitting: gathers itself, then pushes off.
            const gapUp = aim - p.y;
            if (p.grounded && down && Math.abs(p.y - floor) < 40) {
              p.y = floor; // (sticks to its window as the page scrolls)
              p.launch = p.vy = 0;
            } else if (p.grounded && p.down > 0) {
              p.launch = p.vy = 0; // (still getting up)
            } else if (p.grounded && !still && w.crouch) {
              p.launch ||= now;
              const u = (now - p.launch) / 1000 / w.crouch;
              if (u < 0.6) (sx = 1 + 0.14 * smooth(u / 0.35)), (sy = 1 - 0.2 * smooth(u / 0.35)); // down on its haunches…
              else (sx = 0.95), (sy = 1.06); // …and up, wings thrown high
              if (u >= 1) {
                p.grounded = false;
                p.launch = 0;
                p.vy = w.up * (gapUp > 0 ? 0.9 : 0.75); // (off a window: a hop up, then it glides down)
                p.beat = 0.1; // straight into a downstroke
                if (p.kind === 'dragon') {
                  p.aloft = true;
                  gust(wrap.current, p.x + W / 2, p.y, true, 1.35);
                } else kick(wrap.current, p.x + W / 2, p.y + 2, p.dir, 'dust');
              }
            } else p.grounded = false;
            if (!p.grounded) {
              // In the air: speeds up and slows down as fast as its wings can manage, heaved up by each downstroke.
              p.launch = 0;
              const gap = aim - p.y;
              let v = Math.min(Math.max(gap * 2.5, -w.down), w.up);
              if (down && gap < 0) v = Math.min(v, -30); // (doesn't hang about just above it)
              const most = 620 * dt;
              p.vy += Math.min(Math.max(v - p.vy, -most), most);
              p.effort += (Math.min(Math.max((p.vy - 25) / 70, 0), 1) - p.effort) * Math.min(dt * 9, 1);
              const braking = p.vy < -22 && gap > -64;
              const before = p.beat;
              p.beat += dt / (w.beat * (braking ? 0.8 : 2 - p.effort));
              p.y += p.vy * (p.vy > 0 && !still ? 1 + w.heave * p.effort * Math.sin(2 * Math.PI * (p.beat - 0.08)) : 1) * dt;
              if (!still && (p.effort > 0.6 || braking) && Math.floor(p.beat - 0.4) > Math.floor(before - 0.4)) {
                if (p.kind === 'dragon' && p.y - floor > 14) downdraft(wrap.current, p.x + W / 2, p.y - 4);
                if (p.kind === 'phoenix') for (let i = 0; i < 4; i++) ember(p.x + rand(0.2, 0.8) * W, p.y + rand(10, 26), { vx: rand(-26, 26), vy: rand(-50, -10) });
              }
              if (down && p.y <= floor + 0.5) {
                p.grounded = true;
                p.y = floor;
                p.vy = p.effort = 0;
                p.touchAt = now;
              } else if (p.vy < -55 && !braking && !moving && (p.mode === 'idle' || p.mode === 'sleep')) {
                // Coming down to rest: glides forward as it sinks, not straight down.
                p.x += p.dir * info.speed * 1.4 * dt;
                if (p.x <= lo || p.x >= hi) (p.x = Math.min(Math.max(p.x, lo), hi)), (p.dir = p.x <= lo ? 1 : -1);
              }
            }
          }
          if (p.grounded && !p.launch && now < p.touchAt + 260 && !still && w.crouch) {
            const k = 1 - smooth((now - p.touchAt) / 260); // knees bend as it takes its weight
            (sx = 1 + 0.12 * k), (sy = 1 - 0.16 * k);
          }
          if (p.mode === 'rebirth' && !p.ashAt && p.y - floor < 2) {
            p.ashAt = now;
            if (!p.ledge) notice(p, 'rebirth', p.x + W / 2);
          }
          // The dragon's great wings: a blast of wind as it pushes off, and another as it touches down.
          if (p.kind === 'dragon' && p.mode !== 'spawn') {
            if (!p.aloft && down) p.stood = floor;
            if (!p.aloft && !down && p.y - p.stood > 3) {
              p.aloft = true;
              if (!still) gust(wrap.current, p.x + W / 2, p.stood, true, 1.35);
            } else if (p.aloft && down && Math.abs(p.y - floor) < 9) {
              p.aloft = false;
              p.stood = floor;
              if (!still) gust(wrap.current, p.x + W / 2, floor, false, 1.35);
            }
          }
          if (p.y - floor > 3 && !still && p.mode !== 'swoop') bob = Math.sin((now + p.seed) / 260) * 3 * (1 - p.effort) * Math.min((p.y - floor) / 24, 1);
          if (p.mode === 'happy' && !still) {
            // A loop-the-loop.
            const u = Math.min(Math.max((p.t - 0.2) / 0.9, 0), 1);
            rot = -360 * (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
          } else if (p.mode !== 'swoop' && !still && w.crouch) {
            // Nose up to climb, down to glide, and reared back to brake as it lands.
            const brake = p.vy < -22 && p.y - aim < 64;
            const lean = p.grounded ? 0 : p.effort > 0.15 ? -24 * p.effort : brake ? -17 : p.vy < -55 ? 9 : moving && (p.kind === 'dragon' || p.kind === 'phoenix') ? -6 : 0;
            p.tilt += (lean - p.tilt) * Math.min(dt * (p.grounded ? 14 : 6), 1);
            rot = p.tilt;
          }
        } else if (run) {
          p.y = runHeight(run, stride);
          const f = Math.floor(stride * RUN_FRAMES);
          if (f !== p.stride) {
            p.stride = f;
            // Pushing off: the feet kick something up behind them. (The duck's feet take turns; swimmers just leave a trail.)
            if (f === 2 || (run.air === 0 && f === 5)) kick(wrap.current, p.x + W / 2 - p.dir * W * 0.2, p.base + (run.kicks === 'bubbles' ? 12 : 2), p.dir, run.kicks === 'embers' && dress[look] === 'underworld' ? 'foxfire' : run.kicks); // (blue, from below)
          }
        } else if (gait === 'hop' && moving && !still) {
          p.y = hopH * (look === 'frog' ? 20 : 13) * (mult > 1.5 ? 1.3 : 1);
          if (look === 'frog' && RUNNING.includes(p.mode)) {
            if (hopH === 0) (sx = 1.1), (sy = 0.9); // (its leap has its own frames)
          } else if (hopH === 0 || hopH < 0.12) (sx = 1.12), (sy = 0.88); // crouched / landing
          else (sx = 0.95), (sy = 1.06);
        } else if (bouncy && !still) {
          const rate = p.mode === 'happy' ? 2.4 : p.mode === 'play' ? 2 : 1.6;
          const height = p.mode === 'happy' ? 18 : p.mode === 'play' ? 10 : 6;
          const u = p.t * rate;
          const hop = Math.floor(u);
          const h = Math.abs(Math.sin(Math.PI * u));
          const left = (p.until - now) / 1000;
          if (p.mode === 'greet' && hop >= 1) p.y = 0; // greet: one little hop
          else if (hop > 0 && (hop + 1) / rate - p.t > left + 0.03) p.y = 0; // (no time for another: it'd be cut off in mid-air)
          else {
            p.y = h * height;
            if (hop !== p.hop) {
              p.hop = hop;
              if (p.mode === 'happy' && hop % 2 === 1) p.dir = p.dir === 1 ? -1 : 1; // a twirl between hops
            }
            if (h < 0.14) (sx = 1.14), (sy = 0.86); // squash on landing
            else (sx = 0.95), (sy = 1.07); // stretch in the air
          }
        } else {
          p.y = 0;
        }
        // A hop that was cut short (time's up, or something else came along): it falls the rest of the way, and its knees bend as it lands.
        if (fly || shot || still || was === 'leap' || p.mode === 'leap') p.falling = false;
        else {
          if (!p.falling && (y0 - p.y > Math.max(330 * dt, 1.5) || (p.rise > 30 && p.y < 0.1 && y0 > 1.5))) {
            p.falling = true;
            p.vy = Math.min(Math.max(p.rise, -160), 60);
          }
          if (p.falling) {
            p.vy -= GRAVITY * dt;
            const y = y0 + p.vy * dt;
            if (y > p.y) p.y = y;
            else (p.falling = false), (p.touchAt = now);
          }
          if (!p.falling && now < p.touchAt + 200) {
            const k = Math.sin(Math.PI * Math.min((now - p.touchAt) / 200, 1));
            (sx *= 1 + 0.12 * k), (sy *= 1 - 0.14 * k);
          }
          if (dt > 0) p.rise = (p.y - y0) / dt;
        }

        // ── Going to sleep: once it's settled it gets drowsy, then lies down. Waking up, it gets to its feet before anything else ──
        const settled = fly ? perched || (p.grounded && p.y - floor < 3) : !p.falling && p.y < 1;
        const soaking = look === 'capybara' && p.napOnBreak;
        const bed = !shot && settled && !soaking && (p.mode === 'sleep' || (perched && p.napOnBreak));
        p.drowse = bed ? p.drowse + dt : 0;
        if (shot || p.mode === 'leap') p.down = 0;
        else if (still) p.down = bed ? 1 : 0;
        else p.down = Math.min(Math.max(p.down + (bed && (p.down >= 1 || p.drowse > DROWSY) ? dt / LIE : -dt / RISE_UP) / (SETTLES.includes(look) ? 2 : 1), 0), 1);
        const lying = p.down >= 0.5;
        /** Sitting there trying to keep its eyes open: a slow blink, a yawn, another, and they stay shut. */
        const dozing = bed && !lying ? p.drowse : 0;
        const yawning = dozing > YAWN[0] && dozing < YAWN[1];
        const heavy = (dozing > 0.35 && dozing < 0.6) || yawning || dozing > 1.6;

        if (!still && ['idle', 'sleep', 'spawn'].includes(p.mode)) {
          // Breathing: slower and deeper the further gone it is.
          p.lungs += (dt * 1000) / (360 + 160 * p.down);
          const b = Math.sin(p.lungs);
          sy *= 1 + b * (0.025 + 0.02 * p.down);
          sx *= 1 - b * 0.012;
        }
        if (yawning) {
          const k = Math.sin(Math.PI * ((dozing - YAWN[0]) / (YAWN[1] - YAWN[0]))); // a big stretch with it
          (sy *= 1 + 0.06 * k), (sx *= 1 - 0.03 * k);
        } else if (dozing > 1.5) sy *= 1 - 0.04 * smooth((dozing - 1.5) / 0.5); // its head sinks
        if (p.mode === 'roll') rot = (p.t / TURN) * 360;
        if (p.mode === 'spawn') {
          const k = still ? 1 : popScale(p.t);
          sx *= k;
          sy *= k;
        }
        // Shapeshifting: it shrinks into the cloud and springs out of it as something else.
        if (p.shift) {
          const { at, back } = p.shift;
          const k = p.as ? Math.min((back - now) / SWAP, 1) : (at - now) / SWAP;
          const grow = p.as ? Math.min((now - at) / 180, 1) : 1;
          const s = 0.3 + 0.7 * Math.max(Math.min(k, grow), 0);
          sx *= s;
          sy *= s;
        }
        if (flutter) p.hover += ((moving || ((look === 'dragon' || look === 'ghost') && p.mode !== 'sleep') ? 14 : 0) - p.hover) * Math.min(dt * 6, 1);
        // After dark the kitsune drifts a little above the ground.
        const glowing = look === 'kitsune' && night && p.mode !== 'sleep' && !shot;
        p.glow += ((glowing && !still ? 1 : 0) - p.glow) * Math.min(dt * 4, 1);
        const lift = p.hover + p.glow * (4 + Math.sin((now + p.seed) / 420) * 2);

        // ── Fox fire: the flames light one by one, circle it, then fly off ──
        if (p.fireAt) {
          const ft = Math.max((now - p.fireAt) / 1000, 0); // (it can start a hair after this frame's timestamp)
          if (ft >= FIRE_CIRCLE + FIRE_OFF) {
            for (const f of p.flames) f.remove();
            p.flames = [];
            p.fireAt = 0;
          } else {
            const off = Math.max((ft - FIRE_CIRCLE) / FIRE_OFF, 0);
            p.flames.forEach((f, i) => {
              const lit = Math.min(Math.max((ft - i * 0.13) / 0.25, 0), 1);
              const a = (i / FIRES) * Math.PI * 2 + ft * 2.6;
              const r = (0.4 + 0.6 * lit) * (1 + off * 1.1);
              const x = W / 2 + Math.cos(a) * 38 * r - (FLAME_W * SCALE) / 2;
              const y = H * 0.36 + Math.sin(a) * 11 * r + Math.sin(ft * 5 + i) * 2 + off * off * 46;
              const n = Math.floor(ft * 9 + i) % FLAME_COUNT;
              if (f.dataset.n !== `${n}`) {
                f.dataset.n = `${n}`;
                f.innerHTML = flameSvg(n);
              }
              f.style.transform = `translate(${x.toFixed(1)}px, ${(-y).toFixed(1)}px) scale(${lit.toFixed(2)})`;
              f.style.opacity = `${(lit * (1 - off)).toFixed(2)}`;
              f.style.zIndex = Math.sin(a) > 0 ? '-1' : '1'; // the far side of the ring passes behind it
            });
          }
        }

        // ── Which pose ──
        const happyFace = ['happy', 'play', 'zoom', 'greet', 'spawn', 'chase', 'flee', 'cast'].includes(p.mode);
        if (now >= p.blinkAt + 130) p.blinkAt = now + (Math.random() < 0.2 ? 220 : rand(1800, 5000)); // sometimes a double blink
        const blinking = now >= p.blinkAt && now < p.blinkAt + 130;
        if (now >= p.earAt + 180) p.earAt = now + rand(3000, 8000);
        const tailPeriod = happyFace ? 110 : p.mode === 'walk' ? 260 : 430;
        const tail = TAIL[Math.floor((now + p.seed) / tailPeriod) % 4];
        /** Dragon: how far into its fire breath it is (s; below 0 while it breathes in). By the clock, so slow frames don't cut it short. */
        const swooping = p.mode === 'swoop' && !!p.swoop;
        const blowFor = swooping ? SPRAY : FIRE;
        const blow = swooping ? SPRAY + PULL - (p.until - now) / 1000 : p.kind === 'dragon' && p.mode === 'cast' ? FIRE - (p.until - now) / 1000 : -1;
        const breathing = blow >= (swooping ? -EARLY : 0) && blow < blowFor;
        if (p.kind === 'dragon') {
          // Swooping, its neck stretches out straight as it breathes in, and curls back up once the fire's out.
          const aiming = swooping && blow > -EARLY - 0.5 && blow < SPRAY;
          p.neck = aiming && breathing ? 1 : Math.min(Math.max(p.neck + (aiming ? dt / 0.45 : -dt / 0.4), 0), 1);
        }
        const reachOut = Math.round(smooth(p.neck) * 6) / 6;
        const eyes: Pose['eyes'] = happyFace && !(p.kind === 'dragon' && p.mode === 'cast') ? 'happy' : blinking || heavy ? 'blink' : 'open';
        const ear = !happyFace && !dozing && now >= p.earAt;
        /** Its own extra touch right now (see Pose.fire). */
        const extra = (): boolean => {
          switch (look) {
            case 'frog':
              return now < p.snapUntil;
            case 'kitsune':
              return glowing && !p.fireAt; // (the real flames take over during fox fire)
            case 'unicorn':
              return p.mode === 'cast' || p.mode === 'happy';
            case 'phoenix':
              return p.mode === 'rebirth' || p.mode === 'happy';
            case 'cerberus': // the right head blinks in its own time; asleep, it opens an eye now and then
              return lying ? (now + p.seed) % 9000 < 3000 : (now + p.seed) % 3700 < 150;
            case 'dragon':
              return p.mode === 'cast' || (swooping && blow < blowFor); // its chest glows as the fire builds
            default:
              return false; // (snacks only come out while munching)
          }
        };
        const fire = extra();
        let pose: Pose;
        if (shot) pose = shot.pose;
        else if (fly) {
          const flap = p.mode === 'zoom' || p.mode === 'happy' ? 75 : p.mode === 'walk' ? 115 : 165;
          const ash = p.mode === 'rebirth' && p.ashAt ? (now - p.ashAt) / 1000 : 0;
          if (ash >= ASH) pose = { pose: 'ash', step: (ash >= PEEK ? 2 : 0) + (Math.floor(now / 260) % 2) };
          else if (p.mode === 'rebirth' && p.ashAt) pose = { pose: 'sit', tail, step: Math.floor(now / 140) % 4, mouth: true, fire };
          else if (perched) pose = { pose: 'sit', tail, eyes, ear, mouth: happyFace || yawning };
          else if (swooping) {
            // Beats its wings to climb and pull up; in between, holds them out wide and glides, rising and settling on the air.
            const step = blow < -DIVE || blow >= SPRAY ? Math.floor(now / 80) % 4 : 4 + (Math.floor((now + p.seed) / 520) % 2);
            pose = { pose: 'glide', step, tail, eyes, mouth: breathing, fire, neck: reachOut, down: AT_GROUND };
          } else if (p.kind === 'dragon' && p.mode === 'cast')
            pose = p.aloft
              ? { pose: 'walk', step: Math.floor((now + p.seed) / flap) % 4, tail, eyes, mouth: breathing, fire } // hovering: flaps as usual
              : { pose: 'sit', tail, eyes, mouth: breathing, fire };
          else if (p.launch) pose = now - p.launch < WINGS[p.kind]!.crouch * 600 ? { pose: 'sit', tail, eyes } : p.kind === 'dragon' ? { pose: 'rise', step: 0, tail, eyes } : { pose: 'walk', step: 0, tail, eyes };
          else if (!p.grounded && info.lands && (p.effort > 0.3 || p.vy < -22)) {
            // Climbing: great hard wingbeats, in time with how it rises. Coming down: wings held out to glide, then beating again to brake.
            const gliding = p.vy < -55 && p.y - floor > 64;
            const b = p.beat - Math.floor(p.beat);
            if (p.kind === 'dragon') pose = gliding ? { pose: 'glide', step: 4 + (Math.floor((now + p.seed) / 520) % 2), tail, eyes, neck: 0, down: 0 } : { pose: 'rise', step: Math.floor(b * 8), tail, eyes, mouth: happyFace };
            else if (gliding && (p.kind !== 'bird' || (now + p.seed) % 900 > 380)) pose = { pose: 'walk', step: 1, tail, eyes, ear, mouth: happyFace, fire };
            else pose = { pose: 'walk', step: Math.floor(b * 4), tail, eyes, ear, mouth: happyFace, fire };
          } else if (info.lands && p.y - floor < 3 && !moving) pose = { pose: bouncy && p.y > 1 ? 'jump' : 'sit', tail, eyes, ear, mouth: happyFace || yawning };
          else
            pose = {
              pose: 'walk',
              step: Math.floor((now + p.seed) / flap) % 4,
              tail: TAIL[Math.floor((now + p.seed) / 380) % 4],
              eyes,
              mouth: happyFace || yawning,
              ear,
              fire,
            };
        } else if (flutter && p.mode !== 'sleep') {
          if (look === 'dragon' || look === 'ghost' || moving || p.mode === 'leap' || p.y > 3 || p.hover > 3)
            pose = { pose: 'walk', step: Math.floor((now + p.seed) / 115) % 4, tail, eyes, ear, mouth: happyFace, fire };
          else pose = { pose: 'sit', tail, eyes, ear, mouth: happyFace };
        } else if (p.mode === 'leap' || (p.falling && p.y > 3 && !run)) pose = { pose: 'jump', tail, eyes, mouth: p.mode === 'leap' || happyFace, fire };
        else if (p.mode === 'sleep' && soaking) pose = { pose: 'sit', tail, eyes: 'blink' }; // soaking, not sleeping
        else if (p.mode === 'sleep') pose = { pose: 'sit', tail, eyes, mouth: yawning, fire }; // (lying down comes next)
        else if (p.mode === 'roll') pose = { pose: 'roll' };
        else if (p.kind === 'otter' && p.mode === 'munch' && p.t < 0.4 && !still) {
          pose = { pose: 'sit', tail: 1, eyes: 'happy' }; // flops over onto its back…
          rot = -82 * smooth(p.t / 0.4);
          p.hop = -1;
        } else if (p.kind === 'otter' && p.mode === 'munch') pose = { pose: 'float', step: still ? 0 : Math.floor((now + p.seed) / 190) % 4, eyes: (now + p.seed) % 2600 < 900 ? 'happy' : blinking ? 'blink' : 'open' };
        else if (p.kind === 'baku' && p.mode === 'munch') pose = { pose: 'sit', tail, eyes, ear, fire: Math.floor(p.t / 0.45) % 2 === 1 };
        else if (p.kind === 'mimic' && p.mode === 'cast') {
          // Perfectly ordinary. (A peek now and then, to see if anyone's coming.)
          if (p.sprungAt) {
            const u = (now - p.sprungAt) / 1000;
            pose = { pose: 'sit', fire: u < 1, eyes: 'happy', mouth: Math.floor(u * 8) % 2 === 0 };
            if (u < 0.35 && !still) (sx = 1 + 0.22 * Math.sin((u / 0.35) * Math.PI)), (sy = 1 + 0.2 * Math.sin((u / 0.35) * Math.PI));
          } else pose = { pose: 'chest', step: p.t > 1 && (now + p.seed) % 2700 < 420 ? 1 : 0 };
        }
        else if (p.mode === 'munch') pose = { pose: 'sit', tail, eyes, ear, mouth: Math.floor((now + p.seed) / 230) % 2 === 0, fire: true };
        else if (run) pose = { pose: 'run', step: runFrame(run, stride), eyes, mouth: true, fire: fire && look === 'cerberus' };
        else if (look === 'frog' && RUNNING.includes(p.mode) && hopH > 0)
          pose = { pose: 'run', step: Math.min(Math.floor(((p.phase % 1) / 0.6) * 4), 3), eyes }; // launch · stretch · arms out · landing
        else if (gait === 'hop' && (moving || bouncy))
          pose = { pose: p.y > 2 ? 'jump' : 'sit', tail, eyes, mouth: happyFace, fire };
        else if (look === 'penguin' && RUNNING.includes(p.mode)) pose = { pose: 'slide', step: still ? undefined : Math.floor(p.dist / 11) % 4, eyes, mouth: true };
        else if (moving) {
          const { step: s, bob: bounce } = walkStep(look, p.dist, p.tall, p.big);
          if (!still && bounce) bob = SCALE; // a little bounce in every step
          if (gait === 'waddle' && !still) rot = s === 1 ? 7 : s === 3 ? -7 : 0; // side to side
          pose = { pose: 'walk', step: s, tail, eyes, mouth: RUNNING.includes(p.mode), fire };
        } else if (bouncy && p.y > 3) pose = { pose: 'jump', tail, eyes, mouth: true, fire };
        else pose = { pose: 'sit', tail, eyes, mouth: happyFace, ear, fire };
        if (look === 'kitsune' && p.kind === 'kitsune' && shown.current.tails > 3) pose.tails = shown.current.tails;
        // The bakunawa never stops rippling, whatever it's up to in the air.
        if (look === 'bakunawa' && (pose.pose === 'walk' || pose.pose === 'jump')) pose = { ...pose, step: still ? 0 : Math.floor((now + p.seed) / 95) % 8 };
        if (three) pose.solo = 1; // just the one with the sword
        if (look === 'cerberus') {
          const size = three ? WOLF : p.fusedAt ? fuseScale((now - p.fusedAt) / 1000) : FUSED;
          sx *= size;
          sy *= size;
        }
        if (look === 'dragon') (sx *= DRAGON), (sy *= DRAGON);
        // The wendigo: as tall as what it's eaten, growing and shrinking whatever else it's up to.
        if (p.kind === 'wendigo' && shown.current.meals >= 0) {
          let to = sizeFor(shown.current.meals);
          while (to > 0.1 && highAt(to) > window.innerHeight * 0.62) to -= 0.1; // (a small window only has room for so much)
          if (!p.grow || still) p.grow = { from: to, to, at: now };
          else if (p.grow.to !== to) p.grow = { from: p.size, to, at: now };
          const { from, at } = p.grow;
          p.size = from + (to - from) * spurts((now - at) / 1000 / (to < from ? SHRINKS : GROWS));
          ({ tall: p.tall, big: p.big } = buildOf(p.size));
          sx *= p.big;
          sy *= p.big;
          pose = { ...pose, tall: Math.round(p.tall * 36) / 36 };
        }
        // Lying down, and getting up, from one picture to the next (some lie down first, and then curl up). Each time it
        // sinks until it's halfway there, changes over, and settles the rest of the way.
        if (p.down > 0 && !shot) {
          const nap: Pose = { pose: 'sleep', fire: look === 'cerberus' && fire, tails: pose.tails, solo: pose.solo, tall: pose.tall };
          const stages = SETTLES.includes(look) ? [pose, { ...nap, step: 1 }, nap] : [pose, nap];
          const i = Math.min(Math.floor(p.down * (stages.length - 1)), stages.length - 2);
          const u = p.down * (stages.length - 1) - i;
          const over = u >= 0.5;
          const [a, b] = [poseHeight(look, stages[i]), poseHeight(look, stages[i + 1])];
          const half = Math.sqrt(a * b);
          const k = smooth(over ? (1 - u) * 2 : u * 2);
          sy *= 1 + (Math.min(Math.max(half / (over ? b : a), 0.62), 1.5) - 1) * k;
          sx *= 1 + (over ? -0.1 : 0.1) * k * Math.sign(a - b);
          pose = stages[over ? i + 1 : i];
        }
        // …and it's so tall that getting up, or sitting down, takes it a moment.
        if (p.kind === 'wendigo' && !still && pose.pose !== 'climb') {
          const was = p.stance;
          const high = poseHeight(look, { pose: pose.pose, tall: pose.tall });
          if (was.high && pose.pose !== was.pose && p.down <= 0 && was.pose !== 'sleep') was.k = Math.min(Math.max((was.high * was.k) / high, 0.6), 1.5);
          was.k += (1 - was.k) * Math.min(dt * 11, 1);
          sy *= was.k;
          (was.pose = pose.pose), (was.high = high);
        } else p.stance.high = 0;
        p.pose = pose.pose;

        // In the air, fliers tip about their middles. (A big one is bigger from its feet up, all the same.)
        const aired = fly && !perched && p.y - floor > 3;
        const raised = aired ? ((p.big - 1) * H) / 2 : 0;
        if (p.el) p.el.style.transform = `translate(${Math.round(p.x)}px, ${-Math.round(p.base + p.y + bob + lift + raised)}px)`;
        if (p.sprite) {
          const worn: Pose = wear ? { ...pose, wear } : pose;
          const key = `${look}|${poseKey(worn)}|${dress[look] ?? ''}|${coat ?? ''}`;
          if (key !== p.frame) {
            p.sprite.innerHTML = petSvg(look, worn, dress[look], coat);
            if (p.el) p.el.dataset.look = dress[look] ?? '';
            p.frame = key;
          }
          p.sprite.style.transformOrigin = shot?.origin && p.big === 1 ? shot.origin : p.mode === 'roll' ? '50% 69%' : aired ? '50% 50%' : '50% 100%';
          p.sprite.style.transform = `scale(${(p.dir * sx).toFixed(3)}, ${sy.toFixed(3)})${rot ? ` rotate(${rot.toFixed(1)}deg)` : ''}`;
        }
        if (p.el) {
          p.el.classList.toggle('glow', glowing || !!p.fireAt);
          p.el.classList.toggle('cinder', look === 'cerberus');
          p.el.classList.toggle('big', look === 'cerberus' && !three);
          p.el.classList.toggle('antlers', look === 'wendigo');
          if (look === 'wendigo') {
            const [high, more] = pose.pose === 'sit' ? [92, 50] : pose.pose === 'sleep' ? [76, 24] : [106, GROWTH];
            p.el.style.setProperty('--grown', `${Math.round((high + more * p.tall) * p.big - high)}px`);
          }
          p.el.classList.toggle('giant', p.big > 1.05);
          p.el.classList.toggle('large', look === 'dragon');
          p.el.classList.toggle('bowed', look === 'wendigo' && pose.pose === 'sleep');
          p.el.classList.toggle('upright', look === 'wendigo' && ['walk', 'jump', 'run'].includes(pose.pose));
          p.el.classList.toggle('static', look === 'raiju' && !!pose.fire);
          p.el.classList.toggle('blaze', (p.mode === 'rebirth' && !!p.ashAt && p.burst === 0) || !!p.act?.mem.blaze);
        }

        // ── Sparkles, embers and bubbles ──
        if (!still) {
          const every = (n: number) => Math.random() < dt * n;
          if (look === 'unicorn' && (p.mode === 'cast' ? every(7) : moving && every(1.4))) float(p, 'pet-spark', '✦', pick(PASTELS));
          if (look === 'phoenix' && pose.pose !== 'sleep' && (p.mode === 'rebirth' ? every(14) : moving && every(8))) ember(p.x + W / 2 - p.dir * rand(-6, 24), p.base + p.y + rand(8, 28), dress.phoenix === 'whitehot' ? { colors: ['#ffffff', '#fff1c2', '#ffd166'] } : undefined);
          if (look === 'cerberus' && pose.pose !== 'sleep' && (pose.mouth || run ? every(8) : every(0.6))) ember(p.x + rand(0.2, 0.8) * W, p.base + p.y + rand(14, 40), { vy: rand(18, 44), colors: dress.cerberus === 'underworld' ? ['#3d8bff', '#7fd6ff'] : ['#ff6a2b', '#ffa63d'] }); // sparks
          if (look === 'xiuhcoatl' && moving && !shot && every(run ? 16 : 6)) ember(p.x + W / 2 - p.dir * 42, p.base + p.y + 14, { vy: rand(8, 34) }); // its burning tail
          if (look === 'axolotl' && (p.mode === 'cast' ? every(5) : every(0.12))) float(p, 'pet-bub', '○');
          if (look === 'bakunawa' && moving && every(0.7)) float(p, 'pet-bub', '○');
          if (look === 'raiju' && pose.pose !== 'sleep' && (pose.fire ? every(6) : moving && every(0.6))) float(p, 'pet-spark', '▪', pick(['#ffe14d', '#fffbe0']));
          if (look === 'wendigo' && every(moving ? 0.9 : 0.25)) snowflake(wrap.current, p.x + rand(0, W), p.base + rand(50, 95), p.base);
        }
        // The ghost fades in and out.
        if (p.sprite) p.sprite.style.opacity = look === 'ghost' && !still && p.mode !== 'cast' && !shot ? (0.62 + 0.33 * Math.sin((now + p.seed) / 1900)).toFixed(2) : '';

        // ── Dragon fire: pours out of its mouth, angled down a little when it's in the air ──
        if (p.kind === 'dragon' && p.el) {
          // Where its mouth is on the screen, tipped as far as it is.
          const [mx, my] = swooping ? glideMouth(AT_GROUND) : DRAGON_MOUTH[p.aloft ? 'fly' : 'sit'];
          const tip = (rot * Math.PI) / 180;
          const [lx, ly] = [(mx * SCALE - W / 2) * p.big, (my * SCALE - H / 2) * p.big];
          const x = W / 2 + p.dir * (lx * Math.cos(tip) - ly * Math.sin(tip));
          const high = p.base + p.y + bob + (H / 2) * p.big - (lx * Math.sin(tip) + ly * Math.cos(tip));
          if (!breathing) {
            if (p.breath) {
              p.breath = false;
              if (p.alt > 70) p.alt = rand(24, 52); // back down from the chart
              for (let i = 0; i < 3; i++) smoke(p.x + x + p.dir * rand(0, 8), high);
            }
          } else {
            if (!p.breath) {
              p.breath = true;
              say(p, 'RAWR!', 1300);
            }
            // Every lick of it is on its own from here: it stays about where it was breathed, and the dragon flies on.
            const speed = swooping && p.swoop ? ((p.swoop.x1 - p.swoop.x0) * 0.47) / SPRAY : 0;
            p.nozzle = breatheFire(p.nozzle, now, p.x + x, high, p.dir, -tip - (swooping ? Math.atan(AT_GROUND) : ((p.aloft ? 14 : 4) * Math.PI) / 180), FIRE_REACH * (swooping ? STRETCH : 1) * 1.1, FIRE_SIZE, speed);
            if (p.prey && !swooping && blow > 0.5) char(wrap.current, p);
            if (p.swoop && swooping && blow > 0.25) {
              // Where the fire hits the ground, it catches.
              const hit = p.x + x + p.dir * FIRE_REACH * STRETCH * 0.9 * Math.cos(Math.atan(AT_GROUND));
              const from = Number.isNaN(p.swoop.burnt) ? hit - p.dir * 17 : p.swoop.burnt;
              const n = Math.floor(Math.abs(hit - from) / 17); // (more than one if a frame was slow, so there are no gaps)
              if (n > 0) {
                for (let i = 1; i <= n; i++) burn(wrap.current, from + p.dir * 17 * i, 1.5);
                p.swoop.burnt = from + p.dir * 17 * n;
                if (p.prey && (p.swoop.burnt - p.prey.x) * p.dir > -8) char(wrap.current, p);
                // The ones who like it come running; anyone else standing there gets out of the way.
                notice(p, 'fire', p.swoop.burnt, { fixed: true, within: W * 0.6 });
                for (const q of others)
                  if (q.info.move !== 'fly' && !q.ledge && (q.mode === 'idle' || q.mode === 'walk') && Math.abs(q.x + W / 2 - hit) < W * 0.6) {
                    start(q, 'play', 1000);
                    say(q, pick(['hot hot!', 'eep!', 'whoa!']), 1100);
                  }
              }
            }
          }
        }

        if (p.prey && p.mode !== 'swoop' && p.mode !== 'cast') endAct(p); // (interrupted)
        // ── Split in three: the other two wolves run out either side, bound about, and run back ──
        if (three && p.split && p.el) {
          const sp = p.split;
          const gone = (now - sp.at) / 1000;
          const left = (sp.end - now) / 1000;
          if (!sp.twins.length)
            sp.twins = ([-1, 1] as const).map((side) => {
              const el = document.createElement('div');
              el.className = 'pet-twin';
              el.style.width = `${W}px`;
              el.style.height = `${H}px`;
              p.el!.appendChild(el);
              return { el, side, x: p.x, dist: 0, dir: side, frame: '' };
            });
          const ease = (u: number) => u * u * (3 - 2 * u);
          const out = ease(Math.min(Math.max(gone / RUN, 0), 1)) * ease(Math.min(Math.max(left / RUN, 0), 1));
          const up = Math.round(p.base + p.y + bob + lift);
          for (const w of sp.twins) {
            const roam = sp.howl ? 0 : Math.sin(gone * 1.9 + (w.side === 1 ? 1.3 : 0)) * W * 0.5;
            const x = clampX(p.x + w.side * out * (W * 1.25 + roam));
            const dx = x - w.x;
            w.x = x;
            w.dist += Math.abs(dx);
            const speed = dt > 0 ? Math.abs(dx) / dt : 0;
            if (speed > 12) w.dir = dx > 0 ? 1 : -1;
            const dash = GAITS.cerberus!;
            const u = (w.dist / dash.stride + (w.side === 1 ? 0.4 : 0)) % 1;
            const howl = sp.howl && speed <= 12 && !!pose.mouth;
            if (sp.howl && speed <= 12) w.dir = p.dir; // sat either side, all facing the same way
            const bound = speed > 12 ? runHeight(dash, u) * 0.8 : 0;
            const twin: Pose =
              lying
                ? { pose: 'sleep', solo: 2 }
                : speed > 12
                  ? { pose: 'run', step: Math.floor(u * RUN_FRAMES), eyes: 'happy', mouth: true, solo: 2 }
                  : { pose: 'sit', tail, eyes: sp.howl ? 'happy' : eyes, mouth: sp.howl ? howl : happyFace, solo: 2 };
            const key = `${poseKey(twin)}|${dress.cerberus ?? ''}|${wear ?? ''}|${coat ?? ''}`;
            if (key !== w.frame) {
              w.el.innerHTML = petSvg('cerberus', wear ? { ...twin, wear } : twin, dress.cerberus, coat);
              w.frame = key;
            }
            w.el.style.transformOrigin = '50% 100%';
            w.el.style.transform = `translate(${Math.round(w.x - Math.round(p.x))}px, ${up - Math.round(bound)}px) scale(${w.dir * WOLF}, ${WOLF}) rotate(${howl ? -13 : 0}deg)`;
          }
        }

        // ── The ducklings: each one waddles after whoever is in front of it ──
        if (p.kind === 'duck' && p.el) {
          while (p.kids.length < DUCKLINGS + (now < p.broodUntil ? p.brood : 0)) {
            const el = document.createElement('div');
            el.className = 'duckling';
            el.style.width = `${DUCKLING_W * SCALE}px`;
            el.style.height = `${DUCKLING_H * SCALE}px`;
            p.el.appendChild(el);
const extra = p.kids.length - DUCKLINGS;
            // (The visitors hurry in from the edge of the screen behind it, one after another.)
            const from = p.dir === 1 ? bounds.left - 16 : bounds.right + 16;
            p.kids.push({ el, x: extra < 0 ? p.x + W / 2 : from, dist: 0, dir: 1, frame: '', born: extra < 0 ? 0 : now + extra * 350 });
          }
          while (p.kids.length > DUCKLINGS && now > p.broodUntil + 400) p.kids.pop()!.el.remove(); // the visitors head home
          const up = Math.round(p.base + p.y + bob + lift); // the duck's own height, so they stay on the ground
          p.kids.forEach((c, i) => {
            const ahead = i ? p.kids[i - 1].x : p.x + W / 2;
            const gap = i ? DUCKLING_W * SCALE * 0.85 : W * 0.56;
            const dx = ahead - c.x;
            const far = now < c.born ? 0 : Math.abs(dx) - gap;
            if (far > 0) {
              const v = Math.min(far * 5, c.born && far > 24 ? 190 : info.speed * Math.max(mult, 1) * 1.6);
              c.dir = dx > 0 ? 1 : -1;
              c.x += c.dir * v * dt;
              c.dist += v * dt;
            }
            const napping = lying;
            const hopping = (p.mode === 'happy' || p.mode === 'play') && !still;
            const h = hopping ? Math.abs(Math.sin(p.t * 7 + i * 1.1)) * 8 : 0;
            const frame = `${far > 1 ? Math.floor(c.dist / 4) % 4 : 0}|${napping}|${!napping && (now + p.seed + i * 900) % 3300 < 130}`;
            if (frame !== c.frame) {
              const [st, nap, wink] = frame.split('|');
              c.el.innerHTML = ducklingSvg(+st, nap === 'true', wink === 'true');
              c.frame = frame;
            }
            const k = p.mode === 'spawn' && !still ? popScale(p.t - 0.14 * (i + 1)) : !c.born ? 1 : now > p.broodUntil ? Math.max(1 - (now - p.broodUntil) / 400, 0) : popScale((now - c.born) / 1000);
            c.el.style.transformOrigin = '50% 100%';
            c.el.style.transform = `translate(${Math.round(c.x - Math.round(p.x) - (DUCKLING_W * SCALE) / 2)}px, ${up - Math.round(h)}px) scale(${(c.dir * k).toFixed(2)}, ${k.toFixed(2)})`;
          });
        }
        if (p.bubble) {
          const sleepyNow = p.down >= 1;
          if (now < p.bubbleUntil) p.bubble.classList.add('on');
          else if (sleepyNow && now >= p.hushUntil) {
            p.bubble.textContent = ['z', 'z Z', 'z Z z'][Math.floor((now + p.seed) / 700) % 3];
            p.bubble.classList.add('on');
          } else p.bubble.classList.remove('on');
        }
      }
      tickFire(wrap.current, dt);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      for (const { el } of world.values()) el.remove();
      for (const p of pets.current) endAct(p), endCue(p);
      world.clear();
    };
  }, [kinds.join(',')]);

  if (!kinds.length) return null;
  return (
    <div className="pets no-print" aria-hidden ref={wrap}>
      {pets.current.map((p) => (
        <div key={p.kind} className="pet" ref={(el) => void (p.el = el)} style={{ width: W, height: H, opacity: 0 }}>
          <span className="pet-bubble" ref={(el) => void (p.bubble = el)} />
          <div
            className="pet-sprite"
            ref={(el) => void (p.sprite = el)}
            title={`${p.info.name} — click to say hi`}
          />
        </div>
      ))}
    </div>
  );
}
