/* =========================================================
   js/motion.js — V13 Kinetic Commercial Motion Engine
   Interactive Swiss Hero Canvas · Magnetic CTAs · Scroll Reveals
   ========================================================= */

export const LAB_MOTION_TOKENS = Object.freeze({
  spring: 'cubic-bezier(0.22, 1, 0.36, 1)',
  easeOut: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  durFast: 150,
  durMed: 180,
  durModal: 200,
  durSheet: 240,
  durReduced: 120
});

export function prefersReducedMotion() {
  return Boolean(
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const pulseTimers = new WeakMap();

/**
 * Applies a transient motion class to an element and cleans up its timer safely.
 * Under prefers-reduced-motion, still applies the class briefly so CSS reduced-motion
 * opacity-only rules can run without transform jitter.
 */
export function pulseMotionClass(el, className, durationMs = LAB_MOTION_TOKENS.durMed) {
  if (!el || !el.classList || !className) return;
  const prev = pulseTimers.get(el);
  if (prev) clearTimeout(prev);
  el.classList.remove(className);
  // Trigger reflow only when in a real DOM element with offsetWidth
  if (typeof el.offsetWidth === 'number') void el.offsetWidth;
  el.classList.add(className);
  const ms = prefersReducedMotion() ? Math.min(durationMs, LAB_MOTION_TOKENS.durReduced) : durationMs;
  const timer = setTimeout(() => {
    pulseTimers.delete(el);
    el.classList.remove(className);
  }, Math.max(0, ms));
  if (typeof timer.unref === 'function') timer.unref();
  pulseTimers.set(el, timer);
}

/**
 * Pure helper to compute clamped magnetic button offset for a pointer position.
 * Guards against zero-size rects and non-finite inputs.
 */
export function computeMagneticOffset({ clientX, clientY, rect, maxX = 10, maxY = 8 } = {}) {
  if (!rect || !Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) {
    return { dx: 0, dy: 0 };
  }
  const nx = Math.max(-0.5, Math.min(0.5, (clientX - rect.left) / rect.width - 0.5));
  const ny = Math.max(-0.5, Math.min(0.5, (clientY - rect.top) / rect.height - 0.5));
  return {
    dx: Number((nx * maxX).toFixed(1)),
    dy: Number((ny * maxY).toFixed(1))
  };
}

const posterInstances = new WeakMap();

/**
 * Interactive Bauhaus / Swiss Kinetic Poster Canvas inside the Hero.
 * Crisp architectural rings, crosshairs, orbital vermilion node, cursor-reactive.
 * Respects prefers-reduced-motion, pauses when hidden/offscreen, and cleans up on destroy.
 */
export function initHeroPosterCanvas(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return { destroy: () => {}, resize: () => {}, renderFrame: () => {} };
  }
  const prev = posterInstances.get(canvas);
  if (prev) prev.destroy();

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { destroy: () => {}, resize: () => {}, renderFrame: () => {} };
  }

  let w = 0, h = 0, t = 0;
  let mx = 0.5, my = 0.5, tx = 0.5, ty = 0.5;
  let active = false;
  let rafId = 0;
  let destroyed = false;

  function isCanvasVisible() {
    if (destroyed || !canvas.isConnected) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    return w > 0 && h > 0;
  }

  function resize() {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) {
      w = 0;
      h = 0;
      return;
    }
    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    w = rect.width;
    h = rect.height;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawFrame() {
    if (w <= 0 || h <= 0) return;
    const reduce = prefersReducedMotion();
    if (!reduce) t += 0.008;
    mx += (tx - mx) * (reduce ? 1 : 0.08);
    my += (ty - my) * (reduce ? 1 : 0.08);

    const isDark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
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
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = isDark ? 'rgba(243,241,236,0.62)' : 'rgba(17,17,17,0.62)';
    ctx.fillText(`POS ${String(Math.round(mx * 100)).padStart(2, '0')}.${String(Math.round(my * 100)).padStart(2, '0')} // ${active ? 'TRACKING' : 'ORBIT'}`, 16, h - 14);
    ctx.fillText('FIG. 01 — VIBE SYSTEM', 16, 22);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function tick() {
    rafId = 0;
    if (!isCanvasVisible()) return;
    drawFrame();
    if (!prefersReducedMotion()) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function ensureRunning() {
    if (destroyed) return;
    if (!isCanvasVisible()) {
      stopLoop();
      return;
    }
    if (prefersReducedMotion()) {
      stopLoop();
      drawFrame();
      return;
    }
    if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  }

  const onPointerMove = (e) => {
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect();
    tx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    ty = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    active = true;
    ensureRunning();
  };

  const onPointerLeave = () => {
    active = false;
    tx = 0.56;
    ty = 0.44;
    ensureRunning();
  };

  const onResize = () => {
    resize();
    ensureRunning();
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      stopLoop();
    } else {
      resize();
      ensureRunning();
    }
  };

  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerleave', onPointerLeave, { passive: true });
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onResize, { passive: true });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      resize();
      ensureRunning();
    });
    ro.observe(canvas);
  }

  let mo = null;
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
    mo = new MutationObserver(() => {
      drawFrame();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stopLoop();
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', onResize);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    if (ro) { ro.disconnect(); ro = null; }
    if (mo) { mo.disconnect(); mo = null; }
    if (posterInstances.get(canvas) === api) {
      posterInstances.delete(canvas);
    }
  }

  const api = { destroy, resize, renderFrame: drawFrame };
  posterInstances.set(canvas, api);

  resize();
  ensureRunning();
  return api;
}

let magneticCleanup = null;

/**
 * React Bits style Magnetic CTA Buttons.
 * Idempotent, ignores coarse touch pointers, and avoids child-to-child pointerout flicker.
 */
export function initMagneticButtons() {
  if (prefersReducedMotion()) return { destroy: () => {} };
  if (magneticCleanup) return { destroy: magneticCleanup };
  if (typeof document === 'undefined') return { destroy: () => {} };

  const getBtn = (target) => (target && typeof target.closest === 'function' ? target.closest('.magnetic-btn') : null);

  const onPointerMove = (e) => {
    if (e.pointerType === 'touch') return;
    const btn = getBtn(e.target);
    if (!btn) return;
    const { dx, dy } = computeMagneticOffset({
      clientX: e.clientX,
      clientY: e.clientY,
      rect: btn.getBoundingClientRect()
    });
    btn.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  };

  const onPointerOut = (e) => {
    const btn = getBtn(e.target);
    if (!btn) return;
    if (e.relatedTarget && btn.contains(e.relatedTarget)) return;
    btn.style.transform = '';
  };

  const onPointerCancel = (e) => {
    const btn = getBtn(e.target);
    if (btn) btn.style.transform = '';
  };

  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerout', onPointerOut, { passive: true });
  document.addEventListener('pointercancel', onPointerCancel, { passive: true });

  magneticCleanup = () => {
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerout', onPointerOut);
    document.removeEventListener('pointercancel', onPointerCancel);
    magneticCleanup = null;
  };

  return { destroy: magneticCleanup };
}

export function triggerViewEntrance(container) {
  if (!container) return;
  container.classList.remove('view-enter');
  if (prefersReducedMotion()) return;
  void container.offsetWidth;
  container.classList.add('view-enter');
}

export function staggerCards(selector = '.kb-section:not([hidden]) .skill-card, .kb-section:not([hidden]) .tool-card, .kb-section:not([hidden]) .project-card, .kb-section:not([hidden]) .news-item, .labs-dock-section:not([hidden]) .lab-tile') {
  if (typeof document === 'undefined') return;
  const els = Array.from(document.querySelectorAll(selector));
  if (!els.length) return;
  const reduce = prefersReducedMotion();
  for (let idx = 0; idx < els.length; idx++) {
    const el = els[idx];
    el.classList.remove('card-reveal');
    if (reduce) {
      el.style.removeProperty('--stagger');
    } else {
      el.style.setProperty('--stagger', `${Math.min(idx * 30, 300)}ms`);
    }
  }
  if (reduce) return;
  // Single layout flush for the whole batch instead of N forced synchronous reflows
  void els[0].offsetWidth;
  for (let idx = 0; idx < els.length; idx++) {
    els[idx].classList.add('card-reveal');
  }
}

// Keep backwards-compatible named exports
export function createNavGlider() { return { sync: () => {} }; }
export function initTactileTilt() {}
export function initHeroParallax() {}
