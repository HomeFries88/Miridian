import { useCallback, useEffect, useRef, useState } from 'react';
import { actions, useStore } from '../store';
import { fetchCalendarCandidates, CalendarError, type CalCandidate } from '../lib/gcal';
import { TYPE_META } from '../lib/scoring';
import { DurationCell, DurationControls } from './DurationSlider';
import { RecurrenceControls } from './RecurrenceControls';
import { ImportanceCell, ImportanceSelect } from './ImportanceSelect';
import { NO_RECUR, expandCand, type RecurValue } from '../lib/recurrence';
import type { AssignmentType } from '../types';

const TYPES = Object.keys(TYPE_META) as AssignmentType[];

/** "Import from Google Calendar" button + preview/select modal. Shown only when signed in. */
export function CalendarButton() {
  const user = useStore((s) => s.user);
  const token = useStore((s) => s.googleToken);
  const existing = useStore((s) => s.assignments);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ msg: string; reconnect: boolean } | null>(null);
  const [cands, setCands] = useState<CalCandidate[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [types, setTypes] = useState<Record<string, AssignmentType>>({});
  const [dur, setDur] = useState(60);
  const [durMode, setDurMode] = useState<'all' | 'each'>('all');
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [recur, setRecur] = useState<RecurValue>(NO_RECUR);
  const [imp, setImp] = useState(0);
  const [importances, setImportances] = useState<Record<string, number>>({});
  const triggeredOpen = useRef(false);

  const imported = new Set(existing.map((a) => a.sourceId).filter(Boolean) as string[]);

  const load = useCallback(async (tok: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchCalendarCandidates(tok);
      setCands(list);
      // Pre-select everything not already imported.
      const pick: Record<string, boolean> = {};
      const tps: Record<string, AssignmentType> = {};
      const have = new Set(existing.map((a) => a.sourceId).filter(Boolean) as string[]);
      for (const c of list) {
        pick[c.sourceId] = !have.has(c.sourceId);
        tps[c.sourceId] = c.type;
      }
      setPicked(pick);
      setTypes(tps);
    } catch (e) {
      const ce = e as CalendarError;
      setError({ msg: ce.message || 'Could not load your calendar.', reconnect: Boolean(ce.needsReconnect) });
    } finally {
      setLoading(false);
    }
  }, [existing]);

  // If we just came back from a Google reconnect, auto-open and load.
  useEffect(() => {
    let flag = false;
    try {
      flag = sessionStorage.getItem('eisen.openImport') === '1';
    } catch {
      /* ignore */
    }
    if (flag && token && !triggeredOpen.current) {
      triggeredOpen.current = true;
      try {
        sessionStorage.removeItem('eisen.openImport');
      } catch {
        /* ignore */
      }
      setOpen(true);
      void load(token);
    }
  }, [token, load]);

  if (!user) return null;

  const start = () => {
    if (token) {
      setOpen(true);
      void load(token);
    } else {
      // No Google token (email sign-in, or token lost on refresh) → reconnect.
      actions.connectCalendar();
    }
  };

  const selectedCount = cands.filter((c) => picked[c.sourceId] && !imported.has(c.sourceId)).length;

  const doImport = () => {
    const chosen = cands
      .filter((c) => picked[c.sourceId] && !imported.has(c.sourceId))
      .map((c) => {
        const type = types[c.sourceId] ?? c.type;
        const isEvent = type === 'event';
        const isTask = type === 'task';
        // A blocking event keeps its real start time + length so the plan can
        // schedule around it; a task takes 0 time; a study-type import uses the slider.
        return {
          sourceId: c.sourceId,
          title: c.title,
          dueDate: c.dueDate,
          dueTime: isEvent ? c.startTime : undefined,
          type,
          // Events keep a completion time (their length), editable per row in Customize mode.
          estimatedMinutes: isTask ? 0 : isEvent ? (durMode === 'each' ? durations[c.sourceId] ?? c.estimatedMinutes : c.estimatedMinutes) : durMode === 'each' ? durations[c.sourceId] ?? dur : dur,
          // Importance is a task-only concept.
          importanceBoost: isTask ? (durMode === 'each' ? importances[c.sourceId] ?? imp : imp) || undefined : undefined,
        };
      })
      .flatMap((c) => expandCand(c, recur));
    actions.importCalendar(chosen);
    setOpen(false);
  };

  return (
    <>
      <div className="cal-import">
        <div className="cal-sep"><span>or</span></div>
        <button className="btn wide cal-trigger" onClick={start} title="Pull events from your Google Calendar">
          📅 Import from Google Calendar
        </button>
      </div>

      {open && (
        <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="modal wide" role="dialog" aria-label="Import from Google Calendar" aria-modal="true">
            <div className="panel-head">
              <h2>IMPORT FROM CALENDAR</h2>
              <button className="x" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="modal-body">
              {loading && <p className="dim">Loading your next few weeks of events…</p>}

              {error && (
                <div className="confirm" style={{ borderStyle: 'solid' }}>
                  <span>{error.msg}</span>
                  {error.reconnect && (
                    <button className="btn small" onClick={() => actions.connectCalendar()}>
                      Reconnect Google
                    </button>
                  )}
                </div>
              )}

              {!loading && !error && cands.length === 0 && (
                <p className="dim">No upcoming events found in your primary calendar.</p>
              )}

              {!loading && !error && cands.length > 0 && (
                <>
                  <div className="cal-tools">
                    <span className="dim small">{selectedCount} selected</span>
                    <div className="grow" />
                    <button className="btn small" onClick={() => setPicked(Object.fromEntries(cands.map((c) => [c.sourceId, !imported.has(c.sourceId)])))}>All</button>
                    <button className="btn small" onClick={() => setPicked({})}>None</button>
                  </div>
                  <div className="import-defaults">
                    <span className="defaults-label">Apply to all</span>
                    <DurationControls
                      mode={durMode}
                      setMode={(m) => {
                        if (m === 'each') {
                          // Seed each row's duration from its own calendar length so events keep their real time.
                          setDurations(Object.fromEntries(cands.map((c) => [c.sourceId, c.estimatedMinutes || dur])));
                          setImportances(Object.fromEntries(cands.map((c) => [c.sourceId, imp])));
                        }
                        setDurMode(m);
                      }}
                      value={dur}
                      onChange={setDur}
                    />
                    <div className="defaults-row">
                      {durMode === 'all' ? (
                        <ImportanceSelect value={imp} onChange={setImp} id="cal-imp" />
                      ) : (
                        <span className="imp-pick">Importance <span className="dim small">per row ↓</span></span>
                      )}
                      <RecurrenceControls value={recur} onChange={setRecur} idPrefix="cal" label="Repeat each" inline />
                    </div>
                  </div>
                  <ul className="cal-list">
                    {cands.map((c) => {
                      const already = imported.has(c.sourceId);
                      return (
                        <li key={c.sourceId} className={`cal-row ${already ? 'is-imported' : ''}`}>
                          <input
                            type="checkbox"
                            className="check"
                            checked={!already && Boolean(picked[c.sourceId])}
                            disabled={already}
                            onChange={(e) => setPicked((p) => ({ ...p, [c.sourceId]: e.target.checked }))}
                            aria-label={`Import ${c.title}`}
                          />
                          <div className="cal-main">
                            <span className="cal-title">{c.title}</span>
                            <span className="dim small">{c.when}{already ? ' · already imported' : ''}</span>
                          </div>
                          {durMode === 'each' && (types[c.sourceId] ?? c.type) !== 'task' && (
                            <DurationCell value={durations[c.sourceId] ?? c.estimatedMinutes ?? dur} onChange={(v) => setDurations((d) => ({ ...d, [c.sourceId]: v }))} disabled={already} />
                          )}
                          {durMode === 'each' && (types[c.sourceId] ?? c.type) === 'task' && (
                            <ImportanceCell value={importances[c.sourceId] ?? imp} onChange={(v) => setImportances((d) => ({ ...d, [c.sourceId]: v }))} disabled={already} />
                          )}
                          <select
                            className="cal-type"
                            value={types[c.sourceId] ?? c.type}
                            disabled={already}
                            onChange={(e) => setTypes((t) => ({ ...t, [c.sourceId]: e.target.value as AssignmentType }))}
                            aria-label={`Type for ${c.title}`}
                          >
                            {TYPES.map((t) => (
                              <option key={t} value={t}>{TYPE_META[t].short}</option>
                            ))}
                          </select>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
            <div className="modal-body" style={{ paddingTop: 0 }}>
              <div className="modal-actions">
                <button className="btn primary" disabled={selectedCount === 0} onClick={doImport}>
                  Import {selectedCount || ''} {selectedCount === 1 ? 'event' : 'events'}
                </button>
                <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
                {cands.length > 0 && <span className="dim small" style={{ marginLeft: 'auto', alignSelf: 'center' }}>Dates come from each event; adjust after import.</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
