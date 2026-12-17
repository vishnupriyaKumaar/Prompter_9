import { expect, it } from 'vitest';
import { LipMotion } from '../src/modules/camera/lipMotion.js';
import { VoicePace } from '../src/modules/prompter/voicePace.js';
import { VoiceFollower } from '../src/modules/prompter/voice.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

const run = (shape, seconds = 4) => {
  const m = new LipMotion();
  let talking = 0;
  for (let i = 0; i < seconds * 12; i++) {
    m.measure(shape(i / 12), i / 12);
    talking += m.stateAt(i / 12) === 'talking';
  }
  return talking / (seconds * 12);
};
it('knows talking lips from lips that are closed, held open, or moved once', () => {
  expect(run((t) => 0.03 + 0.025 * Math.sin(t * 2 * Math.PI * 3.3))).toBeGreaterThan(0.85);
  expect(run((t) => 0.004 + 0.003 * Math.sin(t * 40))).toBe(0);
  expect(run((t) => 0.06 + 0.003 * Math.sin(t * 33))).toBe(0);
  expect(run((t) => (t < 2 ? 0.06 : 0.004))).toBe(0);
  expect(new LipMotion().stateAt(5)).toBe('no-face');
});

const words = tokenize(textToDoc('Good morning everyone. The plan for the new school is ready and the work starts today.')).words;
it('ignores loud voices and music while the lips are still', () => {
  const p = new VoicePace(words);
  let t = 0;
  const noise = (seconds, lips) => { for (let i = 0; i < seconds * 60; i++) p.hear(0.05 + 0.04 * Math.sin(t * 25), 1 / 60, (t += 1 / 60), lips); };
  noise(20, false);
  expect(p.heard).toBe(0);
  noise(2, true);
  expect(p.heard).toBeGreaterThan(2);
  const here = p.heard;
  noise(0.1, false);
  noise(20, false);
  expect(Math.abs(p.heard - here)).toBeLessThan(4);
});
it('word following ignores a single chance word from the room', () => {
  const f = new VoiceFollower(words);
  f.feed('did you see the match', 1);
  f.feed('yes good', 4);
  expect(f.heard).toBe(0);
  f.feed('good morning', 6);
  expect(f.heard).toBe(2);
});
it('word following ignores scattered words that happen to be in the script', () => {
  const list = tokenize(textToDoc('Good morning everyone and thank you for joining us today. Our new school opens on Monday.')).words;
  const f = new VoiceFollower(list);
  ['what is for dinner today', 'turn the volume down please and you', 'is everyone there on monday'].forEach((t, i) => f.feed(t, i * 3));
  expect(f.heard).toBe(0);
  f.feed('good morning everyone', 12);
  expect(f.heard).toBe(3);
});
