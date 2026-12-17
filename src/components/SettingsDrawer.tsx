import { useRef, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { downloadFile, hasCloud, migrate } from '../lib/platform';
import { parseCode, toCode, toJSON } from '../lib/export';
import { syncConfigured } from '../lib/sync';
import { SyncSettings } from './SyncSettings';
import { THEME_GROUPS } from '../lib/themes';
import { FIRST_TAILS, tailsFor, toNextTail } from '../lib/moments';
import { LOOKS, PETS, petSvg, type PetKind } from '../lib/petArt';
import { AGED, CAP, MILESTONES, SETTLE, altOf, progressOf, type Milestone } from '../lib/milestones';
import { POWERS, REACTS, type Power } from '../lib/petReacts';
import { notifyPermission, notifySupported, requestNotify } from '../lib/notify';
import { IMPORTANT_THRESHOLD, URGENT_DAYS, linesOf, typeColor } from '../lib/scoring';
import { Modal } from './EditModal';
import { MatrixChart } from './MatrixChart';
import { setPlanAlerts, setSwitchAlerts } from './FocusTimer';
import { DEFAULT_SETTINGS, type AssignmentType, type Settings } from '../types';

export type Cat = 'appearance' | 'layout' | 'pets' | 'alerts' | 'matrix' | 'sync' | 'data' | 'keys';
const CATS: { id: Cat; label: string }[] = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'layout', label: 'Layout' },
  { id: 'pets', label: 'Pets' },
  { id: 'alerts', label: 'Alerts & reminders' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'sync', label: 'Sync' },
  { id: 'data', label: 'Data & backup' },
  { id: 'keys', label: 'Shortcuts' },
];
const petName = (kind: PetKind) => PETS.find((p) => p.id === kind)!.name;
let lastCat: Cat = 'appearance'; // reopening Settings goes back to the last category

/** A row of picture buttons for one layout choice. */
function Choice<K extends 'nav' | 'windowStyle' | 'density' | 'matrixScale' | 'matrixLabels' | 'matrixColor'>(props: {
  name: K;
  value: NonNullable<Settings[K]>;
  options: { id: NonNullable<Settings[K]>; label: string; hint: string }[];
  preview: (id: NonNullable<Settings[K]>) => React.ReactNode;
}) {
  return (
    <div className="choice-grid" role="radiogroup">
      {props.options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={props.value === o.id}
          className={`choice-card ${props.value === o.id ? 'on' : ''}`}
          onClick={() => actions.setSettings({ [props.name]: o.id } as Partial<Settings>)}
        >
          <span className="choice-pic" aria-hidden>
            {props.preview(o.id)}
          </span>
          <span className="choice-name">{o.label}</span>
          <span className="choice-hint">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}

/** A short row of buttons for picking one value. */
function Pick<T extends string | number>(props: { label: string; value: T; options: { id: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="pick-row">
      <span className="pick-label">{props.label}</span>
      <div className="seg" role="radiogroup" aria-label={props.label}>
        {props.options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={props.value === o.id} className={props.value === o.id ? 'on' : ''} onClick={() => props.onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The Matrix settings, back as they come. */
const MATRIX_DEFAULTS: Partial<Settings> = {
  matrixMaxDays: DEFAULT_SETTINGS.matrixMaxDays,
  matrixScale: undefined,
  matrixUrgentDays: undefined,
  matrixImportantAt: undefined,
  matrixClimb: undefined,
  matrixLabels: undefined,
  matrixEventNames: undefined,
  matrixDots: undefined,
  matrixSameSize: undefined,
  matrixColor: undefined,
  matrixShade: undefined,
  matrixGrid: undefined,
  matrixNames: undefined,
  matrixWheel: undefined,
};
/** Little pictures of the Matrix for the choices: where the dots, the grid lines and the titles go. */
const PIC_DOTS: [number, number, AssignmentType][] = [[14, 12, 'exam'], [34, 30, 'quiz'], [58, 10, 'project'], [80, 26, 'daily']];
const MatrixPic = ({ lines = [], titles = 0, color }: { lines?: number[]; titles?: number; color?: (t: AssignmentType) => string }) => (
  <svg viewBox="0 0 100 42" className="mp" preserveAspectRatio={lines.length ? 'none' : 'xMidYMid meet'}>
    {lines.map((x) => (
      <line key={x} x1={x} x2={x} y1={1} y2={41} />
    ))}
    {PIC_DOTS.map(([x, y, t], i) => (
      <g key={t}>
        {!lines.length && <circle cx={x} cy={y} r={4} style={color && { fill: color(t) }} />}
        {i < titles && <rect x={x + 7} y={y - 1.5} width={14} height={3} />}
      </g>
    ))}
  </svg>
);

/** `page`: the one to show instead of the last one you had open (the tour). */
export function SettingsDrawer({ onClose, page }: { onClose: () => void; page?: Cat }) {
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const assignments = useStore((s) => s.assignments);
  const hasSamples = useStore((s) => s.assignments.some((a) => a.id.startsWith('sample-')));
  const tails = Math.max(settings.petTails ?? FIRST_TAILS, tailsFor(assignments));
  const next = toNextTail(assignments, tails);
  const [confirmClear, setConfirmClear] = useState(false);
  const [restore, setRestore] = useState<{ msg: string; data?: ReturnType<typeof migrate> } | null>(null);
  const [pasteCode, setPasteCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [picked, setCatState] = useState<Cat>(() => (lastCat === 'sync' && !syncConfigured() ? 'appearance' : lastCat));
  const setCat = (c: Cat) => {
    lastCat = c;
    setCatState(c);
  };
  const cat = page ?? picked;
  const cats = CATS.filter((c) => c.id !== 'sync' || syncConfigured());
  const file = useRef<HTMLInputElement>(null);

  // Recompute whenever the data changes so the code always reflects the latest.
  void assignments;
  const code = toCode(actions.snapshot());

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      actions.toast('Could not copy — select the code and copy it manually.');
    }
  };

  const restoreFromCode = () => {
    const json = parseCode(pasteCode);
    const data = json ? migrate(JSON.parse(json)) : null;
    if (!data) {
      setRestore({ msg: 'That save code is not valid.' });
      return;
    }
    setRestore({ msg: `Replace your current data with ${data.assignments.length} assignments from this code?`, data });
  };

  const num = (k: 'matrixMaxDays', lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.valueAsNumber;
    if (Number.isFinite(v)) actions.setSettings({ [k]: Math.min(Math.max(Math.round(v), lo), hi) });
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = migrate(JSON.parse(await f.text()));
      if (!data) throw new Error('bad');
      setRestore({ msg: `Replace your current data with ${data.assignments.length} assignments from “${f.name}”?`, data });
    } catch {
      setRestore({ msg: 'That file is not a valid backup.' });
    }
  };

  const nav = settings.nav ?? 'top';
  const windowStyle = settings.windowStyle ?? 'boxed';
  const density = settings.density ?? 'comfortable';
  const lines = linesOf(settings);

  return (
    <Modal title="SETTINGS" onClose={onClose} wide className="settings-modal">
      <div className="settings">
        <nav className="settings-nav" role="tablist" aria-label="Settings categories" aria-orientation="vertical">
          {cats.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>
              {c.label}
            </button>
          ))}
        </nav>
        <div className="settings-pane" data-tour="settings-pane" role="tabpanel" aria-label={cats.find((c) => c.id === cat)?.label}>
          {cat === 'appearance' && (
            <>
            {THEME_GROUPS.map((g) => (
            <fieldset key={g.name}>
              <legend>{g.name} themes</legend>
              <div className="theme-grid">
                {g.themes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`theme-card ${settings.theme === t.id ? 'on' : ''}`}
                    onClick={() => actions.setSettings({ theme: t.id })}
                    aria-pressed={settings.theme === t.id}
                    title={t.name}
                  >
                    <span className="theme-swatches" aria-hidden>
                      {t.swatch.map((c, i) => (
                        <span key={i} style={{ background: c }} />
                      ))}
                    </span>
                    <span className="theme-name">{t.name}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            ))}
              <fieldset>
                <legend>Screen effect</legend>
                <label className="toggle">
                  <input type="checkbox" checked={settings.scanlines !== false} onChange={(e) => actions.setSettings({ scanlines: e.target.checked })} /> Scanlines
                </label>
                <p className="dim small">The faint lines over the screen, like an old monitor.</p>
              </fieldset>
            </>
          )}
          {cat === 'layout' && (
            <>
              <fieldset>
                <legend>Navigation</legend>
                <Choice
                  name="nav"
                  value={nav}
                  options={[
                    { id: 'top', label: 'Top bar', hint: 'Tabs across the top' },
                    { id: 'left', label: 'Left sidebar', hint: 'Tabs down the left side' },
                    { id: 'right', label: 'Right sidebar', hint: 'Tabs down the right side' },
                  ]}
                  preview={(id) => (
                    <span className={`lp lp-${id}`}>
                      <i className="lp-bar" />
                      <i className="lp-main" />
                    </span>
                  )}
                />
                <p className="dim small">On small screens (under 900px wide) the tabs always go across the top, so the windows have room.</p>
              </fieldset>
              <fieldset>
                <legend>Window style</legend>
                <Choice
                  name="windowStyle"
                  value={windowStyle}
                  options={[
                    { id: 'boxed', label: 'Boxed', hint: 'Square, outlined' },
                    { id: 'rounded', label: 'Rounded', hint: 'Soft corners' },
                    { id: 'minimal', label: 'Minimal', hint: 'No outlines' },
                  ]}
                  preview={(id) => (
                    <span className={`wp wp-${id}`}>
                      <i />
                      <i />
                    </span>
                  )}
                />
              </fieldset>
              <fieldset>
                <legend>Spacing</legend>
                <Choice
                  name="density"
                  value={density}
                  options={[
                    { id: 'comfortable', label: 'Comfortable', hint: 'Roomier, larger text' },
                    { id: 'compact', label: 'Compact', hint: 'Fits more on screen' },
                  ]}
                  preview={(id) => (
                    <span className={`dp dp-${id}`}>
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                />
              </fieldset>
              <fieldset>
                <legend>Panel sizes</legend>
                <p className="dim small">The Matrix window's panels can be resized by dragging the lines between them.</p>
                <button className="btn" onClick={() => window.dispatchEvent(new Event('eisen-layout-reset'))}>
                  Reset panel sizes
                </button>
              </fieldset>
            </>
          )}
          {cat === 'pets' && (
            <>
              <fieldset>
                <legend>Pets</legend>
                <label className="toggle">
                  <input type="checkbox" checked={!!settings.petsOn} onChange={(e) => actions.setSettings({ petsOn: e.target.checked })} /> Show pets
                </label>
                <p className="dim small">
                  Little creatures that live along the bottom of the screen. They say hi when they meet, play tag, sit by their friends and keep to the clock: night owls come out after dark. They pile up to nap through your plan's breaks, celebrate when you check off work, and say hi when you click them.
                </p>
                <p className="dim small">
                  Each one also has a special move that only you can set off: look for the ✦ below. If one thing suits several pets, the rarest moment gets the stage.
                </p>
                <label className="toggle" data-tour="pets-dots">
                  <input type="checkbox" checked={!!settings.petDots} onChange={(e) => actions.setSettings({ petDots: e.target.checked })} /> Let pets play with the dots on the Matrix
                </label>
                <p className="dim small">
                  While the Matrix is open, special moves happen to the assignment's real dot: the frog snaps a deleted one off the chart, the fox leaps up at a new one. Everywhere else (and with this off), they use a little page along the bottom.
                </p>
                <label className="toggle">
                  <input type="checkbox" checked={settings.petWindows !== false} onChange={(e) => actions.setSettings({ petWindows: e.target.checked })} /> Let pets climb and land on windows
                </label>
                <p className="dim small">
                  The climbers jump up onto the tops of your windows, and the fliers land on them. Turn this off and they get down and keep to the bottom of the screen.
                </p>
                <details className="pet-table">
                  <summary>How they react to each other’s powers</summary>
                  <table>
                    {(Object.keys(REACTS) as Power[]).map((power) => {
                      // Those who do the same thing share a row.
                      const rows = new Map<string, string[]>();
                      for (const [kind, r] of Object.entries(REACTS[power])) rows.set(r.does, [...(rows.get(r.does) ?? []), petName(kind as PetKind)]);
                      return (
                        <tbody key={power}>
                          <tr>
                            <th colSpan={2} scope="rowgroup">
                              When the {petName(POWERS[power].who)} {POWERS[power].what}
                            </th>
                          </tr>
                          {[...rows].map(([does, who]) => (
                            <tr key={does}>
                              <td>{who.join(', ')}</td>
                              <td>{does}</td>
                            </tr>
                          ))}
                        </tbody>
                      );
                    })}
                  </table>
                  <p className="dim small">They have to be close enough to notice. Anyone not listed just carries on.</p>
                </details>
              </fieldset>
              <div className="pet-kinds" data-tour="pets-who">
                {[
                  { name: 'Animals', about: 'Ones you could meet outside. They act like the real thing, give or take.', who: PETS.filter((p) => !p.myth) },
                  { name: 'Mythical creatures', about: 'Straight out of legends from all over the world. They’re friendly. Probably.', who: PETS.filter((p) => p.myth) },
                ].map((group) => (
                  <fieldset key={group.name}>
                    <legend>{group.name}</legend>
                    <p className="dim small">{group.about}</p>
                    <div className="choice-grid">
                      {group.who.map((p) => {
                        const chosen: PetKind[] = settings.pets?.length ? settings.pets : ['cat'];
                        const on = chosen.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-pressed={on}
                            className={`choice-card ${on ? 'on' : ''}`}
                            onClick={() => {
                              if (on && chosen.length === 1) return; // keep at least one
                              const pets = on ? chosen.filter((x) => x !== p.id) : [...chosen, p.id];
                              // Picking a pet while they're hidden brings them out.
                              actions.setSettings(on ? { pets } : { pets, petsOn: true });
                            }}
                          >
                            <span className={`choice-pic pet-pic${p.id === 'wendigo' ? ' tall' : ''}`} aria-hidden dangerouslySetInnerHTML={{ __html: petSvg(p.id, { pose: p.move === 'fly' && !p.lands ? 'walk' : 'sit', tails: p.id === 'kitsune' ? tails : undefined }) }} />
                            <span className="choice-name">{p.name}</span>
                            <span className="choice-hint">{p.hint}</span>
                            <span className="choice-hint pet-show">
                              ✦ {p.show}
                              {p.id === 'kitsune' && ` (${tails} so far${next ? `; next in ${next} point${next === 1 ? '' : 's'}` : ''})`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
                <p className="dim small">Pick as many as you like, from either list. Your pick is saved with your other settings.</p>
              </div>
              <fieldset className="pet-looks" data-tour="pets-looks">
                <legend>New looks</legend>
                <p className="dim small">
                  Some creatures earn a whole new look by doing their thing. Only real work counts toward them: each assignment once, if it was on your list as it is
                  (same type, due date and importance) at least {AGED / 3600e3} hours before you finished it, and it’s still done {SETTLE / 60e3} minutes later. Up to {CAP} a day count toward
                  each look, and the sample assignments don’t count. Overdue work only counts if it was on your list before it went late, early work if it was on your
                  list for a day or more, and exams and projects if you checked off at least half their time (and at least 30 minutes) in your plan.
                </p>
                <p className="dim small">
                  Never late? The phoenix and the baku can also be earned by keeping a clean record. Deleting something overdue, or pushing back its due date, spoils
                  that day. And the dog only asks that you keep coming back: your daily streak (the flame up top) counts toward its look.
                </p>
                <div className="choice-grid">
                  {(Object.entries(MILESTONES) as [PetKind, Milestone][]).map(([kind, m]) => {
                    const look = LOOKS[kind]!;
                    const info = PETS.find((p) => p.id === kind)!;
                    const progress = settings.petProgress?.[kind];
                    const bar = (n: number, goal: number, what: string, unit = '') => (
                      <span className="look-bar" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(n, goal)} aria-label={what}>
                        <i style={{ width: `${(Math.min(n, goal) / goal) * 100}%` }} />
                        <em>
                          {Math.min(n, goal)} / {goal}
                          {unit}
                        </em>
                      </span>
                    );
                    const got = !!progress?.at;
                    const wearing = settings.petLooks?.[kind] === look.id;
                    return (
                      <div key={kind} className={`choice-card look-card${got ? ' got' : ''}`}>
                        <span
                          className={`choice-pic pet-pic${kind === 'wendigo' ? ' tall' : ''}`}
                          aria-hidden
                          dangerouslySetInnerHTML={{ __html: petSvg(kind, { pose: info.move === 'fly' && !info.lands ? 'walk' : 'sit', tails: kind === 'kitsune' ? 9 : undefined }, look.id) }}
                        />
                        <span className="choice-name">{got ? look.name : `??? ${info.name.toLowerCase()}`}</span>
                        <span className="choice-hint">{got ? look.about : m.what}</span>
                        {got ? (
                          <div className="seg" role="radiogroup" aria-label={`${info.name}’s look`}>
                            <button type="button" role="radio" aria-checked={!wearing} className={wearing ? '' : 'on'} onClick={() => actions.setPetLook(kind, null)}>
                              Original
                            </button>
                            <button type="button" role="radio" aria-checked={wearing} className={wearing ? 'on' : ''} onClick={() => actions.setPetLook(kind, look.id)}>
                              New look
                            </button>
                          </div>
                        ) : (
                          <>
                            {bar(progressOf(progress, m, { settings, today }), m.goal, m.what, m.by === 'visits' ? ' in a row' : '')}
                            {m.or && (
                              <>
                                <span className="look-or">or</span>
                                <span className="choice-hint">{m.or.what}</span>
                                {bar(altOf(progress, m), m.or.goal, m.or.what, m.or.by === 'streak' ? ' in a row' : ' days')}
                              </>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}
          {cat === 'alerts' && (
            <>
              <fieldset>
                <legend>Plan alerts</legend>
                <label className="toggle">
                  <input type="checkbox" checked={!!settings.planAlerts} onChange={(e) => void setPlanAlerts(e.target.checked)} /> Alert me at each block and break
                </label>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={settings.switchAlerts !== false}
                    disabled={!settings.planAlerts}
                    onChange={(e) => setSwitchAlerts(e.target.checked)}
                  />{' '}
                  Switch alarm
                </label>
                <p className="dim small">The switch alarm plays partway through a block with more than one assignment, when it's time to move on to the next one. These are the same switches as on the Plan's timer.</p>
              </fieldset>
            <fieldset>
              <legend>Reminders</legend>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={settings.remindersEnabled}
                  disabled={!notifySupported()}
                  onChange={async (e) => {
                    if (e.target.checked) {
                      const ok = await requestNotify();
                      actions.setSettings({ remindersEnabled: ok });
                      actions.toast(ok ? 'Reminders on — a daily due/overdue summary.' : 'Allow notifications in your browser to turn this on.');
                    } else {
                      actions.setSettings({ remindersEnabled: false });
                    }
                  }}
                />{' '}
                Remind me about due &amp; overdue work
              </label>
              <p className="dim small">
                {!notifySupported()
                  ? 'This browser does not support notifications.'
                  : notifyPermission() === 'denied'
                    ? 'Notifications are blocked — allow them for this site in your browser settings.'
                    : 'A once-a-day browser summary when you open Miridian. The “Due soon” bar always shows your overdue & due-today work regardless.'}
              </p>
            </fieldset>
            </>
          )}
          {cat === 'matrix' && (
            <>
              <div className="matrix-demo">
                <MatrixChart onEdit={() => {}} showCompleted={false} preview />
              </div>
              <fieldset>
                <legend>Time axis</legend>
                <Pick
                  label="Days shown"
                  value={settings.matrixMaxDays}
                  options={[7, 14, 21, 30, 60].map((n) => ({ id: n, label: `${n}` }))}
                  onPick={(matrixMaxDays) => actions.setSettings({ matrixMaxDays })}
                />
                <div className="pick-row">
                  <label className="pick-label" htmlFor="s-days">Or any number, 7–60</label>
                  <input id="s-days" type="number" min={7} max={60} value={settings.matrixMaxDays} onChange={num('matrixMaxDays', 7, 60)} />
                </div>
                <p className="dim small">Work due later than that sits at the right edge.</p>
                <Choice
                  name="matrixScale"
                  value={settings.matrixScale ?? 'even'}
                  options={[
                    { id: 'even', label: 'Even', hint: 'Every day gets the same room' },
                    { id: 'soon', label: 'Closer look at soon', hint: 'More room for the next few days, less for later' },
                  ]}
                  preview={(id) => <MatrixPic lines={id === 'even' ? [4, 22, 40, 59, 77, 96] : [4, 45, 62, 75, 86, 96]} />}
                />
              </fieldset>
              <fieldset>
                <legend>Quadrants</legend>
                <Pick
                  label="Urgent: due within"
                  value={lines.days}
                  options={[1, 2, 3, 5, 7].map((n) => ({ id: n, label: n === 1 ? '1 day' : `${n}` }))}
                  onPick={(n) => actions.setSettings({ matrixUrgentDays: n === URGENT_DAYS ? undefined : n })}
                />
                <Pick
                  label="Important: scores at least"
                  value={lines.at}
                  options={[3, 4, 5, 6, 7].map((n) => ({ id: n, label: `${n}` }))}
                  onPick={(n) => actions.setSettings({ matrixImportantAt: n === IMPORTANT_THRESHOLD ? undefined : n })}
                />
                <p className="dim small">These move the dashed lines, and what counts as Do now, Plan, Quick wins or Later everywhere, like on Home and in exports. Your study plan keeps its own order.</p>
                <label className="toggle">
                  <input type="checkbox" checked={!!settings.matrixShade} onChange={(e) => actions.setSettings({ matrixShade: e.target.checked })} /> Tint the quadrants
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={settings.matrixNames !== false} onChange={(e) => actions.setSettings({ matrixNames: e.target.checked })} /> Show their names
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={settings.matrixGrid !== false} onChange={(e) => actions.setSettings({ matrixGrid: e.target.checked })} /> Show grid lines
                </label>
                <p className="dim small">With that off, the chart's outline and the dashed lines between the quadrants stay.</p>
              </fieldset>
              <fieldset>
                <legend>Titles</legend>
                <Choice
                  name="matrixLabels"
                  value={settings.matrixLabels ?? 'off'}
                  options={[
                    { id: 'off', label: 'None', hint: 'Point at a dot to see what it is' },
                    { id: 'top', label: 'Top five', hint: 'Just the highest priorities' },
                    { id: 'all', label: 'All that fit', hint: 'As many as there’s room for' },
                  ]}
                  preview={(id) => <MatrixPic titles={{ off: 0, top: 2, all: 4 }[id]} />}
                />
                <label className="toggle">
                  <input type="checkbox" checked={settings.matrixEventNames !== false} onChange={(e) => actions.setSettings({ matrixEventNames: e.target.checked })} /> Show event names
                </label>
                <p className="dim small">On their bands and by their dots. With that off, point at an event to see what it is.</p>
              </fieldset>
              <fieldset>
                <legend>Dots</legend>
                <Choice
                  name="matrixColor"
                  value={settings.matrixColor ?? 'theme'}
                  options={[
                    { id: 'theme', label: 'Theme color', hint: 'Brighter means more pressing' },
                    { id: 'type', label: 'By type', hint: 'A color each for exams, quizzes and so on' },
                  ]}
                  preview={(id) => <MatrixPic color={id === 'type' ? (t) => typeColor(t, settings.theme) : undefined} />}
                />
                <Pick
                  label="Size"
                  value={settings.matrixDots ?? 'medium'}
                  options={[
                    { id: 'small', label: 'Small' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'large', label: 'Large' },
                  ]}
                  onPick={(matrixDots) => actions.setSettings({ matrixDots })}
                />
                <label className="toggle">
                  <input type="checkbox" checked={!settings.matrixSameSize} onChange={(e) => actions.setSettings({ matrixSameSize: !e.target.checked })} /> Bigger dots for longer work
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={settings.matrixClimb !== false} onChange={(e) => actions.setSettings({ matrixClimb: e.target.checked })} /> Rise as the deadline gets closer
                </label>
                <p className="dim small">With that off, a dot's height is only how important the work is.</p>
              </fieldset>
              <fieldset>
                <legend>Zoom</legend>
                <label className="toggle">
                  <input type="checkbox" checked={settings.matrixWheel !== false} onChange={(e) => actions.setSettings({ matrixWheel: e.target.checked })} /> Scroll over the Matrix to zoom
                </label>
                <p className="dim small">The + and − buttons on the Matrix always work.</p>
              </fieldset>
              <button className="btn matrix-reset" onClick={() => actions.setSettings(MATRIX_DEFAULTS)}>
                Reset Matrix settings
              </button>
            </>
          )}
          {cat === 'sync' && syncConfigured() && <SyncSettings />}
          {cat === 'data' && (
            <fieldset>
              <legend>Data</legend>
              <p className="dim small">{hasCloud() ? 'Saved privately to your account and in this browser.' : 'Saved in this browser. Make a backup now and then.'}</p>
              <div className="btn-row">
                <button className="btn" onClick={async () => actions.toast(await downloadFile(`eisen-backup-${today}.json`, toJSON(actions.snapshot())))}>
                  Download backup (.json)
                </button>
                <button className="btn" onClick={() => file.current?.click()}>
                  Restore from backup
                </button>
                <input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} />
                {hasSamples && (
                  <button className="btn" onClick={() => actions.clearSamples()}>
                    Remove sample assignments
                  </button>
                )}
              </div>

              <div className="code-backup">
                <label htmlFor="save-code">Save code</label>
                <p className="dim small">Copy this and keep it somewhere (a note or doc). Paste it back anytime to restore everything — handy when the app can't save on its own, like an HTML file opened on a Chromebook.</p>
                <textarea id="save-code" className="code-box" readOnly rows={3} value={code} onFocus={(e) => e.currentTarget.select()} aria-label="Your save code" />
                <div className="btn-row">
                  <button className="btn" onClick={copyCode}>{copied ? 'Copied ✓' : 'Copy save code'}</button>
                </div>
                <label htmlFor="load-code">Restore from a code</label>
                <textarea id="load-code" className="code-box" rows={3} value={pasteCode} placeholder="Paste a save code here…" onChange={(e) => setPasteCode(e.target.value)} aria-label="Paste a save code to restore" />
                <div className="btn-row">
                  <button className="btn" disabled={!pasteCode.trim()} onClick={restoreFromCode}>Restore from code</button>
                </div>
              </div>
              {restore && (
                <Modal title={restore.data ? 'Overwrite your data?' : 'Couldn’t import'} onClose={() => setRestore(null)}>
                  <p className="overwrite-msg">{restore.msg}</p>
                  {restore.data && (
                    <p className="warn-note">⚠ This replaces <b>everything</b> currently on this device and can’t be undone. Make a backup first if you’re unsure.</p>
                  )}
                  <div className="modal-actions">
                    {restore.data && (
                      <button className="btn danger" onClick={() => { actions.replaceAll(restore.data!); setRestore(null); actions.toast('Data replaced from backup'); }}>
                        Replace everything
                      </button>
                    )}
                    <button className="btn" onClick={() => setRestore(null)}>
                      {restore.data ? 'Cancel' : 'OK'}
                    </button>
                  </div>
                </Modal>
              )}
              {!confirmClear ? (
                <button className="btn danger" onClick={() => setConfirmClear(true)}>
                  Delete all assignments…
                </button>
              ) : (
                <div className="confirm">
                  <span>Delete all {getState().assignments.length} assignments? This can't be undone.</span>
                  <button className="btn danger small" onClick={() => { actions.clearAll(); setConfirmClear(false); }}>
                    Delete all
                  </button>
                  <button className="btn small" onClick={() => setConfirmClear(false)}>
                    Cancel
                  </button>
                </div>
              )}
            </fieldset>
          )}
          {cat === 'keys' && (
            <fieldset>
              <legend>Keyboard shortcuts</legend>
              <dl className="keys">
                <dt><kbd>1</kbd>–<kbd>5</kbd></dt><dd>Home · Matrix · Plan · Calendar · Feedback</dd>
                <dt><kbd>N</kbd></dt><dd>New assignment</dd>
                <dt><kbd>T</kbd></dt><dd>Open or close the pop-out timer</dd>
                <dt><kbd>⌘/Ctrl</kbd> <kbd>Z</kbd></dt><dd>Undo adding, deleting or checking off (add <kbd>Shift</kbd> to redo)</dd>
                <dt><kbd>/</kbd></dt><dd>Search assignments</dd>
                <dt><kbd>Esc</kbd></dt><dd>Close a window like this one</dd>
              </dl>
            </fieldset>
          )}
        </div>
      </div>
    </Modal>
  );
}
