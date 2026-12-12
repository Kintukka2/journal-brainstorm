// Drawing on a page: smooth freehand ink, saved as vector strokes so it stays crisp at any size.
// A drawing is { v: 1, w: 1000, h: 1100, strokes: [{ c: '#2b211d', s: 6, p: [x, y, x, y, …] }] }.

export const INKS = [
  { name: 'Ink', c: '#2b211d' },
  { name: 'Sepia', c: '#7a4a28' },
  { name: 'Oxblood', c: '#8a2a22' },
  { name: 'Navy', c: '#2a3a5c' },
  { name: 'Sage', c: '#5d7a55' },
  { name: 'Gold', c: '#b8873a' },
  { name: 'Blush', c: '#d98a7a' },
  { name: 'Chalk', c: '#f4ecdf' },
];
export const NIBS = [
  { name: 'Fine', s: 3 },
  { name: 'Pen', s: 6 },
  { name: 'Marker', s: 12 },
  { name: 'Brush', s: 22 },
];
const W = 1000, H = 1100;

export const hasDrawing = (d) => !!(d && d.strokes && d.strokes.length);

/** Smooth an array of points into an SVG path (quadratic curves through midpoints). */
function pathD(p) {
  if (p.length < 4) return '';
  if (p.length === 4) return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
    d += `Q${p[i]} ${p[i + 1]} ${mx.toFixed(0)} ${my.toFixed(0)}`;
  }
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/** SVG markup for a drawing, cropped to the ink so a small doodle takes little room. */
export function drawingSvg(drawing, { crop = true, cls = 'drawing' } = {}) {
  if (!hasDrawing(drawing)) return '';
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const st of drawing.strokes) for (let i = 0; i < st.p.length; i += 2) {
    const r = st.s;
    x0 = Math.min(x0, st.p[i] - r); x1 = Math.max(x1, st.p[i] + r);
    y0 = Math.min(y0, st.p[i + 1] - r); y1 = Math.max(y1, st.p[i + 1] + r);
  }
  const pad = 24;
  const vb = crop ? [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(W, x1 + pad), Math.min(H, y1 + pad)] : [0, 0, W, H];
  const vw = Math.max(80, vb[2] - vb[0]), vh = Math.max(60, vb[3] - vb[1]);
  const paths = drawing.strokes
    .map((st) => (st.p.length === 2
      ? `<circle cx="${st.p[0]}" cy="${st.p[1]}" r="${st.s / 2}" fill="${st.c}"/>`
      : `<path d="${pathD(st.p)}" stroke="${st.c}" stroke-width="${st.s}"/>`))
    .join('');
  return `<svg class="${cls}" viewBox="${vb[0]} ${vb[1]} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" style="aspect-ratio:${vw}/${vh}" fill="none" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Hand drawing">${paths}</svg>`;
}

export class DrawPad {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.ink = INKS[0].c;
    this.nib = NIBS[1].s;
    this.erasing = false;
    this.strokes = [];
    this.history = [];
    this._paintTools();
    this._bind();
    new ResizeObserver(() => this.root.classList.contains('open') && this._fit()).observe(root.querySelector('.dp-stage'));
  }

  /** Open with an existing drawing (or none). Resolves with the result, or undefined on cancel. */
  open(drawing) {
    this.strokes = hasDrawing(drawing) ? drawing.strokes.map((s) => ({ ...s, p: [...s.p] })) : [];
    this.history = [];
    this.setEraser(false);
    this._updateButtons();
    requestAnimationFrame(() => this._fit());
    return new Promise((resolve) => (this._resolve = resolve));
  }

  result() { return this.strokes.length ? { v: 1, w: W, h: H, strokes: this.strokes } : null; }
  finish(ok) { const r = this._resolve; this._resolve = null; r && r(ok ? { drawing: this.result() } : undefined); }

  // ---------- tools ----------
  _paintTools() {
    const inks = this.root.querySelector('.dp-inks');
    inks.innerHTML = INKS.map((k, i) => `<button class="dp-ink ${i === 0 ? 'on' : ''}" role="radio" aria-checked="${i === 0}" aria-label="${k.name} ink" data-c="${k.c}" style="--c:${k.c}"></button>`).join('');
    const nibs = this.root.querySelector('.dp-nibs');
    nibs.innerHTML = NIBS.map((n, i) => `<button class="dp-nib ${i === 1 ? 'on' : ''}" role="radio" aria-checked="${i === 1}" aria-label="${n.name} nib" data-s="${n.s}"><i style="--s:${Math.max(2, n.s * 0.75)}px"></i></button>`).join('');
    inks.addEventListener('click', (e) => {
      const b = e.target.closest('.dp-ink'); if (!b) return;
      this.ink = b.dataset.c; this.setEraser(false);
      inks.querySelectorAll('.dp-ink').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
      this.root.style.setProperty('--dp-ink', this.ink);
      navigator.vibrate?.(4);
    });
    nibs.addEventListener('click', (e) => {
      const b = e.target.closest('.dp-nib'); if (!b) return;
      this.nib = +b.dataset.s; this.setEraser(false);
      nibs.querySelectorAll('.dp-nib').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
      navigator.vibrate?.(4);
    });
    this.root.style.setProperty('--dp-ink', this.ink);
    this.root.querySelector('[data-dp=eraser]').addEventListener('click', () => this.setEraser(!this.erasing));
    this.root.querySelector('[data-dp=undo]').addEventListener('click', () => this.undo());
    this.root.querySelector('[data-dp=clear]').addEventListener('click', () => this.clear());
  }

  setEraser(on) {
    this.erasing = on;
    const b = this.root.querySelector('[data-dp=eraser]');
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    this.root.classList.toggle('erasing', on);
  }

  _snapshot() { this.history.push(this.strokes.slice()); if (this.history.length > 60) this.history.shift(); }
  undo() { if (!this.history.length) return; this.strokes = this.history.pop(); this._redraw(); this._updateButtons(); navigator.vibrate?.(4); }
  clear() { if (!this.strokes.length) return; this._snapshot(); this.strokes = []; this._redraw(); this._updateButtons(); }
  _updateButtons() {
    this.root.querySelector('[data-dp=undo]').disabled = !this.history.length;
    this.root.querySelector('[data-dp=clear]').disabled = !this.strokes.length;
  }

  // ---------- canvas ----------
  _fit() {
    const stage = this.root.querySelector('.dp-stage');
    const cs = getComputedStyle(stage);
    const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    let w = aw, h = (w * H) / W;
    if (h > ah) { h = ah; w = (h * W) / H; }
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.scale = (w * dpr) / W;
    this._redraw();
  }

  _redraw() {
    const { ctx, scale } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const st of this.strokes) this._strokePath(st);
  }

  _strokePath(st) {
    const { ctx } = this, p = st.p;
    ctx.strokeStyle = st.c; ctx.fillStyle = st.c; ctx.lineWidth = st.s;
    if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], st.s / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke();
  }

  _point(e) {
    const r = this.canvas.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  }

  _eraseAt([x, y]) {
    const before = this.strokes.length;
    this.strokes = this.strokes.filter((st) => {
      const rr = (st.s / 2 + 18) ** 2;
      for (let i = 0; i < st.p.length; i += 2) if ((st.p[i] - x) ** 2 + (st.p[i + 1] - y) ** 2 < rr) return false;
      return true;
    });
    if (this.strokes.length !== before) { this._redraw(); navigator.vibrate?.(3); }
  }

  _bind() {
    const cv = this.canvas;
    let cur = null, pid = null, erased = false;
    cv.addEventListener('pointerdown', (e) => {
      if (pid !== null) return; // one finger draws; a second touch is ignored
      pid = e.pointerId; cv.setPointerCapture(pid);
      const pt = this._point(e);
      if (this.erasing) { this._snapshot(); erased = false; const n = this.strokes.length; this._eraseAt(pt); erased = this.strokes.length !== n; return; }
      const pressure = e.pointerType === 'pen' && e.pressure ? 0.6 + e.pressure * 0.8 : 1;
      cur = { c: this.ink, s: Math.round(this.nib * pressure * 10) / 10, p: [...pt] };
      this._snapshot();
      this.strokes.push(cur);
      this._redraw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (this.erasing) { const n = this.strokes.length; for (const ev of evs) this._eraseAt(this._point(ev)); erased = erased || this.strokes.length !== n; return; }
      if (!cur) return;
      const ctx = this.ctx;
      for (const ev of evs) {
        const [x, y] = this._point(ev);
        const lx = cur.p[cur.p.length - 2], ly = cur.p[cur.p.length - 1];
        if ((x - lx) ** 2 + (y - ly) ** 2 < 9) continue; // skip sub-3-unit jitter
        // draw just the new segment for speed; the full smooth path is redrawn on release
        ctx.strokeStyle = cur.c; ctx.lineWidth = cur.s;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(x, y); ctx.stroke();
        cur.p.push(x, y);
      }
    });
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      if (this.erasing && !erased) this.history.pop(); // nothing erased: no undo step
      cur = null;
      this._redraw();
      this._updateButtons();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }
}
