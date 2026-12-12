// The hero: a journal whose pages turn under your finger.
import { esc, fmtTime, DAYS, MONTHS, clamp, animate, easeOutCubic, haptic, fmtRelativeDue } from './util.js';

const MAX = 92; // degrees: the page turns until it's edge-on at the spine, never outside the book
const PERSPECTIVE = 3400;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
import { render as renderVisual, CAPTIONS } from './visuals.js';
import { drawingSvg } from './drawpad.js';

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
  constructor(root, { onMenu, onToggleTodo, onChange, getTasks, tapeClass }) {
    this.tapeClass = tapeClass || (() => 't0');
    this.root = root;
    this.pagesEl = root.querySelector('#pages');
    this.onMenu = onMenu;
    this.onToggleTodo = onToggleTodo;
    this.onChange = onChange || (() => {});
    this.getTasks = getTasks || (() => []);
    this.entries = [];
    this.index = 0;
    this.meta = { volume: 'I', owner: '' };
    this.sketches = new Map(); // drawn sketches, reused so a page only draws itself once

    this.pagesEl.innerHTML = `
      <div class="page base"><div class="face-inner"></div><div class="cast"></div></div>
      <div class="leaf">
        <div class="face front"><div class="face-inner"></div><div class="shade"></div><div class="gloss"></div></div>
      </div>`;
    this.pagesEl.style.perspective = PERSPECTIVE + 'px';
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
      const key = p.entry.id + ':' + (p.entry.updatedAt || p.entry.createdAt);
      try {
        let node;
        const hit = this.sketches.get(key);
        if (hit) { node = hit.cloneNode(true); node.classList.add('drawn'); }
        else { node = renderVisual(p.entry.visual, { seed: hashSeed(p.entry.id) }); if (node) this.sketches.set(key, node.cloneNode(true)); }
        if (node) fig.prepend(node); else fig.remove();
      } catch (e) { fig.remove(); }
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
        <div class="pg-head"><span class="ribbon"><b>${d.getDate()}</b> ${DAYS[d.getDay()]}</span><span class="pg-when"><span class="pw-month">${MONTHS[d.getMonth()]} ${d.getFullYear()}</span><span class="pw-time">today</span></span></div>
        <div class="blank-body">
          <div class="blank-prompt">${esc(prompt)}</div>
          <div class="blank-hint">${this.entries.length ? 'Swipe right for earlier pages' : 'Your first page is waiting. Tap Add entry below.'}</div>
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
          <span class="pg-when">
            <span class="pw-month">${MONTHS[d.getMonth()]} ${d.getFullYear()}</span>
            <span class="pw-time">${clockTime(d)}${e.source === 'voice' ? `<span class="pw-spoken" title="Spoken"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>spoken</span>` : ''}</span>
          </span>
          <button class="pg-more" aria-label="Page options"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg></button>
        </div>
        <h2 class="pg-title">${esc(e.title || 'Untitled')}</h2>
        ${e.tags?.length ? `<div class="pg-tags">${e.tags.map((t) => `<span class="tape ${this.tapeClass(t)}">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="pg-body">${bodyHtml(e.body)}</div>
        ${e.drawing ? `<figure class="pg-drawing">${drawingSvg(e.drawing)}</figure>` : ''}
        ${e.visual ? `<figure class="pg-visual"><figcaption>fig. ${i} — ${esc(captionFor(e.visual))}</figcaption></figure>` : ''}
        ${todo}
        <div class="pg-foot"><span>${i}</span></div>
      </div>
    </article>`;
  }

  // ---------- flipping ----------
  // Every per-frame change below is a transform or an opacity on its own layer, so the GPU
  // composites the turn without repainting any page. Nothing is measured mid-animation.
  _setAngle(a) {
    // a: 0 (page flat) → -MAX (page edge-on at the spine)
    const t = clamp(-a / MAX, 0, 1);
    const W = this.W;
    const th = (-a * Math.PI) / 180;
    const z = W * Math.sin(th);
    const edge = (W * Math.cos(th) * PERSPECTIVE) / (PERSPECTIVE - z); // projected free edge
    this.leaf.style.transform = `rotateY(${a.toFixed(2)}deg)`;
    this.leaf.style.opacity = t > 0.86 ? ((1 - t) / 0.14).toFixed(3) : '1';
    this.shade.style.opacity = (t * 0.55).toFixed(3);
    this.gloss.style.opacity = (Math.sin(t * Math.PI) * 0.7).toFixed(3);
    this.gloss.style.transform = `translate3d(${((1 - t) * 140 - 40).toFixed(1)}%,0,0)`;
    this.cast.style.transform = `translate3d(${Math.max(0, edge).toFixed(1)}px,0,0)`;
    this.cast.style.opacity = ((1 - t) * Math.min(1, t * 5) * 0.9).toFixed(3);
  }

  _begin(dir, target) {
    // dir +1 forward (to newer pages), -1 backward
    this._finishNow();
    const from = this.index;
    const to = target ?? from + dir;
    if (to < 0 || to > this.last || to === from) return false;
    this.W = this.pagesEl.offsetWidth; // measured once, before any writes
    this.flip = { dir, from, to };
    if (dir > 0) {
      moveChildren(this.base, this.front); // the visible page lifts off as the leaf
      this._fill(this.base, to);
      this.angle = 0;
    } else {
      this._fill(this.front, to); // the previous page swings in over the visible one
      this.angle = -MAX;
    }
    this.leaf.classList.toggle('is-cover', this.pages[dir > 0 ? from : to].kind === 'cover');
    this._setAngle(this.angle);
    this.pagesEl.classList.add('flipping');
    return true;
  }

  /** Animate to the resting angle; resolves when the turn has landed. */
  _settle(commit, velocity = 0, opening = false) {
    const { dir } = this.flip;
    const endA = (dir > 0) === commit ? -MAX : 0;
    const remaining = Math.abs(endA - this.angle) / MAX;
    // quick and decisive: a page turn is the most frequent gesture in the app
    const duration = opening ? 560 : clamp(100 + remaining * 260 - Math.abs(velocity) * 90, 90, 320);
    const ease = opening ? easeOutQuart : easeOutCubic;
    const fromA = this.angle;
    return new Promise((resolve) => {
      const land = () => { cancelAnimationFrame(this.run?.raf); this.run = null; this.angle = endA; this._land(commit); resolve(); };
      if (reduceMotion()) { land(); return; }
      const t0 = performance.now();
      const run = (this.run = { finish: land, raf: 0 });
      const step = (now) => {
        if (this.run !== run) return;
        const k = Math.min(1, (now - t0) / duration);
        this.angle = fromA + (endA - fromA) * ease(k);
        this._setAngle(this.angle);
        if (k < 1) run.raf = requestAnimationFrame(step);
        else land();
      };
      run.raf = requestAnimationFrame(step);
    });
  }

  /** Finish whatever turn is in flight instantly, so a new swipe is never ignored. */
  _finishNow() { if (this.run) this.run.finish(); }

  _land(commit) {
    const { dir, to, from } = this.flip;
    this.pagesEl.classList.remove('flipping');
    this.cast.style.opacity = '0';
    this.index = commit ? to : from;
    // hand the leaf's page back to the base instead of rebuilding it
    if ((dir > 0 && !commit) || (dir < 0 && commit)) moveChildren(this.front, this.base);
    this.front.replaceChildren();
    this.base.dataset.index = this.index;
    this.flip = null;
    if (commit) haptic(6);
    this.onChange(this.index, this.pages[this.index]);
  }

  async turn(dir) {
    this._finishNow();
    if (this.flip) return; // a finger is mid-drag
    if (!this._begin(dir)) { this._bump(dir); return; }
    await this._settle(true);
  }

  async go(target) {
    this._finishNow();
    target = clamp(target, 0, this.last);
    if (this.flip) return;
    if (target === this.index) { this.paint(); return; }
    const dir = target > this.index ? 1 : -1;
    this._begin(dir, target);
    await this._settle(true, 0);
  }

  /** Jump straight to a page with no turn (used by shared-element transitions). */
  jump(target) {
    this._finishNow();
    this.index = clamp(target, 0, this.last);
    this.paint();
  }

  _springBack() {
    const from = this.pagesEl.style.transform;
    this.pagesEl.style.transform = '';
    if (from) this.pagesEl.animate([{ transform: from }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    haptic(3);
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
      if (e.button > 0) return;
      this._finishNow();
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
          else { s.mode = 'edge'; el.setPointerCapture(e.pointerId); }
        } else if (Math.abs(dy) > 10) { s.mode = 'scroll'; clearTimeout(this._lp); }
        return;
      }
      if (s.mode === 'edge') {
        // elastic boundary: the book stretches with growing resistance past the first/last page
        const pull = (dx * 0.5) / (1 + Math.abs(dx) / 220);
        el.style.transform = `translateX(${pull}px) rotateY(${pull * -0.04}deg)`;
        return;
      }
      if (s.mode !== 'flip') return;
      const now = performance.now();
      s.vx = (e.clientX - s.lastX) / Math.max(1, now - s.lastT);
      s.lastX = e.clientX; s.lastT = now;
      const { dir } = this.flip;
      // forward: finger travels from right edge leftwards across ~1 page width
      let p = dir > 0 ? -dx / (s.w * 0.9) : dx / (s.w * 0.9);
      p = clamp(p, 0, 1);
      this.angle = dir > 0 ? -MAX * p : -MAX * (1 - p);
      if (!s.raf) s.raf = requestAnimationFrame(() => { s && (s.raf = 0); this.flip && this._setAngle(this.angle); });
    });

    const end = (e) => {
      if (!s || (e && e.pointerId !== s.id)) return;
      clearTimeout(this._lp);
      const st = s; s = null;
      if (st.mode === 'edge') { this._springBack(); return; }
      if (st.mode === 'flip' && this.flip) {
        const { dir } = this.flip;
        cancelAnimationFrame(st.raf);
        const p = dir > 0 ? -this.angle / MAX : 1 + this.angle / MAX;
        const fling = dir > 0 ? -st.vx : st.vx;
        this._settle(p > 0.3 || fling > 0.4, fling);
        return;
      }
      if (!st.mode && e && e.type === 'pointerup' && performance.now() - st.t < 350) this._tap(e, st);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', (e) => {
      if (s?.mode === 'edge') { s = null; this._springBack(); return; }
      if (s?.mode === 'flip' && this.flip) { s = null; this._settle(false); }
      else { clearTimeout(this._lp); s = null; }
    });

    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (document.body.dataset.overlay || e.target.closest?.('input, textarea')) return;
      const k = e.key;
      if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); this.turn(1); }
      else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); this.turn(-1); }
      else if (k === 'Home') { e.preventDefault(); this.go(this.entries.length ? 1 : 0); }
      else if (k === 'End') { e.preventDefault(); this.go(this.entries.length ? this.last - 1 : this.last); }
    });

    // Mouse wheel / trackpad: scroll the page's own content first; at its top or bottom a
    // deliberate further scroll turns the page. Sideways trackpad swipes always turn.
    let acc = 0, idle = 0, lockUntil = 0, scrolledAt = 0, gestureTurned = false;
    el.addEventListener('wheel', (e) => {
      if (document.body.dataset.overlay || e.ctrlKey) return; // ctrl+wheel is zoom
      const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1;
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      const d = (sideways ? e.deltaX : e.deltaY) * unit;
      const now = performance.now();
      // a gesture is a stream of wheel events; it ends after a short pause
      clearTimeout(idle);
      idle = setTimeout(() => { acc = 0; gestureTurned = false; }, 180);
      if (!sideways) {
        const sc = this.base.querySelector('.pg-scroll');
        const canScroll = sc && (d > 0 ? sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1 : sc.scrollTop > 0);
        if (canScroll && !gestureTurned) { scrolledAt = now; acc = 0; return; } // let the page scroll natively
      }
      e.preventDefault();
      if (now - scrolledAt < 260) return; // momentum from scrolling the page doesn't spill into a turn
      if (Math.abs(d) >= 50 && !sideways) {
        // a mouse-wheel click: one page per click
        if (now < lockUntil) return;
        lockUntil = now + 240;
        gestureTurned = true;
        this.turn(d > 0 ? 1 : -1);
        return;
      }
      // trackpad: one page per continuous swipe
      if (gestureTurned) return;
      acc += d;
      if (Math.abs(acc) >= 60) { gestureTurned = true; this.turn(acc > 0 ? 1 : -1); acc = 0; }
    }, { passive: false });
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
  refresh() {
    if (this.flip) return;
    const y = this.base.querySelector('.pg-scroll')?.scrollTop || 0;
    this._fill(this.base, this.index);
    const sc = this.base.querySelector('.pg-scroll');
    if (sc) sc.scrollTop = y; // keep your place when ticking a task
  }

  /** Opening flourish: lift the cover off onto the latest page. */
  async open() {
    const target = this.entries.length ? this.last - 1 : this.last;
    if (reduceMotion()) { this.jump(target); return; }
    this.index = 0;
    this.paint();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 90)));
    this._begin(1, target);
    await this._settle(true, 0, true);
  }

  markWritten() {
    const paper = this.base.querySelector('.paper');
    if (paper) { paper.classList.remove('ink-in'); void paper.offsetWidth; paper.classList.add('ink-in'); setTimeout(() => paper.classList.remove('ink-in'), 1400); }
  }
}

/** "1:17 pm" */
function clockTime(d) {
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} <span class="pw-ampm">${h < 12 ? 'am' : 'pm'}</span>`;
}

function moveChildren(from, to) {
  // a moved sketch must not replay its draw-in animation
  from.querySelectorAll('.sketch:not(.drawn)').forEach((n) => n.classList.add('drawn'));
  to.replaceChildren(...from.childNodes);
  to.dataset.index = from.dataset.index;
}

function captionFor(v) {
  return CAPTIONS[v.type] || 'sketch';
}

export function hashSeed(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return (h % 2147483646) + 1; }
