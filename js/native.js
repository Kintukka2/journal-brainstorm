// Bridges to Android when Folio runs as the installed APK (Capacitor). In a browser every export here is a no-op.
const C = window.Capacitor;
export const isNative = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
const P = isNative ? C.Plugins || {} : {};
export const plugin = (name) => P[name];

// ---- reminders: real scheduled Android notifications
const numId = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2147483000 || 1; };

export async function notificationsAllowed(ask = false) {
  const LN = P.LocalNotifications;
  if (!LN) return false;
  let st = await LN.checkPermissions();
  if (st.display !== 'granted' && ask) st = await LN.requestPermissions();
  return st.display === 'granted';
}

/** Replace every pending Folio reminder with one per upcoming, unfinished task. */
export async function syncReminders(tasks, enabled) {
  const LN = P.LocalNotifications;
  if (!LN) return;
  try {
    const { notifications } = await LN.getPending();
    if (notifications.length) await LN.cancel({ notifications: notifications.map((n) => ({ id: n.id })) });
    if (!enabled || !(await notificationsAllowed())) return;
    const now = Date.now();
    const list = tasks
      .filter((t) => !t.done && t.due && t.due > now)
      .sort((a, b) => a.due - b.due)
      .slice(0, 60)
      .map((t) => ({ id: numId(t.id), title: 'Due now', body: t.text, schedule: { at: new Date(t.due), allowWhileIdle: true }, smallIcon: 'ic_stat_folio', iconColor: '#9F6932', extra: { taskId: t.id } }));
    if (list.length) await LN.schedule({ notifications: list });
  } catch (e) { console.warn('reminders', e); }
}

// ---- backups: write a file, then open Android's share sheet so it can go to Drive, Files, email…
export async function shareBackup(json, filename) {
  const FS = P.Filesystem, SH = P.Share;
  if (!FS || !SH) return false;
  const { uri } = await FS.writeFile({ path: filename, data: json, directory: 'CACHE', encoding: 'utf8' });
  await SH.share({ title: 'Folio backup', dialogTitle: 'Save your Folio backup', files: [uri] });
  return true;
}

export async function shareText(title, text) {
  const SH = P.Share;
  if (!SH) return false;
  await SH.share({ title, text, dialogTitle: 'Share page' });
  return true;
}
