/* =========================================================
   js/app.js — VIBE.KB Flagship Studio Controller (ES Module)
   Preserves protected Cloudflare Worker RSS pipeline
   ========================================================= */

import { escapeHtml, estimateReadTime, mdToHtml } from './markdown.js';
import { createKnowledgeGraph } from './graph.js';
import { createSandbox } from './sandbox.js';
import { createToolbox } from './toolbox.js';
import { createSoundscape } from './soundscape.js';
import { createKanban } from './tasks.js';
import { createDiagramStudio } from './diagram.js';
import { createSkillForger } from './skill-builder.js';
import { createFlashcards } from './flashcards.js';
import { createSpatialCanvas } from './canvas.js';
import { createVibeTerminal } from './terminal.js';
import { searchItems, highlightText, highlightElement } from './search.js';
import { initHeroPosterCanvas, initMagneticButtons, triggerViewEntrance, staggerCards } from './motion.js';
import { APP_VIEWS, MODAL_IDS, resolveShortcut, parseHashRoute } from './shortcuts.js';
import { emptyStateHtml, heroStatsModel } from './ui-state.js';
import { createWorkbench } from './workbench.js';
import {
  computeReadingProgress,
  selectTocHeadings,
  findActiveHeadingId,
  computeDrawerScrollTarget,
  shouldShowDrawerBackTop
} from './drawer-nav.js';

/* ===== PROTECTED RSS WORKER CONFIG ===== */
const RSS_WORKER_URL = 'https://knowledge-hub-rss.fjony5754.workers.dev';
const NEWS_CATEGORIES = ['全部', 'AI', '科技', '财经', '股票/投资', '编程'];

/* ===== STORAGE KEYS ===== */
const KEYS = {
  theme: 'vibekb_theme_v12',
  accent: 'vibekb_accent',
  saved: 'vibekb_saved_v1',
  notes: 'vibekb_local_notes_v1',
  recent: 'vibekb_recent_v1',
  prompts: 'vibekb_custom_prompts_v1',
  proseSize: 'vibekb_prose_size_v1',
  activity: 'vibekb_activity_v1',
  localSkills: 'vibekb_local_skills_v1',
  sidebar: 'vibekb_sidebar_collapsed'
};

const DEFAULT_PROMPTS = [
  {
    id: 'tpl-ui-redesign',
    category: 'UI / VIBE DESIGN',
    title: 'Vibe UI 审美重构提示词',
    defaults: { '项目名': '我的个人知识库', '目标风格': '极简深色工作室 + 暖琥珀点缀', '核心痛点': '卡片太像 AI 模板、缺乏交互感' },
    body: '你是一名顶级设计工程师（Design Engineer）。请全面重构「{{项目名}}」的 UI 与交互：\n\n1. **视觉方向**：采用 {{目标风格}}，彻底消除廉价渐变与模板感，建立清晰的字体层级与 1px 细线空间秩序。\n2. **核心问题修复**：重点解决「{{核心痛点}}」。\n3. **交互升级**：增加命令面板（⌘K）、滑出阅读抽屉、微交互反馈与明暗主题切换。\n4. **输出要求**：直接给出可直接运行的 HTML / CSS / JS 实现，并在完成后自查移动端适配。'
  },
  {
    id: 'tpl-skill-distill',
    category: 'AGENT SKILLS',
    title: '长文档蒸馏成 Agent Skill',
    defaults: { '主题': '前端性能优化工作流', '适用工具': 'Claude Code / Cursor', '输入来源': '项目踩坑记录与官方文档' },
    body: '请将关于「{{主题}}」的「{{输入来源}}」蒸馏为一份可直接给 {{适用工具}} 使用的 `SKILL.md`：\n\n- **Trigger Conditions**：明确何时自动激活该 Skill\n- **Step-by-Step Workflow**：拆分为 3~6 个可执行步骤，每步附验收标准\n- **Anti-Patterns**：列出 5 条最容易踩的坑并给出替代写法\n- **Output Contract**：规定最终交付格式与自检清单'
  },
  {
    id: 'tpl-bug-rootcause',
    category: 'DEBUGGING',
    title: '复杂 Bug 根因定位',
    defaults: { '报错现象': '页面刷新后状态丢失且接口重复请求', '技术栈': 'Vanilla ES Modules + Cloudflare Workers', '相关文件': 'js/app.js, worker.mjs' },
    body: '请帮我排查以下问题（先定位根因，不要盲目改代码）：\n\n- **报错/异常现象**：{{报错现象}}\n- **技术栈**：{{技术栈}}\n- **涉及文件**：{{相关文件}}\n\n请按以下顺序输出：\n1. 最可能的 2~3 个根因假设及验证方式\n2. 最小改动修复方案（避免影响无关模块）\n3. 防止回归的单元测试用例'
  },
  {
    id: 'tpl-mvp-arch',
    category: 'ARCHITECTURE',
    title: '全栈 MVP 架构拆解',
    defaults: { '产品想法': 'AI 驱动的个人书签与灵感图谱', '首选技术栈': 'Cloudflare Pages + Workers + KV', '交付周期': '1 个周末' },
    body: '我要在 {{交付周期}} 内独立做出「{{产品想法}}」的可用版本，首选技术栈为 {{首选技术栈}}。\n\n请给我一份务实的 Vibe Coding 施工图：\n1. 数据模型与存储选型（优先零运维成本）\n2. 页面信息架构与 3 个最抓人的核心交互\n3. 分阶段实施清单（V1 骨架 → V2 交互 → V3 视觉打磨）'
  }
];

const state = {
  view: 'overview',
  skillTag: '全部',
  toolCat: '全部',
  notesQuery: '',
  selectedNoteKey: null,
  newsCategory: '全部',
  newsQuery: '',
  newsLayout: 'grid',
  newsPageSize: 12,
  skills: [],
  localSkills: [],
  tools: [],
  notes: [],
  localNotes: [],
  projects: [],
  news: [],
  newsMeta: null,
  newsLoaded: false,
  newsRefreshing: false,
  newsPromise: null,
  knowledgeLoaded: false,
  knowledgeError: false,
  savedIds: new Set(),
  recentKeys: [],
  customPrompts: [],
  activePromptId: DEFAULT_PROMPTS[0].id,
  promptValues: {},
  activeItem: null,
  proseSize: 15,
  cmdIndex: 0,
  cmdItems: [],
  activityMap: {},
  compareIds: [],
  timerTotal: 25 * 60,
  timerLeft: 25 * 60,
  timerRunning: false,
  timerInterval: null,
  editingNoteId: null,
  promptHistory: [],
  toolTier: '全部'
};

let graphController = null;
let sandboxController = null;
let soundscapeController = null;
let kanbanController = null;
let canvasController = null;
let terminalController = null;
let workbenchController = null;
let navGlider = null;

const $ = (id) => document.getElementById(id);

function showToast(msg, action = null) {
  const stack = $('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast';
  const span = document.createElement('span');
  span.className = 'toast-msg';
  span.textContent = msg;
  el.appendChild(span);

  // v53 item 12: calm bottom pill toast. Auto-dismisses, pauses while hovered or
  // focused (keyboard users can reach an action button), never steals focus.
  let timer = null;
  let remaining = action ? 4200 : 2600;
  let startedAt = Date.now();
  const dismiss = () => {
    if (!el.isConnected || el.classList.contains('is-leaving')) return;
    clearTimeout(timer);
    el.classList.add('is-leaving');
    let removed = false;
    const done = () => { if (removed) return; removed = true; el.remove(); };
    el.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 360);
  };

  if (action?.label && typeof action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      action.onClick();
      dismiss();
    });
    el.appendChild(btn);
  }
  stack.appendChild(el);

  timer = setTimeout(dismiss, remaining);
  const pause = () => {
    if (el.classList.contains('is-leaving') || el.dataset.paused === '1') return;
    el.dataset.paused = '1';
    clearTimeout(timer);
    remaining = Math.max(500, remaining - (Date.now() - startedAt));
  };
  const resume = () => {
    if (el.dataset.paused !== '1') return;
    delete el.dataset.paused;
    startedAt = Date.now();
    timer = setTimeout(dismiss, remaining);
  };
  el.addEventListener('mouseenter', pause);
  el.addEventListener('mouseleave', resume);
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', (e) => {
    if (!el.contains(e.relatedTarget)) resume();
  });
  while (stack.children.length > 4) stack.firstElementChild.remove();
}

function copyText(text, okMsg = '已复制到剪贴板') {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(okMsg)).catch(() => fallbackCopy(text, okMsg));
  } else {
    fallbackCopy(text, okMsg);
  }
}

function fallbackCopy(text, okMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showToast(okMsg); } catch (e) { showToast('复制失败'); }
  ta.remove();
}

function downloadFile(filename, content, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatNewsTime(timeStr) {
  if (!timeStr) return '';
  const d = new Date(timeStr);
  if (isNaN(d.getTime())) return timeStr;
  const diff = Date.now() - d.getTime();
  if (diff < 0) return d.toLocaleDateString();
  if (diff < 3600000) return `${Math.max(1, Math.floor(diff / 60000))} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`;
  return d.toLocaleDateString();
}

function parseTime(timeStr) {
  if (!timeStr) return 0;
  const d = new Date(timeStr);
  if (!isNaN(d.getTime())) return d.getTime();
  const now = Date.now();
  if (timeStr.includes('分钟前')) return now - (parseInt(timeStr, 10) || 1) * 60000;
  if (timeStr.includes('小时前')) return now - (parseInt(timeStr, 10) || 1) * 3600000;
  if (timeStr.includes('天前')) return now - (parseInt(timeStr, 10) || 1) * 86400000;
  return 0;
}

/* ===== LOCAL PERSISTENCE ===== */
function loadLocalState() {
  const readJson = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fallback; } catch { return fallback; }
  };
  state.savedIds = new Set(readJson(KEYS.saved, []));
  state.localNotes = readJson(KEYS.notes, []);
  state.localSkills = readJson(KEYS.localSkills, []);
  state.recentKeys = readJson(KEYS.recent, []);
  state.customPrompts = readJson(KEYS.prompts, []);
  state.activityMap = readJson(KEYS.activity, {});
  const ps = parseInt(localStorage.getItem(KEYS.proseSize) || '15', 10);
  if (ps >= 13 && ps <= 20) {
    state.proseSize = ps;
    document.documentElement.style.setProperty('--prose-size', `${ps}px`);
  }
  try {
    const savedTheme = localStorage.getItem(KEYS.theme);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
  } catch {}
  syncThemeButton(false);
  syncAccentDots();
}

const persistSaved = () => {
  try { localStorage.setItem(KEYS.saved, JSON.stringify([...state.savedIds])); } catch {}
  const badge = $('saved-count-badge');
  if (badge) { badge.textContent = String(state.savedIds.size); badge.hidden = state.savedIds.size === 0; }
};
const persistLocalNotes = () => { try { localStorage.setItem(KEYS.notes, JSON.stringify(state.localNotes)); } catch {} };
const persistLocalSkills = () => { try { localStorage.setItem(KEYS.localSkills, JSON.stringify(state.localSkills)); } catch {} };
const persistRecent = () => { try { localStorage.setItem(KEYS.recent, JSON.stringify(state.recentKeys.slice(0, 5))); } catch {} };
const persistCustomPrompts = () => { try { localStorage.setItem(KEYS.prompts, JSON.stringify(state.customPrompts)); } catch {} };

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function bumpActivity(amount = 1) {
  const k = todayKey();
  state.activityMap[k] = (state.activityMap[k] || 0) + amount;
  try { localStorage.setItem(KEYS.activity, JSON.stringify(state.activityMap)); } catch {}
  renderHeatmap();
}

function recordRecent(key) {
  if (!key || key.startsWith('guide:')) return;
  state.recentKeys = [key, ...state.recentKeys.filter(k => k !== key)].slice(0, 5);
  persistRecent();
  renderRecentStrip();
}

function toggleBookmark(key) {
  if (!key) return;
  const saved = !state.savedIds.has(key);
  if (saved) { state.savedIds.add(key); showToast('已加入收藏夹'); }
  else { state.savedIds.delete(key); showToast('已取消收藏'); }
  persistSaved();
  document.querySelectorAll(`[data-bookmark="${CSS.escape(key)}"]`).forEach(btn => {
    btn.classList.toggle('is-saved', saved);
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    if (btn.classList.contains('card-bookmark')) btn.setAttribute('aria-label', saved ? '取消收藏' : '收藏');
    playBookmarkJelly(btn, saved);
  });
  const drawerBm = $('drawer-bookmark-btn');
  if (drawerBm) playBookmarkJelly(drawerBm, saved);
  if (state.view === 'saved') renderSaved();
  if (state.activeItem && state.activeItem.key === key) syncDrawerBookmarkBtn(saved);
  workbenchController?.render();
}

// v53 item 9: single restrained jelly bounce on star, lighter reverse on unstar.
function playBookmarkJelly(btn, saved) {
  if (!btn) return;
  btn.classList.remove('is-jelly', 'is-jelly-out');
  void btn.offsetWidth;
  btn.classList.add(saved ? 'is-jelly' : 'is-jelly-out');
  clearTimeout(btn._jellyTimer);
  btn._jellyTimer = setTimeout(() => btn.classList.remove('is-jelly', 'is-jelly-out'), 520);
}

/* ===== THEME & ACCENT ===== */
function syncAccentDots() {
  const cur = document.documentElement.getAttribute('data-accent') || 'amber';
  document.querySelectorAll('[data-set-accent]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-set-accent') === cur);
  });
}

function setAccent(accent) {
  document.documentElement.setAttribute('data-accent', accent);
  try { localStorage.setItem(KEYS.accent, accent); } catch {}
  syncAccentDots();
  const names = { amber: '信号琥珀', emerald: '赛博翡翠', cyan: '极光冰蓝', vermilion: '朱砂赤红' };
  showToast(`主题强调色已切换：${names[accent] || accent}`);
}

const THEME_ICONS = {
  dark: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  light: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
};

function syncThemeButton(animate = true) {
  const btn = $('topbar-theme-btn');
  if (!btn) return;
  const isDark = (document.documentElement.getAttribute('data-theme') || 'light') === 'dark';
  btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  btn.setAttribute('aria-label', isDark ? '切换到浅色主题' : '切换到深色主题');
  btn.title = isDark ? '切换到浅色主题 (T)' : '切换到深色主题 (T)';
  const svg = btn.querySelector('svg');
  if (svg) {
    const icon = THEME_ICONS[isDark ? 'dark' : 'light'];
    if (svg.dataset.themeIcon !== (isDark ? 'dark' : 'light')) {
      svg.dataset.themeIcon = isDark ? 'dark' : 'light';
      svg.innerHTML = icon;
    }
  }
  if (animate) {
    btn.classList.remove('is-swapping');
    void btn.offsetWidth;
    btn.classList.add('is-swapping');
    const clear = () => btn.classList.remove('is-swapping');
    btn.addEventListener('animationend', clear, { once: true });
    setTimeout(clear, 260);
  }
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem(KEYS.theme, next); } catch {}
  syncThemeButton(true);
  showToast(next === 'dark' ? '已切换到炭墨深色模式' : '已切换到暖白瑞士纸质模式');
}

function toggleSidebarCollapse() {
  const collapsed = document.documentElement.classList.toggle('sidebar-collapsed');
  try { localStorage.setItem(KEYS.sidebar, collapsed ? '1' : '0'); } catch {}
}

/* ===== DEEP FLOW TIMER ===== */
function formatClock(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.6);
    });
  } catch {}
}

function renderTimerUI() {
  const text = formatClock(state.timerLeft);
  if ($('flow-time-display')) $('flow-time-display').textContent = text;
  if ($('topbar-timer-text')) $('topbar-timer-text').textContent = text;
  if ($('topbar-timer-pill')) $('topbar-timer-pill').classList.toggle('running', state.timerRunning);
  if ($('flow-toggle-btn')) $('flow-toggle-btn').textContent = state.timerRunning ? '暂停专注' : '开始专注';
}

function toggleTimer() {
  if (state.timerRunning) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
    state.timerRunning = false;
    renderTimerUI();
    return;
  }
  if (state.timerLeft <= 0) state.timerLeft = state.timerTotal;
  state.timerRunning = true;
  renderTimerUI();
  state.timerInterval = setInterval(() => {
    state.timerLeft -= 1;
    if (state.timerLeft <= 0) {
      state.timerLeft = 0;
      clearInterval(state.timerInterval);
      state.timerInterval = null;
      state.timerRunning = false;
      playGentleChime();
      bumpActivity(3);
      showToast('专注时段完成！已记录到知识热力图');
    }
    renderTimerUI();
  }, 1000);
}

function setTimerPreset(mins) {
  clearInterval(state.timerInterval);
  state.timerInterval = null;
  state.timerRunning = false;
  state.timerTotal = mins * 60;
  state.timerLeft = mins * 60;
  document.querySelectorAll('.flow-preset').forEach(b => {
    b.classList.toggle('active', parseInt(b.getAttribute('data-mins'), 10) === mins);
  });
  renderTimerUI();
}

/* ===== DATA LOADING ===== */
async function loadKnowledgeData() {
  try {
    const r = await fetch('data/knowledge.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    state.skills = (data.ai_skills || []).map((x, i) => ({ ...x, _kind: 'skill', _key: `skill:${x.id || i}` }));
    state.tools = (data.ai_tools || []).map((x, i) => ({ ...x, _kind: 'tool', _key: `tool:${x.id || i}` }));
    state.notes = (data.knowledge_base || []).map((x, i) => ({ ...x, _kind: 'note', _key: `note:${x.id || i}` }));
    state.projects = (data.deployments || []).map((x, i) => ({ ...x, _kind: 'project', _key: `project:${x.id || i}` }));
    state.knowledgeLoaded = true;
    state.knowledgeError = false;
    return true;
  } catch (err) {
    console.error('Failed to load knowledge.json:', err);
    state.knowledgeError = true;
    showToast('加载本地知识库数据失败');
    return false;
  }
}

async function retryKnowledgeLoad() {
  state.knowledgeError = false;
  renderAllSections();
  const ok = await loadKnowledgeData();
  renderAllSections();
  canvasController?.syncImportOptions();
  graphController?.build(getGraphItems());
  showToast(ok ? '知识库数据已重新加载' : '仍未加载到知识库数据，请稍后再试');
}

// Some feeds reuse one story id for several articles (e.g. multiple MarketWatch
// items sharing a guid). Keep the first item's key unchanged so existing
// bookmarks/deep links still resolve, and suffix later duplicates with :2/:3…
function withUniqueNewsKeys(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((x, i) => {
    const base = `news:${x.id || i}`;
    let key = base;
    let n = 1;
    while (seen.has(key)) key = `${base}:${++n}`;
    seen.add(key);
    return { ...x, _kind: 'news', _key: key };
  });
}

/* ===== PROTECTED RSS NEWS PIPELINE ===== */
function filterNewsByCategory(news, category) {
  if (!category || category === '全部') return news.slice();
  return news.filter(item => item.category === category);
}

function loadNews(force = false) {
  if (!force && state.newsLoaded) return Promise.resolve(state.news);
  if (!force && state.newsPromise) return state.newsPromise;

  const endpoint = force ? `${RSS_WORKER_URL}/api/refresh` : `${RSS_WORKER_URL}/api/news`;
  state.newsPromise = fetch(endpoint)
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then(data => {
      if (force && (!data || !Array.isArray(data.articles))) {
        return fetch(`${RSS_WORKER_URL}/api/news`).then(r2 => {
          if (!r2.ok) throw new Error(`HTTP ${r2.status}`);
          return r2.json();
        });
      }
      return data;
    })
    .then(data => {
      state.news = withUniqueNewsKeys(data.articles);
      state.newsMeta = data.metadata || {};
      state.newsLoaded = true;
      state.newsPromise = null;
      updateSyncStatus(false);
      return state.news;
    })
    .catch(err => {
      console.warn('Worker unavailable, falling back to local cache:', err.message);
      state.newsPromise = null;
      return fetch('data/fallback-news.json')
        .then(r => r.json())
        .then(list => {
          state.news = withUniqueNewsKeys(list);
          state.newsMeta = { fallback: true };
          state.newsLoaded = true;
          updateSyncStatus(true);
          return state.news;
        })
        .catch(() => {
          state.news = [];
          state.newsLoaded = true;
          updateSyncStatus(true);
          return [];
        });
    });

  return state.newsPromise;
}

function updateSyncStatus(isFallback) {
  animateNumber($('stat-news'), state.news.length);
  if ($('hero-sync-status')) {
    $('hero-sync-status').textContent = isFallback
      ? `离线缓存模式 (${state.news.length} 条)`
      : `RSS 实时在线 · ${state.news.length} 条资讯`;
  }
}

/* ===== COLLECTIONS & HELPERS ===== */
const getAllSkills = () => [
  ...state.localSkills.map(x => ({ ...x, _kind: 'skill', _local: true, _key: `local-skill:${x.id}` })),
  ...state.skills
];
const getAllNotes = () => [
  ...state.localNotes.map(x => ({ ...x, _kind: 'note', _local: true, _key: `local:${x.id}` })),
  ...state.notes
];
const getAllPrompts = () => [...state.customPrompts, ...DEFAULT_PROMPTS];
const getGraphItems = () => [...getAllSkills(), ...state.tools, ...getAllNotes(), ...state.projects];
const getAllSearchableItems = () => [...getGraphItems(), ...state.news];
const findItemByKey = (key) => getAllSearchableItems().find(x => x._key === key) || null;
const getCollectionByKind = (kind) => ({
  skill: getAllSkills(),
  tool: state.tools,
  note: getAllNotes(),
  project: state.projects,
  news: state.news
}[kind] || []);

const bookmarkSvg = () =>
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>';

function animateNumber(el, target) {
  if (!el) return;
  const start = parseInt(el.textContent, 10) || 0;
  if (start === target) { el.textContent = String(target); return; }
  const t0 = performance.now();
  const dur = 420;
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(start + (target - start) * eased));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ===== RENDER: HERO & RECENT ===== */
function renderRecentStrip() {
  const strip = $('recent-strip');
  const wrap = $('recent-pills');
  if (!strip || !wrap) return;
  const items = state.recentKeys.map(findItemByKey).filter(Boolean);
  if (!items.length) { strip.hidden = true; return; }
  strip.hidden = false;
  wrap.innerHTML = items.map(item =>
    `<button type="button" class="recent-pill" data-open-key="${escapeHtml(item._key)}">${escapeHtml(item.title)}</button>`
  ).join('');
}

function renderHeroMeta() {
  const model = heroStatsModel({
    knowledgeLoaded: state.knowledgeLoaded,
    knowledgeError: state.knowledgeError,
    newsLoaded: state.newsLoaded,
    counts: {
      skills: getAllSkills().length,
      tools: state.tools.length,
      notes: getAllNotes().length,
      news: state.news.length
    }
  });
  const strip = $('hero-metrics');
  if (strip) strip.setAttribute('aria-busy', model.pending ? 'true' : 'false');
  model.items.forEach(item => {
    const el = $(`stat-${item.id}`);
    const btn = el?.closest('.h-stat');
    if (btn) btn.hidden = item.hidden;
    if (!el) return;
    el.classList.toggle('stat-pending', item.pending);
    if (item.pending) {
      el.textContent = '—';
      el.setAttribute('aria-label', '加载中');
    } else if (!item.hidden) {
      el.removeAttribute('aria-label');
      animateNumber(el, item.value);
    }
  });
  strip?.querySelectorAll('.h-stat-sep').forEach(sep => {
    sep.hidden = model.items.some(item => item.hidden);
  });

  const pinnedEl = $('pinned-list');
  if (pinnedEl) {
    const featured = [...getAllSkills().slice(0, 2), ...getAllNotes().slice(0, 1)];
    pinnedEl.innerHTML = featured.map(item =>
      `<button type="button" class="pinned-row" data-open-key="${escapeHtml(item._key)}">` +
        `<div><div class="pinned-row-title">${escapeHtml(item.title)}</div>` +
        `<div class="pinned-row-sub">${escapeHtml(item.desc || '')}</div></div>` +
        `<span class="pinned-tag">${escapeHtml(item.label || 'KB')}</span>` +
      `</button>`
    ).join('');
  }
  renderRecentStrip();
}

/* ===== RENDER: HEATMAP ===== */
function renderHeatmap() {
  const grid = $('heatmap-grid');
  const summary = $('heatmap-summary');
  if (!grid) return;
  let total = 0;
  const cells = [];
  const now = new Date();
  for (let i = 83; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const c = state.activityMap[k] || 0;
    total += c;
    const lv = c === 0 ? 0 : (c === 1 ? 1 : (c <= 3 ? 2 : (c <= 6 ? 3 : 4)));
    cells.push(`<span class="hm-cell lv${lv}" title="${k} · ${c} 次知识沉淀"></span>`);
  }
  grid.innerHTML = cells.join('');
  let streak = 0;
  for (let i = 0; i < 84; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if ((state.activityMap[k] || 0) > 0) streak += 1;
    else if (i > 0) break;
  }
  if (summary) {
    summary.textContent = `近 12 周累计 ${total} 次沉淀${streak > 0 ? ` · 当前连续 ${streak} 天 🔥` : ''}`;
  }
}

/* ===== RENDER: PROMPT WORKBENCH ===== */
function extractVars(body) {
  const vars = [];
  const re = /\{\{([^{}]+)\}\}/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const v = m[1].trim();
    if (v && !vars.includes(v)) vars.push(v);
  }
  return vars;
}

function compilePrompt(tpl) {
  const vals = state.promptValues[tpl.id] || {};
  return tpl.body.replace(/\{\{([^{}]+)\}\}/g, (_, rawKey) => {
    const k = rawKey.trim();
    const v = vals[k] != null ? vals[k] : ((tpl.defaults && tpl.defaults[k]) || '');
    return v || `[${k}]`;
  });
}

function renderPromptWorkbench() {
  const listEl = $('prompt-template-list');
  if (!listEl) return;
  const prompts = getAllPrompts();
  const active = prompts.find(p => p.id === state.activePromptId) || prompts[0];
  if (!active) return;
  state.activePromptId = active.id;

  listEl.innerHTML = prompts.map(tpl => {
    const vCount = extractVars(tpl.body).length;
    return `<button type="button" class="wb-tpl-btn${tpl.id === active.id ? ' active' : ''}" data-prompt-id="${escapeHtml(tpl.id)}">` +
      `<span class="wb-tpl-cat">${escapeHtml(tpl.category)}${tpl._custom ? ' · 自定义' : ''}</span>` +
      `<span class="wb-tpl-name">${escapeHtml(tpl.title)}</span>` +
      `<span class="wb-tpl-vars">${vCount} 个可填变量</span>` +
    `</button>`;
  }).join('');

  $('wb-category').textContent = active.category;
  $('wb-title').textContent = active.title;
  $('wb-delete-btn').hidden = !active._custom;

  const vars = extractVars(active.body);
  const vals = state.promptValues[active.id] || {};
  $('wb-vars-grid').innerHTML = vars.map(v => {
    const cur = vals[v] != null ? vals[v] : ((active.defaults && active.defaults[v]) || '');
    return `<div class="wb-var-field"><label>{{${escapeHtml(v)}}}</label>` +
      `<input type="text" data-wb-var="${escapeHtml(v)}" value="${escapeHtml(cur)}" placeholder="输入 ${escapeHtml(v)}..."></div>`;
  }).join('');

  updatePromptOutput(active);
}

function updatePromptOutput(tpl) {
  const compiled = compilePrompt(tpl);
  $('wb-output-pre').textContent = compiled;
  $('wb-token-count').textContent = `${compiled.length} 字符 · ~${Math.ceil(compiled.length / 2.2)} tokens`;
}

/* ===== RENDER: SKILLS ===== */
function renderSkills() {
  const filterWrap = $('skills-tag-filters');
  const grid = $('grid-skills');
  if (!grid) return;

  const allSkills = getAllSkills();
  const tags = ['全部', ...new Set(allSkills.map(s => s.label).filter(Boolean))];
  if (filterWrap) {
    filterWrap.innerHTML = tags.map(t =>
      `<button type="button" class="chip${state.skillTag === t ? ' active' : ''}" data-skill-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`
    ).join('');
  }

  const palette = ['#f59e0b', '#10b981', '#38bdf8', '#a78bfa', '#fb7185', '#fb923c'];
  const list = state.skillTag === '全部' ? allSkills : allSkills.filter(s => s.label === state.skillTag);
  if (!allSkills.length) {
    grid.innerHTML = emptyStateHtml({
      title: state.knowledgeError ? '知识库数据暂时没有加载出来' : '还没有 Agent Skills',
      desc: state.knowledgeError ? '可能是网络波动或本地数据读取失败，可以重试加载，或先自己锻造一个 Skill。' : '去 Skill 锻造台创建第一个可复用的工作流吧。',
      actions: [
        { label: '重新加载', action: 'retry-knowledge', primary: true },
        { label: '去锻造台', view: 'forge' }
      ]
    });
    return;
  }
  if (!list.length) {
    grid.innerHTML = emptyStateHtml({
      title: `没有「${state.skillTag}」分类下的 Skill`,
      desc: '换一个分类标签，或者查看全部 Skills。',
      actions: [{ label: '查看全部', action: 'reset-skill-filter', primary: true }]
    });
    return;
  }
  grid.innerHTML = list.map((item, idx) => {
    const isSaved = state.savedIds.has(item._key);
    const isFeatured = idx === 0 && state.skillTag === '全部';
    const accent = item.label_color || palette[idx % palette.length];
    const tagsHtml = (item.tags || []).slice(0, 3).map(t => `<span class="mini-tag">${escapeHtml(t)}</span>`).join('');
    return `<article class="skill-card spotlight-card tilt-card${isFeatured ? ' featured' : ''}" style="--card-accent:${escapeHtml(accent)}" data-open-key="${escapeHtml(item._key)}">` +
      `<div class="skill-visual-strip">` +
        `<span class="skill-id" style="color:${escapeHtml(accent)}">SKILL // ${String(idx + 1).padStart(2, '0')} · ${escapeHtml(item.label || 'Skill')}</span>` +
        `<div class="card-actions-inline">` +
          `<button type="button" class="card-quick-copy" data-quick-copy="${escapeHtml(item._key)}" title="复制 Skill 原文">复制</button>` +
          `<button type="button" class="card-bookmark${isSaved ? ' is-saved' : ''}" data-bookmark="${escapeHtml(item._key)}" aria-pressed="${isSaved ? 'true' : 'false'}" aria-label="${isSaved ? '取消收藏' : '收藏'}">${bookmarkSvg()}</button>` +
        `</div>` +
      `</div>` +
      `<div class="skill-card-inner">` +
        `<h3 class="skill-title">${escapeHtml(item.title)}</h3>` +
        `<p class="skill-desc">${escapeHtml(item.desc || '')}</p>` +
        `<div class="skill-footer"><div class="tag-row">${tagsHtml}</div><span class="skill-read-cta">${estimateReadTime(item.content)} →</span></div>` +
      `</div>` +
    `</article>`;
  }).join('');
}

/* ===== RENDER: AI TOOLS RADAR + COMPARE ===== */
function extractToolDomains(md) {
  const urls = String(md || '').match(/https?:\/\/[^\s'"<>)]+/g) || [];
  const seen = new Set();
  const res = [];
  for (const u of urls) {
    if (res.length >= 2) break;
    try {
      const host = new URL(u).hostname.replace(/^www\./, '');
      if (!seen.has(host)) { seen.add(host); res.push({ host, url: u }); }
    } catch {}
  }
  return res;
}

function renderTools() {
  const filterWrap = $('tools-cat-filters');
  const grid = $('grid-tools');
  if (!grid) return;

  const cats = ['全部', ...new Set(state.tools.map(t => t.label).filter(Boolean))];
  if (filterWrap) {
    filterWrap.innerHTML = cats.map(c =>
      `<button type="button" class="chip${state.toolCat === c ? ' active' : ''}" data-tool-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    ).join('');
  }

  let list = state.tools;
  if (state.toolTier !== '全部') {
    list = list.filter(t => String(t.tier || '').startsWith(state.toolTier));
  }
  if (state.toolCat !== '全部') {
    list = list.filter(t => t.label === state.toolCat);
  }

  const toolColors = ['#f59e0b', '#38bdf8', '#a78bfa', '#10b981', '#fb7185', '#fb923c'];
  if (!state.tools.length) {
    grid.innerHTML = emptyStateHtml({
      title: state.knowledgeError ? 'AI 工具雷达数据暂时没有加载出来' : 'AI 工具雷达还是空的',
      desc: state.knowledgeError ? '知识库数据读取失败，可以重试加载。' : '稍后再来看看，或先到工具箱里转转。',
      actions: [
        { label: '重新加载', action: 'retry-knowledge', primary: true },
        { label: '打开开发者工具箱', view: 'toolbox' }
      ]
    });
    return;
  }
  if (!list.length) {
    grid.innerHTML = emptyStateHtml({
      title: '没有符合当前筛选条件的工具',
      desc: '当前分级或分类下暂时没有条目，可以清空筛选查看全部工具。',
      actions: [{ label: '清空筛选', action: 'reset-tool-filters', primary: true }]
    });
    return;
  }
  grid.innerHTML = list.map((item, idx) => {
    const isSaved = state.savedIds.has(item._key);
    const isCompared = state.compareIds.includes(item._key);
    const accent = toolColors[idx % toolColors.length];
    const mono = (item.label || 'AI').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'AI';
    const tierBars = item.tier?.startsWith('S') ? 3 : (item.tier?.startsWith('A') ? 2 : 1);
    const meterHtml = `<span class="tier-meter" aria-hidden="true">${[1, 2, 3].map(n => `<i class="${n <= tierBars ? 'lit' : ''}"></i>`).join('')}</span>`;
    const links = extractToolDomains(item.content).map(l =>
      `<a class="tool-ext-pill" href="${escapeHtml(l.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${escapeHtml(l.host)} ↗</a>`
    ).join('');

    return `<article class="tool-card spotlight-card tilt-card" style="--card-accent:${accent}" data-open-key="${escapeHtml(item._key)}">` +
      `<div class="tool-head">` +
        `<div class="card-actions-inline">` +
          `<span class="tool-emblem">${escapeHtml(mono)}</span>` +
          (item.tier ? `<span class="tool-tier">${escapeHtml(item.tier)}${meterHtml}</span>` : `<span class="tool-badge">${escapeHtml(item.label || 'AI Tool')}</span>`) +
        `</div>` +
        `<div class="card-actions-inline">` +
          `<label class="compare-toggle-btn${isCompared ? ' selected' : ''}"><input type="checkbox" class="compare-toggle-input" data-compare="${escapeHtml(item._key)}" aria-label="对比 ${escapeHtml(item.title)}"${isCompared ? ' checked' : ''}><span aria-hidden="true">${isCompared ? '已选对比' : '对比'}</span></label>` +
          `<button type="button" class="card-bookmark${isSaved ? ' is-saved' : ''}" data-bookmark="${escapeHtml(item._key)}" aria-pressed="${isSaved ? 'true' : 'false'}" aria-label="${isSaved ? '取消收藏' : '收藏'}">${bookmarkSvg()}</button>` +
        `</div>` +
      `</div>` +
      `<h3 class="tool-title">${escapeHtml(item.title)}</h3>` +
      `<p class="tool-desc">${escapeHtml(item.desc || '')}</p>` +
      (item.bestFor ? `<div class="tool-verdict"><strong>最适合：</strong>${escapeHtml(item.bestFor)}</div>` : '') +
      `<div class="tool-footer"><div class="tool-ext-links">${links}</div></div>` +
    `</article>`;
  }).join('');
}

function toggleCompare(key) {
  const idx = state.compareIds.indexOf(key);
  if (idx !== -1) state.compareIds.splice(idx, 1);
  else {
    if (state.compareIds.length >= 2) state.compareIds.shift();
    state.compareIds.push(key);
  }
  renderTools();
  renderCompareDock();
}

function renderCompareDock() {
  const dock = $('compare-dock');
  if (!dock) return;
  if (!state.compareIds.length) { dock.hidden = true; return; }
  dock.hidden = false;
  const items = state.compareIds.map(findItemByKey).filter(Boolean);
  $('compare-dock-names').textContent = items.map(x => x.title).join('  vs  ');
  $('compare-open-btn').disabled = items.length < 2;
}

function openCompareModal() {
  const items = state.compareIds.map(findItemByKey).filter(Boolean);
  if (items.length < 2) return;
  $('compare-columns').innerHTML = items.map(item =>
    `<div class="compare-col">` +
      `<div class="compare-col-head">` +
        `<div class="card-actions-inline"><span class="tool-badge">${escapeHtml(item.label || '')}</span>` +
        (item.tier ? `<span class="tool-tier">${escapeHtml(item.tier)}</span>` : '') + `</div>` +
        `<h4>${escapeHtml(item.title)}</h4>` +
        `<p>${escapeHtml(item.desc || '')}</p>` +
        (item.bestFor ? `<p style="margin-top:6px;font-size:12px"><strong>最适合：</strong>${escapeHtml(item.bestFor)} · <strong>定价：</strong>${escapeHtml(item.pricing || '-')}</p>` : '') +
      `</div>` +
      `<div class="prose">${mdToHtml(item.content || '').html}</div>` +
    `</div>`
  ).join('');
  openModal('compare-backdrop');
  bumpActivity(1);
}

/* ===== RENDER: NOTES (with Obsidian Split-Pane mode) ===== */
function renderNotes() {
  const listEl = $('grid-notes');
  const ws = $('notes-workspace');
  const readerPane = $('notes-reader-pane');
  if (!listEl) return;

  const q = state.notesQuery.trim().toLowerCase();
  const allNotes = getAllNotes().filter(n => {
    if (!q) return true;
    return `${n.title} ${n.desc || ''} ${n.label || ''} ${n.content || ''}`.toLowerCase().includes(q);
  });

  const isSplit = state.view === 'notes';
  if (ws) ws.classList.toggle('split-mode', isSplit);
  if (readerPane) readerPane.hidden = !isSplit;

  if (!allNotes.length) {
    if (q) {
      listEl.innerHTML = emptyStateHtml({
        title: `没有匹配「${state.notesQuery.trim()}」的笔记`,
        desc: '试试换个关键词，或清空搜索查看全部笔记。',
        actions: [
          { label: '清空搜索', action: 'clear-notes-search', primary: true },
          { label: '+ 新建笔记', action: 'new-note' }
        ]
      });
    } else if (state.knowledgeError) {
      listEl.innerHTML = emptyStateHtml({
        title: '工程笔记数据暂时没有加载出来',
        desc: '本地知识库读取失败，可以重试加载；本地笔记不受影响。',
        actions: [
          { label: '重新加载', action: 'retry-knowledge', primary: true },
          { label: '+ 新建本地笔记', action: 'new-note' }
        ]
      });
    } else {
      listEl.innerHTML = emptyStateHtml({
        title: '还没有工程笔记',
        desc: '记下第一条 Vibe Coding 心得，支持 Markdown、代码高亮与 [[双链]]。',
        actions: [{ label: '+ 新建第一条笔记', action: 'new-note', primary: true }]
      });
    }
    if (isSplit) {
      $('nr-title').textContent = '暂无可阅读笔记';
      $('nr-body').innerHTML = '';
    }
    return;
  }

  if (isSplit && (!state.selectedNoteKey || !allNotes.some(n => n._key === state.selectedNoteKey))) {
    state.selectedNoteKey = allNotes[0]._key;
  }

  listEl.innerHTML = allNotes.map(item => {
    const isSaved = state.savedIds.has(item._key);
    const active = isSplit && item._key === state.selectedNoteKey;
    return `<div class="note-row${active ? ' active-note' : ''}" data-note-click="${escapeHtml(item._key)}">` +
      `<div class="note-cat"><span>${escapeHtml(item.label || 'Note')}</span>${item._local ? '<span class="note-local-dot">本地</span>' : ''}</div>` +
      `<div class="note-main"><h3 class="note-title">${escapeHtml(item.title)}</h3><p class="note-desc">${escapeHtml(item.desc || '点击展开阅读完整笔记')}</p></div>` +
      `<div class="note-right"><span>${estimateReadTime(item.content)}</span>` +
      `<button type="button" class="card-bookmark${isSaved ? ' is-saved' : ''}" data-bookmark="${escapeHtml(item._key)}" aria-pressed="${isSaved ? 'true' : 'false'}" aria-label="${isSaved ? '取消收藏' : '收藏'}">${bookmarkSvg()}</button></div>` +
    `</div>`;
  }).join('');

  if (isSplit) {
    const activeNote = allNotes.find(n => n._key === state.selectedNoteKey) || allNotes[0];
    renderSplitNotePane(activeNote);
  }
}

function renderSplitNotePane(note) {
  if (!note) return;
  $('nr-label').textContent = note.label || 'NOTE';
  $('nr-title').textContent = note.title || '';
  const rendered = mdToHtml(note.content || '');
  const bodyEl = $('nr-body');
  bodyEl.innerHTML = rendered.html || '<p>暂无正文内容。</p>';
  bodyEl.querySelectorAll('.code-copy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const blk = rendered.codeBlocks[Number(btn.getAttribute('data-code-idx'))];
      if (blk) copyText(blk.code, '代码已复制');
    });
  });
}

/* ===== RENDER: NEWS ===== */
const HOT_NEWS_TOPICS = ['Agent', 'Claude', 'OpenAI', 'Gemini', 'Cursor', 'DeepSeek', 'MCP', '开源'];

const newsNoteId = (item) => `local-news-${item.id || item._key || ''}`;

function saveNewsToNote(item) {
  if (!item) return;
  const noteId = newsNoteId(item);
  const existing = state.localNotes.find(n => n.id === noteId);
  if (existing) {
    showToast('该资讯已在你的本地笔记中');
    openDrawerForItem({ ...existing, _kind: 'note', _local: true, _key: `local:${existing.id}` });
    return;
  }
  const md = [
    `> 来源：${item.source || '全球资讯'} · ${formatNewsTime(item.time) || '近期'}`,
    item.url ? `> 原文：[${item.url}](${item.url})` : '',
    '',
    '## 核心摘要',
    item.summary || item.full_content || '暂无摘要',
    '',
    '## 我的思考与行动项',
    '- [ ] 评估是否可应用到当前 Vibe Coding 工作流'
  ].filter(Boolean).join('\n');

  state.localNotes.unshift({
    id: noteId,
    title: item.title,
    label: '资讯摘录',
    desc: (item.summary || '').slice(0, 76),
    content: md,
    createdAt: new Date().toISOString()
  });
  persistLocalNotes();
  bumpActivity(2);
  renderAllSections();
  graphController?.build(getGraphItems());
  const savedKey = `local:${noteId}`;
  showToast('已将资讯转存为本地笔记', {
    label: '立即打开 →',
    onClick: () => {
      const found = findItemByKey(savedKey);
      if (found) openDrawerForItem(found);
    }
  });
}

function renderNews() {
  const filterWrap = $('news-category-filters');
  const topicsWrap = $('news-topics-bar');
  const feed = $('grid-news');
  const statusLine = $('news-status-line');
  const moreWrap = $('news-more-wrap');
  if (!feed) return;

  feed.classList.toggle('compact', state.newsLayout === 'compact');
  const newsBusy = !state.newsLoaded || state.newsRefreshing;
  feed.setAttribute('aria-busy', newsBusy ? 'true' : 'false');

  if (filterWrap) {
    filterWrap.innerHTML = NEWS_CATEGORIES.map(cat =>
      `<button type="button" class="chip${state.newsCategory === cat ? ' active' : ''}" data-news-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    ).join('');
  }

  if (newsBusy) {
    // v53 item 8: same-height skeleton cards, fade out old content then fade in.
    const wasContent = feed.dataset.feedState === 'content';
    feed.dataset.feedState = 'skeleton';
    const skeletonHtml = Array.from({ length: 4 }, () =>
      `<div class="news-skeleton" aria-hidden="true"><div class="skel-line w40"></div><div class="skel-line w85"></div><div class="skel-line w65"></div></div>`
    ).join('');
    if (wasContent) {
      feed.classList.remove('news-feed-skeleton-enter');
      feed.classList.add('is-fading-out');
      const token = `${Date.now()}-${Math.random()}`;
      feed.dataset.fadeToken = token;
      setTimeout(() => {
        if (feed.dataset.fadeToken !== token || feed.dataset.feedState !== 'skeleton') return;
        feed.classList.remove('is-fading-out');
        feed.innerHTML = skeletonHtml;
        feed.classList.add('news-feed-skeleton-enter');
      }, 150);
    } else {
      feed.classList.remove('is-fading-out');
      feed.innerHTML = skeletonHtml;
      feed.classList.add('news-feed-skeleton-enter');
    }
    if (topicsWrap) topicsWrap.hidden = true;
    if (moreWrap) moreWrap.hidden = true;
    return;
  }

  const wasSkeleton = feed.dataset.feedState === 'skeleton';
  feed.dataset.feedState = 'content';
  delete feed.dataset.fadeToken;
  feed.classList.remove('is-fading-out', 'news-feed-skeleton-enter');
  if (wasSkeleton) {
    feed.classList.add('news-feed-enter');
    clearTimeout(feed._feedEnterTimer);
    feed._feedEnterTimer = setTimeout(() => feed.classList.remove('news-feed-enter'), 520);
  } else {
    feed.classList.remove('news-feed-enter');
  }

  if (topicsWrap) {
    const activeTopics = HOT_NEWS_TOPICS.map(topic => {
      const re = new RegExp(topic, 'i');
      const count = state.news.filter(a => re.test(`${a.title || ''} ${a.summary || ''}`)).length;
      return { topic, count };
    }).filter(t => t.count > 0).slice(0, 7);

    if (activeTopics.length) {
      topicsWrap.hidden = false;
      const curQ = state.newsQuery.trim().toLowerCase();
      topicsWrap.innerHTML = `<span class="topic-label">热门焦点</span>` + activeTopics.map(t => {
        const isAct = curQ === t.topic.toLowerCase();
        return `<button type="button" class="topic-pill${isAct ? ' active' : ''}" data-news-topic="${escapeHtml(t.topic)}">${escapeHtml(t.topic)} · ${t.count}</button>`;
      }).join('');
    } else {
      topicsWrap.hidden = true;
    }
  }

  let filtered = filterNewsByCategory(state.news, state.newsCategory);
  const q = state.newsQuery.trim().toLowerCase();
  if (q) {
    filtered = filtered.filter(item =>
      `${item.title || ''} ${item.summary || ''} ${item.source || ''}`.toLowerCase().includes(q)
    );
  }
  filtered.sort((a, b) => parseTime(b.time) - parseTime(a.time));

  if (statusLine) {
    statusLine.textContent = `${state.newsCategory} · 共 ${filtered.length} 条${state.newsMeta?.fallback ? '（离线缓存）' : ''}`;
  }

  if (!filtered.length) {
    feed.innerHTML = '<div class="empty-box">当前筛选条件下暂无资讯，试试切换分类或清空关键词。</div>';
    if (moreWrap) moreWrap.hidden = true;
    return;
  }

  const limit = state.view === 'overview' ? Math.min(state.newsPageSize, 6) : state.newsPageSize;
  const visible = filtered.slice(0, limit);

  const newsColors = { AI: '#a78bfa', '科技': '#38bdf8', '财经': '#f59e0b', '股票/投资': '#10b981', '编程': '#fb7185' };
  feed.innerHTML = visible.map((item, idx) => {
    const isSaved = state.savedIds.has(item._key);
    const isNoteSaved = state.localNotes.some(n => n.id === newsNoteId(item));
    const nColor = newsColors[item.category] || 'var(--accent)';
    return `<article class="news-item spotlight-card" style="--news-accent:${nColor};--news-i:${idx}" data-open-key="${escapeHtml(item._key)}">` +
      `<div class="news-item-top">` +
        `<div class="news-meta-left"><span class="news-pill" style="color:${nColor}">${escapeHtml(item.category || '资讯')}</span>` +
        (item.source ? `<span class="news-source">${escapeHtml(item.source)}</span>` : '') + `</div>` +
        `<div class="news-meta-left">` +
          `<button type="button" class="news-save-note-btn${isNoteSaved ? ' is-saved' : ''}" data-news-to-note="${escapeHtml(item._key)}" aria-pressed="${isNoteSaved ? 'true' : 'false'}" title="${isNoteSaved ? '已存为本地笔记，点击打开' : '转存为本地笔记'}" aria-label="${isNoteSaved ? '已存为本地笔记，点击打开' : '存为本地笔记'}">` +
            `<span class="news-save-note-plus" aria-hidden="true">+</span>` +
            `<svg class="news-save-note-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>` +
            `<span class="news-save-note-label">${isNoteSaved ? '已存' : '存笔记'}</span>` +
          `</button>` +
          `<span class="news-time">${escapeHtml(formatNewsTime(item.time))}</span>` +
          `<button type="button" class="card-bookmark${isSaved ? ' is-saved' : ''}" data-bookmark="${escapeHtml(item._key)}" aria-pressed="${isSaved ? 'true' : 'false'}" aria-label="${isSaved ? '取消收藏' : '收藏'}">${bookmarkSvg()}</button>` +
        `</div>` +
      `</div>` +
      `<h3 class="news-title">${escapeHtml(item.title)}</h3>` +
      `<p class="news-summary">${escapeHtml(item.summary || '')}</p>` +
    `</article>`;
  }).join('');

  if (moreWrap) {
    if (filtered.length > visible.length) {
      moreWrap.hidden = false;
      $('news-load-more').textContent = state.view === 'overview'
        ? `进入资讯专栏查看全部 ${filtered.length} 条 →`
        : `加载更多（剩余 ${filtered.length - visible.length} 条）`;
    } else {
      moreWrap.hidden = true;
    }
  }
}

/* ===== RENDER: PROJECTS & SAVED ===== */
function renderProjects() {
  const grid = $('grid-projects');
  if (!grid) return;
  const projColors = ['#f59e0b', '#10b981', '#fb923c', '#38bdf8'];
  grid.innerHTML = state.projects.map((item, idx) => {
    const hasUrl = Boolean(item.url);
    const accent = item.label_color || projColors[idx % projColors.length];
    const domain = hasUrl ? item.url.replace(/^https?:\/\//, '').replace(/\/$/, '') : `local://${item.id}`;
    const stackHtml = (item.stack || []).slice(0, 3).map(s => `<span class="mini-tag">${escapeHtml(s)}</span>`).join('');
    return `<article class="project-card spotlight-card tilt-card" style="--card-accent:${escapeHtml(accent)}" data-open-key="${escapeHtml(item._key)}">` +
      `<div class="project-preview-chrome">` +
        `<div class="chrome-dots"><span></span><span></span><span></span></div>` +
        `<div class="chrome-domain">${escapeHtml(domain)}</div>` +
      `</div>` +
      `<div class="project-card-body">` +
        `<div class="project-status"><span class="status-dot${hasUrl ? ' online' : ''}"></span><span>${escapeHtml(item.status || (hasUrl ? 'LIVE' : 'LOCAL'))}</span></div>` +
        `<h3 class="tool-title">${escapeHtml(item.title)}</h3>` +
        `<p class="tool-desc">${escapeHtml(item.desc || '')}</p>` +
        (stackHtml ? `<div class="tag-row">${stackHtml}</div>` : '') +
        `<div class="project-link">${hasUrl ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">打开线上站点 ↗</a>` : '查看项目架构 →'}</div>` +
      `</div>` +
    `</article>`;
  }).join('');
}

function renderSaved() {
  const grid = $('grid-saved');
  if (!grid) return;
  const saved = getAllSearchableItems().filter(item => state.savedIds.has(item._key));
  if (!saved.length) {
    grid.innerHTML = '<div class="empty-box">收藏夹还是空的。点击任意卡片右上角的书签图标即可收藏。</div>';
    return;
  }
  grid.innerHTML = saved.map(item =>
    `<article class="tool-card spotlight-card" data-open-key="${escapeHtml(item._key)}">` +
      `<div class="tool-head"><span class="tool-badge">${escapeHtml(item.label || item.category || item._kind)}</span>` +
      `<button type="button" class="card-bookmark is-saved" data-bookmark="${escapeHtml(item._key)}" aria-pressed="true" aria-label="取消收藏">${bookmarkSvg()}</button></div>` +
      `<h3 class="tool-title">${escapeHtml(item.title)}</h3>` +
      `<p class="tool-desc">${escapeHtml(item.desc || item.summary || '')}</p>` +
    `</article>`
  ).join('');
}

function renderAllSections() {
  renderHeroMeta();
  renderPromptWorkbench();
  renderSkills();
  renderTools();
  renderHeatmap();
  renderNotes();
  renderNews();
  renderProjects();
  renderSaved();
  workbenchController?.render();
}

/* ===== VIEW ROUTING ===== */
const LAB_VIEWS = new Set(['canvas', 'graph', 'prompts', 'sandbox', 'toolbox', 'diagram', 'kanban', 'forge', 'flashcards', 'projects', 'saved']);

function setLabsDropdown(open) {
  const wrap = $('labs-dropdown');
  const btn = $('labs-dropdown-btn');
  const panel = $('labs-dropdown-panel');
  if (!wrap || !btn || !panel) return;
  wrap.classList.toggle('open', open);
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function setView(view, updateHash = true) {
  if (!APP_VIEWS.includes(view)) view = 'overview';
  state.view = view;

  setLabsDropdown(false);

  document.querySelectorAll('.nav-pill[data-view]').forEach(btn => {
    const active = btn.getAttribute('data-view') === view;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  $('labs-dropdown-btn')?.classList.toggle('active', LAB_VIEWS.has(view));
  document.querySelectorAll('.dd-item[data-view]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === view);
  });

  if ($('hero-band')) $('hero-band').hidden = view !== 'overview';
  if ($('cta-band')) $('cta-band').hidden = view !== 'overview';
  if ($('heatmap-card')) $('heatmap-card').hidden = view !== 'notes';
  if ($('notes-search-wrap')) $('notes-search-wrap').hidden = view !== 'notes';

  const overviewVisible = new Set(['skills', 'tools', 'notes', 'news']);
  document.querySelectorAll('.kb-section').forEach(sec => {
    const name = sec.getAttribute('data-section');
    sec.hidden = view === 'overview' ? !overviewVisible.has(name) : (name !== view);
  });

  // v53 panel 1: 180ms view-switch crossfade on the freshly revealed sections.
  const revealTargets = [...document.querySelectorAll('.kb-section:not([hidden])')];
  if (view === 'overview' && $('hero-band')) revealTargets.unshift($('hero-band'));
  revealTargets.forEach(el => {
    el.classList.remove('view-enter');
    void el.offsetWidth;
    el.classList.add('view-enter');
  });

  if (view === 'canvas' && canvasController) {
    setTimeout(() => canvasController.refresh(), 20);
  }
  if (view === 'graph' && graphController) {
    setTimeout(() => {
      graphController.build(getGraphItems());
      graphController.start();
    }, 30);
  }

  renderNotes();
  renderNews();
  if (view === 'saved') renderSaved();

  if (updateHash) {
    const targetHash = view === 'overview' ? '#/' : `#/${view}`;
    if (window.location.hash !== targetHash) history.replaceState(null, '', `${window.location.search}${targetHash}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyHashRoute() {
  const route = parseHashRoute(window.location.hash);
  if (route.type === 'category') {
    if (NEWS_CATEGORIES.includes(route.category)) state.newsCategory = route.category;
    state.newsPageSize = 24;
    setView('news', false);
    return;
  }
  setView(route.view, false);
}

/* ===== READING DRAWER ===== */
function setDrawerMoreMenu(open) {
  const menu = $('drawer-more-menu');
  const btn = $('drawer-more-btn');
  if (menu) menu.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function syncDrawerTocActive(activeId) {
  const tocEl = $('drawer-toc');
  if (!tocEl || tocEl.hidden) return;
  let activePill = null;
  tocEl.querySelectorAll('.toc-pill').forEach(pill => {
    const match = Boolean(activeId) && pill.getAttribute('data-scroll-id') === activeId;
    pill.classList.toggle('is-active', match);
    if (match) {
      pill.setAttribute('aria-current', 'location');
      activePill = pill;
    } else {
      pill.removeAttribute('aria-current');
    }
  });
  if (activePill && typeof activePill.scrollIntoView === 'function') {
    activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }
}

function syncDrawerScrollState() {
  const scroller = $('drawer-scroll');
  if (!scroller) return;
  const pct = computeReadingProgress(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight);
  const progressBar = $('reader-progress-bar');
  if (progressBar) progressBar.style.width = `${pct}%`;

  const pctEl = $('drawer-progress-pct');
  if (pctEl) {
    pctEl.textContent = `${pct}%`;
    pctEl.hidden = pct <= 0;
  }

  const backTopBtn = $('drawer-back-top');
  if (backTopBtn) {
    backTopBtn.hidden = !shouldShowDrawerBackTop(scroller.scrollTop);
  }

  const tocEl = $('drawer-toc');
  const bodyEl = $('drawer-body');
  if (tocEl && !tocEl.hidden && bodyEl) {
    const containerTop = scroller.getBoundingClientRect().top;
    const pills = [...tocEl.querySelectorAll('.toc-pill')];
    const headingMetrics = pills.map(p => {
      const id = p.getAttribute('data-scroll-id');
      const el = [...bodyEl.querySelectorAll('h2, h3, h4')].find(h => h.id === id);
      if (!el) return null;
      return {
        id,
        top: scroller.scrollTop + (el.getBoundingClientRect().top - containerTop)
      };
    }).filter(Boolean);
    const activeId = findActiveHeadingId(headingMetrics, scroller.scrollTop, 96);
    syncDrawerTocActive(activeId);
  }
}

function syncDrawerBookmarkBtn(isSaved) {
  const btn = $('drawer-bookmark-btn');
  btn.classList.toggle('is-saved', isSaved);
  btn.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
  $('drawer-bookmark-label').textContent = isSaved ? '已收藏' : '收藏';
}

function adjustProseSize(delta) {
  state.proseSize = Math.max(13, Math.min(20, state.proseSize + delta));
  document.documentElement.style.setProperty('--prose-size', `${state.proseSize}px`);
  try { localStorage.setItem(KEYS.proseSize, String(state.proseSize)); } catch {}
  showToast(`阅读字号：${state.proseSize}px`);
}

function openDrawerForItem(item, searchContext = null) {
  if (!item) return;
  recordRecent(item._key);
  bumpActivity(1);

  const kindMap = { skill: 'AGENT SKILL', tool: 'AI TOOL', note: item._local ? '本地笔记' : 'KNOWLEDGE NOTE', news: '全球资讯', project: 'DEPLOYMENT' };
  let rawMd = item.content || item.full_content || item.summary || '';
  if (item._kind === 'news') {
    const prefix = [];
    if (item.source) prefix.push(`**来源**：${item.source}${item.time ? ` · ${formatNewsTime(item.time)}` : ''}`);
    if (item.url) prefix.push(`**原文链接**：[${item.url}](${item.url})`);
    if (prefix.length) rawMd = `${prefix.join('\n\n')}\n\n---\n\n${rawMd}`;
  }
  if (item._kind === 'project' && item.url) rawMd = `**线上地址**：[${item.url}](${item.url})\n\n---\n\n${rawMd}`;

  const rendered = mdToHtml(rawMd, { idPrefix: 'drawer-h-' });
  state.activeItem = { key: item._key, item, rawMd, codeBlocks: rendered.codeBlocks };
  setDrawerMoreMenu(false);

  $('drawer-type').textContent = kindMap[item._kind] || '文档';
  $('drawer-readtime').textContent = estimateReadTime(rawMd);
  $('drawer-title').textContent = item.title || '';
  $('drawer-subtitle').textContent = item.desc || '';
  $('drawer-subtitle').hidden = !item.desc;

  const uniqueTags = [...new Set([...(item.tags || []), ...(item.stack || []), item.label, item.tier, item.category].filter(Boolean))];
  $('drawer-tags').innerHTML = uniqueTags.map(t => `<span class="mini-tag">${escapeHtml(t)}</span>`).join('');

  const bodyEl = $('drawer-body');
  bodyEl.innerHTML = rendered.html || '<p>暂无正文内容。</p>';
  const evidenceHits = searchContext?.query ? highlightElement(bodyEl, searchContext.query) : 0;

  const headings = selectTocHeadings(
    [...bodyEl.querySelectorAll('h2')],
    [...bodyEl.querySelectorAll('h2, h3')]
  );
  const tocEl = $('drawer-toc');
  if (headings.length >= 2) {
    tocEl.hidden = false;
    tocEl.scrollLeft = 0;
    tocEl.innerHTML = headings.map((h, idx) =>
      `<button type="button" class="toc-pill${h.tagName === 'H3' ? ' is-sub' : ''}${idx === 0 ? ' is-active' : ''}" data-scroll-id="${escapeHtml(h.id)}"${idx === 0 ? ' aria-current="location"' : ''}>${escapeHtml(h.textContent)}</button>`
    ).join('');
  } else {
    tocEl.hidden = true;
    tocEl.innerHTML = '';
  }

  bodyEl.querySelectorAll('.code-copy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const blk = rendered.codeBlocks[Number(btn.getAttribute('data-code-idx'))];
      if (blk) copyText(blk.code, '代码已复制');
    });
  });

  const list = getCollectionByKind(item._kind);
  const curIdx = list.findIndex(x => x._key === item._key);
  const prevBtn = $('drawer-prev-btn');
  const nextBtn = $('drawer-next-btn');
  if (curIdx > 0) {
    prevBtn.hidden = false;
    prevBtn.textContent = `← ${list[curIdx - 1].title}`;
    prevBtn.setAttribute('data-open-key', list[curIdx - 1]._key);
  } else prevBtn.hidden = true;
  if (curIdx !== -1 && curIdx < list.length - 1) {
    nextBtn.hidden = false;
    nextBtn.textContent = `${list[curIdx + 1].title} →`;
    nextBtn.setAttribute('data-open-key', list[curIdx + 1]._key);
  } else nextBtn.hidden = true;

  syncDrawerBookmarkBtn(state.savedIds.has(item._key));
  $('drawer-edit-btn').hidden = !(item._local && item._kind === 'note');
  $('drawer-delete-btn').hidden = !item._local;

  // Compute Explicit Bi-directional Backlinks
  const blWrap = $('drawer-backlinks');
  const blList = $('drawer-backlinks-list');
  const blCount = $('drawer-backlinks-count');
  if (blWrap && blList) {
    const titleLower = String(item.title || '').trim().toLowerCase();
    const backlinks = titleLower.length >= 2
      ? getGraphItems().filter(other => {
          if (other._key === item._key) return false;
          const body = String(other.content || '').toLowerCase();
          return body.includes(`[[${titleLower}]]`) || body.includes(titleLower);
        }).slice(0, 6)
      : [];
    if (backlinks.length) {
      blWrap.hidden = false;
      if (blCount) blCount.textContent = `${backlinks.length} 处提及`;
      blList.innerHTML = backlinks.map(b =>
        `<button type="button" class="backlink-item" data-open-key="${escapeHtml(b._key)}">` +
          `<span class="backlink-title">${escapeHtml(b.title)}</span>` +
          `<span class="backlink-badge">${escapeHtml(b.label || b._kind)}</span>` +
        `</button>`
      ).join('');
    } else {
      blWrap.hidden = true;
      blList.innerHTML = '';
    }
  }

  // Compute Related Knowledge
  const relWrap = $('drawer-related');
  const relPills = $('drawer-related-pills');
  if (relWrap && relPills) {
    const itemTokens = new Set([...(item.tags || []), ...(item.stack || []), item.label, item.category].filter(Boolean).map(s => String(s).toLowerCase()));
    const related = getGraphItems().filter(other => {
      if (other._key === item._key) return false;
      const body = String(other.content || '');
      if (item.title && body.includes(`[[${item.title}]]`)) return true;
      const otherTokens = [...(other.tags || []), ...(other.stack || []), other.label].filter(Boolean).map(s => String(s).toLowerCase());
      return otherTokens.some(t => itemTokens.has(t)) || other._kind === item._kind;
    }).slice(0, 4);
    if (related.length) {
      relWrap.hidden = false;
      relPills.innerHTML = related.map(r =>
        `<button type="button" class="related-card-pill" data-open-key="${escapeHtml(r._key)}"><span class="lab-tag">${escapeHtml(r.label || r._kind)}</span><span>${escapeHtml(r.title)}</span></button>`
      ).join('');
    } else {
      relWrap.hidden = true;
    }
  }
  $('drawer-scroll').scrollTop = 0;
  syncDrawerScrollState();

  const backdrop = $('drawer-backdrop');
  rememberFocusBeforeOverlay(backdrop);
  backdrop.classList.add('open');
  backdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  document.body.style.overflow = 'hidden';
  focusOverlayDialog(backdrop);

  if (evidenceHits) {
    requestAnimationFrame(() => {
      const mark = bodyEl.querySelector('.search-hit');
      if (!mark) return;
      const scroller = $('drawer-scroll');
      const offset = mark.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTop = Math.max(0, scroller.scrollTop + offset - Math.min(160, scroller.clientHeight * 0.28));
    });
  }
}

function stopSpeech() {
  try { window.speechSynthesis?.cancel(); } catch {}
  const btn = $('drawer-speak-btn');
  if (btn) { btn.classList.remove('active'); btn.textContent = '朗读'; }
}

function toggleSpeech() {
  if (!('speechSynthesis' in window)) {
    showToast('当前浏览器不支持语音朗读');
    return;
  }
  const btn = $('drawer-speak-btn');
  if (window.speechSynthesis.speaking) {
    stopSpeech();
    showToast('已停止朗读');
    return;
  }
  if (!state.activeItem) return;
  const plain = `${state.activeItem.item.title || ''}。${state.activeItem.rawMd.replace(/```[\s\S]*?```/g, ' 代码块 ').replace(/[#*`>\[\]()]/g, ' ')}`;
  const utter = new SpeechSynthesisUtterance(plain.slice(0, 4000));
  utter.lang = 'zh-CN';
  utter.rate = 1.05;
  utter.onend = stopSpeech;
  utter.onerror = stopSpeech;
  window.speechSynthesis.speak(utter);
  if (btn) { btn.classList.add('active'); btn.textContent = '停止'; }
  showToast('开始语音朗读');
}

function closeDrawer() {
  stopSpeech();
  setDrawerMoreMenu(false);
  if ($('drawer-back-top')) $('drawer-back-top').hidden = true;
  if ($('drawer-progress-pct')) $('drawer-progress-pct').hidden = true;
  const backdrop = $('drawer-backdrop');
  const wasOpen = backdrop.classList.contains('open');
  const drawer = $('reader-drawer');
  if (drawer) {
    drawer.classList.remove('is-pulling', 'is-pull-closing');
    drawer.style.transform = '';
  }
  backdrop.classList.remove('open');
  backdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('drawer-open');
  document.body.style.overflow = '';
  state.activeItem = null;
  if (wasOpen) restoreFocusAfterOverlay();
}

/* ===== COMMAND PALETTE ===== */
function getQuickCommands() {
  return [
    { _kind: 'cmd', title: '⚡ 切换明暗主题', desc: '深色工作室 ↔ 浅色纸质主题 (T)', run: toggleTheme },
    { _kind: 'cmd', title: '⚡ 开始 / 暂停专注计时', desc: 'Deep Flow 番茄钟', run: toggleTimer },
    { _kind: 'cmd', title: '⚡ 打开知识关联图谱', desc: '支持缩放、平移与拖拽节点 (G)', run: () => setView('graph') },
    { _kind: 'cmd', title: '⚡ 打开代码与 Markdown 演算板', desc: 'HTML/CSS/JS 三栏实时沙盒与 Console (S)', run: () => setView('sandbox') },
    { _kind: 'cmd', title: '⚡ 打开开发者随手工具箱', desc: 'JSON / Token / 正则 / 配色 / Base64 (B)', run: () => setView('toolbox') },
    { _kind: 'cmd', title: '⚡ 打开架构与流程图绘图板', desc: '极简箭头语法实时生成矢量 SVG (D)', run: () => setView('diagram') },
    { _kind: 'cmd', title: '⚡ 打开 Vibe 任务看板', desc: '拖拽推进灵感池 / 进行中 / 已上线 (K)', run: () => setView('kanban') },
    { _kind: 'cmd', title: '⚡ 打开 Agent Skill 锻造台', desc: '可视化编排、导出与发布 SKILL.md (F)', run: () => setView('forge') },
    { _kind: 'cmd', title: '⚡ 打开 3D 知识闪卡复习', desc: '翻转卡片主动回忆核心工程心法 (R)', run: () => setView('flashcards') },
    { _kind: 'cmd', title: '⚡ 打开 Prompt 变量工坊', desc: '实时拼装并复制 Vibe Coding 提示词 (P)', run: () => setView('prompts') },
    { _kind: 'cmd', title: '⚡ 进入分栏笔记工作台', desc: '左侧索引 + 右侧实时阅读', run: () => setView('notes') },
    { _kind: 'cmd', title: '⚡ 新建个人知识笔记', desc: 'Markdown 编辑器 (N)', run: openNoteEditor }
  ];
}

function executeCmdItem(chosen) {
  if (!chosen) return;
  if (chosen._kind === 'cmd' && typeof chosen.run === 'function') chosen.run();
  else openDrawerForItem(chosen);
}

function openCommandPalette() {
  openModal('cmd-backdrop');
  $('cmd-input').value = '';
  renderCommandResults('');
  setTimeout(() => $('cmd-input').focus(), 20);
}

function renderCommandResults(query) {
  const rawQuery = String(query || '').trim();
  const q = rawQuery.toLowerCase();
  const commands = getQuickCommands();
  const all = getAllSearchableItems();
  let ordered = [];

  if (!q) {
    ordered = [
      ...commands.slice(0, 4).map(item => ({ item })),
      ...all.filter(item => item._kind !== 'news').slice(0, 10).map(item => ({ item }))
    ];
  } else {
    const ranked = searchItems(all, rawQuery, { limit: 60 });
    const knowledge = ranked.filter(result => result.item._kind !== 'news').slice(0, 8);
    const news = ranked.filter(result => result.item._kind === 'news').slice(0, 4);
    const knowledgeFirst = !news.length || (knowledge.length > 0 && knowledge[0].score >= news[0].score);
    const evidence = knowledgeFirst ? [...knowledge, ...news] : [...news, ...knowledge];
    const commandHits = searchItems(commands, rawQuery, { limit: 5 });
    ordered = [...evidence, ...commandHits];
  }

  state.cmdItems = ordered.map(result => result.item);
  state.cmdIndex = 0;

  const wrap = $('cmd-results');
  const cmdInput = $('cmd-input');
  if (!ordered.length) {
    const suggestions = ['Cloudflare', 'RAG', 'Linear', 'Claude Code'];
    wrap.innerHTML = `<div class="empty-box cmd-empty" style="margin:8px">` +
      `<div>没有找到匹配「${escapeHtml(rawQuery)}」的内容</div>` +
      `<div class="cmd-empty-title">换个更短的关键词试试：</div>` +
      `<div class="cmd-empty-suggestions">${suggestions.map(s => `<button type="button" class="recent-pill" data-cmd-suggest="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}</div>` +
    `</div>`;
    cmdInput?.setAttribute('aria-activedescendant', '');
    cmdInput?.setAttribute('aria-expanded', 'true');
    return;
  }

  const kindNames = { cmd: '命令', skill: 'Skill', tool: '工具', note: '笔记', project: '项目', news: '资讯' };
  let html = '';
  let lastGroup = '';
  ordered.forEach((result, idx) => {
    const item = result.item;
    const grp = item._kind === 'cmd' ? '快捷命令' : (item._kind === 'news' ? '实时资讯' : '知识库条目');
    if (grp !== lastGroup) {
      html += `<div class="cmd-group-label">${grp}</div>`;
      lastGroup = grp;
    }
    const terms = result.terms || [];
    const titleHtml = highlightText(item.title || '', terms);
    const subText = result.snippet || item.desc || item.summary || '';
    const subHtml = highlightText(subText, terms);
    html += `<button type="button" class="cmd-item${idx === 0 ? ' selected' : ''}" id="cmd-opt-${idx}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}" data-cmd-idx="${idx}">` +
      `<div class="cmd-item-main"><div class="cmd-item-title">${titleHtml}</div><div class="cmd-item-sub">${subHtml}</div></div>` +
      `<span class="cmd-item-badge">${escapeHtml(kindNames[item._kind] || '文档')}</span>` +
    `</button>`;
  });
  wrap.innerHTML = html;
  cmdInput?.setAttribute('aria-activedescendant', 'cmd-opt-0');
  cmdInput?.setAttribute('aria-expanded', 'true');
}

function updateCmdSelection(delta) {
  if (!state.cmdItems.length) return;
  state.cmdIndex = (state.cmdIndex + delta + state.cmdItems.length) % state.cmdItems.length;
  $('cmd-results').querySelectorAll('.cmd-item').forEach((el, i) => {
    const active = i === state.cmdIndex;
    el.classList.toggle('selected', active);
    el.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) el.scrollIntoView({ block: 'nearest' });
  });
  $('cmd-input')?.setAttribute('aria-activedescendant', `cmd-opt-${state.cmdIndex}`);
}

/* ===== MODALS & BACKUP ===== */
let lastFocusedBeforeOverlay = null;

function isOverlayOpen() {
  return Boolean(
    $('drawer-backdrop')?.classList.contains('open') ||
    MODAL_IDS.some(id => $(id)?.classList.contains('open'))
  );
}

function rememberFocusBeforeOverlay(el) {
  if (!el || el.classList.contains('open')) return;
  const active = document.activeElement;
  if (active && active !== document.body && !el.contains(active)) {
    lastFocusedBeforeOverlay = active;
  }
}

function restoreFocusAfterOverlay() {
  if (isOverlayOpen()) return;
  const target = lastFocusedBeforeOverlay;
  lastFocusedBeforeOverlay = null;
  if (target && document.contains(target) && typeof target.focus === 'function') {
    try { target.focus({ preventScroll: true }); } catch {}
  }
}

function focusOverlayDialog(backdrop) {
  const dialog = backdrop?.querySelector('[role="dialog"]') || backdrop;
  if (!dialog) return;
  if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
  try { dialog.focus({ preventScroll: true }); } catch {}
}

function getFocusable(root) {
  return [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.hidden && el.getClientRects().length > 0);
}

/* Keep Tab / Shift+Tab cycling inside the top-most dialog. */
function trapTabKey(e) {
  const modalEl = MODAL_IDS.map(id => $(id)).filter(el => el?.classList.contains('open')).pop();
  const backdrop = modalEl || ($('drawer-backdrop')?.classList.contains('open') ? $('drawer-backdrop') : null);
  if (!backdrop) return;
  const dialog = backdrop.querySelector('[role="dialog"]') || backdrop;
  const focusables = getFocusable(dialog);
  if (!focusables.length) { e.preventDefault(); dialog.focus?.(); return; }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (!dialog.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return;
  }
  if (e.shiftKey && (active === first || active === dialog)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

function openModal(id) {
  const el = $(id);
  if (!el) return;
  rememberFocusBeforeOverlay(el);
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  focusOverlayDialog(el);
}

function closeModal(id) {
  const el = $(id);
  if (!el) return;
  const wasOpen = el.classList.contains('open');
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  if (wasOpen) restoreFocusAfterOverlay();
}

function openNoteEditor(noteToEdit = null) {
  openModal('note-backdrop');
  $('note-form').reset();
  state.editingNoteId = noteToEdit?.id || null;
  $('editor-heading').textContent = state.editingNoteId ? '编辑本地知识笔记' : '新建个人知识笔记';
  $('note-title').value = noteToEdit?.title || '';
  $('note-label').value = noteToEdit?.label || 'Vibe Coding';
  $('note-desc').value = noteToEdit?.desc || '';
  $('note-content').value = noteToEdit?.content || '';
  $('note-preview-box').hidden = true;
  $('note-content').hidden = false;
  $('note-preview-toggle').textContent = '预览渲染';
  setTimeout(() => $('note-title').focus(), 20);
}

function openPromptModal() {
  openModal('prompt-backdrop');
  $('prompt-form').reset();
  $('prompt-cat').value = 'VIBE CODING';
  setTimeout(() => $('prompt-title').focus(), 20);
}

function exportNotesJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    localNotes: state.localNotes,
    customPrompts: state.customPrompts,
    savedIds: [...state.savedIds],
    activityMap: state.activityMap,
    kanbanTasks: kanbanController?.getTasks() || []
  };
  downloadFile('vibekb-studio-backup.json', JSON.stringify(payload, null, 2), 'application/json');
  showToast('已导出完整工作室备份 JSON');
}

function importNotesJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result || '{}'));
      if (Array.isArray(data.localNotes)) {
        const ids = new Set(state.localNotes.map(n => n.id));
        data.localNotes.forEach(n => { if (n?.id && !ids.has(n.id)) state.localNotes.push(n); });
        persistLocalNotes();
      }
      if (Array.isArray(data.customPrompts)) {
        const ids = new Set(state.customPrompts.map(p => p.id));
        data.customPrompts.forEach(p => { if (p?.id && !ids.has(p.id)) state.customPrompts.push(p); });
        persistCustomPrompts();
      }
      if (Array.isArray(data.savedIds)) {
        data.savedIds.forEach(id => state.savedIds.add(id));
        persistSaved();
      }
      if (data.activityMap && typeof data.activityMap === 'object') {
        Object.keys(data.activityMap).forEach(k => {
          state.activityMap[k] = Math.max(state.activityMap[k] || 0, Number(data.activityMap[k]) || 0);
        });
        try { localStorage.setItem(KEYS.activity, JSON.stringify(state.activityMap)); } catch {}
      }
      if (Array.isArray(data.kanbanTasks)) {
        kanbanController?.importTasks(data.kanbanTasks);
      }
      renderAllSections();
      graphController?.build(getGraphItems());
      showToast('备份 JSON 导入成功');
    } catch {
      showToast('导入失败：JSON 格式无效');
    }
  };
  reader.readAsText(file);
}

function showMaintenanceGuide() {
  openDrawerForItem({
    _key: 'guide:maintenance',
    _kind: 'note',
    title: 'VIBE.KB Studio 架构与维护指南',
    label: 'Architecture',
    desc: '模块化 ES 结构、受保护 RSS 管线与长期知识沉淀方式。',
    content: [
      '## 1. 模块化代码结构',
      '| 模块 | 职责 |',
      '| --- | --- |',
      '| `js/markdown.js` | 离线语法高亮引擎 + 表格/任务列表 Markdown 渲染 |',
      '| `js/graph.js` | 支持缩放/平移/高亮搜索的 Canvas 力学知识图谱 |',
      '| `js/sandbox.js` | HTML/CSS/JS 三栏实时沙盒 + Console 日志捕获 + `.html` 导出 |',
      '| `js/app.js` | 主状态管理、分栏笔记、Prompt 工坊、⌘K 与 RSS 管线 |',
      '',
      '## 2. 数据持久维护',
      '- 内置知识条目统一存放在 `data/knowledge.json`，与 370KB 备用新闻彻底分离。',
      '- 浏览器本地新建的笔记与 Prompt 模板支持随时导出/导入 JSON 备份。'
    ].join('\n')
  });
}

/* ===== SCROLL RING & SPOTLIGHT ===== */
function initScrollAndSpotlight() {
  const btn = $('scroll-top-btn');
  const ring = $('scroll-ring-fg');
  window.addEventListener('scroll', () => {
    const st = window.scrollY || document.documentElement.scrollTop;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, st / max) : 0;
    if (btn) btn.hidden = st < 260;
    if (ring) ring.style.strokeDashoffset = String(113.1 * (1 - ratio));
  }, { passive: true });
  btn?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest('.spotlight-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    card.style.setProperty('--my', `${e.clientY - rect.top}px`);
  }, { passive: true });
}

/* ===== EVENTS ===== */
function bindEvents() {
  document.addEventListener('click', (e) => {
    const accentBtn = e.target.closest('[data-set-accent]');
    if (accentBtn) { setAccent(accentBtn.getAttribute('data-set-accent')); return; }

    const emptyActionBtn = e.target.closest('[data-empty-action]');
    if (emptyActionBtn) {
      const action = emptyActionBtn.getAttribute('data-empty-action');
      if (action === 'retry-knowledge') retryKnowledgeLoad();
      else if (action === 'reset-skill-filter') { state.skillTag = '全部'; renderSkills(); }
      else if (action === 'reset-tool-filters') {
        state.toolTier = '全部';
        state.toolCat = '全部';
        document.querySelectorAll('[data-tool-tier]').forEach(b => b.classList.toggle('active', b.getAttribute('data-tool-tier') === '全部'));
        renderTools();
      } else if (action === 'clear-notes-search') {
        state.notesQuery = '';
        if ($('notes-search-input')) $('notes-search-input').value = '';
        renderNotes();
      } else if (action === 'new-note') openNoteEditor();
      return;
    }

    const navBtn = e.target.closest('[data-view]');
    if (navBtn) { e.preventDefault(); setView(navBtn.getAttribute('data-view')); return; }

    const bmBtn = e.target.closest('[data-bookmark]');
    if (bmBtn) { e.stopPropagation(); toggleBookmark(bmBtn.getAttribute('data-bookmark')); return; }

    // v53 panel 5: compare toggle is a native checkbox inside a label; the
    // click only stops card-open, the state change comes from `change`.
    const compareWrap = e.target.closest('.compare-toggle-btn');
    if (compareWrap) { e.stopPropagation(); return; }

    const compareBtn = e.target.closest('[data-compare]');
    if (compareBtn) { e.stopPropagation(); return; }

    const copySkillBtn = e.target.closest('[data-quick-copy]');
    if (copySkillBtn) {
      e.stopPropagation();
      const sItem = findItemByKey(copySkillBtn.getAttribute('data-quick-copy'));
      if (sItem) copyText(sItem.content || sItem.title, '已复制 Skill 内容');
      return;
    }

    const sbTabBtn = e.target.closest('[data-sb-tab]');
    if (sbTabBtn) { sandboxController?.setTab(sbTabBtn.getAttribute('data-sb-tab')); return; }

    const sbVpBtn = e.target.closest('[data-sb-vp]');
    if (sbVpBtn) { sandboxController?.setViewport(sbVpBtn.getAttribute('data-sb-vp')); return; }

    const skillTagBtn = e.target.closest('[data-skill-tag]');
    if (skillTagBtn) { state.skillTag = skillTagBtn.getAttribute('data-skill-tag'); renderSkills(); return; }

    const toolTierBtn = e.target.closest('[data-tool-tier]');
    if (toolTierBtn) {
      state.toolTier = toolTierBtn.getAttribute('data-tool-tier');
      document.querySelectorAll('[data-tool-tier]').forEach(b => b.classList.toggle('active', b === toolTierBtn));
      renderTools();
      return;
    }

    const toolCatBtn = e.target.closest('[data-tool-cat]');
    if (toolCatBtn) { state.toolCat = toolCatBtn.getAttribute('data-tool-cat'); renderTools(); return; }

    const newsTopicBtn = e.target.closest('[data-news-topic]');
    if (newsTopicBtn) {
      const topic = newsTopicBtn.getAttribute('data-news-topic');
      const nextQ = state.newsQuery.trim().toLowerCase() === topic.toLowerCase() ? '' : topic;
      state.newsQuery = nextQ;
      if ($('news-search-input')) $('news-search-input').value = nextQ;
      renderNews();
      return;
    }

    const newsToNoteBtn = e.target.closest('[data-news-to-note]');
    if (newsToNoteBtn) {
      e.stopPropagation();
      const item = findItemByKey(newsToNoteBtn.getAttribute('data-news-to-note'));
      if (item) saveNewsToNote(item);
      return;
    }

    const mdInsertBtn = e.target.closest('[data-md-insert]');
    if (mdInsertBtn) {
      const ta = $('note-content');
      if (!ta) return;
      const snippets = {
        h2: '\n## 小节标题\n',
        bold: '**重点内容**',
        code: '\n```ts\n// code here\n```\n',
        task: '\n- [ ] 待办事项\n',
        quote: '\n> 核心观点摘录\n',
        table: '\n| 维度 | 说明 |\n| --- | --- |\n| 示例 | 内容 |\n',
        wikilink: '[[关联知识标题]]'
      };
      const text = snippets[mdInsertBtn.getAttribute('data-md-insert')] || '';
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? ta.value.length;
      ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + text.length;
      return;
    }

    const newsCatBtn = e.target.closest('[data-news-cat]');
    if (newsCatBtn) {
      state.newsCategory = newsCatBtn.getAttribute('data-news-cat');
      state.newsPageSize = state.view === 'overview' ? 8 : 18;
      renderNews();
      return;
    }

    const newsLayoutBtn = e.target.closest('[data-news-layout]');
    if (newsLayoutBtn) {
      state.newsLayout = newsLayoutBtn.getAttribute('data-news-layout');
      document.querySelectorAll('[data-news-layout]').forEach(b => b.classList.toggle('active', b === newsLayoutBtn));
      renderNews();
      return;
    }

    const graphFilterBtn = e.target.closest('[data-graph-filter]');
    if (graphFilterBtn) {
      document.querySelectorAll('[data-graph-filter]').forEach(b => b.classList.toggle('active', b === graphFilterBtn));
      graphController?.setFilter(graphFilterBtn.getAttribute('data-graph-filter'), getGraphItems());
      return;
    }

    const presetBtn = e.target.closest('.flow-preset');
    if (presetBtn) { setTimerPreset(parseInt(presetBtn.getAttribute('data-mins'), 10)); return; }

    const soundBtn = e.target.closest('[data-sound]');
    if (soundBtn) {
      const m = soundBtn.getAttribute('data-sound');
      soundscapeController?.setMode(m);
      document.querySelectorAll('[data-sound]').forEach(b => b.classList.toggle('active', b === soundBtn));
      const names = { off: '已关闭白噪音', rain: '细雨白噪音已开启', brown: '深海低频白噪音已开启', drone: '工作室氛围音已开启' };
      showToast(names[m] || m);
      return;
    }

    const promptBtn = e.target.closest('[data-prompt-id]');
    if (promptBtn) { state.activePromptId = promptBtn.getAttribute('data-prompt-id'); renderPromptWorkbench(); return; }

    const tocBtn = e.target.closest('[data-scroll-id]');
    if (tocBtn) {
      const targetId = tocBtn.getAttribute('data-scroll-id');
      if (tocBtn.closest('#drawer-toc')) {
        const bodyEl = $('drawer-body');
        const scroller = $('drawer-scroll');
        const heading = bodyEl ? [...bodyEl.querySelectorAll('h2, h3, h4')].find(h => h.id === targetId) : null;
        if (heading && scroller) {
          const top = computeDrawerScrollTarget(
            scroller.getBoundingClientRect().top,
            scroller.scrollTop,
            heading.getBoundingClientRect().top,
            20
          );
          scroller.scrollTo({ top, behavior: 'smooth' });
          syncDrawerTocActive(targetId);
        }
      } else {
        $(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    const cmdSuggest = e.target.closest('[data-cmd-suggest]');
    if (cmdSuggest) {
      const suggestion = cmdSuggest.getAttribute('data-cmd-suggest') || '';
      const input = $('cmd-input');
      input.value = suggestion;
      renderCommandResults(suggestion);
      input.focus();
      return;
    }

    const cmdBtn = e.target.closest('[data-cmd-idx]');
    if (cmdBtn) {
      const chosen = state.cmdItems[Number(cmdBtn.getAttribute('data-cmd-idx'))];
      closeModal('cmd-backdrop');
      executeCmdItem(chosen);
      return;
    }

    const noteClick = e.target.closest('[data-note-click]');
    if (noteClick) {
      const key = noteClick.getAttribute('data-note-click');
      const item = findItemByKey(key);
      if (!item) return;
      if (state.view === 'notes') {
        state.selectedNoteKey = key;
        bumpActivity(1);
        renderNotes();
      } else {
        openDrawerForItem(item);
      }
      return;
    }

    const openEl = e.target.closest('[data-open-key]');
    if (openEl) {
      const item = findItemByKey(openEl.getAttribute('data-open-key'));
      if (item) openDrawerForItem(item);
      return;
    }

    const wikiEl = e.target.closest('[data-wiki-link]');
    if (wikiEl) {
      const target = wikiEl.getAttribute('data-wiki-link').trim().toLowerCase();
      const found = getAllSearchableItems().find(x =>
        (x.title || '').toLowerCase() === target || (x.title || '').toLowerCase().includes(target)
      );
      if (found) openDrawerForItem(found);
      else showToast(`未找到词条「${wikiEl.getAttribute('data-wiki-link')}」`);
    }
  });

  // Graph controls
  $('graph-search-input').addEventListener('input', e => graphController?.setSearch(e.target.value));
  $('graph-zoom-in').addEventListener('click', () => graphController?.zoomBy(1.2));
  $('graph-zoom-out').addEventListener('click', () => graphController?.zoomBy(0.82));
  $('graph-reset-btn').addEventListener('click', () => {
    graphController?.resetCamera();
    graphController?.build(getGraphItems());
    showToast('已重置知识图谱视图');
  });

  // Prompt Workbench
  $('wb-vars-grid').addEventListener('input', (e) => {
    const varName = e.target.getAttribute('data-wb-var');
    if (!varName) return;
    const active = getAllPrompts().find(p => p.id === state.activePromptId);
    if (!active) return;
    state.promptValues[active.id] = state.promptValues[active.id] || {};
    state.promptValues[active.id][varName] = e.target.value;
    updatePromptOutput(active);
  });
  function renderPromptHistory() {
    const bar = $('wb-history-bar');
    const pills = $('wb-history-pills');
    if (!bar || !pills) return;
    if (!state.promptHistory.length) { bar.hidden = true; return; }
    bar.hidden = false;
    pills.innerHTML = state.promptHistory.map((h, i) =>
      `<button type="button" class="recent-pill" data-wb-hist="${i}">${escapeHtml(h.title)} · ${escapeHtml(h.time)}</button>`
    ).join('');
  }

  $('wb-history-pills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wb-hist]');
    if (!btn) return;
    const h = state.promptHistory[Number(btn.getAttribute('data-wb-hist'))];
    if (h) copyText(h.text, `已重新复制「${h.title}」`);
  });

  $('wb-copy-btn').addEventListener('click', () => {
    const active = getAllPrompts().find(p => p.id === state.activePromptId);
    if (active) {
      const compiled = compilePrompt(active);
      copyText(compiled, '已复制最终 Prompt');
      state.promptHistory = [
        { title: active.title, text: compiled, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
        ...state.promptHistory
      ].slice(0, 4);
      renderPromptHistory();
      bumpActivity(1);
    }
  });
  $('wb-delete-btn').addEventListener('click', () => {
    state.customPrompts = state.customPrompts.filter(p => p.id !== state.activePromptId);
    persistCustomPrompts();
    state.activePromptId = DEFAULT_PROMPTS[0].id;
    renderPromptWorkbench();
    showToast('已删除自定义模板');
  });

  // Sandbox buttons
  $('sb-preset-btn').addEventListener('click', () => sandboxController?.cyclePreset());
  $('sb-copy-btn').addEventListener('click', () => copyText(sandboxController?.getActiveCode() || '', '已复制当前代码'));
  $('sb-download-btn').addEventListener('click', () => sandboxController?.downloadHtml());
  $('sb-save-note-btn').addEventListener('click', () => sandboxController?.saveAsNote());
  $('sb-clear-console').addEventListener('click', () => sandboxController?.clearConsole());

  // Notes split-pane & search & backup
  $('notes-search-input').addEventListener('input', e => { state.notesQuery = e.target.value; renderNotes(); });
  $('nr-download-md').addEventListener('click', () => {
    const note = findItemByKey(state.selectedNoteKey);
    if (note) { downloadFile(`${note.title || 'note'}.md`, `# ${note.title}\n\n${note.content || ''}`); showToast('已导出 .md 文件'); }
  });
  $('nr-open-drawer').addEventListener('click', () => {
    const note = findItemByKey(state.selectedNoteKey);
    if (note) openDrawerForItem(note);
  });
  $('export-notes-btn').addEventListener('click', exportNotesJson);
  $('import-notes-btn').addEventListener('click', () => $('import-json-input').click());
  $('import-json-input').addEventListener('change', (e) => {
    if (e.target.files?.[0]) { importNotesJson(e.target.files[0]); e.target.value = ''; }
  });

  // Topbar, Labs Dropdown, Drawer More Menu & Timer
  $('labs-dropdown-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = $('labs-dropdown')?.classList.contains('open');
    setLabsDropdown(!isOpen);
  });
  $('hero-labs-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setLabsDropdown(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('drawer-more-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = $('drawer-more-menu');
    if (menu) setDrawerMoreMenu(menu.hidden);
  });
  $('drawer-more-menu')?.addEventListener('click', () => {
    setDrawerMoreMenu(false);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#labs-dropdown') && !e.target.closest('#hero-labs-btn')) {
      setLabsDropdown(false);
    }
    if (!e.target.closest('.drawer-more-wrap') && $('drawer-more-menu')) {
      setDrawerMoreMenu(false);
    }
  });

  $('theme-toggle')?.addEventListener('click', toggleTheme);
  $('terminal-trigger')?.addEventListener('click', () => terminalController?.toggle());
  $('hero-terminal-btn')?.addEventListener('click', () => terminalController?.open());
  $('topbar-theme-btn')?.addEventListener('click', toggleTheme);
  $('cmd-trigger')?.addEventListener('click', openCommandPalette);

  // Floating Text Selection Popover inside Reading Drawer
  let lastSelectionText = '';
  const selPop = $('sel-popover');
  const hideSelPop = () => { if (selPop) selPop.hidden = true; };
  $('drawer-body')?.addEventListener('mouseup', () => {
    setTimeout(() => {
      const sel = window.getSelection && window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (!sel || text.length < 3 || !selPop) { hideSelPop(); return; }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) { hideSelPop(); return; }
      lastSelectionText = text;
      selPop.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, rect.left + rect.width / 2))}px`;
      selPop.style.top = `${Math.max(54, rect.top - 10)}px`;
      selPop.hidden = false;
    }, 10);
  });
  document.addEventListener('mousedown', (e) => {
    if (selPop && !selPop.hidden && !e.target.closest('#sel-popover')) hideSelPop();
  });
  $('sel-copy-btn')?.addEventListener('click', () => {
    if (lastSelectionText) copyText(lastSelectionText, '已复制选中段落');
    hideSelPop();
  });
  $('sel-quote-btn')?.addEventListener('click', () => {
    if (lastSelectionText) $('drawer-quote-btn')?.click();
    hideSelPop();
  });
  $('sel-canvas-btn')?.addEventListener('click', () => {
    if (lastSelectionText && canvasController) {
      const srcTitle = state.activeItem?.item?.title || '阅读摘录';
      canvasController.addNode({
        title: `摘录 · ${srcTitle.slice(0, 18)}`,
        body: lastSelectionText.slice(0, 180),
        kind: 'quote',
        color: '#f59e0b',
        refKey: state.activeItem?.key || ''
      });
      hideSelPop();
      showToast('已将选中片段发送到无限空间画布', {
        label: '查看画布 →',
        onClick: () => { closeDrawer(); setView('canvas'); }
      });
    }
  });
  $('hero-search-btn')?.addEventListener('click', openCommandPalette);
  $('shortcuts-btn')?.addEventListener('click', () => { setLabsDropdown(false); openModal('shortcuts-backdrop'); });
  $('shortcuts-close-btn')?.addEventListener('click', () => closeModal('shortcuts-backdrop'));
  $('shortcuts-backdrop')?.addEventListener('click', e => { if (e.target === $('shortcuts-backdrop')) closeModal('shortcuts-backdrop'); });
  $('topbar-timer-pill')?.addEventListener('click', () => {
    setLabsDropdown(false);
    const pop = $('flow-popover');
    if (pop) pop.hidden = !pop.hidden;
  });
  $('flow-popover-close')?.addEventListener('click', () => {
    if ($('flow-popover')) $('flow-popover').hidden = true;
  });
  $('cta-new-note-btn')?.addEventListener('click', () => openNoteEditor());
  $('flow-toggle-btn')?.addEventListener('click', toggleTimer);
  $('flow-reset-btn')?.addEventListener('click', () => setTimerPreset(Math.round(state.timerTotal / 60)));
  $('sound-volume')?.addEventListener('input', e => soundscapeController?.setVolume(e.target.value));
  $('open-note-editor')?.addEventListener('click', () => openNoteEditor());
  $('section-add-note-btn')?.addEventListener('click', () => openNoteEditor());
  $('add-prompt-btn')?.addEventListener('click', openPromptModal);
  $('add-guide-btn')?.addEventListener('click', showMaintenanceGuide);

  // Compare dock & modal
  document.addEventListener('change', (e) => {
    const compareInput = e.target.closest('.compare-toggle-input');
    if (!compareInput) return;
    e.stopPropagation();
    toggleCompare(compareInput.getAttribute('data-compare'));
  });

  $('compare-clear-btn').addEventListener('click', () => { state.compareIds = []; renderTools(); renderCompareDock(); });
  $('compare-open-btn').addEventListener('click', openCompareModal);
  $('compare-close-btn').addEventListener('click', () => closeModal('compare-backdrop'));
  $('compare-backdrop').addEventListener('click', e => { if (e.target === $('compare-backdrop')) closeModal('compare-backdrop'); });
  $('compare-export-md')?.addEventListener('click', () => {
    const items = state.compareIds.map(findItemByKey).filter(Boolean);
    if (items.length < 2) return;
    const [a, b] = items;
    const md = [
      `| 维度 | ${a.title} | ${b.title} |`,
      '| --- | --- | --- |',
      `| 分类 | ${a.label || '-'} | ${b.label || '-'} |`,
      `| 主力分级 | ${a.tier || '-'} | ${b.tier || '-'} |`,
      `| 定价模式 | ${a.pricing || '-'} | ${b.pricing || '-'} |`,
      `| 最适合场景 | ${a.bestFor || '-'} | ${b.bestFor || '-'} |`,
      `| 代表生态 | ${(a.stack || []).join(', ') || '-'} | ${(b.stack || []).join(', ') || '-'} |`
    ].join('\n');
    copyText(md, '已复制 Markdown 工具对比表');
  });

  // Quick-Capture Scratchpad (Q)
  const SCRATCH_KEY = 'vibekb_scratchpad_v1';
  const spEl = $('scratchpad-popover');
  const spInput = $('scratchpad-input');
  const spCount = $('scratchpad-count');
  const syncScratchCount = () => {
    if (spCount && spInput) spCount.textContent = `${spInput.value.length} 字`;
  };
  if (spInput) {
    try { spInput.value = localStorage.getItem(SCRATCH_KEY) || ''; } catch {}
    syncScratchCount();
    spInput.addEventListener('input', () => {
      try { localStorage.setItem(SCRATCH_KEY, spInput.value); } catch {}
      syncScratchCount();
    });
  }
  const toggleScratchpad = (force) => {
    if (!spEl) return;
    const nextOpen = typeof force === 'boolean' ? force : spEl.hidden;
    spEl.hidden = !nextOpen;
    if (nextOpen) setTimeout(() => spInput?.focus(), 20);
  };
  $('open-scratchpad-btn')?.addEventListener('click', () => { setLabsDropdown(false); toggleScratchpad(true); });
  $('scratchpad-close-btn')?.addEventListener('click', () => toggleScratchpad(false));
  $('scratchpad-clear-btn')?.addEventListener('click', () => {
    if (!spInput) return;
    spInput.value = '';
    try { localStorage.setItem(SCRATCH_KEY, ''); } catch {}
    syncScratchCount();
    showToast('闪念便签已清空');
  });
  $('scratchpad-to-note')?.addEventListener('click', () => {
    const text = (spInput?.value || '').trim();
    if (!text) { showToast('请先写点内容再转为笔记'); return; }
    const firstLine = text.split(/\r?\n/)[0].replace(/^#+\s*/, '').slice(0, 42);
    toggleScratchpad(false);
    openNoteEditor();
    $('note-title').value = firstLine || '闪念灵感整理';
    $('note-label').value = 'Scratchpad';
    $('note-content').value = text;
  });
  $('scratchpad-to-kanban')?.addEventListener('click', () => {
    const text = (spInput?.value || '').trim();
    if (!text) { showToast('请先写点内容再发到看板'); return; }
    const title = text.split(/\r?\n/)[0].slice(0, 60);
    const existing = kanbanController?.getTasks() || [];
    kanbanController?.importTasks([{ id: `kb-${Date.now()}`, title, tag: 'Scratchpad', prio: 'p1', col: 'backlog' }, ...existing]);
    showToast('已发送到 Vibe 任务看板 · 灵感池', { label: '去看板 →', onClick: () => setView('kanban') });
  });

  // News controls
  $('news-search-input').addEventListener('input', e => { state.newsQuery = e.target.value; renderNews(); });
  $('news-load-more').addEventListener('click', () => {
    if (state.view === 'overview') { state.newsPageSize = 24; setView('news'); }
    else { state.newsPageSize += 16; renderNews(); }
  });
  $('news-refresh-btn').addEventListener('click', () => {
    const btn = $('news-refresh-btn');
    if (btn.disabled || state.newsRefreshing) return;
    const icon = btn.querySelector('.refresh-icon');
    const label = btn.querySelector('.refresh-label');
    // v53 item 10: loading ring + visible 「刷新中…」 text, disabled + aria-busy while loading.
    state.newsRefreshing = true;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.classList.add('is-loading');
    if (label) label.textContent = '刷新中…';
    icon?.classList.add('spinning');
    renderNews();
    loadNews(true).then(() => {
      state.newsRefreshing = false;
      renderNews();
      showToast('已同步最新全球资讯');
    }).finally(() => {
      btn.disabled = false;
      btn.setAttribute('aria-busy', 'false');
      btn.classList.remove('is-loading');
      if (label) label.textContent = '刷新';
      icon?.classList.remove('spinning');
    });
  });

  // Drawer
  $('drawer-close-btn').addEventListener('click', closeDrawer);
  $('drawer-backdrop').addEventListener('click', e => { if (e.target === $('drawer-backdrop')) closeDrawer(); });
  // v53 panel 3: mobile pull-to-close. Finger-follow translateY while the
  // reader is at scrollTop 0; release past threshold (or a quick flick) closes.
  (() => {
    const backdrop = $('drawer-backdrop');
    const drawer = $('reader-drawer');
    const scroller = $('drawer-scroll');
    if (!backdrop || !drawer || !scroller) return;
    let tracking = false;
    let startY = 0;
    let startX = 0;
    let deltaY = 0;
    let startTime = 0;
    let lockedAxis = null;

    const resetPull = () => {
      drawer.classList.remove('is-pulling', 'is-pull-closing');
      drawer.style.transform = '';
      tracking = false;
      deltaY = 0;
      lockedAxis = null;
    };

    backdrop.addEventListener('touchstart', (e) => {
      if (!backdrop.classList.contains('open') || e.touches.length !== 1) return;
      if (scroller.scrollTop > 0) return;
      if (e.target.closest('button, a, input, textarea, select, [role="menu"]')) return;
      tracking = true;
      lockedAxis = null;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      startTime = Date.now();
      deltaY = 0;
    }, { passive: true });

    backdrop.addEventListener('touchmove', (e) => {
      if (!tracking || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      const dx = e.touches[0].clientX - startX;
      if (!lockedAxis) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        lockedAxis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
        if (lockedAxis === 'x') { tracking = false; return; }
      }
      if (dy <= 0 || scroller.scrollTop > 0) {
        if (deltaY > 0) {
          deltaY = 0;
          drawer.style.transform = '';
          drawer.classList.remove('is-pulling');
        }
        return;
      }
      e.preventDefault();
      deltaY = dy;
      drawer.classList.add('is-pulling');
      drawer.style.transform = `translateY(${Math.round(dy)}px)`;
    }, { passive: false });

    const finishPull = () => {
      if (!tracking) return;
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = deltaY / elapsed;
      const threshold = Math.min(140, Math.max(72, drawer.getBoundingClientRect().height * 0.22));
      const shouldClose = deltaY > threshold || (deltaY > 28 && velocity > 0.55);
      const pulled = deltaY;
      tracking = false;
      lockedAxis = null;
      drawer.classList.remove('is-pulling');
      if (shouldClose && pulled > 0) {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        if (reduce) { resetPull(); closeDrawer(); return; }
        drawer.classList.add('is-pull-closing');
        drawer.style.transform = 'translateY(100%)';
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resetPull();
          closeDrawer();
        };
        drawer.addEventListener('transitionend', finish, { once: true });
        setTimeout(finish, 240);
      } else {
        drawer.classList.remove('is-pull-closing');
        drawer.style.transform = '';
        deltaY = 0;
      }
    };
    backdrop.addEventListener('touchend', finishPull, { passive: true });
    backdrop.addEventListener('touchcancel', () => {
      if (!tracking) return;
      resetPull();
    }, { passive: true });
  })();
  $('drawer-font-dec').addEventListener('click', () => adjustProseSize(-1));
  $('drawer-font-inc').addEventListener('click', () => adjustProseSize(1));
  $('drawer-wide-btn').addEventListener('click', () => {
    const w = $('reader-drawer').classList.toggle('wide');
    $('drawer-wide-btn').classList.toggle('active', w);
  });
  $('drawer-bookmark-btn').addEventListener('click', () => { if (state.activeItem) toggleBookmark(state.activeItem.key); });
  $('drawer-copy-btn').addEventListener('click', () => { if (state.activeItem) copyText(state.activeItem.rawMd, '已复制 Markdown 原文'); });
  $('drawer-speak-btn')?.addEventListener('click', toggleSpeech);
  $('drawer-quote-btn')?.addEventListener('click', () => {
    if (!state.activeItem) return;
    const sel = (window.getSelection && window.getSelection().toString().trim()) || '';
    const srcTitle = state.activeItem.item.title || '未命名文档';
    const excerpt = sel || state.activeItem.item.desc || state.activeItem.rawMd.slice(0, 120);
    const entry = `\n\n> ${excerpt.replace(/\n+/g, ' ')}\n>\n> —— 摘录自 [[${srcTitle}]] (${new Date().toLocaleDateString()})`;
    const bookId = 'local-quotes-book';
    const existing = state.localNotes.find(n => n.id === bookId);
    if (existing) {
      existing.content = (existing.content || '') + entry;
      existing.updatedAt = new Date().toISOString();
    } else {
      state.localNotes.unshift({
        id: bookId,
        title: '灵感摘录本 · Quotes',
        label: 'Quotes',
        desc: '阅读过程中一键摘录的核心观点与双链出处',
        content: `## 我的阅读摘录${entry}`,
        createdAt: new Date().toISOString()
      });
    }
    persistLocalNotes();
    bumpActivity(1);
    renderAllSections();
    showToast(sel ? '已摘录选中金句到「灵感摘录本」' : '已摘录摘要到「灵感摘录本」');
  });
  $('drawer-download-btn').addEventListener('click', () => {
    if (!state.activeItem) return;
    const title = state.activeItem.item.title || 'document';
    downloadFile(`${title}.md`, `# ${title}\n\n${state.activeItem.rawMd}`);
    showToast('已下载 .md 文件');
  });
  $('drawer-print-btn')?.addEventListener('click', () => window.print());
  $('drawer-edit-btn')?.addEventListener('click', () => {
    if (!state.activeItem?.item?._local) return;
    const note = state.activeItem.item;
    closeDrawer();
    openNoteEditor(note);
  });
  $('drawer-delete-btn').addEventListener('click', () => {
    if (!state.activeItem?.item?._local) return;
    const item = state.activeItem.item;
    if (item._kind === 'skill') {
      state.localSkills = state.localSkills.filter(s => s.id !== item.id);
      state.savedIds.delete(`local-skill:${item.id}`);
      persistLocalSkills();
    } else {
      state.localNotes = state.localNotes.filter(n => n.id !== item.id);
      state.savedIds.delete(`local:${item.id}`);
      persistLocalNotes();
    }
    persistSaved();
    closeDrawer();
    renderAllSections();
    graphController?.build(getGraphItems());
    showToast(item._kind === 'skill' ? '已删除本地 Skill' : '已删除本地笔记');
  });
  $('drawer-scroll').addEventListener('scroll', syncDrawerScrollState, { passive: true });
  $('drawer-back-top')?.addEventListener('click', () => {
    $('drawer-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Command palette
  $('cmd-backdrop').addEventListener('click', e => { if (e.target === $('cmd-backdrop')) closeModal('cmd-backdrop'); });
  $('cmd-input').addEventListener('input', e => renderCommandResults(e.target.value));
  $('cmd-input').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); updateCmdSelection(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); updateCmdSelection(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const item = state.cmdItems[state.cmdIndex];
      closeModal('cmd-backdrop');
      executeCmdItem(item);
    }
  });

  // Note editor
  $('note-close-btn').addEventListener('click', () => closeModal('note-backdrop'));
  $('note-cancel-btn').addEventListener('click', () => closeModal('note-backdrop'));
  $('note-backdrop').addEventListener('click', e => { if (e.target === $('note-backdrop')) closeModal('note-backdrop'); });
  $('note-preview-toggle').addEventListener('click', () => {
    const ta = $('note-content');
    const preview = $('note-preview-box');
    if (!preview.hidden) {
      preview.hidden = true; ta.hidden = false; $('note-preview-toggle').textContent = '预览渲染';
    } else {
      preview.innerHTML = mdToHtml(ta.value).html || '<p style="color:var(--text-muted)">暂无内容</p>';
      preview.hidden = false; ta.hidden = true; $('note-preview-toggle').textContent = '返回编辑';
    }
  });
  $('note-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('note-title').value.trim();
    const label = $('note-label').value.trim() || 'Vibe Coding';
    const desc = $('note-desc').value.trim();
    const content = $('note-content').value.trim();
    if (!title || !content) return;
    const resolvedDesc = desc || content.replace(/[#*`>\-]/g, '').slice(0, 72);
    if (state.editingNoteId) {
      const idx = state.localNotes.findIndex(n => n.id === state.editingNoteId);
      if (idx !== -1) {
        state.localNotes[idx] = { ...state.localNotes[idx], title, label, desc: resolvedDesc, content, updatedAt: new Date().toISOString() };
      }
      state.editingNoteId = null;
      showToast('本地笔记已更新');
    } else {
      state.localNotes.unshift({
        id: `local-${Date.now()}`,
        title, label, desc: resolvedDesc, content,
        createdAt: new Date().toISOString()
      });
      showToast('新笔记已保存到本地并加入知识图谱');
    }
    persistLocalNotes();
    bumpActivity(2);
    closeModal('note-backdrop');
    renderAllSections();
    graphController?.build(getGraphItems());
  });

  // Prompt template editor
  $('prompt-close-btn').addEventListener('click', () => closeModal('prompt-backdrop'));
  $('prompt-cancel-btn').addEventListener('click', () => closeModal('prompt-backdrop'));
  $('prompt-backdrop').addEventListener('click', e => { if (e.target === $('prompt-backdrop')) closeModal('prompt-backdrop'); });
  $('prompt-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('prompt-title').value.trim();
    const cat = $('prompt-cat').value.trim() || 'VIBE CODING';
    const body = $('prompt-body').value.trim();
    if (!title || !body) return;
    const tpl = { id: `custom-${Date.now()}`, category: cat.toUpperCase(), title, body, _custom: true };
    state.customPrompts.unshift(tpl);
    persistCustomPrompts();
    bumpActivity(2);
    state.activePromptId = tpl.id;
    closeModal('prompt-backdrop');
    renderPromptWorkbench();
    showToast('自定义 Prompt 模板已保存');
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { trapTabKey(e); return; }

    const tag = e.target?.tagName || '';
    const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;

    const action = resolveShortcut({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      isComposing: e.isComposing,
      inInput,
      paletteOpen: Boolean($('cmd-backdrop')?.classList.contains('open')),
      modalOpen: MODAL_IDS.some(id => $(id)?.classList.contains('open')),
      drawerOpen: Boolean($('drawer-backdrop')?.classList.contains('open')),
      canDrawerPrev: Boolean($('drawer-prev-btn') && !$('drawer-prev-btn').hidden),
      canDrawerNext: Boolean($('drawer-next-btn') && !$('drawer-next-btn').hidden)
    });
    if (!action) return;
    if (action.preventDefault) e.preventDefault();

    switch (action.type) {
      case 'close-palette': closeModal('cmd-backdrop'); break;
      case 'open-palette': openCommandPalette(); break;
      case 'escape':
        setLabsDropdown(false);
        terminalController?.close();
        if ($('sel-popover')) $('sel-popover').hidden = true;
        if ($('scratchpad-popover')) $('scratchpad-popover').hidden = true;
        if ($('drawer-more-menu') && !$('drawer-more-menu').hidden) {
          setDrawerMoreMenu(false);
          $('drawer-more-btn')?.focus();
          break;
        }
        MODAL_IDS.forEach(id => {
          if ($(id)?.classList.contains('open')) closeModal(id);
        });
        if ($('drawer-backdrop')?.classList.contains('open')) closeDrawer();
        break;
      case 'drawer-prev': $('drawer-prev-btn')?.click(); break;
      case 'drawer-next': $('drawer-next-btn')?.click(); break;
      case 'toggle-terminal': terminalController?.toggle(); break;
      case 'toggle-sidebar': toggleSidebarCollapse(); break;
      case 'open-shortcuts': openModal('shortcuts-backdrop'); break;
      case 'toggle-scratchpad': toggleScratchpad(); break;
      case 'open-note-editor': openNoteEditor(); break;
      case 'toggle-theme': toggleTheme(); break;
      case 'view': setView(action.view); break;
    }
  });

  window.addEventListener('hashchange', applyHashRoute);
}

/* ===== INIT ===== */
function init() {
  loadLocalState();
  persistSaved();
  renderTimerUI();
  initScrollAndSpotlight();

  graphController = createKnowledgeGraph({
    canvas: $('knowledge-graph-canvas'),
    tooltip: $('graph-tooltip'),
    onSelectItem: openDrawerForItem
  });

  sandboxController = createSandbox({
    editor: $('sb-editor'),
    iframe: $('sb-iframe'),
    mdPreview: $('sb-md-preview'),
    consoleEl: $('sb-console'),
    statusEl: $('sb-status'),
    onToast: showToast,
    onSaveAsNote: ({ title, label, desc, content }) => {
      state.localNotes.unshift({ id: `local-${Date.now()}`, title, label, desc, content, createdAt: new Date().toISOString() });
      persistLocalNotes();
      bumpActivity(2);
      renderAllSections();
      graphController?.build(getGraphItems());
      showToast('已将演算板内容存为本地笔记');
    }
  });

  createToolbox({
    container: $('vibe-toolbox'),
    onCopy: copyText,
    onToast: showToast
  });

  soundscapeController = createSoundscape();

  kanbanController = createKanban({
    container: $('vibe-kanban'),
    onShip: () => bumpActivity(2),
    onToast: showToast
  });

  createDiagramStudio({
    container: $('vibe-diagram'),
    onToast: showToast,
    onSaveAsNote: ({ title, label, desc, content }) => {
      state.localNotes.unshift({ id: `local-${Date.now()}`, title, label, desc, content, createdAt: new Date().toISOString() });
      persistLocalNotes();
      bumpActivity(2);
      renderAllSections();
      graphController?.build(getGraphItems());
      showToast('已将架构图 DSL 存为本地笔记');
    }
  });

  createSkillForger({
    container: $('vibe-skill-forger'),
    onCopy: copyText,
    onDownload: (name, content) => downloadFile(name, content),
    onToast: showToast,
    onPublishSkill: (skill) => {
      state.localSkills.unshift(skill);
      persistLocalSkills();
      bumpActivity(2);
      renderAllSections();
      graphController?.build(getGraphItems());
      showToast(`已发布 Skill「${skill.title}」到本地技能库`);
    }
  });

  createFlashcards({
    container: $('vibe-flashcards'),
    onReview: () => bumpActivity(1),
    onToast: showToast
  });

  canvasController = createSpatialCanvas({
    container: $('vibe-spatial-canvas'),
    getKnowledgeItems: getGraphItems,
    onOpenItem: (key) => {
      const found = findItemByKey(key);
      if (found) openDrawerForItem(found);
    },
    onToast: showToast
  });

  terminalController = createVibeTerminal({
    overlay: $('vibe-terminal'),
    getItems: getAllSearchableItems,
    onOpenItem: openDrawerForItem,
    onNavigate: (v) => setView(v),
    onCreateNote: (title) => {
      state.localNotes.unshift({
        id: `local-cli-${Date.now()}`,
        title,
        label: 'CLI Note',
        desc: '通过 Vibe 交互终端快速创建的笔记',
        content: `## ${title}\n\n- 通过 Vibe Shell 创建于 ${new Date().toLocaleString()}`,
        createdAt: new Date().toISOString()
      });
      persistLocalNotes();
      bumpActivity(2);
      renderAllSections();
      graphController?.build(getGraphItems());
    },
    onToast: showToast
  });

  workbenchController = createWorkbench({
    root: $('hero-band'),
    getItems: getAllSearchableItems,
    getPrompts: getAllPrompts,
    isSaved: (key) => state.savedIds.has(key),
    isKnowledgeLoaded: () => state.knowledgeLoaded,
    hasKnowledgeError: () => state.knowledgeError,
    onToggleBookmark: toggleBookmark,
    onOpenDrawer: openDrawerForItem,
    onCopy: copyText,
    onNavigate: (v) => setView(v),
    onOpenTerminal: () => terminalController?.open(),
    onOpenCommandPalette: openCommandPalette,
    onRetryKnowledge: retryKnowledgeLoad,
    onSendToCanvas: (item) => {
      canvasController?.addNode({
        title: item.title || '知识节点',
        body: (item.desc || item.summary || '').slice(0, 180),
        kind: item._kind || 'note',
        linkKey: item._key
      });
      setView('canvas');
      showToast(`已将「${item.title}」发送到无限画布`);
    },
    onBumpActivity: bumpActivity,
    onToast: showToast
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  bindEvents();

  loadKnowledgeData().then(() => {
    applyHashRoute();
    renderAllSections();
    canvasController?.syncImportOptions();
    graphController.build(getGraphItems());
    graphController.start();
  });

  loadNews(false).then(() => { renderNews(); renderHeroMeta(); workbenchController?.render(); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
