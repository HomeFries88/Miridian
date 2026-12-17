// ── The pet guide: every creature, what it's like, its special move, how it gets on with the others, and its new look ──

import { useEffect, useRef, useState } from 'react';
import { actions, useStore } from '../store';
import { COATS, GAITS, LOOKS, PETS, SEASONS, hatName, hatSvg, outfitName, petSvg, runFrame, runHeight, walkStep, type PetInfo, type PetKind, type Pose, type Season } from '../lib/petArt';
import { SEASON_GOAL, daysLeft, outfitOf, seasonNow, seasonOf } from '../lib/seasons';
import { addDays, prettyDate } from '../lib/dates';
import { AGED, CAP, MILESTONES, SETTLE, altOf, progressOf, type Milestone } from '../lib/milestones';
import { POWERS, REACTS, type Power } from '../lib/petReacts';
import { FIRST_TAILS, tailsFor, toNextTail } from '../lib/moments';
import type { Settings } from '../types';
import { Modal } from './EditModal';

type Filter = 'all' | 'animals' | 'myth' | 'out' | 'looks';
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['animals', 'Animals'],
  ['myth', 'Mythical'],
  ['out', 'Out now'],
  ['looks', 'New looks'],
];
type Preview = 'idle' | 'walk' | 'run' | 'sleep';

export const petName = (kind: PetKind) => PETS.find((p) => p.id === kind)!.name;
/** Its picture, sitting (or, for those that never land, in the air). */
export const stillPose = (p: PetInfo, tails?: number): Pose => ({ pose: p.move === 'fly' && !p.lands ? 'walk' : 'sit', tails: p.id === 'kitsune' ? tails : undefined });
/** The pets you have out (always at least one). */
export const chosenPets = (s: Settings): PetKind[] => (s.pets?.length ? s.pets : ['cat']);

const SEASON_MARK: Record<Season, string> = { winter: '❄', spring: '✿', summer: '☀', autumn: '❦' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** This season: its coat and hat to earn (only while it lasts), and the hats and coats to choose from. */
function Seasons() {
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const now = seasonNow(settings, today);
  const coats = settings.petCoats ?? [];
  const have = coats.includes(now.season);
  const days = settings.petSeason?.key === now.key ? settings.petSeason.days.length : 0;
  const left = daysLeft(now, today);
  const { wear, coat: on } = outfitOf(settings, today);
  const hat = settings.petHat && (settings.petHat === 'none' || coats.includes(settings.petHat)) ? settings.petHat : null; // (null: this season's)
  return (
    <section className="guide-seasons" aria-label="Seasons">
      <h4>
        {SEASON_MARK[now.season]} {cap(now.season)}
      </h4>
      <p className="small">
        {wear ? `Everyone’s in ${outfitName(wear)}` : 'No hats'}
        {hat ? ' (your pick).' : ` until ${prettyDate(now.end)}, when ${outfitName(seasonOf(addDays(now.end, 1), !!settings.petSouth).season)} comes out.`}
      </p>
      {have ? (
        <p className="small dim">
          You earned this {now.season}: the {COATS[now.season].name}, and {outfitName(now.season)} to keep.
        </p>
      ) : (
        <>
          <p className="small">
            Earn this {now.season}’s colors, and keep {outfitName(now.season)} to wear all year: finish something on {SEASON_GOAL} different days before it ends. Only
            now: miss it, and it’s a year until the next chance.
          </p>
          <span className="look-bar" role="progressbar" aria-valuemin={0} aria-valuemax={SEASON_GOAL} aria-valuenow={Math.min(days, SEASON_GOAL)} aria-label={`Days toward this ${now.season}’s colors`}>
            <i style={{ width: `${(Math.min(days, SEASON_GOAL) / SEASON_GOAL) * 100}%` }} />
            <em>
              {Math.min(days, SEASON_GOAL)} / {SEASON_GOAL} days · {left} day{left === 1 ? '' : 's'} left
            </em>
          </span>
        </>
      )}
      <span className="guide-pick-label">Hat</span>
      <div className="seg guide-coats" role="radiogroup" aria-label="Their hat">
        <button type="button" role="radio" aria-checked={!hat} className={hat ? '' : 'on'} onClick={() => actions.setPetHat(null)} title="Whatever the season is">
          <i className="hat-pic" aria-hidden dangerouslySetInnerHTML={{ __html: hatSvg(now.season) }} />
          Seasonal
        </button>
        <button type="button" role="radio" aria-checked={hat === 'none'} className={hat === 'none' ? 'on' : ''} onClick={() => actions.setPetHat('none')}>
          No hat
        </button>
        {SEASONS.map((s) => {
          const got = coats.includes(s);
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={hat === s}
              className={`${hat === s ? 'on' : ''}${got ? '' : ' locked'}`}
              disabled={!got}
              title={got ? `${hatName(s)}, all year` : `Earn ${s}’s colors to keep it`}
              onClick={() => actions.setPetHat(s)}
            >
              <i className="hat-pic" aria-hidden dangerouslySetInnerHTML={{ __html: hatSvg(s) }} />
              {hatName(s)}
            </button>
          );
        })}
      </div>
      <span className="guide-pick-label">Colors</span>
      <div className="seg guide-coats" role="radiogroup" aria-label="Their colors">
        <button type="button" role="radio" aria-checked={!on} className={on ? '' : 'on'} onClick={() => actions.setPetCoat(null)}>
          Own colors
        </button>
        {SEASONS.map((s) => {
          const got = coats.includes(s);
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on === s}
              className={on === s ? 'on' : ''}
              disabled={!got}
              title={got ? COATS[s].about : `Earned in ${s}`}
              onClick={() => actions.setPetCoat(s)}
            >
              <i className="coat-dot" style={{ background: got ? (COATS[s].swatch ?? `hsl(${COATS[s].hue} ${COATS[s].sat * 100}% 62%)`) : undefined }} aria-hidden />
              {got ? COATS[s].name : `??? (${s})`}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** The look you're closest to earning (and how close), if you've started on any. */
export function upNext(settings: Settings, today: string): { kind: PetKind; n: number; goal: number; what: string } | null {
  let best: { kind: PetKind; n: number; goal: number; what: string } | null = null;
  for (const [kind, m] of Object.entries(MILESTONES) as [PetKind, Milestone][]) {
    const p = settings.petProgress?.[kind];
    if (p?.at) continue;
    const ways = [{ n: progressOf(p, m, { settings, today }), goal: m.goal, what: m.what }];
    if (m.or) ways.push({ n: altOf(p, m), goal: m.or.goal, what: m.or.what });
    for (const w of ways) if (w.n > 0 && (!best || w.n / w.goal > best.n / best.goal)) best = { kind, ...w, n: Math.min(w.n, w.goal) };
  }
  return best;
}

function Bar({ n, goal, what, unit = '' }: { n: number; goal: number; what: string; unit?: string }) {
  const k = Math.min(n, goal);
  return (
    <span className="look-bar" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={k} aria-label={what}>
      <i style={{ width: `${(k / goal) * 100}%` }} />
      <em>
        {k} / {goal}
        {unit}
      </em>
    </span>
  );
}

const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A preview at time `t` (ms): its pose, how far off the ground it is (a share of the picture's height), and any tilt. */
interface Frame {
  pose: Pose;
  lift?: number;
  rot?: number;
}
/** Its tail swings across and back (as on screen), so a loop never snaps back to the start. */
const TAIL = [0, 1, 2, 1];
const tailAt = (t: number, every: number) => TAIL[Math.floor(t / every) % 4];
/** About how tall a picture is, in the screen px the gaits are measured in. */
const PIC = 60;

/**
 * Each preview as the creature really does it on screen, with the same timing: hoppers hop, the penguin belly-slides, the
 * frog leaps, runners bounce through their stride, waddlers rock, and fliers dash with faster wingbeats. Everything
 * repeats on a whole cycle, so the loop is seamless.
 */
function frameAt(pet: PetInfo, preview: Preview, tails: number, t: number): Frame {
  const base = stillPose(pet, tails);
  const k = pet.id;
  const flaps = (every: number): Frame => ({ pose: { ...base, pose: 'walk', step: k === 'bakunawa' ? Math.floor(t / 95) % 8 : Math.floor(t / every) % 4, tail: tailAt(t, 260) } });
  if (preview === 'sleep') return { pose: { ...base, pose: 'sleep' } };
  if (preview === 'idle') {
    if (base.pose === 'walk') return flaps(165); // (never lands: hovers)
    return { pose: { ...base, tail: tailAt(t, 430), eyes: t % 4000 > 3860 ? 'blink' : 'open' } };
  }
  if (pet.move === 'fly') return flaps(preview === 'run' ? 75 : 115);
  if (preview === 'walk') {
    if (pet.move === 'hop') {
      const u = (t % 760) / 760;
      const h = u < 0.6 ? Math.sin((u / 0.6) * Math.PI) : 0;
      return { pose: { ...base, pose: h > 0.12 ? 'jump' : 'sit', tail: tailAt(t, 260) }, lift: h * 0.16 };
    }
    const { step, bob } = walkStep(k, (t / 1000) * pet.speed);
    const rot = pet.move === 'waddle' ? (step === 1 ? 7 : step === 3 ? -7 : 0) : 0;
    return { pose: { ...base, pose: 'walk', step, tail: tailAt(t, 260) }, lift: bob ? 2 / PIC : 0, rot };
  }
  // Running.
  if (k === 'penguin') return { pose: { ...base, pose: 'slide', step: Math.floor(((t / 1000) * pet.speed * 2.4) / 11) % 4, mouth: true } };
  if (k === 'frog') {
    const u = (t % 640) / 640;
    return u < 0.6 ? { pose: { ...base, pose: 'run', step: Math.min(Math.floor((u / 0.6) * 4), 3) }, lift: Math.sin((u / 0.6) * Math.PI) * 0.22 } : { pose: base };
  }
  const gait = GAITS[k];
  if (gait) {
    const u = (((t / 1000) * pet.speed * 2.4 * (gait.pace ?? 1)) / gait.stride) % 1;
    return { pose: { ...base, pose: 'run', step: runFrame(gait, u), mouth: true }, lift: runHeight(gait, u) / PIC };
  }
  const { step, bob } = walkStep(k, (t / 1000) * pet.speed * 2.2); // (no run of its own: it hurries)
  return { pose: { ...base, pose: 'walk', step, mouth: true, tail: tailAt(t, 110) }, lift: bob ? 2 / PIC : 0 };
}
/** What to call its "walk" and "run": how it really gets about. */
function labelFor(pet: PetInfo, preview: Preview): string {
  if (preview === 'idle') return 'Idle';
  if (preview === 'sleep') return 'Sleep';
  if (preview === 'walk') return pet.move === 'fly' ? 'Fly' : pet.move === 'hop' ? 'Hop' : pet.move === 'waddle' ? 'Waddle' : 'Walk';
  return pet.move === 'fly' ? 'Dash' : pet.id === 'penguin' ? 'Slide' : 'Run';
}

/** The big picture: sitting about, on the move, or asleep. */
function Stage({ pet, look, preview, tails, wear, coat }: { pet: PetInfo; look?: string; preview: Preview; tails: number; wear?: Season; coat?: Season }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    setT(0);
    if (still || preview === 'sleep') return;
    const from = performance.now();
    const id = setInterval(() => setT(performance.now() - from), 40);
    return () => clearInterval(id);
  }, [pet, preview]);
  const frame = frameAt(pet, preview, tails, t);
  const move = [frame.lift ? `translateY(-${(frame.lift * 100).toFixed(1)}%)` : '', frame.rot ? `rotate(${frame.rot}deg)` : ''].join(' ').trim();
  return (
    <div className={`guide-stage pet-pic${pet.id === 'wendigo' ? ' tall' : ''}`} aria-hidden>
      <div className="guide-sprite" style={{ transform: move || undefined }} dangerouslySetInnerHTML={{ __html: petSvg(pet.id, { ...frame.pose, wear }, look, coat) }} />
    </div>
  );
}

const GETS_AROUND: Record<PetInfo['move'], string> = { walk: 'Walks', hop: 'Hops', waddle: 'Waddles', fly: 'Flies' };
const AWAKE: Record<PetInfo['awake'], string> = { day: 'By day (asleep at night)', night: 'After dark (asleep by day)', any: 'Day and night' };

/** `start`: the one to show first. */
export function PetGuide({ onClose, start }: { onClose: () => void; start?: PetKind }) {
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const assignments = useStore((s) => s.assignments);
  const chosen = chosenPets(settings);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<PetKind>(start ?? chosen[0]);
  const [open, setOpen] = useState(!!start); // (on a phone: showing one creature rather than the list)
  const [preview, setPreview] = useState<Preview>('idle');
  const detail = useRef<HTMLElement>(null);
  // A new creature: start at the top of its page (its picture and the buttons to see it move), not wherever the last one was scrolled to.
  useEffect(() => {
    detail.current?.scrollTo?.({ top: 0 });
    detail.current?.closest('.modal')?.scrollTo?.({ top: 0 });
  }, [sel, open]);
  const tails = Math.max(settings.petTails ?? FIRST_TAILS, tailsFor(assignments));
  const next = toNextTail(assignments, tails);
  const got = (k: PetKind) => !!settings.petProgress?.[k]?.at;
  const wearing = (k: PetKind) => (LOOKS[k] && settings.petLooks?.[k] === LOOKS[k]!.id ? LOOKS[k]!.id : undefined);

  const words = q.trim().toLowerCase();
  const list = PETS.filter(
    (p) =>
      (filter === 'all' || (filter === 'animals' && !p.myth) || (filter === 'myth' && p.myth) || (filter === 'out' && chosen.includes(p.id)) || (filter === 'looks' && !!LOOKS[p.id])) &&
      (!words || `${p.name} ${p.hint} ${p.show} ${got(p.id) ? LOOKS[p.id]?.name : ''}`.toLowerCase().includes(words)),
  );
  const pet = PETS.find((p) => p.id === sel)!;
  const out = chosen.includes(pet.id);
  const pick = (k: PetKind) => {
    setSel(k);
    setOpen(true);
    setPreview('idle');
  };
  const toggleOut = () => {
    if (out && chosen.length === 1) return; // (keep at least one)
    const pets = out ? chosen.filter((x) => x !== pet.id) : [...chosen, pet.id];
    actions.setSettings(out ? { pets } : { pets, petsOn: true }); // (bringing one out while they're hidden shows them)
  };
  const soon = upNext(settings, today);
  const { wear, coat } = outfitOf(settings, today);

  // How it gets on with the others.
  const its = (Object.keys(POWERS) as Power[]).filter((pw) => POWERS[pw].who === pet.id);
  const toOthers = (Object.keys(REACTS) as Power[]).filter((pw) => REACTS[pw][pet.id]);

  const m = MILESTONES[pet.id];
  const look = LOOKS[pet.id];
  const progress = settings.petProgress?.[pet.id];

  return (
    <Modal title="PET GUIDE" onClose={onClose} className="guide-modal" focusFirst>
      <div className={`guide${open ? ' open' : ''}`}>
        <section className="guide-list" aria-label="Creatures">
          <div className="seg guide-filters" role="radiogroup" aria-label="Show">
            {FILTERS.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={filter === id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <input className="guide-search" type="search" placeholder="Search creatures…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search creatures" />
          {soon && (
            <button type="button" className="guide-soon" onClick={() => pick(soon.kind)}>
              <span>✦ Up next:</span> the {petName(soon.kind).toLowerCase()}’s new look, {soon.n} / {soon.goal}
            </button>
          )}
          <Seasons />
          <div className="guide-grid">
            {list.map((p) => (
              <button key={p.id} type="button" className={`guide-card${sel === p.id ? ' sel' : ''}`} aria-pressed={sel === p.id} onClick={() => pick(p.id)}>
                <span className={`guide-card-pic pet-pic${p.id === 'wendigo' ? ' tall' : ''}`} aria-hidden dangerouslySetInnerHTML={{ __html: petSvg(p.id, { ...stillPose(p, tails), wear }, wearing(p.id), coat) }} />
                <span className="guide-card-name">{p.name}</span>
                <span className="guide-badges">
                  {chosen.includes(p.id) && <i className="out" title="Out now">● out</i>}
                  {LOOKS[p.id] && (
                    <i className={got(p.id) ? 'got' : ''} title={got(p.id) ? 'New look earned' : 'Has a new look to earn'}>
                      ✦
                    </i>
                  )}
                </span>
              </button>
            ))}
            {!list.length && <p className="dim small">No creatures match.</p>}
          </div>
          <p className="dim small guide-count">
            {chosen.length} of {PETS.length} out. Pick as many as you like.
          </p>
        </section>

        <article className="guide-detail" aria-label={pet.name} ref={detail}>
          <button type="button" className="btn guide-back" onClick={() => setOpen(false)}>
            ← All creatures
          </button>
          <Stage pet={pet} look={wearing(pet.id)} preview={preview} tails={tails} wear={wear} coat={coat} />
          <div className="seg guide-poses" role="radiogroup" aria-label="Show it">
            {(['idle', 'walk', 'run', 'sleep'] as Preview[]).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={preview === v} className={preview === v ? 'on' : ''} onClick={() => setPreview(v)}>
                {labelFor(pet, v)}
              </button>
            ))}
          </div>
          <header className="guide-head">
            <div>
              <h3>{pet.name}</h3>
              <span className="dim small">{pet.myth ? 'Mythical creature' : 'Animal'}</span>
            </div>
            <button type="button" className={`btn${out ? '' : ' primary'}`} onClick={toggleOut} disabled={out && chosen.length === 1} title={out && chosen.length === 1 ? 'You need at least one pet out' : undefined}>
              {out ? 'Put away' : 'Bring out'}
            </button>
          </header>
          <p>{pet.hint}.</p>
          <dl className="guide-facts">
            <dt>Gets around</dt>
            <dd>
              {GETS_AROUND[pet.move]}
              {pet.climbs ? ', and climbs up onto windows' : pet.move === 'fly' && pet.lands ? ', and lands on windows' : ''}
            </dd>
            <dt>Awake</dt>
            <dd>{AWAKE[pet.awake]}</dd>
            <dt>Says</dt>
            <dd>“{pet.sound}”</dd>
          </dl>

          <section className="guide-part">
            <h4>✦ Special move</h4>
            <p>
              {pet.show}.{pet.id === 'kitsune' && ` It has ${tails} so far${next ? `; the next comes in ${next} point${next === 1 ? '' : 's'}` : ''}.`}
            </p>
          </section>

          {look && m && (
            <section className="guide-part guide-look">
              <h4>New look</h4>
              <div className={`guide-look-row${got(pet.id) ? ' got' : ''}`}>
                <span className={`choice-pic pet-pic${pet.id === 'wendigo' ? ' tall' : ''}`} aria-hidden dangerouslySetInnerHTML={{ __html: petSvg(pet.id, stillPose(pet, 9), look.id) }} />
                <div>
                  <b>{got(pet.id) ? look.name : `??? ${pet.name.toLowerCase()}`}</b>
                  <p className="dim small">{got(pet.id) ? look.about : 'Earn it to see it.'}</p>
                </div>
              </div>
              {got(pet.id) ? (
                <div className="seg" role="radiogroup" aria-label={`${pet.name}’s look`}>
                  <button type="button" role="radio" aria-checked={!wearing(pet.id)} className={wearing(pet.id) ? '' : 'on'} onClick={() => actions.setPetLook(pet.id, null)}>
                    Original
                  </button>
                  <button type="button" role="radio" aria-checked={!!wearing(pet.id)} className={wearing(pet.id) ? 'on' : ''} onClick={() => actions.setPetLook(pet.id, look.id)}>
                    New look
                  </button>
                </div>
              ) : (
                <>
                  <p className="small">{m.what}</p>
                  <Bar n={progressOf(progress, m, { settings, today })} goal={m.goal} what={m.what} unit={m.by === 'visits' ? ' in a row' : ''} />
                  {m.or && (
                    <>
                      <span className="look-or">or</span>
                      <p className="small">{m.or.what}</p>
                      <Bar n={altOf(progress, m)} goal={m.or.goal} what={m.or.what} unit={m.or.by === 'streak' ? ' in a row' : ' days'} />
                    </>
                  )}
                </>
              )}
              <details className="guide-rules">
                <summary>How new looks are earned</summary>
                <p className="dim small">
                  Only real work counts: each assignment once, if it was on your list as it is (same type, due date and importance) at least {AGED / 3600e3} hours
                  before you finished it, and it’s still done {SETTLE / 60e3} minutes later. Up to {CAP} a day count toward each look, and the sample assignments
                  don’t count.
                </p>
                <p className="dim small">
                  Overdue work only counts if it was on your list before it went late, early work if it was on your list for a day or more, and exams and projects
                  if you checked off at least half their time (and at least 30 minutes) in your plan.
                </p>
                <p className="dim small">
                  Never late? The phoenix and the baku can also be earned by keeping a clean record; deleting something overdue, or pushing back its due date, spoils
                  that day. The dog only asks that you keep coming back: your daily streak counts toward its look.
                </p>
              </details>
            </section>
          )}

          {(its.length > 0 || toOthers.length > 0) && (
            <section className="guide-part">
              <h4>Around the others</h4>
              {its.map((pw) => (
                <div key={pw}>
                  <p className="small">When it {POWERS[pw].what}:</p>
                  <ul className="guide-reacts">
                    {Object.entries(REACTS[pw]).map(([k, r]) => (
                      <li key={k}>
                        <button type="button" className="linkish" onClick={() => pick(k as PetKind)}>
                          {petName(k as PetKind)}
                        </button>{' '}
                        {r!.does}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {toOthers.length > 0 && (
                <ul className="guide-reacts">
                  {toOthers.map((pw) => (
                    <li key={pw}>
                      When the{' '}
                      <button type="button" className="linkish" onClick={() => pick(POWERS[pw].who)}>
                        {petName(POWERS[pw].who).toLowerCase()}
                      </button>{' '}
                      {POWERS[pw].what}, it {REACTS[pw][pet.id]!.does}
                    </li>
                  ))}
                </ul>
              )}
              <p className="dim small">They have to be close enough to notice.</p>
            </section>
          )}
        </article>
      </div>
    </Modal>
  );
}
