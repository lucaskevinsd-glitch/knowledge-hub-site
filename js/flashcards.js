/* =========================================================
   js/flashcards.js — Interactive 3D Flip Flashcards & Active Recall
   Auto-extracted from Skills/Notes + Custom Cards + Mastery Tracking
   ========================================================= */

import { escapeHtml } from './markdown.js';
import { pulseMotionClass, LAB_MOTION_TOKENS } from './motion.js';

const STORAGE_KEY = 'vibekb_flashcards_v1';

const BUILTIN_CARDS = [
  {
    id: 'fc-1',
    tag: 'Vibe Coding',
    front: '高质量 Vibe Coding 开工前必须明确哪 3 件事？',
    back: '1. 目标用户与核心高频场景（如 3 秒 ⌘K 检索）\n2. 受保护的生产行为与红线（写入 AGENTS.md）\n3. 最小交付切片（先数据流 → 再交互 → 最后视觉精修）'
  },
  {
    id: 'fc-2',
    tag: 'Design System',
    front: '前端审美「去 AI 味」最核心的色彩与排版法则是什么？',
    back: '• 炭墨深灰底色 (#0B0C0E) + 1px 低透明度细线 + 单一主强调色\n• 字体三角：几何展示体 + 杂志斜体衬线 + 等宽元数据\n• 杜绝全屏阻断粒子页与廉价紫青霓虹渐变卡片'
  },
  {
    id: 'fc-3',
    tag: 'Architecture',
    front: 'Cloudflare Pages + Workers 零成本架构如何防止前端改版破坏后端？',
    back: '将前端静态壳层与 Worker 定时采集管线（worker.mjs + KV + Cron）彻底解耦，前端自带 fallback JSON 离线兜底，并在测试中锁死 RSS 源配置。'
  },
  {
    id: 'fc-4',
    tag: 'Context Hygiene',
    front: '为什么不要把几百 KB 的静态 JSON 直接内联进 index.html？',
    back: '1. 拖慢首屏解析与渲染速度\n2. 每次让 AI Agent 读取 index.html 都会白白消耗大量上下文 Token\n3. 拆成独立 data/*.json 后可按需懒加载且结构清晰'
  },
  {
    id: 'fc-5',
    tag: 'Agent Skills',
    front: '一份高质量的 SKILL.md 应该包含哪四个标准区块？',
    back: '1. YAML Frontmatter（name / description）\n2. 激活条件（When to Use）\n3. 分步可执行工作流（Workflow）\n4. 反模式红线（Anti-Patterns）与验收命令（Verification）'
  },
  {
    id: 'fc-6',
    tag: 'Accessibility',
    front: 'WCAG AA 与 AAA 正文色彩对比度分别要求达到多少？',
    back: '• AA 级正常正文：≥ 4.5 : 1\n• AAA 级高对比度正文：≥ 7.0 : 1\n可用内置「开发者工具箱 → 配色对比度」实时校验。'
  }
];

export function computeMasteryStats(cards, ratings) {
  const total = cards.length;
  const mastered = cards.filter(c => (ratings[c.id] || 0) >= 3).length;
  const pct = total ? Math.round((mastered / total) * 100) : 0;
  return { total, mastered, pct };
}

export function filterFlashcards(cards, ratings, mode = 'all') {
  if (!Array.isArray(cards)) return [];
  if (mode === 'unmastered') {
    return cards.filter(c => (ratings?.[c.id] || 0) < 3);
  }
  return cards.slice();
}

export function createFlashcards({ container, onReview, onToast }) {
  if (!container) return null;
  let customCards = [];
  let ratings = {}; // id -> 1 (hard) | 2 (good) | 3 (mastered)
  let index = 0;
  let flipped = false;
  let filterMode = 'all'; // 'all' | 'unmastered'

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      customCards = Array.isArray(saved.customCards) ? saved.customCards : [];
      ratings = (saved.ratings && typeof saved.ratings === 'object') ? saved.ratings : {};
    }
  } catch {}

  const allCards = () => [...customCards, ...BUILTIN_CARDS];
  const visibleCards = () => filterFlashcards(allCards(), ratings, filterMode);

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ customCards, ratings })); } catch {}
  }

  function syncFaceA11y(cardEl) {
    if (!cardEl) return;
    cardEl.classList.toggle('is-flipped', flipped);
    cardEl.setAttribute('aria-pressed', flipped ? 'true' : 'false');
    const frontFace = cardEl.querySelector('.fc-front');
    const backFace = cardEl.querySelector('.fc-back');
    if (frontFace) frontFace.setAttribute('aria-hidden', flipped ? 'true' : 'false');
    if (backFace) {
      backFace.setAttribute('aria-hidden', flipped ? 'false' : 'true');
      backFace.querySelectorAll('button').forEach(btn => {
        btn.tabIndex = flipped ? 0 : -1;
      });
    }
  }

  function stepCard(delta) {
    const cards = visibleCards();
    if (!cards.length) return;
    flipped = false;
    index = (index + delta + cards.length) % cards.length;
    render({ focusCard: true });
  }

  function rateCurrent(score) {
    const cards = visibleCards();
    const cur = cards[index];
    if (!cur) return;
    ratings[cur.id] = score;
    persist();
    onReview && onReview(score);
    flipped = false;
    const nextVisible = visibleCards();
    if (!nextVisible.length) {
      index = 0;
    } else if (filterMode === 'unmastered' && score >= 3) {
      index = index % nextVisible.length;
    } else {
      index = (index + 1) % nextVisible.length;
    }
    render({ focusCard: true });
    const labels = { 1: '已标记「生疏」，稍后重点复习', 2: '已标记「一般」', 3: '已掌握！进度已更新' };
    onToast && onToast(labels[score] || '已记录');
  }

  function deleteCurrentCustom() {
    const cards = visibleCards();
    const cur = cards[index];
    if (!cur || !cur.id.startsWith('fc-custom-')) return;
    customCards = customCards.filter(c => c.id !== cur.id);
    delete ratings[cur.id];
    persist();
    flipped = false;
    const remaining = visibleCards();
    index = remaining.length ? Math.min(index, remaining.length - 1) : 0;
    render();
    onToast && onToast('已删除自定义闪卡');
  }

  function render({ focusCard = false } = {}) {
    const totalCards = allCards();
    const cards = visibleCards();
    if (index >= cards.length) index = 0;
    const cur = cards[index] || null;
    const stats = computeMasteryStats(totalCards, ratings);
    const isUnmasteredOnly = filterMode === 'unmastered';
    const isCustom = cur ? cur.id.startsWith('fc-custom-') : false;
    const curLevel = cur ? (ratings[cur.id] || 0) : 0;
    const levelText = curLevel === 3 ? '已掌握' : (curLevel === 2 ? '熟悉中' : (curLevel === 1 ? '需加强' : '新卡片'));

    container.innerHTML = `
      <div class="fc-wrap">
        <div class="fc-header-bar">
          <div class="fc-progress-info">
            <span class="panel-kicker">MASTERY // ${stats.mastered} / ${stats.total} (${stats.pct}%)</span>
            <div class="fc-bar-track" role="progressbar" aria-label="闪卡掌握进度" aria-valuemin="0" aria-valuemax="${stats.total}" aria-valuenow="${stats.mastered}" aria-valuetext="${stats.mastered} / ${stats.total} (${stats.pct}%)"><div class="fc-bar-fill fc-bar-liquid" style="width:${stats.pct}%"></div></div>
          </div>
          <div class="fc-nav-meta">
            <button type="button" class="btn-subtle${isUnmasteredOnly ? ' active' : ''}" id="fc-filter-toggle" aria-pressed="${isUnmasteredOnly ? 'true' : 'false'}">${isUnmasteredOnly ? '仅未掌握 ✓' : '仅未掌握'}</button>
            ${stats.mastered > 0 || Object.keys(ratings).length > 0 ? '<button type="button" class="btn-subtle" id="fc-reset-progress">重置进度</button>' : ''}
            <span class="mono-dim fc-count-flip" id="fc-count-flip">${cards.length ? `${index + 1} / ${cards.length}` : '0 / 0'}</span>
            <button type="button" class="btn-subtle" id="fc-prev" ${cards.length < 2 ? 'disabled' : ''}>← 上一张</button>
            <button type="button" class="btn-subtle" id="fc-next" ${cards.length < 2 ? 'disabled' : ''}>下一张 →</button>
          </div>
        </div>

        <div class="fc-stage">
          ${cur ? `
          <div class="fc-card${flipped ? ' is-flipped' : ''}" id="fc-card" tabindex="0" role="button" aria-pressed="${flipped ? 'true' : 'false'}" aria-label="翻转闪卡：${escapeHtml(cur.front)}">
            <div class="fc-face fc-front" aria-hidden="${flipped ? 'true' : 'false'}">
              <div class="fc-face-top">
                <span class="tool-badge">${escapeHtml(cur.tag)}</span>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="mini-tag">${levelText}</span>
                  ${isCustom ? '<button type="button" class="btn-subtle" id="fc-delete-custom" aria-label="删除此自定义闪卡">删除</button>' : ''}
                </div>
              </div>
              <div class="fc-question">${escapeHtml(cur.front)}</div>
              <div class="fc-hint">点击卡片或按 Space / Enter 翻转 · ← / → 切卡</div>
            </div>
            <div class="fc-face fc-back" aria-hidden="${flipped ? 'false' : 'true'}">
              <div class="fc-face-top">
                <span class="tool-tier">ANSWER</span>
                <span class="mini-tag">${escapeHtml(cur.tag)}</span>
              </div>
              <div class="fc-answer">${escapeHtml(cur.back).replace(/\n/g, '<br>')}</div>
              <div class="fc-rate-row">
                <button type="button" class="fc-rate-btn hard" data-fc-rate="1" tabindex="${flipped ? '0' : '-1'}">1 生疏</button>
                <button type="button" class="fc-rate-btn mid" data-fc-rate="2" tabindex="${flipped ? '0' : '-1'}">2 一般</button>
                <button type="button" class="fc-rate-btn easy" data-fc-rate="3" tabindex="${flipped ? '0' : '-1'}">3 熟练掌握 ✓</button>
              </div>
            </div>
          </div>` : `
          <div class="fc-card" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:28px;text-align:center;">
            <div class="fc-question">全部 ${stats.total} 张闪卡均已熟练掌握 ✓</div>
            <div class="fc-hint">可切换回全部卡片复习，或重置掌握进度开始新一轮主动回忆。</div>
            <div style="display:flex;gap:10px;margin-top:4px;">
              <button type="button" class="btn-primary-sm" id="fc-show-all">查看全部卡片</button>
              <button type="button" class="btn-subtle" id="fc-reset-empty">重置掌握进度</button>
            </div>
          </div>`}
        </div>

        <form class="fc-add-form" id="fc-add-form" novalidate>
          <input type="text" id="fc-new-front" placeholder="新增闪卡问题（正面）..." aria-label="闪卡正面问题" required>
          <input type="text" id="fc-new-back" placeholder="核心答案或要点（背面）..." aria-label="闪卡背面答案" required>
          <input type="text" id="fc-new-tag" class="kb-tag-input" placeholder="标签" aria-label="闪卡标签" value="Custom">
          <button type="submit" class="btn-primary-sm">+ 添加闪卡</button>
        </form>
      </div>
    `;

    const countEl = container.querySelector('#fc-count-flip');
    if (countEl && focusCard) {
      pulseMotionClass(countEl, 'is-flipping', LAB_MOTION_TOKENS.durSheet);
    }

    const cardEl = container.querySelector('#fc-card');
    if (cardEl) {
      cardEl.addEventListener('click', (e) => {
        const delBtn = e.target.closest('#fc-delete-custom');
        if (delBtn) {
          e.stopPropagation();
          deleteCurrentCustom();
          return;
        }
        const rateBtn = e.target.closest('[data-fc-rate]');
        if (rateBtn) {
          e.stopPropagation();
          rateCurrent(Number(rateBtn.getAttribute('data-fc-rate')));
          return;
        }
        flipped = !flipped;
        syncFaceA11y(cardEl);
      });

      cardEl.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        const onButton = !!e.target.closest('button');
        if ((e.key === ' ' || e.key === 'Enter') && !onButton) {
          e.preventDefault();
          flipped = !flipped;
          syncFaceA11y(cardEl);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepCard(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepCard(1);
          return;
        }
        if (flipped && (e.key === '1' || e.key === '2' || e.key === '3')) {
          e.preventDefault();
          rateCurrent(Number(e.key));
        }
      });

      if (focusCard) {
        try { cardEl.focus({ preventScroll: true }); } catch { cardEl.focus(); }
      }
    }

    container.querySelector('#fc-filter-toggle')?.addEventListener('click', () => {
      filterMode = filterMode === 'all' ? 'unmastered' : 'all';
      index = 0;
      flipped = false;
      render();
    });

    const resetProgress = () => {
      ratings = {};
      flipped = false;
      index = 0;
      persist();
      render();
      onToast && onToast('已重置全部闪卡掌握进度');
    };
    container.querySelector('#fc-reset-progress')?.addEventListener('click', resetProgress);
    container.querySelector('#fc-reset-empty')?.addEventListener('click', resetProgress);
    container.querySelector('#fc-show-all')?.addEventListener('click', () => {
      filterMode = 'all';
      index = 0;
      flipped = false;
      render();
    });

    container.querySelector('#fc-prev')?.addEventListener('click', () => stepCard(-1));
    container.querySelector('#fc-next')?.addEventListener('click', () => stepCard(1));

    container.querySelector('#fc-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const frontInput = container.querySelector('#fc-new-front');
      const backInput = container.querySelector('#fc-new-back');
      const tagInput = container.querySelector('#fc-new-tag');
      const front = frontInput.value.trim();
      const back = backInput.value.trim();
      const tag = tagInput.value.trim() || 'Custom';
      if (!front) {
        onToast && onToast('请先填写闪卡问题（正面）');
        frontInput.focus();
        return;
      }
      if (!back) {
        onToast && onToast('请先填写闪卡答案（背面）');
        backInput.focus();
        return;
      }
      customCards.unshift({ id: `fc-custom-${Date.now()}`, front, back, tag });
      persist();
      index = 0;
      flipped = false;
      render();
      onToast && onToast('已添加新闪卡');
    });
  }

  render();
  return { render };
}
