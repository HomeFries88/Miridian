import { useEffect, useRef } from 'react';
import { getState, useStore } from '../store';
import { hhmmToMin, nowMinutes } from '../lib/dates';
import { segDone } from '../lib/scheduler';
import { ART_H, ART_W, PETS, petSvg, type Frame, type PetKind } from '../lib/petArt';
import type { AppState } from '../store';

/*
 * Little pixel pets that stroll along the bottom of the screen. They wander, sit and
 * nap on their own; they also sleep through your plan's breaks, celebrate when you
 * check off work, and say hi when you click them. Moved by one animation loop that
 * writes straight to the DOM (no React render per frame).
 */

const SCALE = 3;
const W = ART_W * SCALE;
const H = ART_H * SCALE;
const DEFAULT_PETS: PetKind[] = ['cat'];

type Mode = 'walk' | 'idle' | 'sleep' | 'happy' | 'greet';
interface Pet {
  kind: PetKind;
  x: number;
  y: number; // height above the ground, px
  dir: 1 | -1;
  mode: Mode;
  until: number; // ms (performance.now) when this mode ends
  t: number; // seconds in this mode
  alt: number; // dragon: the height it's flying at
  napOnBreak: boolean; // asleep because the plan is on a break
  frame?: string;
  el?: HTMLDivElement | null;
  sprite?: HTMLDivElement | null;
  bubble?: HTMLSpanElement | null;
  bubbleUntil: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const CHEERS = ['nice!', 'yay!', 'great job!', 'woo!', '★'];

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

export function Pets() {
  const on = useStore((s) => !!s.settings.petsOn);
  const kindsKey = useStore((s) => (s.settings.pets?.length ? s.settings.pets : DEFAULT_PETS).join(','));
  const done = useStore(doneCount);
  const pets = useRef<Pet[]>([]);
  const lastDone = useRef(done);
  const mountedAt = useRef(performance.now());

  const kinds = on ? (kindsKey.split(',') as PetKind[]).filter((k) => PETS.some((p) => p.id === k)) : [];

  // (Re)build the pets when the line-up changes, keeping the ones still there where they are.
  if (pets.current.map((p) => p.kind).join(',') !== kinds.join(',')) {
    const old = new Map(pets.current.map((p) => [p.kind, p]));
    pets.current = kinds.map((kind, i) => {
      const keep = old.get(kind);
      if (keep) return keep;
      const info = PETS.find((p) => p.id === kind)!;
      return {
        kind,
        x: rand(0.1, 0.8) * (typeof window === 'undefined' ? 800 : window.innerWidth) + i * 20,
        y: info.flies ? 30 : 0,
        dir: Math.random() < 0.5 ? 1 : -1,
        mode: 'walk',
        until: performance.now() + rand(2000, 6000),
        t: 0,
        alt: rand(20, 48),
        napOnBreak: false,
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
  const heart = (p: Pet) => {
    if (!p.el) return;
    const h = document.createElement('span');
    h.className = 'pet-heart';
    h.textContent = '♥';
    h.style.left = `${rand(W * 0.3, W * 0.6)}px`;
    p.el.appendChild(h);
    setTimeout(() => h.remove(), 1100);
  };

  // Checked something off → everyone celebrates. (Not on first load or a sign-in's data swap.)
  useEffect(() => {
    const gained = done - lastDone.current;
    lastDone.current = done;
    if (gained <= 0 || gained > 3 || performance.now() - mountedAt.current < 3000) return;
    const now = performance.now();
    for (const p of pets.current) {
      if (p.mode === 'sleep' && p.napOnBreak) {
        say(p, 'zz… nice', 1800);
        continue; // on a break: a sleepy thumbs-up, then back to the nap
      }
      p.mode = 'happy';
      p.t = 0;
      p.until = now + 2200;
      say(p, pick(CHEERS), 1800);
      heart(p);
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
      for (const p of pets.current) {
        const info = PETS.find((x) => x.id === p.kind)!;
        p.t += dt;
        // The plan's breaks are nap time; they wake up when it's over.
        if (breakNow && p.mode !== 'sleep' && p.mode !== 'greet' && p.mode !== 'happy') {
          p.mode = 'sleep';
          p.napOnBreak = true;
          p.t = 0;
        } else if (!breakNow && p.napOnBreak && p.mode === 'sleep') {
          p.napOnBreak = false;
          p.mode = 'walk';
          p.until = now + rand(2000, 5000);
          say(p, '!', 900);
        }
        if (p.mode !== 'sleep' || !p.napOnBreak) {
          if (now >= p.until) {
            // Pick what to do next.
            const r = Math.random();
            p.t = 0;
            if (p.mode === 'walk' && r < 0.55) {
              p.mode = 'idle';
              p.until = now + rand(2000, 5000);
            } else if (p.mode === 'walk' && r < 0.62) {
              p.mode = 'sleep';
              p.until = now + rand(5000, 9000); // a short nap
            } else {
              p.mode = 'walk';
              if (Math.random() < 0.4) p.dir = p.dir === 1 ? -1 : 1;
              p.until = now + rand(3000, 8000);
              if (info.flies) p.alt = rand(16, 52);
            }
          }
        }
        if (still && p.mode === 'walk') p.mode = 'idle';

        // Move.
        const maxX = Math.max(bounds.right - W, bounds.left);
        if (p.mode === 'walk' || (info.flies && p.mode === 'happy')) {
          p.x += p.dir * info.speed * dt * (p.mode === 'happy' ? 1.6 : 1);
          if (p.x <= bounds.left) (p.x = bounds.left), (p.dir = 1);
          if (p.x >= maxX) (p.x = maxX), (p.dir = -1);
        }
        p.x = Math.min(Math.max(p.x, bounds.left), maxX);

        // Height: hops when happy; the dragon flies (and lands to sleep).
        if (info.flies) {
          const target = p.mode === 'sleep' ? 0 : p.mode === 'happy' ? p.alt + 18 : p.alt;
          p.y += (target - p.y) * Math.min(dt * 2.5, 1);
          if (p.mode !== 'sleep' && !still) p.y += Math.sin(now / 260) * 0.35; // bob
        } else if (p.mode === 'happy' && !still) {
          p.y = Math.abs(Math.sin(p.t * Math.PI * 2.2)) * 16;
        } else {
          p.y = 0;
        }

        // Which picture.
        let frame: Frame;
        if (p.mode === 'sleep' && (!info.flies || p.y < 3)) frame = 'sleep';
        else if (info.flies) frame = p.mode === 'happy' && Math.floor(p.t * 3) % 2 === 0 ? 'jump' : Math.floor(now / 200) % 2 ? 'walk0' : 'walk1';
        else if (p.mode === 'walk') frame = Math.floor(now / 180) % 2 ? 'walk0' : 'walk1';
        else if (p.mode === 'happy') frame = p.y > 4 ? 'jump' : 'sit';
        else frame = 'sit';

        if (p.el) p.el.style.transform = `translate(${Math.round(p.x)}px, ${-Math.round(p.y)}px)`;
        if (p.sprite) {
          if (frame !== p.frame) {
            p.sprite.innerHTML = petSvg(p.kind, frame);
            p.frame = frame;
          }
          p.sprite.style.transform = p.dir === -1 ? 'scaleX(-1)' : '';
        }
        if (p.bubble) {
          const sleepy = p.mode === 'sleep' && frame === 'sleep';
          if (now < p.bubbleUntil) p.bubble.classList.add('on');
          else if (sleepy) {
            p.bubble.textContent = Math.floor(now / 900) % 2 ? 'z Z' : 'Z z';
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
    <div className="pets no-print" aria-hidden>
      {pets.current.map((p) => {
        const info = PETS.find((x) => x.id === p.kind)!;
        return (
          <div key={p.kind} className="pet" ref={(el) => void (p.el = el)} style={{ width: W, height: H }}>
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
                p.mode = 'greet';
                p.t = 0;
                p.until = performance.now() + 1600;
                say(p, info.sound);
                heart(p);
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
