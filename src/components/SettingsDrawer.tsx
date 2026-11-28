import { useEffect, useRef, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { downloadFile, hasCloud, migrate } from '../lib/platform';
import { parseCode, toCode, toJSON } from '../lib/export';
import { cloudPull, cloudPush, getStats, getSyncCode, newSyncCode, setSyncCode, syncConfigured, type AppStats } from '../lib/sync';
import { THEMES } from '../lib/themes';
import { notifyPermission, notifySupported, requestNotify } from '../lib/notify';
import { Modal } from './EditModal';

export function SettingsDrawer({ onClose }: { onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const assignments = useStore((s) => s.assignments);
  const hasSamples = useStore((s) => s.assignments.some((a) => a.id.startsWith('sample-')));
  const [confirmClear, setConfirmClear] = useState(false);
  const [restore, setRestore] = useState<{ msg: string; data?: ReturnType<typeof migrate> } | null>(null);
  const [pasteCode, setPasteCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [syncCode, setSyncCodeInput] = useState(getSyncCode());
  const [syncBusy, setSyncBusy] = useState<'' | 'push' | 'pull'>('');
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [stats, setStats] = useState<AppStats | null>(null);
  const file = useRef<HTMLInputElement>(null);

  // Live community counts while this drawer is open.
  useEffect(() => {
    if (!syncConfigured()) return;
    let alive = true;
    const load = () => void getStats().then((s) => alive && s && setStats(s));
    load();
    const t = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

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

  const updateSyncCode = (code: string) => {
    setSyncCodeInput(code);
    setSyncCode(code.trim());
    setSyncMsg(null);
  };

  const cloudSave = async () => {
    const code = syncCode.trim();
    if (!code) return setSyncMsg('Enter or generate a sync code first.');
    setSyncBusy('push');
    setSyncMsg(null);
    try {
      await cloudPush(code, actions.snapshot());
      setSyncMsg('Saved to the cloud ✓');
    } catch (e) {
      setSyncMsg((e as Error).message);
    } finally {
      setSyncBusy('');
    }
  };

  const cloudLoad = async () => {
    const code = syncCode.trim();
    if (!code) return setSyncMsg('Enter your sync code first.');
    setSyncBusy('pull');
    setSyncMsg(null);
    try {
      const raw = await cloudPull(code);
      const data = raw ? migrate(raw) : null;
      if (!data) {
        setSyncMsg('Nothing saved under that code yet.');
        return;
      }
      setRestore({ msg: `Replace your current data with ${data.assignments.length} assignments from the cloud?`, data });
    } catch (e) {
      setSyncMsg((e as Error).message);
    } finally {
      setSyncBusy('');
    }
  };

  const num = (k: 'dailyStudyMinutes' | 'blockMinutes' | 'breakMinutes' | 'matrixMaxDays', lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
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

  return (
    <Modal title="SETTINGS" onClose={onClose} wide>
      <div className="settings">
        <fieldset>
          <legend>Scheduler</legend>
          <div className="row2">
            <div>
              <label htmlFor="s-budget">Daily study budget (min)</label>
              <input id="s-budget" type="number" min={15} max={720} step={15} value={settings.dailyStudyMinutes} onChange={num('dailyStudyMinutes', 15, 720)} />
            </div>
            <div>
              <label htmlFor="s-start">Study start time</label>
              <input id="s-start" type="time" value={settings.studyStartTime} onChange={(e) => e.target.value && actions.setSettings({ studyStartTime: e.target.value })} />
            </div>
            <div>
              <label htmlFor="s-block">Study block (min)</label>
              <input id="s-block" type="number" min={15} max={120} step={5} value={settings.blockMinutes} onChange={num('blockMinutes', 15, 120)} />
            </div>
            <div>
              <label htmlFor="s-break">Break (min)</label>
              <input id="s-break" type="number" min={0} max={60} step={5} value={settings.breakMinutes} onChange={num('breakMinutes', 0, 60)} />
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend>Theme</legend>
          <div className="theme-grid">
            {THEMES.map((t) => (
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
        <fieldset>
          <legend>Matrix</legend>
          <label htmlFor="s-days">Days shown on X-axis</label>
          <input id="s-days" type="number" min={7} max={60} value={settings.matrixMaxDays} onChange={num('matrixMaxDays', 7, 60)} />
          <button className="btn" onClick={() => window.dispatchEvent(new Event('eisen-layout-reset'))}>
            Reset panel layout
          </button>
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
        {syncConfigured() && (
          <fieldset>
            <legend>Sync across devices</legend>
            <p className="dim small">Use one secret code on each device — Save to the cloud on one, Load on the other. No sign-in, so it works on a school Chromebook.</p>
            <div className="row2">
              <div>
                <label htmlFor="s-synccode">Sync code</label>
                <input id="s-synccode" value={syncCode} placeholder="pick a secret code" onChange={(e) => updateSyncCode(e.target.value)} autoComplete="off" spellCheck={false} />
              </div>
              <div className="sync-gen">
                <button className="btn" type="button" onClick={() => updateSyncCode(newSyncCode())}>Generate</button>
              </div>
            </div>
            <div className="btn-row">
              <button className="btn" disabled={!!syncBusy} onClick={cloudSave}>{syncBusy === 'push' ? 'Saving…' : 'Save to cloud'}</button>
              <button className="btn" disabled={!!syncBusy} onClick={cloudLoad}>{syncBusy === 'pull' ? 'Loading…' : 'Load from cloud'}</button>
            </div>
            {syncMsg && <p className="dim small" role="status">{syncMsg}</p>}
            <p className="dim small">Anyone who knows your code can read or overwrite this data, so keep it private. Loading replaces everything on this device (newest device wins).</p>
          </fieldset>
        )}
        {syncConfigured() && (
          <fieldset>
            <legend>Community</legend>
            <div className="stat-row">
              <div className="stat"><b>{stats ? stats.online : '—'}</b><span>online now</span></div>
              <div className="stat"><b>{stats ? stats.users : '—'}</b><span>people</span></div>
              <div className="stat"><b>{stats ? stats.assignments.toLocaleString() : '—'}</b><span>assignments tracked</span></div>
            </div>
            <p className="dim small">{stats ? 'Aggregate counts across everyone using Miridian — no one’s assignments or identity are shared.' : 'Live counts will appear once the stats function is set up in Supabase (see setup).'}</p>
          </fieldset>
        )}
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
            <div className="confirm">
              <span>{restore.msg}</span>
              {restore.data && (
                <button className="btn primary small" onClick={() => { actions.replaceAll(restore.data!); setRestore(null); actions.toast('Backup restored'); }}>
                  Replace
                </button>
              )}
              <button className="btn small" onClick={() => setRestore(null)}>
                {restore.data ? 'Cancel' : 'OK'}
              </button>
            </div>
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
        <p className="dim small">
          Shortcuts: <kbd>1</kbd> Matrix · <kbd>2</kbd> Plan · <kbd>N</kbd> new assignment · <kbd>/</kbd> search · <kbd>Esc</kbd> close
        </p>
      </div>
    </Modal>
  );
}
