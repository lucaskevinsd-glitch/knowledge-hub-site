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
  const pillsWrap = bar.querySelector('.overview-anchor-pills');
  const sections = SECTION_META
    .map((meta) => ({ ...meta, el: document.getElementById(meta.id) }))
    .filter((item) => item.el);

  function syncVisibility() {
    bar.hidden = hero.hidden;
  }

  function syncOverflowHint() {
    if (!pillsWrap) return;
    pillsWrap.classList.toggle('is-overflowing', pillsWrap.scrollWidth > pillsWrap.clientWidth + 1);
  }

  let lastActiveId = null;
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
    // Narrow screens: keep the active pill visible in the horizontal rail
    if (pillsWrap && sectionId !== lastActiveId && pillsWrap.scrollWidth > pillsWrap.clientWidth + 1) {
      const activePill = pills.find((p) => p.dataset.spyTarget === sectionId);
      if (activePill) {
        const targetLeft = activePill.offsetLeft - (pillsWrap.clientWidth - activePill.offsetWidth) / 2;
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        pillsWrap.scrollTo({ left: Math.max(0, targetLeft), behavior: reduce ? 'auto' : 'smooth' });
      }
    }
    lastActiveId = sectionId;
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

  const pillsContainer = bar.querySelector('.overview-anchor-pills');

  function syncAnchorScrollHint() {
    if (!pillsContainer) return;
    const maxScroll = pillsContainer.scrollWidth - pillsContainer.clientWidth;
    const hasOverflow = maxScroll > 4;
    bar.classList.toggle('has-scroll-left', hasOverflow && pillsContainer.scrollLeft > 4);
    bar.classList.toggle('has-scroll-right', hasOverflow && pillsContainer.scrollLeft < maxScroll - 4);
  }

  if (pillsContainer) {
    pillsContainer.addEventListener('scroll', syncAnchorScrollHint, { passive: true });
    window.addEventListener('resize', syncAnchorScrollHint, { passive: true });
    syncAnchorScrollHint();
  }

  // Keep anchor bar visibility synchronized with Overview view state
  const observer = new MutationObserver(() => {
    syncVisibility();
    syncAnchorScrollHint();
  });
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

  syncOverflowHint();
  window.addEventListener('resize', syncOverflowHint, { passive: true });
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

function initExternalProjectBadges() {
  const grid = document.getElementById('grid-projects');
  if (!grid) return;

  function annotateCards() {
    const cards = grid.querySelectorAll('.project-card');
    for (const card of cards) {
      if (card.dataset.destAnnotated === 'true') continue;
      const linkRow = card.querySelector('.project-link');
      if (!linkRow) continue;

      const extLink = linkRow.querySelector('a[href]');
      if (extLink) {
        let host = '';
        try {
          host = new URL(extLink.href).hostname;
        } catch {
          host = extLink.getAttribute('href') || '';
        }
        extLink.setAttribute('title', `新标签页打开外部站点：${extLink.href}`);
        extLink.setAttribute('aria-label', `在新标签页打开外部站点 ${host}`);

        const badge = document.createElement('span');
        badge.className = 'project-dest-badge is-external';
        badge.textContent = `外链 · ${host} · 新标签页`;
        badge.title = `点击链接将跳转到外部站点 ${host}`;
        linkRow.appendChild(badge);
        card.dataset.destType = 'external';
      } else {
        const badge = document.createElement('span');
        badge.className = 'project-dest-badge is-internal';
        badge.textContent = '站内详情 · 抽屉阅读';
        badge.title = '点击卡片在当前页面打开项目架构详情';
        linkRow.appendChild(badge);
        card.dataset.destType = 'internal';
      }
      card.dataset.destAnnotated = 'true';
    }
  }

  const observer = new MutationObserver(annotateCards);
  observer.observe(grid, { childList: true });
  annotateCards();
}

function initAllPolish() {
  initOverviewAnchorBar();
  initCardSpecularSheen();
  initExternalProjectBadges();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAllPolish);
} else {
  initAllPolish();
}
