import { useCallback, useEffect, useRef, useState } from 'react';
import { actions, useStore } from '../store';
import { fetchEmailCandidatesMulti, type EmailCandidate, type MultiResult } from '../lib/gmail';
import { gmailConnectConfigured } from '../lib/googleAuth';
import { addDays } from '../lib/dates';
import { TYPE_META } from '../lib/scoring';
import { DurationCell, DurationControls } from './DurationSlider';
import { RecurrenceControls } from './RecurrenceControls';
import { ImportanceCell, ImportanceSelect } from './ImportanceSelect';
import { NO_RECUR, expandCand, type RecurValue } from '../lib/recurrence';
import type { AssignmentType } from '../types';

const TYPES = Object.keys(TYPE_META) as AssignmentType[];
const shortAcct = (email: string) => email.split('@')[0];

/**
 * "Import from Gmail" button + review modal supporting MULTIPLE connected Google
 * inboxes. Each inbox is connected via a popup (separate from the Miridian
 * login), read only when you open this, and nothing is added until you tick it.
 */
export function EmailButton() {
  const user = useStore((s) => s.user);
  const today = useStore((s) => s.today);
  const existing = useStore((s) => s.assignments);
  const sources = useStore((s) => s.gmailAccounts);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [cands, setCands] = useState<EmailCandidate[]>([]);
  const [failures, setFailures] = useState<MultiResult['failures']>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [types, setTypes] = useState<Record<string, AssignmentType>>({});
  const [due, setDue] = useState(() => addDays(today, 3));
  const [dur, setDur] = useState(30);
  const [durMode, setDurMode] = useState<'all' | 'each'>('all');
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [count, setCount] = useState(10); // how many newest emails to pull per inbox
  const [recur, setRecur] = useState<RecurValue>(NO_RECUR);
  const [imp, setImp] = useState(0);
  const [importances, setImportances] = useState<Record<string, number>>({});
  const reqId = useRef(0);

  const imported = new Set(existing.map((a) => a.sourceId).filter(Boolean) as string[]);

  const load = useCallback(async () => {
    if (!sources.length) {
      setCands([]);
      setFailures([]);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    try {
      const { candidates, failures } = await fetchEmailCandidatesMulti(sources, count);
      if (id !== reqId.current) return;
      setCands(candidates);
      setFailures(failures);
      const tps: Record<string, AssignmentType> = {};
      for (const c of candidates) tps[c.sourceId] = c.type;
      setTypes(tps);
      setPicked({}); // start with nothing selected — opt in deliberately
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [sources, count]);

  // Reload whenever the modal is open and the set of connected inboxes changes.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  if (!user) return null;

  const connect = async () => {
    setConnecting(true);
    const r = await actions.connectGmailInbox();
    setConnecting(false);
    if (r.ok) actions.toast(`Connected ${r.email}`);
    else if (r.error) actions.toast(r.error);
    // sources change → the effect above reloads
  };

  const selectable = cands.filter((c) => !imported.has(c.sourceId));
  const selectedCount = selectable.filter((c) => picked[c.sourceId]).length;

  const doImport = () => {
    const chosen = selectable
      .filter((c) => picked[c.sourceId])
      .map((c) => {
        const type = types[c.sourceId] ?? c.type;
        return { sourceId: c.sourceId, title: c.title, dueDate: due, type, estimatedMinutes: type === 'task' ? 0 : durMode === 'each' ? durations[c.sourceId] ?? dur : dur, importanceBoost: type === 'task' ? (durMode === 'each' ? importances[c.sourceId] ?? imp : imp) || undefined : undefined };
      })
      .flatMap((c) => expandCand(c, recur));
    if (chosen.length) actions.importEmails(chosen);
    setOpen(false);
  };

  const configured = gmailConnectConfigured();

  return (
    <>
      <div className="cal-import">
        <button className="btn wide cal-trigger" onClick={() => setOpen(true)} title="Turn recent emails into tasks">
          📧 Import from Gmail
        </button>
      </div>

      {open && (
        <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="modal wide" role="dialog" aria-label="Import from Gmail" aria-modal="true">
            <div className="panel-head">
              <h2>IMPORT FROM GMAIL</h2>
              <button className="x" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="modal-body">
              {/* Connected inboxes */}
              <div className="inbox-bar">
                {sources.map((s) => (
                  <span className="inbox-chip" key={s.email}>
                    {s.email}
                    <button className="x" onClick={() => actions.removeGmailAccount(s.email)} aria-label={`Disconnect ${s.email}`} title="Disconnect">×</button>
                  </span>
                ))}
                <button className="btn small" onClick={connect} disabled={connecting || !configured}>
                  {connecting ? 'Connecting…' : sources.length ? '+ Add inbox' : '+ Connect a Gmail inbox'}
                </button>
              </div>
              {!configured && (
                <p className="dim small">Connecting inboxes needs <code>VITE_GOOGLE_CLIENT_ID</code> set — see SUPABASE_SETUP.md.</p>
              )}

              {sources.length > 0 && (
                <label className="email-count">
                  Load{' '}
                  <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={loading} aria-label="Number of newest emails to load per inbox">
                    {[10, 25, 50, 100].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>{' '}
                  newest {sources.length > 1 ? 'per inbox' : 'emails'}
                </label>
              )}

              {failures.map((f) => (
                <div className="confirm" style={{ borderStyle: 'solid' }} key={f.email}>
                  <span><b>{f.email}</b>: {f.message}</span>
                  {f.needsReconnect && <button className="btn small" onClick={connect}>Reconnect</button>}
                </div>
              ))}

              {loading && <p className="dim">Reading your connected inboxes…</p>}
              {!loading && sources.length === 0 && <p className="dim">Connect one or more Gmail inboxes to pull recent emails as tasks.</p>}
              {!loading && sources.length > 0 && cands.length === 0 && failures.length === 0 && <p className="dim">No recent inbox messages found.</p>}

              {!loading && cands.length > 0 && (
                <>
                  <div className="cal-tools">
                    <label className="email-due">
                      Due date
                      <input type="date" value={due} onChange={(e) => e.target.value && setDue(e.target.value)} />
                    </label>
                    <div className="grow" />
                    <span className="dim small">{selectedCount} selected</span>
                    <button className="btn small" onClick={() => setPicked(Object.fromEntries(selectable.map((c) => [c.sourceId, true])))}>All</button>
                    <button className="btn small" onClick={() => setPicked({})}>None</button>
                  </div>
                  <div className="import-defaults">
                    <span className="defaults-label">Apply to all</span>
                    <DurationControls
                      mode={durMode}
                      setMode={(m) => {
                        if (m === 'each') {
                          setDurations(Object.fromEntries(cands.map((c) => [c.sourceId, dur])));
                          setImportances(Object.fromEntries(cands.map((c) => [c.sourceId, imp])));
                        }
                        setDurMode(m);
                      }}
                      value={dur}
                      onChange={setDur}
                    />
                    <div className="defaults-row">
                      {durMode === 'all' ? (
                        <ImportanceSelect value={imp} onChange={setImp} id="eml-imp" />
                      ) : (
                        <span className="imp-pick">Importance <span className="dim small">per row ↓</span></span>
                      )}
                      <RecurrenceControls value={recur} onChange={setRecur} idPrefix="eml" label="Repeat each" inline />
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
                            aria-label={`Add ${c.title}`}
                          />
                          <div className="cal-main">
                            <span className="cal-title">{c.title}</span>
                            <span className="dim small">
                              {sources.length > 1 && <span className="inbox-tag">{shortAcct(c.account)}</span>}
                              {c.from}{c.when ? ` · ${c.when}` : ''}{already ? ' · already added' : ''}
                            </span>
                            {c.snippet && <span className="cal-snip">{c.snippet}</span>}
                          </div>
                          {durMode === 'each' && (types[c.sourceId] ?? c.type) !== 'task' && (
                            <DurationCell value={durations[c.sourceId] ?? dur} onChange={(v) => setDurations((d) => ({ ...d, [c.sourceId]: v }))} disabled={already} />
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
                  Add {selectedCount || ''} {selectedCount === 1 ? 'task' : 'tasks'}
                </button>
                <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
                {cands.length > 0 && <span className="dim small" style={{ marginLeft: 'auto', alignSelf: 'center' }}>Only ticked emails are added. Fine-tune each after.</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
