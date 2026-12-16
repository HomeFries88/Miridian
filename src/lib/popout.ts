/**
 * Pop-out timer: a small always-on-top window (Chrome's Document Picture-in-Picture)
 * that shows the countdown while you work in other tabs or apps. It must be opened
 * from a click or a key press. The window is shared app-wide so it survives switching pages.
 */
import { useSyncExternalStore } from 'react';

type PipApi = { requestWindow: (opts: { width: number; height: number }) => Promise<Window> };
const api = (): PipApi | undefined => (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

export const popoutSupported = () => typeof window !== 'undefined' && !!api();

let win: Window | null = null;
let opening = false;
const subs = new Set<() => void>();
const setWin = (w: Window | null) => {
  win = w;
  subs.forEach((f) => f());
};

export const popoutOpen = () => !!win;

/** The open pop-out window, or null. Re-renders when it opens or closes. */
export const usePopout = () =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => win,
  );

/** Copy the app's look (style sheets + theme colors) into the pop-out. */
function copyStyles(to: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = to.document.createElement('style');
      style.textContent = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join('\n');
      to.document.head.appendChild(style);
    } catch {
      // A sheet from another site can't be read — link to it instead.
      if (sheet.href) {
        const link = to.document.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        to.document.head.appendChild(link);
      }
    }
  }
  syncTheme(to);
}

/** Theme colors live on <html style="--sky: …">, layout settings on <html data-…>; keep the pop-out matching. */
function syncTheme(to: Window) {
  const from = document.documentElement, html = to.document.documentElement;
  html.style.cssText = from.style.cssText;
  // Layout settings (window style etc.) live on <html data-…>.
  for (const [k, v] of Object.entries(from.dataset)) html.dataset[k] = v;
}

/** Open the pop-out (from a click or a key press). Throws if the browser refuses. */
export async function openPopout() {
  const pip = api();
  if (!pip) throw new Error('unsupported');
  if (win || opening) return;
  opening = true;
  let w: Window;
  try {
    w = await pip.requestWindow({ width: 340, height: 150 });
  } finally {
    opening = false;
  }
  copyStyles(w);
  w.document.title = 'Miridian timer';
  w.document.body.className = 'pip-body';
  // Follow theme and layout changes as they land on the main window's <html>. (Copying them from
  // a React effect ran before the app had applied the new theme, so it was always one behind.)
  const watch = new MutationObserver(() => syncTheme(w));
  watch.observe(document.documentElement, { attributes: true });
  w.addEventListener('pagehide', () => {
    watch.disconnect();
    setWin(null);
  });
  // T closes it again, even while the pop-out itself has the keyboard.
  w.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 't' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) closePopout();
  });
  setWin(w);
}

export function closePopout() {
  win?.close();
  setWin(null);
}
