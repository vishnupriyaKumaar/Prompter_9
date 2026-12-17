// Voice scrolling for phones.
//
// A phone gives its microphone to one user at a time, so the browser's speech recognition
// cannot run while the camera records. This follower uses the sound and picture the camera is
// already taking: it moves the text while your lips move and there is sound, waits otherwise,
// measures how fast you talk, and lines itself up with the script each time you pause.
import { clamp } from '../scripts/text.js';

const VOWELS = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüœ]+/g;
const MARKS = /\p{M}/gu;
const VIRAMA = /[\u0BCD\u094D\u0C4D\u0CCD\u0D4D\u09CD\u0ACD]/g; // Tamil, Hindi, Telugu, Kannada, Malayalam, Bengali, Gujarati

/** Roughly how many syllables a word has, in Latin or Indian scripts. */
export function syllables(word) {
  const w = word.toLowerCase();
  if (/[a-zà-ÿ]/.test(w)) return Math.max(1, (w.replace(/e\b/, '').match(VOWELS) || []).length);
  const silent = (w.match(VIRAMA) || []).length;
  return Math.max(1, (w.replace(MARKS, '').match(/\p{L}/gu) || []).length - silent || 1);
}

export class VoicePace {
  /** @param words the script's words, as from tokenize() */
  constructor(words, wpm = 130) {
    this.words = words;
    this.total = words.length;
    this.base = wpm; // the speed set in the app, used until your own speed is known
    this.perWord = words.length ? words.reduce((n, w) => n + syllables(w.text), 0) / words.length : 1.5;
    // Where readers stop for breath: after punctuation and at the end of a paragraph.
    this.stops = [];
    this.sentenceEnds = new Set();
    words.forEach((w, i) => {
      const ends = words[i + 1]?.sentence !== w.sentence;
      if (ends) this.sentenceEnds.add(i + 1);
      if (ends || /[,;:]["'”’)\]]*$/u.test(w.text)) this.stops.push(i + 1);
    });
    this.gain = 1; // learned: how your real pace compares with the estimate
    this.floor = -55;
    this.rate = wpm / 60;
    this.seek(0);
  }

  seek(pos) {
    this.heard = pos;
    this.from = pos; // where the current stretch of speech began
    this.owed = 0; // words held back while waiting at the end of a sentence
    this.waitedAt = -1;
    this.speaking = false;
    this.lastLoud = -Infinity;
    this.aligned = true;
    this.smooth = -90;
    this.low = -90;
    this.high = -90;
    this.rising = true;
    this.peaks = 0;
    this.talk = 0;
  }

  /**
   * Call every frame with the microphone's loudness (RMS, 0 to 1).
   * @param lips true or false when the camera can tell whether you are talking, else null
   */
  hear(rms, dt, now, lips = null) {
    if (dt <= 0) return;
    const db = 20 * Math.log10(Math.max(rms, 1e-5));

    // The quietest recent level is the room. Follow it down quickly and up slowly.
    if (db < this.floor) this.floor += (db - this.floor) * Math.min(1, dt * 6);
    else this.floor += Math.min(db - this.floor, 2 * dt);
    this.floor = clamp(this.floor, -68, -28);

    // With the lips as proof, quiet speech over a noisy room still counts. Without talking lips, nothing does.
    const margin = lips === null ? (this.speaking ? 7 : 10) : this.speaking ? 1 : 3;
    if (lips !== false && db > Math.max(this.floor + margin, -58)) {
      if (!this.speaking && lips) this.#advance(this.rate * this.gain * 0.3); // the time it took to see the lips move
      this.speaking = true;
      this.lastLoud = now;
    } else if (now - this.lastLoud > 0.3 || lips === false) {
      this.speaking = false;
    }

    if (this.speaking) {
      this.aligned = false;
      this.talk += dt;
      this.#countSyllables(db, dt);
      this.#advance(this.rate * this.gain * dt);
    } else if (!this.aligned && now - this.lastLoud > 0.5) {
      // shorter gaps are just the breaks inside slow words
      this.aligned = true;
      this.#alignToPause();
    }
  }

  // Most people pause at a full stop. If the text gets there first it waits a moment for the
  // pause; if you read straight on, it catches up.
  #advance(step) {
    if (this.owed > 0) {
      this.owed += step;
      if (this.owed < Math.max(4, (this.heard - this.from) * 0.5)) return;
      step = this.owed;
      this.owed = 0;
    }
    const next = this.heard + step;
    const end = Math.floor(next);
    if (end > Math.floor(this.heard) && this.sentenceEnds.has(end) && this.waitedAt !== end && end - this.from >= 3 && end < this.total) {
      this.waitedAt = end;
      this.owed = next - end + 1e-6;
      this.heard = end;
      return;
    }
    this.heard = Math.min(this.total, next);
  }

  // Each syllable is a small rise and fall in loudness.
  #countSyllables(db, dt) {
    this.smooth += (db - this.smooth) * Math.min(1, dt / 0.035);
    if (this.rising) {
      this.high = Math.max(this.high, this.smooth);
      if (this.smooth < this.high - 2.5) {
        this.peaks++;
        this.rising = false;
        this.low = this.smooth;
      }
    } else {
      this.low = Math.min(this.low, this.smooth);
      if (this.smooth > this.low + 2.5) {
        this.rising = true;
        this.high = this.smooth;
      }
    }
    const base = Math.min(this.base, 330 / this.perWord) / 60; // long words, as in Tamil, take longer to say
    let rate = base;
    if (this.talk > 1.5) {
      const measured = (this.peaks * 1.25) / this.talk / this.perWord; // quick syllables merge, so count a few extra
      rate = clamp(0.3 * base + 0.7 * measured, base * 0.5, base * 2.2);
    }
    this.rate += (rate - this.rate) * Math.min(1, dt * 1.5);
    if (this.talk > 6) {
      this.talk *= 0.5;
      this.peaks *= 0.5;
    }
  }

  // You stopped speaking: the nearest comma or full stop is almost surely where you are.
  // The size of the correction also teaches the follower your pace.
  #alignToPause() {
    const guess = this.heard + this.owed;
    const said = guess - this.from;
    let best = this.owed > 0 ? this.heard : null; // already waiting at a full stop: that is the place
    let bestGap = Infinity;
    for (const stop of best === null ? this.stops : []) {
      if (stop <= this.from) continue;
      const full = this.sentenceEnds.has(stop);
      const gap = Math.abs(stop - guess) * (full ? 0.75 : 1);
      const reach = clamp(said * (full && stop > guess ? 0.5 : 0.3), 2.5, 8);
      if (gap <= reach && gap < bestGap) {
        best = stop;
        bestGap = gap;
      }
    }
    if (best !== null) {
      if (said >= 4) this.gain = clamp(this.gain * clamp((best - this.from) / said, 0.6, 1.6) ** 0.6, 0.45, 2);
      this.heard = best;
    } else {
      this.heard = Math.min(this.total, guess);
    }
    this.owed = 0;
    this.from = this.heard;
  }

  get wpm() {
    return Math.round(this.rate * this.gain * 60);
  }

  targetAt() {
    return Math.min(this.total, this.heard + (this.speaking && !this.owed ? this.rate * this.gain * 0.4 : 0));
  }
}
