// Dot-matrix artwork. Each drawing is painted small on a hidden canvas, then its
// grey levels are turned into square dots (ordered dithering). Ink pixels are
// drawn in --ink and "hot" pixels in --orange.
import { useEffect, useRef } from 'react';

// 8x8 Bayer matrix used for the dithering.
const B = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20,
  62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
];

// The hidden canvas stores "how much ink" in alpha and "hot or not" in the red
// channel. These are data channels, not colours shown on screen.
const INK = (a) => `rgba(0,0,0,${a})`;
const HOT = (a) => `rgba(255,0,0,${a})`;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const x = clamp((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

const rr = (g, x, y, w, h, r) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};
const orb = (g, x, y, r, f = INK, hi = 0.95) => {
  const q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  q.addColorStop(0, f(hi * 0.45));
  q.addColorStop(1, f(hi));
  g.fillStyle = q;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};
const glow = (g, x, y, r, a = 0.8) => {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, HOT(a));
  q.addColorStop(1, HOT(0));
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = q;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};
const wipe = (g, fn) => {
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  g.strokeStyle = '#000';
  fn();
  g.globalCompositeOperation = 'source-over';
};

// The six drawings from the reference.
const ART = {
  chunk(g, W, H, t) {
    const o = (1 - Math.cos(t * 1.1)) / 2;
    const gap = 1 + o * 4;
    const w = 40;
    const h = 12;
    const x = (W - w) / 2;
    const top = H / 2 - (3 * h + 2 * gap) / 2;
    for (let i = 0; i < 3; i++) {
      const y = top + i * (h + gap);
      const dx = (i - 1) * o * 7;
      const hot = i === 1;
      const q = g.createLinearGradient(x + dx, 0, x + dx + w, 0);
      q.addColorStop(0, INK(0.16));
      q.addColorStop(1, INK(0.5));
      g.fillStyle = q;
      g.fillRect(x + dx, y, w, h);
      g.fillStyle = INK(1);
      g.fillRect(x + dx, y, w, 1);
      g.fillRect(x + dx, y + h - 1, w, 1);
      g.fillRect(x + dx, y, 1, h);
      g.fillRect(x + dx + w - 1, y, 1, h);
      wipe(g, () => {
        g.fillRect(x + dx + 4, y + 3, w - 8, 3);
        g.fillRect(x + dx + 4, y + 7, w - 14, 3);
      });
      g.fillStyle = hot ? HOT(1) : INK(1);
      g.fillRect(x + dx + 5, y + 4, w - 10, 1);
      g.fillRect(x + dx + 5, y + 8, w - 18, 1);
    }
    g.fillStyle = HOT(1);
    const cy = top + h + gap / 2;
    if (o > 0.15) {
      for (let k = 0; k < W; k += 4) {
        if (Math.abs(k - W / 2) > w / 2 + 9 && Math.abs(k - W / 2) < w / 2 + 24) {
          g.fillRect(k, cy | 0, 2, 1);
          g.fillRect(k, (cy + h + gap) | 0, 2, 1);
        }
      }
    }
  },

  embed(g, W, H, t) {
    const n = 15;
    const bw = 4;
    const s = 6;
    const x0 = (W - n * s) / 2;
    const m = H * 0.5;
    for (let i = 0; i < n; i++) {
      const v = Math.sin(i * 1.7 + t * 0.9) * 0.5 + Math.sin(i * 0.63 - t * 0.6) * 0.5;
      const h = Math.max(2, Math.abs(v) * H * 0.38 + 2);
      const hot = i === 10;
      const y = v > 0 ? m - h : m;
      const q = g.createLinearGradient(0, y, 0, y + h);
      const f = hot ? HOT : INK;
      q.addColorStop(0, f(v > 0 ? 1 : 0.3));
      q.addColorStop(1, f(v > 0 ? 0.3 : 1));
      g.fillStyle = q;
      g.fillRect(x0 + i * s, y, bw, h);
    }
    g.fillStyle = INK(1);
    g.fillRect(x0 - 5, m | 0, n * s + 8, 1);
  },

  index(g, W, H, t) {
    const clusters = [
      [0.27, 0.36, 9],
      [0.7, 0.27, 8],
      [0.5, 0.72, 10],
      [0.82, 0.7, 6],
    ];
    let s = 3;
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    clusters.forEach(([x, y, r], k) => {
      const q = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * 1.6);
      q.addColorStop(0, INK(0.3));
      q.addColorStop(1, INK(0));
      g.fillStyle = q;
      g.fillRect(x * W - 18, y * H - 18, 36, 36);
      for (let i = 0; i < 17; i++) {
        const a = R() * 6.28 + t * 0.12 * (k % 2 ? 1 : -1);
        const d = Math.sqrt(R()) * r * 1.35;
        g.fillStyle = INK(1);
        g.fillRect((x * W + Math.cos(a) * d) | 0, (y * H + Math.sin(a) * d * 0.8) | 0, 2, 2);
      }
    });
    const p = 0.5 + 0.5 * Math.sin(t * 1.6);
    const qx = W * 0.5 + 1;
    const qy = H * 0.72;
    glow(g, qx, qy, 6 + p * 2, 0.55);
    g.fillStyle = HOT(1);
    g.fillRect((qx - 1.5) | 0, (qy - 1.5) | 0, 4, 4);
    g.strokeStyle = HOT(0.8);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(qx, qy, 15 + p * 1.5, 0, 7);
    g.stroke();
  },

  retrieve(g, W, H, t) {
    const a = [16, H / 2];
    const ends = [
      [W - 20, 8],
      [W - 20, H / 2],
      [W - 20, H - 8],
    ];
    g.lineWidth = 1.3;
    ends.forEach(([x, y], i) => {
      g.strokeStyle = INK(i === 0 ? 1 : 0.45);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.bezierCurveTo(W * 0.5, a[1], W * 0.42, y, x, y);
      g.stroke();
    });
    ends.forEach(([x, y], i) => {
      const u = Math.round(x - 6);
      const v = Math.round(y - 6);
      wipe(g, () => g.fillRect(u - 2, v - 1, 16, 14));
      const q = g.createLinearGradient(u, 0, u + 13, 0);
      q.addColorStop(0, INK(i ? 0.15 : 0.4));
      q.addColorStop(1, INK(i ? 0.4 : 0.85));
      g.fillStyle = q;
      g.fillRect(u, v, 13, 12);
      g.strokeStyle = INK(1);
      g.lineWidth = 1;
      g.strokeRect(u + 0.5, v + 0.5, 12, 11);
    });
    orb(g, a[0], a[1], 8);
    const u = (t * 0.42) % 1.25;
    const k = Math.min(u, 1);
    const m = 1 - k;
    const bx = m * m * m * a[0] + 3 * m * m * k * W * 0.5 + 3 * m * k * k * W * 0.42 + k * k * k * ends[0][0];
    const by = m * m * m * a[1] + 3 * m * m * k * a[1] + 3 * m * k * k * ends[0][1] + k * k * k * ends[0][1];
    wipe(g, () => {
      g.beginPath();
      g.arc(bx, by, 4.5, 0, 7);
      g.fill();
    });
    glow(g, bx, by, k >= 1 ? 10 : 7, 1);
  },

  rerank(g, W, H, t) {
    const v = [0.5, 0.95, 0.35, 0.72];
    const to = [2, 0, 3, 1];
    const u = (t * 0.28) % 2;
    const p = u < 1 ? smooth(0.25, 0.75, u) : 1 - smooth(0.25, 0.75, u - 1);
    const x0 = W * 0.17;
    const w = W * 0.66;
    v.forEach((f, i) => {
      const y = 4 + lerp(i, to[i], p) * 11.5;
      const c = to[i] === 0 ? HOT : INK;
      const q = g.createLinearGradient(x0, 0, x0 + w * f, 0);
      q.addColorStop(0, c(0.95));
      q.addColorStop(1, c(0.35));
      g.fillStyle = INK(0.06);
      g.fillRect(x0, y, w, 8);
      g.fillStyle = q;
      g.fillRect(x0, y, w * f, 8);
      g.fillStyle = c(1);
      g.fillRect(x0 - 6, (y + 2) | 0, 3, 4);
    });
  },

  generate(g, W, H, t) {
    const x = W / 2 - 30;
    const y = 3;
    const w = 60;
    const h = 36;
    const q = g.createLinearGradient(x, y, x + w, y + h);
    q.addColorStop(0, INK(0.1));
    q.addColorStop(1, INK(0.5));
    g.fillStyle = q;
    rr(g, x, y, w, h, 5);
    g.fill();
    g.beginPath();
    g.moveTo(x + 12, y + h - 1);
    g.lineTo(x + 12, y + h + 8);
    g.lineTo(x + 24, y + h - 1);
    g.fillStyle = INK(0.45);
    g.fill();
    g.strokeStyle = INK(1);
    g.lineWidth = 1.2;
    rr(g, x, y, w, h, 5);
    g.stroke();
    const lines = [44, 38, 42, 24];
    const total = lines.reduce((a, b) => a + b);
    const n = ((t * 0.3) % 1.35) * total;
    let c = 0;
    lines.forEach((l, i) => {
      const s = clamp(n - c, 0, l);
      c += l;
      if (s > 0) {
        wipe(g, () => g.fillRect(x + 7, y + 6 + i * 7, s + 2, 4));
        g.fillStyle = INK(1);
        g.fillRect(x + 8, y + 7 + i * 7, s, 2);
      }
    });
    if (n > total) {
      wipe(g, () => g.fillRect(x + 34, y + 26, 9, 7));
      g.fillStyle = HOT(1);
      g.fillRect(x + 35, y + 27, 5, 4);
    }
  },
};

export const DOT_ART_NAMES = Object.keys(ART);

// The still frame used for reduced motion (same moment as the reference).
const STILL_TIME = 2.2;
const FRAME_MS = 33;

export default function DotArt({ name, cols = 110, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const draw = ART[name];
    if (!canvas || !draw) return undefined;

    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(canvas);
    const inkColour = css.getPropertyValue('--ink').trim();
    const hotColour = css.getPropertyValue('--orange').trim();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let small = null;
    let smallRows = 0;

    function paint(t) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.round(canvas.clientWidth * ratio);
      const H = Math.round(canvas.clientHeight * ratio);
      if (W < 2 || H < 2) return;
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const cell = W / cols;
      const rows = Math.max(1, Math.floor(H / cell));
      if (!small || smallRows !== rows) {
        const c = document.createElement('canvas');
        c.width = cols;
        c.height = rows;
        small = c.getContext('2d', { willReadFrequently: true });
        smallRows = rows;
      }
      small.clearRect(0, 0, cols, rows);
      small.save();
      draw(small, cols, rows, t);
      small.restore();

      const data = small.getImageData(0, 0, cols, rows).data;
      const size = cell * 0.8;
      const inkPath = new Path2D();
      const hotPath = new Path2D();
      for (let r = 0, i = 3; r < rows; r++) {
        for (let c = 0; c < cols; c++, i += 4) {
          const v = data[i];
          if (v > 4 && v / 255 > (B[(r & 7) * 8 + (c & 7)] + 0.5) / 64) {
            (data[i - 3] > 110 ? hotPath : inkPath).rect(c * cell, r * cell, size, size);
          }
        }
      }
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = inkColour;
      ctx.fill(inkPath);
      ctx.fillStyle = hotColour;
      ctx.fill(hotPath);
    }

    let raf = 0;
    let last = 0;
    function loop(now) {
      raf = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      last = now;
      paint(now / 1000);
    }
    const start = () => {
      if (!raf && !reduced) raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    paint(STILL_TIME);

    // Only animate while the artwork is on screen.
    const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    io.observe(canvas);
    const ro = new ResizeObserver(() => paint(reduced || !raf ? STILL_TIME : performance.now() / 1000));
    ro.observe(canvas);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
    };
  }, [name, cols]);

  return <canvas ref={ref} className={`dot-art ${className}`} aria-hidden="true" />;
}
