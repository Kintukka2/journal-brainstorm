// Hand-drawn sketches for journal pages, rendered with rough.js into SVG.
import rough from '../vendor/rough.esm.js';
import { keywords, moodArc, numbersIn, steps, ideaBranches, short } from './nlp.js';
import { fmtShort } from './util.js';

const NS = 'http://www.w3.org/2000/svg';

export const VISUAL_LABELS = {
  mindmap: 'Idea map',
  bars: 'Weighting',
  keywords: 'Keywords',
  mood: 'Mood arc',
  flow: 'Steps',
  timeline: 'Timeline',
};

/** Build every sketch that makes sense for this text, best first. */
export function candidates(entry) {
  const text = entry.body || '';
  const out = [];
  const st = steps(text);
  if (st.length >= 3) out.push({ type: 'flow', data: { steps: st } });
  const branches = ideaBranches(text);
  if (branches.length >= 3) out.push({ type: 'mindmap', data: { center: short(entry.title || 'Idea', 3), branches } });
  const dated = (entry.todos || []).filter((t) => t.due);
  if (dated.length >= 2) out.push({ type: 'timeline', data: { items: dated.map((t) => ({ label: t.text, due: t.due })) } });
  const nums = numbersIn(text);
  if (nums.length >= 2) out.push({ type: 'bars', data: { items: nums } });
  const arc = moodArc(text);
  if (arc.length >= 4 && arc.some((p) => p.v !== 0)) out.push({ type: 'mood', data: { points: arc.map((p) => p.v) } });
  const kw = keywords(text, 6).filter((k) => k.count > 0);
  if (kw.length >= 3) out.push({ type: 'keywords', data: { items: kw.map((k) => ({ label: k.word, value: k.count })) } });
  // AI-provided sketch goes first if present
  if (entry.aiVisual && entry.aiVisual.type && entry.aiVisual.type !== 'none') {
    const v = normalizeAI(entry.aiVisual);
    if (v) out.unshift({ ...v, ai: true });
  }
  const seen = new Set();
  return out.filter((v) => (seen.has(v.type + (v.ai ? 'ai' : '')) ? false : seen.add(v.type + (v.ai ? 'ai' : ''))));
}

function normalizeAI(v) {
  const items = v.items || [];
  switch (v.type) {
    case 'mindmap': return { type: 'mindmap', data: { center: v.title || 'Idea', branches: items.map((i) => i.label).slice(0, 6) } };
    case 'bars': return { type: 'bars', data: { items: items.filter((i) => typeof i.value === 'number').map((i) => ({ label: i.label, value: i.value })).slice(0, 7) } };
    case 'flow': return { type: 'flow', data: { steps: items.map((i) => i.label).slice(0, 6) } };
    case 'timeline': return { type: 'timeline', data: { items: items.map((i, k) => ({ label: i.label, due: null, idx: k })) } };
    default: return null;
  }
}

function svgEl(w, h) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('class', 'sketch');
  return svg;
}

function text(svg, x, y, str, { size = 15, anchor = 'middle', weight = 400, fill = 'var(--ink)', cls = '' } = {}) {
  const t = document.createElementNS(NS, 'text');
  t.setAttribute('x', x);
  t.setAttribute('y', y);
  t.setAttribute('text-anchor', anchor);
  t.setAttribute('dominant-baseline', 'middle');
  t.setAttribute('font-size', size);
  t.setAttribute('font-weight', weight);
  t.setAttribute('fill', fill);
  if (cls) t.setAttribute('class', cls);
  t.textContent = str;
  svg.appendChild(t);
  return t;
}

function wrap(str, max) {
  const ws = String(str).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of ws) {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function seedFrom(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 2 ** 31) || 1; }

export function render(visual, { seed = 1, mini = false } = {}) {
  const w = 320, h = visual.type === 'flow' ? 70 + 0 : 200;
  const H = visual.type === 'flow' ? Math.max(120, Math.ceil(visual.data.steps.length / 3) * 78 + 20) : visual.type === 'timeline' ? 140 : visual.type === 'mood' ? 150 : h;
  const svg = svgEl(w, H);
  const rc = rough.svg(svg);
  const ink = 'var(--ink)';
  const accent = 'var(--accent)';
  const wash = 'var(--wash)';
  const o = { seed: seed || seedFrom(JSON.stringify(visual.data)), roughness: 1.3, bowing: 1.2, stroke: ink, strokeWidth: 1.1 };
  const add = (n) => svg.appendChild(n);

  if (visual.type === 'mindmap') {
    const { center } = visual.data;
    const branches = visual.data.branches.filter((b) => b.toLowerCase().replace('…', '') !== String(center).toLowerCase());
    const cx = w / 2, cy = H / 2;
    const n = branches.length;
    branches.forEach((b, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + 0.25;
      const rx = 118, ry = 70;
      const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
      const mx = cx + Math.cos(a) * rx * 0.5 + Math.sin(a) * 10, my = cy + Math.sin(a) * ry * 0.5 - Math.cos(a) * 10;
      add(rc.curve([[cx, cy], [mx, my], [x, y]], { ...o, strokeWidth: 0.9, roughness: 1 }));
      add(rc.circle(x, y, 6, { ...o, fill: accent, fillStyle: 'solid', stroke: 'none' }));
      const lines = wrap(b, 16);
      const left = Math.cos(a) < -0.2, right = Math.cos(a) > 0.2;
      const tx = x + (left ? -9 : right ? 9 : 0);
      const ty = y + (Math.sin(a) > 0.5 ? 16 : Math.sin(a) < -0.5 ? -16 : 0) - (lines.length - 1) * 7;
      lines.forEach((l, k) => text(svg, tx, ty + k * 14, l, { size: 12.5, anchor: left ? 'end' : right ? 'start' : 'middle' }));
    });
    const cl = wrap(center, 12);
    add(rc.ellipse(cx, cy, 108, 38 + (cl.length - 1) * 14, { ...o, fill: 'var(--paper)', fillStyle: 'solid', stroke: 'none', roughness: 0.4 }));
    add(rc.ellipse(cx, cy, 104, 34 + (cl.length - 1) * 14, { ...o, fill: wash, fillStyle: 'hachure', hachureGap: 5, fillWeight: 0.6, strokeWidth: 1.4 }));
    cl.forEach((l, k) => text(svg, cx, cy - (cl.length - 1) * 7 + k * 15, l, { size: 15, weight: 600 }));
  }

  if (visual.type === 'bars' || visual.type === 'keywords') {
    const items = visual.data.items.slice(0, 6);
    const max = Math.max(...items.map((i) => i.value));
    const top = 14, rowH = (H - top - 10) / items.length;
    items.forEach((it, i) => {
      const y = top + i * rowH;
      const bw = Math.max(8, (it.value / max) * 170);
      text(svg, 104, y + rowH / 2, it.label.length > 15 ? it.label.slice(0, 14) + '…' : it.label, { size: 13, anchor: 'end' });
      add(rc.rectangle(114, y + rowH * 0.2, bw, rowH * 0.6, { ...o, fill: i === 0 ? accent : wash, fillStyle: i === 0 ? 'cross-hatch' : 'hachure', hachureGap: 4.5, fillWeight: 0.7, hachureAngle: -41 + i * 9 }));
      text(svg, 120 + bw, y + rowH / 2, (visual.type === 'keywords' ? '×' : '') + fmtNum(it.value), { size: 12, anchor: 'start', fill: 'var(--ink-soft)' });
    });
    add(rc.line(112, top - 2, 112, H - 8, { ...o, strokeWidth: 1 }));
  }

  if (visual.type === 'mood') {
    const pts = visual.data.points;
    const padX = 22, mid = H / 2, amp = (H - 40) / 6;
    const step = (w - padX * 2) / Math.max(1, pts.length - 1);
    const xy = pts.map((v, i) => [padX + i * step, mid - v * amp]);
    add(rc.line(padX - 6, mid, w - padX + 6, mid, { ...o, strokeWidth: 0.6, roughness: 0.6, strokeLineDash: [4, 5] }));
    add(rc.curve(xy, { ...o, stroke: accent, strokeWidth: 2.1, roughness: 0.9 }));
    xy.forEach(([x, y], i) => add(rc.circle(x, y, 5, { ...o, fill: pts[i] >= 0 ? accent : ink, fillStyle: 'solid', stroke: 'none' })));
    text(svg, 8, 12, 'lighter', { size: 11, anchor: 'start', fill: 'var(--ink-soft)' });
    text(svg, 8, H - 10, 'heavier', { size: 11, anchor: 'start', fill: 'var(--ink-soft)' });
    text(svg, w - 8, H - 10, 'start → end of entry', { size: 11, anchor: 'end', fill: 'var(--ink-soft)' });
  }

  if (visual.type === 'flow') {
    const st = visual.data.steps;
    const perRow = 3, bw = 86, bh = 46, gapX = (w - perRow * bw) / (perRow + 1);
    st.forEach((s, i) => {
      const row = Math.floor(i / perRow), col = row % 2 === 0 ? i % perRow : perRow - 1 - (i % perRow);
      const x = gapX + col * (bw + gapX), y = 14 + row * 78;
      add(rc.rectangle(x, y, bw, bh, { ...o, fill: wash, fillStyle: 'hachure', hachureGap: i === 0 ? 4 : 7, fillWeight: 0.5, stroke: i === 0 ? accent : ink, strokeWidth: i === 0 ? 1.8 : 1.1 }));
      const lines = wrap(s, 12);
      lines.forEach((l, k) => text(svg, x + bw / 2, y + bh / 2 - (lines.length - 1) * 7 + k * 14, l, { size: 12 }));
      text(svg, x + 7, y - 2, String(i + 1), { size: 11, anchor: 'start', fill: 'var(--accent)', weight: 600 });
      if (i < st.length - 1) {
        const nRow = Math.floor((i + 1) / perRow);
        if (nRow === row) {
          const dir = row % 2 === 0 ? 1 : -1;
          const x1 = dir > 0 ? x + bw + 4 : x - 4, x2 = dir > 0 ? x + bw + gapX - 4 : x - gapX + 4;
          add(rc.line(x1, y + bh / 2, x2, y + bh / 2, o));
          add(rc.linearPath([[x2 - 6 * dir, y + bh / 2 - 5], [x2, y + bh / 2], [x2 - 6 * dir, y + bh / 2 + 5]], o));
        } else {
          add(rc.line(x + bw / 2, y + bh + 4, x + bw / 2, y + 74, o));
          add(rc.linearPath([[x + bw / 2 - 5, y + 68], [x + bw / 2, y + 74], [x + bw / 2 + 5, y + 68]], o));
        }
      }
    });
  }

  if (visual.type === 'timeline') {
    const items = visual.data.items.slice(0, 5);
    const y = 62, x0 = 22, x1 = w - 22;
    add(rc.line(x0, y, x1, y, { ...o, strokeWidth: 1.4 }));
    items.forEach((it, i) => {
      const x = x0 + (items.length === 1 ? 0.5 : i / (items.length - 1)) * (x1 - x0);
      add(rc.circle(x, y, 11, { ...o, fill: i === 0 ? accent : wash, fillStyle: 'solid' }));
      text(svg, x, y - 22, it.due ? fmtShort(it.due) : `#${i + 1}`, { size: 12, weight: 600, fill: 'var(--accent)' });
      wrap(it.label, 13).forEach((l, k) => text(svg, x, y + 24 + k * 14, l, { size: 12 }));
    });
  }

  if (mini) svg.classList.add('mini');
  return svg;
}

const fmtNum = (v) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : String(Math.round(v * 10) / 10));
