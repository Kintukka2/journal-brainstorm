import { $, $$, esc, uid, fmtLong, fmtShort, fmtTime, dayKey, fmtRelativeDue, haptic, toast, debounce, DAYS, MONTHS, wait } from './util.js';
import * as store from './store.js';
import * as nlp from './nlp.js';
import { Book, hashSeed } from './book.js';
import { candidates, render as renderVisual, VISUAL_LABELS } from './visuals.js';
import { Dictation, voiceSupported } from './voice.js';
import * as tasksMod from './tasks.js';
import * as native from './native.js';
import { DrawPad, drawingSvg, hasDrawing } from './drawpad.js';
import { keepAwake, allowSleep } from './awake.js';

const S = {
  entries: [],
  tasks: [],
  settings: store.settings.get(),
  draft: null,
};

// ---------------------------------------------------------------- look & feel
const FONTS = {
  caveat: { name: 'Handwritten', family: "'Caveat', cursive", scale: 1.32, lh: 1.32 },
  kalam: { name: 'Notebook', family: "'Kalam', cursive", scale: 1.0, lh: 1.55 },
  garamond: { name: 'Classic', family: "'EB Garamond', serif", scale: 1.08, lh: 1.55 },
  cormorant: { name: 'Literary', family: "'Cormorant Garamond', serif", scale: 1.18, lh: 1.45 },
  inter: { name: 'Modern', family: "'Inter', system-ui, sans-serif", scale: 0.93, lh: 1.6 },
  typewriter: { name: 'Typewriter', family: "'Special Elite', monospace", scale: 0.95, lh: 1.6 },
  fira: { name: 'Mono', family: "'Fira Code', monospace", scale: 0.86, lh: 1.65 },
};
const THEMES = {
  library: { name: 'Old Library', sw: ['#1D1617', '#262630', '#2A374D', '#9F6932', '#522623'], meta: '#1D1617' },
  reading: { name: 'Reading Room', sw: ['#2a0a0e', '#5A0F19', '#8A3119', '#945737', '#EBDACC'], meta: '#2a0a0e' },
  daylight: { name: 'Daylight', sw: ['#EBDACC', '#f6efe6', '#945737', '#444A41', '#1D1617'], meta: '#e9dccd' },
};

function applyLook() {
  const st = S.settings;
  const f = FONTS[st.font] || FONTS.caveat;
  const r = document.documentElement;
  r.style.setProperty('--page-font', f.family);
  r.style.setProperty('--page-scale', f.scale);
  r.style.setProperty('--page-lh', f.lh);
  r.dataset.theme = st.theme;
  r.dataset.paper = st.paper;
  $('meta[name="theme-color"]').setAttribute('content', THEMES[st.theme]?.meta || '#1D1617');
  // APK: light status-bar icons on dark rooms, dark icons on Daylight
  native.plugin('SystemBars')?.setStyle({ style: st.theme === 'daylight' ? 'LIGHT' : 'DARK' }).catch?.(() => {});
  if (book) { book.meta = { volume: st.volume || 'I', owner: st.ownerName }; book.refresh(); }
}

// ---------------------------------------------------------------- motion helpers
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shared-element transition: `from` visibly grows into `to` (View Transitions API, Chrome/WebView). */
function morph(from, to, update) {
  if (!document.startViewTransition || calm() || !from || !to) { update(); return Promise.resolve(); }
  from.style.viewTransitionName = 'morph';
  document.documentElement.classList.add('vt');
  const vt = document.startViewTransition(() => {
    from.style.viewTransitionName = '';
    to.style.viewTransitionName = 'morph';
    update();
  });
  return vt.finished.catch(() => {}).finally(() => { to.style.viewTransitionName = ''; document.documentElement.classList.remove('vt'); });
}

/** Pulse to confirm: a quick swell + ink tick on the element that just succeeded. */
function confirmPulse(el, label) {
  if (!el) return;
  const span = label ? el.querySelector('span:last-child') || el : null;
  const before = span ? span.textContent : null;
  if (span) span.textContent = label;
  el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  setTimeout(() => { el.classList.remove('pulse'); if (span && before != null && span.isConnected) span.textContent = before; }, 900);
}

// ---------------------------------------------------------------- overlays + Android back
const stack = [];
let swallowPop = 0;
// history.back() lands asynchronously; a layer opened while one is in flight waits for it,
// otherwise the late "back" would pop the new layer's entry instead of the old one.
const pendingPush = [];
function pushLayer(name) {
  if (swallowPop) pendingPush.push(name);
  else history.pushState({ layer: name }, '');
}
function openLayer(el, name, { instant = false } = {}) {
  if (stack.includes(el)) return;
  if (instant) { el.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => (el.style.transition = ''))); }
  stack.push(el);
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  document.body.dataset.overlay = name;
  $('#scrim').classList.toggle('show', stack.some((x) => x.classList.contains('sheet') || x.classList.contains('menu')));
  el.dataset.layer = name;
  pushLayer(name);
}
function closeLayer(el, { fromPop = false, instant = false } = {}) {
  const i = stack.indexOf(el);
  if (i < 0) return;
  if (!instant && !fromPop && el.dataset.morph && !calm()) {
    // shrink back into the thing that opened it
    return morph(el, $(el.dataset.morph), () => closeLayer(el, { instant: true }));
  }
  stack.splice(i, 1);
  if (instant) { el.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => (el.style.transition = ''))); }
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  el.dispatchEvent(new Event('closed'));
  if (!stack.length) delete document.body.dataset.overlay;
  $('#scrim').classList.toggle('show', stack.some((x) => x.classList.contains('sheet') || x.classList.contains('menu')));
  if (!fromPop) {
    const queued = pendingPush.indexOf(el.dataset.layer);
    if (queued >= 0) pendingPush.splice(queued, 1); // its entry was never pushed
    else { swallowPop++; history.back(); }
  }
}
window.addEventListener('popstate', () => {
  if (swallowPop) {
    swallowPop--;
    if (!swallowPop) while (pendingPush.length) history.pushState({ layer: pendingPush.shift() }, '');
    return;
  }
  const top = stack[stack.length - 1];
  if (top) top.dataset.morph && !calm() ? morph(top, $(top.dataset.morph), () => closeLayer(top, { fromPop: true, instant: true })) : closeLayer(top, { fromPop: true });
});
$('#scrim').addEventListener('click', () => { const top = stack[stack.length - 1]; if (top) closeLayer(top); });
$$('[data-close]').forEach((b) => b.addEventListener('click', () => closeLayer(b.closest('.sheet, .panel'))));

// swipe-down to dismiss sheets
$$('.sheet').forEach((sheet) => {
  const grip = sheet.querySelector('.sheet-grip');
  let y0 = null, dy = 0;
  const target = sheet.querySelector('.sheet-head');
  [grip, target].forEach((h) => {
    h.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; dy = 0; sheet.style.transition = 'none'; h.setPointerCapture(e.pointerId); });
    h.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
    const up = () => { if (y0 == null) return; y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 110) closeLayer(sheet); };
    h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
});

// ---------------------------------------------------------------- book
const book = new Book($('#book'), {
  tapeClass: (t) => tapeClass(t),
  getTasks: (entryId) => S.tasks.filter((t) => t.entryId === entryId),
  onToggleTodo: (id) => toggleTask(id),
  onMenu: (entry, pt) => openMenu(entry, pt),
  onChange: (i, p) => {
    const n = S.entries.length;
    const ind = $('#page-indicator');
    if (p.kind === 'cover') ind.textContent = 'Cover';
    else if (p.kind === 'blank') ind.textContent = 'Blank page';
    else ind.textContent = `${i} of ${n}`;
    $('#book').classList.toggle('on-cover', p.kind === 'cover');
  },
});

// Reminders: real scheduled notifications in the APK, check-on-open in the browser.
function remind() {
  if (native.isNative) return native.syncReminders(S.tasks, S.settings.reminders);
  if (S.settings.reminders) return tasksMod.checkDue(S.tasks, { enabled: true });
}
async function allowReminders() {
  return native.isNative ? native.notificationsAllowed(true) : tasksMod.ensurePermission();
}

async function reload({ goTo } = {}) {
  S.entries = (await store.all('entries')).sort((a, b) => a.createdAt - b.createdAt);
  S.tasks = await store.all('tasks');
  book.setEntries(S.entries, { goTo });
  paintCard();
  remind();
}

// the index card in the dock: next card number, today, and a prompt that changes per page
const CARD_PROMPTS = ['What if…', 'Today I noticed…', 'Note to future me…', 'One idea, half-formed…', 'Tomorrow I want to…', 'Something worth keeping…', 'A better way to…'];
function paintCard() {
  const n = S.entries.length + 1;
  ta.placeholder = CARD_PROMPTS[(n + new Date().getDate()) % CARD_PROMPTS.length];
}

// ---------------------------------------------------------------- composer
const composer = $('#composer');
const ta = $('#composer-text');
let composerDrawing = null;
function loadDraftDrawing() { try { return JSON.parse(localStorage.getItem('folio:draft-drawing') || 'null'); } catch { return null; } }
function setComposerDrawing(dr) {
  composerDrawing = hasDrawing(dr) ? dr : null;
  if (composerDrawing) localStorage.setItem('folio:draft-drawing', JSON.stringify(composerDrawing));
  else localStorage.removeItem('folio:draft-drawing');
  paintDrawPreview($('#composer-drawing'), composerDrawing, () => editDrawing(composerDrawing).then((r) => r && setComposerDrawing(r.drawing)), () => setComposerDrawing(null));
  updateCount();
}
function openComposer(prefill = '') {
  $('#composer-date').textContent = fmtLong(Date.now());
  ta.value = prefill || localStorage.getItem('folio:draft') || '';
  setComposerDrawing(loadDraftDrawing());
  updateCount();
  composer.dataset.morph = '#btn-write';
  morph($('#btn-write'), composer, () => openLayer(composer, 'composer', { instant: true }));
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 120);
}
function updateCount() {
  const w = (ta.value.match(/\S+/g) || []).length;
  $('#composer-count').textContent = w ? `${w} word${w === 1 ? '' : 's'}` : '';
  $('#composer-next').disabled = !ta.value.trim() && !composerDrawing;
}
ta.addEventListener('input', () => { localStorage.setItem('folio:draft', ta.value); updateCount(); });
composer.addEventListener('closed', () => stopInlineDictation());
$('#btn-write').addEventListener('click', () => openComposer());
$('#composer-next').addEventListener('click', async () => {
  await stopInlineDictation();
  const text = ta.value.trim();
  if (!text && !composerDrawing) return;
  const src = composer.dataset.spoken ? 'voice' : 'text';
  delete composer.dataset.spoken;
  openFinish({ text: nlp.tidyTyped(text), source: src, drawing: composerDrawing });
});

$('#composer-draw').addEventListener('click', async () => {
  await stopInlineDictation();
  const r = await editDrawing(composerDrawing);
  if (r) setComposerDrawing(r.drawing);
});

// ---------------------------------------------------------------- drawing pad
const drawpadEl = $('#drawpad');
const pad = new DrawPad(drawpadEl);
let padOpen = false;
/** Open the pad on a drawing; resolves { drawing } on Done, undefined on Cancel/back. */
function editDrawing(drawing) {
  if (padOpen) return Promise.resolve();
  padOpen = true;
  const done = pad.open(drawing);
  openLayer(drawpadEl, 'drawpad');
  return done.finally(() => { padOpen = false; });
}
$('#dp-done').addEventListener('click', () => { confirmPulse($('#dp-done'), 'Done ✓'); haptic([5, 30, 5]); pad.finish(true); setTimeout(() => closeLayer(drawpadEl), 220); });
$('#dp-cancel').addEventListener('click', () => closeLayer(drawpadEl));
drawpadEl.addEventListener('closed', () => pad.finish(false)); // back gesture or cancel; no-op after Done

function paintDrawPreview(box, drawing, onEdit, onRemove) {
  if (!hasDrawing(drawing)) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<div class="dpv-art">${drawingSvg(drawing)}</div><div class="dpv-actions"><button class="ink-link" data-act="edit">Edit drawing</button><button class="ink-link danger" data-act="remove">Remove</button></div>`;
  box.querySelector('[data-act=edit]').onclick = onEdit;
  box.querySelector('[data-act=remove]').onclick = onRemove;
}

let inline = null;
$('#composer-dictate').addEventListener('click', () => {
  if (inline) return stopInlineDictation();
  if (!voiceSupported) return micError('unsupported');
  const base = ta.value.trim();
  const btn = $('#composer-dictate');
  btn.classList.add('live', 'swapped');
  btn.querySelector('span').textContent = 'Listening… tap to stop';
  inline = new Dictation({
    onUpdate: (t) => { ta.value = (base ? base + ' ' : '') + t; updateCount(); ta.scrollTop = ta.scrollHeight; },
    onError: micError,
  });
  keepAwake('dictate');
  inline.start();
  composer.dataset.spoken = '1';
});
async function stopInlineDictation() {
  if (!inline) return;
  allowSleep('dictate');
  const d = inline; inline = null;
  const btn = $('#composer-dictate');
  btn.classList.remove('live', 'swapped');
  btn.querySelector('span').textContent = 'Dictate';
  const base = ta.value.slice(0, Math.max(0, ta.value.length - d.text.length)).trim();
  const segs = await d.stop();
  if (segs.length) ta.value = (base ? base + '\n\n' : '') + nlp.cleanTranscript(segs);
  localStorage.setItem('folio:draft', ta.value);
  updateCount();
}

function micError(kind) {
  if (kind === 'denied') toast('Folio can’t use the microphone. Allow it in Chrome’s site settings, then try again.');
  else if (kind === 'network') toast('Voice needs an internet connection. Type instead, or try again once you’re online.');
  else if (kind === 'unsupported') toast('Voice isn’t available in this browser. Open Folio in Chrome to speak, or type instead.');
}

// ---------------------------------------------------------------- recorder
const rec = $('#recorder');
let dict = null, recTimer = null, recStart = 0, level = 0, waveRAF = null;
$('#btn-mic').addEventListener('click', startRecording);

function startRecording() {
  if (!voiceSupported) { micError('unsupported'); return openComposer(); }
  haptic(10);
  $('#rec-transcript').innerHTML = '';
  $('#rec-hint').textContent = 'Listening. Think out loud.';
  rec.classList.remove('heard');
  rec.dataset.morph = '#btn-mic';
  morph($('#btn-mic'), rec, () => openLayer(rec, 'recorder', { instant: true }));
  recStart = Date.now();
  $('#rec-time').textContent = '0:00';
  recTimer = setInterval(() => {
    const s = Math.floor((Date.now() - recStart) / 1000);
    $('#rec-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 500);
  const d = new Dictation({
    onUpdate: () => {
      if (!rec.classList.contains('open')) return;
      rec.classList.add('heard');
      const full = esc(d.segments.join(' '));
      const tail = d.interim ? ` <span class="interim">${esc(d.interim)}</span>` : '';
      const box = $('#rec-transcript');
      box.innerHTML = full + tail;
      box.scrollTop = box.scrollHeight;
      $('#rec-hint').textContent = 'Keep going, or tap Done when you’re finished.';
    },
    onLevel: (v) => { level = Math.min(1.4, level + v * 0.5); },
    onError: (k) => { micError(k); if (k === 'denied') cancelRecording(); },
    onResume: () => { $('#rec-hint').textContent = 'Listening again. Pick up where you left off.'; },
  });
  dict = d;
  keepAwake('recorder');
  d.start();
  drawWave();
}

function drawWave() {
  const c = $('#rec-wave');
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height, cx = W / 2, cy = H / 2;
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-hi').trim() || '#c8924f';
  let t = 0;
  cancelAnimationFrame(waveRAF);
  const frame = () => {
    t += 0.016;
    level *= 0.94;
    const breath = 0.18 + Math.sin(t * 1.6) * 0.05 + level * 0.5;
    ctx.clearRect(0, 0, W, H);
    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath();
      const base = 150 + ring * 26;
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 90) {
        const n = Math.sin(a * 3 + t * (1.4 + ring * 0.3)) * 0.5 + Math.sin(a * 5 - t * 2.1 + ring) * 0.35 + Math.sin(a * 8 + t * 3.3) * 0.15;
        const r = base + n * 34 * breath * (1 - ring * 0.22);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.75 - ring * 0.25;
      ctx.lineWidth = 2.2 - ring * 0.6;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (rec.classList.contains('open')) waveRAF = requestAnimationFrame(frame);
  };
  frame();
}

function endRecUI() { clearInterval(recTimer); cancelAnimationFrame(waveRAF); allowSleep('recorder'); }
function cancelRecording() {
  if (dict) dict.abort();
  dict = null;
  endRecUI();
  closeLayer(rec);
}
$('#rec-cancel').addEventListener('click', cancelRecording);
rec.addEventListener('closed', () => { if (dict) { dict.abort(); dict = null; } endRecUI(); });
$('#rec-done').addEventListener('click', async () => {
  if (!dict) return;
  $('#rec-hint').textContent = 'Tidying up…';
  $('#rec-done').classList.add('busy', 'swapped');
  const d = dict; dict = null;
  const segs = await d.stop();
  endRecUI();
  $('#rec-done').classList.remove('busy', 'swapped');
  closeLayer(rec, { instant: true });
  const raw = segs.join(' ').trim();
  if (!raw) return toast('No words came through. Try again a little closer to the phone.');
  openFinish({ text: nlp.cleanTranscript(segs), raw, source: 'voice' });
});

// ---------------------------------------------------------------- tapes (tags)
// Tags are washi tapes. Only tapes you have made are offered; each has its own colour & pattern.
const TAPES = ['Peach', 'Kraft', 'Sage', 'Navy', 'Oxblood', 'Mustard', 'Blush', 'Ink'];
const registry = () => S.settings.tags || {};
const tapeClass = (name) => 't' + ((registry()[name] ?? (hashSeed(name) % TAPES.length)) % TAPES.length);
const tapeNames = () => {
  const counts = {};
  for (const e of S.entries) for (const t of e.tags || []) counts[t] = (counts[t] || 0) + 1;
  return Object.keys(registry()).sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || a.localeCompare(b));
};
function saveRegistry(reg) { S.settings = store.settings.set({ tags: reg }); }
function syncRegistry() {
  const reg = { ...(S.settings.tags || {}) };
  let changed = !S.settings.tags;
  if (!S.settings.tags) { reg.idea = 0; reg.journal = 2; }
  for (const e of S.entries) for (const t of e.tags || []) if (!(t in reg)) { reg[t] = hashSeed(t) % TAPES.length; changed = true; }
  if (changed) saveRegistry(reg);
}
const tapeHtml = (t, extra = '') => `<span class="tape ${tapeClass(t)} ${extra}">${esc(t)}</span>`;

// ---------------------------------------------------------------- finishing touches
const finish = $('#finish');

function openFinish({ text, raw, source, editing, drawing }) {
  const known = tapeNames();
  const d = editing
    ? {
        editingId: editing.id,
        createdAt: editing.createdAt,
        source: editing.source,
        title: editing.title,
        body: editing.body,
        tags: [...(editing.tags || [])],
        todos: [],
        visual: editing.visual || null,
        aiVisual: editing.aiVisual || null,
        drawing: editing.drawing || null,
        titleTouched: true,
      }
    : {
        source,
        raw: raw || text,
        title: text ? nlp.autoTitle(text) : 'A drawing',
        body: text,
        tags: [],
        todos: nlp.extractTodos(text).map((t) => ({ ...t, keep: true })),
        visual: null,
        aiVisual: null,
        drawing: hasDrawing(drawing) ? drawing : null,
      };
  d.suggested = nlp.suggestTags(d.body, known).filter((t) => known.includes(t));
  S.draft = d;
  $('#finish-title').value = d.title;
  $('#finish-body').value = d.body;
  autoGrow($('#finish-body'));
  $('#finish-bind-label').textContent = editing ? 'Save changes' : 'Bind into book';
  $('#tape-maker').hidden = true;
  paintTags();
  paintTodos();
  paintVisuals();
  paintFinishDrawing();
  openLayer(finish, 'finish');
  requestAnimationFrame(() => autoGrow($('#finish-body')));
  if (!editing && S.settings.apiKey && S.settings.aiPolish) runPolish(d, known);
}

async function runPolish(d, known) {
  const banner = $('#polish-banner');
  banner.hidden = false;
  try {
    const { polish } = await import('./ai.js');
    const out = await polish({ apiKey: S.settings.apiKey, text: d.raw || d.body, knownTags: known });
    if (S.draft !== d) return;
    if ($('#finish-body').value === d.body) { d.body = out.body; $('#finish-body').value = out.body; autoGrow($('#finish-body')); }
    if (!d.titleTouched) { d.title = out.title; $('#finish-title').value = out.title; }
    const fits = out.tags.filter((t) => known.includes(t));
    d.suggested = [...new Set([...fits, ...d.suggested])];
    if (!d.tagsTouched && fits.length) d.tags = fits.slice(0, 2);
    if (out.todos.length) d.todos = out.todos.map((t) => ({ ...t, keep: true }));
    d.aiVisual = out.visual?.type !== 'none' ? out.visual : null;
    paintTags(); paintTodos(); paintVisuals();
  } catch (err) {
    console.warn(err);
    if (S.draft === d) toast('Couldn’t reach Claude, so Folio tidied this page offline.');
  } finally {
    banner.hidden = true;
  }
}

function autoGrow(el) { el.style.height = 'auto'; el.style.height = Math.max(96, Math.min(el.scrollHeight + 4, window.innerHeight * 0.4)) + 'px'; }
$('#finish-body').addEventListener('input', (e) => {
  autoGrow(e.target);
  S.draft.body = e.target.value;
  refreshAnalysis();
});
$('#finish-title').addEventListener('input', (e) => { S.draft.title = e.target.value; S.draft.titleTouched = true; refreshAnalysis(); });
const refreshAnalysis = debounce(() => {
  const d = S.draft;
  if (!d) return;
  if (!d.editingId) d.todos = nlp.extractTodos(d.body).map((t) => ({ ...t, keep: !d.todos.find((x) => x.text === t.text && !x.keep) }));
  paintTodos();
  paintVisuals();
}, 450);

function paintTags() {
  const d = S.draft;
  const names = tapeNames();
  const order = [...new Set([...d.tags.filter((t) => names.includes(t)), ...d.suggested, ...names])];
  const box = $('#tag-picker');
  box.innerHTML =
    order.map((t) => `<button class="tape ${tapeClass(t)} ${d.tags.includes(t) ? 'on' : 'off'}" data-tag="${esc(t)}" aria-pressed="${d.tags.includes(t)}">${esc(t)}</button>`).join('') +
    `<button class="tape new" id="tape-new">+ New tape</button>`;
  box.querySelectorAll('[data-tag]').forEach((b) =>
    b.addEventListener('click', () => {
      const t = b.dataset.tag;
      d.tagsTouched = true;
      const on = !d.tags.includes(t);
      d.tags = on ? [...d.tags, t] : d.tags.filter((x) => x !== t);
      b.classList.toggle('on', on); b.classList.toggle('off', !on);
      b.setAttribute('aria-pressed', on);
      haptic(4);
    })
  );
  $('#tape-new').addEventListener('click', () => openTapeMaker());
}

let makerStyle = 0;
function paintSwatches(box, selected, onPick) {
  box.innerHTML = TAPES.map((n, i) => `<button class="swatch tape t${i} ${i === selected ? 'on' : ''}" role="radio" aria-checked="${i === selected}" aria-label="${n}" data-i="${i}"></button>`).join('');
  box.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
    box.querySelectorAll('.swatch').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    onPick(+b.dataset.i); haptic(4);
  }));
}
function openTapeMaker() {
  const m = $('#tape-maker');
  m.hidden = false;
  makerStyle = Object.keys(registry()).length % TAPES.length;
  $('#tape-name').value = '';
  paintSwatches($('#tape-swatches'), makerStyle, (i) => { makerStyle = i; preview(); });
  const preview = () => { const n = $('#tape-name').value.trim(); $('#tape-add').querySelector('span').textContent = n ? `Add “${n}”` : 'Add tape'; };
  $('#tape-name').oninput = preview;
  preview();
  setTimeout(() => $('#tape-name').focus(), 50);
}
function addTape() {
  const name = $('#tape-name').value.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, ' ');
  if (!name) { $('#tape-name').focus(); return; }
  saveRegistry({ ...registry(), [name]: makerStyle });
  const d = S.draft;
  if (d && !d.tags.includes(name)) { d.tags.push(name); d.tagsTouched = true; }
  $('#tape-maker').hidden = true;
  paintTags();
  confirmPulse($(`#tag-picker [data-tag="${CSS.escape(name)}"]`));
  haptic([5, 30, 5]);
}
$('#tape-add').addEventListener('click', addTape);
$('#tape-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTape(); } });
$('#tape-cancel').addEventListener('click', () => { $('#tape-maker').hidden = true; });

function paintTodos() {
  const d = S.draft;
  const field = $('#todo-field');
  field.hidden = !d.todos.length;
  $('#todo-picker').innerHTML = d.todos
    .map((t, i) => `<button class="todo-row ${t.keep ? 'on' : ''}" data-i="${i}" aria-pressed="${t.keep}"><span class="box"></span><span class="tt">${esc(t.text)}</span>${t.due ? `<span class="due">${esc(fmtRelativeDue(t.due))}</span>` : '<span class="due muted">no date</span>'}</button>`)
    .join('');
  $$('#todo-picker .todo-row').forEach((b) => b.addEventListener('click', () => { const t = d.todos[+b.dataset.i]; t.keep = !t.keep; b.classList.toggle('on'); haptic(4); }));
}

const sameVisual = (a, b) => a && b && a.type === b.type && !!a.ai === !!b.ai;
function paintVisuals() {
  const d = S.draft;
  const probe = { id: 'draft', title: $('#finish-title').value, body: d.body, createdAt: d.createdAt || Date.now(), todos: d.todos.filter((t) => t.keep), aiVisual: d.aiVisual };
  const key = JSON.stringify([probe.title, probe.body, probe.todos.map((t) => t.text), !!d.aiVisual]);
  if (key === d.visKey) return;
  d.visKey = key;
  d.candidates = candidates(probe);
  // keep the picked sketch in sync with the latest wording
  if (d.visual) d.visual = d.candidates.find((c) => sameVisual(c, d.visual)) || d.visual;
  if (d.visual && !d.candidates.find((c) => sameVisual(c, d.visual))) d.candidates.unshift(d.visual);
  const box = $('#visual-picker');
  box.innerHTML = `<button class="vis-card none ${!d.visual ? 'on' : ''}" data-i="-1" aria-pressed="${!d.visual}"><div class="vis-face"><span>just words</span></div><span class="vis-label">None</span></button>`;
  d.candidates.forEach((c, i) => {
    const b = document.createElement('button');
    const on = sameVisual(d.visual, c);
    b.className = 'vis-card' + (on ? ' on' : '');
    b.dataset.i = i;
    b.setAttribute('aria-pressed', on);
    const face = document.createElement('div');
    face.className = 'vis-face';
    try { face.appendChild(renderVisual(c, { mini: true, seed: 7 })); } catch (e) { console.warn(e); }
    b.appendChild(face);
    const lab = document.createElement('span');
    lab.className = 'vis-label';
    lab.innerHTML = esc(VISUAL_LABELS[c.type]) + (c.ai ? ' <em>✦</em>' : '');
    b.appendChild(lab);
    box.appendChild(b);
  });
  box.querySelectorAll('.vis-card').forEach((b) =>
    b.addEventListener('click', () => {
      const i = +b.dataset.i;
      d.visual = i < 0 ? null : d.candidates[i];
      box.querySelectorAll('.vis-card').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      haptic(4);
    })
  );
}

function paintFinishDrawing() {
  const d = S.draft;
  paintDrawPreview($('#finish-drawing'), d.drawing,
    () => editDrawing(d.drawing).then((r) => { if (r && S.draft === d) { d.drawing = r.drawing; paintFinishDrawing(); } }),
    () => { d.drawing = null; paintFinishDrawing(); });
  $('#finish-draw-add').hidden = hasDrawing(d.drawing);
}
$('#finish-draw-add').addEventListener('click', () => {
  const d = S.draft;
  editDrawing(d.drawing).then((r) => { if (r && S.draft === d) { d.drawing = r.drawing; paintFinishDrawing(); } });
});

$('#finish-bind').addEventListener('click', bind);
async function bind() {
  const d = S.draft;
  if (!d) return;
  const body = $('#finish-body').value.trim();
  if (!body && !hasDrawing(d.drawing)) return toast('Add a few words or a drawing before binding the page.');
  const id = d.editingId || uid();
  const prev = S.entries.find((e) => e.id === id);
  const entry = {
    ...(prev || {}),
    id,
    createdAt: d.createdAt || Date.now(),
    updatedAt: Date.now(),
    title: $('#finish-title').value.trim() || (body ? nlp.autoTitle(body) : 'A drawing'),
    body,
    tags: d.tags.filter((t) => t in registry()),
    visual: d.visual ? { type: d.visual.type, data: d.visual.data, ai: !!d.visual.ai } : null,
    aiVisual: d.aiVisual || null,
    drawing: hasDrawing(d.drawing) ? d.drawing : null,
    source: d.source || 'text',
  };
  await store.put('entries', entry);
  const existing = S.tasks.filter((t) => t.entryId === id).map((t) => t.text.toLowerCase());
  for (const t of d.todos.filter((t) => t.keep && !existing.includes(t.text.toLowerCase()))) {
    await store.put('tasks', { id: uid(), entryId: id, text: t.text, due: t.due || null, done: false, createdAt: Date.now() });
  }
  if (!d.editingId) { localStorage.removeItem('folio:draft'); localStorage.removeItem('folio:draft-drawing'); composerDrawing = null; }
  S.draft = null;
  haptic([6, 40, 10]);
  confirmPulse($('#finish-bind'), d.editingId ? 'Saved ✓' : 'Bound ✓');
  await wait(320);
  // close sheets
  closeLayer(finish);
  if (stack.includes(composer)) closeLayer(composer, { instant: true });
  ta.value = '';
  await wait(180);
  S.entries = (await store.all('entries')).sort((a, b) => a.createdAt - b.createdAt);
  S.tasks = await store.all('tasks');
  book.setEntries(S.entries, { silent: true });
  paintCard();
  const target = book.indexOfEntry(id);
  if (target === book.index) { book.paint(); }
  else await book.go(target);
  book.markWritten();
  // in the APK, the first dated plan asks once whether Folio may remind you
  if (native.isNative && !S.settings.remindersAsked && d.todos.some((t) => t.keep && t.due)) {
    S.settings = store.settings.set({ remindersAsked: true });
    const ok = await allowReminders();
    S.settings = store.settings.set({ reminders: ok });
  }
  remind();
}

// ---------------------------------------------------------------- page menu
const menu = $('#page-menu');
let menuEntry = null;
function openMenu(entry, pt) {
  menuEntry = entry;
  const W = window.innerWidth, H = window.innerHeight;
  menu.style.left = Math.min(Math.max(12, pt.x - 100), W - 212) + 'px';
  menu.style.top = Math.min(Math.max(70, pt.y - 20), H - 240) + 'px';
  openLayer(menu, 'menu');
}
menu.addEventListener('click', async (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (!act || !menuEntry) return;
  const entry = menuEntry;
  closeLayer(menu);
  await wait(60);
  if (act === 'edit') openFinish({ editing: entry });
  if (act === 'copy') { await navigator.clipboard?.writeText(`${entry.title}\n\n${entry.body}`); toast('Page text copied'); }
  if (act === 'share') {
    const text = `${entry.title}\n${fmtLong(entry.createdAt)}\n\n${entry.body}`;
    if (native.isNative) native.shareText(entry.title, text).catch(() => {});
    else if (navigator.share) navigator.share({ title: entry.title, text }).catch(() => {});
    else { await navigator.clipboard?.writeText(text); toast('Sharing isn’t available here, so the page text was copied instead.'); }
  }
  if (act === 'delete') {
    const tasks = S.tasks.filter((t) => t.entryId === entry.id);
    await store.del('entries', entry.id);
    for (const t of tasks) await store.del('tasks', t.id);
    await reload();
    book.paint();
    toast('Page torn out', {
      label: 'Undo',
      run: async () => { await store.put('entries', entry); for (const t of tasks) await store.put('tasks', t); await reload({ goTo: undefined }); book.go(book.indexOfEntry(entry.id)); },
    });
  }
});

// ---------------------------------------------------------------- ledger
const ledger = $('#ledger');
let ledgerTab = 'search', tagFilter = null, calMonth = new Date(), calDay = null;
$('#btn-ledger').addEventListener('click', () => { openLayer(ledger, 'ledger'); ledger.classList.add('appear'); paintLedger(); setTimeout(() => ledger.classList.remove('appear'), 700); });
$$('#ledger-tabs .tab-btn').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
function setTab(tab) {
  ledgerTab = tab;
  $$('#ledger-tabs .tab-btn').forEach((b) => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
  $$('#ledger .tab').forEach((t) => { t.hidden = t.dataset.tab !== tab; if (!t.hidden) { t.classList.remove('swap'); void t.offsetWidth; t.classList.add('swap'); } });
  paintLedger();
}
function paintLedger() {
  if (ledgerTab === 'search') paintSearch();
  if (ledgerTab === 'calendar') paintCalendar();
  if (ledgerTab === 'tasks') paintTasks();
}

function resultCard(e, q) {
  const d = new Date(e.createdAt);
  let snip = e.body.replace(/\n+/g, ' ');
  if (q) {
    const i = snip.toLowerCase().indexOf(q.toLowerCase());
    if (i > 40) snip = '…' + snip.slice(i - 30);
  }
  snip = snip.slice(0, 150);
  let html = esc(snip);
  if (q) html = html.replace(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>');
  return `<button class="result" data-id="${e.id}">
    <div class="r-date"><b>${d.getDate()}</b><span>${MONTHS[d.getMonth()].slice(0, 3)}</span></div>
    <div class="r-main">
      <div class="r-title">${esc(e.title)}</div>
      <div class="r-snip">${html}</div>
      ${e.tags?.length ? `<div class="r-tags">${e.tags.map((t) => tapeHtml(t, 'xs')).join('')}</div>` : ''}
    </div>
    ${e.visual || e.drawing ? '<span class="r-vis" title="has a sketch or drawing">✎</span>' : ''}
  </button>`;
}
function bindResults(box) {
  box.querySelectorAll('.result').forEach((b) =>
    b.addEventListener('click', () => {
      haptic(4);
      morph(b, $('#book'), () => { closeLayer(ledger, { instant: true }); book.jump(book.indexOfEntry(b.dataset.id)); });
    })
  );
}

function paintSearch() {
  const raw = $('#search-input').value.trim();
  const tags = tapeNames().filter((t) => S.entries.some((e) => (e.tags || []).includes(t)));
  const counts = {};
  S.entries.forEach((e) => (e.tags || []).forEach((t) => (counts[t] = (counts[t] || 0) + 1)));
  $('#tag-cloud').innerHTML = tags.map((t) => `<button class="tape ${tapeClass(t)} ${tagFilter === t ? 'on' : tagFilter ? 'off' : ''}" data-tag="${esc(t)}" aria-pressed="${tagFilter === t}">${esc(t)} <small>${counts[t]}</small></button>`).join('');
  $$('#tag-cloud .tape').forEach((b) => b.addEventListener('click', () => { tagFilter = tagFilter === b.dataset.tag ? null : b.dataset.tag; haptic(4); paintSearch(); }));
  let q = raw;
  let tf = tagFilter;
  const hm = raw.match(/#(\S+)/);
  if (hm) { tf = hm[1].toLowerCase(); q = raw.replace(hm[0], '').trim(); }
  const named = tapeNames().find((t) => q.toLowerCase() === t);
  if (named && !tf) { tf = named; q = ''; }
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const res = S.entries
    .filter((e) => (!tf || (e.tags || []).includes(tf)) && terms.every((t) => (e.title + ' ' + e.body + ' ' + (e.tags || []).join(' ')).toLowerCase().includes(t)))
    .reverse();
  const box = $('#search-results');
  box.innerHTML = res.length
    ? `<div class="results-meta">${res.length} ${res.length === 1 ? 'page' : 'pages'}${tf ? ` taped “${esc(tf)}”` : ''}</div>` + res.map((e) => resultCard(e, terms[0])).join('')
    : `<div class="empty"><div class="empty-orn">❦</div>${S.entries.length ? `Nothing matches “${esc(raw || tagFilter || '')}”. Try fewer words or another tape.` : 'No pages yet. Close the ledger and tap Add entry to write your first.'}</div>`;
  bindResults(box);
}
$('#search-input').addEventListener('input', debounce(paintSearch, 120));

function paintCalendar() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  $('#cal-month').innerHTML = `${MONTHS[m]} <span>${y}</span>`;
  const byDay = {};
  S.entries.forEach((e) => { const k = dayKey(e.createdAt); (byDay[k] = byDay[k] || []).push(e); });
  const tasksByDay = {};
  S.tasks.filter((t) => t.due && !t.done).forEach((t) => { const k = dayKey(t.due); tasksByDay[k] = (tasksByDay[k] || 0) + 1; });
  const first = new Date(y, m, 1);
  const startPad = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(y, m + 1, 0).getDate();
  const todayK = dayKey(Date.now());
  let html = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<div class="cal-dow">${d}</div>`).join('');
  for (let i = 0; i < startPad; i++) html += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const k = dayKey(new Date(y, m, d));
    const n = byDay[k]?.length || 0;
    const cls = ['cal-day', n ? 'has' : '', k === todayK ? 'today' : '', calDay === k ? 'sel' : '', n >= 3 ? 'lots' : n === 2 ? 'some' : ''].join(' ');
    html += `<button class="${cls}" data-k="${k}"><span>${d}</span>${n ? `<i style="--n:${Math.min(n, 4)}"></i>` : ''}${tasksByDay[k] ? '<u></u>' : ''}</button>`;
  }
  $('#cal-grid').innerHTML = html;
  $$('#cal-grid .cal-day').forEach((b) => b.addEventListener('click', () => { calDay = calDay === b.dataset.k ? null : b.dataset.k; haptic(4); paintCalendar(); }));
  // stats
  const monthEntries = S.entries.filter((e) => { const d = new Date(e.createdAt); return d.getFullYear() === y && d.getMonth() === m; });
  let streak = 0;
  for (let d = new Date(); ; d.setDate(d.getDate() - 1)) { if (byDay[dayKey(d)]) streak++; else if (dayKey(d) !== todayK) break; if (streak > 3650) break; }
  const words = monthEntries.reduce((a, e) => a + (e.body.match(/\S+/g) || []).length, 0);
  $('#cal-stats').innerHTML = `<div><b>${monthEntries.length}</b><span>pages</span></div><div><b>${words.toLocaleString()}</b><span>words</span></div><div><b>${streak}</b><span>day streak</span></div>`;
  const list = calDay ? byDay[calDay] || [] : monthEntries;
  const box = $('#cal-results');
  const label = calDay ? fmtLong(new Date(calDay + 'T12:00')) : `All of ${MONTHS[m]}`;
  const dueThatDay = calDay ? S.tasks.filter((t) => t.due && dayKey(t.due) === calDay) : [];
  box.innerHTML = `<div class="results-meta">${esc(label)}</div>` +
    (dueThatDay.length ? `<div class="cal-due">${dueThatDay.map((t) => `<span class="${t.done ? 'done' : ''}">◦ ${esc(t.text)}</span>`).join('')}</div>` : '') +
    (list.length ? [...list].reverse().map((e) => resultCard(e)).join('') : `<div class="empty small">No pages ${calDay ? 'that day' : 'this month'}.</div>`);
  bindResults(box);
}
$('#cal-prev').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); calDay = null; paintCalendar(); });
$('#cal-next').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); calDay = null; paintCalendar(); });

function paintTasks() {
  const g = tasksMod.groupTasks(S.tasks);
  const box = $('#task-list');
  const sections = Object.entries(g).filter(([, v]) => v.length);
  box.innerHTML = sections.length
    ? sections
        .map(([name, items]) => `<div class="task-group ${name === 'Overdue' ? 'overdue' : ''}"><div class="tg-name">${name}<span>${items.length}</span></div>${items
          .map((t) => {
            const src = S.entries.find((e) => e.id === t.entryId);
            return `<div class="task ${t.done ? 'done' : ''}" data-id="${t.id}">
              <button class="t-check" aria-label="Toggle done"><span class="box"></span></button>
              <div class="t-main"><div class="t-text">${esc(t.text)}</div>
                <div class="t-meta">${t.due ? `<span class="due">${esc(fmtRelativeDue(t.due))}</span>` : ''}${src ? `<button class="t-src" data-src="${src.id}">from “${esc(src.title)}”</button>` : ''}</div></div>
              ${t.due && !t.done ? `<a class="t-cal" href="${tasksMod.calendarUrl(t)}" target="_blank" rel="noopener" aria-label="Add to Google Calendar"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4M12 12.5v5M9.5 15h5"/></svg></a>` : ''}
              <button class="t-del" aria-label="Delete"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></button>
            </div>`;
          })
          .join('')}</div>`)
        .join('')
    : `<div class="empty"><div class="empty-orn">☐</div>No tasks yet.<br><small>Add one above, or say something like “I need to call the bank on Friday” in a page and Folio will spot it.</small></div>`;
  box.querySelectorAll('.task').forEach((row) => {
    const id = row.dataset.id;
    row.querySelector('.t-check').addEventListener('click', () => toggleTask(id));
    row.querySelector('.t-del').addEventListener('click', async () => {
      const t = S.tasks.find((x) => x.id === id);
      await store.del('tasks', id);
      S.tasks = await store.all('tasks');
      paintTasks(); book.refresh(); remind();
      toast('Task deleted', { label: 'Undo', run: async () => { await store.put('tasks', t); S.tasks = await store.all('tasks'); paintTasks(); book.refresh(); remind(); } });
    });
    row.querySelector('.t-src')?.addEventListener('click', async (e) => { closeLayer(ledger); await wait(280); book.go(book.indexOfEntry(e.target.dataset.src)); });
  });
}
async function toggleTask(id) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
  await store.put('tasks', t);
  remind();
  haptic(t.done ? [5, 30, 5] : 4);
  book.refresh();
  if (ledger.classList.contains('open') && ledgerTab === 'tasks') paintTasks();
  if (t.done) $$(`[data-task="${id}"], .task[data-id="${id}"]`).forEach((el) => confirmPulse(el));
}
$('#task-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const inp = $('#task-input');
  const raw = inp.value.trim();
  if (!raw) return;
  const { due } = nlp.parseDue(raw);
  let text = nlp.stripDates(raw);
  text = text.replace(/\s+(on|by|at)$/i, '');
  await store.put('tasks', { id: uid(), entryId: null, text: text.charAt(0).toUpperCase() + text.slice(1), due, done: false, createdAt: Date.now() });
  S.tasks = await store.all('tasks');
  remind();
  inp.value = '';
  haptic(6);
  paintTasks();
});

// ---------------------------------------------------------------- settings
const settingsEl = $('#settings');
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
$('#btn-settings').addEventListener('click', () => { paintSettings(); openLayer(settingsEl, 'settings'); });

function paintSettings() {
  const st = S.settings;
  const body = $('#settings-body');
  body.innerHTML = `
    <section class="set-sec">
      <h3>Typeface</h3>
      <div class="font-grid">${Object.entries(FONTS).map(([k, f]) => `<button class="font-card ${st.font === k ? 'on' : ''}" data-font="${k}" style="font-family:${f.family.replace(/"/g, "'")}"><span class="fc-sample" style="font-size:${22 * f.scale}px">What if we…</span><span class="fc-name">${f.name}</span></button>`).join('')}</div>
    </section>
    <section class="set-sec">
      <h3>Room colours</h3>
      <div class="theme-row">${Object.entries(THEMES).map(([k, t]) => `<button class="theme-card ${st.theme === k ? 'on' : ''}" data-room="${k}"><span class="sw">${t.sw.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span>${t.name}</span></button>`).join('')}</div>
    </section>
    <section class="set-sec">
      <h3>Paper</h3>
      <div class="paper-row">${['dots', 'lines', 'plain'].map((p) => `<button class="paper-card p-${p} ${st.paper === p ? 'on' : ''}" data-paper="${p}" aria-pressed="${st.paper === p}"><span class="pc-face"></span><span>${p}</span></button>`).join('')}</div>
    </section>
    <section class="set-sec">
      <h3>Tapes</h3>
      <p class="muted small">Tapes are your tags. Tap one to change its colour or tear it off.</p>
      <div class="tape-admin" id="tape-admin"></div>
    </section>
    <section class="set-sec">
      <h3>Cover</h3>
      <label class="row-input"><span>Name on cover</span><input id="set-owner" value="${esc(st.ownerName)}" placeholder="optional" maxlength="40" /></label>
      <label class="row-input"><span>Volume</span><input id="set-volume" value="${esc(st.volume)}" maxlength="8" /></label>
    </section>
    <section class="set-sec">
      <h3>Polish with Claude <span class="muted">· optional</span></h3>
      <p class="muted small">Folio tidies your words on its own. Add an Anthropic API key and Claude also rewrites rambles into clear prose, writes the title, picks tapes, finds plans and chooses the sketch. Your key stays on this phone.</p>
      <label class="row-input"><span>API key</span><input id="set-key" type="password" value="${esc(st.apiKey)}" placeholder="sk-ant-…" autocomplete="off" /></label>
      <div class="row-toggle"><span>Use Claude when binding pages</span><button class="inkbox ${st.aiPolish ? 'on' : ''}" id="set-ai" role="switch" aria-checked="${st.aiPolish}" aria-label="Use Claude"></button></div>
      <button class="ink-btn" id="set-test">Test key</button>
    </section>
    <section class="set-sec">
      <h3>Reminders</h3>
      <div class="row-toggle"><span>Notify me when plans are due</span><button class="inkbox ${st.reminders ? 'on' : ''}" id="set-rem" role="switch" aria-checked="${st.reminders}" aria-label="Reminders"></button></div>
      <p class="muted small">${native.isNative ? 'Folio sends a notification when a task is due, even when the app is closed.' : 'Reminders appear while Folio is open, or the next time you open it. For one at the exact time, tap the calendar icon on a task to add it to Google Calendar.'}</p>
    </section>
    <section class="set-sec">
      <h3>Your pages</h3>
      <div class="btn-row">
        ${installEvt ? '<button class="ink-btn" id="set-install">Install app</button>' : ''}
        <button class="ink-btn" id="set-export">Export backup</button>
        <label class="ink-btn">Import backup<input type="file" id="set-import" accept="application/json" hidden /></label>
        <button class="ink-btn danger" id="set-erase">Erase all pages</button>
      </div>
      <p class="muted small">${S.entries.length} ${S.entries.length === 1 ? 'page' : 'pages'} · ${S.tasks.length} ${S.tasks.length === 1 ? 'task' : 'tasks'} · stored only on this phone. Export a backup now and then.</p>
    </section>
    <p class="colophon">Folio · bound by hand, ${new Date().getFullYear()}</p>`;

  const save = (patch) => { S.settings = store.settings.set(patch); applyLook(); };
  body.querySelectorAll('[data-font]').forEach((b) => b.addEventListener('click', () => { save({ font: b.dataset.font }); body.querySelectorAll('[data-font]').forEach((x) => x.classList.toggle('on', x === b)); haptic(4); }));
  body.querySelectorAll('[data-room]').forEach((b) => b.addEventListener('click', () => { save({ theme: b.dataset.room }); body.querySelectorAll('[data-room]').forEach((x) => x.classList.toggle('on', x === b)); haptic(4); }));
  body.querySelectorAll('[data-paper]').forEach((b) => b.addEventListener('click', () => { save({ paper: b.dataset.paper }); body.querySelectorAll('[data-paper]').forEach((x) => x.classList.toggle('on', x === b)); }));
  paintTapeAdmin();
  $('#set-owner').addEventListener('change', (e) => save({ ownerName: e.target.value.trim() }));
  $('#set-volume').addEventListener('change', (e) => save({ volume: e.target.value.trim() || 'I' }));
  $('#set-key').addEventListener('change', (e) => save({ apiKey: e.target.value.trim() }));
  $('#set-ai').addEventListener('click', (e) => { const on = !S.settings.aiPolish; save({ aiPolish: on }); e.target.classList.toggle('on', on); e.target.setAttribute('aria-checked', on); });
  $('#set-test').addEventListener('click', async (e) => {
    const key = $('#set-key').value.trim();
    if (!key) return toast('Paste your API key first.');
    save({ apiKey: key });
    e.target.textContent = 'Testing…';
    try { const { testKey } = await import('./ai.js'); await testKey(key); e.target.textContent = 'Test key'; confirmPulse(e.target, 'Connected ✓'); haptic([5, 30, 5]); return; }
    catch (err) { toast('Claude didn’t accept that key. Check it starts with sk-ant- and try again.'); console.warn(err); }
    e.target.textContent = 'Test key';
  });
  $('#set-rem').addEventListener('click', async (e) => {
    let on = !S.settings.reminders;
    if (on) on = await allowReminders();
    if (!on && !S.settings.reminders) toast('Notifications are blocked. Allow them in Chrome’s site settings to get reminders.');
    save({ reminders: on });
    e.target.classList.toggle('on', on);
    e.target.setAttribute('aria-checked', on);
    remind();
  });
  $('#set-install')?.addEventListener('click', async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; paintSettings(); });
  $('#set-export').addEventListener('click', async () => {
    const json = JSON.stringify({ app: 'folio', version: 1, exportedAt: new Date().toISOString(), entries: S.entries, tasks: S.tasks }, null, 2);
    if (native.isNative) {
      try { await native.shareBackup(json, `folio-${dayKey(Date.now())}.json`); } catch (err) { if (!/cancel/i.test(String(err))) toast('Couldn’t save the backup. Try again.'); }
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `folio-${dayKey(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('#set-import').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      for (const en of data.entries || []) await store.put('entries', en);
      for (const t of data.tasks || []) await store.put('tasks', t);
      await reload();
      toast(`Imported ${(data.entries || []).length} ${(data.entries || []).length === 1 ? 'page' : 'pages'} and ${(data.tasks || []).length} tasks`);
      paintSettings();
    } catch { toast('That file isn’t a Folio backup. Choose a .json file made with Export backup.'); }
  });
  $('#set-erase').addEventListener('click', async (e) => {
    if (e.target.dataset.armed !== '1') { e.target.dataset.armed = '1'; e.target.textContent = 'Tap again: this can’t be undone'; setTimeout(() => { if (e.target.isConnected) { e.target.dataset.armed = ''; e.target.textContent = 'Erase all pages'; } }, 3000); return; }
    await store.clear('entries'); await store.clear('tasks');
    await reload({ goTo: 0 });
    toast('All pages and tasks erased');
    paintSettings();
  });
}

let adminOpen = null;
function paintTapeAdmin() {
  const box = $('#tape-admin');
  if (!box) return;
  const names = tapeNames();
  box.innerHTML = names.length
    ? names.map((t) => `<div class="ta-row ${adminOpen === t ? 'open' : ''}" data-t="${esc(t)}">
        <button class="tape ${tapeClass(t)}" data-edit>${esc(t)}</button>
        ${adminOpen === t ? `<div class="swatches" data-sw></div><button class="ink-link danger" data-del>Tear off every page</button>` : ''}
      </div>`).join('')
    : '<p class="muted small">No tapes yet. Tap “+ New tape” when you bind a page.</p>';
  box.querySelectorAll('.ta-row').forEach((row) => {
    const t = row.dataset.t;
    row.querySelector('[data-edit]').addEventListener('click', () => { adminOpen = adminOpen === t ? null : t; paintTapeAdmin(); });
    const sw = row.querySelector('[data-sw]');
    if (sw) paintSwatches(sw, registry()[t] ?? 0, (i) => { saveRegistry({ ...registry(), [t]: i }); paintTapeAdmin(); book.refresh(); });
    row.querySelector('[data-del]')?.addEventListener('click', async () => {
      const reg = { ...registry() }; delete reg[t]; saveRegistry(reg);
      const n = S.entries.filter((e) => (e.tags || []).includes(t)).length;
      for (const e of S.entries.filter((e) => (e.tags || []).includes(t))) { e.tags = e.tags.filter((x) => x !== t); await store.put('entries', e); }
      adminOpen = null; paintTapeAdmin(); book.refresh();
      toast(`Tore “${t}” off ${n} ${n === 1 ? 'page' : 'pages'}`);
    });
  });
}

// ---------------------------------------------------------------- first run
async function seedIfEmpty() {
  if (localStorage.getItem('folio:seeded')) return;
  localStorage.setItem('folio:seeded', '1');
  if ((await store.all('entries')).length) return;
  const now = Date.now();
  const body = `This is your book. Every thought you add becomes a dated page.

- Tap Add entry to write, or the wax seal to speak
- Folio tidies your words and titles the page
- Add tapes, and keep any plans it spots as tasks
- Pick a sketch if one helps
- Swipe to turn pages, like a real book

The ledger (top left) finds pages by word, tape or day, and keeps your tasks. Settings (top right) changes the typeface, colours and paper. Hold a page or tap ⋯ to edit it or tear it out. This one too.`;
  const entry = { id: uid(), createdAt: now - 60000, title: 'How this book works', body, tags: ['idea'], source: 'text' };
  entry.visual = { type: 'flow', data: { steps: ['Speak or write', 'Folio tidies', 'Tape & sketch', 'Bind the page', 'Swipe back'] } };
  await store.put('entries', entry);
}

// ---------------------------------------------------------------- boot
(async function boot() {
  $('#today-label').textContent = `${DAYS[new Date().getDay()]} ${fmtShort(Date.now())}`;
  applyLook();
  store.persist();
  await seedIfEmpty();
  await reload({ goTo: 0 });
  syncRegistry();
  document.body.classList.add('ready');
  await book.open();
  if (!native.isNative) {
    setInterval(() => S.settings.reminders && tasksMod.checkDue(S.tasks, { enabled: true }), 60e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) remind(); });
  }
  // deep links from the home-screen shortcuts
  const p = new URLSearchParams(location.search);
  if (p.get('do') === 'voice') setTimeout(startRecording, 300);
  if (p.get('do') === 'write') setTimeout(() => openComposer(), 300);
  if (p.get('do') === 'tasks') setTimeout(() => { openLayer(ledger, 'ledger'); setTab('tasks'); }, 300);
  if (p.get('do')) history.replaceState(null, '', location.pathname);
  if ('serviceWorker' in navigator && !native.isNative) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !window.__reloaded) { window.__reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  }
})();
