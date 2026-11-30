import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { getSyncUser } from '../lib/sync';
import { resolveConflict, signIn, signOut, syncNow, useAutoSync } from '../lib/autosync';
import { Modal } from './EditModal';

const ago = (t: number | null) => {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

/** "Sync across devices" section of Settings. */
export function SyncSettings() {
  const sync = useAutoSync();
  const google = useStore((s) => s.user != null);
  const [user, setUser] = useState(getSyncUser());
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState<'' | 'in' | 'new' | 'now'>('');
  const [msg, setMsg] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30_000); // keep "synced 2 min ago" fresh
    return () => clearInterval(t);
  }, []);

  const go = async (create: boolean) => {
    const u = user.trim();
    if (u.length < 3) return setMsg('Pick a username (3+ characters).');
    if (pass.length < 6) return setMsg('Pick a password (6+ characters).');
    setBusy(create ? 'new' : 'in');
    setMsg(null);
    try {
      await signIn(u, pass, create);
      setPass('');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  if (sync.user) {
    const line =
      sync.status === 'syncing'
        ? 'Syncing…'
        : sync.status === 'offline'
          ? 'Offline. Your changes will sync when you reconnect.'
          : sync.status === 'error'
            ? `Couldn’t sync: ${sync.error}`
            : sync.status === 'conflict'
              ? 'Paused until you choose which copy to keep.'
              : `Up to date${sync.lastSynced ? ` · synced ${ago(sync.lastSynced)}` : ''}`;
    return (
      <fieldset>
        <legend>Sync across devices</legend>
        <p className="sync-on">
          <span className={`sync-dot s-${sync.status}`} aria-hidden /> Auto-sync is on as <b>{sync.user}</b>
        </p>
        <p className="dim small" role="status">{google ? 'Paused while you’re signed in with Google (that account syncs on its own).' : line}</p>
        <div className="btn-row">
          <button className="btn" type="button" disabled={!!busy || google} onClick={async () => { setBusy('now'); await syncNow(); setBusy(''); }}>
            {busy === 'now' ? 'Syncing…' : 'Sync now'}
          </button>
          <button className="btn" type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
        <p className="dim small">Changes save to your account automatically and show up on your other devices within about 20 seconds. Signing out keeps this device’s data; it just stops syncing.</p>
      </fieldset>
    );
  }

  return (
    <fieldset>
      <legend>Sync across devices</legend>
      <p className="dim small">Sign in with a username &amp; password on each device and Miridian keeps them in sync automatically. No email needed, so it works on a school Chromebook.</p>
      <form className="row2" onSubmit={(e) => { e.preventDefault(); void go(false); }}>
        <div>
          <label htmlFor="s-syncuser">Username</label>
          <input id="s-syncuser" value={user} placeholder="e.g. evan-apush" autoComplete="username" spellCheck={false} onChange={(e) => { setUser(e.target.value); setMsg(null); }} />
        </div>
        <div>
          <label htmlFor="s-syncpass">Password</label>
          <input id="s-syncpass" type="password" value={pass} placeholder="6+ characters" autoComplete="current-password" onChange={(e) => { setPass(e.target.value); setMsg(null); }} />
        </div>
        <button type="submit" hidden />
      </form>
      <div className="btn-row">
        <button className="btn primary" type="button" disabled={!!busy} onClick={() => void go(false)}>{busy === 'in' ? 'Signing in…' : 'Sign in'}</button>
        <button className="btn" type="button" disabled={!!busy} onClick={() => void go(true)}>{busy === 'new' ? 'Creating…' : 'Create account'}</button>
      </div>
      {msg && <p className="dim small" role="alert">{msg}</p>}
      <p className="dim small">Already used “Save to cloud” before? Just Sign in with the same username and password. Use a password you don’t use anywhere else.</p>
    </fieldset>
  );
}

/** Pops up when this device and the account disagree, so the user picks a copy. */
export function SyncConflictModal() {
  const { conflict } = useAutoSync();
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setLater(false), [conflict]);
  useEffect(() => {
    const open = () => setLater(false);
    window.addEventListener('miridian-sync-conflict', open);
    return () => window.removeEventListener('miridian-sync-conflict', open);
  }, []);
  if (!conflict || later) return null;

  const pick = async (keep: 'merge' | 'remote' | 'local') => {
    setBusy(true);
    await resolveConflict(keep);
    setBusy(false);
  };
  const n = (k: number) => `${k} assignment${k === 1 ? '' : 's'}`;
  const signin = conflict.reason === 'signin';

  return (
    <Modal title={signin ? 'Combine your data?' : 'Two versions found'} onClose={() => setLater(true)}>
      <p className="overwrite-msg">
        {signin
          ? `Your account already has ${n(conflict.remoteCount)}, and this device has ${n(conflict.localCount)} of its own.`
          : `This device and another device both changed things before they could sync. The other device has ${n(conflict.remoteCount)}; this one has ${n(conflict.localCount)}.`}
      </p>
      <p className="dim small">Combining keeps everything from both. Or keep just one copy — the other is replaced on every device.</p>
      <div className="modal-actions">
        <button className="btn primary" disabled={busy} onClick={() => void pick('merge')}>
          Combine both
        </button>
        <button className="btn" disabled={busy} onClick={() => void pick('remote')}>
          {signin ? 'Only my account’s' : 'Only the other device’s'}
        </button>
        <button className="btn" disabled={busy} onClick={() => void pick('local')}>
          Only this device’s
        </button>
      </div>
      <p className="dim small">Sync is paused until you choose. Close this to decide later.</p>
    </Modal>
  );
}
