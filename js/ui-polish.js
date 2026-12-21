/* ==========================================================================
   js/ui-polish.js — P1 Information Architecture & Visual Motion Polish
   Sticky Overview Anchor Scroll-Spy · Tactile Specular Card Sheen
   Isolated from js/app.js to stay conflict-free with interaction/engineering work.
   ========================================================================== */

const SECTION_META = [
  { id: 'sec-skills', label: 'Agent Skills' },
  { id: 'sec-tools', label: 'AI 工具雷达' },
  { id: 'sec-notes', label: '工程笔记' },
  { id: 'sec-news', label: '全球资讯' }
];

function initOverviewAnchorBar() {
  const bar = document.getElementById('overview-anchor-bar');
  const hero = document.getElementById('hero-band');
  const currentLabel = document.getElementById('oa-current-label');
  const topBtn = document.getElementById('oa-top-btn');
  if (!bar || !hero) return;

  const pills = Array.from(bar.querySelectorAll('[data-spy-target]'));
  const sections = SECTION_META
    .map((meta) => ({ ...meta, el: document.getElementById(meta.id) }))
    .filter((item) => item.el);

  function syncVisibility() {
    bar.hidden = hero.hidden;
  }

  function setActive(sectionId) {
    for (const pill of pills) {
      const isMatch = pill.dataset.spyTarget === sectionId;
      pill.classList.toggle('is-active', isMatch);
      if (isMatch) {
        pill.setAttribute('aria-current', 'true');
      } else {
        pill.removeAttribute('aria-current');
      }
    }
    const found = SECTION_META.find((m) => m.id === sectionId);
    if (found && currentLabel) {
      currentLabel.textContent = found.label;
    }
  }

  function updateScrollSpy() {
    if (bar.hidden) return;
    const offset = 150;
    let activeId = sections[0]?.id;
    for (const item of sections) {
      if (item.el.hidden) continue;
      const top = item.el.getBoundingClientRect().top;
      if (top <= offset) {
        activeId = item.id;
      }
    }
    if (activeId) setActive(activeId);
    bar.classList.toggle('is-stuck', window.scrollY > 360);
  }

  // Smooth anchor scroll for overview pills and hero "浏览知识库" link
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-spy-target], [data-overview-jump]');
    if (!trigger) return;
    const targetId = trigger.dataset.spyTarget || trigger.dataset.overviewJump;
    const target = targetId && document.getElementById(targetId);
    if (!target || target.hidden) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(targetId);
  });

  if (topBtn) {
    topBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Keep anchor bar visibility synchronized with Overview view state
  const observer = new MutationObserver(syncVisibility);
  observer.observe(hero, { attributes: true, attributeFilter: ['hidden'] });
  syncVisibility();

  let rafId = 0;
  window.addEventListener('scroll', () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      updateScrollSpy();
    });
  }, { passive: true });

  updateScrollSpy();
}

function initCardSpecularSheen() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;

  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest('.skill-card, .tool-card, .project-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    card.style.setProperty('--mx', `${x.toFixed(1)}%`);
    card.style.setProperty('--my', `${y.toFixed(1)}%`);
  }, { passive: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initOverviewAnchorBar();
    initCardSpecularSheen();
  });
} else {
  initOverviewAnchorBar();
  initCardSpecularSheen();
}
