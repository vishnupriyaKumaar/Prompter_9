// Decides whether lips are talking. Speech opens and closes the mouth several times a
// second; a still, smiling or simply open mouth does not.

// Points of the face mesh: inner lips, and the top and bottom of the face.
const UPPER_LIP = 13;
const LOWER_LIP = 14;
const FOREHEAD = 10;
const CHIN = 152;
const NOSE = 1;

const SWING = 0.009; // smallest opening or closing that counts, as a share of face height
const WINDOW = 1; // seconds
const TURNS = 3; // openings and closings needed inside the window
const KEEP = 0.45; // seconds of talking remembered after the last turn
const SHAKE = 0.6; // face heights a second; faster than this blurs the picture too much to judge
const SETTLE = 0.25; // seconds to trust a face that has just appeared, or just stopped shaking
const LOST = 0.6; // seconds without a face before saying so

export class LipMotion {
  constructor() {
    this.seen = -Infinity;
    this.trustFrom = 0;
    this.nose = null;
    this.reset();
  }

  reset() {
    this.extreme = null;
    this.way = 0;
    this.turns = [];
  }

  add(face, width, height, now) {
    if (!face) return;
    if (now - this.seen > LOST) {
      this.reset();
      this.nose = null;
    }
    const between = (p, q) => Math.hypot((p.x - q.x) * width, (p.y - q.y) * height);
    const tall = between(face[FOREHEAD], face[CHIN]) || 1;
    const speed = this.nose ? between(face[NOSE], this.nose) / tall / Math.max(0.01, now - this.seen) : Infinity;
    this.nose = { x: face[NOSE].x, y: face[NOSE].y };
    this.seen = now;
    if (speed > SHAKE) {
      this.trustFrom = now + SETTLE;
      this.extreme = null;
      this.way = 0;
    }
    if (now >= this.trustFrom) this.measure(between(face[UPPER_LIP], face[LOWER_LIP]) / tall, now);
  }

  /** @param open how far the lips are apart, as a share of face height */
  measure(open, now) {
    this.seen = now;
    if (this.extreme === null) this.extreme = open;
    const move = open - this.extreme;
    if (this.way === 0) {
      if (Math.abs(move) > SWING) {
        this.way = Math.sign(move);
        this.extreme = open;
        this.turns.push(now);
      }
    } else if (Math.sign(move) === this.way) {
      this.extreme = open;
    } else if (Math.abs(move) > SWING) {
      this.way = -this.way;
      this.extreme = open;
      this.turns.push(now);
    }
    while (this.turns.length && now - this.turns[0] > WINDOW) this.turns.shift();
  }

  stateAt(now) {
    if (now - this.seen > LOST) return 'no-face';
    const recent = this.turns.filter((t) => now - t <= WINDOW);
    return recent.length >= TURNS && now - recent[recent.length - 1] <= KEEP ? 'talking' : 'still';
  }
}
