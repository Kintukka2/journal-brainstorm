// The hero: a journal whose pages turn under your finger.
import { esc, fmtTime, DAYS, MONTHS, clamp, animate, easeOutCubic, easeInOutCubic, haptic, fmtRelativeDue } from './util.js';
import { render as renderVisual } from './visuals.js';

const PROMPTS = [
  'What if…',
  'Something small worth keeping.',
  'One idea, half-formed, is enough.',
  'What did today teach you?',
  'Say it badly first. Fix it later.',
  'Where is your attention going?',
  'What would make tomorrow easy?',
];

export function bodyHtml(text) {
  const blocks = (text || '').split(/\n{2,}/);
  return blocks
    .map((b) => {
      const lines = b.split('\n');
      if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
        return '<ul>' + lines.map((l) => `<li>${esc(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('') + '</ul>';
      }
      return `<p>${lines.map(esc).join('<br>')}</p>`;
    })
    .join('');
}

export class Book {
  constructor(root, { onMenu, onToggleTodo, onChange, getTasks }) {
    this.root = root;
    this.pagesEl = root.querySelector('#pages');
    this.onMenu = onMenu;
    this.onToggleTodo = onToggleTodo;
    this.onChange = onChange || (() => {});
    this.getTasks = getTasks || (() => []);
    this.entries = [];
    this.index = 0;
    this.busy = false;
    this.meta = { volume: 'I', owner: '' };

    this.pagesEl.innerHTML = `
      <div class="page base"><div class="face-inner"></div><div class="cast"></div></div>
      <div class="leaf" hidden>
        <div class="face front"><div class="face-inner"></div><div class="shade"></div><div class="gloss"></div></div>
        <div class="face back"><div class="paper-back"></div></div>
      </div>`;
    this.base = this.pagesEl.querySelector('.base > .face-inner');
    this.cast = this.pagesEl.querySelector('.cast');
    this.leaf = this.pagesEl.querySelector('.leaf');
    this.front = this.leaf.querySelector('.front > .face-inner');
    this.shade = this.leaf.querySelector('.shade');
    this.gloss = this.leaf.querySelector('.gloss');
    this._bindGestures();
  }

  get pages() {
    return [{ kind: 'cover' }, ...this.entries.map((e) => ({ kind: 'entry', entry: e })), { kind: 'blank' }];
  }
  get last() { return this.pages.length - 1; }

  setEntries(entries, { goTo, silent } = {}) {
    const curId = this.pages[this.index]?.entry?.id;
    this.entries = [...entries].sort((a, b) => a.createdAt - b.createdAt);
    if (typeof goTo === 'number') this.index = clamp(goTo, 0, this.last);
    else if (curId) {
      const i = this.entries.findIndex((e) => e.id === curId);
      this.index = i >= 0 ? i + 1 : clamp(this.index, 0, this.last);
    } else this.index = clamp(this.index, 0, this.last);
    if (!silent) this.paint();
  }

  indexOfEntry(id) {
    const i = this.entries.findIndex((e) => e.id === id);
    return i >= 0 ? i + 1 : -1;
  }

  paint() {
    this._fill(this.base, this.index);
    this.onChange(this.index, this.pages[this.index]);
  }

  // ---------- page markup ----------
  _fill(el, i) {
    const p = this.pages[i];
    el.innerHTML = this._html(p, i);
    el.dataset.index = i;
    if (p?.kind === 'entry' && p.entry.visual) {
      const fig = el.querySelector('.pg-visual');
      try { fig.prepend(renderVisual(p.entry.visual, { seed: hashSeed(p.entry.id) })); } catch (e) { fig.remove(); }
    }
  }

  _html(p, i) {
    if (!p) return '';
    if (p.kind === 'cover') {
      const n = this.entries.length;
      const first = this.entries[0], last = this.entries[n - 1];
      const span = n ? (new Date(first.createdAt).getFullYear() === new Date(last.createdAt).getFullYear() ? new Date(first.createdAt).getFullYear() : `${new Date(first.createdAt).getFullYear()} – ${new Date(last.createdAt).getFullYear()}`) : new Date().getFullYear();
      return `<div class="cover">
        <div class="cover-frame">
          <div class="cover-orn">✦</div>
          <div class="cover-title">Folio</div>
          <div class="cover-sub">a book of ideas</div>
          <div class="cover-rule"></div>
          <div class="cover-meta">Volume ${esc(this.meta.volume)} · ${span}</div>
          ${this.meta.owner ? `<div class="cover-owner">${esc(this.meta.owner)}</div>` : ''}
          <div class="cover-count">${n} ${n === 1 ? 'page' : 'pages'} written</div>
        </div>
        <div class="cover-band"></div>
      </div>`;
    }
    if (p.kind === 'blank') {
      const d = new Date();
      const prompt = PROMPTS[d.getDate() % PROMPTS.length];
      return `<article class="paper blank">
        <div class="pg-head"><span class="ribbon"><b>${d.getDate()}</b> ${DAYS[d.getDay()]}</span><span class="pg-time">${MONTHS[d.getMonth()]}</span></div>
        <div class="blank-body">
          <div class="blank-prompt">${esc(prompt)}</div>
          <div class="blank-hint">${this.entries.length ? '← swipe right for earlier pages' : 'Your first page is waiting.'}</div>
        </div>
        <div class="pg-foot"><span>${i}</span></div>
      </article>`;
    }
    const e = p.entry;
    const d = new Date(e.createdAt);
    const tasks = this.getTasks(e.id);
    const todo = tasks.length
      ? `<div class="pg-todo"><span class="todo-label">to do</span><ul>${tasks
          .map((t) => `<li class="${t.done ? 'done' : ''}" data-task="${t.id}"><span class="box"></span><span class="tt">${esc(t.text)}</span>${t.due ? `<span class="due">${esc(fmtRelativeDue(t.due))}</span>` : ''}</li>`)
          .join('')}</ul></div>`
      : '';
    return `<article class="paper" data-id="${e.id}">
      <div class="pg-scroll">
        <div class="pg-head">
          <span class="ribbon"><b>${d.getDate()}</b> ${DAYS[d.getDay()]}</span>
          <span class="pg-time">${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()} · ${fmtTime(d)}${e.source === 'voice' ? ' · <i>spoken</i>' : ''}</span>
          <button class="pg-more" aria-label="Page options"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg></button>
        </div>
        <h2 class="pg-title">${esc(e.title || 'Untitled')}</h2>
        ${e.tags?.length ? `<div class="pg-tags">${e.tags.map((t, k) => `<span class="washi w${(hashSeed(t) + k) % 4}">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="pg-body">${bodyHtml(e.body)}</div>
        ${e.visual ? `<figure class="pg-visual"><figcaption>fig. ${i} — ${esc(captionFor(e.visual))}</figcaption></figure>` : ''}
        ${todo}
        <div class="pg-foot"><span>${i}</span></div>
      </div>
    </article>`;
  }

  // ---------- flipping ----------
  _setAngle(a, dir) {
    // a: 0 (flat, right side) → -180 (turned over to the left)
    const p = -a / 180;
    this.leaf.style.transform = `rotateY(${a}deg)`;
    const lift = Math.sin(p * Math.PI);
    this.shade.style.opacity = (p < 0.5 ? p * 0.9 : 0.45).toFixed(3);
    this.gloss.style.opacity = (lift * 0.8).toFixed(3);
    this.gloss.style.backgroundPosition = `${(1 - p) * 100}% 0`;
    this.leaf.style.setProperty('--lift', lift.toFixed(3));
    const W = this.pagesEl.clientWidth;
    const edge = Math.max(0, Math.cos((p * Math.PI))) * W;
    const strength = 0.42 * lift;
    this.cast.style.background = `linear-gradient(90deg, rgba(20,10,8,0) ${Math.max(0, edge - 2)}px, rgba(20,10,8,${strength.toFixed(3)}) ${edge}px, rgba(20,10,8,0) ${edge + 30 + 90 * lift}px)`;
    this.leaf.querySelector('.back').style.opacity = p > 0.5 ? Math.min(1, (p - 0.5) * 4).toFixed(3) : '0';
    this.leaf.style.opacity = p > 0.92 ? ((1 - p) / 0.08).toFixed(3) : '1';
  }

  _begin(dir, target) {
    // dir +1 forward (to newer pages), -1 backward
    const from = this.index;
    const to = target ?? from + dir;
    if (to < 0 || to > this.last || to === from) return false;
    this.flip = { dir, from, to };
    this.leaf.hidden = false;
    this.pagesEl.classList.add('flipping');
    if (dir > 0) {
      this._fill(this.base, to);
      this._fill(this.front, from);
      this._setAngle(0, dir);
    } else {
      this._fill(this.base, from);
      this._fill(this.front, to);
      this._setAngle(-180, dir);
    }
    this.leaf.classList.toggle('is-cover', this.pages[dir > 0 ? from : to].kind === 'cover');
    this.angle = dir > 0 ? 0 : -180;
    return true;
  }

  async _settle(commit, velocity = 0, slow = false) {
    const { dir, to, from } = this.flip;
    const endA = (dir > 0) === commit ? -180 : 0;
    const remaining = Math.abs(endA - this.angle) / 180;
    const duration = slow ? 1100 : clamp(160 + remaining * 420 - Math.abs(velocity) * 60, 160, 520);
    this.busy = true;
    await animate({ from: this.angle, to: endA, duration, ease: slow ? easeInOutCubic : easeOutCubic, onUpdate: (a) => { this.angle = a; this._setAngle(a, dir); } });
    this.leaf.hidden = true;
    this.pagesEl.classList.remove('flipping');
    this.cast.style.background = 'none';
    this.index = commit ? to : from;
    this._fill(this.base, this.index);
    this.flip = null;
    this.busy = false;
    if (commit) haptic(6);
    this.onChange(this.index, this.pages[this.index]);
  }

  async turn(dir) {
    if (this.busy || this.flip) return;
    if (!this._begin(dir)) { this._bump(dir); return; }
    await this._settle(true);
  }

  async go(target, { slow = false } = {}) {
    target = clamp(target, 0, this.last);
    if (this.busy || this.flip || target === this.index) { if (target === this.index) this.paint(); return; }
    const dir = target > this.index ? 1 : -1;
    this._begin(dir, target);
    await this._settle(true, 0, slow);
  }

  _bump(dir) {
    this.pagesEl.animate(
      [{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 10}px)` }, { transform: 'translateX(0)' }],
      { duration: 260, easing: 'cubic-bezier(.3,.7,.4,1)' }
    );
    haptic(3);
  }

  // ---------- gestures ----------
  _bindGestures() {
    const el = this.pagesEl;
    let s = null;

    el.addEventListener('pointerdown', (e) => {
      if (this.busy || e.button > 0) return;
      const r = el.getBoundingClientRect();
      s = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, w: r.width, left: r.left, mode: null, lastX: e.clientX, lastT: performance.now(), vx: 0, target: e.target };
      clearTimeout(this._lp);
      this._lp = setTimeout(() => {
        if (s && !s.mode) {
          const entry = this.pages[this.index]?.entry;
          if (entry) { haptic(12); s.mode = 'menu'; this.onMenu?.(entry, { x: s.x, y: s.y }); }
        }
      }, 560);
    });

    el.addEventListener('pointermove', (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.mode) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          clearTimeout(this._lp);
          const dir = dx < 0 ? 1 : -1;
          if (this._begin(dir)) { s.mode = 'flip'; el.setPointerCapture(e.pointerId); }
          else { s.mode = 'edge'; this._bump(dir); }
        } else if (Math.abs(dy) > 10) { s.mode = 'scroll'; clearTimeout(this._lp); }
        return;
      }
      if (s.mode !== 'flip') return;
      const now = performance.now();
      s.vx = (e.clientX - s.lastX) / Math.max(1, now - s.lastT);
      s.lastX = e.clientX; s.lastT = now;
      const { dir } = this.flip;
      // forward: finger travels from right edge leftwards across ~1 page width
      let p = dir > 0 ? -dx / (s.w * 0.95) : dx / (s.w * 0.95);
      p = clamp(p, 0, 1);
      const a = dir > 0 ? -180 * p : -180 * (1 - p);
      this.angle = a;
      this._setAngle(a, dir);
    });

    const end = (e) => {
      if (!s || (e && e.pointerId !== s.id)) return;
      clearTimeout(this._lp);
      const st = s; s = null;
      if (st.mode === 'flip' && this.flip) {
        const { dir } = this.flip;
        const p = dir > 0 ? -this.angle / 180 : 1 + this.angle / 180;
        const fling = dir > 0 ? -st.vx : st.vx;
        this._settle(p > 0.33 || fling > 0.45, fling);
        return;
      }
      if (!st.mode && e && e.type === 'pointerup' && performance.now() - st.t < 350) this._tap(e, st);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', (e) => {
      if (s?.mode === 'flip' && this.flip) { s = null; this._settle(false); }
      else { clearTimeout(this._lp); s = null; }
    });

    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (document.body.dataset.overlay) return;
      if (e.key === 'ArrowRight') this.turn(1);
      if (e.key === 'ArrowLeft') this.turn(-1);
    });
  }

  _tap(e, st) {
    const t = e.target;
    const task = t.closest('[data-task]');
    if (task) { this.onToggleTodo?.(task.dataset.task); haptic(5); return; }
    if (t.closest('.pg-more')) { const entry = this.pages[this.index]?.entry; if (entry) this.onMenu?.(entry, { x: e.clientX, y: e.clientY }); return; }
    const x = (e.clientX - st.left) / st.w;
    if (this.pages[this.index].kind === 'cover') { this.go(this.last - (this.entries.length ? 1 : 0)); return; }
    if (x > 0.8) this.turn(1);
    else if (x < 0.2) this.turn(-1);
  }

  /** Repaint the visible page (after a task toggle etc). */
  refresh() { if (!this.flip) this._fill(this.base, this.index); }

  /** Opening flourish: lift the cover off onto the latest page. */
  async open() {
    const target = this.entries.length ? this.last - 1 : this.last;
    this.index = 0;
    this.paint();
    await new Promise((r) => setTimeout(r, 420));
    this._begin(1, target);
    await this._settle(true, 0, true);
  }

  markWritten() {
    const paper = this.base.querySelector('.paper');
    if (paper) { paper.classList.remove('ink-in'); void paper.offsetWidth; paper.classList.add('ink-in'); setTimeout(() => paper.classList.remove('ink-in'), 3200); }
  }
}

function captionFor(v) {
  return { mindmap: 'idea map', bars: 'by the numbers', keywords: 'what this page keeps returning to', mood: 'how the entry moved', flow: 'the steps', timeline: 'what’s coming' }[v.type] || 'sketch';
}

export function hashSeed(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return (h % 2147483646) + 1; }
