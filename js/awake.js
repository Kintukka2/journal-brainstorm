// Keep the screen on while Folio is listening, so the phone doesn't lock mid-thought.
// In the APK this uses Android's keep-screen-on flag; in the browser, the Screen Wake Lock API.
import { plugin } from './native.js';

const holders = new Set();
let sentinel = null;

async function acquire() {
  const KA = plugin('KeepAwake');
  if (KA) { try { await KA.keepAwake(); } catch {} return; }
  if (!('wakeLock' in navigator) || sentinel || document.visibilityState !== 'visible') return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => { sentinel = null; });
  } catch { /* battery saver or unsupported: nothing to do */ }
}

async function release() {
  const KA = plugin('KeepAwake');
  if (KA) { try { await KA.allowSleep(); } catch {} return; }
  try { await sentinel?.release(); } catch {}
  sentinel = null;
}

/** Hold the screen on for `reason` until allowSleep(reason). Reasons stack. */
export function keepAwake(reason) { holders.add(reason); acquire(); }
export function allowSleep(reason) { holders.delete(reason); if (!holders.size) release(); }

// the browser drops a wake lock whenever the page is hidden; take it back on return
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && holders.size) acquire(); });
