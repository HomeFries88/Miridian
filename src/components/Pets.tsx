import { useEffect, useRef } from 'react';
import { getState, useStore } from '../store';
import { hhmmToMin, nowMinutes } from '../lib/dates';
import { segDone } from '../lib/scheduler';
import { ART_H, ART_W, PETS, POOF_COUNT, petSvg, poofSvg, poseKey, type PetKind, type Pose } from '../lib/petArt';
import type { AppState } from '../store';

/*
 * Little pixel pets that stroll along the bottom of the screen. They wander, sit, play,
 * get the zoomies and nap on their own; they also sleep through your plan's breaks,
 * celebrate when you check off work, say hi when you click them, and pop into each
 * window you switch to in a puff of cloud. One animation loop moves them, writing
 * straight to the DOM (no React render per frame).
 */

const SCALE = 3;
const W = ART_W * SCALE;
const H = ART_H * SCALE;
const DEFAULT_PETS: PetKind[] = ['cat'];

type Mode = 'walk' | 'idle' | 'sleep' | 'happy' | 'greet' | 'play' | 'zoom' | 'spawn';
interface Pet {
  kind: PetKind;
  seed: number; // so the pets don't all blink and wag in step
  x: number;
  y: number; // height above the ground, px
  dir: 1 | -1;
  mode: Mode;
  until: number; // ms (performance.now) when this mode ends
  t: number; // seconds in this mode
  dist: number; // px walked (drives the steps)
  alt: number; // dragon: the height it's flying at
  napOnBreak: boolean; // asleep because the plan is on a break
  blinkAt: number;
  earAt: number;
  hop: number; // which hop of a bouncy mode we're on (they twirl between hops)
  leaveAt: number; // switching windows: poof away at this time…
  arriveAt: number; // …and pop in somewhere else at this time
  hidden: boolean;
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

/** A puff of pixel cloud at (x, height y). */
function poof(wrap: HTMLElement | null, x: number, y: number) {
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
    el.innerHTML = poofSvg(i++);
    setTimeout(next, 70);
  };
  next();
}

/** Pop-in scale for a pet arriving in a poof: hidden while the cloud swells, then springs up. */
function popScale(t: number): number {
  if (t < 0.1) return 0;
  if (t < 0.28) return ((t - 0.1) / 0.18) * 1.22;
  if (t < 0.45) return 1.22 - ((t - 0.28) / 0.17) * 0.3;
  if (t < 0.55) return 0.92 + ((t - 0.45) / 0.1) * 0.08;
  return 1;
}

export function Pets({ page }: { page: string }) {
  const on = useStore((s) => !!s.settings.petsOn);
  const kindsKey = useStore((s) => (s.settings.pets?.length ? s.settings.pets : DEFAULT_PETS).join(','));
  const done = useStore(doneCount);
  const pets = useRef<Pet[]>([]);
  const wrap = useRef<HTMLDivElement | null>(null);
  const lastDone = useRef(done);
  const lastPage = useRef(page);
  const mountedAt = useRef(performance.now());

  const kinds = on ? (kindsKey.split(',') as PetKind[]).filter((k) => PETS.some((p) => p.id === k)) : [];

  // (Re)build the pets when the line-up changes, keeping the ones still there where they are.
  // New ones arrive in a poof.
  if (pets.current.map((p) => p.kind).join(',') !== kinds.join(',')) {
    const old = new Map(pets.current.map((p) => [p.kind, p]));
    const now = performance.now();
    pets.current = kinds.map((kind, i) => {
      const keep = old.get(kind);
      if (keep) return keep;
      const info = PETS.find((p) => p.id === kind)!;
      return {
        kind,
        seed: Math.random() * 10000,
        x: 0,
        y: info.flies ? 30 : 0,
        dir: Math.random() < 0.5 ? 1 : -1,
        mode: 'idle',
        until: 0,
        t: 0,
        dist: 0,
        alt: rand(20, 48),
        napOnBreak: false,
        blinkAt: now + rand(1500, 4000),
        earAt: now + rand(3000, 8000),
        hop: 0,
        leaveAt: 0,
        arriveAt: now + 250 + i * 140,
        hidden: true,
        bubbleUntil: 0,
      } satisfies Pet;
    });
  }

  const say = (p: Pet, text: string, ms = 1600) => {
    if (!p.bubble) return;
    p.bubble.textContent = text;
    p.bubble.classList.add('on');
    p.bubbleUntil = performance.now() + ms;
  };
  const float = (p: Pet, cls: string, text: string) => {
    if (!p.el) return;
    const h = document.createElement('span');
    h.className = cls;
    h.textContent = text;
    h.style.left = `${rand(W * 0.15, W * 0.7)}px`;
    h.style.animationDelay = `${rand(0, 0.25)}s`;
    p.el.appendChild(h);
    setTimeout(() => h.remove(), 1400);
  };
  const start = (p: Pet, mode: Mode, ms: number) => {
    p.mode = mode;
    p.t = 0;
    p.hop = 0;
    p.until = performance.now() + ms;
  };

  // Switched windows → each pet poofs away and pops back in somewhere new, one after another.
  useEffect(() => {
    if (lastPage.current === page) return;
    lastPage.current = page;
    const now = performance.now();
    pets.current.forEach((p, i) => {
      if (p.hidden) return;
      p.leaveAt = now + i * 110;
      p.arriveAt = p.leaveAt + 190;
    });
  }, [page]);

  // Checked something off → everyone celebrates. (Not on first load or a sign-in's data swap.)
  useEffect(() => {
    const gained = done - lastDone.current;
    lastDone.current = done;
    if (gained <= 0 || gained > 3 || performance.now() - mountedAt.current < 3000) return;
    for (const p of pets.current) {
      if (p.hidden) continue;
      if (p.mode === 'sleep' && p.napOnBreak) {
        say(p, 'zz… nice', 1800);
        continue; // on a break: a sleepy thumbs-up, then back to the nap
      }
      start(p, 'happy', 2400);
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
    let checkAt = 0;

    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (now >= checkAt) {
        // Once a second: where the pets may roam (beside a sidebar, not under it), and whether it's a break.
        checkAt = now + 1000;
        const r = document.querySelector('.app-body')?.getBoundingClientRect();
        bounds = r && r.width > W ? { left: r.left, right: r.right } : { left: 0, right: window.innerWidth };
        breakNow = onBreak();
      }
      const maxX = Math.max(bounds.right - W, bounds.left);

      for (const p of pets.current) {
        const info = PETS.find((x) => x.id === p.kind)!;
        const flier = !!info.flies;

        // ── Popping in and out (switching windows, or just arrived) ──
        if (p.leaveAt && now >= p.leaveAt) {
          p.leaveAt = 0;
          poof(wrap.current, p.x, p.y);
          p.hidden = true;
        }
        if (p.arriveAt && now >= p.arriveAt) {
          p.arriveAt = 0;
          p.x = rand(bounds.left, maxX);
          p.y = flier ? p.alt : 0;
          p.dir = Math.random() < 0.5 ? 1 : -1;
          poof(wrap.current, p.x, p.y);
          p.hidden = false;
          p.napOnBreak = false;
          start(p, 'spawn', 900);
          if (Math.random() < 0.5) say(p, pick(HELLOS), 1100);
        }
        if (p.hidden) {
          if (p.el) p.el.style.opacity = '0';
          continue;
        }
        if (p.el) p.el.style.opacity = '';

        p.t += dt;
        // The plan's breaks are nap time; they wake up when it's over.
        if (breakNow && !['sleep', 'greet', 'happy', 'spawn'].includes(p.mode)) {
          p.mode = 'sleep';
          p.napOnBreak = true;
          p.t = 0;
        } else if (!breakNow && p.napOnBreak && p.mode === 'sleep') {
          p.napOnBreak = false;
          start(p, 'play', 1100);
          say(p, '!', 900);
        }

        // ── What to do next ──
        if (!(p.mode === 'sleep' && p.napOnBreak) && now >= p.until) {
          const r = Math.random();
          if (p.mode === 'walk' || p.mode === 'zoom') {
            if (r < 0.42) start(p, 'idle', rand(2200, 5500));
            else if (r < 0.54 && !still) start(p, 'play', 1300);
            else if (r < 0.64 && !still) start(p, 'zoom', rand(1400, 2300));
            else if (r < 0.69) start(p, 'sleep', rand(5000, 9000)); // a short nap
            else {
              start(p, 'walk', rand(3000, 7000));
              if (Math.random() < 0.4) p.dir = p.dir === 1 ? -1 : 1;
            }
          } else {
            start(p, still ? 'idle' : 'walk', rand(3000, 7000));
            if (Math.random() < 0.5) p.dir = p.dir === 1 ? -1 : 1;
            if (flier) p.alt = rand(16, 52);
          }
        }
        // Sitting around: now and then a little ♪, a look the other way, or a happy wiggle.
        if (p.mode === 'idle' && !still) {
          if (Math.random() < dt * 0.12) say(p, pick(EMOTES), 1200);
          if (Math.random() < dt * 0.08) p.dir = p.dir === 1 ? -1 : 1;
          if (Math.random() < dt * 0.05) start(p, 'play', 1100);
        }

        // ── Move ──
        const moving = p.mode === 'walk' || p.mode === 'zoom' || (flier && p.mode === 'happy');
        if (moving && !still) {
          const v = info.speed * (p.mode === 'zoom' ? 2.6 : p.mode === 'happy' ? 1.6 : 1);
          p.x += p.dir * v * dt;
          p.dist += v * dt;
          if (p.x <= bounds.left) (p.x = bounds.left), (p.dir = 1);
          if (p.x >= maxX) (p.x = maxX), (p.dir = -1);
        }
        p.x = Math.min(Math.max(p.x, bounds.left), maxX);

        // ── Height, squash & stretch, tilt ──
        let bob = 0;
        let sx = 1;
        let sy = 1;
        let rot = 0;
        const bouncy = p.mode === 'happy' || p.mode === 'play' || p.mode === 'greet';
        if (flier) {
          const target = p.mode === 'sleep' ? 0 : p.mode === 'happy' ? p.alt + 22 : p.mode === 'play' ? p.alt + 10 : p.alt;
          p.y += (target - p.y) * Math.min(dt * 2.5, 1);
          if (p.mode !== 'sleep' && !still) bob = Math.sin((now + p.seed) / 260) * 3;
          if (p.mode === 'happy' && !still) {
            // A loop-the-loop.
            const u = Math.min(Math.max((p.t - 0.2) / 0.9, 0), 1);
            rot = -360 * (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
          } else if (p.mode === 'zoom' || p.mode === 'walk') rot = -6; // leans into the flight
        } else if (bouncy && !still) {
          const rate = p.mode === 'happy' ? 2.4 : p.mode === 'play' ? 2 : 1.6;
          const height = p.mode === 'happy' ? 18 : p.mode === 'play' ? 10 : 6;
          const u = p.t * rate;
          const hop = Math.floor(u);
          const h = Math.abs(Math.sin(Math.PI * u));
          if (p.mode === 'greet' && hop >= 1) p.y = 0; // greet: one little hop
          else {
            p.y = h * height;
            if (hop !== p.hop) {
              p.hop = hop;
              if (p.mode === 'happy' && hop % 2 === 1) p.dir = p.dir === 1 ? -1 : 1; // a twirl between hops
            }
            if (h < 0.14) (sx = 1.14), (sy = 0.86); // squash on landing
            else (sx = 0.95), (sy = 1.07); // stretch in the air
          }
        } else if (p.mode === 'zoom' && !still) {
          p.y = Math.abs(Math.sin(p.dist / 9)) * 5; // bounding along
        } else {
          p.y = 0;
        }
        if (!still && (p.mode === 'idle' || p.mode === 'sleep' || p.mode === 'spawn')) {
          // Breathing.
          const b = Math.sin((now + p.seed) / (p.mode === 'sleep' ? 520 : 360));
          sy *= 1 + b * (p.mode === 'sleep' ? 0.045 : 0.025);
          sx *= 1 - b * 0.012;
        }
        if (p.mode === 'spawn') {
          const k = still ? 1 : popScale(p.t);
          sx *= k;
          sy *= k;
        }

        // ── Which pose ──
        const happyFace = ['happy', 'play', 'zoom', 'greet', 'spawn'].includes(p.mode);
        if (now >= p.blinkAt + 130) p.blinkAt = now + (Math.random() < 0.2 ? 220 : rand(1800, 5000)); // sometimes a double blink
        const blinking = now >= p.blinkAt && now < p.blinkAt + 130;
        if (now >= p.earAt + 180) p.earAt = now + rand(3000, 8000);
        const tailPeriod = happyFace ? 110 : p.mode === 'walk' ? 260 : 430;
        const tail = TAIL[Math.floor((now + p.seed) / tailPeriod) % 4];
        const eyes: Pose['eyes'] = happyFace ? 'happy' : blinking ? 'blink' : 'open';
        let pose: Pose;
        if (p.mode === 'sleep' && (!flier || p.y < 3)) pose = { pose: 'sleep' };
        else if (flier) {
          const flap = p.mode === 'zoom' || p.mode === 'happy' ? 75 : p.mode === 'walk' ? 115 : 165;
          pose = {
            pose: 'walk',
            step: Math.floor((now + p.seed) / flap) % 4,
            tail: TAIL[Math.floor((now + p.seed) / 380) % 4],
            eyes,
            mouth: happyFace,
            ear: now >= p.earAt,
            fire: p.mode === 'happy' && p.t > 1.15 && p.t < 2 && Math.floor(p.t * 8) % 2 === 0,
          };
        } else if (p.mode === 'walk' || p.mode === 'zoom') {
          const s = Math.floor(p.dist / 6) % 4;
          if (!still && (s === 1 || s === 3)) bob = SCALE; // a little bounce in every step
          pose = { pose: 'walk', step: s, tail, eyes, mouth: p.mode === 'zoom' };
        } else if (bouncy && p.y > 3) pose = { pose: 'jump', tail, eyes, mouth: true };
        else pose = { pose: 'sit', tail, eyes, mouth: happyFace, ear: !happyFace && now >= p.earAt };

        if (p.el) p.el.style.transform = `translate(${Math.round(p.x)}px, ${-Math.round(p.y + bob)}px)`;
        if (p.sprite) {
          const key = poseKey(pose);
          if (key !== p.frame) {
            p.sprite.innerHTML = petSvg(p.kind, pose);
            p.frame = key;
          }
          p.sprite.style.transformOrigin = flier ? '50% 50%' : '50% 100%';
          p.sprite.style.transform = `scale(${(p.dir * sx).toFixed(3)}, ${sy.toFixed(3)})${rot ? ` rotate(${(p.dir * rot).toFixed(1)}deg)` : ''}`;
        }
        if (p.bubble) {
          const sleepy = p.mode === 'sleep' && pose.pose === 'sleep';
          if (now < p.bubbleUntil) p.bubble.classList.add('on');
          else if (sleepy) {
            p.bubble.textContent = ['z', 'z Z', 'z Z z'][Math.floor((now + p.seed) / 700) % 3];
            p.bubble.classList.add('on');
          } else p.bubble.classList.remove('on');
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [kinds.join(',')]);

  if (!kinds.length) return null;
  return (
    <div className="pets no-print" aria-hidden ref={wrap}>
      {pets.current.map((p) => {
        const info = PETS.find((x) => x.id === p.kind)!;
        return (
          <div key={p.kind} className="pet" ref={(el) => void (p.el = el)} style={{ width: W, height: H, opacity: 0 }}>
            <span className="pet-bubble" ref={(el) => void (p.bubble = el)} />
            <div
              className="pet-sprite"
              ref={(el) => void (p.sprite = el)}
              title={`${info.name} — click to say hi`}
              onClick={() => {
                if (p.mode === 'sleep' && p.napOnBreak) {
                  say(p, 'zz… 5 more min', 1600);
                  return;
                }
                start(p, 'greet', 1700);
                say(p, info.sound);
                float(p, 'pet-heart', '♥');
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
