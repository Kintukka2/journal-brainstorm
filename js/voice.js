// Web Speech dictation tuned for Chrome on Android (Pixel).
// Android Chrome ends sessions after silence and can repeat cumulative finals; we restart
// transparently and de-duplicate so the transcript reads as one continuous take.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const voiceSupported = !!SR;

export class Dictation {
  constructor({ onUpdate, onError, onLevel }) {
    this.onUpdate = onUpdate;
    this.onError = onError;
    this.onLevel = onLevel || (() => {});
    this.committed = []; // finished segments from earlier sessions
    this.sessionFinals = [];
    this.interim = '';
    this.active = false;
  }

  get segments() {
    return [...this.committed, ...this.sessionFinals].filter(Boolean);
  }

  get text() {
    return (this.segments.join(' ') + ' ' + this.interim).trim();
  }

  start() {
    if (!SR) { this.onError?.('unsupported'); return; }
    this.active = true;
    this._spawn();
  }

  _spawn() {
    const r = new SR();
    this.rec = r;
    r.lang = navigator.language || 'en-US';
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    this.sessionFinals = [];
    r.onresult = (e) => {
      const finals = [];
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        const t = res[0].transcript.trim();
        if (!t) continue;
        if (res.isFinal) {
          const last = finals[finals.length - 1];
          // Android quirk: a final may contain the previous final as a prefix.
          if (last && (t.startsWith(last) || t.toLowerCase().startsWith(last.toLowerCase()))) finals[finals.length - 1] = t;
          else if (!last || !last.endsWith(t)) finals.push(t);
        } else interim = t;
      }
      // interim may also repeat the last final on Android
      const lastF = finals[finals.length - 1];
      if (lastF && interim.toLowerCase().startsWith(lastF.toLowerCase())) interim = interim.slice(lastF.length).trim();
      this.sessionFinals = finals;
      this.interim = interim;
      this.onLevel(1);
      this.onUpdate?.(this.text);
    };
    r.onspeechstart = () => this.onLevel(1);
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.active = false; this.onError?.('denied'); return; }
      if (e.error === 'network') { this.onError?.('network'); }
    };
    r.onend = () => {
      // commit this session's words, then keep listening if the user hasn't stopped
      if (this.interim) this.sessionFinals.push(this.interim);
      this.committed.push(...this.sessionFinals);
      this.sessionFinals = [];
      this.interim = '';
      this.onUpdate?.(this.text);
      if (this.active) setTimeout(() => this.active && this._spawn(), 120);
    };
    try { r.start(); } catch (err) { /* already started */ }
  }

  /** Stop and resolve with the final segment list once the engine flushes. */
  stop() {
    this.active = false;
    return new Promise((resolve) => {
      const r = this.rec;
      if (!r) return resolve(this.segments);
      let done = false;
      const finish = () => { if (done) return; done = true; resolve(this.segments); };
      const prevEnd = r.onend;
      r.onend = (e) => { prevEnd && prevEnd(e); finish(); };
      try { r.stop(); } catch { finish(); }
      setTimeout(() => {
        if (!done) {
          if (this.interim) { this.committed.push(...this.sessionFinals, this.interim); this.sessionFinals = []; this.interim = ''; }
          finish();
        }
      }, 1200);
    });
  }

  abort() {
    this.active = false;
    try { this.rec && this.rec.abort(); } catch {}
  }
}
