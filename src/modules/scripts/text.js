// Turns an editor document (TipTap JSON) into the flat word list that the
// prompter, the timer and voice matching all work from.

const ABBREVIATIONS = new Set(['mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'st.', 'sr.', 'jr.', 'vs.', 'e.g.', 'i.e.', 'no.', 'rs.', 'thiru.', 'tmt.', 'selvi.']);

export const emptyDoc = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export function textToDoc(text) {
  const paragraphs = String(text).replace(/\r\n?/g, '\n').split('\n');
  return {
    type: 'doc',
    content: paragraphs.map((p) => (p.trim() ? { type: 'paragraph', content: [{ type: 'text', text: p }] } : { type: 'paragraph' })),
  };
}

const BLOCKS = new Set(['paragraph', 'heading', 'codeBlock']);

function collectBlocks(node, out) {
  if (!node) return;
  if (BLOCKS.has(node.type)) out.push(node);
  else (node.content || []).forEach((c) => collectBlocks(c, out));
}

export function docToText(doc) {
  const blocks = [];
  collectBlocks(doc, blocks);
  return blocks.map((b) => (b.content || []).map((n) => (n.type === 'hardBreak' ? '\n' : n.text || '')).join('')).join('\n');
}

function endsSentence(word) {
  if (!/[.!?…।]["'”’)\]]*$/u.test(word)) return false;
  const lower = word.toLowerCase();
  if (ABBREVIATIONS.has(lower)) return false;
  if (/^\p{L}\.$/u.test(word)) return false; // a single initial, as in "M. Kumar"
  return true;
}

/** @returns {{words: {text,bold,mark,para,sentence,br}[], sentences: {start,end}[], paragraphs: number}} */
export function tokenize(doc) {
  const blocks = [];
  collectBlocks(doc, blocks);
  const words = [];
  const sentences = [];
  let para = 0;
  for (const block of blocks) {
    const first = words.length;
    let current = null;
    let pendingBreak = false;
    const flush = () => {
      if (current) words.push(current);
      current = null;
    };
    for (const node of block.content || []) {
      if (node.type === 'hardBreak') {
        flush();
        pendingBreak = true;
        continue;
      }
      const marks = new Set((node.marks || []).map((m) => m.type));
      const bold = marks.has('bold') || block.type === 'heading';
      const mark = marks.has('highlight');
      for (const piece of (node.text || '').split(/(\s+)/)) {
        if (!piece) continue;
        if (/^\s+$/.test(piece)) {
          flush();
          if (piece.includes('\n')) pendingBreak = true;
          continue;
        }
        if (!current) {
          current = { text: '', bold: false, mark: false, para, sentence: 0, br: pendingBreak && words.length > first };
          pendingBreak = false;
        }
        current.text += piece;
        current.bold ||= bold;
        current.mark ||= mark;
      }
    }
    flush();
    if (words.length === first) continue;
    let start = first;
    for (let i = first; i < words.length; i++) {
      words[i].sentence = sentences.length;
      if (i === words.length - 1 || endsSentence(words[i].text)) {
        sentences.push({ start, end: i + 1 });
        start = i + 1;
      }
    }
    para++;
  }
  return { words, sentences, paragraphs: para };
}

export const countWords = (doc) => tokenize(doc).words.length;

/** 500 words at 125 wpm = 240 seconds. */
export const readingSeconds = (words, wpm) => (wpm > 0 ? (words / wpm) * 60 : 0);

/** Speed needed to finish `words` in `seconds`, kept within a speakable range. */
export const wpmForDuration = (words, seconds) => clamp(Math.round(words / (seconds / 60)), WPM_MIN, WPM_MAX);

export const WPM_MIN = 40;
export const WPM_MAX = 300;
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export const SAMPLE_SCRIPT = `Good evening, and welcome. My name is on the door, but tonight is about you.

In the next minute I want to show you one simple thing. You can look straight into the lens, speak in full sentences, and never lose your place.

Read the yellow sentence. When you finish it, the next one is already waiting. If I am too fast, slow me down. If I am too slow, speed me up.

That is all there is to it. Take a breath, look into the camera, and begin.`;
