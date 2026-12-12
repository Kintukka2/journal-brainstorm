// Plans & reminders. Android has no web API for exact background alarms, so Folio
// (1) fires notifications whenever it is open or resumed and something is due, and
// (2) offers one-tap "Add to Google Calendar" which hands an alarm-grade reminder to the OS.
import * as store from './store.js';

export function calendarUrl(task) {
  const start = new Date(task.due || Date.now() + 36e5);
  const end = new Date(start.getTime() + 30 * 60e3);
  const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const p = new URLSearchParams({ action: 'TEMPLATE', text: task.text, dates: `${f(start)}/${f(end)}`, details: 'From Folio' });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export async function ensurePermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

export async function checkDue(tasks, { enabled }) {
  if (!enabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = Date.now();
  const reg = await navigator.serviceWorker?.getRegistration();
  for (const t of tasks) {
    if (t.done || !t.due || t.notified || t.due > now + 60e3) continue;
    const opts = { body: t.text, tag: 'folio-' + t.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { taskId: t.id } };
    try {
      if (reg) await reg.showNotification('Folio · due now', opts);
      else new Notification('Folio · due now', opts);
    } catch {}
    t.notified = true;
    await store.put('tasks', t);
  }
}

export function groupTasks(tasks) {
  const now = new Date();
  const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = { Overdue: [], Today: [], 'This week': [], Later: [], Someday: [], Done: [] };
  for (const t of tasks) {
    if (t.done) groups.Done.push(t);
    else if (!t.due) groups.Someday.push(t);
    else if (t.due < sod) groups.Overdue.push(t);
    else if (t.due < sod + 864e5) groups.Today.push(t);
    else if (t.due < sod + 7 * 864e5) groups['This week'].push(t);
    else groups.Later.push(t);
  }
  for (const k in groups) groups[k].sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
  groups.Done = groups.Done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 12);
  return groups;
}
