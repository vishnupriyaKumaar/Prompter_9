// The one function that draws the prompter. The studio, the motion preview and the
// overlay export all use it, so an exported overlay matches what was on screen.
import { layoutScript, yAt } from './layout.js';
import { clamp } from '../scripts/text.js';

const REGIONS = { full: [0, 1], top: [0, 0.46], middle: [0.27, 0.73], bottom: [0.54, 1] };
const SPOKEN = '#6DB9FF';

/** @param clear pixels at the bottom to keep free for on-screen controls */
export function regionOf(look, fullHeight, clear = 0) {
  const h = fullHeight - clear;
  const [a, b] = REGIONS[look.position] || REGIONS.full;
  const top = a * h;
  const height = (b - a) * h;
  return { top, height, readY: top + height * (look.readLine / 100) };
}

/** Keeps a layout for each size and look it has drawn, and rebuilds only when those change. */
export class PrompterRenderer {
  constructor(tokens) {
    this.tokens = tokens;
    this.key = '';
    this.layout = null;
  }

  invalidate() {
    this.key = '';
  }

  layoutFor(ctx, w, look, scale) {
    const fontPx = look.fontSize * scale;
    const box = Math.max(fontPx * 3, (w * look.textWidth) / 100);
    const key = [box, fontPx, look.fontFamily, look.bold, look.lineSpacing, look.paraSpacing].join('|');
    if (key !== this.key) {
      this.layout = layoutScript(ctx, this.tokens, look, box, fontPx);
      this.key = key;
    }
    return this.layout;
  }

  /**
   * @param pos     reading position as a fractional word index
   * @param spoken  in voice mode, the number of words already heard (else -1)
   * @param scale   font scale: output pixels per on-screen CSS pixel
   */
  draw(ctx, w, h, { look, pos, spoken = -1, scale = 1, guide = true, visible = true, clear = 0 }) {
    if (!visible || !this.tokens.words.length) return;
    const layout = this.layoutFor(ctx, w, look, scale);
    const { lines, lineHeight, fontPx, fonts, boxWidth } = layout;
    const { words, sentences } = this.tokens;
    const region = regionOf(look, h, clear);
    const bottom = region.top + region.height;
    const left = (w - boxWidth) / 2;
    const overlay = look.overlayOpacity / 100;
    const textAlpha = overlay * (look.textOpacity / 100);

    ctx.save();
    if (look.bgOpacity > 0) {
      ctx.globalAlpha = overlay * (look.bgOpacity / 100);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, region.top, w, region.height);
    }
    if (look.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }

    const current = clamp(Math.floor(spoken >= 0 ? Math.min(spoken, words.length - 1) : pos), 0, words.length - 1);
    const sentence = words[current].sentence;
    const scroll = yAt(layout, pos);
    const sign = look.direction === 'down' ? -1 : 1;
    const fade = Math.min(lineHeight * 1.6, region.height * 0.2);

    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, fontPx * 0.11);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';

    for (const line of lines) {
      const y = region.readY + sign * (line.y - scroll + lineHeight / 2);
      if (y < region.top - lineHeight / 2 || y > bottom + lineHeight / 2) continue;
      const edge = clamp(Math.min(y - region.top, bottom - y) / fade, 0, 1);
      if (edge <= 0) continue;
      const x0 = look.align === 'left' ? left : left + (boxWidth - line.width) / 2;
      for (let i = line.start; i < line.end; i++) {
        const word = words[i];
        const x = x0 + line.xs[i - line.start];
        const inSentence = look.highlight && word.sentence === sentence;
        const done = i < sentences[sentence].start;
        let alpha = textAlpha * edge;
        if (look.highlight && !inSentence) alpha *= done ? 0.4 : 0.78;
        ctx.font = look.bold || word.bold ? fonts.bold : fonts.normal;
        ctx.globalAlpha = alpha;
        if (word.mark) {
          const ww = line.ws[i - line.start];
          const pad = fontPx * 0.06;
          const before = i > line.start && words[i - 1].mark ? 0 : pad;
          const after = i + 1 < line.end && words[i + 1].mark ? layout.space : pad;
          ctx.fillStyle = 'rgba(123,77,255,0.75)';
          ctx.fillRect(x - before, y - fontPx * 0.58, before + ww + after, fontPx * 1.16);
        } else {
          ctx.strokeText(word.text, x, y);
        }
        ctx.fillStyle = spoken >= 0 && i < spoken && (inSentence || !look.highlight) ? SPOKEN : inSentence ? look.highlightColor : look.color;
        ctx.fillText(word.text, x, y);
      }
    }

    if (guide) {
      const s = fontPx * 0.32;
      const gx = Math.max(s * 0.5, left - fontPx * 0.95);
      ctx.globalAlpha = overlay * 0.95;
      ctx.fillStyle = look.highlightColor;
      for (const [x, d] of [[gx, 1], [w - gx, -1]]) {
        ctx.beginPath();
        ctx.moveTo(x, region.readY - s);
        ctx.lineTo(x + d * s * 1.3, region.readY);
        ctx.lineTo(x, region.readY + s);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
