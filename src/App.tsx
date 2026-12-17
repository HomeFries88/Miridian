import { useEffect, useRef, useState } from 'react';
import { actions, getState, initAuth, useStore } from './store';
import { printableHTML, toCSV, toJSON, toTXT } from './lib/export';
import { emitMoment, exportStars } from './lib/moments';
import { canPrint, downloadFile } from './lib/platform';
import { applyTheme } from './lib/themes';
import { Panel, Split } from './components/Split';
import { AssignmentForm } from './components/AssignmentForm';
import { AuthControl } from './components/AuthControl';
import { CalendarButton } from './components/CalendarImport';
import { EmailButton } from './components/EmailImport';
import { PasteButton } from './components/PasteImport';
import { AssignmentList } from './components/AssignmentList';
import { MatrixChart } from './components/MatrixChart';
import { EditModal } from './components/EditModal';
import { DailyPlan } from './components/DailyPlan';
import { PlanAlerts, togglePopout } from './components/FocusTimer';
import { Pets } from './components/Pets';
import { CalendarView } from './components/CalendarView';
import { FeedbackView } from './components/FeedbackView';
import { HomeView, type Win } from './components/HomeView';
import { Tour, isFirstVisit } from './components/Tour';
import { SettingsDrawer, type Cat } from './components/SettingsDrawer';
import { DueSoon } from './components/DueSoon';
import { CommunityBar } from './components/CommunityBar';
import { StreakChip } from './components/Streak';
import { PetGuide } from './components/PetGuide';
import type { PetKind } from './lib/petArt';
import { maybeNotifyDueSoon } from './lib/notify';
import { heartbeat } from './lib/sync';
import { resync, startAutoSync, useAutoSync } from './lib/autosync';
import { SyncConflictModal } from './components/SyncSettings';

const WINS: Win[] = ['home', 'matrix', 'plan', 'calendar', 'feedback']; // order = keys 1–5

// Are we loading straight into a signed-in session? True when returning from an
// OAuth / magic-link redirect, or when a Supabase session is already stored.
// Used to drop the sign-in wipe over the screen before the workspace paints.
function signInIncoming(): boolean {
  try {
    if (/[#&?](access_token|refresh_token|code)=/.test(window.location.href)) return true;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /^sb-.*-auth-token$/.test(k)) return true;
    }
  } catch {
    /* storage blocked */
  }
  return false;
}

function useNarrow(px = 900) {
  const q = `(max-width: ${px}px)`;
  const [n, setN] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setN(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return n;
}

export function App() {
  const [win, setWin] = useState<Win>(() => WINS.find((w) => location.hash === `#${w}`) ?? 'home');
  // First visit on this device → walk them through the app (replayable from Home).
  const [touring, setTouring] = useState(() => isFirstVisit(signInIncoming()));
  const [tourSettings, setTourSettings] = useState<Cat | undefined>(); // the page of Settings the tour is showing
  const [editId, setEditId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The pet guide: who to show first, and whether to go back to Settings after. */
  const [guide, setGuide] = useState<{ start?: PetKind; back?: boolean } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  // Hide events from the matrix (remembered on this device).
  const [showEvents, setShowEvents] = useState(() => {
    try {
      return localStorage.getItem('eisen.showEvents') !== '0';
    } catch {
      return true;
    }
  });
  const toggleEvents = (on: boolean) => {
    setShowEvents(on);
    try {
      localStorage.setItem('eisen.showEvents', on ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  const [mobileTab, setMobileTab] = useState<'input' | 'list' | 'matrix'>('matrix');
  const narrow = useNarrow();
  const phone = useNarrow(600); // phone layout: compact header, stats move to Home
  const titleRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const toast = useStore((s) => s.toast);
  const saveStatus = useStore((s) => s.saveStatus);
  const hasSamples = useStore((s) => s.assignments.some((a) => a.id.startsWith('sample-')));
  const wipe = useStore((s) => s.wipe);
  const autoSync = useAutoSync();
  const theme = useStore((s) => s.settings.theme);
  const nav = useStore((s) => s.settings.nav ?? 'top');
  const windowStyle = useStore((s) => s.settings.windowStyle ?? 'boxed');
  const density = useStore((s) => s.settings.density ?? 'comfortable');
  const scanlines = useStore((s) => s.settings.scanlines !== false);
  const remindersEnabled = useStore((s) => s.settings.remindersEnabled);
  const today = useStore((s) => s.today);
  const assignmentCount = useStore((s) => s.assignments.length);
  const lastStep = useStore((s) => s.past.at(-1)?.label);
  // null = no overlay; 'cover' = holding the screen before data loads;
  // 'reveal' = sweeping away to show the (new) workspace.
  const [wipePhase, setWipePhase] = useState<'cover' | 'reveal' | null>(() => (signInIncoming() ? 'cover' : null));

  useEffect(() => {
    initAuth();
    startAutoSync();
  }, []);

  // Once-a-day due/overdue summary notification (opt-in). Re-checks when the day
  // rolls over or the data loads; maybeNotifyDueSoon itself dedupes to once/day.
  useEffect(() => {
    if (!remindersEnabled) return;
    const s = getState();
    maybeNotifyDueSoon(s.assignments, s.today, s.now, s.settings.dailyStudyMinutes);
  }, [remindersEnabled, today, assignmentCount]);

  // Recolor the whole app when the theme changes (also applies a signed-in
  // user's synced theme once their settings load).
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Layout settings: the CSS reads these off <html data-…> (the pop-out timer copies them too).
  useEffect(() => {
    const d = document.documentElement.dataset;
    d.nav = nav;
    d.windows = windowStyle;
    d.density = density;
    d.scanlines = scanlines ? 'on' : 'off';
  }, [nav, windowStyle, density, scanlines]);

  // Sign-in / sign-out swaps the whole dataset at once; without the wipe it
  // looks like the UI glitches. The account event bumps `wipe` → start the
  // sweep. (On a sign-in redirect the overlay is already covering the screen.)
  useEffect(() => {
    if (wipe === 0) return;
    setWipePhase('reveal');
    // A Google sign-in/out just swapped the whole dataset; if username auto-sync is
    // on, re-check against it so an older Google copy can't replace newer synced data.
    void resync();
  }, [wipe]);

  // Once the sweep starts, remove the overlay after it finishes.
  useEffect(() => {
    if (wipePhase !== 'reveal') return;
    const t = setTimeout(() => setWipePhase(null), 820);
    return () => clearTimeout(t);
  }, [wipePhase]);

  // Safety net: if we're holding the cover but no account event arrives (e.g. a
  // stored session turned out to be expired), reveal anyway so it can't stick.
  useEffect(() => {
    if (wipePhase !== 'cover') return;
    const t = setTimeout(() => setWipePhase('reveal'), 2500);
    return () => clearTimeout(t);
  }, [wipePhase]);

  // Window <-> hash. Don't touch the URL while an auth redirect is still in it —
  // the magic-link / OAuth session comes back in the hash (#access_token=…) and
  // Supabase must read it first; it cleans the URL up itself afterward.
  useEffect(() => {
    if (/[#&?](access_token|refresh_token|code|error)=/.test(window.location.href)) return;
    try {
      history.replaceState(null, '', `#${win}`);
    } catch {
      /* sandboxed */
    }
  }, [win]);

  // Live clock: advance every minute (and roll the day over) so matrix dots
  // creep toward "now" in real time; also refresh on focus / tab return.
  useEffect(() => {
    const check = () => actions.tick();
    actions.settleMilestones(); // (anything that's counted while the app was closed)
    // The daily streak: today counts the first time you use the app (not just for a tab left open overnight).
    const here = () => actions.markVisit();
    here();
    window.addEventListener('pointerdown', here, { capture: true, passive: true });
    window.addEventListener('keydown', here, { capture: true, passive: true });
    document.addEventListener('visibilitychange', here);
    const t = setInterval(check, 60_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      window.removeEventListener('pointerdown', here, { capture: true });
      window.removeEventListener('keydown', here, { capture: true });
      document.removeEventListener('visibilitychange', here);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // Presence: let the server know this app is open (drives the "online now" count).
  // Aggregate-only — just a random session id + timestamp, no personal data.
  useEffect(() => {
    void heartbeat();
    const t = setInterval(() => void heartbeat(), 25_000);
    return () => clearInterval(t);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // Not while typing (a checkbox that was just clicked doesn't count).
      const typing = t.closest('input:not([type="checkbox"], [type="radio"]), select, textarea, [contenteditable="true"]') || document.querySelector('.scrim, .tour');
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) actions.redo();
        else actions.undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing) return;
      const n = Number(e.key);
      if (n >= 1 && n <= WINS.length) setWin(WINS[n - 1]);
      else if (e.key === 'n' || e.key === 'N') newAssignment();
      else if (e.key === 't' || e.key === 'T') {
        if (!e.repeat) void togglePopout();
      } else if (e.key === 'g' || e.key === 'G') {
        setGuide({});
      } else if (e.key === '/') {
        setWin('matrix');
        setMobileTab('list');
        setTimeout(() => searchRef.current?.focus(), 30);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function newAssignment() {
    setWin('matrix');
    setMobileTab('input');
    setTimeout(() => titleRef.current?.focus(), 30);
  }

  useEffect(() => {
    if (!exportOpen) return;
    const close = (e: MouseEvent) => !(e.target as HTMLElement).closest('.export') && setExportOpen(false);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [exportOpen]);

  const doExport = async (kind: 'csv' | 'txt' | 'json') => {
    setExportOpen(false);
    const s = getState();
    const name = `assignments-${s.today}.${kind}`;
    const data =
      kind === 'csv' ? toCSV(s.assignments, s.settings, s.today) : kind === 'txt' ? toTXT(s.assignments, s.settings, s.today, s.plan) : toJSON(actions.snapshot());
    const msg = await downloadFile(name, data);
    actions.toast(msg);
    if (/^(Saved|Downloaded)/.test(msg)) emitMoment(exportStars(s.assignments.length));
  };

  const doPrint = async () => {
    setWin('plan');
    if (canPrint()) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          window.print();
          emitMoment(exportStars(getState().plan?.blocks.length ?? 1)); // (once its window has closed)
        }),
      );
    } else {
      const s = getState();
      const msg = await downloadFile(`daily-plan-${s.today}.html`, printableHTML(s.plan, s.assignments));
      if (/^(Saved|Downloaded)/.test(msg)) emitMoment(exportStars(s.plan?.blocks.length ?? 1));
      actions.toast(msg.startsWith('Saved') ? `${msg} — open it to print or save as PDF` : msg, undefined, 6000);
    }
  };

  const input = (
    <Panel title="INPUT" tour="input">
      <AssignmentForm ref={titleRef} />
      <CalendarButton />
      <EmailButton />
      <PasteButton />
    </Panel>
  );
  const list = (
    <Panel title="ASSIGNMENTS" tour="list">
      <AssignmentList ref={searchRef} onEdit={setEditId} />
    </Panel>
  );
  const matrix = (
    <Panel
      title="MATRIX"
      tour="matrix"
      right={
        <span className="toggles">
          <label className="toggle">
            <input type="checkbox" checked={showEvents} onChange={(e) => toggleEvents(e.target.checked)} /> show events
          </label>
          <label className="toggle">
            <input type="checkbox" checked={showCompleted} onChange={(e) => setShowCompleted(e.target.checked)} /> show done
          </label>
        </span>
      }
    >
      <MatrixChart onEdit={setEditId} showCompleted={showCompleted} showEvents={showEvents} touch={narrow} />
    </Panel>
  );

  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="brand">
          <span className="logo" aria-hidden>
            ▚
          </span>
          <span>Miridian</span>
        </div>
        <nav className="tabs" role="tablist" aria-label="Windows" data-tour="tabs">
          {WINS.map((w, i) => (
            <button key={w} role="tab" aria-selected={win === w} className={win === w ? 'on' : ''} onClick={() => setWin(w)}>
              <span className="tab-br" aria-hidden>[ </span>
              {w.toUpperCase()}
              <span className="tab-br" aria-hidden> ]</span> <kbd>{i + 1}</kbd>
            </button>
          ))}
        </nav>
        <div className="top-actions">
          {!phone && <CommunityBar />}
          <StreakChip />
          {autoSync.user ? (
            // Username auto-sync is on: show its state (click to open Settings / the conflict choice).
            <button
              className={`save save-btn sync-${autoSync.status}`}
              title={autoSync.status === 'error' ? `Sync problem: ${autoSync.error}` : `Auto-sync as ${autoSync.user}`}
              onClick={() => (autoSync.conflict ? window.dispatchEvent(new Event('miridian-sync-conflict')) : setSettingsOpen(true))}
            >
              {autoSync.status === 'syncing'
                ? '↻ syncing'
                : autoSync.status === 'offline'
                  ? '○ offline'
                  : autoSync.status === 'conflict'
                    ? '▲ choose copy'
                    : autoSync.status === 'error'
                      ? '▲ sync error'
                      : '● synced'}
            </button>
          ) : (
            <span className={`save save-${saveStatus}`} title={saveStatus === 'cloud' ? 'Saved to your account' : saveStatus === 'local' ? 'Saved in this browser' : 'Could not save'}>
              {saveStatus === 'cloud' ? '● synced' : saveStatus === 'local' ? '● saved' : '▲ not saved'}
            </span>
          )}
          <button
            className="btn undo-btn"
            data-tour="undo"
            onClick={() => actions.undo()}
            disabled={!lastStep}
            aria-label={lastStep ? `Undo: ${lastStep}` : 'Undo'}
            title={lastStep ? `Undo: ${lastStep} (${/Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl+'}Z)` : 'Nothing to undo yet: this takes back adding, deleting and checking off assignments'}
          >
            ↶<span className="undo-word"> Undo</span>
          </button>
          <div className="export" data-tour="export">
            <button className="btn export-btn" aria-haspopup="menu" aria-expanded={exportOpen} aria-label="Export or print" onClick={() => setExportOpen((o) => !o)}>
              {phone ? '⋯' : 'Export ▾'}
            </button>
            {exportOpen && (
              <div className="menu" role="menu">
                <button role="menuitem" onClick={() => doExport('csv')}>CSV (.csv)</button>
                <button role="menuitem" onClick={() => doExport('txt')}>Text (.txt)</button>
                <button role="menuitem" onClick={() => doExport('json')}>Backup (.json)</button>
                <button role="menuitem" onClick={() => { setExportOpen(false); void doPrint(); }}>Print plan / PDF</button>
              </div>
            )}
          </div>
          {!phone && (
            <button className="btn" onClick={doPrint} title="Print or save today's plan as PDF">
              Print<span className="wide-only"> plan</span>
            </button>
          )}
          <button className="btn icon settings-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings" data-tour="settings">
            ⚙<span className="side-only"> Settings</span>
          </button>
          <AuthControl />
        </div>
      </header>

      {/* Everything beside the bar (below it, or next to it when it's a sidebar). */}
      <div className="app-body">
      {hasSamples && win === 'matrix' && (
        <div className="sample-note no-print">
          Showing sample assignments so you can see how it works.
          <button className="linkish" onClick={() => actions.clearSamples()}>
            Clear samples
          </button>
        </div>
      )}

      <DueSoon onOpen={setEditId} />

      <main className="main">
        {win === 'home' ? (
          <HomeView onGo={setWin} onEdit={setEditId} onNew={newAssignment} onTour={() => setTouring(true)} community={phone ? <CommunityBar /> : null} />
        ) : win === 'matrix' ? (
          narrow ? (
            <div className="mobile">
              <div className="seg mobile-tabs" role="tablist">
                {(['input', 'list', 'matrix'] as const).map((t) => (
                  <button key={t} role="tab" aria-selected={mobileTab === t} className={mobileTab === t ? 'on' : ''} onClick={() => setMobileTab(t)}>
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="mobile-body">{mobileTab === 'input' ? input : mobileTab === 'list' ? list : matrix}</div>
            </div>
          ) : (
            <Split id="cols" direction="horizontal" defaultSize={32} min={[22, 40]}>
              <Split id="left" direction="vertical" defaultSize={52} min={[25, 20]}>
                {input}
                {list}
              </Split>
              {matrix}
            </Split>
          )
        ) : win === 'plan' ? (
          <DailyPlan onOpenMatrix={() => setWin('matrix')} onEdit={setEditId} />
        ) : win === 'calendar' ? (
          <CalendarView onEdit={setEditId} />
        ) : (
          <FeedbackView />
        )}
      </main>
      </div>
      {/* Plan alerts + the pop-out timer run whatever page you're on. */}
      <PlanAlerts />
      <Pets page={win} />

      {wipePhase && (
        <div className={`wipe ${wipePhase}`} aria-hidden>
          <span className="wipe-brand">▚ Miridian</span>
        </div>
      )}

      {touring && (
        <Tour
          show={(w, pane, settings) => {
            setWin(w);
            if (pane) setMobileTab(pane);
            setTourSettings(settings);
          }}
          onClose={() => {
            setTouring(false);
            setTourSettings(undefined);
            setWin('home');
          }}
        />
      )}
      {editId && <EditModal id={editId} onClose={() => setEditId(null)} />}
      {(settingsOpen || tourSettings) && (
        <SettingsDrawer
          page={tourSettings}
          onClose={() => setSettingsOpen(false)}
          onGuide={(start) => {
            setSettingsOpen(false);
            setGuide({ start, back: true });
          }}
        />
      )}
      {guide && (
        <PetGuide
          start={guide.start}
          onClose={() => {
            if (guide.back) setSettingsOpen(true);
            setGuide(null);
          }}
        />
      )}
      <SyncConflictModal />
      {toast && (
        <div className="toast no-print" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button className="linkish" onClick={toast.undo}>
              {toast.action ?? 'Undo'}
            </button>
          )}
          <button className="x" onClick={() => actions.dismissToast()} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
