import { useState } from 'react';
import { actions, useStore } from '../store';
import { parseClassroomPaste, type ParsedAssignment } from '../lib/classroomPaste';
import { addDays } from '../lib/dates';
import { TYPE_META } from '../lib/scoring';
import { guessType } from '../lib/gcal';
import { DurationCell, DurationControls } from './DurationSlider';
import { RecurrenceControls } from './RecurrenceControls';
import { ImportanceCell, ImportanceSelect } from './ImportanceSelect';
import { NO_RECUR, expandCand, type RecurValue } from '../lib/recurrence';
import type { AssignmentType } from '../types';

const TYPES = Object.keys(TYPE_META) as AssignmentType[];

/**
 * "Paste from Classroom" — turn a copied Google Classroom To-do list into tasks.
 * No sign-in or API, so it works even when the school account is locked down.
 * Many Classroom items have no due date, so the review step lets you date them.
 */
export function PasteButton() {
  const today = useStore((s) => s.today);
  const existing = useStore((s) => s.assignments);
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const [parsed, setParsed] = useState<ParsedAssignment[] | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [types, setTypes] = useState<Record<string, AssignmentType>>({});
  const [batchDate, setBatchDate] = useState(() => addDays(today, 7));
  const [dur, setDur] = useState(30);
  const [durMode, setDurMode] = useState<'all' | 'each'>('all');
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [recur, setRecur] = useState<RecurValue>(NO_RECUR);
  const [imp, setImp] = useState(0);
  const [importances, setImportances] = useState<Record<string, number>>({});

  const imported = new Set(existing.map((a) => a.sourceId).filter(Boolean) as string[]);

  const reset = () => {
    setParsed(null);
    setRaw('');
    setPicked({});
    setTitles({});
    setDates({});
    setTypes({});
    setDurations({});
  };
  const close = () => {
    setOpen(false);
    reset();
  };

  const find = () => {
    const list = parseClassroomPaste(raw);
    const pick: Record<string, boolean> = {};
    const ttl: Record<string, string> = {};
    const dts: Record<string, string> = {};
    const tps: Record<string, AssignmentType> = {};
    for (const a of list) {
      pick[a.sourceId] = !imported.has(a.sourceId);
      ttl[a.sourceId] = a.title;
      dts[a.sourceId] = a.dueDate ?? '';
      tps[a.sourceId] = guessType(a.title);
    }
    setParsed(list);
    setPicked(pick);
    setTitles(ttl);
    setDates(dts);
    setTypes(tps);
  };

  const list = parsed ?? [];
  const selectable = list.filter((a) => !imported.has(a.sourceId));
  const selectedCount = selectable.filter((a) => picked[a.sourceId]).length;
  const undatedPicked = selectable.filter((a) => picked[a.sourceId] && !dates[a.sourceId]).length;

  const setUndated = () => {
    setDates((d) => {
      const next = { ...d };
      for (const a of selectable) if (picked[a.sourceId] && !next[a.sourceId]) next[a.sourceId] = batchDate;
      return next;
    });
  };

  const doImport = () => {
    const chosen = selectable
      .filter((a) => picked[a.sourceId])
      .map((a) => {
        const title = (titles[a.sourceId] ?? a.title).trim() || a.title;
        const type = types[a.sourceId] ?? guessType(title);
        return {
          sourceId: a.sourceId,
          title,
          dueDate: dates[a.sourceId] || batchDate, // undated → the batch default
          type,
          estimatedMinutes: type === 'task' ? 0 : durMode === 'each' ? durations[a.sourceId] ?? dur : dur,
          importanceBoost: type === 'task' ? (durMode === 'each' ? importances[a.sourceId] ?? imp : imp) || undefined : undefined,
        };
      })
      .flatMap((c) => expandCand(c, recur));
    if (chosen.length) actions.importPasted(chosen);
    close();
  };

  return (
    <>
      <div className="cal-import">
        <button className="btn wide cal-trigger" onClick={() => setOpen(true)} title="Paste your Google Classroom to-do list">
          📋 Paste from Classroom
        </button>
      </div>

      {open && (
        <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="modal wide" role="dialog" aria-label="Paste from Classroom" aria-modal="true">
            <div className="panel-head">
              <h2>PASTE FROM CLASSROOM</h2>
              <button className="x" onClick={close} aria-label="Close">×</button>
            </div>

            {!parsed && (
              <div className="modal-body">
                <p className="dim small">
                  Open your Google Classroom <b>To-do</b> list, select all (⌘/Ctrl+A), copy, and paste it below. I'll pull out the
                  assignments — you pick which to add and set dates for the ones Classroom didn't date.
                </p>
                <textarea
                  className="paste-area"
                  value={raw}
                  onChange={(e) => setRaw(e.target.value)}
                  placeholder="Paste your Classroom to-do list here…"
                  rows={8}
                  autoFocus
                />
                <div className="modal-actions">
                  <button className="btn primary" disabled={!raw.trim()} onClick={find}>Find assignments</button>
                  <button className="btn" onClick={close}>Cancel</button>
                </div>
              </div>
            )}

            {parsed && (
              <>
                <div className="modal-body">
                  {list.length === 0 && (
                    <div className="confirm" style={{ borderStyle: 'solid' }}>
                      <span>Couldn't find any assignments in that text. Copy straight from the Classroom <b>To-do</b> list and try again.</span>
                      <button className="btn small" onClick={reset}>Back</button>
                    </div>
                  )}
                  {list.length > 0 && (
                    <>
                      <div className="cal-tools">
                        <label className="email-due">
                          Undated →
                          <input type="date" value={batchDate} onChange={(e) => e.target.value && setBatchDate(e.target.value)} />
                        </label>
                        <button className="btn small" onClick={setUndated} disabled={!undatedPicked} title="Give every selected item without a date this date">
                          Set {undatedPicked || ''} undated
                        </button>
                        <div className="grow" />
                        <span className="dim small">{selectedCount} selected</span>
                        <button className="btn small" onClick={() => setPicked(Object.fromEntries(selectable.map((a) => [a.sourceId, true])))}>All</button>
                        <button className="btn small" onClick={() => setPicked({})}>None</button>
                      </div>
                      <div className="import-defaults">
                        <span className="defaults-label">Apply to all</span>
                        <DurationControls
                          mode={durMode}
                          setMode={(m) => {
                            if (m === 'each') {
                              setDurations(Object.fromEntries(list.map((a) => [a.sourceId, dur])));
                              setImportances(Object.fromEntries(list.map((a) => [a.sourceId, imp])));
                            }
                            setDurMode(m);
                          }}
                          value={dur}
                          onChange={setDur}
                        />
                        <div className="defaults-row">
                          {durMode === 'all' ? (
                            <ImportanceSelect value={imp} onChange={setImp} id="paste-imp" />
                          ) : (
                            <span className="imp-pick">Importance <span className="dim small">per row ↓</span></span>
                          )}
                          <RecurrenceControls value={recur} onChange={setRecur} idPrefix="paste" label="Repeat each" inline />
                        </div>
                      </div>
                      <ul className="cal-list">
                        {list.map((a) => {
                          const already = imported.has(a.sourceId);
                          return (
                            <li key={a.sourceId} className={`cal-row ${already ? 'is-imported' : ''}`}>
                              <input
                                type="checkbox"
                                className="check"
                                checked={!already && Boolean(picked[a.sourceId])}
                                disabled={already}
                                onChange={(e) => setPicked((p) => ({ ...p, [a.sourceId]: e.target.checked }))}
                                aria-label={`Add ${a.title}`}
                              />
                              <div className="cal-main">
                                <input
                                  className="paste-title"
                                  value={titles[a.sourceId] ?? a.title}
                                  disabled={already}
                                  onChange={(e) => setTitles((t) => ({ ...t, [a.sourceId]: e.target.value }))}
                                  aria-label="Assignment title"
                                />
                                <span className="dim small">{a.course}{already ? ' · already added' : ''}</span>
                              </div>
                              <input
                                type="date"
                                className="cal-date"
                                value={dates[a.sourceId] ?? ''}
                                disabled={already}
                                onChange={(e) => setDates((d) => ({ ...d, [a.sourceId]: e.target.value }))}
                                aria-label={`Due date for ${a.title}`}
                              />
                              {durMode === 'each' && (types[a.sourceId] ?? 'daily') !== 'task' && (
                                <DurationCell value={durations[a.sourceId] ?? dur} onChange={(v) => setDurations((d) => ({ ...d, [a.sourceId]: v }))} disabled={already} />
                              )}
                              {durMode === 'each' && (types[a.sourceId] ?? 'daily') === 'task' && (
                                <ImportanceCell value={importances[a.sourceId] ?? imp} onChange={(v) => setImportances((d) => ({ ...d, [a.sourceId]: v }))} disabled={already} />
                              )}
                              <select
                                className="cal-type"
                                value={types[a.sourceId] ?? 'daily'}
                                disabled={already}
                                onChange={(e) => setTypes((t) => ({ ...t, [a.sourceId]: e.target.value as AssignmentType }))}
                                aria-label={`Type for ${a.title}`}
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
                      Add {selectedCount || ''} {selectedCount === 1 ? 'task' : 'tasks'}
                    </button>
                    <button className="btn" onClick={reset}>Re-paste</button>
                    <button className="btn" onClick={close}>Cancel</button>
                    {undatedPicked > 0 && (
                      <span className="dim small" style={{ marginLeft: 'auto', alignSelf: 'center' }}>
                        {undatedPicked} undated → {batchDate} unless you set a date.
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
