import { useEffect, useState } from 'react';
import { getStats, syncConfigured, type AppStats } from '../lib/sync';

/** Live community totals in the top bar: online now · people · assignments tracked. */
export function CommunityBar() {
  const [stats, setStats] = useState<AppStats | null>(null);

  useEffect(() => {
    if (!syncConfigured()) return;
    let alive = true;
    const load = () => void getStats().then((s) => alive && s && setStats(s));
    load();
    const t = setInterval(load, 20_000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  if (!stats) return null;
  return (
    <span className="community-bar" title="Live totals across everyone using Miridian — aggregate counts only, no one’s data is shared">
      <span className="cstat">
        <i className="online-dot" aria-hidden />
        <b>{stats.online}</b>
        <em>online</em>
      </span>
      <span className="cstat">
        <b>{stats.users.toLocaleString()}</b>
        <em>{stats.users === 1 ? 'person' : 'people'}</em>
      </span>
      <span className="cstat">
        <b>{stats.assignments.toLocaleString()}</b>
        <em>tracked</em>
      </span>
    </span>
  );
}
