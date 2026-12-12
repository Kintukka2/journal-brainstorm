// Web Speech dictation tuned for Chrome on Android (Pixel).
// Android Chrome ends sessions after silence and can repeat cumulative finals; we restart
// transparently and de-duplicate so the transcript reads as one continuous take.

import { isNative, plugin } from './native.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const voiceSupported = isNative ? !!plugin('SpeechRecognition') : !!SR;

/** Picks Android's own recogniser inside the APK, Chrome's Web Speech in the browser. */
export function Dictation(opts) {
  return isNative ? new NativeDictation(opts) : new WebDictation(opts);
}

// Android's SpeechRecognizer via the Capacitor plugin. It stops after each pause, so we keep
// restarting it and stitch every utterance into one take.
class NativeDictation {
  constructor({ onUpdate, onError, onLevel, onResume }) {
    this.onResume = onResume;
    this.onUpdate = onUpdate;
    this.onError = onError;
    this.onLevel = onLevel || (() => {});
    this.committed = [];
    this.interim = '';
    this.active = false;
    this.sr = plugin('SpeechRecognition');
    this.handles = [];
  }
  get segments() { return this.committed.filter(Boolean); }
  get text() { return (this.committed.join(' ') + ' ' + this.interim).trim(); }

  async start() {
    const sr = this.sr;
    try {
      let perm = await sr.checkPermissions();
      if (perm.speechRecognition !== 'granted') perm = await sr.requestPermissions();
      if (perm.speechRecognition !== 'granted') { this.onError?.('denied'); return; }
      const { available } = await sr.available();
      if (!available) { this.onError?.('unsupported'); return; }
    } catch (e) { this.onError?.('unsupported'); return; }
    this.active = true;
    this.handles.push(await sr.addListener('partialResults', ({ matches }) => {
      if (!matches || !matches.length) return;
      this.interim = matches[0];
      this.onLevel(1);
      this.onUpdate?.(this.text);
    }));
    this.handles.push(await sr.addListener('listeningState', ({ status }) => {
      if (status === 'stopped') this._commitSoon();
    }));
    this._listen();
    this._onVis = async () => {
      if (document.visibilityState !== 'visible' || !this.active) return;
      try { const { listening } = await this.sr.isListening(); if (listening) return; } catch {}
      this.onResume?.();
      this._commitSoon(); // commits what was heard before the pause, then listens again
    };
    document.addEventListener('visibilitychange', this._onVis);
    // watchdog: the recogniser can stop silently after an error ("no match", timeout)
    this.dog = setInterval(async () => {
      if (!this.active || this.committing || Date.now() - this.startedAt < 2500) return;
      try { const { listening } = await sr.isListening(); if (!listening) this._commitSoon(); } catch {}
    }, 1500);
  }

  _listen() {
    if (!this.active) return;
    this.startedAt = Date.now();
    this.sr.start({ language: navigator.language || 'en-US', maxResults: 1, partialResults: true, popup: false }).catch(() => this._commitSoon());
  }

  _commitSoon() {
    if (this.committing) return;
    this.committing = true;
    // Android delivers the final result just after "stopped"
    setTimeout(() => {
      if (this.interim) this.committed.push(this.interim.trim());
      this.interim = '';
      this.committing = false;
      this.onUpdate?.(this.text);
      if (this.active) this._listen();
    }, 450);
  }

  async stop() {
    this.active = false;
    document.removeEventListener('visibilitychange', this._onVis);
    clearInterval(this.dog);
    try { await this.sr.stop(); } catch {}
    await new Promise((r) => setTimeout(r, 600));
    if (this.interim) { this.committed.push(this.interim.trim()); this.interim = ''; }
    this._unlisten();
    return this.segments;
  }

  abort() {
    this.active = false;
    document.removeEventListener('visibilitychange', this._onVis);
    clearInterval(this.dog);
    try { this.sr.stop(); } catch {}
    this._unlisten();
  }

  _unlisten() { this.handles.forEach((h) => h && h.remove && h.remove()); this.handles = []; }
}

class WebDictation {
  constructor({ onUpdate, onError, onLevel, onResume }) {
    this.onResume = onResume;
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
    this._onVis = () => {
      if (document.visibilityState !== 'visible' || !this.active || !this.paused) return;
      this.paused = false;
      this.onResume?.();
      this._spawn();
    };
    document.addEventListener('visibilitychange', this._onVis);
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
      if (document.hidden) return; // the system pauses the mic while hidden; we resume on return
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
      if (!this.active) return;
      if (document.hidden) { this.paused = true; return; } // screen off / app switched: resume on return
      setTimeout(() => this.active && this._spawn(), 120);
    };
    try { r.start(); } catch (err) { /* already started */ }
  }

  /** Stop and resolve with the final segment list once the engine flushes. */
  stop() {
    this.active = false;
    document.removeEventListener('visibilitychange', this._onVis);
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
    document.removeEventListener('visibilitychange', this._onVis);
    try { this.rec && this.rec.abort(); } catch {}
  }
}
