import { describe, expect, it } from 'vitest';
import { docToText, formatTime, readingSeconds, textToDoc, tokenize, wpmForDuration } from '../src/modules/scripts/text.js';
import { PrompterEngine } from '../src/modules/prompter/engine.js';
import { VoiceFollower, matchCommand } from '../src/modules/prompter/voice.js';
import { layoutScript, posAt, yAt } from '../src/modules/prompter/layout.js';
import { DEFAULT_LOOK } from '../src/modules/prompter/look.js';
import { timelineAt } from '../src/modules/recording/recorder.js';
import { joinParagraphs } from '../src/modules/scripts/importers.js';

const TEXT = `Good morning everyone and thank you for joining us today. Our new school opens on Monday with twelve classrooms and a library.
The budget was approved last week. Every child will receive a bag, two uniforms and all their books at no cost.
Parents can register at the front office between nine and four. If you have questions, call the number on the screen. We look forward to welcoming you.`;
const script = tokenize(textToDoc(TEXT));

describe('script text', () => {
  it('counts 500 words at 125 wpm as four minutes', () => {
    const t = tokenize(textToDoc(Array(500).fill('word').join(' ')));
    expect(formatTime(readingSeconds(t.words.length, 125))).toBe('4:00');
    expect(wpmForDuration(500, 240)).toBe(125);
  });
  it('keeps paragraphs and splits sentences, ignoring titles and initials', () => {
    const t = tokenize(textToDoc('Dr. M. Kumar spoke. He left.\n\nவணக்கம் நண்பர்களே! நன்றி.'));
    expect(t.paragraphs).toBe(2);
    expect(t.sentences.map((s) => t.words.slice(s.start, s.end).map((w) => w.text).join(' '))).toEqual(['Dr. M. Kumar spoke.', 'He left.', 'வணக்கம் நண்பர்களே!', 'நன்றி.']);
    expect(docToText(textToDoc('a\n\nb'))).toBe('a\n\nb');
  });
  it('joins wrapped PDF lines and splits on gaps', () => {
    const L = (text, y, right = 500) => ({ text, y, size: 12, left: 50, right });
    expect(joinParagraphs([[L('The first line wraps', 700), L('onto a second.', 685, 200), L('New paragraph here', 655), L('contin-', 640), L('ues.', 625, 100)]])).toBe('The first line wraps onto a second.\nNew paragraph here continues.');
  });
});

describe('engine', () => {
  it('takes exactly the calculated time at any frame rate', () => {
    for (const fps of [24, 60, 144]) {
      const e = new PrompterEngine({ total: 500, wpm: 125 });
      e.play(2);
      let t = 0;
      while (!e.finished && t < 400) { e.tick(1 / fps); t += 1 / fps; }
      expect(Math.abs(t - 242)).toBeLessThan(0.1);
    }
  });
  it('pauses, resumes, restarts and changes speed', () => {
    const e = new PrompterEngine({ total: 100, wpm: 60 });
    e.play(); e.tick(5); expect(e.pos).toBeCloseTo(5);
    e.pause(); e.tick(5); expect(e.pos).toBeCloseTo(5);
    e.setWpm(120); e.play(); e.tick(5); expect(e.pos).toBeCloseTo(15);
    e.seek(0); expect(e.pos).toBe(0);
  });
});

describe('layout', () => {
  const ctx = { font: '', measureText: (s) => ({ width: s.length * 10 }) };
  const l = layoutScript(ctx, script, DEFAULT_LOOK, 400, 20);
  it('fits the box and never moves backwards', () => {
    expect(Math.max(...l.lines.map((x) => x.width))).toBeLessThanOrEqual(400);
    for (let p = 0.5; p <= script.words.length; p += 0.5) expect(yAt(l, p)).toBeGreaterThanOrEqual(yAt(l, p - 0.5) - 1e-9);
  });
  it('converts position to offset and back', () => {
    for (const p of [0, 3.5, 20, 44.2, script.words.length]) expect(posAt(l, yAt(l, p))).toBeCloseTo(p, 1);
  });
});

describe('voice', () => {
  const say = (f, text, from = 0, perWord = 0.4) => {
    let t = from;
    const heard = [];
    for (const w of text.split(' ')) { heard.push(w); t += perWord; f.feed(heard.join(' '), t); }
    return t;
  };
  const indexOf = (w) => script.words.findIndex((x) => x.text.startsWith(w));

  it('follows word by word and measures speed', () => {
    const f = new VoiceFollower(script.words);
    const t = say(f, 'good morning everyone and thank you for joining us today our new school opens on monday', 0, 0.3);
    expect(f.heard).toBe(indexOf('Monday') + 1);
    expect(f.wpm).toBeGreaterThan(140);
    const slow = new VoiceFollower(script.words);
    say(slow, 'good morning everyone and thank you for joining us today our new school opens on monday', 0, 0.8);
    expect(slow.wpm).toBeLessThan(110);
    expect(f.targetAt(t + 60) - f.heard).toBeLessThan(6); // waits when the speaker stops
    expect(f.targetAt(t + 60)).toBe(f.targetAt(t + 30));
  });
  it('tolerates wrong words', () => {
    const f = new VoiceFollower(script.words);
    say(f, 'good mourning everyone and thanks for joining us to day our new schools open on monday');
    expect(f.heard).toBe(indexOf('Monday') + 1);
  });
  it('finds the place after a skipped sentence', () => {
    const f = new VoiceFollower(script.words);
    const t = say(f, 'good morning everyone and thank you');
    say(f, 'every child will receive a bag', t);
    expect(f.heard).toBe(indexOf('bag') + 1);
  });
  it('does not run off on unrelated talk', () => {
    const f = new VoiceFollower(script.words);
    const t = say(f, 'good morning everyone');
    say(f, 'sorry could somebody close that window please it is very noisy', t);
    expect(f.heard).toBeLessThan(8);
  });
  it('follows Tamil', () => {
    const ta = tokenize(textToDoc('அனைவருக்கும் வணக்கம். இன்று நாம் ஒரு புதிய திட்டத்தை தொடங்குகிறோம். இது மக்களுக்கான திட்டம்.'));
    const f = new VoiceFollower(ta.words);
    say(f, 'அனைவருக்கும் வணக்கம் இன்று நாம் ஒரு புதிய');
    expect(f.heard).toBe(6);
  });
  it('hears commands but not when the script says them', () => {
    expect(matchCommand('ok stop recording')).toBe('stop-recording');
    expect(matchCommand('please slow down')).toBe('slow-down');
    expect(matchCommand('drivers must slow down', 'All drivers must slow down near schools')).toBe(null);
    expect(matchCommand('the recording was good')).toBe(null);
  });
});

describe('timeline', () => {
  it('interpolates, and does not slide across a restart', () => {
    const A = { a: 1 }; const B = { b: 1 };
    const tl = { samples: [[0, 0, -1, 1], [1, 2, -1, 1], [2, 40, -1, 0]], looks: [{ t: 0, look: A }, { t: 1.5, look: B }] };
    expect(timelineAt(tl, 0.5)).toMatchObject({ pos: 1, look: A, visible: true });
    expect(timelineAt(tl, 1.9)).toMatchObject({ pos: 2, look: B });
    expect(timelineAt(tl, 9)).toMatchObject({ pos: 40, visible: false });
  });
});
