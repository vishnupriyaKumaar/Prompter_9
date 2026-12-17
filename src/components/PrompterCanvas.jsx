import { useEffect, useMemo, useRef } from 'react';
import { PrompterRenderer } from '../modules/prompter/render.js';
import { loadLookFonts } from '../modules/prompter/look.js';
import { posAt, yAt } from '../modules/prompter/layout.js';
import { useLatest } from '../state/app.jsx';

/**
 * Draws the prompter over whatever is behind it.
 * @param frame    (dt, nowSeconds) => ({pos, spoken, visible}), called before each frame is drawn
 * @param onScrub  (pos, kind) => void, called when the user drags or wheels the text
 */
export default function PrompterCanvas({ tokens, look, frame, onScrub, scale = 1, guide = true, clear = 0, label, className = '' }) {
  const ref = useRef(null);
  const renderer = useMemo(() => new PrompterRenderer(tokens), [tokens]);
  const live = useLatest({ look, frame, onScrub, scale, guide, clear, renderer });
  const shown = useRef({ pos: 0 });

  useEffect(() => {
    let on = true;
    loadLookFonts(look, 'Aa அஆ').then(() => on && live.current.renderer.invalidate());
    return () => {
      on = false;
    };
  }, [look.fontFamily, renderer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let raf;
    let last = performance.now();
    let w = 0;
    let h = 0;
    let dpr = 1;
    const measure = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(canvas);
    measure();
    const step = (now) => {
      const p = live.current;
      const dt = Math.min(1, Math.max(0, (now - last) / 1000)); // a long gap means the tab was hidden
      last = now;
      const state = p.frame(dt, performance.now() / 1000);
      shown.current = state;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      p.renderer.draw(ctx, w, h, { look: p.look, scale: p.scale, guide: p.guide, clear: p.clear, ...state });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);

    const moveBy = (px, kind) => {
      const { renderer: r, onScrub: scrub, look: l } = live.current;
      if (!scrub || !r.layout) return;
      const from = kind === 'wheel' && shown.current.target !== undefined ? shown.current.target : shown.current.pos;
      scrub(posAt(r.layout, yAt(r.layout, from) + px * (l.direction === 'down' ? -1 : 1)), kind);
    };
    const wheel = (e) => {
      if (!live.current.onScrub) return;
      e.preventDefault();
      moveBy(e.deltaY * (e.deltaMode === 1 ? 18 : 1) * 0.6, 'wheel');
    };
    let y = null;
    const down = (e) => {
      if (!live.current.onScrub) return;
      y = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (y === null) return;
      moveBy(y - e.clientY, 'drag');
      y = e.clientY;
    };
    const up = () => (y = null);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    };
  }, [live]);

  return <canvas ref={ref} role="img" aria-label={label} className={`block size-full ${onScrub ? 'cursor-ns-resize touch-none' : 'pointer-events-none'} ${className}`} />;
}
