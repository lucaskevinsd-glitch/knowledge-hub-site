/* ==========================================================================
   js/workbench.js — Live Interactive Knowledge Workbench Controller
   First-screen split workbench: live search/filter, instant inspector &
   wiki-link relation graph, inline Prompt playground, and inline Local RAG.
   ========================================================================== */

import { escapeHtml, estimateReadTime, mdToHtml } from './markdown.js';
import { searchItems, highlightText, highlightElement } from './search.js';
import { queryLocalRag } from './terminal.js';
import {
  WORKBENCH_SCOPES,
  KIND_META,
  getItemTags,
  extractTopTags,
  filterWorkbenchItems,
  findRelatedItems,
  extractSkillPrompts,
  computeConstellationLayout,
  formatConstellationReadout,
  stepSelectionKey,
  WORKBENCH_PAGE_SIZE,
  formatFeedCount,
  WORKBENCH_SORT_MODES,
  sortWorkbenchHits,
  parseWorkbenchState,
  mergeWorkbenchUrl,
  resolveFeedNavigation,
  FEED_NAV_PAGE,
  computeScopeCounts,
  buildActiveFilterChips,
  SEARCH_DEBOUNCE_MS,
  normalizeSearchHistory,
  pushSearchHistory,
  removeSearchHistory,
  parseSearchHistory,
  serializeSearchHistory,
  pushTrail
} from './workbench-model.js';

const RAG_STARTERS = [
  'Linear 深色 UI 怎么设计？',
  'MCP Server 有哪些设计铁律？',
  '怎么把长内容蒸馏成 Agent Skill？',
  '前端 60fps 性能体检要查什么？'
];

/* v31 reader comfort: persisted font-size levels for the inspector body */
const READER_SCALE_KEY = 'vibekb_reader_scale_v1';
const READER_SCALES = [
  { id: 'std', label: '标准', scale: 1 },
  { id: 'lg', label: '大', scale: 1.12 },
  { id: 'xl', label: '特大', scale: 1.25 }
];

function loadReaderScaleIndex() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = Number(window.localStorage.getItem(READER_SCALE_KEY));
    return Number.isInteger(raw) && raw >= 0 && raw < READER_SCALES.length ? raw : 0;
  } catch {
    return 0;
  }
}

function persistReaderScaleIndex(index) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(READER_SCALE_KEY, String(index));
    }
  } catch {
    // Storage can be unavailable; the chosen size still applies for this session.
  }
}

function extractVars(body) {
  const vars = [];
  const re = /\{\{([^{}]+)\}\}/g;
  let m;
  while ((m = re.exec(String(body || ''))) !== null) {
    const v = m[1].trim();
    if (v && !vars.includes(v)) vars.push(v);
  }
  return vars;
}

function compilePromptBody(tpl, values = {}) {
  return String(tpl.body || '').replace(/\{\{([^{}]+)\}\}/g, (_, rawKey) => {
    const k = rawKey.trim();
    const val = values[k] != null ? values[k] : (tpl.defaults && tpl.defaults[k]) || '';
    return val || `[${k}]`;
  });
}

/* v43 workbench query/tag normalization: the same topic is sometimes written
   "VibeCoding" and sometimes "Vibe Coding"; model names appear as "GPT-5",
   "GPT 5" or "gpt5". Merge tag spelling variants across the corpus and expand
   compact / hyphenated / slash queries before handing them to the shared search engine.
   v46: slashes count as separators too ("HTML/CSS" -> "htmlcss", "shadcn/ui" -> "shadcnui"). */
function compactWorkbenchTag(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/[\s_\-·./]+/g, '');
}

function buildTagCanonicalizer(items) {
  const variants = new Map();
  const addVariant = (raw, weight) => {
    const display = String(raw == null ? '' : raw).trim();
    const key = compactWorkbenchTag(display);
    if (!display || !key) return;
    if (!variants.has(key)) variants.set(key, new Map());
    const bucket = variants.get(key);
    bucket.set(display, (bucket.get(display) || 0) + weight);
  };
  for (const item of items || []) {
    if (!item) continue;
    for (const list of [item.tags, item.stack]) {
      if (!Array.isArray(list)) continue;
      for (const raw of list) addVariant(raw, 1);
    }
  }
  // v44: dotted / hyphenated product names from item text ("Next.js",
  // "Bolt.new", "GPT-5") become compact aliases so "nextjs" can expand to
  // "Next.js". Tiny weight: real tag spellings always win canonical labels.
  for (const item of items || []) {
    if (!item) continue;
    const text = [item.title, item.desc, item.summary, item.description, item.content, item.full_content]
      .filter(Boolean).join(' ');
    for (const token of text.match(/[A-Za-z][A-Za-z0-9]*(?:[.\-][A-Za-z0-9]+)+/g) || []) {
      if (token.length <= 40) addVariant(token, 0.001);
    }
    // v46: slash products ("HTML/CSS", "shadcn/ui", "CI/CD") become compact
    // aliases so "htmlcss" / "shadcnui" expand to the corpus spelling. Prefix
    // boundary keeps URL paths like "github.com/foo/bar" out of the map.
    for (const match of text.matchAll(/(?:^|[^A-Za-z0-9./-])([A-Za-z][A-Za-z0-9]*(?:\/[A-Za-z0-9]+)+)/g)) {
      const token = match[1];
      if (token.length <= 40) addVariant(token, 0.001);
    }
    // v51: underscore identifiers from item text ("BOOK_OVERVIEW", "nodejs_compat",
    // "compatibility_flags", "CACHE_NAME") become compact aliases so the
    // underscore-stripped spelling ("bookoverview", "nodejscompat") expands to the
    // corpus spelling. Prefix boundary keeps URL path segments and leading-underscore
    // tokens ("_private", "__init__") out of the map; trailing ".md"/".js" is ignored
    // by the token match so "bookoverview" still resolves "BOOK_OVERVIEW.md".
    for (const match of text.matchAll(/(?:^|[^A-Za-z0-9_./-])([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)/g)) {
      const token = match[1];
      if (token.length <= 40) addVariant(token, 0.001);
    }
  }
  const canonical = new Map();
  for (const [key, bucket] of variants) {
    // Most frequent spelling wins; on a tie prefer the readable spaced form.
    const best = [...bucket.entries()].sort((a, b) =>
      b[1] - a[1]
      || (/\s/.test(b[0]) ? 1 : 0) - (/\s/.test(a[0]) ? 1 : 0)
      || b[0].length - a[0].length
      || a[0].localeCompare(b[0])
    )[0][0];
    canonical.set(key, best);
  }
  return canonical;
}

function canonicalWorkbenchTag(tag, canonical) {
  const raw = String(tag == null ? '' : tag).trim();
  if (!raw) return '';
  return canonical?.get(compactWorkbenchTag(raw)) || raw;
}

function withCanonicalWorkbenchTags(items, canonical) {
  if (!Array.isArray(items) || !canonical?.size) return items;
  let changedAny = false;
  const next = items.map((item) => {
    if (!item) return item;
    let changed = false;
    const remap = (list) => {
      if (!Array.isArray(list)) return list;
      const mapped = [];
      for (const raw of list) {
        const original = String(raw == null ? '' : raw).trim();
        const display = canonicalWorkbenchTag(original, canonical);
        if (display !== original) changed = true;
        if (display && !mapped.some(x => x.toLowerCase() === display.toLowerCase())) mapped.push(display);
      }
      if (mapped.length !== list.length) changed = true;
      return changed ? mapped : list;
    };
    const tags = remap(item.tags);
    const stack = remap(item.stack);
    if (!changed) return item;
    changedAny = true;
    return { ...item, tags, stack };
  });
  return changedAny ? next : items;
}

/* v44: alias spellings are searched as separate query variants and merged,
   not appended to one query string. Appending broke the engine's exact-phrase
   bonus and Latin-term coverage rule: "ClaudeCode" inside the #Claude Code tag
   returned 0 hits and "VibeCoding" lost tagged articles that "Vibe Coding" found.
   Each variant keeps its own phrase bonus; hits merge by item key with the
   union of matched terms so highlights show evidence from every spelling.
   v46: rewrites substitute the alias inside the WHOLE query, keeping qualifiers
   ("VibeCoding 设计" -> "Vibe Coding 设计", not bare "Vibe Coding"), and the
   literal raw variant only keeps hits that actually matched the raw token so a
   compact spelling can never degrade into a qualifier-only match. */
function buildWorkbenchVariantSpecs(query, canonical) {
  const raw = String(query || '').trim();
  if (!raw) return [];
  const rules = [];
  const ruleFor = (token) => {
    const key = token.toLowerCase();
    let rule = rules.find((entry) => entry.key === key);
    if (!rule) {
      rule = { key, token, options: [] };
      rules.push(rule);
    }
    return rule;
  };
  const addOption = (rule, value) => {
    const candidate = String(value || '').trim();
    if (!candidate || candidate.toLowerCase() === rule.token.toLowerCase()) return;
    if (rule.options.some((x) => x.toLowerCase() === candidate.toLowerCase())) return;
    rule.options.push(candidate);
  };
  for (const token of raw.match(/[A-Za-z0-9][A-Za-z0-9_+#./-]*/g) || []) {
    const options = [];
    const probe = { token, options };
    const key = compactWorkbenchTag(token);
    if (key.length >= 4) {
      const display = canonical?.get(key);
      if (display && compactWorkbenchTag(display) === key && display.toLowerCase() !== token.toLowerCase()) {
        addOption(probe, display);
      }
    }
    const model = token.match(/^([A-Za-z]{2,})([ -])(\d[\w.]*)$/);
    if (model) addOption(probe, model[2] === '-' ? `${model[1]} ${model[3]}` : `${model[1]}-${model[3]}`);
    const compact = token.match(/^([A-Za-z]{2,})(\d[\w.]*)$/);
    if (compact) {
      addOption(probe, `${compact[1]}-${compact[2]}`);
      addOption(probe, `${compact[1]} ${compact[2]}`);
    }
    if (token.includes('-')) {
      const spaced = token.replace(/-+/g, ' ').replace(/\s+/g, ' ').trim();
      addOption(probe, spaced);
    }
    if (!options.length) continue;
    const rule = ruleFor(token);
    for (const option of options) addOption(rule, option);
  }
  // Spaced model names ("GPT 5" -> "GPT-5") span two tokens; collect them at
  // the phrase level so the qualifier after them is preserved too.
  for (const match of raw.matchAll(/(^|[^A-Za-z0-9])([A-Za-z]{2,}) (\d[\w.]*)(?=$|[^A-Za-z0-9])/g)) {
    const rule = ruleFor(`${match[2]} ${match[3]}`);
    addOption(rule, `${match[2]}-${match[3]}`);
  }
  const activeRules = rules.filter((rule) => rule.options.length);
  const required = [];
  for (const rule of activeRules) {
    for (const term of rule.token.toLowerCase().match(/[a-z0-9][a-z0-9_+#.-]*[a-z0-9+#]|[a-z0-9]/g) || []) {
      if (!required.includes(term)) required.push(term);
    }
  }
  if (!activeRules.length) return [{ query: raw, raw: true, required: [] }];
  const applyRule = (base, rule, option) => {
    const escaped = rule.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(^|[^A-Za-z0-9_+#./-])${escaped}(?=$|[^A-Za-z0-9_+#./-])`, 'gi');
    if (!new RegExp(pattern.source, 'i').test(base)) return base;
    return base.replace(pattern, (full, prefix) => `${prefix}${option}`);
  };
  let rewrites = [raw];
  for (const rule of activeRules) {
    const next = [];
    for (const base of rewrites) {
      next.push(base);
      for (const option of rule.options) {
        const rewritten = applyRule(base, rule, option);
        if (rewritten.toLowerCase() !== base.toLowerCase()) next.push(rewritten);
      }
    }
    const deduped = new Map();
    for (const item of next) {
      const clean = item.replace(/\s+/g, ' ').trim();
      if (clean && !deduped.has(clean.toLowerCase())) deduped.set(clean.toLowerCase(), clean);
    }
    rewrites = [...deduped.values()].slice(0, 12);
  }
  const specs = [{ query: raw, raw: true, required }];
  const seen = new Set([raw.toLowerCase()]);
  for (const candidate of rewrites) {
    const clean = candidate.replace(/\s+/g, ' ').trim();
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    specs.push({ query: clean, raw: false, required: [] });
  }
  return specs;
}

function buildWorkbenchQueryVariants(query, canonical) {
  return buildWorkbenchVariantSpecs(query, canonical).map((spec) => spec.query);
}

function expandWorkbenchQuery(query, canonical) {
  return buildWorkbenchQueryVariants(query, canonical).join(' ');
}

function mergeAliasSearchHits(hitLists, limit = Infinity) {
  const merged = new Map();
  for (const hits of hitLists || []) {
    for (const hit of hits || []) {
      if (!hit || !hit.item) continue;
      const key = hit.item._key;
      const incomingTerms = Array.isArray(hit.terms) ? hit.terms : [];
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, { ...hit, terms: incomingTerms.slice() });
        continue;
      }
      const terms = existing.terms.slice();
      for (const term of incomingTerms) {
        if (!terms.includes(term)) terms.push(term);
      }
      const best = (hit.score || 0) > (existing.score || 0) ? hit : existing;
      merged.set(key, { ...best, terms });
    }
  }
  const out = [...merged.values()].sort((a, b) =>
    (b.score || 0) - (a.score || 0)
    || String(a.item.title || '').localeCompare(String(b.item.title || ''))
  );
  return Number.isFinite(limit) ? out.slice(0, Math.max(0, Math.floor(limit))) : out;
}

/* v44: a hit can come from a tag/stack chip that sits past the visible cap
   (3 in the feed row, 5 in the reader head). Promote matching tags to the
   front before slicing so the evidence for "Landing" is actually visible. */
function tagMatchesTerms(tag, terms) {
  const lower = String(tag == null ? '' : tag).toLowerCase();
  if (!lower) return false;
  return (terms || []).some((term) => {
    const needle = String(term == null ? '' : term).toLowerCase().trim();
    return Boolean(needle) && lower.includes(needle);
  });
}

function prioritizeMatchedTags(tags, terms, limit) {
  const list = Array.isArray(tags) ? tags : [];
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : list.length;
  if (!terms || !terms.length) return list.slice(0, max);
  const matched = [];
  const rest = [];
  for (const tag of list) (tagMatchesTerms(tag, terms) ? matched : rest).push(tag);
  return [...matched, ...rest].slice(0, max);
}

/* v30 reader chrome: line icons for topbar actions */
const WB_ICONS = {
  star: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  starFilled: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  expand: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>'
};

function formatReadTimeLabel(rawMd) {
  const raw = estimateReadTime(rawMd);
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? `约 ${n} 分钟阅读` : raw;
}

/* Progressive enhancement for the inspector reader:
   - ordered lists become numbered principle rows
   - standalone arrow chains (A → B → C) become a visual pipeline strip */
function enhanceWorkbenchBody(html) {
  if (!html) return html;
  let out = html.replace(/<ol>([\s\S]*?)<\/ol>/g, (_, inner) => {
    let idx = 0;
    const items = inner.replace(/<li>([\s\S]*?)<\/li>/g, (_m, body) => {
      idx += 1;
      const num = String(idx).padStart(2, '0');
      return `<li class="wb-step-item"><span class="wb-step-idx" aria-hidden="true">${num}</span><div class="wb-step-text">${body}</div></li>`;
    });
    return `<ol class="wb-step-list">${items}</ol>`;
  });
  out = out.replace(/<p>(?:<strong>)?([^<>]*(?:→[^<>]*){2,})(?:<\/strong>)?<\/p>/g, (match, chain) => {
    const segs = chain.split('→').map(s => s.trim()).filter(Boolean);
    if (segs.length < 3 || chain.length > 180) return match;
    const steps = segs.map((seg, i) =>
      `<span class="wb-pipe-seg">` +
        `<span class="wb-pipe-step"><span class="wb-pipe-num">${String(i + 1).padStart(2, '0')}</span>${seg}</span>` +
        (i < segs.length - 1 ? `<span class="wb-pipe-arrow" aria-hidden="true">›</span>` : '') +
      `</span>`
    ).join('');
    return `<div class="wb-pipeline" role="group" aria-label="标准流水线">` +
      `<div class="wb-pipeline-label"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg><span>标准流水线</span></div>` +
      `<div class="wb-pipeline-steps">${steps}</div>` +
    `</div>`;
  });
  return out;
}

export function createWorkbench({
  root,
  getItems,
  getPrompts,
  isSaved,
  isKnowledgeLoaded,
  hasKnowledgeError,
  onToggleBookmark,
  onOpenDrawer,
  onCopy,
  onNavigate,
  onOpenTerminal,
  onOpenCommandPalette,
  onRetryKnowledge,
  onSendToCanvas,
  onBumpActivity,
  onToast
}) {
  if (!root) {
    return { render() {}, selectByKey() {} };
  }

  const SEARCH_HISTORY_KEY = 'vibekb_search_history_v1';
  function loadSearchHistory() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      return parseSearchHistory(window.localStorage.getItem(SEARCH_HISTORY_KEY) || '');
    } catch {
      return [];
    }
  }

  const wbState = {
    scope: 'all',
    tag: '',
    query: '',
    savedOnly: false,
    sort: 'relevance',
    feedLimit: WORKBENCH_PAGE_SIZE,
    searchHistory: loadSearchHistory(),
    readerScaleIndex: loadReaderScaleIndex(),
    selectedKey: null,
    activeTab: 'inspect', // 'inspect' | 'prompt' | 'rag'
    trail: [],
    lastHits: [],
    constellationNodes: [],
    activePromptId: null,
    promptValues: {},
    ragQuery: '',
    ragResult: null,
    lastScopeControl: 'scope:all'
  };

  // Hydrate the view from shareable URL params (?wbs=…#/route preserved).
  let pendingSelectedKey = null;
  if (typeof window !== 'undefined' && window.location) {
    const initial = parseWorkbenchState(window.location.search);
    wbState.scope = initial.scope;
    wbState.tag = initial.tag;
    wbState.query = initial.query;
    wbState.savedOnly = initial.savedOnly;
    wbState.sort = initial.sort;
    wbState.activeTab = initial.tab;
    pendingSelectedKey = initial.selectedKey || null;
    if (pendingSelectedKey) wbState.selectedKey = pendingSelectedKey;
  }
  wbState.lastScopeControl = wbState.savedOnly ? 'saved' : `scope:${wbState.scope}`;

  const els = {
    searchInput: root.querySelector('#wb-search-input'),
    searchClear: root.querySelector('#wb-search-clear'),
    searchHistory: root.querySelector('#wb-search-history'),
    scopeBar: root.querySelector('#wb-scope-bar'),
    tagBar: root.querySelector('#wb-tag-bar'),
    activeFilters: root.querySelector('#wb-active-filters'),
    feedCount: root.querySelector('#wb-feed-count'),
    feedList: root.querySelector('#wb-feed-list'),
    sortSelect: root.querySelector('#wb-sort-select'),
    copyLinkBtn: root.querySelector('#wb-copy-link'),
    inspectorPane: root.querySelector('.wb-inspector-pane'),
    inspectorTopbar: root.querySelector('.wb-inspector-topbar'),
    inspectorTablist: root.querySelector('.wb-inspector-tabs'),
    inspectorTabs: root.querySelectorAll('[data-wb-tab]'),
    readerActions: root.querySelector('#wb-reader-actions'),
    readerNotice: root.querySelector('#wb-reader-notice'),
    readProgress: root.querySelector('#wb-read-progress'),
    readProgressFill: root.querySelector('#wb-read-progress-fill'),
    panelInspect: root.querySelector('#wb-panel-inspect'),
    panelPrompt: root.querySelector('#wb-panel-prompt'),
    panelRag: root.querySelector('#wb-panel-rag'),
    trailBar: root.querySelector('#wb-trail-bar'),
    inspectHead: root.querySelector('#wb-inspect-head'),
    toc: root.querySelector('#wb-inspect-toc'),
    inspectBody: root.querySelector('#wb-inspect-body'),
    inspectRelated: root.querySelector('#wb-inspect-related'),
    pager: root.querySelector('#wb-reader-pager'),
    promptSelect: root.querySelector('#wb-prompt-select'),
    promptVars: root.querySelector('#wb-prompt-vars'),
    promptOutput: root.querySelector('#wb-prompt-output'),
    promptCopyBtn: root.querySelector('#wb-prompt-copy'),
    promptOpenFullBtn: root.querySelector('#wb-prompt-open-full'),
    ragInput: root.querySelector('#wb-rag-input'),
    ragRunBtn: root.querySelector('#wb-rag-run'),
    ragStarters: root.querySelector('#wb-rag-starters'),
    ragOutput: root.querySelector('#wb-rag-output')
  };

  let lastRenderedKey = null;
  let lastReaderNoticeKey = '';
  let lastTocActiveId = null;
  let lastSyncedTab = null;
  let tocJumpLock = null;
  let tocJumpTimer = null;
  let progressRaf = null;
  let tabFollowRaf = 0;
  let tabIndicatorPrimed = false;
  let scopeIndicatorPrimed = false;
  let pendingScopePop = false;
  let activeTagCanon = new Map();
  let lastCanonicalItems = null;

  function searchWithAliases(items, query, options = {}) {
    const specs = buildWorkbenchVariantSpecs(query, activeTagCanon);
    if (!specs.length) return [];
    if (specs.length === 1) return searchItems(items, specs[0].query, options);
    const limit = Number.isFinite(options.limit) ? options.limit : Number.MAX_SAFE_INTEGER;
    const lists = specs.map((spec) => {
      const hits = searchItems(items, spec.query, { ...options, limit: Number.MAX_SAFE_INTEGER });
      if (!spec.required.length) return hits;
      // Raw compact/hyphen spellings only count when the engine actually
      // matched that token; otherwise "mcp-server 工具" would return every
      // 工具 article that merely matched the qualifier.
      return hits.filter((hit) => (Array.isArray(hit.terms) ? hit.terms : [])
        .some((term) => spec.required.includes(String(term).toLowerCase())));
    });
    return mergeAliasSearchHits(lists, limit);
  }

  function applyReaderScale() {
    if (!els.inspectorPane) return;
    const cfg = READER_SCALES[wbState.readerScaleIndex] || READER_SCALES[0];
    els.inspectorPane.dataset.readerSize = cfg.id;
    els.inspectorPane.style.setProperty('--wb-reader-scale', String(cfg.scale));
  }

  function isSingleColumn() {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(max-width: 960px)').matches;
  }

  // On phones/tablets the feed stacks above the reader: after picking an item,
  // glide down to the article so the tap visibly opens what was chosen.
  function scrollReaderIntoView() {
    if (!isSingleColumn()) return;
    const target = els.inspectorTopbar || els.inspectorPane;
    if (!target || typeof target.scrollIntoView !== 'function') return;
    const reduce = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  // Publish the live heights of the sticky header and outline bar so scroll
  // offsets (scroll-margin-top) always clear them on every breakpoint.
  function syncStickyOffsets() {
    if (typeof document === 'undefined') return;
    const docEl = document.documentElement;
    const topbar = document.querySelector('.topbar') || document.getElementById('topbar');
    if (topbar) {
      const topbarH = Math.round(topbar.getBoundingClientRect().height);
      docEl.style.setProperty('--wb-topbar-h', `${topbarH}px`);
    }
    // While the Prompt / RAG tab hides the reader, the outline strip has no
    // layout box; keep the last measured height instead of publishing 0px.
    // Switching back re-measures in setTab() (and via the TOC ResizeObserver).
    if (els.panelInspect && els.panelInspect.hidden) return;
    const tocH = els.toc && !els.toc.hidden ? Math.round(els.toc.getBoundingClientRect().height) : 0;
    docEl.style.setProperty('--wb-toc-h', `${tocH}px`);
  }

  // Edge fades hint that the single-row outline strip scrolls sideways; they
  // only show on the side where more pills are hidden.
  function updateTocScrollHints() {
    const list = els.toc?.querySelector('.wb-toc-list');
    if (!list) return;
    const max = list.scrollWidth - list.clientWidth;
    list.classList.toggle('is-fade-left', max > 2 && list.scrollLeft > 2);
    list.classList.toggle('is-fade-right', max > 2 && list.scrollLeft < max - 2);
  }

  function flashCopied(btn, doneText) {
    if (!btn) return;
    clearTimeout(btn._wbCopyTimer);
    // Class-only flash for icon buttons whose glyph must survive.
    if (doneText === undefined) {
      btn.classList.add('is-copied');
      btn._wbCopyTimer = setTimeout(() => {
        if (btn.isConnected) btn.classList.remove('is-copied');
      }, 1400);
      return;
    }
    const label = btn.querySelector('.wb-reader-btn-label');
    const original = label ? label.textContent : btn.textContent;
    btn.classList.add('is-copied');
    if (label) label.textContent = doneText;
    else btn.textContent = doneText;
    btn._wbCopyTimer = setTimeout(() => {
      if (!btn.isConnected) return;
      btn.classList.remove('is-copied');
      if (label) label.textContent = original;
      else btn.textContent = original;
    }, 1500);
  }

  // Reader code blocks get a hover copy button that flashes confirmation.
  function enhanceReaderCodeBlocks(container) {
    if (!container || typeof document === 'undefined') return;
    container.querySelectorAll('pre').forEach((pre) => {
      if (pre.closest('.wb-code-wrap') || pre.querySelector('.wb-code-copy')) return;
      const wrap = document.createElement('div');
      wrap.className = 'wb-code-wrap';
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(pre);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-code-copy';
      btn.setAttribute('data-wb-code-copy', 'true');
      btn.setAttribute('aria-label', '复制代码块');
      btn.textContent = '复制';
      wrap.appendChild(btn);
    });
  }

  // Compact "on this page" pill strip built from the rendered article's h2/h3
  // headings (shown once there are at least 3 sections). Mirrors the drawer TOC.
  function renderToc({ resetScroll = false } = {}) {
    if (!els.toc || !els.inspectBody) return;
    const prevList = els.toc.querySelector('.wb-toc-list');
    // Switching articles starts the new outline at its first pill; re-renders
    // of the same article keep the strip where the reader left it.
    const prevScroll = prevList && !resetScroll ? prevList.scrollLeft : 0;
    // Same-article re-renders (bookmark toggles, etc.) keep the highlighted
    // pill too, so the next scroll pass doesn't snap a manually scrolled strip
    // back to the active entry.
    const prevActiveId = resetScroll ? null : lastTocActiveId;
    tocJumpLock = null;
    clearTimeout(tocJumpTimer);
    tocJumpTimer = null;
    const headings = [...els.inspectBody.querySelectorAll('h2[id], h3[id]')];
    if (headings.length < 3) {
      els.toc.hidden = true;
      els.toc.innerHTML = '';
      lastTocActiveId = null;
      syncStickyOffsets();
      return;
    }
    const items = headings.map((h) => {
      const level = h.tagName.toLowerCase();
      const text = (h.textContent || '').trim();
      return `<button type="button" class="wb-toc-pill lvl-${level}" data-wb-toc-target="${escapeHtml(h.id)}" title="${escapeHtml(text)}">${escapeHtml(text)}</button>`;
    }).join('');
    els.toc.hidden = false;
    els.toc.innerHTML =
      `<span class="wb-toc-label">目录<span class="wb-toc-count">${headings.length}</span></span>` +
      `<div class="wb-toc-list" id="wb-toc-list">${items}</div>`;
    lastTocActiveId = null;
    const nextList = els.toc.querySelector('.wb-toc-list');
    if (nextList) {
      nextList.scrollLeft = prevScroll;
      nextList.addEventListener('scroll', updateTocScrollHints, { passive: true });
    }
    // Re-light the pill that was active before the rebuild without revealing
    // it, so the strip stays exactly where the reader scrolled it.
    if (prevActiveId) setTocActive(prevActiveId);
    syncStickyOffsets();
    updateTocScrollHints();
  }

  function setTocActive(id, { reveal = false } = {}) {
    if (!els.toc) return;
    const nextId = id || null;
    if (nextId === lastTocActiveId) return;
    lastTocActiveId = nextId;
    let activeBtn = null;
    els.toc.querySelectorAll('[data-wb-toc-target]').forEach((btn) => {
      const match = Boolean(nextId) && btn.getAttribute('data-wb-toc-target') === nextId;
      btn.classList.toggle('is-active', match);
      if (match) {
        btn.setAttribute('aria-current', 'location');
        activeBtn = btn;
      } else {
        btn.removeAttribute('aria-current');
      }
    });
    if (!reveal || !activeBtn) return;
    const list = els.toc.querySelector('.wb-toc-list');
    if (!list) return;
    if (list.scrollWidth > list.clientWidth + 2) {
      const lr = list.getBoundingClientRect();
      const br = activeBtn.getBoundingClientRect();
      const pad = 10;
      if (br.left < lr.left + pad) list.scrollLeft -= (lr.left + pad - br.left);
      else if (br.right > lr.right - pad) list.scrollLeft += (br.right - lr.right + pad);
    }
    updateTocScrollHints();
  }

  function updateTocActive() {
    if (!els.toc || els.toc.hidden || !els.inspectBody || wbState.activeTab !== 'inspect') return;
    // While a TOC jump is animating, keep the clicked entry lit instead of
    // flickering through every heading the smooth scroll passes on the way.
    if (tocJumpLock) {
      setTocActive(tocJumpLock, { reveal: true });
      return;
    }
    const headings = [...els.inspectBody.querySelectorAll('h2[id], h3[id]')];
    if (!headings.length) return;
    let activeId = null;
    const tocH = els.toc.getBoundingClientRect().height || 0;
    if (isSingleColumn()) {
      const vh = window.innerHeight || 800;
      const doc = document.documentElement;
      const topbarH = document.querySelector('.topbar')?.getBoundingClientRect().height || 0;
      // The heading sitting just under the sticky header + outline bar is the active one.
      const activeLine = topbarH + tocH + 28;
      const atBottom = (window.scrollY || 0) + vh >= (doc.scrollHeight || 0) - 4;
      if (atBottom) {
        activeId = headings[headings.length - 1].id;
      } else {
        for (const h of headings) {
          if (h.getBoundingClientRect().top <= activeLine) activeId = h.id;
          else break;
        }
      }
    } else if (els.panelInspect) {
      const panel = els.panelInspect;
      const panelTop = panel.getBoundingClientRect().top;
      const activeLine = tocH + 40;
      const atBottom = panel.scrollHeight > panel.clientHeight + 4
        && panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 4;
      if (atBottom) {
        activeId = headings[headings.length - 1].id;
      } else {
        for (const h of headings) {
          if (h.getBoundingClientRect().top - panelTop <= activeLine) activeId = h.id;
          else break;
        }
      }
    }
    setTocActive(activeId, { reveal: true });
  }

  function jumpToHeading(id) {
    if (!els.inspectBody || !id) return;
    const heading = els.inspectBody.querySelector(`#${cssEscape(id)}`);
    if (!heading) return;
    const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = reduce ? 'auto' : 'smooth';
    const panel = els.panelInspect;
    if (!isSingleColumn() && panel) {
      // Scroll only the reader panel so the page behind it never jumps, and
      // stop the heading just below the sticky outline bar instead of under it.
      const tocH = els.toc && !els.toc.hidden ? els.toc.getBoundingClientRect().height : 0;
      const top = panel.scrollTop + (heading.getBoundingClientRect().top - panel.getBoundingClientRect().top) - tocH - 14;
      panel.scrollTo?.({ top: Math.max(0, top), behavior });
    } else {
      heading.scrollIntoView?.({ behavior, block: 'start' });
    }
    heading.classList.remove('is-toc-flash');
    void heading.offsetWidth;
    heading.classList.add('is-toc-flash');
    clearTimeout(heading._wbTocTimer);
    heading._wbTocTimer = setTimeout(() => {
      if (heading.isConnected) heading.classList.remove('is-toc-flash');
    }, 1600);
    tocJumpLock = id;
    clearTimeout(tocJumpTimer);
    tocJumpTimer = setTimeout(() => {
      tocJumpLock = null;
      updateTocActive();
    }, 700);
    lastTocActiveId = null;
    setTocActive(id, { reveal: true });
  }

  function updateScopeOverflow() {
    if (!els.scopeBar) return;
    const max = els.scopeBar.scrollWidth - els.scopeBar.clientWidth;
    const overflow = max > 2;
    els.scopeBar.classList.toggle('has-overflow', overflow);
    els.scopeBar.classList.toggle('is-scrolled-end', overflow && els.scopeBar.scrollLeft >= max - 2);
  }

  function computeReaderProgress() {
    if (!els.panelInspect || wbState.activeTab !== 'inspect') return 0;
    const panel = els.panelInspect;
    const scrollable = panel.scrollHeight - panel.clientHeight;
    if (scrollable > 4) {
      return Math.min(1, Math.max(0, panel.scrollTop / scrollable));
    }
    if (!isSingleColumn() || typeof window === 'undefined') return 0;
    // Single-column layout scrolls the page, not the panel: measure how far
    // the article has travelled through the viewport instead.
    const rect = panel.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const total = rect.height + vh * 0.5 - 140;
    if (total <= 0) return 0;
    return Math.min(1, Math.max(0, (vh * 0.5 - rect.top) / total));
  }

  function updateReadProgress() {
    progressRaf = null;
    if (!els.readProgressFill) return;
    const p = computeReaderProgress();
    els.readProgressFill.style.transform = `scaleX(${p.toFixed(4)})`;
    if (els.readProgress) {
      els.readProgress.classList.toggle('is-active', p > 0.004);
      els.readProgress.dataset.progress = String(Math.round(p * 100));
    }
    updateTocActive();
  }

  function scheduleReadProgress() {
    if (progressRaf != null) return;
    if (typeof requestAnimationFrame === 'function') {
      progressRaf = requestAnimationFrame(updateReadProgress);
    } else {
      updateReadProgress();
    }
  }

  function getSelectedItem(allItems, filteredHits) {
    if (wbState.selectedKey) {
      const exact = allItems.find(x => x._key === wbState.selectedKey);
      if (exact) return exact;
    }
    // A deep-linked item (e.g. a news entry) may arrive after the first render:
    // keep waiting for it instead of overwriting the pending key with a fallback.
    if (pendingSelectedKey) {
      const pending = allItems.find(x => x._key === pendingSelectedKey);
      if (pending) {
        wbState.selectedKey = pending._key;
        pendingSelectedKey = null;
        if (!wbState.trail.length) wbState.trail = pushTrail(wbState.trail, pending);
        return pending;
      }
      return filteredHits[0]?.item || allItems.find(x => x._kind === 'skill') || allItems[0] || null;
    }
    const first = filteredHits[0]?.item || allItems.find(x => x._kind === 'skill') || allItems[0] || null;
    if (first) {
      // News arrives over the network and can beat the local knowledge base;
      // never let it steal the default landing selection while knowledge loads.
      const knowledgeReady = typeof isKnowledgeLoaded === 'function' ? isKnowledgeLoaded() : true;
      if (!knowledgeReady && first._kind === 'news') return first;
      wbState.selectedKey = first._key;
      if (!wbState.trail.length) wbState.trail = pushTrail(wbState.trail, first);
    }
    return first;
  }

  function syncUrl() {
    if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) return;
    try {
      const next = mergeWorkbenchUrl(window.location.href, {
        scope: wbState.scope,
        tag: wbState.tag,
        query: wbState.query,
        savedOnly: wbState.savedOnly,
        sort: wbState.sort,
        selectedKey: wbState.selectedKey,
        tab: wbState.activeTab
      });
      if (next !== window.location.href) window.history.replaceState(window.history.state, '', next);
    } catch {
      // URL sync is a progressive enhancement; never break rendering over it.
    }
  }

  let searchTimer = null;
  let searchComposing = false;

  function cancelPendingSearch() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  // Shared by live typing and the end of an IME composition: update the query,
  // reveal/hide recent searches, and debounce the full workbench re-render.
  function applySearchInput(value) {
    wbState.query = value;
    wbState.feedLimit = WORKBENCH_PAGE_SIZE;
    if (els.searchClear) els.searchClear.hidden = !wbState.query.trim();
    cancelPendingSearch();
    if (!wbState.query.trim()) {
      // Empty input: reveal recent searches right away; results render on commit.
      renderSearchHistory();
    } else if (els.searchHistory) {
      els.searchHistory.hidden = true;
    }
    // Debounce the full workbench re-render while typing.
    searchTimer = setTimeout(() => {
      searchTimer = null;
      commitSearch();
    }, SEARCH_DEBOUNCE_MS);
  }

  function persistSearchHistory() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(SEARCH_HISTORY_KEY, serializeSearchHistory(wbState.searchHistory));
      }
    } catch {
      // Storage can be unavailable (private mode / quota); history stays in memory.
    }
  }

  function recordSearch(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return;
    const next = pushSearchHistory(wbState.searchHistory, q);
    if (JSON.stringify(next) === JSON.stringify(wbState.searchHistory)) return;
    wbState.searchHistory = next;
    persistSearchHistory();
  }

  function renderSearchHistory() {
    if (!els.searchHistory) return;
    const history = wbState.searchHistory || [];
    // Hidden while the user is typing or when there is nothing to recall.
    if (!history.length || wbState.query.trim()) {
      els.searchHistory.hidden = true;
      els.searchHistory.innerHTML = '';
      return;
    }
    els.searchHistory.hidden = false;
    els.searchHistory.innerHTML =
      `<span class="wb-search-history-label">最近搜索</span>` +
      history.map((q) =>
        `<span class="wb-search-history-item">` +
          `<button type="button" class="wb-search-history-chip" data-wb-history-query="${escapeHtml(q)}" title="再次搜索：${escapeHtml(q)}">${escapeHtml(q)}</button>` +
          `<button type="button" class="wb-search-history-remove" data-wb-history-remove="${escapeHtml(q)}" aria-label="移除搜索记录：${escapeHtml(q)}">×</button>` +
        `</span>`
      ).join('') +
      `<button type="button" class="wb-search-history-clear" data-wb-history-clear="true" aria-label="清空全部搜索历史">清除记录</button>`;
  }

  function commitSearch({ record = true } = {}) {
    cancelPendingSearch();
    if (record) recordSearch(wbState.query);
    wbState.feedLimit = WORKBENCH_PAGE_SIZE;
    if (els.feedList) els.feedList.scrollTop = 0;
    // A fresh query jumps the reader to the best match instead of leaving an
    // older article on screen while the feed shows new results.
    render({ preferFirstHit: Boolean(wbState.query.trim()) });
  }

  function applyStateFromUrl() {
    if (typeof window === 'undefined' || !window.location) return;
    cancelPendingSearch();
    const next = parseWorkbenchState(window.location.search);
    wbState.scope = next.scope;
    wbState.tag = next.tag;
    wbState.query = next.query;
    wbState.savedOnly = next.savedOnly;
    wbState.sort = next.sort;
    wbState.activeTab = next.tab;
    wbState.feedLimit = WORKBENCH_PAGE_SIZE;
    wbState.lastScopeControl = wbState.savedOnly ? 'saved' : `scope:${wbState.scope}`;
    pendingSelectedKey = next.selectedKey || null;
    if (pendingSelectedKey) wbState.selectedKey = pendingSelectedKey;
    if (els.searchInput) els.searchInput.value = wbState.query;
    render();
  }

  function selectByKey(key, { switchToInspect = true } = {}) {
    const allItems = getItems();
    const found = allItems.find(x => x._key === key);
    if (!found) return false;
    wbState.selectedKey = found._key;
    pendingSelectedKey = null;
    wbState.trail = pushTrail(wbState.trail, found);
    if (switchToInspect) wbState.activeTab = 'inspect';
    onBumpActivity?.(1);
    render();
    // Reader-side navigation (pager, related cards, constellation, wiki links)
    // can land on a row far down the feed: bring it into the list's own view
    // without scrolling the page or the reader.
    revealFeedSelection();
    return true;
  }

  function revealFeedSelection() {
    if (!els.feedList) return;
    const activeEl = els.feedList.querySelector('.wb-item.is-selected');
    if (!activeEl) return;
    const lr = els.feedList.getBoundingClientRect();
    if (lr.height <= 0) return;
    const ar = activeEl.getBoundingClientRect();
    const pad = 8;
    if (ar.top < lr.top + pad) els.feedList.scrollTop -= (lr.top + pad - ar.top);
    else if (ar.bottom > lr.bottom - pad) els.feedList.scrollTop += (ar.bottom - lr.bottom + pad);
  }

  // v53 item 6: the sliding pill indicator tracks the active reader tab. The
  // active label stretches over 0.34s, so follow the button rect each frame
  // while it settles (and on resize) instead of snapping once.
  function positionTabIndicator({ instant = false } = {}) {
    const list = els.inspectorTablist;
    const indicator = list?.querySelector('.wb-tab-indicator');
    if (!list || !indicator) return;
    const active = [...els.inspectorTabs].find(btn => btn.getAttribute('data-wb-tab') === wbState.activeTab);
    if (!active) { indicator.classList.remove('is-ready'); return; }
    const lr = list.getBoundingClientRect();
    const br = active.getBoundingClientRect();
    if (!lr.width || !br.width) { indicator.classList.remove('is-ready'); return; }
    const x = br.left - lr.left - list.clientLeft + list.scrollLeft;
    const y = br.top - lr.top - list.clientTop + list.scrollTop;
    if (!tabIndicatorPrimed || instant) {
      indicator.style.transition = 'none';
      indicator.style.width = `${br.width}px`;
      indicator.style.height = `${br.height}px`;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      void indicator.offsetWidth;
      indicator.style.transition = '';
      indicator.classList.add('is-ready');
      tabIndicatorPrimed = true;
      return;
    }
    indicator.style.width = `${br.width}px`;
    indicator.style.height = `${br.height}px`;
    indicator.style.transform = `translate(${x}px, ${y}px)`;
    indicator.classList.add('is-ready');
  }

  function followTabIndicator(duration = 420) {
    if (typeof requestAnimationFrame !== 'function') { positionTabIndicator(); return; }
    if (tabFollowRaf) cancelAnimationFrame(tabFollowRaf);
    const start = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const tick = () => {
      positionTabIndicator();
      const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      if (now - start < duration) tabFollowRaf = requestAnimationFrame(tick);
      else tabFollowRaf = 0;
    };
    tabFollowRaf = requestAnimationFrame(tick);
  }

  function setTab(tab) {
    wbState.activeTab = tab;
    syncTabs();
    syncUrl();
    // Switching back to the reader unhides the outline strip; re-measure now
    // so mobile heading scroll offsets never keep a stale 0px height.
    syncStickyOffsets();
    if (tab === 'prompt') renderPromptPanel();
    if (tab === 'rag') renderRagPanel();
    scheduleReadProgress();
  }

  function syncTabs() {
    els.inspectorTabs.forEach((btn) => {
      const match = btn.getAttribute('data-wb-tab') === wbState.activeTab;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
      btn.tabIndex = match ? 0 : -1;
    });
    if (els.panelInspect) els.panelInspect.hidden = wbState.activeTab !== 'inspect';
    if (els.panelPrompt) els.panelPrompt.hidden = wbState.activeTab !== 'prompt';
    if (els.panelRag) els.panelRag.hidden = wbState.activeTab !== 'rag';
    positionTabIndicator();
    if (lastSyncedTab !== wbState.activeTab) {
      lastSyncedTab = wbState.activeTab;
      followTabIndicator();
    }
  }

  function scopeControlKey(pill) {
    if (!pill) return '';
    if (pill.hasAttribute('data-wb-saved-only')) return 'saved';
    return `scope:${pill.getAttribute('data-wb-scope') || ''}`;
  }

  // v53 item 7: one shared thumb slides between scope pills (0.42s nordic
  // ease); the element persists across re-renders so the move animates.
  function positionScopeIndicator({ instant = false } = {}) {
    if (!els.scopeBar) return;
    const indicator = els.scopeBar.querySelector('.wb-scope-indicator');
    if (!indicator) return;
    const pills = [...els.scopeBar.querySelectorAll('.wb-scope-pill')];
    const active = pills.find(el => scopeControlKey(el) === wbState.lastScopeControl)
      || pills.find(el => el.classList.contains('is-active'));
    if (!active) { indicator.classList.remove('is-ready'); return; }
    const lr = els.scopeBar.getBoundingClientRect();
    const br = active.getBoundingClientRect();
    if (!lr.width || !br.width) { indicator.classList.remove('is-ready'); return; }
    const x = br.left - lr.left - els.scopeBar.clientLeft + els.scopeBar.scrollLeft;
    const y = br.top - lr.top - els.scopeBar.clientTop + els.scopeBar.scrollTop;
    indicator.classList.toggle('is-saved', active.classList.contains('wb-saved-pill'));
    if (!scopeIndicatorPrimed || instant) {
      indicator.style.transition = 'none';
      indicator.style.width = `${br.width}px`;
      indicator.style.height = `${br.height}px`;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      void indicator.offsetWidth;
      indicator.style.transition = '';
      indicator.classList.add('is-ready');
      scopeIndicatorPrimed = true;
      return;
    }
    indicator.style.width = `${br.width}px`;
    indicator.style.height = `${br.height}px`;
    indicator.style.transform = `translate(${x}px, ${y}px)`;
    indicator.classList.add('is-ready');
  }

  function renderScopeBar(allItems) {
    if (!els.scopeBar) return;
    const hasNarrowingFilter = Boolean(wbState.savedOnly || wbState.tag || wbState.query.trim());
    const counts = computeScopeCounts(allItems, {
      tag: wbState.tag,
      query: wbState.query,
      savedOnly: wbState.savedOnly,
      isSavedFn: isSaved,
      searchFn: searchWithAliases
    });
    const scopeHtml = WORKBENCH_SCOPES.map((s) => {
      const active = wbState.scope === s.id;
      const count = counts[s.id] ?? 0;
      const zeroCls = hasNarrowingFilter && count === 0 ? ' is-zero' : '';
      return `<button type="button" class="wb-scope-pill${active ? ' is-active' : ''}${zeroCls}" data-wb-scope="${s.id}" aria-pressed="${active}">` +
        `<span>${escapeHtml(s.label)}</span>` +
        `<span class="wb-scope-count">${count}</span>` +
      `</button>`;
    }).join('');
    const savedZeroCls = (wbState.tag || wbState.query.trim()) && counts.saved === 0 ? ' is-zero' : '';
    const savedPill = `<button type="button" class="wb-scope-pill wb-saved-pill${wbState.savedOnly ? ' is-active' : ''}${savedZeroCls}" data-wb-saved-only="true" aria-pressed="${wbState.savedOnly}" title="仅看已收藏条目">` +
      `<span>★ 收藏</span>` +
      `<span class="wb-scope-count">${counts.saved}</span>` +
    `</button>`;
    // Keep the sliding thumb element across renders so switching scope slides
    // it instead of recreating it; only the pills are rebuilt.
    let indicator = els.scopeBar.querySelector('.wb-scope-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'wb-scope-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      els.scopeBar.appendChild(indicator);
      scopeIndicatorPrimed = false;
    }
    [...els.scopeBar.querySelectorAll('.wb-scope-pill')].forEach(el => el.remove());
    els.scopeBar.insertAdjacentHTML('beforeend', scopeHtml + savedPill);
    if (pendingScopePop) {
      const popping = [...els.scopeBar.querySelectorAll('.wb-scope-pill')]
        .find(el => scopeControlKey(el) === wbState.lastScopeControl);
      popping?.classList.add('is-popping');
      pendingScopePop = false;
    }
    positionScopeIndicator();
  }

  function renderActiveFilters() {
    if (!els.activeFilters) return;
    const chips = buildActiveFilterChips(wbState);
    if (!chips.length) {
      els.activeFilters.hidden = true;
      els.activeFilters.innerHTML = '';
      return;
    }
    els.activeFilters.hidden = false;
    const chipsHtml = chips.map((chip) =>
      `<button type="button" class="wb-active-chip" data-wb-clear-filter="${escapeHtml(chip.kind)}" aria-label="${escapeHtml(chip.ariaLabel)}">` +
        `<span class="wb-active-chip-label">${escapeHtml(chip.label)}</span>` +
        `<span class="wb-active-chip-x" aria-hidden="true">×</span>` +
      `</button>`
    ).join('');
    const resetHtml = chips.length >= 2
      ? `<button type="button" class="wb-active-reset" data-wb-reset="true">清空全部</button>`
      : '';
    els.activeFilters.innerHTML = chipsHtml + resetHtml;
  }

  function resetFeedScroll() {
    if (els.feedList) els.feedList.scrollTop = 0;
  }

  function renderTagBar(allItems) {
    if (!els.tagBar) return;
    const topTags = extractTopTags(allItems, 7);
    if (!topTags.length) {
      els.tagBar.innerHTML = '';
      return;
    }
    const clearChip = wbState.tag
      ? `<button type="button" class="wb-tag-chip is-clear" data-wb-tag="">清除筛选 ×</button>`
      : '';
    els.tagBar.innerHTML = clearChip + topTags.map(({ tag }) => {
      const active = wbState.tag === tag;
      return `<button type="button" class="wb-tag-chip${active ? ' is-active' : ''}" data-wb-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`;
    }).join('');
  }

  function renderFeed(hits, selectedItem, total = hits.length) {
    if (!els.feedList) return;
    if (hasKnowledgeError() && wbState.scope !== 'news') {
      if (els.feedCount) els.feedCount.textContent = '加载失败';
      els.feedList.innerHTML = `<div class="wb-empty">` +
        `<div class="wb-empty-title">本地知识库数据暂未加载</div>` +
        `<div class="wb-empty-desc">请检查网络或本地静态服务状态后重试。</div>` +
        `<button type="button" class="btn-white-sm" data-wb-retry="true">重新加载知识库</button>` +
      `</div>`;
      return;
    }

    if (!isKnowledgeLoaded() && !hits.length) {
      if (els.feedCount) els.feedCount.textContent = '正在加载…';
      els.feedList.innerHTML = Array.from({ length: 5 }, () =>
        `<div class="wb-feed-skel"><div class="skel-line w40"></div><div class="skel-line w85"></div><div class="skel-line w65"></div></div>`
      ).join('');
      return;
    }

    if (els.feedCount) {
      els.feedCount.textContent = formatFeedCount({
        shown: hits.length,
        total,
        query: wbState.query
      });
    }

    if (!hits.length) {
      els.feedList.innerHTML = `<div class="wb-empty">` +
        `<div class="wb-empty-title">当前筛选下没有匹配条目</div>` +
        `<div class="wb-empty-desc">试试切换分类、清空标签或改用更短的关键词。</div>` +
        `<button type="button" class="btn-subtle" data-wb-reset="true">重置工作台筛选</button>` +
      `</div>`;
      return;
    }

    const hasSelectedInHits = hits.some(({ item }) => selectedItem && selectedItem._key === item._key);
    els.feedList.innerHTML = hits.map(({ item, snippet, terms }, index) => {
      const kind = KIND_META[item._kind] || KIND_META.note;
      const active = selectedItem && selectedItem._key === item._key;
      // Roving tabindex: only the selected row (or the first row when the
      // selection is outside the current filter) is a tab stop.
      const tabbable = active || (!hasSelectedInHits && index === 0);
      const saved = isSaved(item._key);
      const titleHtml = terms?.length ? highlightText(item.title || '', terms) : escapeHtml(item.title || '');
      const descText = snippet || item.desc || item.summary || '';
      const descHtml = terms?.length ? highlightText(descText, terms) : escapeHtml(descText);
      const tags = prioritizeMatchedTags(getItemTags(item), terms, 3);
      return `<article class="wb-item${active ? ' is-selected' : ''}" data-wb-select="${escapeHtml(item._key)}" tabindex="${tabbable ? '0' : '-1'}" role="button" aria-pressed="${active}"${active ? ' aria-current="true"' : ''}>` +
        `<div class="wb-item-top">` +
          `<span class="wb-kind-badge tone-${kind.tone} kind-${item._kind}">${escapeHtml(item.label || kind.short)}</span>` +
          `<div class="wb-item-mini-actions">` +
            (item._kind === 'skill' ? `<button type="button" class="wb-mini-btn" data-wb-copy-key="${escapeHtml(item._key)}" title="一键复制 Skill">复制</button>` : '') +
            `<button type="button" class="wb-mini-btn${saved ? ' is-saved' : ''}" data-wb-bm-key="${escapeHtml(item._key)}" aria-pressed="${saved}" aria-label="${saved ? '取消收藏' : '收藏'}" title="${saved ? '取消收藏' : '收藏'}">${saved ? '★' : '☆'}</button>` +
          `</div>` +
        `</div>` +
        `<h3 class="wb-item-title">${titleHtml}</h3>` +
        `<p class="wb-item-desc">${descHtml}</p>` +
        (tags.length ? `<div class="wb-item-tags">${tags.map(t => `<span class="wb-item-tag">${terms?.length ? highlightText(t, terms) : escapeHtml(t)}</span>`).join('')}</div>` : '') +
      `</article>`;
    }).join('') + (total > hits.length
      ? `<div class="wb-feed-more">` +
          `<button type="button" class="wb-load-more" data-wb-load-more="true">` +
            `加载更多 <span class="wb-load-more-rest">剩余 ${total - hits.length} 条</span>` +
          `</button>` +
        `</div>`
      : '');
  }

  function renderConstellation(selectedItem, related) {
    const layout = computeConstellationLayout(related);
    wbState.constellationNodes = layout.nodes;
    if (!layout.nodes.length) return '';
    const currentKind = KIND_META[selectedItem._kind] || KIND_META.note;
    const { width, height, center } = layout;
    const pct = (value, total) => `${((value / total) * 100).toFixed(2)}%`;
    const lines = layout.nodes.map(n =>
      `<line class="wb-cline tone-${n.tone}" data-wb-edge-key="${escapeHtml(n.item._key)}" x1="${center.x}" y1="${center.y}" x2="${n.x}" y2="${n.y}" vector-effect="non-scaling-stroke" />`
    ).join('');
    const satellites = layout.nodes.map((n, i) => {
      const nk = KIND_META[n.item._kind] || KIND_META.note;
      const title = n.item.title || '';
      return `<button type="button" class="wb-cnode-sat tone-${n.tone}" data-wb-select="${escapeHtml(n.item._key)}" data-wb-constellation-key="${escapeHtml(n.item._key)}" ` +
        `style="left:${pct(n.x, width)};top:${pct(n.y, height)};--wb-i:${i}" ` +
        `aria-label="关联条目：${escapeHtml(title)}（${escapeHtml(n.reason)}，${escapeHtml(nk.label)}）" ` +
        `title="${escapeHtml(title)} · ${escapeHtml(n.reason)}">` +
        `<span class="wb-cnode-dot" aria-hidden="true"></span>` +
        `<span class="wb-cnode-label">${escapeHtml(title)}</span>` +
      `</button>`;
    }).join('');
    return `
      <div class="wb-constellation" role="group" aria-label="${escapeHtml(selectedItem.title || '当前条目')} 的关联星图，共 ${layout.nodes.length} 个关联条目">
        <svg class="wb-constellation-lines" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <ellipse class="wb-constellation-orbit" cx="${center.x}" cy="${center.y}" rx="${layout.rx}" ry="${layout.ry}" />
          ${lines}
        </svg>
        <div class="wb-cnode-center tone-${currentKind.tone}" aria-hidden="true">
          <span class="wb-cnode-core"></span>
          <span class="wb-cnode-center-label">当前 · ${escapeHtml(currentKind.short)}</span>
        </div>
        ${satellites}
      </div>
      <div class="wb-constellation-readout" id="wb-constellation-readout" aria-live="polite">
        <span class="wb-readout-hint">悬停或聚焦星图节点查看完整标题，点击跳转</span>
      </div>
      <div class="wb-constellation-legend" aria-hidden="true">
        <span class="wb-legend-item tone-link"><i></i>双链引用</span>
        <span class="wb-legend-item tone-tag"><i></i>同标签</span>
        <span class="wb-legend-item tone-kind"><i></i>同分类 / 关联</span>
      </div>
    `;
  }

  function setConstellationFocus(key) {
    if (!els.inspectRelated) return;
    const canvas = els.inspectRelated.querySelector('.wb-constellation');
    const readout = els.inspectRelated.querySelector('#wb-constellation-readout');
    if (canvas) canvas.classList.toggle('has-focus', Boolean(key));

    els.inspectRelated.querySelectorAll('[data-wb-edge-key]').forEach((line) => {
      line.classList.toggle('is-active', Boolean(key) && line.getAttribute('data-wb-edge-key') === key);
    });
    els.inspectRelated.querySelectorAll('[data-wb-constellation-key]').forEach((el) => {
      el.classList.toggle('is-linked-hover', Boolean(key) && el.getAttribute('data-wb-constellation-key') === key);
    });

    if (!readout) return;
    const node = key ? wbState.constellationNodes.find((n) => n.item._key === key) : null;
    const info = formatConstellationReadout(node);
    if (!info) {
      readout.innerHTML = `<span class="wb-readout-hint">悬停或聚焦星图节点查看完整标题，点击跳转</span>`;
      readout.classList.remove('is-active');
      return;
    }
    readout.classList.add('is-active');
    readout.innerHTML = `<span class="wb-kind-badge tone-${info.kindTone}">${escapeHtml(info.kindShort)}</span>` +
      `<span class="wb-readout-title">${escapeHtml(info.title)}</span>` +
      `<span class="wb-readout-reason tone-${info.relationTone}">${escapeHtml(info.reason)}</span>`;
  }

  function renderReaderPager(selectedItem) {
    if (!els.pager) return;
    const hits = wbState.lastHits || [];
    const idx = hits.findIndex((entry) => entry?.item?._key === selectedItem._key);
    if (idx === -1 || hits.length < 2) {
      els.pager.hidden = true;
      els.pager.innerHTML = '';
      return;
    }
    const prev = hits[(idx - 1 + hits.length) % hits.length]?.item;
    const next = hits[(idx + 1) % hits.length]?.item;
    els.pager.hidden = false;
    els.pager.innerHTML =
      `<button type="button" class="wb-pager-btn wb-pager-prev" data-wb-step="-1" title="上一篇：${escapeHtml(prev.title || '')}">` +
        `<span class="wb-pager-dir">← 上一篇</span>` +
        `<span class="wb-pager-title">${escapeHtml(prev.title || '')}</span>` +
      `</button>` +
      `<div class="wb-pager-mid">` +
        `<span class="wb-pager-pos" aria-label="第 ${idx + 1} 篇，共 ${hits.length} 篇">${idx + 1} / ${hits.length}</span>` +
        `<button type="button" class="wb-pager-top" data-wb-scroll-top="true" title="回到本文顶部">↑ 顶部</button>` +
        `<button type="button" class="wb-pager-list" data-wb-back-to-list="true">↑ 回到列表</button>` +
      `</div>` +
      `<button type="button" class="wb-pager-btn wb-pager-next" data-wb-step="1" title="下一篇：${escapeHtml(next.title || '')}">` +
        `<span class="wb-pager-dir">下一篇 →</span>` +
        `<span class="wb-pager-title">${escapeHtml(next.title || '')}</span>` +
      `</button>`;
  }

  function backToFeed() {
    if (isSingleColumn()) {
      focusSelectedFeedItem();
      return;
    }
    const target = els.feedList?.closest('.wb-feed-pane') || els.feedList;
    const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  function renderReaderNotice(kind) {
    if (!els.readerNotice) return;
    const nextKey = kind || '';
    // Keep the live DOM stable when the state has not changed, so focus on the
    // reset button survives unrelated re-renders.
    if (nextKey === lastReaderNoticeKey) return;
    lastReaderNoticeKey = nextKey;
    if (!nextKey) {
      els.readerNotice.hidden = true;
      els.readerNotice.innerHTML = '';
      return;
    }
    const text = nextKey === 'zero'
      ? '当前筛选下没有匹配条目，下方保留上次打开的条目。'
      : '当前条目不在本次筛选结果中，下方保留上次打开的条目。';
    els.readerNotice.innerHTML =
      `<span class="wb-reader-notice-text">${text}</span>` +
      `<button type="button" class="wb-reader-notice-btn" data-wb-reset="true">清空筛选</button>`;
    els.readerNotice.hidden = false;
  }

  function renderInspector(selectedItem, allItems, { inHits = true, totalHits = 0 } = {}) {
    if (els.trailBar) {
      if (wbState.trail.length > 1) {
        els.trailBar.hidden = false;
        els.trailBar.innerHTML = `<span class="wb-trail-label">探索路径</span>` +
          wbState.trail.map((step, i) => {
            const isCur = selectedItem && step.key === selectedItem._key;
            return `${i > 0 ? '<span class="wb-trail-sep">→</span>' : ''}` +
              `<button type="button" class="wb-trail-pill${isCur ? ' is-current' : ''}" data-wb-select="${escapeHtml(step.key)}">${escapeHtml(step.title)}</button>`;
          }).join('');
      } else {
        els.trailBar.hidden = true;
      }
    }

    if (!selectedItem) {
      lastRenderedKey = null;
      renderReaderNotice('');
      if (els.readerActions) els.readerActions.innerHTML = '';
      if (els.inspectHead) els.inspectHead.innerHTML = '';
      if (els.inspectBody) {
        els.inspectBody.innerHTML = `<div class="wb-empty"><div class="wb-empty-title">从左侧选择任意知识条目</div><div class="wb-empty-desc">点击即可在此处实时阅读、复制 Skill、查看关联脉络或试填 Prompt。</div></div>`;
      }
      if (els.inspectRelated) els.inspectRelated.innerHTML = '';
      if (els.toc) { els.toc.hidden = true; els.toc.innerHTML = ''; }
      lastTocActiveId = null;
      if (els.pager) { els.pager.hidden = true; els.pager.innerHTML = ''; }
      return;
    }

    const kind = KIND_META[selectedItem._kind] || KIND_META.note;
    const saved = isSaved(selectedItem._key);
    const rawMd = selectedItem.content || selectedItem.full_content || selectedItem.summary || selectedItem.desc || '';
    const extractedPrompts = extractSkillPrompts(selectedItem);
    const hasPrompt = extractedPrompts.length > 0 || selectedItem._kind === 'skill';
    // Search hits highlight the article the same way they highlight the feed.
    const hitEntry = (wbState.lastHits || []).find((entry) => entry && entry.item && entry.item._key === selectedItem._key);
    const terms = hitEntry?.terms || [];
    const hasFilter = Boolean(wbState.query.trim() || wbState.tag || wbState.savedOnly || wbState.scope !== 'all');
    const showNotInResults = !inHits && (totalHits === 0 || hasFilter);
    // The notice is its own sticky band below the outline strip, so it stays
    // visible even when the reader was scrolled deep into the old article.
    renderReaderNotice(showNotInResults ? (totalHits === 0 ? 'zero' : 'out') : '');

    if (els.readerActions) {
      const scaleCfg = READER_SCALES[wbState.readerScaleIndex] || READER_SCALES[0];
      const fontDots = READER_SCALES.map((s, i) =>
        `<i${i === wbState.readerScaleIndex ? ' class="is-on"' : ''}></i>`
      ).join('');
      els.readerActions.innerHTML =
        `<button type="button" class="wb-reader-btn${saved ? ' is-starred' : ''}" data-wb-bm-key="${escapeHtml(selectedItem._key)}" title="${saved ? '取消收藏' : '收藏此条目'}" aria-pressed="${saved}">${saved ? WB_ICONS.starFilled : WB_ICONS.star}<span class="wb-reader-btn-label">${saved ? '已收藏' : '收藏'}</span></button>` +
        `<button type="button" class="wb-reader-btn" data-wb-copy-key="${escapeHtml(selectedItem._key)}" title="复制当前条目 Markdown">${WB_ICONS.copy}<span class="wb-reader-btn-label">复制 Markdown</span></button>` +
        `<button type="button" class="wb-reader-btn" data-wb-open-drawer="${escapeHtml(selectedItem._key)}" title="全屏专注阅读">${WB_ICONS.expand}<span class="wb-reader-btn-label">专注</span></button>` +
        `<button type="button" class="wb-reader-btn wb-reader-font-btn" data-wb-font-cycle="true" title="切换正文字号（当前：${escapeHtml(scaleCfg.label)}）" aria-label="切换正文字号，当前${escapeHtml(scaleCfg.label)}">` +
          `<span class="wb-font-aa" aria-hidden="true">Aa</span>` +
          `<span class="wb-font-dots" aria-hidden="true">${fontDots}</span>` +
        `</button>`;
    }

    if (els.inspectHead) {
      const metaTags = prioritizeMatchedTags(getItemTags(selectedItem), terms, 5);
      els.inspectHead.innerHTML = `
        <div class="wb-doc-kicker">
          <span class="wb-kind-badge tone-${kind.tone} kind-${selectedItem._kind}">${escapeHtml(kind.label)}</span>
          ${metaTags.map(t => `<button type="button" class="wb-doc-tag" data-wb-tag="${escapeHtml(t)}">#${terms.length ? highlightText(t, terms) : escapeHtml(t)}</button>`).join('')}
          ${selectedItem.tier ? `<span class="wb-tier-pill">Tier ${escapeHtml(selectedItem.tier)}</span>` : ''}
          <span class="wb-doc-meta">${escapeHtml(formatReadTimeLabel(rawMd))}</span>
        </div>
        <h2 class="wb-inspect-title">${terms.length ? highlightText(selectedItem.title || '', terms) : escapeHtml(selectedItem.title || '')}</h2>
        ${selectedItem.desc ? `<p class="wb-inspect-desc">${terms.length ? highlightText(selectedItem.desc, terms) : escapeHtml(selectedItem.desc)}</p>` : ''}
        <div class="wb-inspect-actions">
          ${hasPrompt ? `<button type="button" class="btn-subtle" data-wb-try-prompt="${escapeHtml(selectedItem._key)}">试填 Prompt</button>` : ''}
          <button type="button" class="btn-subtle" data-wb-send-canvas="${escapeHtml(selectedItem._key)}">发到画布</button>
          ${selectedItem.url ? `<a class="btn-subtle" href="${escapeHtml(selectedItem.url)}" target="_blank" rel="noopener">原链接 ↗</a>` : ''}
        </div>
      `;
    }

    if (els.inspectBody) {
      // Dedicated id prefix keeps reader headings distinct from the other
      // markdown surfaces on the page (notes preview, drawer, skill builder).
      const rendered = mdToHtml(rawMd, { idPrefix: 'wb-h-' });
      els.inspectBody.innerHTML = enhanceWorkbenchBody(rendered.html) || `<p class="mono-dim">暂无正文内容。</p>`;
      if (terms.length) highlightElement(els.inspectBody, terms);
      enhanceReaderCodeBlocks(els.inspectBody);
    }
    renderToc({ resetScroll: lastRenderedKey !== selectedItem._key });

    if (els.inspectRelated) {
      const related = findRelatedItems(selectedItem, allItems, 5);
      if (!related.length) {
        els.inspectRelated.innerHTML = '';
      } else {
        els.inspectRelated.innerHTML = `
          <div class="wb-related-head">
            <span class="panel-kicker">LINKED CONTEXT · 关联脉络</span>
            <button type="button" class="wb-inline-link" data-wb-goto="graph">在图谱中查看全部 →</button>
          </div>
          ${renderConstellation(selectedItem, related)}
          <div class="wb-related-grid">
            ${related.map(({ item, reason }) => {
              const rk = KIND_META[item._kind] || KIND_META.note;
              return `<button type="button" class="wb-related-card" data-wb-select="${escapeHtml(item._key)}" data-wb-constellation-key="${escapeHtml(item._key)}">` +
                `<div class="wb-related-top"><span class="wb-kind-badge tone-${rk.tone} kind-${item._kind}">${escapeHtml(rk.short)}</span><span class="wb-related-reason">${escapeHtml(reason)}</span></div>` +
                `<div class="wb-related-title">${escapeHtml(item.title || '')}</div>` +
              `</button>`;
            }).join('')}
          </div>
        `;
      }
    }

    renderReaderPager(selectedItem);

    // Opening a different article always starts at its title, never mid-scroll.
    if (els.panelInspect && lastRenderedKey !== selectedItem._key) {
      els.panelInspect.scrollTop = 0;
      lastTocActiveId = null;
    }
    lastRenderedKey = selectedItem._key;
  }

  function getWorkbenchPromptPool() {
    const allItems = getItems();
    const selected = allItems.find(x => x._key === wbState.selectedKey);
    const extracted = selected ? extractSkillPrompts(selected) : [];
    return [...extracted, ...(getPrompts?.() || [])];
  }

  function renderPromptPanel() {
    if (!els.promptSelect || !els.promptVars || !els.promptOutput) return;
    const pool = getWorkbenchPromptPool();
    if (!pool.length) {
      els.promptSelect.innerHTML = '';
      els.promptVars.innerHTML =
        `<div class="wb-lab-empty">` +
          `<div class="wb-empty-title">暂无可拼装的 Prompt 模板</div>` +
          `<div class="wb-empty-desc">先在左侧选一条带 Prompt 的 Skill，或到「实验室 → 提示词工坊」新建模板后再回来。</div>` +
        `</div>`;
      els.promptOutput.textContent = '';
      return;
    }
    const active = pool.find(p => p.id === wbState.activePromptId) || pool[0];
    wbState.activePromptId = active.id;

    els.promptSelect.innerHTML = pool.map((tpl) =>
      `<option value="${escapeHtml(tpl.id)}"${tpl.id === active.id ? ' selected' : ''}>[${escapeHtml(tpl.category || 'PROMPT')}] ${escapeHtml(tpl.title)}</option>`
    ).join('');

    const vars = extractVars(active.body);
    const curVals = wbState.promptValues[active.id] || {};
    if (!vars.length) {
      els.promptVars.innerHTML = `<div class="mono-dim">该模板无动态变量，可直接复制使用。</div>`;
    } else {
      els.promptVars.innerHTML = vars.map((v) => {
        const val = curVals[v] != null ? curVals[v] : ((active.defaults && active.defaults[v]) || '');
        return `<label class="wb-var-field"><span>${escapeHtml(v)}</span>` +
          `<input type="text" data-wb-var="${escapeHtml(v)}" value="${escapeHtml(val)}" placeholder="输入 ${escapeHtml(v)}..." autocomplete="off">` +
        `</label>`;
      }).join('');
    }
    els.promptOutput.textContent = compilePromptBody(active, curVals);
  }

  function renderRagPanel() {
    // Starter chips are static: build them once so clicking one never destroys
    // the focused chip (focus stays on the starter that ran the query).
    if (els.ragStarters && !els.ragStarters.childElementCount) {
      els.ragStarters.innerHTML = RAG_STARTERS.map(q =>
        `<button type="button" class="wb-tag-chip" data-wb-rag-q="${escapeHtml(q)}">${escapeHtml(q)}</button>`
      ).join('');
    }
    if (!els.ragOutput) return;
    if (!wbState.ragResult) {
      els.ragOutput.innerHTML =
        `<div class="wb-rag-placeholder wb-lab-empty">` +
          `<span class="wb-lab-empty-tag">OFFLINE RAG</span>` +
          `<div class="wb-empty-title">向本地知识库提个问题</div>` +
          `<div class="wb-empty-desc">输入问题或点上方示例，基于 Skills / 工具 / 笔记 / 资讯 离线即时检索，并附可点击的溯源引用。</div>` +
        `</div>`;
      return;
    }
    const { query, answer, citations } = wbState.ragResult;
    const citHtml = citations?.length
      ? `<div class="wb-rag-citations">${citations.map((c, idx) =>
          `<button type="button" class="wb-related-card" data-wb-select="${escapeHtml(c.key)}">` +
            `<div class="wb-related-top"><span class="wb-kind-badge tone-find">[${idx + 1}] ${escapeHtml(c.kind || 'kb')}</span><span class="wb-related-reason">点击查看详情 →</span></div>` +
            `<div class="wb-related-title">${escapeHtml(c.title)}</div>` +
          `</button>`
        ).join('')}</div>`
      : '';
    els.ragOutput.innerHTML = `
      <div class="wb-rag-q">Q: ${escapeHtml(query)}</div>
      <pre class="wb-rag-answer">${escapeHtml(answer)}</pre>
      ${citHtml}
    `;
  }

  function runRagQuery(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return;
    wbState.ragQuery = q;
    if (els.ragInput) els.ragInput.value = q;
    const res = queryLocalRag(q, getItems());
    wbState.ragResult = { query: q, ...res };
    setTab('rag');
    scrollReaderIntoView();
  }

  function captureFocus() {
    if (typeof document === 'undefined') return null;
    const ae = document.activeElement;
    if (!ae || !root.contains(ae)) return null;
    const desc = {};
    if (ae.id) desc.id = ae.id;
    for (const attr of ['data-wb-select', 'data-wb-bm-key', 'data-wb-scope', 'data-wb-tag', 'data-wb-saved-only', 'data-wb-tab', 'data-wb-load-more']) {
      const val = ae.getAttribute?.(attr);
      if (val) desc[attr] = val;
    }
    if (!Object.keys(desc).length) return null;
    // Remember which pane owned focus so a re-render returns it to the same spot.
    if (ae.closest('#wb-feed-list')) desc._pane = 'feed';
    else if (ae.closest('.wb-inspector-pane')) desc._pane = 'reader';
    return desc;
  }

  function restoreFocus(desc) {
    if (!desc || typeof document === 'undefined') return;
    const ae = document.activeElement;
    if (ae && ae !== document.body && root.contains(ae)) return;
    const scope = desc._pane === 'reader'
      ? (els.inspectorPane || root)
      : (desc._pane === 'feed' ? (els.feedList || root) : root);
    for (const [attr, val] of Object.entries(desc)) {
      if (attr.startsWith('_')) continue;
      const selector = attr === 'id' ? `#${cssEscape(val)}` : `[${attr}="${cssEscape(val)}"]`;
      const el = scope.querySelector(selector) || (scope !== root ? root.querySelector(selector) : null);
      if (el) {
        // Restored focus must never yank the reader or the page back into view.
        el.focus?.({ preventScroll: true });
        return;
      }
    }
  }

  function render({ preferFirstHit = false } = {}) {
    const focusDesc = captureFocus();
    const rawItems = getItems();
    // Tag spelling variants ("VibeCoding" / "Vibe Coding") collapse to one
    // canonical label for the tag bar, filters, related items and search.
    activeTagCanon = buildTagCanonicalizer(rawItems);
    if (wbState.tag) wbState.tag = canonicalWorkbenchTag(wbState.tag, activeTagCanon);
    const allItems = withCanonicalWorkbenchTags(rawItems, activeTagCanon);
    lastCanonicalItems = allItems;
    const rawHits = filterWorkbenchItems(allItems, {
      scope: wbState.scope,
      tag: wbState.tag,
      query: wbState.query,
      savedOnly: wbState.savedOnly,
      isSavedFn: isSaved,
      searchFn: searchWithAliases,
      limit: Number.MAX_SAFE_INTEGER
    });
    const sortedHits = sortWorkbenchHits(rawHits, wbState.sort);
    const totalHits = sortedHits.length;
    const hits = sortedHits.slice(0, wbState.feedLimit);
    wbState.lastHits = hits;
    if (preferFirstHit && hits.length) {
      const topHit = hits[0].item;
      pendingSelectedKey = null;
      if (wbState.selectedKey !== topHit._key) {
        wbState.selectedKey = topHit._key;
        wbState.trail = pushTrail(wbState.trail, topHit);
      }
    }
    const selectedItem = getSelectedItem(allItems, hits);
    const selectedInHits = Boolean(selectedItem && sortedHits.some(({ item }) => item && item._key === selectedItem._key));

    if (els.searchClear) els.searchClear.hidden = !wbState.query.trim();
    if (els.sortSelect) els.sortSelect.value = wbState.sort;
    renderScopeBar(allItems);
    renderTagBar(allItems);
    renderActiveFilters();
    renderFeed(hits, selectedItem, totalHits);
    renderSearchHistory();
    syncTabs();
    renderInspector(selectedItem, allItems, { inHits: selectedInHits, totalHits });
    if (wbState.activeTab === 'prompt') renderPromptPanel();
    if (wbState.activeTab === 'rag') renderRagPanel();
    syncUrl();
    restoreFocus(focusDesc);
    updateScopeOverflow();
    scheduleReadProgress();
  }

  function focusSelectedFeedItem() {
    const activeEl = els.feedList?.querySelector('.wb-item.is-selected, .wb-item[tabindex="0"]');
    if (activeEl) {
      activeEl.scrollIntoView?.({ block: 'nearest' });
      activeEl.focus?.();
    }
  }

  // Single-column pointer selections leave the feed list above the viewport.
  // Park focus on the reader's active tab (sticky, already visible) without
  // scrolling, so the next Tab continues inside the article instead of pulling
  // the page back up to the feed list.
  function focusReaderStart() {
    const activeTab = [...els.inspectorTabs].find(btn => btn.getAttribute('data-wb-tab') === wbState.activeTab);
    activeTab?.focus?.({ preventScroll: true });
  }

  function stepFeedSelection(delta, { focusItem = false, revealFeed = true } = {}) {
    const nextKey = stepSelectionKey(wbState.lastHits, wbState.selectedKey, delta);
    if (!nextKey) return;
    selectByKey(nextKey);
    const activeEl = els.feedList?.querySelector('.wb-item.is-selected');
    if (activeEl && revealFeed) {
      activeEl.scrollIntoView?.({ block: 'nearest' });
      if (focusItem) activeEl.focus?.();
    }
  }

  function navigateFeedByKey(key, { focusItem = true } = {}) {
    const nextKey = resolveFeedNavigation(wbState.lastHits, wbState.selectedKey, key, { pageSize: FEED_NAV_PAGE });
    if (!nextKey) return false;
    if (nextKey === wbState.selectedKey) {
      if (focusItem) focusSelectedFeedItem();
      return true;
    }
    selectByKey(nextKey);
    if (focusItem) focusSelectedFeedItem();
    return true;
  }

  const cssEscape = (value) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : String(value).replace(/["\\]/g, '\\$&'));

  // Bind Workbench Events
  els.searchInput?.addEventListener('input', (e) => {
    // IME composition (pinyin, kana, hangul…) fires input events for raw
    // composing text: hold the search until compositionend so mid-composition
    // letters never flash "no matches" or get recorded as a search.
    if (searchComposing || e.isComposing) return;
    applySearchInput(e.target.value);
  });

  els.searchInput?.addEventListener('compositionstart', () => {
    searchComposing = true;
    cancelPendingSearch();
  });

  els.searchInput?.addEventListener('compositionend', (e) => {
    searchComposing = false;
    // Commit the composed text now: covers browsers whose final input event
    // arrives before compositionend (and is skipped above while composing).
    applySearchInput(e.target ? e.target.value : (els.searchInput?.value || ''));
  });

  els.searchInput?.addEventListener('keydown', (e) => {
    // While the IME candidate window is open, Enter/Arrow/Escape belong to it.
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      cancelPendingSearch();
      wbState.query = '';
      wbState.feedLimit = WORKBENCH_PAGE_SIZE;
      els.searchInput.value = '';
      resetFeedScroll();
      render();
      els.searchInput.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepFeedSelection(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepFeedSelection(-1);
    } else if (e.key === 'Enter') {
      // Flush a pending debounce so Enter always acts on what is typed.
      if (searchTimer) commitSearch();
      // Arrow keys highlight a hit while focus stays in the search box:
      // Enter opens that highlighted result instead of jumping to row one.
      const highlightedKey = wbState.lastHits.some(({ item }) => item && item._key === wbState.selectedKey)
        ? wbState.selectedKey
        : null;
      const targetKey = highlightedKey
        || els.feedList?.querySelector('[data-wb-select]')?.getAttribute('data-wb-select');
      if (targetKey) selectByKey(targetKey);
    }
  });

  els.searchClear?.addEventListener('click', () => {
    cancelPendingSearch();
    wbState.query = '';
    wbState.feedLimit = WORKBENCH_PAGE_SIZE;
    if (els.searchInput) els.searchInput.value = '';
    resetFeedScroll();
    render();
    els.searchInput?.focus();
  });

  els.promptSelect?.addEventListener('change', (e) => {
    wbState.activePromptId = e.target.value;
    renderPromptPanel();
  });

  els.sortSelect?.addEventListener('change', (e) => {
    wbState.sort = WORKBENCH_SORT_MODES.some(m => m.id === e.target.value) ? e.target.value : 'relevance';
    wbState.feedLimit = WORKBENCH_PAGE_SIZE;
    render();
    // Keep the selected row visible inside the list only; never scroll the page.
    revealFeedSelection();
  });

  const copyViewLink = () => {
    const href = typeof window !== 'undefined' && window.location ? window.location.href : '';
    if (!href) return;
    if (typeof onCopy === 'function') onCopy(href, '已复制当前视图链接');
    else navigator.clipboard?.writeText(href).then(() => onToast?.('已复制当前视图链接')).catch(() => {});
    flashCopied(els.copyLinkBtn);
  };
  els.copyLinkBtn?.addEventListener('click', copyViewLink);

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', applyStateFromUrl);
  }

  els.promptVars?.addEventListener('input', (e) => {
    const varName = e.target.getAttribute('data-wb-var');
    if (!varName || !wbState.activePromptId) return;
    if (!wbState.promptValues[wbState.activePromptId]) wbState.promptValues[wbState.activePromptId] = {};
    wbState.promptValues[wbState.activePromptId][varName] = e.target.value;
    const pool = getWorkbenchPromptPool();
    const active = pool.find(p => p.id === wbState.activePromptId);
    if (active && els.promptOutput) {
      els.promptOutput.textContent = compilePromptBody(active, wbState.promptValues[active.id]);
    }
  });

  els.promptCopyBtn?.addEventListener('click', () => {
    if (els.promptOutput?.textContent) {
      onCopy?.(els.promptOutput.textContent, '已复制拼装后的 Prompt');
      flashCopied(els.promptCopyBtn, '已复制 ✓');
    }
  });

  els.promptOpenFullBtn?.addEventListener('click', () => onNavigate?.('prompts'));

  els.ragRunBtn?.addEventListener('click', () => runRagQuery(els.ragInput?.value || ''));
  els.ragInput?.addEventListener('keydown', (e) => {
    // Enter that confirms an IME candidate must not fire the local RAG query.
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      runRagQuery(els.ragInput.value);
    }
  });

  root.addEventListener('click', (e) => {
    const retryBtn = e.target.closest('[data-wb-retry]');
    if (retryBtn) { onRetryKnowledge?.(); return; }

    const historyQueryBtn = e.target.closest('[data-wb-history-query]');
    if (historyQueryBtn) {
      const q = historyQueryBtn.getAttribute('data-wb-history-query') || '';
      wbState.query = q;
      if (els.searchInput) els.searchInput.value = q;
      commitSearch();
      els.searchInput?.focus?.();
      return;
    }

    const historyRemoveBtn = e.target.closest('[data-wb-history-remove]');
    if (historyRemoveBtn) {
      wbState.searchHistory = removeSearchHistory(wbState.searchHistory, historyRemoveBtn.getAttribute('data-wb-history-remove') || '');
      persistSearchHistory();
      render();
      els.searchInput?.focus?.();
      return;
    }

    const historyClearBtn = e.target.closest('[data-wb-history-clear]');
    if (historyClearBtn) {
      wbState.searchHistory = [];
      persistSearchHistory();
      render();
      els.searchInput?.focus?.();
      return;
    }

    const resetBtn = e.target.closest('[data-wb-reset]');
    if (resetBtn) {
      cancelPendingSearch();
      wbState.scope = 'all';
      wbState.tag = '';
      wbState.query = '';
      wbState.savedOnly = false;
      wbState.lastScopeControl = 'scope:all';
      wbState.feedLimit = WORKBENCH_PAGE_SIZE;
      if (els.searchInput) els.searchInput.value = '';
      resetFeedScroll();
      pendingScopePop = true;
      render();
      // The reset button disappears with the empty state / chip row: keep focus
      // in the toolbar on the search box so keyboard users are not dropped on body.
      els.searchInput?.focus?.();
      return;
    }

    const clearFilterBtn = e.target.closest('[data-wb-clear-filter]');
    if (clearFilterBtn) {
      const kind = clearFilterBtn.getAttribute('data-wb-clear-filter');
      if (kind === 'scope') { wbState.scope = 'all'; wbState.lastScopeControl = 'scope:all'; pendingScopePop = true; }
      else if (kind === 'savedOnly') { wbState.savedOnly = false; wbState.lastScopeControl = `scope:${wbState.scope}`; pendingScopePop = true; }
      else if (kind === 'tag') wbState.tag = '';
      else if (kind === 'query') {
        wbState.query = '';
        if (els.searchInput) els.searchInput.value = '';
      }
      wbState.feedLimit = WORKBENCH_PAGE_SIZE;
      resetFeedScroll();
      render();
      // Clearing a chip should keep focus in the filter toolbar: the next
      // remaining chip, or the search box once no chips are left.
      const nextChip = kind === 'query' ? null : els.activeFilters?.querySelector('.wb-active-chip');
      (nextChip || els.searchInput)?.focus?.({ preventScroll: true });
      return;
    }

    const loadMoreBtn = e.target.closest('[data-wb-load-more]');
    if (loadMoreBtn) {
      wbState.feedLimit += WORKBENCH_PAGE_SIZE;
      render();
      const nextBtn = els.feedList?.querySelector('[data-wb-load-more]');
      if (nextBtn) nextBtn.focus?.();
      else els.feedList?.querySelector('.wb-item:last-of-type')?.focus?.();
      return;
    }

    const savedOnlyBtn = e.target.closest('[data-wb-saved-only]');
    if (savedOnlyBtn) {
      wbState.savedOnly = !wbState.savedOnly;
      wbState.lastScopeControl = wbState.savedOnly ? 'saved' : `scope:${wbState.scope}`;
      pendingScopePop = true;
      wbState.feedLimit = WORKBENCH_PAGE_SIZE;
      resetFeedScroll();
      render();
      root.querySelector('[data-wb-saved-only]')?.focus?.();
      return;
    }

    const scopeBtn = e.target.closest('[data-wb-scope]');
    if (scopeBtn) {
      const nextScope = scopeBtn.getAttribute('data-wb-scope');
      wbState.scope = nextScope;
      wbState.lastScopeControl = `scope:${nextScope}`;
      pendingScopePop = true;
      wbState.feedLimit = WORKBENCH_PAGE_SIZE;
      resetFeedScroll();
      render();
      root.querySelector(`[data-wb-scope="${cssEscape(nextScope)}"]`)?.focus?.();
      return;
    }

    const tagBtn = e.target.closest('[data-wb-tag]');
    if (tagBtn) {
      const nextTag = tagBtn.getAttribute('data-wb-tag');
      const fromReader = Boolean(tagBtn.closest('.wb-inspector-pane'));
      wbState.tag = wbState.tag === nextTag ? '' : nextTag;
      wbState.feedLimit = WORKBENCH_PAGE_SIZE;
      resetFeedScroll();
      render();
      if (fromReader) {
        // Tag pills inside the article only narrow the feed list: never drag
        // the reader (or the page on phones) back to the article header or the
        // feed's tag bar. Pointer clicks park focus on the visible reader tab
        // bar; keyboard activation stays on the rebuilt tag pill in place.
        if (e.detail > 0) focusReaderStart();
        else root.querySelector(`#wb-inspect-head [data-wb-tag="${cssEscape(nextTag)}"]`)?.focus?.({ preventScroll: true });
      } else if (wbState.tag) {
        root.querySelector(`#wb-tag-bar [data-wb-tag="${cssEscape(wbState.tag)}"]`)?.focus?.({ preventScroll: true });
      } else {
        els.tagBar?.querySelector('.wb-tag-chip')?.focus?.({ preventScroll: true });
      }
      return;
    }

    const fontCycleBtn = e.target.closest('[data-wb-font-cycle]');
    if (fontCycleBtn) {
      wbState.readerScaleIndex = (wbState.readerScaleIndex + 1) % READER_SCALES.length;
      applyReaderScale();
      persistReaderScaleIndex(wbState.readerScaleIndex);
      const cfg = READER_SCALES[wbState.readerScaleIndex];
      fontCycleBtn.title = `切换正文字号（当前：${cfg.label}）`;
      fontCycleBtn.setAttribute('aria-label', `切换正文字号，当前${cfg.label}`);
      fontCycleBtn.querySelectorAll('.wb-font-dots i').forEach((dot, i) => {
        dot.classList.toggle('is-on', i === wbState.readerScaleIndex);
      });
      onToast?.(`正文字号：${cfg.label}`);
      scheduleReadProgress();
      return;
    }

    const tabBtn = e.target.closest('[data-wb-tab]');
    if (tabBtn) {
      setTab(tabBtn.getAttribute('data-wb-tab'));
      scrollReaderIntoView();
      return;
    }

    const tocTarget = e.target.closest('[data-wb-toc-target]');
    if (tocTarget) {
      jumpToHeading(tocTarget.getAttribute('data-wb-toc-target') || '');
      return;
    }

    const scrollTopBtn = e.target.closest('[data-wb-scroll-top]');
    if (scrollTopBtn) {
      if (isSingleColumn()) {
        scrollReaderIntoView();
      } else {
        const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        els.panelInspect?.scrollTo?.({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      }
      return;
    }

    const stepBtn = e.target.closest('[data-wb-step]');
    if (stepBtn) {
      const delta = Number(stepBtn.getAttribute('data-wb-step')) || 1;
      const keepFocus = document.activeElement === stepBtn;
      stepFeedSelection(delta, { revealFeed: false });
      // preventScroll keeps the freshly opened article at the top: without it,
      // refocusing the pager button (which sits at the article end) yanks the
      // reader panel straight back to the bottom.
      if (keepFocus) els.pager?.querySelector(`[data-wb-step="${delta}"]`)?.focus?.({ preventScroll: true });
      scrollReaderIntoView();
      scheduleReadProgress();
      return;
    }

    const backToListBtn = e.target.closest('[data-wb-back-to-list]');
    if (backToListBtn) {
      backToFeed();
      return;
    }

    const copyBtn = e.target.closest('[data-wb-copy-key]');
    if (copyBtn) {
      e.stopPropagation();
      const item = getItems().find(x => x._key === copyBtn.getAttribute('data-wb-copy-key'));
      if (item) {
        onCopy?.(item.content || item.full_content || item.desc || item.title, `已复制「${item.title}」`);
        flashCopied(copyBtn, copyBtn.classList.contains('wb-reader-btn') ? '已复制 Markdown' : '已复制');
      }
      return;
    }

    const bmBtn = e.target.closest('[data-wb-bm-key]');
    if (bmBtn) {
      e.stopPropagation();
      const bmKey = bmBtn.getAttribute('data-wb-bm-key');
      const fromReaderBar = Boolean(bmBtn.closest('.wb-reader-actions'));
      onToggleBookmark?.(bmKey);
      render();
      // v53 item 9: replay the single jelly bounce on the rebuilt star button.
      const jellyTarget = fromReaderBar
        ? root.querySelector(`.wb-reader-actions [data-wb-bm-key="${cssEscape(bmKey)}"]`)
        : root.querySelector(`#wb-feed-list [data-wb-bm-key="${cssEscape(bmKey)}"]`);
      if (jellyTarget) {
        const nowSaved = jellyTarget.getAttribute('aria-pressed') === 'true';
        jellyTarget.classList.remove('is-jelly', 'is-jelly-out');
        void jellyTarget.offsetWidth;
        jellyTarget.classList.add(nowSaved ? 'is-jelly' : 'is-jelly-out');
        setTimeout(() => jellyTarget.classList.remove('is-jelly', 'is-jelly-out'), 520);
      }
      if (fromReaderBar) {
        root.querySelector(`.wb-reader-actions [data-wb-bm-key="${cssEscape(bmKey)}"]`)?.focus?.({ preventScroll: true });
      } else {
        // Focus the rebuilt row button; in "saved only" mode un-bookmarking
        // removes the row, so fall back to the next row's bookmark, the
        // empty-state reset button or the saved pill (never the reader button).
        root.querySelector(`#wb-feed-list [data-wb-bm-key="${cssEscape(bmKey)}"]`)?.focus?.({ preventScroll: true });
        if (!els.feedList?.contains(document.activeElement)) {
          const fallback = root.querySelector('#wb-feed-list .wb-item .wb-mini-btn[data-wb-bm-key]')
            || root.querySelector('#wb-feed-list [data-wb-reset]')
            || root.querySelector('#wb-scope-bar [data-wb-saved-only]');
          fallback?.focus?.({ preventScroll: true });
        }
      }
      return;
    }

    const openDrawerBtn = e.target.closest('[data-wb-open-drawer]');
    if (openDrawerBtn) {
      const items = lastCanonicalItems || getItems();
      const item = items.find(x => x._key === openDrawerBtn.getAttribute('data-wb-open-drawer'));
      if (item) {
        // Carry the active search into the focus drawer so it can highlight the
        // same evidence terms the workbench feed/reader just highlighted.
        const query = wbState.query.trim();
        const highlightQuery = query ? expandWorkbenchQuery(query, activeTagCanon) : '';
        onOpenDrawer?.(item, highlightQuery ? { query: highlightQuery } : null);
      }
      return;
    }

    const tryPromptBtn = e.target.closest('[data-wb-try-prompt]');
    if (tryPromptBtn) {
      const item = getItems().find(x => x._key === tryPromptBtn.getAttribute('data-wb-try-prompt'));
      if (item) {
        const extracted = extractSkillPrompts(item);
        if (extracted.length) wbState.activePromptId = extracted[0].id;
        setTab('prompt');
        // The trigger button sits in the now-hidden article panel: land focus on
        // the first prompt variable (or the template picker) so typing can start.
        const firstVar = els.promptVars?.querySelector('input[data-wb-var]');
        (firstVar || els.promptSelect)?.focus?.({ preventScroll: true });
        scrollReaderIntoView();
      }
      return;
    }

    const canvasBtn = e.target.closest('[data-wb-send-canvas]');
    if (canvasBtn) {
      const item = getItems().find(x => x._key === canvasBtn.getAttribute('data-wb-send-canvas'));
      if (item) onSendToCanvas?.(item);
      return;
    }

    const gotoBtn = e.target.closest('[data-wb-goto]');
    if (gotoBtn) {
      const target = gotoBtn.getAttribute('data-wb-goto');
      if (target === 'terminal') onOpenTerminal?.();
      else if (target === 'palette') onOpenCommandPalette?.();
      else onNavigate?.(target);
      return;
    }

    const ragQBtn = e.target.closest('[data-wb-rag-q]');
    if (ragQBtn) {
      runRagQuery(ragQBtn.getAttribute('data-wb-rag-q'));
      return;
    }

    const wikiLink = e.target.closest('[data-wiki-link]');
    if (wikiLink) {
      e.preventDefault();
      e.stopPropagation();
      const targetTitle = wikiLink.getAttribute('data-wiki-link') || '';
      const found = getItems().find(x => (x.title || '').toLowerCase() === targetTitle.toLowerCase());
      if (found) {
        selectByKey(found._key);
        if (isSingleColumn()) scrollReaderIntoView();
      } else {
        onToast?.(`未找到双链条目「${targetTitle}」`);
      }
      return;
    }

    const codeCopyBtn = e.target.closest('[data-wb-code-copy]');
    if (codeCopyBtn) {
      e.stopPropagation();
      const pre = codeCopyBtn.closest('.wb-code-wrap')?.querySelector('pre');
      const code = pre?.querySelector('code') || pre;
      const text = code?.textContent || '';
      if (text.trim()) {
        onCopy?.(text, '已复制代码块');
        flashCopied(codeCopyBtn, '已复制 ✓');
      }
      return;
    }

    const selectEl = e.target.closest('[data-wb-select]');
    if (selectEl) {
      const isFeedItem = selectEl.classList.contains('wb-item');
      const fromRag = Boolean(selectEl.closest('#wb-panel-rag'));
      selectByKey(selectEl.getAttribute('data-wb-select'));
      if (isFeedItem) {
        // Pointer picks on phones scroll down to the article: move focus with
        // the reader rather than leaving it on the row now above the viewport.
        if (isSingleColumn() && e.detail > 0) focusReaderStart();
        else focusSelectedFeedItem();
        scrollReaderIntoView();
      } else if (fromRag) {
        // A RAG citation opens the article and hides the RAG panel it lived in:
        // park focus on the visible reader tab bar instead of the hidden button.
        focusReaderStart();
        if (isSingleColumn()) scrollReaderIntoView();
      } else if (isSingleColumn()) {
        // Related cards, constellation nodes and trail pills can sit far below
        // the article top: bring the freshly opened entry back into view on phones.
        scrollReaderIntoView();
      }
    }
  });

  root.addEventListener('keydown', (e) => {
    // v53 item 7: scope pills behave as one segmented control — Left/Right
    // (plus Home/End) move across the pills and activate the focused one.
    const scopeEl = e.target.closest('.wb-scope-pill');
    if (scopeEl && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const pills = [...(els.scopeBar?.querySelectorAll('.wb-scope-pill') || [])];
      const idx = pills.indexOf(scopeEl);
      if (idx >= 0) {
        e.preventDefault();
        let next = idx;
        if (e.key === 'ArrowRight') next = (idx + 1) % pills.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + pills.length) % pills.length;
        else if (e.key === 'Home') next = 0;
        else next = pills.length - 1;
        pills[next].click();
      }
      return;
    }
    // WAI-ARIA tabs pattern: Left/Right/Home/End move between reader tabs.
    const tabEl = e.target.closest('[data-wb-tab]');
    if (tabEl && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const tabs = [...els.inspectorTabs];
      const idx = tabs.indexOf(tabEl);
      if (idx >= 0) {
        e.preventDefault();
        let next = idx;
        if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else next = tabs.length - 1;
        const target = tabs[next];
        setTab(target.getAttribute('data-wb-tab'));
        target.focus();
        scrollReaderIntoView();
      }
      return;
    }
    const itemEl = e.target.closest('[data-wb-select]');
    if (!itemEl) return;
    if (itemEl.classList.contains('wb-item')) {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(e.key)) {
        e.preventDefault();
        navigateFeedByKey(e.key, { focusItem: true });
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        els.searchInput?.focus?.();
        els.searchInput?.select?.();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectByKey(itemEl.getAttribute('data-wb-select'));
        focusSelectedFeedItem();
        scrollReaderIntoView();
        return;
      }
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // RAG citations live in a panel that closes once the article opens:
      // move focus to the visible reader tab bar instead of leaving it on the
      // hidden citation button.
      const fromRag = Boolean(itemEl.closest('#wb-panel-rag'));
      selectByKey(itemEl.getAttribute('data-wb-select'));
      if (fromRag) focusReaderStart();
      if (isSingleColumn()) scrollReaderIntoView();
    }
  });

  els.inspectRelated?.addEventListener('mouseover', (e) => {
    const target = e.target.closest('[data-wb-constellation-key]');
    if (target) setConstellationFocus(target.getAttribute('data-wb-constellation-key'));
  });
  els.inspectRelated?.addEventListener('mouseout', (e) => {
    const leaving = e.target.closest('[data-wb-constellation-key]');
    if (!leaving) return;
    const entering = e.relatedTarget?.closest?.('[data-wb-constellation-key]');
    if (!entering) setConstellationFocus(null);
  });
  els.inspectRelated?.addEventListener('focusin', (e) => {
    const target = e.target.closest('[data-wb-constellation-key]');
    if (target) setConstellationFocus(target.getAttribute('data-wb-constellation-key'));
  });
  els.inspectRelated?.addEventListener('focusout', (e) => {
    const leaving = e.target.closest('[data-wb-constellation-key]');
    if (!leaving) return;
    const entering = e.relatedTarget?.closest?.('[data-wb-constellation-key]');
    if (!entering) setConstellationFocus(null);
  });

  els.scopeBar?.addEventListener('scroll', updateScopeOverflow, { passive: true });
  els.panelInspect?.addEventListener('scroll', scheduleReadProgress, { passive: true });
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', scheduleReadProgress, { passive: true });
    window.addEventListener('resize', () => {
      updateScopeOverflow();
      syncStickyOffsets();
      updateTocScrollHints();
      scheduleReadProgress();
      positionTabIndicator();
      positionScopeIndicator();
    }, { passive: true });
    if (typeof document !== 'undefined' && document.fonts?.ready?.then) {
      document.fonts.ready.then(() => {
        positionTabIndicator();
        positionScopeIndicator();
      }).catch(() => {});
    }
    if (typeof ResizeObserver !== 'undefined') {
      const indicatorObserver = new ResizeObserver(() => {
        positionTabIndicator();
        positionScopeIndicator();
      });
      if (els.inspectorTablist) indicatorObserver.observe(els.inspectorTablist);
      els.inspectorTabs.forEach(btn => indicatorObserver.observe(btn));
      if (els.scopeBar) indicatorObserver.observe(els.scopeBar);
    }
  }

  // Desktop mice have no visible scrollbar on the pill strip: turn vertical
  // wheel over the outline bar into sideways scrolling; once the strip hits
  // either end, hand the wheel on to the reader so the article keeps scrolling.
  els.toc?.addEventListener('wheel', (e) => {
    const list = els.toc.querySelector('.wb-toc-list');
    if (!list) return;
    const max = list.scrollWidth - list.clientWidth;
    if (max <= 2) return;
    const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!raw) return;
    const unit = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? list.clientWidth : 1);
    const delta = raw * unit;
    const next = Math.max(0, Math.min(max, list.scrollLeft + delta));
    if (Math.abs(next - list.scrollLeft) >= 0.5) {
      list.scrollLeft = next;
      e.preventDefault();
      return;
    }
    // Horizontal swipes at the edge are left to the browser.
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    if (isSingleColumn()) {
      if (typeof window === 'undefined') return;
      const beforeY = window.scrollY;
      window.scrollBy(0, delta);
      if (window.scrollY !== beforeY) e.preventDefault();
      return;
    }
    const panel = els.panelInspect;
    if (!panel || panel.scrollHeight <= panel.clientHeight + 2) return;
    const beforeTop = panel.scrollTop;
    panel.scrollTop = beforeTop + delta;
    if (panel.scrollTop !== beforeTop) e.preventDefault();
  }, { passive: false });

  // Arrow keys walk the outline pills and keep the focused pill in view
  // without scrolling the page; Enter/Space still jumps natively.
  els.toc?.addEventListener('keydown', (e) => {
    const btn = e.target.closest?.('[data-wb-toc-target]');
    if (!btn) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const pills = [...els.toc.querySelectorAll('[data-wb-toc-target]')];
    const idx = pills.indexOf(btn);
    if (idx < 0) return;
    let next = idx;
    if (e.key === 'ArrowRight') next = Math.min(pills.length - 1, idx + 1);
    else if (e.key === 'ArrowLeft') next = Math.max(0, idx - 1);
    else if (e.key === 'Home') next = 0;
    else next = pills.length - 1;
    e.preventDefault();
    if (next === idx) return;
    pills[next].focus({ preventScroll: true });
    const list = els.toc.querySelector('.wb-toc-list');
    if (!list) return;
    const lr = list.getBoundingClientRect();
    const pr = pills[next].getBoundingClientRect();
    if (pr.left < lr.left + 8) list.scrollLeft -= (lr.left + 8 - pr.left);
    else if (pr.right > lr.right - 8) list.scrollLeft += (pr.right - lr.right + 8);
    updateTocScrollHints();
  });

  applyReaderScale();
  if (els.searchInput && wbState.query) els.searchInput.value = wbState.query;

  render();
  syncStickyOffsets();
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => syncStickyOffsets());
    const topbarEl = document.querySelector('.topbar') || document.getElementById('topbar');
    if (topbarEl) ro.observe(topbarEl);
    if (els.toc) ro.observe(els.toc);
  }

  return {
    render,
    selectByKey,
    setTab,
    runRagQuery
  };
}
