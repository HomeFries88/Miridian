import { useStore } from '../store';
import { streakOf } from '../lib/streak';

/** A little pixel flame (o: its outside, y: its heart). */
const FLAME = ['...o....', '...oo...', '..ooo...', '..oooo..', '.ooyooo.', '.oyyyoo.', 'ooyyyyoo', 'ooyyyyoo', '.ooyyoo.', '..oooo..'];

export function Flame({ size = 14, out = false }: { size?: number; out?: boolean }) {
  return (
    <svg className={`flame${out ? ' out' : ''}`} viewBox="0 0 8 10" width={(size * 8) / 10} height={size} shapeRendering="crispEdges" aria-hidden>
      {FLAME.flatMap((row, y) =>
        [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={c === 'o' ? 'var(--flame-out)' : 'var(--flame-in)'} />)),
      )}
    </svg>
  );
}

/** Today's streak and the best one. */
export function useStreak() {
  const visits = useStore((s) => s.settings.visits);
  const today = useStore((s) => s.today);
  return { days: streakOf(visits, today), best: visits?.best ?? 0 };
}

const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** For the top bar: the flame and the count. */
export function StreakChip() {
  const { days, best } = useStreak();
  return (
    <span className="streak-chip" title={`Daily streak: ${plural(days)} in a row (best: ${plural(Math.max(best, days))})`} aria-label={`Daily streak: ${plural(days)}`}>
      <Flame out={!days} />
      <b>{days}</b>
    </span>
  );
}
