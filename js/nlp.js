// Local, offline language helpers: cleanup, titles, tags, plans, dates, signals for sketches.

const FILLERS = [
  /\b(um+|uh+|erm+|er|ah+|hmm+|mm+|uh-huh)\b[,.]?\s*/gi,
  /\b(you know|i mean|sort of|kind of like|or whatever|yada,? yada,? yada|blah,? blah,? blah|blah blah)\b[,]?\s*/gi,
  /,\s*like,\s*/gi,
  /^\s*(okay|ok|alright|all right|so|right|well|hey|yeah)[,.]?\s+(?=\w)/i,
];

const SPOKEN_PUNCT = [
  [/\s*\b(new paragraph|next paragraph)\b\s*/gi, '\n\n'],
  [/\s*\b(new line|next line)\b\s*/gi, '\n'],
  [/\s*\b(full stop|period)\b/gi, '.'],
  [/\s*\bcomma\b/gi, ','],
  [/\s*\bquestion mark\b/gi, '?'],
  [/\s*\bexclamation (mark|point)\b/gi, '!'],
  [/\s*\bcolon\b/gi, ':'],
  [/\s*\bdash\b/gi, ' —'],
];

const QUESTION_START = /^(what|why|how|who|where|when|which|could|would|should|can|is|are|do|does|did|will|what if|maybe we)\b/i;

export function splitSentences(text) {
  return (text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“'])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Turn raw dictation (array of spoken segments or a string) into readable prose. */
export function cleanTranscript(input) {
  // Recognisers split at breath pauses, not sentence ends: re-join fragments.
  const segments = [];
  for (const seg of (Array.isArray(input) ? input : [input]).filter(Boolean)) {
    const prev = segments[segments.length - 1];
    const prevWords = prev ? prev.split(/\s+/).length : 0;
    const joins = /^(and|but|or|so|because|to|of|for|with|that|which|who|in|on|at|the|a|an|my|our|your|it|is|was|then|than|like|about|into|from|by|as|draw|make|be|have)\b/i.test(seg.trim());
    if (prev && !/[.!?]$/.test(prev.trim()) && !/\b(new paragraph|full stop|period)$/i.test(prev.trim()) && (prevWords < 9 || joins)) segments[segments.length - 1] = prev.trim() + ' ' + seg.trim();
    else segments.push(seg.trim());
  }
  let sentences = [];
  for (let seg of segments) {
    if (!seg) continue;
    for (const [re, rep] of SPOKEN_PUNCT) seg = seg.replace(re, rep);
    const paras = seg.split(/\n\n/);
    paras.forEach((p, pi) => {
      let s = p;
      for (const re of FILLERS) s = s.replace(re, '');
      s = s
        .replace(/\b(\w+)(\s+\1\b)+/gi, '$1') // stutters: "the the"
        .replace(/\bi\b/g, 'I')
        .replace(/\bi'(m|ll|ve|d)\b/gi, (m, x) => `I'${x.toLowerCase()}`)
        .replace(/\s+([,.!?:])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (!s) return;
      // split long run-ons at "and then"/"so" where the recogniser gives no punctuation
      const parts = /[.!?]/.test(s.slice(0, -1)) ? splitSentences(s) : s.split(/\s+(?=(?:and then|but then|also|anyway|another thing)\b)/i);
      for (let part of parts) {
        part = part.trim().replace(/^(and|but|so)\s+(?=and|but|so)/i, '');
        if (!part) continue;
        part = cap(part);
        if (!/[.!?…:]$/.test(part)) part += QUESTION_START.test(part) ? '?' : '.';
        sentences.push(part);
      }
      if (pi < paras.length - 1) sentences.push('\n\n');
    });
  }
  // group into paragraphs of ~3 sentences unless user asked for breaks
  const out = [];
  let para = [];
  const hasExplicit = sentences.includes('\n\n');
  for (const s of sentences) {
    if (s === '\n\n') { if (para.length) out.push(para.join(' ')); para = []; continue; }
    para.push(s);
    if (!hasExplicit && para.length >= 3 && para.join(' ').length > 220) { out.push(para.join(' ')); para = []; }
  }
  if (para.length) out.push(para.join(' '));
  return out.join('\n\n').trim();
}

/** Light tidy for typed text: keep the writer's voice, fix obvious things. */
export function tidyTyped(text) {
  return (text || '')
    .replace(/\bi\b/g, 'I')
    .replace(/\bi'(m|ll|ve|d)\b/g, "I'$1")
    .replace(/(^|[.!?]\s+|\n\s*)([a-z])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const STOP = new Set(`a about above after again against all am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves
just like really thing things think maybe also get got going go gonna want wanna kind sort lot lots stuff actually basically something anything everything one would could should might much even still yeah okay ok well though thats dont im ive id ill youre theyre cant wont isnt really pretty need make made way time today day week bit sure feel know see said say says use used new good great put take try trying back first last next whatever yada blah hey right now then`.split(/\s+/));

export function words(text) {
  return (text || '').toLowerCase().replace(/[’']/g, "'").match(/[a-z][a-z'-]{1,}/g) || [];
}

export function keywords(text, n = 8) {
  const freq = new Map();
  for (let w of words(text)) {
    w = w.replace(/'s$/, '');
    if (STOP.has(w) || w.length < 3) continue;
    const stem = w.replace(/(ies)$/, 'y').replace(/(?<=[^s])s$/, '');
    freq.set(stem, (freq.get(stem) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(([word, count]) => ({ word, count }));
}

const LEAD = /^(so|okay|ok|alright|hey|well|and|but|basically|honestly|i think|i guess|i feel like|i was thinking|i've been thinking|thinking about|for this thing|idea|about)[,:]?\s+/i;

const INTENT = /^(i|we)\s+(really\s+)?(want|wanna|need|have|would like|'d like|'m going|am going|plan|should|could|gotta|got)\s*(to\s+)?/i;

export function autoTitle(text) {
  const first = splitSentences(text.replace(/\n+/g, ' '))[0] || text;
  let t = first.replace(/[.!?…]+$/, '');
  for (let i = 0; i < 4; i++) t = t.replace(LEAD, '').replace(INTENT, '');
  t = t.split(/[,;:]| — | - | so that | because /)[0].replace(/\s+(today|tonight|tomorrow)$/i, '');
  let ws = t.split(/\s+/).filter(Boolean);
  if (ws.length > 7) {
    ws = ws.slice(0, 6);
    while (ws.length > 3 && STOP.has(ws[ws.length - 1].toLowerCase())) ws.pop();
    t = ws.join(' ') + '…';
  } else t = ws.join(' ');
  return t ? cap(t) : 'Untitled';
}

const TAG_RULES = [
  ['idea', /\b(what if|idea|could build|app|concept|prototype|feature|brainstorm|imagine|pitch|maybe we|design)\b/i],
  ['journal', /\b(today|feel|felt|grateful|tired|happy|sad|anxious|mood|woke|slept|dinner|weekend|family|friend)\b/i],
  ['plans', /\b(need to|have to|gotta|must|remember to|don't forget|tomorrow|next week|deadline|appointment|book|schedule)\b/i],
  ['work', /\b(work|meeting|client|project|team|boss|office|deploy|sprint|email)\b/i],
  ['health', /\b(gym|workout|run|ran|walk|sleep|diet|protein|stretch|lift|training)\b/i],
  ['money', /\b(money|budget|save|saving|invest|price|cost|\$\d|dollars|bucks)\b/i],
  ['reading', /\b(book|read|reading|chapter|author|novel)\b/i],
];

export function suggestTags(text, knownTags = []) {
  const out = [];
  for (const [tag, re] of TAG_RULES) if (re.test(text)) out.push(tag);
  const lower = text.toLowerCase();
  for (const t of knownTags) if (!out.includes(t) && lower.includes(t.toLowerCase())) out.push(t);
  for (const { word } of keywords(text, 3)) if (out.length < 6 && !out.includes(word) && word.length > 3) out.push(word);
  return out.slice(0, 6);
}

// ---------- Dates ----------
const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MO = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function at(d, h = 9, m = 0) { const x = new Date(d); x.setHours(h, m, 0, 0); return x; }

/** Finds a due date in a phrase. Returns { due: ms|null, match: string|null } */
export function parseDue(text, now = new Date()) {
  const s = text.toLowerCase();
  let date = null, match = null;
  const matches = [];
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tryRe = (re, fn) => { if (date) return; const m = s.match(re); if (m) { const r = fn(m); if (r) { date = r; match = m[0]; matches.push(m[0]); } } };

  tryRe(/\btonight\b/, () => at(base, 19));
  tryRe(/\b(this )?(morning)\b/, () => at(base, 9));
  tryRe(/\bthis (afternoon|arvo)\b/, () => at(base, 14));
  tryRe(/\btoday\b/, () => at(base, 17));
  tryRe(/\b(day after tomorrow)\b/, () => at(new Date(base.getTime() + 2 * 864e5)));
  tryRe(/\btomorrow( morning| night| afternoon)?\b/, (m) => at(new Date(base.getTime() + 864e5), m[1]?.includes('night') ? 19 : m[1]?.includes('afternoon') ? 14 : 9));
  tryRe(/\bin (\d+|a|an|one|two|three|four|five|six|seven) (day|days|week|weeks|hour|hours)\b/, (m) => {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }[m[1]] || +m[1];
    if (m[2].startsWith('hour')) return new Date(now.getTime() + n * 36e5);
    return at(new Date(base.getTime() + n * (m[2].startsWith('week') ? 7 : 1) * 864e5));
  });
  tryRe(/\bnext week\b/, () => { const d = new Date(base); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return at(d); });
  tryRe(/\bnext month\b/, () => at(new Date(base.getFullYear(), base.getMonth() + 1, 1)));
  tryRe(/\b(this |next |on )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/, (m) => {
    const target = WD.indexOf(m[2]);
    const d = new Date(base);
    let add = (target - d.getDay() + 7) % 7 || 7;
    if (m[1] === 'next ' && add < 7 && d.getDay() !== 0) add += 0; // "next friday" ≈ upcoming friday
    d.setDate(d.getDate() + add);
    return at(d);
  });
  tryRe(/\b(?:on )?(?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: of)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/, (m) => {
    const d = new Date(base.getFullYear(), MO.indexOf(m[2]), +m[1]);
    if (d < base) d.setFullYear(d.getFullYear() + 1);
    return at(d);
  });
  tryRe(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/, (m) => {
    const d = new Date(base.getFullYear(), MO.indexOf(m[1]), +m[2]);
    if (d < base) d.setFullYear(d.getFullYear() + 1);
    return at(d);
  });
  tryRe(/\bon the (\d{1,2})(?:st|nd|rd|th)\b/, (m) => {
    const d = new Date(base.getFullYear(), base.getMonth(), +m[1]);
    if (d < base) d.setMonth(d.getMonth() + 1);
    return at(d);
  });

  // time of day: "at 3", "at 3pm", "at 15:30"
  const tm = s.match(/\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\b/);
  if (tm) {
    let h = +tm[1];
    const mins = +(tm[2] || 0);
    const ap = tm[3]?.replace(/\./g, '');
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (!ap && h < 8) h += 12; // "at 3" means afternoon
    if (h < 24) {
      if (!date) { date = at(base, h, mins); if (date < now) date = new Date(date.getTime() + 864e5); }
      else date = at(date, h, mins);
      match = match ? match : tm[0];
      matches.push(tm[0]);
    }
  }
  return { due: date ? date.getTime() : null, match, matches };
}

/** Remove every date/time phrase from a task label. */
export function stripDates(text) {
  let out = text;
  for (const m of parseDue(text).matches) out = out.replace(new RegExp('\\s*\\b' + m.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), '');
  return out.replace(/\s+(on|by|at|this|next|for)$/i, '').replace(/\s{2,}/g, ' ').trim();
}

const TODO_TRIGGER = /\b(i need to|need to|i have to|have to|i've got to|i gotta|gotta|i must|must|remember to|don't forget to|dont forget to|i should|should|i'll|i will|i'm going to|going to|todo|to-do|to do:|reminder:?|remind me to|make sure (?:to|i))\s+(.+)/i;

/** Pull plans/tasks out of an entry. */
export function extractTodos(text) {
  const out = [];
  const seen = new Set();
  const lines = text.split(/\n+/).flatMap((l) => (/^\s*([-*•]|\d+[.)])\s+/.test(l) ? [l] : splitSentences(l)));
  for (let raw of lines) {
    const bullet = raw.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)/);
    let body = null;
    if (bullet) body = bullet[1];
    else {
      const m = raw.match(TODO_TRIGGER);
      if (!m) continue;
      body = m[2];
      // "should"/"going to" only count if there is a time anchor
      if (/^(should|i should|going to|i'm going to|i'll|i will)$/i.test(m[1]) && !parseDue(raw).due) continue;
    }
    body = body.split(/\b(?:and then|but|because|so that)\b/i)[0];
    const { due } = parseDue(raw);
    let label = stripDates(body.replace(/[.!?]+$/, '').trim());
    label = label.replace(/\s+(on|by|at|this|next)$/i, '').replace(/^(to|the)\s+/i, '').trim();
    if (label.length < 3 || label.split(' ').length > 14) continue;
    label = cap(label);
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push({ text: label, due });
  }
  return out.slice(0, 8);
}

// ---------- Signals used by sketches ----------
const POS = new Set('love loved great good happy excited amazing awesome cool calm grateful proud win won fun beautiful nice better best easy clear relaxed glad enjoy enjoyed fantastic brilliant hope hopeful inspired energised energized productive peaceful lovely yes success'.split(' '));
const NEG = new Set('bad sad tired angry annoyed stressed stress anxious worried worry hard difficult hate awful terrible sick hurt lost fail failed boring lonely frustrated frustrating overwhelmed exhausted problem broke broken late mess messy ugh no never'.split(' '));

export function moodArc(text) {
  const ss = splitSentences(text.replace(/\n+/g, ' '));
  return ss.map((s, i) => {
    let v = 0;
    for (const w of words(s)) { if (POS.has(w)) v += 1; if (NEG.has(w)) v -= 1; }
    if (/!/.test(s)) v += 0.3 * Math.sign(v || 1);
    return { i, v: Math.max(-3, Math.min(3, v)), s };
  });
}

export function numbersIn(text) {
  const out = [];
  const re = /(\$?\d+(?:[.,]\d+)?)\s*(%|k|hours?|hrs?|mins?|minutes?|days?|weeks?|km|kg|reps|sets|people|users|dollars|bucks|pages|times)?\s*(?:of\s+)?([a-z][a-z ]{2,24})?/gi;
  let m;
  while ((m = re.exec(text))) {
    const v = parseFloat(m[1].replace(/[$,]/g, ''));
    if (!isFinite(v) || v === 0) continue;
    if (/^(19|20)\d\d$/.test(m[1])) continue; // years
    const label = ((m[2] || '') + ' ' + (m[3] || '').split(/\b(and|but|or|for|to|in|on|at)\b/)[0]).trim();
    if (!label) continue;
    out.push({ label: label.slice(0, 22), value: v });
  }
  return out.slice(0, 7);
}

export function steps(text) {
  const bullets = text.split('\n').map((l) => l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)/)?.[1]).filter(Boolean);
  if (bullets.length >= 3) return bullets.slice(0, 6).map(short);
  const ss = splitSentences(text.replace(/\n+/g, ' '));
  const seq = ss.filter((s) => /^(first|firstly|then|next|after that|afterwards|finally|lastly|second|third|step \d)\b/i.test(s));
  if (seq.length >= 3) return seq.slice(0, 6).map((s) => short(s.replace(/^(first|firstly|then|next|after that|afterwards|finally|lastly|second|third|step \d)[,:]?\s*/i, '')));
  return [];
}

const FLUFF = /^(so|then|also|and|but|honestly|finally|first|firstly|next|plus|maybe|basically|actually|remember to|don't forget to)[, ]+/i;
const SUBJ = /^(i|we|it|you|this|that|they)('m|'re|'s| am| are| is| was| were| can| could| would| will| need to| have to| want to| feel| think| should)?( really| just| also)?\s+/i;
export function short(s, n = 5) {
  let c = s.replace(/[.!?,;:]+$/, '');
  for (let k = 0; k < 4; k++) c = c.replace(LEAD, '').replace(FLUFF, '').replace(SUBJ, '');
  const ws = c.split(/\s+/).filter((w) => !/^(the|a|an|that|just|really|maybe|we|i|you|it|to)$/i.test(w));
  return cap(ws.slice(0, n).join(' ')) + (ws.length > n ? '…' : '');
}

/** Branches for an idea map: distinct thoughts, compressed. */
export function ideaBranches(text) {
  const ss = splitSentences(text.replace(/\n+/g, ' '));
  const kw = keywords(text, 12).map((k) => k.word);
  const scored = ss.map((s) => ({ s, score: words(s).filter((w) => kw.includes(w.replace(/s$/, ''))).length + (/\b(what if|could|maybe|idea|feature|add)\b/i.test(s) ? 2 : 0) }));
  return scored.sort((a, b) => b.score - a.score).slice(0, 6).map((x) => short(x.s, 4));
}


// ---------- Extractors for page sketches ----------

/** "everything from A, B, C and D" → { center, items } */
export function enumeration(text, title = '') {
  const ss = splitSentences(text.replace(/\n+/g, ' '));
  let best = null;
  for (const s of ss) {
    const commas = (s.match(/,/g) || []).length;
    if (commas < 2) continue;
    const m = s.match(/^(.*?)\b(?:everything from|including|such as|like|from|with|:|—| - )\s+(.*)$/i);
    const head = m ? m[1] : '';
    let list = m && (m[2].match(/,/g) || []).length >= 2 ? m[2] : s;
    const items = list
      .replace(/\b(etc\.?|and so on|and more)\b/gi, '')
      .split(/,|;|\band\b|\bplus\b|&/i)
      .map((x) => x.replace(/^\s*(also|the|a|an|some|all)\s+/i, '').replace(/[.!?]+$/, '').trim())
      .filter((x) => x && x.split(/\s+/).length <= 6 && x.length > 2)
      .map((x) => short(x, 4));
    if (items.length >= 3 && (!best || items.length > best.items.length)) best = { head, items: [...new Set(items)].slice(0, 6) };
  }
  const bullets = text.split('\n').map((l) => l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)/)?.[1]).filter(Boolean);
  if (!best && bullets.length >= 3) best = { head: '', items: bullets.slice(0, 6).map((b) => short(b, 3)) };
  if (!best) return null;
  const centerSrc = best.head && best.head.split(/\s+/).length <= 10 ? best.head : title;
  let center = centerSrc.replace(/\s*-\s*all in \d.*$/i, '');
  for (let i = 0; i < 3; i++) center = center.replace(LEAD, '').replace(INTENT, '').replace(/^(make|build|create|do|start|get)\s+(a|an|the|my)?\s*/i, '').replace(/\s+(that|which|who)\s+(has|have|is|are).*$/i, '');
  return { center: short(center || title, 4), items: best.items };
}

const SHIFT_VERB = /\b(update|updating|overhaul|overhauling|redesign|redesigning|revamp|revamping|refactor|refactoring|rebuild|rebuilding|redo|improve|improving|upgrade|upgrading|rework|reworking|change|changing|fix|fixing|clean up|tidy up|reorganis\w*|reorganiz\w*|move|moving|switch|switching|turn)\b/i;

/** "update the training hub - full overhaul using claude" → { from, to, via } */
export function transformation(text) {
  const flat = text.replace(/\n+/g, ' ');
  let m = flat.match(/\bfrom ([^,.;]{3,40}?) (?:to|into) ([^,.;]{3,40})/i);
  if (m) return { from: short(m[1], 4), to: short(m[2], 4), via: viaOf(flat) };
  m = flat.match(/\b(?:turn|turning|convert|converting|make|making) ([^,.;]{3,40}?) into ([^,.;]{3,40})/i);
  if (m) return { from: short(m[1], 4), to: short(m[2], 4), via: viaOf(flat) };
  const v = flat.match(SHIFT_VERB);
  if (!v) return null;
  const after = flat.slice(v.index + v[0].length).replace(/^\s+(the|my|our|this|that|all|of|out)\s+/i, ' ').trim();
  const obj = after.split(/[-—,.;:!?]| using | with | via | in | so | because | to make | and /i)[0].trim();
  if (!obj || obj.split(/\s+/).length > 6) return null;
  const outcome = flat.match(/\b(full overhaul|complete overhaul|from scratch|v2|version 2|brand new|cleaner|simpler|faster|better|modern|minimal|organised|organized|tidy|clean|spotless)\b/i);
  const verbBase = v[0].toLowerCase().replace(/ing$/, '').replace(/(up|out)$/, '').trim();
  const past = { update: 'updated', overhaul: 'overhauled', redesign: 'redesigned', revamp: 'revamped', refactor: 'refactored', rebuild: 'rebuilt', redo: 'redone', improve: 'improved', improv: 'improved', upgrade: 'upgraded', upgrad: 'upgraded', rework: 'reworked', change: 'changed', chang: 'changed', fix: 'fixed', clean: 'clean', tidy: 'tidy', mov: 'moved', move: 'moved', switch: 'switched', turn: 'turned' }[verbBase] || 'new';
  return { from: short(obj, 4), to: outcome ? cap(outcome[0]) : cap(past), via: viaOf(flat) };
}
function viaOf(t) {
  const m = t.match(/\b(?:using|with the help of|via|powered by|in) ([A-Za-z][\w.+-]*(?: [A-Z][\w.+-]*)?)/);
  if (!m || STOP.has(m[1].toLowerCase())) return '';
  return cap(m[1]);
}

/** Moments in time mentioned in the text, in order. */
export function timeline(text, todos = []) {
  const out = [];
  const clauses = text.replace(/\n+/g, ' ').split(/[.;!?]|,\s*(?:so that|so|then|and then|but)\s+|\s+so that\s+|\s+and then\s+|\s+then\s+/i).map((c) => c && c.trim()).filter(Boolean);
  for (const c of clauses) {
    if (/\b(last|yesterday|ago|woke|was|were|did|had|went|slept)\b/i.test(c)) continue; // past, not a plan
    const { due, matches } = parseDue(c);
    if (!due || !matches.length) continue;
    let label = stripDates(c).replace(INTENT, '').replace(/^(so|and|but|then|also)\s+/i, '').replace(/^(i|we)\s+(have|get|will have|can)\s+(more\s+)?(time\s+)?(to\s+)?/i, '').replace(INTENT, '').replace(/^(more|some|extra|enough)\s+time\s+(to\s+)?/i, '');
    label = short(label, 5);
    if (label.length < 3) continue;
    out.push({ when: due, word: matches[0], label });
  }
  for (const t of todos) if (t.due && !out.find((o) => o.label.toLowerCase() === t.text.toLowerCase())) out.push({ when: t.due, word: '', label: short(t.text, 5) });
  const seen = new Set();
  const list = out.sort((a, b) => a.when - b.when).filter((o) => (seen.has(o.label) ? false : seen.add(o.label))).slice(0, 5);
  // a timeline needs at least two different moments
  return new Set(list.map((o) => new Date(o.when).toDateString() + (o.word || ''))).size >= 2 ? list : [];
}

const RELATION = /^(mum|mom|dad|mother|father|nan|nana|grandma|grandpa|brother|sister|bro|sis|wife|husband|partner|girlfriend|boyfriend|son|daughter|kids|family|boss|team|mates?|friends?|the boys|the girls|coach|doctor|dentist)$/i;
const NOT_NAME = /(ing|tion|ness|ment|ity|ly|ed|ous|ive|able|ism)$/i;

/** People mentioned: "hang out with caleb and ellis", "call mum", "met Sarah". */
export function people(text) {
  const names = [];
  const add = (w) => { w = w.replace(/[^A-Za-z'-]/g, ''); if (w && !names.some((n) => n.toLowerCase() === w.toLowerCase())) names.push(cap(w.toLowerCase())); };
  const flat = text.replace(/\n+/g, ' ');
  const re = /\b(?:with|call|calling|text|texting|meet|meeting|met|see|seeing|visit|visiting|ask|asked|tell|told|thank|and)\s+(?:my\s+)?([A-Za-z][a-z'-]{1,14})(?:\s+(?:and|&)\s+(?:my\s+)?([A-Za-z][a-z'-]{1,14}))?(?=\s*(?:[,.!?;]|$|\s(?:and|tomorrow|today|tonight|on|at|this|next|later|soon|about|for|to|again)\b))/gi;
  let m;
  while ((m = re.exec(flat))) {
    for (const w of [m[1], m[2]]) {
      if (!w) continue;
      const lw = w.toLowerCase();
      const capitalised = /^[A-Z]/.test(w) && flat.indexOf(w) > 0 && !/[.!?]\s*$/.test(flat.slice(0, flat.indexOf(w)));
      if (RELATION.test(lw) || (!STOP.has(lw) && !NOT_NAME.test(lw) && lw.length > 2 && (capitalised || /\b(with|call|text|meet|met|visit)\s+$/i.test(flat.slice(Math.max(0, m.index), flat.indexOf(w, m.index)) || '') || m[2]))) add(w);
    }
  }
  return names.filter((n) => !/^(claude|google|chrome|android|pixel|iphone|apple)$/i.test(n)).slice(0, 4);
}

/** The single line most worth pulling out as a quote. */
export function pullQuote(text) {
  const ss = splitSentences(text.replace(/\n+/g, ' ')).filter((s) => { const n = s.split(/\s+/).length; return n >= 5 && n <= 22; });
  if (!ss.length) return null;
  const score = (s) => (/(what if|imagine|i realised|i realized|the point|the key|honestly|i love|i want|i feel|grateful|always|never|!)/i.test(s) ? 3 : 0) + (/\?$/.test(s) ? 2 : 0) + (s.split(/\s+/).length < 14 ? 1 : 0);
  return [...ss].sort((a, b) => score(b) - score(a))[0];
}
