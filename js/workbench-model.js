/* ==========================================================================
   js/workbench-model.js — Pure Logic for Live Knowledge Workbench
   Zero DOM dependencies: filtering, relation discovery, prompt extraction, trail
   ========================================================================== */

export const WORKBENCH_SCOPES = [
  { id: 'all', label: '全部' },
  { id: 'skill', label: 'Skills' },
  { id: 'tool', label: '工具' },
  { id: 'note', label: '笔记' },
  { id: 'project', label: '项目' },
  { id: 'news', label: '资讯' }
];

export const KIND_META = {
  skill: { label: 'Skill', short: 'SKILL', tone: 'use' },
  tool: { label: 'AI 工具', short: 'TOOL', tone: 'find' },
  note: { label: '工程笔记', short: 'NOTE', tone: 'keep' },
  project: { label: '上线项目', short: 'APP', tone: 'use' },
  news: { label: '实时资讯', short: 'NEWS', tone: 'find' }
};

export function getItemTags(item) {
  if (!item) return [];
  const raw = [
    ...(Array.isArray(item.tags) ? item.tags : []),
    ...(Array.isArray(item.stack) ? item.stack : []),
    item.label,
    item.category,
    item.tier ? `${item.tier}级` : null
  ].filter(Boolean);
  return [...new Set(raw.map(t => String(t).trim()).filter(Boolean))];
}

export function extractTopTags(items, limit = 8) {
  const counts = new Map();
  for (const item of items || []) {
    if (!item || item._kind === 'news') continue;
    const tags = Array.isArray(item.tags) ? item.tags : (Array.isArray(item.stack) ? item.stack : []);
    for (const raw of tags) {
      const tag = String(raw || '').trim();
      if (!tag || tag.length > 22) continue;
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag, count]) => ({ tag, count }));
}

export const WORKBENCH_PAGE_SIZE = 50;

/**
 * Human-readable feed counter for the live index header.
 * Shows both the rendered slice and the real total when more hits exist,
 * so the feed never claims "50 available" while 200+ items match.
 */
export function formatFeedCount({ shown = 0, total = shown, query = '' } = {}) {
  const shownSafe = Math.max(0, Number(shown) || 0);
  const totalSafe = Math.max(shownSafe, Number(total) || 0);
  if (String(query || '').trim()) return `命中 ${totalSafe} 条`;
  return totalSafe > shownSafe
    ? `已显示 ${shownSafe} / ${totalSafe} 条`
    : `${totalSafe} 条可用`;
}

/**
 * Compute per-scope hit counts consistent with filterWorkbenchItems so the
 * scope pills always agree with the live index counter under active tag,
 * search query, and savedOnly filters.
 */
export function computeScopeCounts(items, {
  tag = '',
  query = '',
  savedOnly = false,
  isSavedFn = null,
  searchFn = null
} = {}) {
  const counts = { all: 0, skill: 0, tool: 0, note: 0, project: 0, news: 0, saved: 0 };
  for (const s of WORKBENCH_SCOPES) {
    counts[s.id] = filterWorkbenchItems(items, {
      scope: s.id,
      tag,
      query,
      savedOnly,
      isSavedFn,
      searchFn,
      limit: Number.MAX_SAFE_INTEGER
    }).length;
  }
  if (typeof isSavedFn === 'function') {
    counts.saved = filterWorkbenchItems(items, {
      scope: 'all',
      tag,
      query,
      savedOnly: true,
      isSavedFn,
      searchFn,
      limit: Number.MAX_SAFE_INTEGER
    }).length;
  }
  return counts;
}

/**
 * Build removable active-filter chips for the workbench live index header.
 */
export function buildActiveFilterChips({ scope = 'all', tag = '', query = '', savedOnly = false } = {}) {
  const chips = [];
  if (scope && scope !== 'all') {
    const scopeMeta = WORKBENCH_SCOPES.find(s => s.id === scope);
    const scopeLabel = scopeMeta ? scopeMeta.label : scope;
    chips.push({
      kind: 'scope',
      label: `分类 · ${scopeLabel}`,
      ariaLabel: `移除分类筛选：${scopeLabel}`
    });
  }
  if (savedOnly) {
    chips.push({
      kind: 'savedOnly',
      label: '★ 仅收藏',
      ariaLabel: '取消仅看收藏'
    });
  }
  const cleanTag = String(tag || '').trim();
  if (cleanTag) {
    chips.push({
      kind: 'tag',
      label: `#${cleanTag}`,
      ariaLabel: `移除标签筛选：${cleanTag}`
    });
  }
  const cleanQuery = String(query || '').trim();
  if (cleanQuery) {
    chips.push({
      kind: 'query',
      label: `搜索 · ${cleanQuery}`,
      ariaLabel: `清空搜索词：${cleanQuery}`
    });
  }
  return chips;
}

export const WORKBENCH_SORT_MODES = [
  { id: 'relevance', label: '相关度' },
  { id: 'newest', label: '最新' },
  { id: 'title', label: '标题' }
];

export const WORKBENCH_TABS = ['inspect', 'prompt', 'rag'];

export const WORKBENCH_URL_KEYS = {
  query: 'wbq',
  scope: 'wbs',
  tag: 'wbt',
  savedOnly: 'wbf',
  sort: 'wbo',
  selected: 'wbk',
  tab: 'wbtab'
};

/**
 * Best-effort timestamp for an item. News articles carry ISO `time`;
 * curated knowledge entries usually have none (returns 0 and keeps order).
 */
export function itemTimestamp(item) {
  if (!item) return 0;
  const raw = item.time || item.publishedAt || item.pubDate || item.date || item.updatedAt || item.createdAt || '';
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Sort workbench hits without mutating the input.
 *   relevance → keep search/score order
 *   newest    → dated entries first (newest → oldest), undated keep original order
 *   title     → locale-aware alphabetical order
 * Ties always fall back to the original index so rendering stays deterministic.
 */
export function sortWorkbenchHits(hits, mode = 'relevance') {
  const list = Array.isArray(hits) ? hits.slice() : [];
  if (mode === 'newest') {
    return list
      .map((hit, idx) => ({ hit, idx, ts: itemTimestamp(hit?.item) }))
      .sort((a, b) => (b.ts - a.ts) || (a.idx - b.idx))
      .map(entry => entry.hit);
  }
  if (mode === 'title') {
    return list
      .map((hit, idx) => ({ hit, idx, title: String(hit?.item?.title || '') }))
      .sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN') || (a.idx - b.idx))
      .map(entry => entry.hit);
  }
  return list;
}

export function normalizeWorkbenchSort(sort) {
  return WORKBENCH_SORT_MODES.some(m => m.id === sort) ? sort : 'relevance';
}

export function normalizeWorkbenchScope(scope) {
  return WORKBENCH_SCOPES.some(s => s.id === scope) ? scope : 'all';
}

export function normalizeWorkbenchTab(tab) {
  return WORKBENCH_TABS.includes(tab) ? tab : 'inspect';
}

/**
 * Encode the workbench view state into shareable query parameters.
 * Defaults are omitted so clean URLs stay clean.
 */
export function serializeWorkbenchState(state = {}) {
  const params = new URLSearchParams();
  const scope = normalizeWorkbenchScope(state.scope);
  const sort = normalizeWorkbenchSort(state.sort);
  const tab = normalizeWorkbenchTab(state.tab);
  if (scope !== 'all') params.set(WORKBENCH_URL_KEYS.scope, scope);
  if (state.tag) params.set(WORKBENCH_URL_KEYS.tag, String(state.tag));
  if (state.savedOnly) params.set(WORKBENCH_URL_KEYS.savedOnly, '1');
  if (sort !== 'relevance') params.set(WORKBENCH_URL_KEYS.sort, sort);
  const query = String(state.query || '').trim();
  if (query) params.set(WORKBENCH_URL_KEYS.query, query);
  if (state.selectedKey) params.set(WORKBENCH_URL_KEYS.selected, String(state.selectedKey));
  if (tab !== 'inspect') params.set(WORKBENCH_URL_KEYS.tab, tab);
  return params.toString();
}

/**
 * Decode query parameters back into a safe workbench view state.
 * Unknown scopes/sorts/tabs fall back to defaults instead of breaking the UI.
 */
export function parseWorkbenchState(search = '') {
  const params = new URLSearchParams(String(search || ''));
  return {
    scope: normalizeWorkbenchScope(params.get(WORKBENCH_URL_KEYS.scope) || 'all'),
    tag: params.get(WORKBENCH_URL_KEYS.tag) || '',
    savedOnly: params.get(WORKBENCH_URL_KEYS.savedOnly) === '1',
    sort: normalizeWorkbenchSort(params.get(WORKBENCH_URL_KEYS.sort) || 'relevance'),
    query: params.get(WORKBENCH_URL_KEYS.query) || '',
    selectedKey: params.get(WORKBENCH_URL_KEYS.selected) || '',
    tab: normalizeWorkbenchTab(params.get(WORKBENCH_URL_KEYS.tab) || 'inspect')
  };
}

/**
 * Merge workbench view params into an absolute URL while preserving the hash
 * route and any unrelated query parameters.
 */
export function mergeWorkbenchUrl(href, state = {}) {
  const url = new URL(String(href));
  Object.values(WORKBENCH_URL_KEYS).forEach((key) => url.searchParams.delete(key));
  const next = new URLSearchParams(serializeWorkbenchState(state));
  next.forEach((value, key) => url.searchParams.set(key, value));
  return url.toString();
}

export function filterWorkbenchItems(items, { scope = 'all', tag = '', query = '', savedOnly = false, isSavedFn = null, searchFn = null, limit = 40 } = {}) {
  const list = Array.isArray(items) ? items : [];
  let scoped = list.filter((item) => {
    if (!item) return false;
    if (savedOnly && typeof isSavedFn === 'function' && !isSavedFn(item._key)) return false;
    if (scope === 'all') return item._kind !== 'news' || Boolean(query.trim()) || savedOnly;
    return item._kind === scope;
  });

  if (tag) {
    const tLow = tag.toLowerCase();
    scoped = scoped.filter((item) =>
      getItemTags(item).some(t => t.toLowerCase() === tLow)
    );
  }

  const trimmed = String(query || '').trim();
  if (trimmed) {
    if (typeof searchFn === 'function') {
      return searchFn(scoped, trimmed, { limit }).map((hit) => ({
        item: hit.item,
        score: hit.score,
        snippet: hit.snippet || '',
        terms: hit.terms || []
      }));
    }
    const qLow = trimmed.toLowerCase();
    return scoped
      .filter((item) => {
        const hay = `${item.title || ''} ${item.desc || ''} ${item.summary || ''} ${item.content || ''} ${getItemTags(item).join(' ')}`.toLowerCase();
        return hay.includes(qLow);
      })
      .slice(0, limit)
      .map((item) => ({ item, score: 1, snippet: '', terms: [trimmed] }));
  }

  return scoped.slice(0, limit).map((item) => ({ item, score: 0, snippet: '', terms: [] }));
}

export function extractWikiLinks(content) {
  const links = [];
  const text = String(content || '');
  const re = /\[\[([^\]]+)\]\]/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const title = m[1].trim();
    if (title && !links.includes(title)) links.push(title);
  }
  return links;
}

export function findRelatedItems(target, allItems, limit = 5) {
  if (!target || !Array.isArray(allItems)) return [];
  const wikiLinks = extractWikiLinks(target.content || target.full_content || '');
  const wikiSet = new Set(wikiLinks.map(w => w.toLowerCase()));
  const targetTitleLow = String(target.title || '').toLowerCase();
  const targetTags = new Set(getItemTags(target).map(t => t.toLowerCase()));

  const scored = [];
  for (const candidate of allItems) {
    if (!candidate || candidate._key === target._key) continue;
    let score = 0;
    const reasons = [];

    const candTitleLow = String(candidate.title || '').toLowerCase();
    if (wikiSet.has(candTitleLow)) {
      score += 50;
      reasons.push('双链引用');
    }

    const candLinks = extractWikiLinks(candidate.content || candidate.full_content || '');
    if (targetTitleLow && candLinks.some(l => l.toLowerCase() === targetTitleLow)) {
      score += 40;
      reasons.push('反向双链');
    }

    const sharedTags = getItemTags(candidate).filter(t => targetTags.has(t.toLowerCase()));
    if (sharedTags.length > 0) {
      score += Math.min(30, sharedTags.length * 10);
      reasons.push(`同标签 · ${sharedTags[0]}`);
    }

    if (candidate._kind === target._kind && candidate.label && candidate.label === target.label) {
      score += 8;
      if (!reasons.length) reasons.push(`同分类 · ${candidate.label}`);
    }

    if (score > 0) {
      scored.push({
        item: candidate,
        score,
        reason: reasons[0] || '关联条目'
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function extractSkillPrompts(item) {
  if (!item) return [];
  const content = String(item.content || '');
  const prompts = [];
  const fenceRe = /```(?:prompt|text|markdown|md)?\r?\n([\s\S]*?)```/g;
  let m;
  let idx = 0;
  while ((m = fenceRe.exec(content)) !== null) {
    const body = m[1].trim();
    if (body.length < 24) continue;
    // Convert [placeholder] style hints into {{placeholder}} so users can live-fill them
    const normalized = body.replace(/\[([^\]\n]{1,18})\]/g, (_, inner) => {
      if (/^(x| |http|https|\d+)$/i.test(inner.trim())) return `[${inner}]`;
      return `{{${inner.trim()}}}`;
    });
    idx += 1;
    prompts.push({
      id: `item-prompt-${item.id || 'x'}-${idx}`,
      category: `FROM ${String(item.label || 'SKILL').toUpperCase()}`,
      title: `${item.title} · 速用片段 #${idx}`,
      defaults: {},
      body: normalized,
      _fromItem: item._key
    });
  }
  return prompts;
}

export const CONSTELLATION_MAX_NODES = 5;

/**
 * Map a relation reason to a visual tone used by the constellation lines/nodes.
 *   link  → [[wiki-links]] / backlinks (solid accent line)
 *   tag   → shared tag (dashed line)
 *   kind  → same kind / fallback (dotted neutral line)
 */
export function relationTone(reason = '') {
  const text = String(reason || '');
  if (text.includes('双链')) return 'link';
  if (text.includes('同标签')) return 'tag';
  return 'kind';
}

/**
 * Deterministic radial layout for the inspector's relation constellation.
 * Satellites sit on an ellipse around the selected item; one satellite sits
 * on the right, two sit left/right, and three or more fan out from the top.
 */
export function computeConstellationLayout(related, {
  width = 520,
  height = 210,
  rx = 178,
  ry = 58,
  max = CONSTELLATION_MAX_NODES
} = {}) {
  const list = (Array.isArray(related) ? related : [])
    .filter(entry => entry && entry.item && entry.item._key)
    .slice(0, Math.max(0, max));
  const cx = width / 2;
  const cy = height / 2;
  const count = list.length;

  const nodes = list.map((entry, index) => {
    let angle;
    if (count === 1) angle = 0;
    else if (count === 2) angle = index === 0 ? 0 : Math.PI;
    else angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return {
      item: entry.item,
      reason: entry.reason || '关联条目',
      score: entry.score ?? 0,
      tone: relationTone(entry.reason),
      x: Number((cx + rx * Math.cos(angle)).toFixed(2)),
      y: Number((cy + ry * Math.sin(angle)).toFixed(2)),
      angle
    };
  });

  return {
    width,
    height,
    rx,
    ry,
    center: { x: cx, y: cy },
    nodes
  };
}

export function formatConstellationReadout(node) {
  if (!node || !node.item) return null;
  const meta = KIND_META[node.item._kind] || KIND_META.note;
  return {
    key: node.item._key,
    title: String(node.item.title || '未命名'),
    reason: String(node.reason || '关联条目'),
    kindShort: meta.short,
    kindTone: meta.tone,
    relationTone: node.tone || relationTone(node.reason)
  };
}

export function stepSelectionKey(hits, currentKey, delta = 1) {
  const list = Array.isArray(hits) ? hits : [];
  if (!list.length) return null;
  const step = delta >= 0 ? 1 : -1;
  const idx = list.findIndex((entry) => entry?.item?._key === currentKey);
  if (idx === -1) {
    return (step > 0 ? list[0] : list[list.length - 1])?.item?._key || null;
  }
  const nextIdx = (idx + step + list.length) % list.length;
  return list[nextIdx]?.item?._key || null;
}

export const FEED_NAV_PAGE = 5;

/**
 * Resolve keyboard navigation inside the live index feed.
 *   ArrowUp/ArrowDown → wrap around (same as stepSelectionKey)
 *   Home / End        → first / last rendered item
 *   PageUp/PageDown   → jump by `pageSize` items, clamped to the list bounds
 * Returns the target item key, or null when the key is not a feed navigation key.
 */
export function resolveFeedNavigation(hits, currentKey, key, { pageSize = FEED_NAV_PAGE } = {}) {
  const list = Array.isArray(hits) ? hits : [];
  if (!list.length) return null;
  const keyName = String(key || '');
  if (keyName === 'ArrowDown') return stepSelectionKey(list, currentKey, 1);
  if (keyName === 'ArrowUp') return stepSelectionKey(list, currentKey, -1);
  const last = list.length - 1;
  const idx = list.findIndex((entry) => entry?.item?._key === currentKey);
  const clamp = (n) => Math.max(0, Math.min(last, n));
  if (keyName === 'Home') return list[0]?.item?._key || null;
  if (keyName === 'End') return list[last]?.item?._key || null;
  if (keyName === 'PageDown') return list[clamp((idx === -1 ? 0 : idx) + Math.max(1, pageSize))]?.item?._key || null;
  if (keyName === 'PageUp') return list[clamp((idx === -1 ? 0 : idx) - Math.max(1, pageSize))]?.item?._key || null;
  return null;
}

export const SEARCH_HISTORY_MAX = 8;
export const SEARCH_DEBOUNCE_MS = 120;

/**
 * Clean and cap a list of recent search queries (trimmed, collapsed spaces,
 * case-insensitive dedupe, newest first).
 */
export function normalizeSearchHistory(list, max = SEARCH_HISTORY_MAX) {
  const limit = Math.max(1, Number(max) || SEARCH_HISTORY_MAX);
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const q = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!q) continue;
    const k = q.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(q);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Record a committed search query as the newest history entry.
 * Typing refinements coalesce with the newest entry while it is still a prefix
 * ("Clau" → "Claude" → "Claude Code" leaves a single entry); re-running an older
 * query moves it back to the front.
 */
export function pushSearchHistory(history, query, max = SEARCH_HISTORY_MAX) {
  const limit = Math.max(1, Number(max) || SEARCH_HISTORY_MAX);
  const q = String(query == null ? '' : query).replace(/\s+/g, ' ').trim();
  const list = normalizeSearchHistory(history, limit);
  if (!q) return list;
  const k = q.toLowerCase();
  const newest = list[0];
  if (newest && newest.toLowerCase() !== k && k.startsWith(newest.toLowerCase())) {
    list.shift();
  } else {
    const idx = list.findIndex(x => x.toLowerCase() === k);
    if (idx !== -1) list.splice(idx, 1);
  }
  list.unshift(q);
  return list.slice(0, limit);
}

/** Remove one query from history (case-insensitive). */
export function removeSearchHistory(history, query) {
  const k = String(query == null ? '' : query).trim().toLowerCase();
  if (!k) return normalizeSearchHistory(history);
  return normalizeSearchHistory(history).filter(x => x.toLowerCase() !== k);
}

/** Parse persisted history defensively: bad JSON or non-arrays yield []. */
export function parseSearchHistory(raw, max = SEARCH_HISTORY_MAX) {
  if (Array.isArray(raw)) return normalizeSearchHistory(raw, max);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    return normalizeSearchHistory(JSON.parse(raw), max);
  } catch {
    return [];
  }
}

export function serializeSearchHistory(list, max = SEARCH_HISTORY_MAX) {
  return JSON.stringify(normalizeSearchHistory(list, max));
}

export function pushTrail(trail, item, max = 5) {
  if (!item || !item._key) return Array.isArray(trail) ? trail : [];
  const prev = Array.isArray(trail) ? trail : [];
  const next = [
    ...prev.filter(entry => entry.key !== item._key),
    { key: item._key, title: item.title || '未命名', kind: item._kind || 'note' }
  ];
  return next.slice(-max);
}

export function computeWorkbenchHealth({ knowledgeLoaded = false, knowledgeError = false, newsLoaded = false, counts = {} } = {}) {
  const totalKnowledge = (counts.skills || 0) + (counts.tools || 0) + (counts.notes || 0) + (counts.projects || 0);
  if (knowledgeError) {
    return {
      tone: 'error',
      text: '本地知识库加载异常，可点击重试'
    };
  }
  if (!knowledgeLoaded) {
    return {
      tone: 'loading',
      text: '正在加载本地知识库与实时索引…'
    };
  }
  if (!newsLoaded) {
    return {
      tone: 'ready',
      text: `工作台就绪 · ${totalKnowledge} 条知识已索引 · 资讯同步中`
    };
  }
  return {
    tone: 'ready',
    text: `工作台就绪 · ${totalKnowledge} 条知识 + ${counts.news || 0} 条实时资讯`
  };
}
