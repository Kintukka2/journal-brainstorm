// Page sketches: hand-drawn (rough.js) and self-drawing. Chosen by what the entry is actually about.
import rough from '../vendor/rough.esm.js';
import { enumeration, transformation, timeline, people, pullQuote, moodArc, numbersIn, steps, splitSentences, short } from './nlp.js';
import { fmtRelativeDue, esc } from './util.js';

const NS = 'http://www.w3.org/2000/svg';

export const VISUAL_LABELS = {
  scene: 'Illustration',
  quote: 'Pull quote',
  web: 'Concept web',
  shift: 'Before → after',
  timeline: 'Timeline',
  people: 'Who’s in it',
  flow: 'Steps',
  bars: 'By the numbers',
  mood: 'Mood arc',
};

export const CAPTIONS = {
  scene: 'in the margin',
  quote: 'worth remembering',
  web: 'all the pieces',
  shift: 'where this is going',
  timeline: 'what happens when',
  people: 'who’s involved',
  flow: 'the steps',
  bars: 'by the numbers',
  mood: 'how the entry moved',
};

// ---------------------------------------------------------------- doodles (0–100 space)
const D = {
  bulb: { anim: 'glow', parts: [{ d: 'M50 16 C33 16 23 29 25 43 C27 55 37 59 39 68 L61 68 C63 59 73 55 75 43 C77 29 67 16 50 16 Z' }, { d: 'M40 76 L60 76 M42 83 L58 83 M46 90 L54 90' }, { d: 'M44 68 L44 50 Q50 44 56 50 L56 68', thin: 1 }], rays: 'M50 2 L50 8 M16 14 L21 19 M84 14 L79 19 M5 42 L11 42 M89 42 L95 42' },
  dumbbell: { anim: 'lift', parts: [{ d: 'M24 50 L76 50' }, { r: [12, 36, 10, 28] }, { r: [24, 30, 8, 40] }, { r: [68, 30, 8, 40] }, { r: [78, 36, 10, 28] }] },
  heart: { anim: 'beat', parts: [{ d: 'M50 84 C22 66 10 48 18 33 C26 19 44 21 50 35 C56 21 74 19 82 33 C90 48 78 66 50 84 Z', fill: 1 }] },
  pulse: { anim: 'none', parts: [{ d: 'M2 54 L28 54 L35 40 L44 70 L52 32 L59 54 L98 54', accent: 1 }] },
  laptop: { anim: 'type', parts: [{ r: [20, 24, 60, 42] }, { d: 'M10 66 L90 66 L84 77 L16 77 Z' }, { d: 'M28 34 L56 34 M28 42 L70 42 M28 50 L48 50', thin: 1, cls: 'typing' }] },
  phone: { anim: 'none', parts: [{ d: 'M35 8 L65 8 Q72 8 72 15 L72 85 Q72 92 65 92 L35 92 Q28 92 28 85 L28 15 Q28 8 35 8 Z' }, { d: 'M44 84 L56 84 M34 18 L66 18 L66 76 L34 76', thin: 1 }, { d: 'M40 58 L46 48 L52 54 L60 38', accent: 1 }] },
  gear: { anim: 'spin', parts: [{ c: [50, 50, 46] }, { c: [50, 50, 18] }, { d: 'M50 12 L50 24 M50 76 L50 88 M12 50 L24 50 M76 50 L88 50 M23 23 L31 31 M69 69 L77 77 M77 23 L69 31 M23 77 L31 69' }] },
  broom: { anim: 'sweep', parts: [{ d: 'M74 6 L46 56' }, { d: 'M34 52 L58 64 L52 92 L16 84 Z', fill: 1 }, { d: 'M28 70 L24 86 M36 72 L33 89 M44 75 L42 91', thin: 1 }] },
  sparkle: { anim: 'twinkle', parts: [{ d: 'M50 14 C52 38 62 48 86 50 C62 52 52 62 50 86 C48 62 38 52 14 50 C38 48 48 38 50 14 Z', accent: 1, fill: 1 }] },
  people: { anim: 'bob', parts: [{ c: [33, 30, 20] }, { d: 'M14 82 C14 56 52 56 52 82' }, { c: [68, 36, 17] }, { d: 'M52 84 C52 64 84 64 84 84' }] },
  house: { anim: 'none', parts: [{ d: 'M12 50 L50 16 L88 50' }, { d: 'M22 42 L22 88 L78 88 L78 42' }, { r: [42, 62, 16, 26], accent: 1 }, { d: 'M66 30 L66 16 L74 16 L74 37', thin: 1 }] },
  moon: { anim: 'float', parts: [{ d: 'M60 12 C38 16 26 36 30 56 C34 78 58 90 80 80 C60 78 46 62 46 44 C46 30 52 18 60 12 Z', fill: 1 }] },
  sun: { anim: 'spin', parts: [{ c: [50, 50, 40], fill: 1 }, { d: 'M50 4 L50 18 M50 82 L50 96 M4 50 L18 50 M82 50 L96 50 M17 17 L27 27 M73 73 L83 83 M83 17 L73 27 M17 83 L27 73' }] },
  cup: { anim: 'steam', parts: [{ d: 'M22 42 L70 42 L66 82 Q64 88 58 88 L34 88 Q28 88 26 82 Z', fill: 1 }, { d: 'M70 52 C84 52 84 72 67 72' }, { d: 'M38 32 C32 26 44 20 38 10 M52 32 C46 26 58 20 52 10', thin: 1, cls: 'steam' }] },
  plane: { anim: 'fly', parts: [{ d: 'M8 58 L92 28 L62 82 L50 62 Z' }, { d: 'M50 62 L92 28', thin: 1 }] },
  book: { anim: 'none', parts: [{ d: 'M50 24 C40 17 22 17 10 22 L10 82 C22 77 40 77 50 84 C60 77 78 77 90 82 L90 22 C78 17 60 17 50 24 Z' }, { d: 'M50 24 L50 84' }, { d: 'M18 34 L40 32 M18 44 L40 42 M60 32 L82 34 M60 42 L82 44', thin: 1 }] },
  coins: { anim: 'none', parts: [{ e: [40, 76, 56, 18] }, { e: [40, 64, 56, 18] }, { e: [40, 52, 56, 18], fill: 1 }, { c: [70, 32, 34], accent: 1 }, { d: 'M70 22 L70 42 M64 26 Q70 22 76 26', thin: 1 }] },
  bowl: { anim: 'steam', parts: [{ d: 'M12 50 L88 50 C86 74 70 86 50 86 C30 86 14 74 12 50 Z', fill: 1 }, { d: 'M36 40 C30 32 42 26 36 16 M54 40 C48 32 60 26 54 16', thin: 1, cls: 'steam' }] },
  note: { anim: 'bob', parts: [{ d: 'M38 74 L38 20 L80 12 L80 64' }, { e: [28, 76, 22, 16], fill: 1 }, { e: [70, 66, 22, 16], fill: 1 }, { d: 'M38 30 L80 22', thin: 1 }] },
  mountain: { anim: 'none', parts: [{ d: 'M4 88 L36 34 L52 58 L66 40 L96 88 Z', fill: 1 }, { d: 'M36 34 L36 12 L54 18 L36 24', accent: 1 }] },
  rocket: { anim: 'launch', parts: [{ d: 'M50 6 C66 20 68 44 62 66 L38 66 C32 44 34 20 50 6 Z', fill: 1 }, { c: [50, 34, 12] }, { d: 'M38 54 L24 72 L38 70 M62 54 L76 72 L62 70' }, { d: 'M44 72 L50 92 L56 72', accent: 1, cls: 'flame' }] },
  calendar: { anim: 'none', parts: [{ r: [12, 20, 76, 68] }, { d: 'M12 36 L88 36 M30 12 L30 26 M70 12 L70 26' }, { d: 'M26 50 L34 50 M46 50 L54 50 M66 50 L74 50 M26 66 L34 66 M46 66 L54 66', thin: 1 }, { c: [70, 66, 14], accent: 1 }] },
  pencil: { anim: 'write', parts: [{ d: 'M20 80 L26 62 L70 18 L82 30 L38 74 Z', fill: 1 }, { d: 'M26 62 L38 74 M64 24 L76 36', thin: 1 }, { d: 'M8 92 C20 86 30 94 42 88', accent: 1 }] },
  refresh: { anim: 'spin', parts: [{ d: 'M80 40 C74 20 50 12 30 24' }, { d: 'M80 40 L84 22 M80 40 L62 36' }, { d: 'M20 60 C26 80 50 88 70 76', accent: 1 }, { d: 'M20 60 L16 78 M20 60 L38 64', accent: 1 }] },
  bubble: { anim: 'bob', parts: [{ d: 'M12 18 L88 18 L88 64 L44 64 L26 82 L28 64 L12 64 Z' }, { d: 'M26 34 L72 34 M26 46 L58 46', thin: 1 }] },
  target: { anim: 'none', parts: [{ c: [46, 54, 76] }, { c: [46, 54, 46] }, { c: [46, 54, 16], fill: 1, accent: 1 }, { d: 'M46 54 L88 12 M80 10 L88 12 L86 20', accent: 1 }] },
  leaf: { anim: 'sway', parts: [{ d: 'M50 92 L50 46' }, { d: 'M50 62 C34 62 24 50 24 34 C40 34 50 46 50 62 Z', fill: 1 }, { d: 'M50 52 C66 52 76 40 76 24 C60 24 50 36 50 52 Z', fill: 1 }, { d: 'M32 92 L68 92' }] },
  stars: { anim: 'twinkle', parts: [{ d: 'M30 20 L33 30 L43 33 L33 36 L30 46 L27 36 L17 33 L27 30 Z', fill: 1, accent: 1 }, { d: 'M70 50 L72 57 L79 59 L72 61 L70 68 L68 61 L61 59 L68 57 Z', fill: 1 }, { d: 'M40 74 L41 78 L45 79 L41 80 L40 84 L39 80 L35 79 L39 78 Z', fill: 1 }] },
};
export const DOODLE_NAMES = Object.keys(D);

const TOPICS = [
  [/\b(workout|gym|fitness|exercis\w*|lift\w*|cardio|muscle|squat|bench|reps?|run|running|marathon)\b/i, 'dumbbell', ['pulse']],
  [/\b(health|biomarker|blood|doctor|body|diet|protein|nutrition|heart rate|wellness)\b/i, 'heart', ['pulse']],
  [/\b(apps?|software|code|coding|website|claude|ai|platform|dashboard|hub|tool|startup|product|feature|ui|ux)\b/i, 'laptop', ['gear', 'sparkle']],
  [/\b(phone|mobile|android|pixel|device|tracking|integration)\b/i, 'phone', ['sparkle']],
  [/\b(clean\w*|tidy\w*|room|laundry|chores?|organi[sz]\w*|declutter|vacuum)\b/i, 'broom', ['sparkle', 'sparkle']],
  [/\b(friends?|hang ?out|hangout|party|catch up|mates|dinner with|meet up)\b/i, 'people', ['bubble']],
  [/\b(sleep|slept|tired|night|bed|dream\w*|insomnia)\b/i, 'moon', ['stars']],
  [/\b(morning|sunny|beach|outside|walk|sunshine|summer)\b/i, 'sun', ['leaf']],
  [/\b(coffee|cafe|caf[eé]|tea|latte|espresso)\b/i, 'cup', ['sparkle']],
  [/\b(travel|trip|flight|holiday|vacation|airport|abroad)\b/i, 'plane', ['sun']],
  [/\b(read|reading|book|study|studying|learn\w*|course|exam|training)\b/i, 'book', ['pencil']],
  [/\b(money|budget|save|saving|invest\w*|pay|salary|price|cost|\$\d)\b/i, 'coins', ['sparkle']],
  [/\b(cook\w*|food|eat|lunch|dinner|recipe|meal|breakfast)\b/i, 'bowl', ['sparkle']],
  [/\b(music|song|guitar|piano|concert|playlist|album)\b/i, 'note', ['stars']],
  [/\b(launch|ship|release|startup|go live)\b/i, 'rocket', ['stars']],
  [/\b(goals?|ambition|future|year|resolution|climb|hike)\b/i, 'mountain', ['target']],
  [/\b(update|overhaul|redesign|revamp|refactor|rebuild|improv\w*|upgrade|rework)\b/i, 'refresh', ['sparkle']],
  [/\b(call|talk|chat|text|email|message|conversation)\b/i, 'bubble', ['people']],
  [/\b(love|grateful|thankful|family|partner|kind)\b/i, 'heart', ['sparkle']],
  [/\b(schedule|appointment|deadline|meeting|calendar|booked?)\b/i, 'calendar', ['pencil']],
  [/\b(home|house|apartment|flat|garden|moving)\b/i, 'house', ['leaf']],
  [/\b(grow\w*|plant|garden|progress|habit)\b/i, 'leaf', ['sun']],
  [/\b(idea|what if|imagine|brainstorm|concept|invent)\b/i, 'bulb', ['sparkle']],
  [/\b(write|writing|journal|blog|notes?|draft)\b/i, 'pencil', ['book']],
];

export function topicsFor(text, createdAt = Date.now()) {
  const hits = [];
  for (const [re, main, acc] of TOPICS) {
    const n = (text.match(new RegExp(re.source, 'gi')) || []).length;
    if (n) hits.push({ main, acc, n });
  }
  hits.sort((a, b) => b.n - a.n);
  const names = [];
  for (const h of hits) { if (!names.includes(h.main)) names.push(h.main); }
  if (!names.length) { const hr = new Date(createdAt).getHours(); names.push(hr >= 19 || hr < 5 ? 'moon' : 'pencil'); }
  const accents = [...(hits[0]?.acc || ['sparkle'])];
  for (const n of names.slice(1)) if (accents.length < 2 && !accents.includes(n)) accents.unshift(n);
  return { main: names[0], accents: accents.slice(0, 2) };
}

// ---------------------------------------------------------------- choosing
/** Every sketch that fits this entry, best first. */
export function candidates(entry) {
  const text = entry.body || '';
  const title = entry.title || '';
  const out = [];
  const words = (text.match(/\S+/g) || []).length;

  if (entry.aiVisual && entry.aiVisual.type && entry.aiVisual.type !== 'none') {
    const v = fromAI(entry.aiVisual, entry);
    if (v) out.push({ ...v, ai: true, score: 100 });
  }
  const st = steps(text);
  if (st.length >= 3) out.push({ type: 'flow', data: { steps: st }, score: 92 });
  const en = enumeration(text, title);
  if (en) out.push({ type: 'web', data: { center: en.center, branches: en.items }, score: 90 });
  const sh = transformation(text);
  if (sh) out.push({ type: 'shift', data: sh, score: 86 });
  const tl = timeline(text, entry.todos || []);
  const ppl = people(text);
  const capNames = (s) => ppl.reduce((acc, n) => acc.replace(new RegExp('\\b' + n + '\\b', 'ig'), n), s);
  tl.forEach((t) => (t.label = capNames(t.label)));
  if (tl.length >= 2) out.push({ type: 'timeline', data: { items: tl.map((t) => ({ label: t.label, when: t.when, word: t.word })) }, score: 84 });
  const nums = numbersIn(text);
  if (nums.length >= 2) out.push({ type: 'bars', data: { items: nums }, score: 72 });
  if (ppl.length) out.push({ type: 'people', data: { names: ppl }, score: 66 + ppl.length });
  const tp = topicsFor(text + ' ' + title, entry.createdAt);
  out.push({ type: 'scene', data: { ...tp, caption: short(title || text, 5) }, score: 64 });
  const arc = moodArc(text);
  const felt = arc.filter((p) => p.v !== 0).length;
  if (arc.length >= 4 && felt >= 2 && new Set(arc.map((p) => Math.sign(p.v))).size > 1) out.push({ type: 'mood', data: { points: arc.map((p) => p.v) }, score: 58 });
  const q = pullQuote(text);
  if (q && words >= 12 && splitSentences(text).length >= 2) out.push({ type: 'quote', data: { text: q }, score: 50 });

  const seen = new Set();
  return out
    .sort((a, b) => b.score - a.score)
    .filter((v) => { const k = v.type + (v.ai ? '*' : ''); return seen.has(k) ? false : seen.add(k); })
    .slice(0, 5);
}

function fromAI(v, entry) {
  const items = (v.items || []).filter((i) => i && i.label);
  const icons = (v.icons || []).filter((n) => D[n]);
  switch (v.type) {
    case 'scene': return { type: 'scene', data: { main: icons[0] || topicsFor(entry.body).main, accents: icons.slice(1, 3), caption: v.caption || v.title || '' } };
    case 'quote': return v.caption ? { type: 'quote', data: { text: v.caption } } : null;
    case 'web': return items.length >= 3 ? { type: 'web', data: { center: v.title || 'Idea', branches: items.map((i) => i.label).slice(0, 6) } } : null;
    case 'shift': return items.length >= 2 ? { type: 'shift', data: { from: items[0].label, to: items[1].label, via: v.caption || '' } } : null;
    case 'timeline': return items.length >= 2 ? { type: 'timeline', data: { items: items.slice(0, 5).map((i) => ({ label: i.label, word: i.when || '', when: null })) } } : null;
    case 'people': return items.length ? { type: 'people', data: { names: items.map((i) => i.label).slice(0, 4) } } : null;
    case 'flow': return items.length >= 3 ? { type: 'flow', data: { steps: items.map((i) => i.label).slice(0, 6) } } : null;
    case 'bars': { const b = items.filter((i) => typeof i.value === 'number'); return b.length >= 2 ? { type: 'bars', data: { items: b.slice(0, 6).map((i) => ({ label: i.label, value: i.value })) } } : null; }
    default: return null;
  }
}

// ---------------------------------------------------------------- drawing helpers
function svgEl(w, h) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('class', 'sketch');
  return svg;
}
function g(parent, attrs = {}) {
  const el = document.createElementNS(NS, 'g');
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  parent.appendChild(el);
  return el;
}
function text(parent, x, y, str, { size = 15, anchor = 'middle', weight = 400, fill = 'var(--ink)', cls = '' } = {}) {
  const t = document.createElementNS(NS, 'text');
  t.setAttribute('x', x); t.setAttribute('y', y);
  t.setAttribute('text-anchor', anchor);
  t.setAttribute('dominant-baseline', 'middle');
  t.setAttribute('font-size', size);
  t.setAttribute('font-weight', weight);
  t.setAttribute('fill', fill);
  t.setAttribute('class', 'ink-text ' + cls);
  t.textContent = str;
  parent.appendChild(t);
  return t;
}
function wrap(str, max, lines = 2) {
  const out = []; let cur = '';
  for (const w of String(str).split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > max && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/…?$/, '…'); }
  return out;
}
/** Make every stroke in a node draw itself in, starting after `delay` seconds. */
function ink(node, delay = 0, dur = 0.9) {
  node.querySelectorAll('path').forEach((p) => {
    if (p.getAttribute('stroke') === 'none') { p.classList.add('ink-fill'); p.style.setProperty('--d', delay + dur * 0.6 + 's'); return; }
    p.setAttribute('pathLength', '1');
    p.classList.add('ink-path');
    p.style.setProperty('--d', delay + 's');
    p.style.setProperty('--t', dur + 's');
  });
  return node;
}
function seedFrom(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 2 ** 31) || 1; }

function doodle(rc, parent, name, x, y, size, o, delay = 0) {
  const def = D[name] || D.sparkle;
  const s = size / 100;
  const wrapG = g(parent, { transform: `translate(${x - size / 2} ${y - size / 2})` });
  const anim = g(wrapG, { class: 'anim anim-' + def.anim, style: `--size:${size}px` });
  const inner = g(anim, { transform: `scale(${s})` });
  const sw = (o.strokeWidth || 1.2) / s;
  const base = { ...o, strokeWidth: sw, roughness: 1.1, bowing: 1 };
  for (const p of def.parts) {
    const stroke = p.accent ? 'var(--accent)' : o.stroke;
    const opt = { ...base, stroke, strokeWidth: p.thin ? sw * 0.7 : sw };
    if (p.fill) Object.assign(opt, { fill: p.accent ? 'var(--accent)' : 'var(--wash)', fillStyle: 'hachure', hachureGap: 7, fillWeight: sw * 0.55, hachureAngle: -40 });
    let node;
    if (p.d) node = rc.path(p.d, opt);
    else if (p.c) node = rc.circle(p.c[0], p.c[1], p.c[2], opt);
    else if (p.e) node = rc.ellipse(p.e[0], p.e[1], p.e[2], p.e[3], opt);
    else if (p.r) node = rc.rectangle(p.r[0], p.r[1], p.r[2], p.r[3], opt);
    if (p.cls) node.classList.add(p.cls);
    inner.appendChild(node);
  }
  if (def.rays) { const r = rc.path(def.rays, { ...base, stroke: 'var(--accent)', strokeWidth: sw * 0.8 }); r.classList.add('rays'); inner.appendChild(r); }
  ink(inner, delay);
  return wrapG;
}

// ---------------------------------------------------------------- render
export function render(visual, { seed = 1, mini = false } = {}) {
  let v = visual;
  if (!v || v.type === 'keywords') return null; // retired sketch type
  if (v.type === 'mindmap') v = { type: 'web', data: v.data };
  if (v.type === 'quote') {
    const div = document.createElement('div');
    div.className = 'quote-card' + (mini ? ' mini' : '');
    div.innerHTML = `<span class="qc-tape"></span><p>${esc(v.data.text)}</p>`;
    return div;
  }
  const W = 320;
  const H = { scene: 190, web: 210, shift: 150, timeline: 150, people: 170, mood: 150, flow: Math.max(124, Math.ceil((v.data.steps?.length || 3) / 3) * 80 + 14), bars: 40 + (v.data.items?.length || 3) * 28 }[v.type] || 190;
  const svg = svgEl(W, H);
  if (mini) svg.classList.add('mini');
  const rc = rough.svg(svg);
  const o = { seed: seed || seedFrom(JSON.stringify(v.data)), roughness: 1.2, bowing: 1.1, stroke: 'var(--ink)', strokeWidth: 1.2 };
  const R = renderers[v.type];
  if (R) R(svg, rc, v.data, o, W, H);
  return svg;
}

const renderers = {
  scene(svg, rc, d, o, W, H) {
    const cy = d.caption ? 82 : 95;
    const acc = d.accents || [];
    if (acc[0]) doodle(rc, svg, acc[0], 62, cy + 22, 54, { ...o, strokeWidth: 1.1 }, 0.9);
    if (acc[1]) doodle(rc, svg, acc[1], 258, cy - 18, 48, { ...o, strokeWidth: 1.1 }, 1.1);
    doodle(rc, svg, d.main, W / 2, cy, 124, { ...o, strokeWidth: 1.7 }, 0);
    // a few margin sparks
    [[96, 26, 12], [232, 122, 10], [40, 40, 8]].forEach(([x, y, s], i) => doodle(rc, svg, 'sparkle', x, y, s, { ...o, strokeWidth: 0.8 }, 1.4 + i * 0.15));
    if (d.caption) {
      const t = text(svg, W / 2, H - 16, d.caption, { size: 17 });
      t.classList.add('caption-in');
      const under = rc.curve([[W / 2 - 70, H - 4], [W / 2, H - 7], [W / 2 + 70, H - 3]], { ...o, stroke: 'var(--accent)', strokeWidth: 1.2, roughness: 0.8 });
      svg.appendChild(ink(under, 1.6, 0.6));
    }
  },

  web(svg, rc, d, o, W, H) {
    const cx = W / 2, cy = H / 2;
    const br = d.branches.slice(0, 6);
    const n = br.length;
    const centerLines = wrap(d.center, 14);
    br.forEach((b, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + (n % 2 ? 0 : Math.PI / n);
      const x = cx + Math.cos(a) * 96, y = cy + Math.sin(a) * 70;
      const mx = cx + Math.cos(a) * 58 + Math.sin(a) * 10, my = cy + Math.sin(a) * 40 - Math.cos(a) * 10;
      svg.appendChild(ink(rc.curve([[cx + Math.cos(a) * 50, cy + Math.sin(a) * 20], [mx, my], [x, y]], { ...o, strokeWidth: 1 }), 0.5 + i * 0.12, 0.5));
      svg.appendChild(ink(rc.circle(x, y, 7, { ...o, fill: 'var(--accent)', fillStyle: 'solid', stroke: 'none' }), 0.9 + i * 0.12));
      const left = Math.cos(a) < -0.25, right = Math.cos(a) > 0.25;
      const avail = left ? x - 14 : right ? W - x - 14 : 150;
      const lines = wrap(b, Math.max(7, Math.floor(avail / 7)), 3);
      const tx = x + (left ? -9 : right ? 9 : 0);
      const ty = y + (Math.sin(a) > 0.6 ? 17 : Math.sin(a) < -0.6 ? -17 - (lines.length - 1) * 14 : -(lines.length - 1) * 7);
      lines.forEach((l, k) => text(svg, tx, ty + k * 14, l, { size: 13.5, anchor: left ? 'end' : right ? 'start' : 'middle', cls: 'pop' }).style.setProperty('--d', 1 + i * 0.12 + 's'));
    });
    const h = 36 + (centerLines.length - 1) * 15;
    svg.appendChild(rc.ellipse(cx, cy, 116, h + 6, { ...o, fill: 'var(--paper)', fillStyle: 'solid', stroke: 'none', roughness: 0.3 }));
    svg.appendChild(ink(rc.ellipse(cx, cy, 110, h, { ...o, fill: 'var(--wash)', fillStyle: 'hachure', hachureGap: 5, fillWeight: 0.6, strokeWidth: 1.6 }), 0));
    centerLines.forEach((l, k) => text(svg, cx, cy - (centerLines.length - 1) * 7.5 + k * 15, l, { size: 16, weight: 600 }));
  },

  shift(svg, rc, d, o, W, H) {
    const bw = 104, bh = 58, y = 58;
    const L = 16, Rx = W - 16 - bw;
    text(svg, L + 4, y - 14, 'now', { size: 13, anchor: 'start', fill: 'var(--ink-soft)' });
    text(svg, Rx + 4, y - 14, 'next', { size: 13, anchor: 'start', fill: 'var(--accent)' });
    svg.appendChild(ink(rc.rectangle(L, y, bw, bh, { ...o, fill: 'var(--wash)', fillStyle: 'hachure', hachureGap: 7, fillWeight: 0.5 }), 0));
    wrap(d.from, 12).forEach((l, k, a) => text(svg, L + bw / 2, y + bh / 2 - (a.length - 1) * 8 + k * 16, l, { size: 15 }));
    svg.appendChild(ink(rc.rectangle(Rx, y, bw, bh, { ...o, stroke: 'var(--accent)', strokeWidth: 2, fill: 'var(--accent)', fillStyle: 'cross-hatch', hachureGap: 9, fillWeight: 0.4 }), 1.1));
    wrap(d.to, 12).forEach((l, k, a) => text(svg, Rx + bw / 2, y + bh / 2 - (a.length - 1) * 8 + k * 16, l, { size: 15, weight: 600, cls: 'pop' }).style.setProperty('--d', '1.4s'));
    const ax1 = L + bw + 8, ax2 = Rx - 10, ay = y + bh / 2;
    const arrow = rc.curve([[ax1, ay], [(ax1 + ax2) / 2, ay - 22], [ax2, ay]], { ...o, strokeWidth: 1.6 });
    svg.appendChild(ink(arrow, 0.6, 0.6));
    svg.appendChild(ink(rc.linearPath([[ax2 - 9, ay - 8], [ax2, ay], [ax2 - 11, ay + 5]], { ...o, strokeWidth: 1.6 }), 1.1, 0.2));
    const flow = document.createElementNS(NS, 'path');
    flow.setAttribute('d', `M${ax1} ${ay} Q${(ax1 + ax2) / 2} ${ay - 44} ${ax2} ${ay}`);
    flow.setAttribute('class', 'flowline');
    svg.appendChild(flow);
    if (d.via) {
      text(svg, (ax1 + ax2) / 2, ay - 34, 'with ' + d.via.replace(/^with\s+/i, ''), { size: 13.5, fill: 'var(--accent)', cls: 'pop' }).style.setProperty('--d', '1.2s');
      doodle(rc, svg, 'sparkle', (ax1 + ax2) / 2 + 40, ay - 46, 14, { ...o, strokeWidth: 0.8 }, 1.5);
    }
  },

  timeline(svg, rc, d, o, W, H) {
    const items = d.items.slice(0, 5);
    const y = 66, x0 = 44, x1 = W - 52;
    svg.appendChild(ink(rc.line(x0 - 26, y, x1 + 30, y, { ...o, strokeWidth: 1.5 }), 0, 0.8));
    svg.appendChild(ink(rc.linearPath([[x1 + 22, y - 6], [x1 + 30, y], [x1 + 22, y + 6]], { ...o, strokeWidth: 1.5 }), 0.8, 0.2));
    items.forEach((it, i) => {
      const x = items.length === 1 ? W / 2 : x0 + (i / (items.length - 1)) * (x1 - x0);
      const delay = 0.5 + i * 0.25;
      svg.appendChild(ink(rc.circle(x, y, 13, { ...o, fill: i === 0 ? 'var(--accent)' : 'var(--paper)', fillStyle: 'solid', strokeWidth: 1.4 }), delay, 0.4));
      const when = it.when ? fmtRelativeDue(it.when).replace(/ \d.*$/, '') : (it.word || '').replace(/^\w/, (c) => c.toUpperCase());
      text(svg, x, y - 26, when || `#${i + 1}`, { size: 15, weight: 600, fill: 'var(--accent)', cls: 'pop' }).style.setProperty('--d', delay + 's');
      wrap(it.label, items.length > 3 ? 11 : 15, 3).forEach((l, k) => text(svg, x, y + 26 + k * 15, l, { size: 13.5, cls: 'pop' }).style.setProperty('--d', delay + 0.1 + 's'));
    });
  },

  people(svg, rc, d, o, W, H) {
    const names = d.names.slice(0, 4);
    const all = ['you', ...names];
    const n = all.length;
    const gap = Math.min(78, (W - 40) / n);
    const start = W / 2 - ((n - 1) * gap) / 2;
    all.forEach((name, i) => {
      const x = start + i * gap, y = 70;
      const fig = g(svg, { class: 'anim anim-bob', style: `--i:${i}` });
      const me = i === 0;
      fig.appendChild(ink(rc.circle(x, y - 22, 26, { ...o, fill: me ? 'var(--wash)' : 'var(--accent)', fillStyle: 'hachure', hachureGap: 4, fillWeight: 0.6, strokeWidth: 1.4 }), i * 0.2, 0.5));
      fig.appendChild(ink(rc.path(`M${x - 22} ${y + 34} C${x - 22} ${y - 2} ${x + 22} ${y - 2} ${x + 22} ${y + 34}`, { ...o, strokeWidth: 1.4 }), i * 0.2 + 0.2, 0.5));
      text(svg, x, y + 52, name, { size: me ? 14 : 16, weight: me ? 400 : 600, fill: me ? 'var(--ink-soft)' : 'var(--ink)', cls: 'pop' }).style.setProperty('--d', i * 0.2 + 0.4 + 's');
    });
    if (n > 1) {
      const y = 34;
      svg.appendChild(ink(rc.curve([[start, y - 8], [W / 2, y - 26], [start + (n - 1) * gap, y - 8]], { ...o, stroke: 'var(--accent)', strokeWidth: 1, strokeLineDash: undefined }), 1, 0.7));
    }
  },

  flow(svg, rc, d, o, W, H) {
    const st = d.steps;
    const perRow = 3, bw = 88, bh = 48, gapX = (W - perRow * bw) / (perRow + 1);
    st.forEach((s, i) => {
      const row = Math.floor(i / perRow), col = row % 2 === 0 ? i % perRow : perRow - 1 - (i % perRow);
      const x = gapX + col * (bw + gapX), y = 16 + row * 80;
      const delay = i * 0.3;
      svg.appendChild(ink(rc.rectangle(x, y, bw, bh, { ...o, fill: 'var(--wash)', fillStyle: 'hachure', hachureGap: i === 0 ? 4 : 7, fillWeight: 0.5, stroke: i === 0 ? 'var(--accent)' : 'var(--ink)', strokeWidth: i === 0 ? 1.8 : 1.2 }), delay, 0.5));
      wrap(s, 12).forEach((l, k, a) => text(svg, x + bw / 2, y + bh / 2 - (a.length - 1) * 7 + k * 14, l, { size: 13, cls: 'pop' }).style.setProperty('--d', delay + 0.3 + 's'));
      text(svg, x + 6, y - 4, String(i + 1), { size: 13, anchor: 'start', fill: 'var(--accent)', weight: 600 });
      if (i < st.length - 1) {
        const nRow = Math.floor((i + 1) / perRow);
        if (nRow === row) {
          const dir = row % 2 === 0 ? 1 : -1;
          const x1 = dir > 0 ? x + bw + 4 : x - 4, x2 = dir > 0 ? x + bw + gapX - 4 : x - gapX + 4;
          svg.appendChild(ink(rc.line(x1, y + bh / 2, x2, y + bh / 2, o), delay + 0.4, 0.2));
          svg.appendChild(ink(rc.linearPath([[x2 - 6 * dir, y + bh / 2 - 5], [x2, y + bh / 2], [x2 - 6 * dir, y + bh / 2 + 5]], o), delay + 0.5, 0.1));
        } else {
          svg.appendChild(ink(rc.line(x + bw / 2, y + bh + 4, x + bw / 2, y + 76, o), delay + 0.4, 0.2));
          svg.appendChild(ink(rc.linearPath([[x + bw / 2 - 5, y + 70], [x + bw / 2, y + 76], [x + bw / 2 + 5, y + 70]], o), delay + 0.5, 0.1));
        }
      }
    });
  },

  bars(svg, rc, d, o, W, H) {
    const items = d.items.slice(0, 6);
    const max = Math.max(...items.map((i) => i.value));
    items.forEach((it, i) => {
      const y = 18 + i * 28;
      const bw = Math.max(10, (it.value / max) * 160);
      text(svg, 108, y + 11, it.label.length > 15 ? it.label.slice(0, 14) + '…' : it.label, { size: 13.5, anchor: 'end' });
      svg.appendChild(ink(rc.rectangle(118, y, bw, 22, { ...o, fill: i === 0 ? 'var(--accent)' : 'var(--wash)', fillStyle: 'hachure', hachureGap: 5, fillWeight: 0.7, hachureAngle: -41 + i * 9 }), i * 0.15, 0.5));
      text(svg, 126 + bw, y + 11, fmtNum(it.value), { size: 13, anchor: 'start', fill: 'var(--ink-soft)', cls: 'pop' }).style.setProperty('--d', i * 0.15 + 0.5 + 's');
    });
  },

  mood(svg, rc, d, o, W, H) {
    const pts = d.points;
    const padX = 24, mid = H / 2, amp = (H - 44) / 6;
    const step = (W - padX * 2) / Math.max(1, pts.length - 1);
    const xy = pts.map((v, i) => [padX + i * step, mid - v * amp]);
    svg.appendChild(rc.line(padX - 6, mid, W - padX + 6, mid, { ...o, strokeWidth: 0.6, roughness: 0.6, strokeLineDash: [4, 5] }));
    svg.appendChild(ink(rc.curve(xy, { ...o, stroke: 'var(--accent)', strokeWidth: 2.2, roughness: 0.9 }), 0, 1.4));
    xy.forEach(([x, y], i) => svg.appendChild(ink(rc.circle(x, y, 6, { ...o, fill: pts[i] >= 0 ? 'var(--accent)' : 'var(--ink)', fillStyle: 'solid', stroke: 'none' }), (i / xy.length) * 1.4)));
    text(svg, 8, 12, 'lighter', { size: 12, anchor: 'start', fill: 'var(--ink-soft)' });
    text(svg, 8, H - 10, 'heavier', { size: 12, anchor: 'start', fill: 'var(--ink-soft)' });
  },
};

const fmtNum = (v) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : String(Math.round(v * 10) / 10));
