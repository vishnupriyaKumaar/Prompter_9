import { expect, it } from 'vitest';
import { VoicePace, syllables } from '../src/modules/prompter/voicePace.js';
import { PrompterEngine } from '../src/modules/prompter/engine.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

const script = tokenize(textToDoc('Our new school opens on Monday with twelve rooms. The budget was approved last week. Every child will get a bag and two books. Thank you all for coming here today.'));

// Makes loudness the way speech does: one bump for each syllable, at a chosen pace.
function reader(pace, syllablesPerSecond) {
  let t = 0;
  const step = (rms) => pace.hear(rms, 1 / 60, (t += 1 / 60));
  return {
    quiet(seconds) { for (let i = 0; i < seconds * 60; i++) step(0.002); },
    say(from, to) {
      const n = script.words.slice(from, to).reduce((a, w) => a + syllables(w.text), 0);
      for (let i = 0; i < (n / syllablesPerSecond) * 60; i++) step(0.02 + 0.1 * Math.sin(Math.PI * ((i / 60) * syllablesPerSecond)) ** 2);
    },
  };
}

it.each([3, 4, 5.5])('lands on each full stop at %s syllables a second, and waits in silence', (speed) => {
  const pace = new VoicePace(script.words, 130);
  const r = reader(pace, speed);
  r.quiet(1.5);
  expect(pace.heard).toBe(0);
  script.sentences.slice(0, 3).forEach((s, i) => {
    r.say(s.start, s.end);
    r.quiet(0.8);
    if (i) expect(Math.abs(pace.heard - s.end)).toBeLessThan(1.5);
  });
  const here = pace.heard;
  r.quiet(20);
  expect(pace.heard).toBe(here);
});

it('drives the prompter', () => {
  const engine = new PrompterEngine({ total: script.words.length, mode: 'voice' });
  const pace = (engine.follower = new VoicePace(script.words, 130));
  engine.play();
  for (let i = 1; i < 180; i++) { pace.hear(i % 14 < 7 ? 0.1 : 0.03, 1 / 60, i / 60); engine.tick(1 / 60, i / 60); }
  expect(engine.pos).toBeGreaterThan(2);
  expect(syllables('திட்டம்')).toBe(2);
});
