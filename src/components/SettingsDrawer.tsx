import { useRef, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { downloadFile, hasCloud, migrate } from '../lib/platform';
import { parseCode, toCode, toJSON } from '../lib/export';
import { syncConfigured } from '../lib/sync';
import { SyncSettings } from './SyncSettings';
import { THEME_GROUPS } from '../lib/themes';
import { FIRST_TAILS, tailsFor } from '../lib/moments';
import { LOOKS, PETS, petSvg, type PetKind } from '../lib/petArt';
import { chosenPets, petName, stillPose, upNext } from './PetGuide';
import { outfitOf } from '../lib/seasons';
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
/** An on/off switch, with what it does a click away (ⓘ). */
function Toggle({ checked, onChange, label, tour, children }: { checked: boolean; onChange: (on: boolean) => void; label: string; tour?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="toggle-row" data-tour={tour}>
      <label className="toggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
      </label>
      <button type="button" className="info-btn" aria-expanded={open} aria-label={`About “${label}”`} onClick={() => setOpen(!open)}>
        ⓘ
      </button>
      {open && <p className="dim small info-text">{children}</p>}
    </div>
  );
}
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
/** `onGuide`: open the pet guide (at this creature). */
export function SettingsDrawer({ onClose, page, onGuide }: { onClose: () => void; page?: Cat; onGuide: (start?: PetKind) => void }) {
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const assignments = useStore((s) => s.assignments);
  const hasSamples = useStore((s) => s.assignments.some((a) => a.id.startsWith('sample-')));
  const tails = Math.max(settings.petTails ?? FIRST_TAILS, tailsFor(assignments));
  const soon = upNext(settings, today);
  const outfit = outfitOf(settings, today);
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
                <Toggle checked={!!settings.petsOn} onChange={(v) => actions.setSettings({ petsOn: v })} label="Show pets">
                  Little creatures that live along the bottom of the screen. They play together, keep to the clock (night owls come out after dark), nap through your
                  plan’s breaks, cheer when you check off work, and say hi when you click them.
                </Toggle>
                <Toggle checked={!!settings.petDots} onChange={(v) => actions.setSettings({ petDots: v })} label="Play with the dots on the Matrix" tour="pets-dots">
                  While the Matrix is open, special moves happen to the assignment’s real dot: the frog snaps a deleted one off the chart, the fox leaps up at a new one.
                  Everywhere else (and with this off), they use a little page along the bottom.
                </Toggle>
                <Toggle checked={settings.petWindows !== false} onChange={(v) => actions.setSettings({ petWindows: v })} label="Climb and land on windows">
                  The climbers jump up onto the tops of your windows, and the fliers land on them. Turn this off and they keep to the bottom of the screen.
                </Toggle>
                <Toggle checked={settings.petOutfits !== false} onChange={(v) => actions.setSettings({ petOutfits: v })} label="Dress for the season">
                  A knit beanie in winter, a flower crown in spring, a straw sun hat in summer and autumn leaves in autumn. Each season also has its own colors to earn,
                  only while it lasts: see the pet guide.
                </Toggle>
                <Toggle checked={!!settings.petSouth} onChange={(v) => actions.setSettings({ petSouth: v })} label="Southern hemisphere seasons">
                  Summer in December, winter in June: for the seasonal outfits and colors.
                </Toggle>
              </fieldset>
              <fieldset data-tour="pets-guide">
                <legend>Your pets</legend>
                <div className="pet-crew">
                  {chosenPets(settings).map((k) => {
                    const p = PETS.find((x) => x.id === k)!;
                    return (
                      <button
                        key={k}
                        type="button"
                        className={`pet-crew-pic pet-pic${k === 'wendigo' ? ' tall' : ''}`}
                        title={`${p.name}: see it in the pet guide`}
                        aria-label={`${p.name}: see it in the pet guide`}
                        onClick={() => onGuide(k)}
                        dangerouslySetInnerHTML={{ __html: petSvg(k, { ...stillPose(p, tails), wear: outfit.wear }, settings.petLooks?.[k] === LOOKS[k]?.id ? settings.petLooks?.[k] : undefined, outfit.coat) }}
                      />
                    );
                  })}
                </div>
                {soon && (
                  <button type="button" className="guide-soon" onClick={() => onGuide(soon.kind)}>
                    <span>✦ Up next:</span> the {petName(soon.kind).toLowerCase()}’s new look, {soon.n} / {soon.goal}
                  </button>
                )}
                <button type="button" className="btn primary" onClick={() => onGuide()}>
                  Open the pet guide <kbd>G</kbd>
                </button>
                <p className="dim small">
                  Meet all {PETS.length} creatures, choose who’s out, and see their special moves, how they get on with each other, and the new looks they can earn.
                </p>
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
                <dt><kbd>G</kbd></dt><dd>Open the pet guide</dd>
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
