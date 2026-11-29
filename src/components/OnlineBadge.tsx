import { useEffect, useState } from 'react';
import { getStats, syncConfigured } from '../lib/sync';

/** Live "● N online" note in the top bar — how many people have Miridian open now. */
export function OnlineBadge() {
  const [online, setOnline] = useState<number | null>(null);

  useEffect(() => {
    if (!syncConfigured()) return;
    let alive = true;
    const load = () => void getStats().then((s) => alive && s && setOnline(s.online));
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

  if (online == null || online < 1) return null;
  return (
    <span className="online-badge" title={`${online} ${online === 1 ? 'person has' : 'people have'} Miridian open right now`}>
      <i className="online-dot" aria-hidden />
      {online} online
    </span>
  );
}
