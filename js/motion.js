/* =========================================================
   js/motion.js — V13 Kinetic Commercial Motion Engine
   Interactive Swiss Hero Canvas · Magnetic CTAs · Scroll Reveals
   ========================================================= */

/**
 * Interactive Bauhaus / Swiss Kinetic Poster Canvas inside the Hero.
 * Crisp architectural rings, crosshairs, orbital vermilion node, cursor-reactive.
 */
export function initHeroPosterCanvas(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let w = 0, h = 0, t = 0;
  let mx = 0.5, my = 0.5, tx = 0.5, ty = 0.5;
  let active = false;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = rect.width;
    h = rect.height;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    tx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    ty = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    active = true;
  }, { passive: true });

  canvas.addEventListener('pointerleave', () => {
    active = false;
    tx = 0.56;
    ty = 0.44;
  }, { passive: true });

  window.addEventListener('resize', resize, { passive: true });
  resize();

  function frame() {
    if (w > 0 && h > 0) {
      if (!reduce) t += 0.008;
      mx += (tx - mx) * 0.08;
      my += (ty - my) * 0.08;

      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const ink = isDark ? 'rgba(243, 241, 236, 0.14)' : 'rgba(17, 17, 17, 0.11)';
      const inkStrong = isDark ? 'rgba(243, 241, 236, 0.55)' : 'rgba(17, 17, 17, 0.72)';
      const accent = isDark ? '#FF5542' : '#E63928';

      ctx.clearRect(0, 0, w, h);

      // Subtle architectural grid
      const step = 32;
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(17,17,17,0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = step; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let y = step; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();

      const cx = w * (0.5 + (mx - 0.5) * 0.14);
      const cy = h * (0.5 + (my - 0.5) * 0.14);
      const baseR = Math.min(w, h) * 0.34;

      // Crosshair axes
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(cx, 16); ctx.lineTo(cx, h - 16);
      ctx.moveTo(16, cy); ctx.lineTo(w - 16, cy);
      ctx.stroke();

      // Concentric Swiss geometric circles
      ctx.strokeStyle = inkStrong;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Rotating precision arc
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.72, t, t + Math.PI * 0.75);
      ctx.stroke();

      // Solid Bauhaus vermilion focal disc (subtle parallax counter-shift)
      const discX = w * 0.5 + (0.5 - mx) * 26 + Math.cos(t * 0.7) * 8;
      const discY = h * 0.5 + (0.5 - my) * 26 + Math.sin(t * 0.7) * 8;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(discX, discY, baseR * 0.34, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting satellite dot
      const ox = cx + Math.cos(t * 1.4) * baseR;
      const oy = cy + Math.sin(t * 1.4) * baseR;
      ctx.fillStyle = isDark ? '#F3F1EC' : '#111111';
      ctx.beginPath();
      ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Live Swiss coordinate readout
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = isDark ? 'rgba(243,241,236,0.5)' : 'rgba(17,17,17,0.5)';
      ctx.fillText(`POS ${String(Math.round(mx * 100)).padStart(2, '0')}.${String(Math.round(my * 100)).padStart(2, '0')} // ${active ? 'TRACKING' : 'ORBIT'}`, 16, h - 14);
      ctx.fillText('FIG. 01 — VIBE SYSTEM', 16, 22);
    }
    requestAnimationFrame(frame);
  }
  frame();
}

/**
 * React Bits style Magnetic CTA Buttons
 */
export function initMagneticButtons() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('pointermove', (e) => {
    const btn = e.target.closest('.magnetic-btn');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const dx = ((e.clientX - r.left) / r.width - 0.5) * 10;
    const dy = ((e.clientY - r.top) / r.height - 0.5) * 8;
    btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    const btn = e.target.closest('.magnetic-btn');
    if (btn) btn.style.transform = '';
  }, { passive: true });
}

export function triggerViewEntrance(container) {
  if (!container) return;
  container.classList.remove('view-enter');
  void container.offsetWidth;
  container.classList.add('view-enter');
}

export function staggerCards(selector = '.kb-section:not([hidden]) .skill-card, .kb-section:not([hidden]) .tool-card, .kb-section:not([hidden]) .project-card, .kb-section:not([hidden]) .news-item, .labs-dock-section:not([hidden]) .lab-tile') {
  const els = document.querySelectorAll(selector);
  els.forEach((el, idx) => {
    el.style.setProperty('--stagger', `${Math.min(idx * 30, 300)}ms`);
    el.classList.remove('card-reveal');
    void el.offsetWidth;
    el.classList.add('card-reveal');
  });
}

// Keep backwards-compatible named exports
export function createNavGlider() { return { sync: () => {} }; }
export function initTactileTilt() {}
export function initHeroParallax() {}
