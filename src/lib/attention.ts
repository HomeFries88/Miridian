/**
 * Getting your attention when the plan changes block, even when Miridian isn't the
 * tab or app you're looking at. A page can't bring its own tab to the front (browsers
 * block that), so this does the next best things:
 *  - a notification that stays on screen until you deal with it — clicking it jumps
 *    straight back to the Miridian tab;
 *  - the tab's title flashes ("⏰ Break's over!") until you come back to it.
 */
import { notifyPermission } from './notify';

// ── Notification that stays until clicked or dismissed ──
let current: Notification | null = null;
const closeCurrent = () => {
  current?.close();
  current = null;
};

export function stickyNotify(title: string, body: string) {
  if (notifyPermission() !== 'granted') return;
  try {
    closeCurrent(); // one at a time — the newest replaces the last
    const opts = { body, tag: 'miridian-focus', requireInteraction: true, renotify: true } as NotificationOptions;
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus(); // allowed here: clicking a notification may bring its tab forward
      n.close();
    };
    n.onclose = () => {
      if (current === n) current = null;
    };
    current = n;
    // Already looking at Miridian? Then it doesn't need to stay.
    if (!document.hidden && document.hasFocus()) setTimeout(() => current === n && closeCurrent(), 8000);
  } catch {
    /* notification construction can throw on some platforms */
  }
}

// ── Flashing tab title ──
let flashTimer: ReturnType<typeof setInterval> | undefined;
let savedTitle = '';
const away = () => document.hidden || !document.hasFocus();

export function stopFlash() {
  if (!flashTimer) return;
  clearInterval(flashTimer);
  flashTimer = undefined;
  document.title = savedTitle;
}

/** Alternate the tab title with `msg` until you come back to the tab. */
export function flashTitle(msg: string) {
  if (!away()) return;
  stopFlash();
  savedTitle = document.title;
  let on = true;
  document.title = msg;
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? msg : savedTitle;
  }, 1000);
}

// Coming back to the tab (or the window) ends the flashing and clears the notification.
if (typeof window !== 'undefined') {
  const back = () => {
    if (away()) return;
    stopFlash();
    closeCurrent();
  };
  window.addEventListener('focus', back);
  document.addEventListener('visibilitychange', back);
}

/** Everything at once: the sticky notification and the flashing title. */
export function getAttention(title: string, body: string, tabTitle: string) {
  stickyNotify(title, `${body}\n(Turn off: Plan → Alerts)`);
  flashTitle(tabTitle);
}
