// Breaks a script into lines for a given width, and maps reading position
// (a fractional word index) to a vertical offset and back.
import { fontCss } from './look.js';
import { clamp } from '../scripts/text.js';

export function layoutScript(ctx, tokens, look, boxWidth, fontPx) {
  const family = fontCss(look.fontFamily);
  const fonts = { normal: `500 ${fontPx}px ${family}`, bold: `700 ${fontPx}px ${family}` };
  const lineHeight = fontPx * look.lineSpacing;
  const paraGap = fontPx * look.paraSpacing;
  const { words } = tokens;

  ctx.font = fonts.normal;
  const space = ctx.measureText(' ').width || fontPx * 0.25;
  const cache = new Map();
  const widthOf = (word) => {
    const bold = look.bold || word.bold;
    const key = (bold ? 'b' : 'n') + word.text;
    let w = cache.get(key);
    if (w === undefined) {
      ctx.font = bold ? fonts.bold : fonts.normal;
      w = ctx.measureText(word.text).width;
      cache.set(key, w);
    }
    return w;
  };

  const lines = [];
  let line = null;
  let y = 0;
  words.forEach((word, i) => {
    const w = widthOf(word);
    const newPara = i > 0 && words[i - 1].para !== word.para;
    if (!line || newPara || word.br || line.width + space + w > boxWidth) {
      if (line) y += lineHeight + (newPara ? paraGap : 0);
      line = { y, start: i, end: i, width: 0, xs: [], ws: [] };
      lines.push(line);
    }
    const x = line.width ? line.width + space : 0;
    line.xs.push(x);
    line.ws.push(w);
    line.width = x + w;
    line.end = i + 1;
  });

  const height = lines.length ? y + lineHeight : 0;
  const ys = readingCurve(lines, words.length, height);
  return { lines, ys, height, lineHeight, fontPx, fonts, boxWidth, space };
}

// Offset at each word boundary. Averaged over about a line either side, so that a
// short last line of a paragraph does not make the scroll lurch.
function readingCurve(lines, n, height) {
  const raw = new Float64Array(n + 1);
  lines.forEach((l, li) => {
    const next = li + 1 < lines.length ? lines[li + 1].y : height;
    for (let i = l.start; i < l.end; i++) raw[i] = l.y + ((i - l.start) / (l.end - l.start)) * (next - l.y);
  });
  raw[n] = height;
  const half = Math.max(1, Math.round(n / Math.max(1, lines.length)));
  const sum = new Float64Array(n + 2);
  for (let i = 0; i <= n; i++) sum[i + 1] = sum[i] + raw[i];
  const out = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const k = Math.min(half, i, n - i);
    out[i] = (sum[i + k + 1] - sum[i - k]) / (2 * k + 1);
  }
  return out;
}

export function yAt(layout, pos) {
  const { ys } = layout;
  const p = clamp(pos, 0, ys.length - 1);
  const i = Math.min(Math.floor(p), ys.length - 2);
  return i < 0 ? 0 : ys[i] + (ys[i + 1] - ys[i]) * (p - i);
}

export function posAt(layout, y) {
  const { ys } = layout;
  let lo = 0;
  let hi = ys.length - 1;
  if (hi < 1 || y <= ys[0]) return 0;
  if (y >= ys[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ys[mid] <= y) lo = mid;
    else hi = mid;
  }
  const span = ys[hi] - ys[lo];
  return lo + (span > 0 ? (y - ys[lo]) / span : 0);
}
