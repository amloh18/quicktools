/* ============================================================
   QuickDoc tools — landing mosaic
   A slow tiled mosaic over a moving wave. This is a self-contained
   canvas version of the React Bits Pro "Mosaic" pattern, because
   this app has no React or build step. It uses the paper/accent
   design tokens, pauses off screen, and stops for reduced motion.
   ============================================================ */
'use strict';

(function () {
  const TILE = 44;
  let canvas = null;
  let ctx = null;
  let frame = 0;
  let start = 0;
  let dpr = 1;
  let width = 0;
  let height = 0;
  let targetX = 0.5;
  let targetY = 0.38;
  let pointerX = 0.5;
  let pointerY = 0.38;
  let reduced = false;

  const palette = [
    [0, 40, 192],    // logo royal cobalt blue
    [131, 176, 244], // luminous slate-sky blue accent
    [28, 124, 82],   // sage green
    [40, 52, 72],    // deep charcoal slate
    [148, 163, 184], // cool slate mist
  ];
  const isDarkTheme = () => {
    const scheme = document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') || '';
    if (scheme === 'dark') return true;
    if (scheme === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  };

  function mixColor(pos) {
    const wrapped = ((pos % palette.length) + palette.length) % palette.length;
    const i0 = Math.floor(wrapped);
    const i1 = (i0 + 1) % palette.length;
    const frac = wrapped - i0;
    const s = frac * frac * (3 - 2 * frac);
    const a = palette[i0];
    const b = palette[i1];
    return [
      Math.round(a[0] + (b[0] - a[0]) * s),
      Math.round(a[1] + (b[1] - a[1]) * s),
      Math.round(a[2] + (b[2] - a[2]) * s),
    ];
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function paint(now) {
    if (!ctx) return;
    const t = start === 0 ? 0 : (now - start) / 1000;
    pointerX += (targetX - pointerX) * 0.08;
    pointerY += (targetY - pointerY) * 0.08;
    ctx.clearRect(0, 0, width, height);

    const tile = width < 640 ? 34 : TILE;
    const cols = Math.ceil(width / tile) + 1;
    const rows = Math.ceil(height / tile) + 1;

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const x = col * tile;
        const y = row * tile;
        const nx = (x + tile * 0.5) / Math.max(width, 1);
        const ny = (y + tile * 0.5) / Math.max(height, 1);
        const rawWave =
          Math.sin(nx * 6.2 + t * 0.72) * 0.42 +
          Math.cos(ny * 7.4 - t * 0.54) * 0.36 +
          Math.sin((nx - ny) * 8.5 + t * 0.42) * 0.22;
        const level = Math.max(0, Math.min(1, (rawWave + 1) * 0.5));
        const dx = nx - pointerX;
        const dy = ny - pointerY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const near = Math.max(0, 1 - dist * 2.1);
        const ripple = near * near;
        const colorPos = level * (palette.length - 1) + Math.sin(t * 0.18 + nx * 2) * 0.45 + ripple * 0.85;
        const pick = mixColor(colorPos);
        const alpha = 0.025 + level * 0.07 + ripple * 0.085;
        ctx.fillStyle = `rgba(${pick[0]},${pick[1]},${pick[2]},${alpha.toFixed(3)})`;
        ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);

        if (level > 0.72 || ripple > 0.35) {
          ctx.fillStyle = `rgba(255,255,255,${(0.12 + ripple * 0.18).toFixed(3)})`;
          ctx.fillRect(x + 1, y + 1, tile - 2, 1);
        }
      }
    }

    const dark = isDarkTheme();
    const bgRgb = dark ? '30,36,48' : '246,248,252';
    const vignette = ctx.createRadialGradient(
      width * 0.5, height * 0.38, Math.min(width, height) * 0.16,
      width * 0.5, height * 0.48, Math.max(width, height) * 0.76,
    );
    vignette.addColorStop(0, `rgba(${bgRgb},${dark ? '.28' : '.18'})`);
    vignette.addColorStop(0.55, `rgba(${bgRgb},${dark ? '.18' : '.08'})`);
    vignette.addColorStop(1, `rgba(${bgRgb},${dark ? '.68' : '.52'})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  function loop(now) {
    if (!canvas || reduced) return;
    paint(now);
    frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function mount(el) {
    if (canvas === el) return;
    stop();
    canvas = el;
    ctx = canvas.getContext('2d', { alpha: true });
    reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    resize();
    start = performance.now();
    if (reduced) paint(start);
    else frame = requestAnimationFrame(loop);
  }

  function unmount() {
    stop();
    canvas = null;
    ctx = null;
  }

  function sync() {
    const el = document.getElementById('mosaicBg');
    if (el) {
      if (canvas !== el) mount(el);
    } else if (canvas) {
      unmount();
    }
  }

  function onPointer(event) {
    if (!canvas) return;
    targetX = event.clientX / Math.max(window.innerWidth, 1);
    targetY = event.clientY / Math.max(window.innerHeight, 1);
  }

  function boot() {
    sync();
    const app = document.getElementById('app');
    if (app && window.MutationObserver) new MutationObserver(sync).observe(app, { childList: true });
    window.addEventListener('resize', () => {
      if (!canvas) return;
      resize();
      if (reduced) paint(start);
    });
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!canvas) return;
      if (document.hidden) stop();
      else if (!reduced && !frame) frame = requestAnimationFrame(loop);
    });
    window.addEventListener('qd:render', sync);
    window.addEventListener('qd:themechange', () => {
      if (canvas) paint(reduced ? start : performance.now());
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.QDMosaic = { sync };
})();
