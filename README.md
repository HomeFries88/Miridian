# Miridian — Academic Eisenhower Matrix & Daily Scheduler

A desktop-first React + TypeScript app that scores assignments automatically, plots them on an urgency/importance matrix, and builds a daily study plan in 45/10 blocks. Built from *Build Spec v2*.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # scoring + scheduler checks against the spec's worked examples
npm run build      # production build in dist/ (deploy to Vercel or Netlify)
```

## Where things are

| File | What it does |
| --- | --- |
| `src/lib/scoring.ts` | Importance, slack-based urgency, priority, quadrants, node color/size |
| `src/lib/scheduler.ts` | `generatePlan()` — quotas, pull-ahead, 45/10 chunking, overload |
| `src/lib/dates.ts` | Local-date math (avoids the UTC off-by-one bug) |
| `src/lib/export.ts` | CSV / TXT / JSON export, printable plan page |
| `src/lib/platform.ts` | Storage + downloads + print adapter (localStorage in a normal browser) |
| `src/store.ts` | App state (`useSyncExternalStore`), actions, persistence, sample data |
| `src/components/` | Split panes, input form, list, SVG matrix, edit modal, plan, settings |

## Deviations from the spec's stack

- **Matrix chart** is a hand-drawn SVG instead of Recharts. It gives full control over node color, size, glow, overlap clusters and keyboard focus. Swap in Recharts later if you prefer.
- **Resizable panels** use a small built-in `Split` component (pointer + keyboard resizing, sizes saved per pane) instead of `react-resizable-panels`.
- **Styling** is plain CSS with the palette as custom properties instead of Tailwind. The tokens in `styles.css` map 1:1 to a Tailwind theme if you migrate.
- **State** uses React's `useSyncExternalStore` instead of Zustand.

All four were chosen so the app has only React as a runtime dependency.

## Phase 2 ideas
Supabase sync, course tags + matrix filter, live focus timer on plan blocks, Google Calendar busy-time import, optional UI sounds.
