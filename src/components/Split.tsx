import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/** Minimal two-pane resizable split (stand-in for react-resizable-panels). Sizes persist per id. */
export function Split(props: {
  id: string;
  direction: 'horizontal' | 'vertical';
  defaultSize: number; // first pane, %
  min: [number, number]; // % min for first / second pane
  children: [ReactNode, ReactNode];
  className?: string;
}) {
  const { id, direction, defaultSize, min } = props;
  const key = `eisen.layout.${id}`;
  const read = () => {
    try {
      const v = Number(localStorage.getItem(key));
      return v > 0 && v < 100 ? v : defaultSize;
    } catch {
      return defaultSize;
    }
  };
  const [size, setSize] = useState(read);
  const ref = useRef<HTMLDivElement>(null);
  const clamp = useCallback((v: number) => Math.min(Math.max(v, min[0]), 100 - min[1]), [min]);

  useEffect(() => {
    try {
      localStorage.setItem(key, String(size));
    } catch {
      /* ignore */
    }
  }, [key, size]);

  useEffect(() => {
    const onReset = () => setSize(defaultSize);
    window.addEventListener('eisen-layout-reset', onReset);
    return () => window.removeEventListener('eisen-layout-reset', onReset);
  }, [defaultSize]);

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const pct =
        direction === 'horizontal'
          ? ((ev.clientX - rect.left) / rect.width) * 100
          : ((ev.clientY - rect.top) / rect.height) * 100;
      setSize(clamp(pct));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing', 'resizing-v');
    };
    document.body.classList.add('resizing', direction === 'vertical' ? 'resizing-v' : 'resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const dec = direction === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
    const inc = direction === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
    if (e.key === dec) setSize((s) => clamp(s - 2));
    else if (e.key === inc) setSize((s) => clamp(s + 2));
    else return;
    e.preventDefault();
  };

  const first = direction === 'horizontal' ? { width: `${size}%` } : { height: `${size}%` };
  return (
    <div ref={ref} className={`split split-${direction} ${props.className ?? ''}`}>
      <div className="pane" style={first}>
        {props.children[0]}
      </div>
      <div
        className="handle"
        role="separator"
        tabIndex={0}
        aria-orientation={direction === 'horizontal' ? 'vertical' : 'horizontal'}
        aria-valuenow={Math.round(size)}
        aria-valuemin={min[0]}
        aria-valuemax={100 - min[1]}
        aria-label="Resize panels"
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onDoubleClick={() => setSize(defaultSize)}
      />
      <div className="pane pane-rest">{props.children[1]}</div>
    </div>
  );
}

export function Panel(props: { title: string; right?: ReactNode; children: ReactNode; className?: string; tour?: string }) {
  return (
    <section className={`panel ${props.className ?? ''}`} data-tour={props.tour}>
      <header className="panel-head">
        <h2>[ {props.title} ]</h2>
        {props.right && <div className="panel-tools">{props.right}</div>}
      </header>
      <div className="panel-body">{props.children}</div>
    </section>
  );
}
