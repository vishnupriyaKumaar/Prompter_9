import { useEffect, useRef } from 'react';
import DOTS from './logoDots.json';

// The logo's own dots, enlarged behind the app. They turn slowly, breathe, part around the
// pointer or finger, and send out a ring from each tap.
const CENTRE = 118.9;
const SILVER = '#9aa3d6';
const GREEN = '#36c546';
const field = [];
for (const [x, y, r, green] of DOTS) field.push({ a: Math.atan2(y - CENTRE, x - CENTRE), d: Math.hypot(x - CENTRE, y - CENTRE), r, green, ox: 0, oy: 0, vx: 0, vy: 0 });
// A second, larger copy turns the other way and carries the pattern to the edges of the screen.
for (const [x, y, r, green] of DOTS) if (r > 2) field.push({ a: Math.atan2(y - CENTRE, x - CENTRE), d: Math.hypot(x - CENTRE, y - CENTRE) * 2.15, r: r * 1.25, green: 0, outer: true, soft: green, ox: 0, oy: 0, vx: 0, vy: 0 });

export default function Backdrop({ moving }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const still = !moving || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w;
    let h;
    let raf;
    let last = 0;
    let t = 0;
    const pointer = { x: -9999, y: -9999, until: 0 };
    let rings = [];

    const measure = () => {
      const dpr = Math.min(1.5, devicePixelRatio || 1);
      w = innerWidth;
      h = innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (still) draw(0);
    };
    const draw = (dt) => {
      ctx.clearRect(0, 0, w, h);
      const size = (Math.max(Math.min(w, h), 520) * 0.5) / 110;
      const breathe = 1 + Math.sin(t * 0.35) * 0.035;
      const cx = w * (w > h ? 0.64 : 0.5) + Math.sin(t * 0.11) * w * 0.03;
      const cy = h * 0.46 + Math.cos(t * 0.09) * h * 0.03;
      const reach = Math.min(190, w * 0.34);
      const groups = [new Path2D(), new Path2D(), new Path2D()]; // green, silver, outer
      rings = rings.filter((g) => t - g.t < 1.8);
      for (const p of field) {
        const a = p.a + t * (p.outer ? -0.018 : 0.035);
        const d = p.d * size * breathe;
        const hx = cx + Math.cos(a) * d;
        const hy = cy + Math.sin(a) * d;
        let grow = 1;
        if (!still) {
          const dx = hx + p.ox - pointer.x;
          const dy = hy + p.oy - pointer.y;
          const gap = Math.hypot(dx, dy) || 1;
          if (gap < reach) {
            const push = (1 - gap / reach) ** 2 * 1500 * dt;
            p.vx += (dx / gap) * push;
            p.vy += (dy / gap) * push;
            grow += (1 - gap / reach) * 0.8;
          }
          for (const g of rings) {
            const rx = hx - g.x;
            const ry = hy - g.y;
            const far = Math.hypot(rx, ry) || 1;
            const wave = 1 - Math.abs(far - (t - g.t) * 620) / 80;
            if (wave > 0) {
              const force = wave * 900 * dt * (1 - (t - g.t) / 1.8);
              p.vx += (rx / far) * force;
              p.vy += (ry / far) * force;
              grow += wave * 0.7;
            }
          }
          // a damped spring back to its place
          p.vx += (-p.ox * 26 - p.vx * 5) * dt;
          p.vy += (-p.oy * 26 - p.vy * 5) * dt;
          p.ox += p.vx * dt;
          p.oy += p.vy * dt;
        }
        const x = hx + p.ox;
        const y = hy + p.oy;
        const r = p.r * size * grow * 0.8;
        if (x < -r || x > w + r || y < -r || y > h + r) continue;
        const path = groups[p.outer ? 2 : p.green ? 0 : 1];
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, 6.2832);
      }
      [[GREEN, 0.46], [SILVER, 0.26], ['#7b5cff', 0.24]].forEach(([colour, alpha], i) => {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colour;
        ctx.fill(groups[i]);
      });
    };
    const step = (now) => {
      raf = requestAnimationFrame(step);
      if (now - last < 30) return; // about 30 frames a second is smooth here and easy on a phone battery
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      if (pointer.until && now > pointer.until) pointer.x = pointer.y = -9999;
      draw(dt);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (!still && document.visibilityState === 'visible') raf = requestAnimationFrame(step);
    };
    const move = (e) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.until = e.pointerType === 'touch' ? performance.now() + 500 : 0;
    };
    const down = (e) => {
      move(e);
      rings = [...rings.slice(-2), { x: e.clientX, y: e.clientY, t }];
    };
    const leave = () => (pointer.x = pointer.y = -9999);
    measure();
    run();
    addEventListener('resize', measure);
    document.addEventListener('visibilitychange', run);
    if (!still) {
      addEventListener('pointermove', move, { passive: true });
      addEventListener('pointerdown', down, { passive: true });
      document.documentElement.addEventListener('pointerleave', leave);
    }
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', measure);
      document.removeEventListener('visibilitychange', run);
      removeEventListener('pointermove', move);
      removeEventListener('pointerdown', down);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [moving]);

  return (
    <div aria-hidden className={`backdrop ${moving ? 'is-moving' : ''}`}>
      <i className="glow glow-a" /><i className="glow glow-b" /><i className="glow glow-c" />
      <canvas ref={ref} className="absolute inset-0 size-full" />
    </div>
  );
}
