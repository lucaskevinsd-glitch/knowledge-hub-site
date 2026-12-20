/* =========================================================
   js/flashcards.js — Interactive 3D Flip Flashcards & Active Recall
   Auto-extracted from Skills/Notes + Custom Cards + Mastery Tracking
   ========================================================= */

import { escapeHtml } from './markdown.js';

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

export function createFlashcards({ container, onReview, onToast }) {
  if (!container) return null;
  let customCards = [];
  let ratings = {}; // id -> 1 (hard) | 2 (good) | 3 (mastered)
  let index = 0;
  let flipped = false;

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      customCards = Array.isArray(saved.customCards) ? saved.customCards : [];
      ratings = (saved.ratings && typeof saved.ratings === 'object') ? saved.ratings : {};
    }
  } catch {}

  const allCards = () => [...customCards, ...BUILTIN_CARDS];

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ customCards, ratings })); } catch {}
  }

  function rateCurrent(score) {
    const cards = allCards();
    const cur = cards[index];
    if (!cur) return;
    ratings[cur.id] = score;
    persist();
    onReview && onReview(score);
    flipped = false;
    index = (index + 1) % cards.length;
    render();
    const labels = { 1: '已标记「生疏」，稍后重点复习', 2: '已标记「一般」', 3: '已掌握！进度已更新' };
    onToast && onToast(labels[score] || '已记录');
  }

  function render() {
    const cards = allCards();
    if (index >= cards.length) index = 0;
    const cur = cards[index];
    const stats = computeMasteryStats(cards, ratings);
    const curLevel = ratings[cur.id] || 0;
    const levelText = curLevel === 3 ? '已掌握' : (curLevel === 2 ? '熟悉中' : (curLevel === 1 ? '需加强' : '新卡片'));

    container.innerHTML = `
      <div class="fc-wrap">
        <div class="fc-header-bar">
          <div class="fc-progress-info">
            <span class="panel-kicker">MASTERY // ${stats.mastered} / ${stats.total} (${stats.pct}%)</span>
            <div class="fc-bar-track"><div class="fc-bar-fill" style="width:${stats.pct}%"></div></div>
          </div>
          <div class="fc-nav-meta">
            <span class="mono-dim">${index + 1} / ${cards.length}</span>
            <button type="button" class="btn-subtle" id="fc-prev">← 上一张</button>
            <button type="button" class="btn-subtle" id="fc-next">下一张 →</button>
          </div>
        </div>

        <div class="fc-stage">
          <div class="fc-card${flipped ? ' is-flipped' : ''}" id="fc-card" tabindex="0" role="button" aria-label="翻转闪卡">
            <div class="fc-face fc-front">
              <div class="fc-face-top">
                <span class="tool-badge">${escapeHtml(cur.tag)}</span>
                <span class="mini-tag">${levelText}</span>
              </div>
              <div class="fc-question">${escapeHtml(cur.front)}</div>
              <div class="fc-hint">点击卡片翻转查看答案</div>
            </div>
            <div class="fc-face fc-back">
              <div class="fc-face-top">
                <span class="tool-tier">ANSWER</span>
                <span class="mini-tag">${escapeHtml(cur.tag)}</span>
              </div>
              <div class="fc-answer">${escapeHtml(cur.back).replace(/\n/g, '<br>')}</div>
              <div class="fc-rate-row">
                <button type="button" class="fc-rate-btn hard" data-fc-rate="1">生疏</button>
                <button type="button" class="fc-rate-btn mid" data-fc-rate="2">一般</button>
                <button type="button" class="fc-rate-btn easy" data-fc-rate="3">熟练掌握 ✓</button>
              </div>
            </div>
          </div>
        </div>

        <form class="fc-add-form" id="fc-add-form">
          <input type="text" id="fc-new-front" placeholder="新增闪卡问题（正面）..." required>
          <input type="text" id="fc-new-back" placeholder="核心答案或要点（背面）..." required>
          <input type="text" id="fc-new-tag" class="kb-tag-input" placeholder="标签" value="Custom">
          <button type="submit" class="btn-primary-sm">+ 添加闪卡</button>
        </form>
      </div>
    `;

    const cardEl = container.querySelector('#fc-card');
    cardEl.addEventListener('click', (e) => {
      const rateBtn = e.target.closest('[data-fc-rate]');
      if (rateBtn) {
        e.stopPropagation();
        rateCurrent(Number(rateBtn.getAttribute('data-fc-rate')));
        return;
      }
      flipped = !flipped;
      cardEl.classList.toggle('is-flipped', flipped);
    });

    container.querySelector('#fc-prev').addEventListener('click', () => {
      flipped = false;
      index = (index - 1 + cards.length) % cards.length;
      render();
    });

    container.querySelector('#fc-next').addEventListener('click', () => {
      flipped = false;
      index = (index + 1) % cards.length;
      render();
    });

    container.querySelector('#fc-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const front = container.querySelector('#fc-new-front').value.trim();
      const back = container.querySelector('#fc-new-back').value.trim();
      const tag = container.querySelector('#fc-new-tag').value.trim() || 'Custom';
      if (!front || !back) return;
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
