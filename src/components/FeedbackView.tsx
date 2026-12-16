import { useState } from 'react';
import { getSyncUser, submitFeedback, syncConfigured } from '../lib/sync';

/** Feature requests / feedback — its own view (key 5). Room to grow with more for users. */
export function FeedbackView() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const send = async () => {
    const m = text.trim();
    if (m.length < 2) return setMsg('Type your idea first.');
    setBusy(true);
    setMsg(null);
    try {
      await submitFeedback(m, getSyncUser());
      setText('');
      setMsg('Thanks — sent to the developer ✓');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="feedback-window">
      <div className="plan-head">
        <h1>Feature requests</h1>
      </div>
      {syncConfigured() ? (
        <div className="feedback-card" data-tour="feedback">
          <p className="dim">Got an idea or found a bug? Send it straight to the developer.</p>
          <textarea
            className="text-area"
            rows={5}
            maxLength={2000}
            value={text}
            placeholder="What would make Miridian better?"
            onChange={(e) => { setText(e.target.value); setMsg(null); }}
            aria-label="Your feature request or feedback"
          />
          <div className="btn-row">
            <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
          </div>
          {msg && <p className="dim" role="status">{msg}</p>}
          <p className="dim small">Your sync username is included if you’re signed in, so they can follow up — otherwise it’s anonymous.</p>
        </div>
      ) : (
        <p className="dim">Sending feedback needs the app’s cloud connection, which isn’t configured in this build.</p>
      )}
    </div>
  );
}
