/* =========================================================
   js/motion.js — 60fps Tactile Motion & Fluidity Engine
   Gliding Nav Indicator · Subtle 3D Card Tilt · Staggered Reveals
   ========================================================= */

export function createNavGlider(navEl) {
  if (!navEl) return { sync: () => {} };
  let glider = navEl.querySelector('.nav-glider');
  if (!glider) {
    glider = document.createElement('span');
    glider.className = 'nav-glider';
    glider.setAttribute('aria-hidden', 'true');
    navEl.prepend(glider);
  }

  function sync(instant = false) {
    const active = navEl.querySelector('.nav-pill.active');
    if (!active) {
      glider.style.opacity = '0';
      return;
    }
    if (instant) glider.style.transition = 'none';
    glider.style.opacity = '1';
    glider.style.width = `${active.offsetWidth}px`;
    glider.style.transform = `translate3d(${active.offsetLeft - 3}px, 0, 0)`;
    if (instant) {
      glider.getBoundingClientRect();
      glider.style.transition = '';
    }
  }

  window.addEventListener('resize', () => sync(true), { passive: true });
  requestAnimationFrame(() => sync(true));
  return { sync };
}

export function initTactileTilt() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let activeCard = null;
  let raf = 0;
  let targetRx = 0;
  let targetRy = 0;

  function apply() {
    raf = 0;
    if (!activeCard) return;
    activeCard.style.setProperty('--rx', `${targetRx.toFixed(2)}deg`);
    activeCard.style.setProperty('--ry', `${targetRy.toFixed(2)}deg`);
  }

  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest('.tilt-card');
    if (activeCard && activeCard !== card) {
      activeCard.style.setProperty('--rx', '0deg');
      activeCard.style.setProperty('--ry', '0deg');
      activeCard = null;
    }
    if (!card) return;
    activeCard = card;
    const rect = card.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const py = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    targetRx = -py * 4.5;
    targetRy = px * 5.2;
    if (!raf) raf = requestAnimationFrame(apply);
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    if (activeCard) {
      activeCard.style.setProperty('--rx', '0deg');
      activeCard.style.setProperty('--ry', '0deg');
      activeCard = null;
    }
  }, { passive: true });
}

export function initHeroParallax() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = document.getElementById('hero-band');
  const art = stage?.querySelector('.hero-backdrop-art img');
  if (!stage || !art) return;

  stage.addEventListener('pointermove', (e) => {
    const rect = stage.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * -14;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * -10;
    art.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.04)`;
  }, { passive: true });

  stage.addEventListener('pointerleave', () => {
    art.style.transform = 'translate3d(0, 0, 0) scale(1.02)';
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
    el.style.setProperty('--stagger', `${Math.min(idx * 32, 320)}ms`);
    el.classList.remove('card-reveal');
    void el.offsetWidth;
    el.classList.add('card-reveal');
  });
}
