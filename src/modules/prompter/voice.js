// Finds the speaker's place in the script from speech-recognition text.

export const normalize = (s) =>
  s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

function similarity(a, b) {
  if (a === b) return 1;
  const len = Math.max(a.length, b.length);
  if (len < 4 || Math.abs(a.length - b.length) > 3) return 0;
  // Levenshtein, for small recognition slips such as "presenter" / "presenters"
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  const s = 1 - prev[b.length] / len;
  return s >= 0.7 ? s : 0;
}

const TAIL = 8;

export class VoiceFollower {
  /** @param words the script's words, as from tokenize() */
  constructor(words, wpm = 130) {
    this.tokens = [];
    words.forEach((w, i) => normalize(w.text).forEach((t) => this.tokens.push({ t, word: i })));
    this.total = words.length;
    this.defaultRate = wpm / 60;
    this.rate = this.defaultRate;
    this.seek(0);
  }

  seek(wordPos) {
    const i = this.tokens.findIndex((t) => t.word >= Math.floor(wordPos));
    this.index = i < 0 ? this.tokens.length : i; // the next token we expect to hear
    this.heard = wordPos;
    this.heardAt = -Infinity;
    this.history = [];
    this.lastTail = '';
    this.misses = 0;
  }

  /** Feed the latest transcript (interim or final). Returns true if the position moved. */
  feed(transcript, now) {
    const tail = normalize(transcript).slice(-TAIL);
    const key = tail.join(' ');
    if (!tail.length || key === this.lastTail) return false;
    this.lastTail = key;

    let hit = this.#align(tail, Math.max(0, this.index - 14), Math.min(this.tokens.length, this.index + 90), now);
    if (!hit && ++this.misses >= 4 && tail.length >= 5) hit = this.#align(tail, 0, this.tokens.length, now, 5);
    if (!hit) return false;
    this.misses = 0;
    this.index = hit;
    this.heard = hit < this.tokens.length ? this.tokens[hit].word : this.total;
    this.heardAt = now;
    this.#updateRate(now);
    return true;
  }

  // Local alignment of the last few spoken words against a window of the script.
  // Far jumps need more matching words than small steps, so a lone "the" can't skip a page.
  #align(tail, from, to, now, minMatches = 0) {
    let best = null;
    const one = this.heardAt > now - 2.5 ? 1 : 2; // after a silence, one matching word may be chance
    const m = tail.length;
    let prev = Array.from({ length: m + 1 }, () => ({ s: 0, n: 0 }));
    for (let j = from; j < to; j++) {
      const row = [{ s: 0, n: 0 }];
      for (let i = 1; i <= m; i++) {
        const sim = similarity(tail[i - 1], this.tokens[j].t);
        const d = prev[i - 1];
        const options = [
          { s: 0, n: 0 },
          sim ? { s: d.s + 2 * sim, n: d.n + 1, hit: true } : { s: d.s - 1, n: d.n },
          { s: prev[i].s - 0.7, n: prev[i].n },
          { s: row[i - 1].s - 0.7, n: row[i - 1].n },
        ];
        const cell = options.reduce((a, b) => (b.s > a.s ? b : a));
        row.push(cell);
        if (!cell.hit || i < m - 1) continue;
        const end = j + 1;
        const jump = end - this.index;
        const need = Math.max(minMatches, jump < -1 ? 4 : jump <= 3 ? one : jump <= 10 ? 2 : jump <= 25 ? 3 : 4);
        // The words must also sit together: "for" and "today" from two parts of a sentence prove nothing.
        if (cell.n < need || (need > 1 && cell.s < need * 2 - 0.5)) continue;
        const score = cell.s - Math.abs(jump - 1) * 0.04 - (m - i) * 0.5;
        if (!best || score > best.score) best = { score, end };
      }
      prev = row;
    }
    return best && best.end;
  }

  #updateRate(now) {
    const last = this.history[this.history.length - 1];
    if (last && (this.heard < last.pos || this.heard - last.pos > 8)) this.history = [];
    this.history.push({ now, pos: this.heard });
    while (this.history.length > 2 && now - this.history[0].now > 6) this.history.shift();
    const first = this.history[0];
    if (now - first.now > 1) {
      const measured = Math.min(5, Math.max(0.6, (this.heard - first.pos) / (now - first.now)));
      this.rate += (measured - this.rate) * 0.35;
    }
  }

  get wpm() {
    return Math.round(this.rate * 60);
  }

  /** Where the text should be now. Runs slightly ahead to cover recognition lag, then waits. */
  targetAt(now) {
    const since = now - this.heardAt;
    if (!Number.isFinite(since)) return this.heard;
    return Math.min(this.total, this.heard + this.rate * Math.min(since, 1.1));
  }
}

const COMMANDS = [
  ['stop-recording', /\b(stop|end|finish) (the )?recording\b/],
  ['start-recording', /\b(start|begin) (the )?recording\b/],
  ['pause-script', /\bpause (the )?(script|scroll|scrolling)\b/],
  ['resume-script', /\b(resume|continue) (the )?(script|scroll|scrolling)\b/],
  ['restart-script', /\b(restart|re start) (the )?script\b/],
  ['speed-up', /\b(speed up|go faster)\b/],
  ['slow-down', /\b(slow down|go slower)\b/],
];

/** Returns a command id, or null. Phrases that the nearby script itself contains are ignored. */
export function matchCommand(transcript, nearbyScript = '') {
  const said = normalize(transcript).slice(-6).join(' ');
  const script = normalize(nearbyScript).join(' ');
  for (const [id, re] of COMMANDS) if (re.test(said) && !re.test(script)) return id;
  return null;
}

export const LANGUAGES = [
  ['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'],
  ['ta-IN', 'Tamil'], ['hi-IN', 'Hindi'], ['te-IN', 'Telugu'], ['kn-IN', 'Kannada'], ['ml-IN', 'Malayalam'],
  ['mr-IN', 'Marathi'], ['bn-IN', 'Bengali'], ['gu-IN', 'Gujarati'],
  ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['de-DE', 'German'], ['pt-BR', 'Portuguese (Brazil)'], ['ar-SA', 'Arabic'],
];

const Recognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const speechSupported = () => Boolean(Recognition());

const FATAL = {
  'not-allowed': 'Speech recognition was blocked. Allow the microphone for this site, then try again.',
  'service-not-allowed': 'This browser does not allow speech recognition here.',
  'language-not-supported': 'This browser cannot recognise that language. Choose another in Settings.',
  'audio-capture': 'No microphone was found for speech recognition.',
};

/** Keeps the browser's recogniser running. It stops itself after silences, so restart it. */
export class SpeechListener {
  constructor({ lang, onText, onFatal, onStatus }) {
    Object.assign(this, { lang, onText, onFatal, onStatus });
    this.active = false;
    this.fails = 0;
  }

  start() {
    const Ctor = Recognition();
    if (!Ctor) {
      this.onFatal?.('This browser has no speech recognition. Use Chrome, Edge or Safari, or switch to timed scrolling.');
      return;
    }
    this.active = true;
    const rec = new Ctor();
    this.rec = rec;
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onstart = () => this.onStatus?.('listening');
    rec.onresult = (e) => {
      this.fails = 0;
      let text = '';
      for (let i = Math.max(0, e.results.length - 3); i < e.results.length; i++) text += ` ${e.results[i][0].transcript}`;
      const last = e.results[e.results.length - 1];
      this.onText?.(text.trim(), { isFinal: last.isFinal, latest: last[0].transcript });
    };
    rec.onerror = (e) => {
      if (FATAL[e.error]) {
        this.active = false;
        this.onFatal?.(FATAL[e.error]);
      } else if (e.error === 'network' && ++this.fails >= 4) {
        this.active = false;
        this.onFatal?.('Speech recognition needs an internet connection.');
      }
    };
    rec.onend = () => {
      if (!this.active) return this.onStatus?.('off');
      this.timer = setTimeout(() => this.active && this.start(), 250 * (1 + this.fails * 3));
    };
    try {
      rec.start();
    } catch {
      /* already started */
    }
  }

  /** Forgets what was heard so far, e.g. after the reader moves to another place. */
  restart() {
    if (!this.active) return;
    try {
      this.rec?.abort(); // onend starts it again
    } catch {
      /* not running */
    }
  }

  stop() {
    this.active = false;
    clearTimeout(this.timer);
    try {
      this.rec?.abort();
    } catch {
      /* not running */
    }
  }
}
