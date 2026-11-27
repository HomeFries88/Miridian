import { useEffect, useRef, useState, type FormEvent } from 'react';
import { actions, useStore } from '../store';
import { supabaseConfigured } from '../lib/supabase';

/**
 * Top-bar account control. Hidden entirely until Supabase is configured, so the
 * app runs exactly as before (local-only) with no keys. Signed out → a Sign in
 * popover (Google + email magic link). Signed in → the account + Sign out.
 */
export function AuthControl() {
  const user = useStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  if (!supabaseConfigured()) return null;

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setSent(null);
    const res = await actions.signInEmail(email.trim());
    setBusy(false);
    setSent(res.ok ? `Check ${email.trim()} for a sign-in link.` : res.error || 'Could not send link.');
  };

  if (user) {
    const label = user.name || user.email || 'Account';
    return (
      <div className="auth" ref={wrap}>
        <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={user.email || label}>
          <span className="avatar" aria-hidden>
            {label.slice(0, 1).toUpperCase()}
          </span>
          <span className="auth-name">{label}</span>
        </button>
        {open && (
          <div className="menu auth-menu" role="menu">
            <div className="auth-who">
              <b>{user.name || 'Signed in'}</b>
              {user.email && <span className="dim small">{user.email}</span>}
            </div>
            <button role="menuitem" onClick={() => { setOpen(false); actions.signOut(); }}>
              Sign out
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="auth" ref={wrap}>
      <button className="btn primary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Sign in
      </button>
      {open && (
        <div className="menu auth-menu signin" role="dialog" aria-label="Sign in">
          <button className="btn wide google" onClick={() => actions.signInGoogle()}>
            <span className="g" aria-hidden>G</span> Continue with Google
          </button>
          <div className="or"><span>or</span></div>
          <form onSubmit={sendLink} className="magic">
            <label htmlFor="magic-email" className="dim small">Email a sign-in link</label>
            <input
              id="magic-email"
              type="email"
              placeholder="you@school.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            <button className="btn wide" type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send link'}
            </button>
          </form>
          {sent && <p className="dim small sent">{sent}</p>}
        </div>
      )}
    </div>
  );
}
