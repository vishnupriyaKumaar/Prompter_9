// Moves the reading position. Position is a fractional word index, so "130 words per
// minute" is exact however the text wraps, and every mode shares one state.
import { clamp, WPM_MIN, WPM_MAX } from '../scripts/text.js';

export class PrompterEngine {
  constructor({ total, wpm = 130, mode = 'timed' }) {
    this.total = total;
    this.wpm = wpm;
    this.mode = mode;
    this.pos = 0;
    this.target = 0;
    this.playing = false;
    this.delay = 0;
    this.follower = null; // VoiceFollower in voice mode
  }

  get finished() {
    return this.total > 0 && this.pos >= this.total;
  }

  play(delaySeconds = 0) {
    if (this.finished) this.seek(0);
    this.delay = delaySeconds;
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  seek(pos) {
    this.pos = this.target = clamp(pos, 0, this.total);
    this.follower?.seek(this.pos);
  }

  /** Hand scrolling: moves the target, which the position eases towards. */
  nudge(words) {
    this.target = clamp(this.target + words, 0, this.total);
    if (this.mode !== 'manual') {
      this.pos = this.target;
      this.follower?.seek(this.pos);
    }
  }

  setWpm(wpm) {
    this.wpm = clamp(Math.round(wpm), WPM_MIN, WPM_MAX);
    return this.wpm;
  }

  setMode(mode) {
    this.mode = mode;
    this.target = this.pos;
    this.follower?.seek(this.pos);
  }

  /** @param dt seconds since the last frame @param now seconds on the voice clock */
  tick(dt, now = 0) {
    if (this.mode === 'manual') {
      const gap = this.target - this.pos;
      this.pos = Math.abs(gap) < 0.002 ? this.target : this.pos + gap * Math.min(1, dt * 12);
      return this.pos;
    }
    if (!this.playing) return this.pos;
    if (this.delay > 0) {
      this.delay -= dt;
      if (this.delay > 0) return this.pos;
      dt = -this.delay; // spend the remainder, so the start is not late by up to a frame
      this.delay = 0;
    }
    if (this.mode === 'voice' && this.follower) {
      const gap = this.follower.targetAt(now) - this.pos;
      const speed = Math.abs(gap) > 25 ? gap * 5 : clamp(gap * 2.2, -10, 10);
      this.pos = clamp(this.pos + speed * dt, 0, this.total);
    } else {
      this.pos = Math.min(this.total, this.pos + (this.wpm / 60) * dt);
      if (this.pos >= this.total) this.playing = false;
    }
    this.target = this.pos;
    return this.pos;
  }
}
