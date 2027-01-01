import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchItems } from '../js/search.js';
import {
  WORKBENCH_SCOPES,
  extractTopTags,
  filterWorkbenchItems,
  extractWikiLinks,
  findRelatedItems,
  extractSkillPrompts,
  computeConstellationLayout,
  formatConstellationReadout,
  stepSelectionKey,
  relationTone,
  CONSTELLATION_MAX_NODES,
  pushTrail,
  computeWorkbenchHealth,
  WORKBENCH_PAGE_SIZE,
  formatFeedCount,
  computeScopeCounts,
  buildActiveFilterChips,
  WORKBENCH_SORT_MODES,
  sortWorkbenchHits,
  serializeWorkbenchState,
  parseWorkbenchState,
  mergeWorkbenchUrl,
  itemTimestamp,
  resolveFeedNavigation,
  FEED_NAV_PAGE,
  SEARCH_HISTORY_MAX,
  SEARCH_DEBOUNCE_MS,
  normalizeSearchHistory,
  pushSearchHistory,
  removeSearchHistory,
  parseSearchHistory,
  serializeSearchHistory
} from '../js/workbench-model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const SAMPLE_ITEMS = [
  {
    _key: 'skill:vibe-web',
    _kind: 'skill',
    id: 'vibe-web',
    label: 'Vibe Web Design',
    title: 'Vibe 网站设计生产线',
    desc: '审美参考 → 骨架 → 迭代',
    tags: ['VibeCoding', 'Claude Code', 'CSS'],
    content: '参考 [[前端性能与 60fps 交互体检工作流]]。\n```prompt\nAesthetic: [一句话方向].\nAvoid: [反模式].\n```'
  },
  {
    _key: 'skill:perf',
    _kind: 'skill',
    id: 'perf',
    label: 'Performance',
    title: '前端性能与 60fps 交互体检工作流',
    desc: '首屏体积与 GPU 合成层动画',
    tags: ['Performance', 'CSS', 'PWA'],
    content: '结合 [[Vibe 网站设计生产线]] 做上线前体检。'
  },
  {
    _key: 'tool:cursor',
    _kind: 'tool',
    id: 'cursor',
    label: 'AI IDE',
    tier: 'S',
    title: 'Cursor',
    desc: '高频 AI 编程编辑器',
    tags: ['Claude Code', 'IDE']
  },
  {
    _key: 'news:1',
    _kind: 'news',
    id: 'n1',
    category: 'AI',
    title: 'Cloudflare Workers 推出新 AI 路由',
    summary: '更低延迟的边缘推理网关'
  }
];

test('workbench scopes and top tag extraction exclude news noise and rank by frequency', () => {
  assert.ok(WORKBENCH_SCOPES.some(s => s.id === 'all'));
  assert.ok(WORKBENCH_SCOPES.some(s => s.id === 'skill'));
  const tags = extractTopTags(SAMPLE_ITEMS, 5);
  assert.equal(tags[0].tag, 'Claude Code');
  assert.equal(tags[0].count, 2);
  assert.equal(tags[1].tag, 'CSS');
  assert.equal(tags[1].count, 2);
});

test('filterWorkbenchItems scopes cleanly, supports tag filter and live search across news', () => {
  // Default 'all' without query focuses on curated knowledge (excludes bulk news)
  const defaultAll = filterWorkbenchItems(SAMPLE_ITEMS, { scope: 'all', searchFn: searchItems });
  assert.equal(defaultAll.length, 3);
  assert.ok(defaultAll.every(h => h.item._kind !== 'news'));

  // With query, 'all' includes matching news too
  const queryHit = filterWorkbenchItems(SAMPLE_ITEMS, { scope: 'all', query: 'Cloudflare', searchFn: searchItems });
  assert.equal(queryHit.length, 1);
  assert.equal(queryHit[0].item._key, 'news:1');

  // Tag filter narrows to items carrying that tag
  const cssHits = filterWorkbenchItems(SAMPLE_ITEMS, { scope: 'all', tag: 'CSS', searchFn: searchItems });
  assert.equal(cssHits.length, 2);

  // Specific scope
  const newsOnly = filterWorkbenchItems(SAMPLE_ITEMS, { scope: 'news', searchFn: searchItems });
  assert.equal(newsOnly.length, 1);
});

test('findRelatedItems prioritizes [[wiki-links]], backlinks, and shared tags', () => {
  assert.deepEqual(extractWikiLinks(SAMPLE_ITEMS[0].content), ['前端性能与 60fps 交互体检工作流']);
  const rel = findRelatedItems(SAMPLE_ITEMS[0], SAMPLE_ITEMS, 4);
  assert.ok(rel.length >= 2);
  assert.equal(rel[0].item._key, 'skill:perf');
  assert.equal(rel[0].reason, '双链引用');
  assert.equal(rel[1].item._key, 'tool:cursor');
  assert.ok(rel[1].reason.includes('Claude Code'));
});

test('extractSkillPrompts converts bracket placeholders into live {{variables}}', () => {
  const prompts = extractSkillPrompts(SAMPLE_ITEMS[0]);
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].body.includes('{{一句话方向}}'));
  assert.ok(prompts[0].body.includes('{{反模式}}'));
});

test('pushTrail deduplicates and caps exploration breadcrumbs; health summary reflects state', () => {
  let trail = [];
  trail = pushTrail(trail, SAMPLE_ITEMS[0], 3);
  trail = pushTrail(trail, SAMPLE_ITEMS[1], 3);
  trail = pushTrail(trail, SAMPLE_ITEMS[2], 3);
  trail = pushTrail(trail, SAMPLE_ITEMS[0], 3);
  assert.deepEqual(trail.map(x => x.key), ['skill:perf', 'tool:cursor', 'skill:vibe-web']);

  assert.equal(computeWorkbenchHealth({ knowledgeError: true }).tone, 'error');
  assert.equal(computeWorkbenchHealth({ knowledgeLoaded: false }).tone, 'loading');
  assert.equal(
    computeWorkbenchHealth({ knowledgeLoaded: true, newsLoaded: true, counts: { skills: 7, tools: 9, notes: 10, projects: 4, news: 80 } }).text,
    '工作台就绪 · 30 条知识 + 80 条实时资讯'
  );
});

test('relationTone maps relation reasons to visual tones', () => {
  assert.equal(relationTone('双链引用'), 'link');
  assert.equal(relationTone('反向双链'), 'link');
  assert.equal(relationTone('同标签 · CSS'), 'tag');
  assert.equal(relationTone('同分类 · AI IDE'), 'kind');
  assert.equal(relationTone(''), 'kind');
});

test('computeConstellationLayout lays satellites on an ellipse within bounds and caps nodes', () => {
  const related = [
    { item: SAMPLE_ITEMS[1], reason: '双链引用', score: 50 },
    { item: SAMPLE_ITEMS[2], reason: '同标签 · Claude Code', score: 10 },
    { item: SAMPLE_ITEMS[3], reason: '关联条目', score: 1 }
  ];
  const layout = computeConstellationLayout(related);
  assert.equal(layout.width, 520);
  assert.equal(layout.height, 210);
  assert.deepEqual(layout.center, { x: 260, y: 105 });
  assert.equal(layout.nodes.length, 3);
  assert.deepEqual(layout.nodes.map(n => n.tone), ['link', 'tag', 'kind']);
  // First satellite fans out from the top, all stay inside the canvas
  assert.ok(Math.abs(layout.nodes[0].x - layout.center.x) < 0.01);
  assert.ok(layout.nodes[0].y < layout.center.y);
  for (const node of layout.nodes) {
    assert.ok(node.x >= 0 && node.x <= layout.width);
    assert.ok(node.y >= 0 && node.y <= layout.height);
    assert.ok(node.item._key);
  }
  // One satellite sits to the right; two sit left/right
  const single = computeConstellationLayout([related[0]]);
  assert.equal(single.nodes[0].x, layout.center.x + layout.rx);
  assert.equal(single.nodes[0].y, layout.center.y);
  const pair = computeConstellationLayout([related[0], related[1]]);
  assert.ok(pair.nodes[0].x > layout.center.x && pair.nodes[1].x < layout.center.x);
  // More than the max are capped
  const many = computeConstellationLayout(Array.from({ length: 8 }, (_, i) => ({
    item: { _key: `k${i}`, title: `T${i}` },
    reason: '同标签'
  })));
  assert.equal(many.nodes.length, CONSTELLATION_MAX_NODES);
  // Empty / malformed input is safe
  assert.equal(computeConstellationLayout(null).nodes.length, 0);
  assert.equal(computeConstellationLayout([null, { reason: 'x' }]).nodes.length, 0);
});

test('constellation readout formats full titles, stepSelectionKey wraps feed navigation, and savedOnly filters bookmarks', () => {
  const layout = computeConstellationLayout([
    { item: SAMPLE_ITEMS[1], reason: '双链引用', score: 50 }
  ]);
  const readout = formatConstellationReadout(layout.nodes[0]);
  assert.equal(readout.title, '前端性能与 60fps 交互体检工作流');
  assert.equal(readout.reason, '双链引用');
  assert.equal(readout.kindShort, 'SKILL');
  assert.equal(readout.relationTone, 'link');
  assert.equal(formatConstellationReadout(null), null);

  const hits = filterWorkbenchItems(SAMPLE_ITEMS, { scope: 'all', searchFn: searchItems });
  assert.equal(stepSelectionKey(hits, null, 1), hits[0].item._key);
  assert.equal(stepSelectionKey(hits, null, -1), hits[hits.length - 1].item._key);
  assert.equal(stepSelectionKey(hits, hits[0].item._key, 1), hits[1].item._key);
  assert.equal(stepSelectionKey(hits, hits[0].item._key, -1), hits[hits.length - 1].item._key);
  assert.equal(stepSelectionKey(hits, hits[hits.length - 1].item._key, 1), hits[0].item._key);
  assert.equal(stepSelectionKey([], 'skill:vibe-web', 1), null);

  const savedSet = new Set(['tool:cursor', 'news:1']);
  const savedHits = filterWorkbenchItems(SAMPLE_ITEMS, {
    scope: 'all',
    savedOnly: true,
    isSavedFn: k => savedSet.has(k),
    searchFn: searchItems
  });
  assert.deepEqual(savedHits.map(h => h.item._key), ['tool:cursor', 'news:1']);
});

test('inspector wires interactive relation constellation with accessible nodes and reduced-motion CSS', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  assert.ok(js.includes('renderConstellation'));
  assert.ok(js.includes('wb-constellation'));
  assert.ok(js.includes('wb-constellation-readout'));
  assert.ok(js.includes('setConstellationFocus'));
  assert.ok(js.includes('data-wb-saved-only'));
  assert.ok(js.includes('stepFeedSelection'));
  assert.ok(js.includes('data-wb-select="${escapeHtml(n.item._key)}"'));
  assert.ok(js.includes('aria-label="关联条目：'));
  assert.ok(css.includes('.wb-constellation'));
  assert.ok(css.includes('.wb-constellation-readout'));
  assert.ok(css.includes('.wb-saved-pill'));
  assert.ok(css.includes('.wb-cnode-sat'));
  assert.ok(css.includes('@keyframes wb-cnode-pop'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.match(css, /\.wb-cnode-label\s*\{[^}]*text-overflow:\s*ellipsis/s);
});

test('formatFeedCount reports true totals and filterWorkbenchItems paginates via limit', () => {
  assert.equal(WORKBENCH_PAGE_SIZE, 50);
  assert.equal(formatFeedCount({ shown: 50, total: 50, query: '' }), '50 条可用');
  assert.equal(formatFeedCount({ shown: 50, total: 213, query: '' }), '已显示 50 / 213 条');
  assert.equal(formatFeedCount({ shown: 12, total: 12, query: 'css' }), '命中 12 条');
  assert.equal(formatFeedCount({ shown: 12, total: 87, query: 'css' }), '命中 87 条');
  assert.equal(formatFeedCount({}), '0 条可用');

  const many = Array.from({ length: 130 }, (_, i) => ({
    _key: `note:n-${i}`,
    _kind: 'note',
    title: `笔记 ${i}`,
    desc: '批量分页测试',
    tags: ['批量'],
    content: `正文 ${i}`
  }));
  const page1 = filterWorkbenchItems(many, { scope: 'all', limit: WORKBENCH_PAGE_SIZE });
  const all = filterWorkbenchItems(many, { scope: 'all', limit: Number.MAX_SAFE_INTEGER });
  assert.equal(page1.length, 50);
  assert.equal(all.length, 130);
  assert.equal(new Set([...page1, ...all.slice(50)].map(h => h.item._key)).size, 130);
});

test('computeScopeCounts matches filterWorkbenchItems across tag, query, and savedOnly', () => {
  const savedSet = new Set(['tool:cursor', 'news:1']);
  const isSavedFn = k => savedSet.has(k);

  const globalCounts = computeScopeCounts(SAMPLE_ITEMS, { isSavedFn, searchFn: searchItems });
  assert.equal(globalCounts.all, 3);
  assert.equal(globalCounts.skill, 2);
  assert.equal(globalCounts.tool, 1);
  assert.equal(globalCounts.news, 1);
  assert.equal(globalCounts.saved, 2);

  const savedCounts = computeScopeCounts(SAMPLE_ITEMS, { savedOnly: true, isSavedFn, searchFn: searchItems });
  assert.equal(savedCounts.all, 2);
  assert.equal(savedCounts.skill, 0);
  assert.equal(savedCounts.tool, 1);
  assert.equal(savedCounts.news, 1);
  assert.equal(savedCounts.saved, 2);

  const tagCounts = computeScopeCounts(SAMPLE_ITEMS, { tag: 'CSS', isSavedFn, searchFn: searchItems });
  assert.equal(tagCounts.all, 2);
  assert.equal(tagCounts.skill, 2);
  assert.equal(tagCounts.tool, 0);
  assert.equal(tagCounts.saved, 0);

  const queryCounts = computeScopeCounts(SAMPLE_ITEMS, { query: 'Cloudflare', isSavedFn, searchFn: searchItems });
  assert.equal(queryCounts.all, 1);
  assert.equal(queryCounts.news, 1);
  assert.equal(queryCounts.skill, 0);
  assert.equal(queryCounts.saved, 1);
});

test('buildActiveFilterChips reflects active scope, savedOnly, tag, and trimmed query', () => {
  assert.deepEqual(buildActiveFilterChips({}), []);
  assert.deepEqual(buildActiveFilterChips({ scope: 'all', tag: '', query: '   ', savedOnly: false }), []);

  const chips = buildActiveFilterChips({ scope: 'tool', tag: 'CSS', query: '  cursor  ', savedOnly: true });
  assert.deepEqual(chips.map(c => c.kind), ['scope', 'savedOnly', 'tag', 'query']);
  assert.equal(chips[0].label, '分类 · 工具');
  assert.equal(chips[1].label, '★ 仅收藏');
  assert.equal(chips[2].label, '#CSS');
  assert.equal(chips[3].label, '搜索 · cursor');
});

test('index.html, workbench.css, and sw.js wire the live workbench cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  for (const id of [
    'wb-search-input',
    'wb-scope-bar',
    'wb-tag-bar',
    'wb-active-filters',
    'wb-feed-list',
    'wb-panel-inspect',
    'wb-panel-prompt',
    'wb-panel-rag',
    'topbar-theme-btn'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing workbench DOM #${id}`);
  }
  assert.ok(html.includes('id="wb-feed-count" aria-live="polite"'));
  assert.ok(html.includes('workbench.css'));
  assert.ok(!html.includes('overview-anchor-bar'), 'Redundant overview-anchor-bar should be removed');
  assert.ok(css.includes('@media (max-width: 960px)'));
  assert.ok(css.includes('@media (max-width: 560px)'));
  assert.match(css, /\.wb-inspector-tabs\s*\{[^}]*overflow-x:\s*auto/s, 'Inspector tabs should horizontally scroll when narrow');
  assert.match(css, /\.wb-tab-btn\s*\{[^}]*white-space:\s*nowrap/s, 'Inspector tab buttons must never wrap text');
  assert.ok(sw.includes('./workbench.css'));
  assert.ok(sw.includes('./js/workbench.js'));
  assert.ok(sw.includes('./js/workbench-model.js'));

  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  assert.ok(js.includes('formatFeedCount'));
  assert.ok(js.includes('computeScopeCounts'));
  assert.ok(js.includes('buildActiveFilterChips'));
  assert.ok(js.includes('data-wb-clear-filter'));
  assert.ok(js.includes('data-wb-load-more'));
  assert.ok(js.includes('WORKBENCH_PAGE_SIZE'));
  assert.ok(css.includes('.wb-load-more'));
  assert.ok(css.includes('.wb-feed-more'));
  assert.ok(css.includes('.wb-active-filters'));
  assert.ok(css.includes('.wb-scope-pill.is-zero'));
  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));
  // v30 layout polish hooks: single-row command strip, counted scope tabs, grouped topbar actions
  assert.ok(html.includes('class="wb-command-strip"'));
  assert.ok(html.includes('class="wb-search-kbd"'));
  assert.ok(html.includes('class="topbar-icon-group"'));
  assert.ok(css.includes('.wb-command-strip'));
  assert.ok(css.includes('.wb-search-kbd'));
  assert.ok(css.includes('.topbar-icon-group'));
  assert.ok(css.includes('@media (max-width: 1180px)'));
  // subtraction: duplicate metrics row, topbar search button, lab dock and inspector palette link are gone
  assert.ok(!html.includes('wb-command-top'));
  assert.ok(!html.includes('wb-metrics-strip'));
  assert.ok(!html.includes('wb-lab-dock'));
  assert.ok(!html.includes('wb-dock-shortcuts'));
  assert.ok(!html.includes('id="cmd-trigger"'));
  assert.ok(!html.includes('data-wb-goto="palette"'));
  assert.ok(html.includes('id="hero-sync-status" class="sr-only"') || html.includes('class="sr-only" id="hero-sync-status"'));
});

test('v31 reader comfort hooks: progress rail, font scale, mobile reader scroll, search follow', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');

  assert.ok(html.includes('id="wb-read-progress"'));
  assert.ok(html.includes('id="wb-read-progress-fill"'));
  assert.ok(css.includes('.wb-read-progress'));
  assert.ok(css.includes('--wb-reader-scale'));
  assert.ok(css.includes('calc(24px * var(--wb-reader-scale, 1))'));
  assert.ok(css.includes('.wb-reader-font-btn'));
  assert.ok(css.includes('.wb-font-dots'));
  assert.ok(css.includes('.wb-pipe-seg'));
  assert.ok(css.includes('.wb-scope-bar.has-overflow'));
  assert.ok(js.includes('READER_SCALE_KEY'));
  assert.ok(js.includes('data-wb-font-cycle'));
  assert.ok(js.includes('preferFirstHit'));
  assert.ok(js.includes('scrollReaderIntoView'));
  assert.ok(js.includes('lastRenderedKey !== selectedItem._key'));
  assert.ok(js.includes('flashCopied'));
  assert.ok(js.includes("first._kind === 'news'"));
  // v31 follow-up: downstream token alignment, lab empty states, code copy, focus ring
  assert.ok(css.includes('@keyframes wbPanelIn'));
  assert.ok(css.includes('body .chip.active'));
  assert.ok(css.includes('body .skill-card'));
  assert.ok(css.includes('.wb-code-copy'));
  assert.ok(css.includes('.wb-lab-empty'));
  assert.ok(css.includes('.wb-item:focus-visible'));
  assert.ok(js.includes('enhanceReaderCodeBlocks'));
  assert.ok(js.includes('data-wb-code-copy'));
  assert.ok(js.includes('wb-lab-empty'));
  assert.ok(js.includes('wb-code-wrap'));
});

test('v32 mobile prompt ergonomics, tab keyboard navigation, and focus rings', () => {
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');

  // Mobile prompt toolbar wraps and the select never forces horizontal scroll
  assert.ok(css.includes('/* ===== v32 MOBILE PROMPT / RAG ERGONOMICS + FOCUS RINGS ===== */'));
  assert.match(css, /@media \(max-width: 680px\)\s*\{[\s\S]*?\.wb-prompt-select\s*\{[^}]*flex:\s*1 1 100%/);
  assert.match(css, /\.wb-panel\s*\{\s*overflow-x:\s*hidden;/);
  assert.ok(css.includes('.wb-scope-pill:focus-visible'));
  assert.ok(css.includes('.wb-tab-btn:focus-visible'));
  assert.ok(css.includes('.wb-tag-chip:focus-visible'));

  // Tabs follow the WAI-ARIA arrow-key pattern and reveal the reader on phones
  assert.ok(js.includes("['ArrowLeft', 'ArrowRight', 'Home', 'End']"));
  assert.ok(js.includes('target.focus();'));
  assert.ok(js.includes('setTab(target.getAttribute(\'data-wb-tab\'));'));
  assert.match(js, /function runRagQuery[\s\S]*?setTab\('rag'\);\s*scrollReaderIntoView\(\);/);
  assert.match(js, /const tabBtn = e\.target\.closest\('\[data-wb-tab\]'\);[\s\S]*?setTab\(tabBtn\.getAttribute\('data-wb-tab'\)\);\s*scrollReaderIntoView\(\);/);

  // Reader footer pager: prev/next + mobile back-to-list
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('id="wb-reader-pager"'));
  assert.ok(js.includes('function renderReaderPager'));
  assert.ok(js.includes('data-wb-step='));
  assert.ok(js.includes('data-wb-back-to-list'));
  assert.ok(js.includes('function backToFeed'));
  assert.ok(css.includes('.wb-reader-pager'));
  assert.match(css, /@media \(max-width: 960px\)\s*\{[\s\S]*?\.wb-pager-list\s*\{\s*display:\s*inline-flex;/);

  // Search hit highlight + overlay light-theme tokens
  assert.ok(css.includes('.wb-item .search-hit'));
  assert.ok(css.includes('html[data-theme="light"] .dd-item:hover'));
  assert.ok(css.includes('html[data-theme="light"] .dd-foot-link:hover'));
  assert.match(css, /\.field input,\s*\.field textarea\s*\{\s*color:\s*var\(--text\);/);
  assert.ok(css.includes('.dd-item:focus-visible'));
});

test('v33 reader outline (TOC), unique heading ids, back-to-top, and complete tab ARIA', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // TOC container lives between the article header and the rendered body
  assert.ok(html.includes('id="wb-inspect-toc"'));
  assert.match(
    html,
    /id="wb-inspect-head"><\/div>\s*<nav class="wb-toc" id="wb-inspect-toc" aria-label="本页目录" hidden><\/nav>\s*<div class="wb-reader-notice" id="wb-reader-notice" role="status" hidden><\/div>\s*<div class="wb-inspect-body prose" id="wb-inspect-body"><\/div>/
  );
  // Reader headings use a dedicated id prefix so they never collide with other markdown surfaces
  assert.ok(js.includes("mdToHtml(rawMd, { idPrefix: 'wb-h-' })"));
  assert.ok(js.includes('function renderToc'));
  assert.ok(js.includes('function setTocActive'));
  assert.ok(js.includes('function updateTocActive'));
  assert.ok(js.includes('function jumpToHeading'));
  assert.ok(js.includes('data-wb-toc-target'));
  assert.ok(js.includes('wb-toc-pill'));
  assert.ok(js.includes("setAttribute('aria-current', 'location')"));
  assert.ok(js.includes('updateTocActive();'));
  assert.ok(js.includes('tocJumpLock'));
  assert.ok(css.includes('/* ===== v33 READER OUTLINE (TOC) + BACK-TO-TOP + TAB ARIA ===== */'));
  assert.ok(css.includes('.wb-toc-pill.is-active'));
  assert.ok(css.includes('.wb-toc-label'));
  assert.ok(css.includes('@keyframes wbTocFlash'));
  assert.ok(css.includes('.wb-toc[hidden]'));
  assert.match(css, /\.wb-toc-list\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /@media \(max-width: 960px\)\s*\{[\s\S]*?\.wb-inspect-body h2\[id\][\s\S]*?scroll-margin-top:\s*78px/);

  // Back-to-top in the reader pager + pager focus never yanks the reader back to the bottom
  assert.ok(js.includes('data-wb-scroll-top'));
  assert.ok(css.includes('.wb-pager-top'));
  assert.ok(js.includes(".focus?.({ preventScroll: true })"));
  assert.match(js, /const stepBtn = e\.target\.closest\('\[data-wb-step\]'\);[\s\S]*?preventScroll: true[\s\S]*?scrollReaderIntoView\(\);\s*scheduleReadProgress\(\);/);

  // WAI-ARIA tabs: ids, aria-controls/aria-labelledby, roving tabindex
  for (const tab of ['inspect', 'prompt', 'rag']) {
    assert.ok(html.includes(`id="wb-tab-${tab}"`));
    assert.ok(html.includes(`aria-controls="wb-panel-${tab}"`));
    assert.ok(html.includes(`aria-labelledby="wb-tab-${tab}"`));
  }
  assert.ok(js.includes('btn.tabIndex = match ? 0 : -1;'));

  // Mobile deep-link selection (related cards, RAG citations, wiki links) returns to the reader top
  assert.match(js, /if \(isFeedItem\) \{[\s\S]*?\} else if \(isSingleColumn\(\)\) \{[\s\S]*?scrollReaderIntoView\(\);/);
});

test('v34 sticky reader TOC, mobile header fit, and scroll offsets', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Sticky outline bar: panel top on desktop, live header height on mobile
  assert.ok(css.includes('/* ===== v34 STICKY READER TOC + MOBILE HEADER FIT + SCROLL OFFSETS ===== */'));
  assert.match(css, /\.wb-toc\s*\{[^}]*position:\s*sticky;[^}]*top:\s*calc\(-1 \* var\(--wb-panel-pt,\s*26px\)\);[^}]*background:\s*var\(--reader-bg\);/s);
  assert.match(css, /@media \(max-width: 960px\)\s*\{[\s\S]*?\.wb-shell,\s*\.wb-pane\s*\{\s*overflow:\s*clip;\s*\}/);
  assert.match(css, /\.wb-panel\s*\{\s*overflow-x:\s*clip;\s*overflow-y:\s*visible;\s*\}/);
  assert.match(css, /\.wb-toc\s*\{[^}]*top:\s*var\(--wb-topbar-h,\s*62px\);/);
  assert.match(css, /\.wb-inspector-topbar\s*\{\s*scroll-margin-top:\s*var\(--wb-topbar-h,\s*62px\);\s*\}/);
  assert.match(css, /scroll-margin-top:\s*calc\(var\(--wb-topbar-h,\s*62px\) \+ var\(--wb-toc-h,\s*0px\) \+ 12px\)/);
  assert.match(css, /@media \(max-width: 768px\)\s*\{\s*\.topbar\s*\{\s*height:\s*auto;/);

  // Switching articles resets the outline strip; same-article re-renders keep it
  assert.ok(js.includes('function renderToc({ resetScroll = false } = {})'));
  assert.ok(js.includes('const prevScroll = prevList && !resetScroll ? prevList.scrollLeft : 0;'));
  assert.ok(js.includes('nextList.scrollLeft = prevScroll;'));
  assert.ok(js.includes('renderToc({ resetScroll: lastRenderedKey !== selectedItem._key });'));

  // Desktop jumps scroll only the reader panel; mobile keeps scrollIntoView
  assert.match(js, /if \(!isSingleColumn\(\) && panel\) \{[\s\S]*?panel\.scrollTo\?\.\(\{ top: Math\.max\(0, top\), behavior \}\);/);
  assert.ok(js.includes('const top = panel.scrollTop + (heading.getBoundingClientRect().top - panel.getBoundingClientRect().top) - tocH - 14;'));
  assert.ok(js.includes("heading.scrollIntoView?.({ behavior, block: 'start' });"));

  // Live heights published as CSS variables so offsets never guess
  assert.ok(js.includes('function syncStickyOffsets'));
  assert.ok(js.includes("docEl.style.setProperty('--wb-topbar-h'"));
  assert.ok(js.includes("docEl.style.setProperty('--wb-toc-h'"));
  assert.ok(js.includes('new ResizeObserver(() => syncStickyOffsets())'));
});

test('sortWorkbenchHits supports relevance, newest, and locale title order without mutating input', () => {
  const hits = [
    { item: { _key: 'a', title: 'Beta 笔记', _kind: 'note' } },
    { item: { _key: 'b', title: 'Alpha 工具', _kind: 'tool' } },
    { item: { _key: 'n1', title: '旧闻', _kind: 'news', time: '2026-12-20T08:00:00.000Z' } },
    { item: { _key: 'n2', title: '新闻', _kind: 'news', time: '2026-12-22T09:00:00.000Z' } }
  ];
  assert.deepEqual(WORKBENCH_SORT_MODES.map(m => m.id), ['relevance', 'newest', 'title']);

  const original = hits.map(h => h.item._key);
  assert.deepEqual(sortWorkbenchHits(hits, 'relevance').map(h => h.item._key), original);
  assert.deepEqual(sortWorkbenchHits(hits).map(h => h.item._key), original);

  // Newest: dated entries first (newest → oldest), undated keep original order
  assert.deepEqual(sortWorkbenchHits(hits, 'newest').map(h => h.item._key), ['n2', 'n1', 'a', 'b']);

  // Title: locale-aware order
  const titles = sortWorkbenchHits(hits, 'title').map(h => h.item.title);
  assert.deepEqual([...titles].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')), titles);

  // Malformed inputs stay safe and timestamps tolerate missing/bad dates
  assert.deepEqual(sortWorkbenchHits(null, 'newest'), []);
  assert.equal(itemTimestamp(null), 0);
  assert.equal(itemTimestamp({ time: 'not-a-date' }), 0);
  assert.equal(itemTimestamp({ time: '2026-12-22T09:00:00.000Z' }), Date.parse('2026-12-22T09:00:00.000Z'));
  assert.deepEqual(sortWorkbenchHits(hits, 'title').map(h => h.item._key).length, 4);
});

test('workbench view state round-trips through URL params while preserving hash and unrelated params', () => {
  // Defaults are omitted from the query string
  assert.equal(serializeWorkbenchState({}), '');
  assert.equal(serializeWorkbenchState({ scope: 'all', sort: 'relevance', tab: 'inspect' }), '');

  const state = {
    scope: 'news',
    tag: 'AI',
    savedOnly: true,
    sort: 'newest',
    query: 'Cloudflare Workers',
    selectedKey: 'news:12',
    tab: 'rag'
  };
  const qs = serializeWorkbenchState(state);
  const parsed = parseWorkbenchState(`?${qs}`);
  assert.deepEqual(parsed, state);

  // Unknown values fall back safely instead of breaking the UI
  const bad = parseWorkbenchState('?wbs=evil&wbo=drop&wbtab=nope&wbf=0');
  assert.equal(bad.scope, 'all');
  assert.equal(bad.sort, 'relevance');
  assert.equal(bad.tab, 'inspect');
  assert.equal(bad.savedOnly, false);
  assert.equal(parseWorkbenchState('').scope, 'all');

  // Merge keeps the hash route and unrelated params, replacing only workbench params
  const merged = mergeWorkbenchUrl('https://lucaskevin.eu.cc/?utm=group&wbs=old&wbk=old#/canvas', state);
  const url = new URL(merged);
  assert.equal(url.hash, '#/canvas');
  assert.equal(url.searchParams.get('utm'), 'group');
  assert.equal(url.searchParams.get('wbs'), 'news');
  assert.equal(url.searchParams.get('wbk'), 'news:12');
  assert.equal(url.searchParams.get('wbo'), 'newest');
  assert.equal(url.searchParams.get('wbtab'), 'rag');
  assert.equal(url.searchParams.get('wbf'), '1');

  // Clearing state removes stale workbench params
  const cleared = mergeWorkbenchUrl(merged, {});
  const clearedUrl = new URL(cleared);
  assert.equal(clearedUrl.searchParams.get('wbs'), null);
  assert.equal(clearedUrl.searchParams.get('wbk'), null);
  assert.equal(clearedUrl.searchParams.get('utm'), 'group');
  assert.equal(clearedUrl.hash, '#/canvas');
});

test('workbench wires sort control, copy-link button, and URL sync hooks', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  assert.ok(html.includes('id="wb-sort-select"'));
  assert.ok(html.includes('id="wb-copy-link"'));
  for (const value of ['relevance', 'newest', 'title']) {
    assert.ok(html.includes(`value="${value}"`), `Missing sort option ${value}`);
  }
  assert.ok(js.includes('sortWorkbenchHits'));
  assert.ok(js.includes('parseWorkbenchState'));
  assert.ok(js.includes('mergeWorkbenchUrl'));
  assert.ok(js.includes('syncUrl'));
  assert.ok(js.includes("window.addEventListener('popstate'"));
  assert.ok(js.includes("onCopy(href, '已复制当前视图链接')"));
  assert.ok(css.includes('.wb-sort-select'));
  assert.ok(css.includes('.wb-copy-link'));
  assert.ok(css.includes('.wb-feed-head-tools'));
  // Hash-route updates must keep workbench view params in the query string
  const appJs = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.ok(appJs.includes('`${window.location.search}${targetHash}`'));
});

test('resolveFeedNavigation handles arrows, Home/End, and clamped PageUp/PageDown', () => {
  const hits = Array.from({ length: 12 }, (_, i) => ({ item: { _key: `k${i}`, title: `T${i}` } }));
  assert.equal(FEED_NAV_PAGE, 5);
  assert.equal(resolveFeedNavigation(hits, 'k0', 'ArrowDown'), 'k1');
  assert.equal(resolveFeedNavigation(hits, 'k0', 'ArrowUp'), 'k11');
  assert.equal(resolveFeedNavigation(hits, 'k11', 'ArrowDown'), 'k0');
  assert.equal(resolveFeedNavigation(hits, 'k4', 'Home'), 'k0');
  assert.equal(resolveFeedNavigation(hits, 'k4', 'End'), 'k11');
  assert.equal(resolveFeedNavigation(hits, 'k2', 'PageDown'), 'k7');
  assert.equal(resolveFeedNavigation(hits, 'k10', 'PageDown'), 'k11');
  assert.equal(resolveFeedNavigation(hits, 'k8', 'PageUp'), 'k3');
  assert.equal(resolveFeedNavigation(hits, 'k2', 'PageUp'), 'k0');
  assert.equal(resolveFeedNavigation(hits, null, 'PageDown'), 'k5');
  assert.equal(resolveFeedNavigation(hits, 'missing', 'Home'), 'k0');
  assert.equal(resolveFeedNavigation(hits, 'k2', 'PageDown', { pageSize: 3 }), 'k5');
  assert.equal(resolveFeedNavigation(hits, 'k2', 'a'), null);
  assert.equal(resolveFeedNavigation([], 'k0', 'ArrowDown'), null);
  assert.equal(resolveFeedNavigation(null, 'k0', 'End'), null);
});

test('workbench feed uses roving tabindex, extended keyboard navigation, and focus restoration', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(js.includes('resolveFeedNavigation'));
  assert.ok(js.includes('navigateFeedByKey'));
  assert.ok(js.includes('focusSelectedFeedItem'));
  assert.ok(js.includes("tabindex=\"${tabbable ? '0' : '-1'}\""));
  assert.ok(js.includes('aria-current="true"'));
  for (const key of ['Home', 'End', 'PageDown', 'PageUp']) {
    assert.ok(js.includes(`'${key}'`), `Missing feed key handling for ${key}`);
  }
  assert.ok(js.includes("e.key === 'Escape'"));
  assert.ok(html.includes('aria-keyshortcuts="ArrowUp ArrowDown Home End PageUp PageDown Escape"'));
  // Focus is restored after re-rendering interactive controls
  assert.ok(js.includes("root.querySelector('[data-wb-saved-only]')?.focus?.()"));
  assert.ok(js.includes("root.querySelector(`[data-wb-scope=\"${cssEscape(nextScope)}\"]`)?.focus?.()"));
  assert.ok(js.includes("root.querySelector(`#wb-feed-list [data-wb-bm-key=\"${cssEscape(bmKey)}\"]`)?.focus?.({ preventScroll: true })"));
});

test('search history helpers normalize, coalesce typing prefixes, dedupe, and persist safely', () => {
  assert.equal(SEARCH_HISTORY_MAX, 8);
  assert.equal(SEARCH_DEBOUNCE_MS, 120);

  // Normalization trims, collapses spaces, dedupes case-insensitively and caps length
  assert.deepEqual(normalizeSearchHistory(null), []);
  assert.deepEqual(normalizeSearchHistory(['  AI  ', 'ai', '', 'Claude   Code', 'AI', 'x']), ['AI', 'Claude Code', 'x']);
  assert.deepEqual(normalizeSearchHistory(['a', 'b', 'c'], 2), ['a', 'b']);

  // Pushing trims, moves repeats to the front, and ignores blank queries
  assert.deepEqual(pushSearchHistory([], '  Claude  '), ['Claude']);
  assert.deepEqual(pushSearchHistory(['AI', 'CSS', 'Claude'], 'css'), ['css', 'AI', 'Claude']);
  assert.deepEqual(pushSearchHistory(['AI', 'CSS'], '   '), ['AI', 'CSS']);
  assert.deepEqual(pushSearchHistory(['a', 'b', 'c', 'd'], 'e', 3), ['e', 'a', 'b']);

  // Typing refinements coalesce with the newest entry while it stays a prefix
  let hist = pushSearchHistory([], 'Clau');
  hist = pushSearchHistory(hist, 'Claude');
  hist = pushSearchHistory(hist, 'Claude Code');
  assert.deepEqual(hist, ['Claude Code']);
  // Shorter follow-up is a distinct search and lands in front
  assert.deepEqual(pushSearchHistory(hist, 'Claude'), ['Claude', 'Claude Code']);
  // Unrelated queries simply stack newest-first
  assert.deepEqual(pushSearchHistory(['Claude Code'], 'AI 工具'), ['AI 工具', 'Claude Code']);

  // Removing one entry is case-insensitive and tolerates blanks
  assert.deepEqual(removeSearchHistory(['AI', 'CSS', 'Claude'], 'css'), ['AI', 'Claude']);
  assert.deepEqual(removeSearchHistory(['AI', 'CSS'], ''), ['AI', 'CSS']);
  assert.deepEqual(removeSearchHistory(['AI'], 'missing'), ['AI']);
  assert.deepEqual(removeSearchHistory(null, 'x'), []);

  // Persisted values are parsed defensively
  assert.deepEqual(parseSearchHistory(''), []);
  assert.deepEqual(parseSearchHistory('not json'), []);
  assert.deepEqual(parseSearchHistory('{"a":1}'), []);
  assert.deepEqual(parseSearchHistory('["AI","ai","  CSS "]'), ['AI', 'CSS']);
  assert.deepEqual(parseSearchHistory(['x', 'x', 'y']), ['x', 'y']);
  assert.deepEqual(parseSearchHistory('["a","b","c"]', 2), ['a', 'b']);
  assert.equal(serializeSearchHistory(null), '[]');
  assert.deepEqual(parseSearchHistory(serializeSearchHistory(['AI', 'Claude Code', 'ai'])), ['AI', 'Claude Code']);
});

test('workbench wires debounced search, recent-search history, and its controls', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');

  assert.ok(html.includes('id="wb-search-history"'));
  assert.ok(html.includes('class="wb-search-stack"'));
  assert.ok(html.includes('role="region" aria-label="最近搜索"'));
  assert.ok(css.includes('.wb-search-stack'));
  assert.ok(css.includes('.wb-search-history-chip'));
  assert.ok(css.includes('.wb-search-history-remove'));
  assert.ok(css.includes('.wb-search-history-clear'));
  assert.ok(css.includes('.wb-search-history[hidden]'));

  assert.ok(js.includes('vibekb_search_history_v1'));
  assert.ok(js.includes('SEARCH_DEBOUNCE_MS'));
  assert.ok(js.includes('normalizeSearchHistory'));
  assert.ok(js.includes('pushSearchHistory'));
  assert.ok(js.includes('removeSearchHistory'));
  assert.ok(js.includes('parseSearchHistory'));
  assert.ok(js.includes('serializeSearchHistory'));
  assert.ok(js.includes('function renderSearchHistory'));
  assert.ok(js.includes('function commitSearch'));
  assert.ok(js.includes('function cancelPendingSearch'));
  assert.ok(js.includes('data-wb-history-query'));
  assert.ok(js.includes('data-wb-history-remove'));
  assert.ok(js.includes('data-wb-history-clear'));
  // Typing schedules a debounced commit; Enter/Escape/clear cancel the pending timer
  assert.ok(js.includes('searchTimer = setTimeout(() => {'));
  assert.ok(js.includes('if (searchTimer) commitSearch();'));
  assert.ok(js.includes('clearTimeout(searchTimer)'));
  assert.ok(js.includes('renderSearchHistory();'));
});

test('v35 sticky TOC offset sync on tab switch, wheel/keyboard strip navigation, and edge fades', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Switching tabs re-measures the outline strip; observer tracks the TOC too
  assert.match(js, /function setTab\(tab\) \{[\s\S]*?syncStickyOffsets\(\);[\s\S]*?scheduleReadProgress\(\);/);
  assert.ok(js.includes('if (els.toc) ro.observe(els.toc);'));
  assert.ok(js.includes('function updateTocScrollHints()'));
  assert.ok(js.includes("list.classList.toggle('is-fade-left', max > 2 && list.scrollLeft > 2);"));
  assert.ok(js.includes("list.classList.toggle('is-fade-right', max > 2 && list.scrollLeft < max - 2);"));
  assert.ok(js.includes("nextList.addEventListener('scroll', updateTocScrollHints, { passive: true });"));
  assert.match(js, /window\.addEventListener\('resize', \(\) => \{[\s\S]*?updateTocScrollHints\(\);/);

  // Desktop wheel over the strip scrolls it sideways; edge fades mark hidden pills
  assert.ok(js.includes("els.toc?.addEventListener('wheel', (e) => {"));
  assert.ok(js.includes("}, { passive: false });"));
  assert.ok(css.includes('/* ===== v35 STICKY TOC POLISH: EDGE FADES + OFFSET SYNC ===== */'));
  assert.match(css, /\.wb-toc-list\.is-fade-left\s*\{[^}]*mask-image:\s*linear-gradient\(to right,\s*transparent 0,\s*#000 22px\);/);
  assert.match(css, /\.wb-toc-list\.is-fade-right\s*\{[^}]*mask-image:\s*linear-gradient\(to left,\s*transparent 0,\s*#000 22px\);/);
  assert.match(css, /\.wb-toc-list\.is-fade-left\.is-fade-right\s*\{[^}]*mask-image:\s*linear-gradient\(to right,\s*transparent 0,\s*#000 22px,\s*#000 calc\(100% - 22px\),\s*transparent 100%\);/);

  // Keyboard: arrows/Home/End move focus between pills without scrolling the page
  assert.ok(js.includes("els.toc?.addEventListener('keydown', (e) => {"));
  assert.ok(js.includes("if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;"));
  assert.ok(js.includes('pills[next].focus({ preventScroll: true });'));

  // Restored focus stays in its own pane and never scrolls the reader/page
  assert.ok(js.includes("if (ae.closest('#wb-feed-list')) desc._pane = 'feed';"));
  assert.ok(js.includes("else if (ae.closest('.wb-inspector-pane')) desc._pane = 'reader';"));
  assert.ok(js.includes("if (attr.startsWith('_')) continue;"));
  assert.ok(js.includes('el.focus?.({ preventScroll: true });'));
  assert.ok(js.includes('?.focus?.({ preventScroll: true });'));
  assert.match(js, /const bmBtn = e\.target\.closest\('\[data-wb-bm-key\]'\);[\s\S]*?preventScroll: true[\s\S]*?preventScroll: true/);
});

test('v36 feed list follows reader selection, TOC strip keeps manual scroll on re-render, hidden-panel offset guard, coarse touch targets', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Reader-side selection (pager, related cards, constellation, wiki links)
  // reveals the matching feed row inside the list without scrolling the page.
  assert.ok(js.includes('function revealFeedSelection()'));
  assert.match(js, /if \(ar\.top < lr\.top \+ pad\) els\.feedList\.scrollTop -= \(lr\.top \+ pad - ar\.top\);/);
  assert.match(js, /else if \(ar\.bottom > lr\.bottom - pad\) els\.feedList\.scrollTop \+= \(ar\.bottom - lr\.bottom \+ pad\);/);
  assert.match(js, /function selectByKey\(key, \{ switchToInspect = true \} = \{\}\) \{[\s\S]*?render\(\);[\s\S]{0,300}?revealFeedSelection\(\);\r?\n\s*return true;/);

  // Same-article re-renders restore the active pill without re-revealing it,
  // so a manually scrolled outline strip is not snapped back.
  assert.ok(js.includes('const prevActiveId = resetScroll ? null : lastTocActiveId;'));
  assert.ok(js.includes('if (prevActiveId) setTocActive(prevActiveId);'));

  // Hidden reader tab (Prompt / RAG) must not overwrite --wb-toc-h with 0px.
  assert.ok(js.includes('if (els.panelInspect && els.panelInspect.hidden) return;'));

  // Coarse pointers get comfortable tap targets without changing desktop density.
  // (v50 raised these from v36's 30-36px to the Apple HIG 44px floor.)
  assert.ok(css.includes('/* ===== v36/v50 TOUCH TARGETS FOR COARSE POINTERS (Apple HIG >= 44pt) ===== */'));
  assert.match(css, /@media \(pointer: coarse\) \{[\s\S]*?\.wb-reader-btn,\s*\.wb-pager-top,\s*\.wb-pager-list \{\s*height: 44px;\s*\}[\s\S]*?\.wb-mini-btn \{[\s\S]*?height: 44px;[\s\S]*?\.wb-doc-tag \{[\s\S]*?height: 44px;[\s\S]*?\.wb-prompt-select,\s*\.wb-var-field input,\s*\.wb-rag-bar input \{\s*height: 44px;\s*\}/);
});

test('v37 IME composition safety, mobile reader focus handoff, and in-place doc-tag filtering', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Search waits for compositionend: raw pinyin/kana input is never committed,
  // recorded in history, or treated as Enter/Escape/Arrow navigation.
  assert.ok(js.includes('let searchComposing = false;'));
  assert.ok(js.includes('function applySearchInput(value) {'));
  assert.ok(js.includes('if (searchComposing || e.isComposing) return;'));
  assert.ok(js.includes("els.searchInput?.addEventListener('compositionstart', () => {"));
  assert.ok(js.includes("els.searchInput?.addEventListener('compositionend', (e) => {"));
  assert.match(js, /els\.searchInput\?\.addEventListener\('keydown', \(e\) => \{[\s\S]{0,200}?if \(e\.isComposing \|\| e\.keyCode === 229\) return;/);
  // The local RAG box shares the same guard so confirming a candidate never runs a query.
  assert.match(js, /els\.ragInput\?\.addEventListener\('keydown', \(e\) => \{[\s\S]{0,200}?if \(e\.isComposing \|\| e\.keyCode === 229\) return;[\s\S]{0,160}?if \(e\.key === 'Enter'\)/);

  // Phone pointer picks hand focus to the sticky reader tab bar instead of
  // leaving it on the feed row now above the viewport; keyboard picks keep feed focus.
  assert.ok(js.includes('function focusReaderStart() {'));
  assert.ok(js.includes('activeTab?.focus?.({ preventScroll: true });'));
  assert.ok(js.includes('if (isSingleColumn() && e.detail > 0) focusReaderStart();'));
  assert.ok(js.includes('else focusSelectedFeedItem();'));

  // Article tag pills filter the feed in place: the reader's scroll position is
  // preserved, pointer clicks park focus on the reader tab bar, keyboard stays on the pill.
  assert.ok(js.includes("const fromReader = Boolean(tagBtn.closest('.wb-inspector-pane'));"));
  assert.ok(js.includes('if (e.detail > 0) focusReaderStart();'));
  assert.ok(js.includes('else root.querySelector(`#wb-inspect-head [data-wb-tag="${cssEscape(nextTag)}"]`)?.focus?.({ preventScroll: true });'));
  assert.ok(js.includes('root.querySelector(`#wb-tag-bar [data-wb-tag="${cssEscape(wbState.tag)}"]`)?.focus?.({ preventScroll: true });'));

  // Clearing an active filter chip keeps focus on the next chip (or the search box).
  assert.ok(js.includes("const nextChip = kind === 'query' ? null : els.activeFilters?.querySelector('.wb-active-chip');"));
  assert.ok(js.includes('(nextChip || els.searchInput)?.focus?.({ preventScroll: true });'));

  // Sorting reveals the selected row inside the list only; back-to-feed respects reduced motion.
  assert.match(js, /els\.sortSelect\?\.addEventListener\('change',[\s\S]*?render\(\);[\s\S]{0,160}?revealFeedSelection\(\);/);
  assert.match(js, /function backToFeed\(\) \{[\s\S]*?prefers-reduced-motion: reduce[\s\S]*?behavior: reduce \? 'auto' : 'smooth'/);
});

test('v38 search Enter opens the highlighted hit, reset/RAG/prompt focus handoffs, and static RAG starters', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Enter in the search box opens the arrow-highlighted hit (still inside the
  // current hits) instead of snapping back to the first result; pending debounce
  // is flushed first so "type + Enter" still selects the top hit.
  assert.match(js, /if \(searchTimer\) commitSearch\(\);\s*\/\/ Arrow keys highlight a hit while focus stays in the search box:[\s\S]*?const highlightedKey = wbState\.lastHits\.some\(\(\{ item \}\) => item && item\._key === wbState\.selectedKey\)\s*\? wbState\.selectedKey\s*: null;/);
  assert.match(js, /const targetKey = highlightedKey\s*\|\| els\.feedList\?\.querySelector\('\[data-wb-select\]'\)\?\.getAttribute\('data-wb-select'\);/);
  assert.ok(js.includes('if (targetKey) selectByKey(targetKey);'));

  // Reset buttons (clear-all chip and empty-state reset) hand focus to the search box.
  assert.match(js, /const resetBtn = e\.target\.closest\('\[data-wb-reset\]'\);[\s\S]*?render\(\);[\s\S]{0,240}?els\.searchInput\?\.focus\?\.\(\);/);

  // RAG citations switch back to the reader: focus moves to the visible reader tab bar.
  assert.ok(js.includes("const fromRag = Boolean(selectEl.closest('#wb-panel-rag'));"));
  assert.match(js, /\} else if \(fromRag\) \{[\s\S]*?focusReaderStart\(\);[\s\S]*?if \(isSingleColumn\(\)\) scrollReaderIntoView\(\);/);
  assert.ok(js.includes("const fromRag = Boolean(itemEl.closest('#wb-panel-rag'));"));
  assert.match(js, /const fromRag = Boolean\(itemEl\.closest\('#wb-panel-rag'\)\);\s*selectByKey\(itemEl\.getAttribute\('data-wb-select'\)\);\s*if \(fromRag\) focusReaderStart\(\);/);

  // "试填 Prompt" hides the article panel it was clicked from: focus lands on the first var.
  assert.ok(js.includes("const firstVar = els.promptVars?.querySelector('input[data-wb-var]');"));
  assert.ok(js.includes('(firstVar || els.promptSelect)?.focus?.({ preventScroll: true });'));

  // RAG starter chips are static and built once so the clicked chip keeps focus.
  assert.ok(js.includes('if (els.ragStarters && !els.ragStarters.childElementCount) {'));

  // Un-bookmarking inside "saved only" falls back to the next row / reset / saved pill.
  assert.ok(js.includes('if (!els.feedList?.contains(document.activeElement)) {'));
  assert.ok(js.includes("const fallback = root.querySelector('#wb-feed-list .wb-item .wb-mini-btn[data-wb-bm-key]')"));
  assert.ok(js.includes("|| root.querySelector('#wb-feed-list [data-wb-reset]')"));
  assert.ok(js.includes("|| root.querySelector('#wb-scope-bar [data-wb-saved-only]');"));
  assert.ok(js.includes('fallback?.focus?.({ preventScroll: true });'));
});

test('v43 reader search highlights, out-of-filter notice, tag spelling canonicalization, and compact/hyphen model queries', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Reader highlights the same hit terms as the feed; the focus drawer receives
  // the active search as its second (searchContext) argument.
  assert.ok(js.includes("import { searchItems, highlightText, highlightElement } from './search.js';"));
  assert.ok(js.includes("const hitEntry = (wbState.lastHits || []).find((entry) => entry && entry.item && entry.item._key === selectedItem._key);"));
  assert.ok(js.includes("const terms = hitEntry?.terms || [];"));
  assert.ok(js.includes("<h2 class=\"wb-inspect-title\">${terms.length ? highlightText(selectedItem.title || '', terms) : escapeHtml(selectedItem.title || '')}</h2>"));
  assert.ok(js.includes("${selectedItem.desc ? `<p class=\"wb-inspect-desc\">${terms.length ? highlightText(selectedItem.desc, terms) : escapeHtml(selectedItem.desc)}</p>` : ''}"));
  assert.ok(js.includes('if (terms.length) highlightElement(els.inspectBody, terms);'));
  assert.ok(js.includes('onOpenDrawer?.(item, highlightQuery ? { query: highlightQuery } : null);'));
  assert.ok(css.includes('.wb-inspect-title .search-hit {'));
  assert.ok(css.includes('.wb-inspect-body .search-hit {'));

  // Zero hits or a filtered-out selection is called out above the article with
  // a one-click reset instead of silently leaving a stale article on screen.
  assert.ok(js.includes('function renderInspector(selectedItem, allItems, { inHits = true, totalHits = 0 } = {}) {'));
  assert.ok(js.includes('const selectedInHits = Boolean(selectedItem && sortedHits.some(({ item }) => item && item._key === selectedItem._key));'));
  assert.ok(js.includes("const showNotInResults = !inHits && (totalHits === 0 || hasFilter);"));
  assert.ok(html.includes('<div class="wb-reader-notice" id="wb-reader-notice" role="status" hidden></div>'));
  assert.ok(js.includes('function renderReaderNotice(kind) {'));
  assert.ok(js.includes('renderReaderNotice(showNotInResults ? (totalHits === 0 ? \'zero\' : \'out\') : \'\');'));
  assert.ok(js.includes('当前筛选下没有匹配条目，下方保留上次打开的条目。'));
  assert.ok(js.includes('当前条目不在本次筛选结果中，下方保留上次打开的条目。'));
  assert.ok(js.includes('class="wb-reader-notice-btn" data-wb-reset="true">清空筛选</button>'));
  assert.ok(css.includes('.wb-reader-notice {'));
  assert.ok(css.includes('.wb-reader-notice[hidden] {'));
  assert.ok(css.includes('top: calc(-1 * var(--wb-panel-pt, 26px) + var(--wb-toc-h, 0px));'));
  assert.ok(css.includes('overflow-anchor: none;'));
  assert.ok(css.includes('top: calc(var(--wb-topbar-h, 62px) + var(--wb-toc-h, 0px));'));
  assert.ok(css.includes('.wb-reader-notice-btn:focus-visible {'));

  // Tag spelling variants collapse to one canonical label for the tag bar,
  // filters, URL and related items; compact/hyphen queries are expanded before
  // they reach the shared search engine (which stays untouched).
  assert.ok(js.includes('function compactWorkbenchTag(value) {'));
  assert.ok(js.includes('function buildTagCanonicalizer(items) {'));
  assert.ok(js.includes('function canonicalWorkbenchTag(tag, canonical) {'));
  assert.ok(js.includes('function withCanonicalWorkbenchTags(items, canonical) {'));
  assert.ok(js.includes('function buildWorkbenchQueryVariants(query, canonical) {'));
  assert.ok(js.includes('function expandWorkbenchQuery(query, canonical) {'));
  assert.ok(js.includes('activeTagCanon = buildTagCanonicalizer(rawItems);'));
  assert.ok(js.includes('if (wbState.tag) wbState.tag = canonicalWorkbenchTag(wbState.tag, activeTagCanon);'));
  assert.ok(js.includes('const allItems = withCanonicalWorkbenchTags(rawItems, activeTagCanon);'));
  assert.ok(js.includes('const specs = buildWorkbenchVariantSpecs(query, activeTagCanon);'));
  assert.ok(js.includes('return mergeAliasSearchHits(lists, limit);'));
  assert.ok(js.includes('searchFn: searchWithAliases,'));
  assert.ok(js.includes("if (model) addOption(probe, model[2] === '-' ? `${model[1]} ${model[3]}` : `${model[1]}-${model[3]}`);"));
  assert.ok(js.includes('addOption(probe, `${compact[1]}-${compact[2]}`);'));
  assert.ok(js.includes('addOption(probe, `${compact[1]} ${compact[2]}`);'));

  // #308-1 news duplicate ids: app.js re-keys only duplicates (:2/:3…) while
  // the first item keeps `news:<id>`, so old bookmarks/deep links stay valid.
  const appJs = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.ok(appJs.includes('function withUniqueNewsKeys(list) {'));
  assert.ok(appJs.includes('state.news = withUniqueNewsKeys(data.articles);'));
  assert.ok(appJs.includes('state.news = withUniqueNewsKeys(list);'));
  assert.ok(!appJs.includes('_key: `news:${x.id || i}`'));
  const helperMatch = appJs.match(/function withUniqueNewsKeys\(list\) \{[\s\S]*?\r?\n\}/);
  assert.ok(helperMatch, 'withUniqueNewsKeys helper body found');
  const withUniqueNewsKeys = new Function('list', `return (${helperMatch[0]})(list);`);
  const deduped = withUniqueNewsKeys([
    { id: 'dup', title: 'First dup' },
    { id: 'other', title: 'Other' },
    { id: 'dup', title: 'Second dup' },
    { id: 'dup', title: 'Third dup' }
  ]);
  assert.deepEqual(deduped.map(x => x._key), ['news:dup', 'news:other', 'news:dup:2', 'news:dup:3']);
  assert.deepEqual(deduped.map(x => x._kind), ['news', 'news', 'news', 'news']);
  assert.equal(deduped[2].title, 'Second dup');
  assert.equal(withUniqueNewsKeys([{ title: 'no id' }])[0]._key, 'news:0');
  assert.deepEqual(withUniqueNewsKeys(null), []);
});

test('v44 alias query variants run as independent searches, merge hits with unioned terms, and highlight tag/stack evidence in chips', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Each alias spelling is searched on its own so the shared engine keeps the
  // exact-phrase bonus and Latin-term coverage of the original query, then the
  // hit lists merge by item key (best score/snippet + union of matched terms).
  assert.ok(js.includes('function buildWorkbenchQueryVariants(query, canonical) {'));
  assert.ok(js.includes('function mergeAliasSearchHits(hitLists, limit = Infinity) {'));
  assert.ok(js.includes('if (specs.length === 1) return searchItems(items, specs[0].query, options);'));
  assert.ok(js.includes('const hits = searchItems(items, spec.query, { ...options, limit: Number.MAX_SAFE_INTEGER });'));
  assert.ok(js.includes('return mergeAliasSearchHits(lists, limit);'));
  assert.ok(js.includes('const best = (hit.score || 0) > (existing.score || 0) ? hit : existing;'));
  assert.ok(js.includes('merged.set(key, { ...best, terms });'));

  // Tag / stack matches light up the chip itself in the feed and reader head.
  assert.ok(js.includes('`<span class="wb-item-tag">${terms?.length ? highlightText(t, terms) : escapeHtml(t)}</span>`'));
  assert.ok(js.includes('`<button type="button" class="wb-doc-tag" data-wb-tag="${escapeHtml(t)}">#${terms.length ? highlightText(t, terms) : escapeHtml(t)}</button>`'));
  assert.ok(css.includes('.wb-item-tag .search-hit,'));
  assert.ok(css.includes('.wb-doc-tag .search-hit {'));
  assert.ok(css.includes('html[data-theme="light"] .wb-item-tag .search-hit,'));
  assert.ok(css.includes('html[data-theme="light"] .wb-doc-tag .search-hit {'));

  const fnMatch = (name) => {
    const m = js.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\r?\\n\\}`));
    assert.ok(m, `${name} helper body found`);
    return m[0];
  };
  const { compactWorkbenchTag, buildWorkbenchVariantSpecs, buildWorkbenchQueryVariants, expandWorkbenchQuery, mergeAliasSearchHits } = new Function(
    `${fnMatch('compactWorkbenchTag')}\n${fnMatch('buildWorkbenchVariantSpecs')}\n${fnMatch('buildWorkbenchQueryVariants')}\n${fnMatch('expandWorkbenchQuery')}\n${fnMatch('mergeAliasSearchHits')}\nreturn { compactWorkbenchTag, buildWorkbenchVariantSpecs, buildWorkbenchQueryVariants, expandWorkbenchQuery, mergeAliasSearchHits };`
  )();
  const canon = new Map([
    ['vibecoding', 'Vibe Coding'],
    ['claudecode', 'Claude Code'],
    ['agentskills', 'Agent Skills'],
    ['gpt5', 'GPT-5'],
    ['gpt4', 'GPT-4']
  ]);
  assert.equal(compactWorkbenchTag('Vibe-Coding'), 'vibecoding');
  assert.deepEqual(buildWorkbenchQueryVariants('VibeCoding', canon), ['VibeCoding', 'Vibe Coding']);
  assert.deepEqual(buildWorkbenchQueryVariants('Vibe Coding', canon), ['Vibe Coding']);
  assert.deepEqual(buildWorkbenchQueryVariants('ClaudeCode', canon), ['ClaudeCode', 'Claude Code']);
  assert.deepEqual(buildWorkbenchQueryVariants('AgentSkills', canon), ['AgentSkills', 'Agent Skills']);
  const lower = (q) => buildWorkbenchQueryVariants(q, canon).map(x => x.toLowerCase());
  for (const q of ['gpt5', 'GPT5']) {
    assert.ok(lower(q).includes('gpt-5'), `${q} yields hyphenated model variant`);
    assert.ok(lower(q).includes('gpt 5'), `${q} yields spaced model variant`);
  }
  assert.deepEqual(lower('GPT-5'), ['gpt-5', 'gpt 5']);
  assert.deepEqual(lower('GPT 5'), ['gpt 5', 'gpt-5']);
  assert.ok(lower('GPT4').includes('gpt-4') && lower('GPT4').includes('gpt 4'));
  assert.deepEqual(buildWorkbenchQueryVariants('设计', canon), ['设计']);
  assert.deepEqual(buildWorkbenchQueryVariants('   ', canon), []);
  assert.equal(expandWorkbenchQuery('VibeCoding', canon), 'VibeCoding Vibe Coding');

  const lists = [
    [
      { item: { _key: 'a', title: 'A' }, score: 10, snippet: 'sa', terms: ['vibe', 'coding'] },
      { item: { _key: 'b', title: 'B' }, score: 5, snippet: 'sb', terms: ['vibe'] }
    ],
    [
      { item: { _key: 'a', title: 'A' }, score: 12, snippet: 'sa2', terms: ['vibecoding', 'coding'] },
      { item: { _key: 'c', title: 'C' }, score: 8, snippet: 'sc', terms: ['vibecoding'] }
    ]
  ];
  const merged = mergeAliasSearchHits(lists, Infinity);
  assert.deepEqual(merged.map(h => h.item._key), ['a', 'c', 'b']);
  assert.equal(merged[0].score, 12);
  assert.equal(merged[0].snippet, 'sa2');
  assert.deepEqual(merged[0].terms, ['vibe', 'coding', 'vibecoding']);
  assert.deepEqual(merged[1].terms, ['vibecoding']);
  assert.deepEqual(mergeAliasSearchHits(lists, 2).map(h => h.item._key), ['a', 'c']);
  assert.deepEqual(mergeAliasSearchHits([], Infinity), []);
});

test('v44 hyphen/dotted aliases and matched-tag promotion make Landing, mcp-server, nextjs hits visible', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');

  assert.ok(js.includes('function prioritizeMatchedTags(tags, terms, limit) {'));
  assert.ok(js.includes('function tagMatchesTerms(tag, terms) {'));
  assert.ok(js.includes('const tags = prioritizeMatchedTags(getItemTags(item), terms, 3);'));
  assert.ok(js.includes('const metaTags = prioritizeMatchedTags(getItemTags(selectedItem), terms, 5);'));
  assert.ok(js.includes('if (token.includes(\'-\')) {'));
  assert.ok(js.includes('// v44: dotted / hyphenated product names from item text ("Next.js",'));

  const fnMatch = (name) => {
    const m = js.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\r?\\n\\}`));
    assert.ok(m, `${name} helper body found`);
    return m[0];
  };
  const {
    compactWorkbenchTag,
    buildTagCanonicalizer,
    buildWorkbenchVariantSpecs,
    buildWorkbenchQueryVariants,
    expandWorkbenchQuery,
    mergeAliasSearchHits,
    tagMatchesTerms,
    prioritizeMatchedTags
  } = new Function(
    `${fnMatch('compactWorkbenchTag')}\n${fnMatch('buildTagCanonicalizer')}\n${fnMatch('buildWorkbenchVariantSpecs')}\n${fnMatch('buildWorkbenchQueryVariants')}\n${fnMatch('expandWorkbenchQuery')}\n${fnMatch('mergeAliasSearchHits')}\n${fnMatch('tagMatchesTerms')}\n${fnMatch('prioritizeMatchedTags')}\nreturn { compactWorkbenchTag, buildTagCanonicalizer, buildWorkbenchVariantSpecs, buildWorkbenchQueryVariants, expandWorkbenchQuery, mergeAliasSearchHits, tagMatchesTerms, prioritizeMatchedTags };`
  )();

  const knowledge = JSON.parse(fs.readFileSync(path.join(root, 'data/knowledge.json'), 'utf8'));
  const items = Object.values(knowledge).flat().filter((x) => x && typeof x === 'object' && x.title);
  assert.ok(items.length >= 20);
  const canon = buildTagCanonicalizer(items);
  assert.equal(compactWorkbenchTag('Next.js'), 'nextjs');
  assert.equal(compactWorkbenchTag('Vibe-Coding'), 'vibecoding');
  assert.equal(canon.get('nextjs'), 'Next.js');
  assert.equal(canon.get('vibecoding'), 'Vibe Coding');

  // mcp-server expands to "mcp server"; nextjs expands to the corpus spelling "Next.js".
  const mcpVariants = buildWorkbenchQueryVariants('mcp-server', canon);
  assert.deepEqual(mcpVariants, ['mcp-server', 'mcp server']);
  assert.deepEqual(buildWorkbenchQueryVariants('nextjs', canon), ['nextjs', 'Next.js']);
  assert.equal(expandWorkbenchQuery('nextjs', canon), 'nextjs Next.js');
  const lower = (q) => buildWorkbenchQueryVariants(q, canon).map((x) => x.toLowerCase());
  assert.deepEqual(lower('GPT-5'), ['gpt-5', 'gpt 5']);

  const searchWithAliases = (pool, query, options = {}) => {
    const variants = buildWorkbenchQueryVariants(query, canon);
    if (!variants.length) return [];
    if (variants.length === 1) return searchItems(pool, variants[0], options);
    const limit = Number.isFinite(options.limit) ? options.limit : Number.MAX_SAFE_INTEGER;
    const lists = variants.map((v) => searchItems(pool, v, { ...options, limit: Number.MAX_SAFE_INTEGER }));
    return mergeAliasSearchHits(lists, limit);
  };

  const mcpHits = searchWithAliases(items, 'mcp-server');
  assert.ok(mcpHits.length > 0);
  assert.ok(mcpHits.some((h) => String(h.item.title).includes('MCP Server')));

  const nextHits = searchWithAliases(items, 'nextjs');
  assert.ok(nextHits.some((h) => h.item.title === '开发技术笔记'));

  // Landing only appears as the 8th tag of the design-pipeline article; the
  // matching tag must be promoted into the feed's 3 and the reader's 5 chips.
  const landingHits = searchWithAliases(items, 'Landing');
  const landingHit = landingHits.find((h) => h.item.title === 'Vibe 网站设计生产线');
  assert.ok(landingHit, 'Landing hits the design pipeline article');
  const itemTags = landingHit.item.tags;
  assert.ok(itemTags.indexOf('Landing') > 5);
  const feedTags = prioritizeMatchedTags(itemTags, landingHit.terms, 3);
  const readerTags = prioritizeMatchedTags(itemTags, landingHit.terms, 5);
  assert.equal(feedTags.length, 3);
  assert.equal(feedTags[0], 'Landing');
  assert.equal(readerTags.length, 5);
  assert.equal(readerTags[0], 'Landing');
  assert.equal(tagMatchesTerms('Landing', landingHit.terms), true);
  assert.equal(tagMatchesTerms('Stitch', landingHit.terms), false);

  // No query: original order and caps are preserved, input is not mutated.
  assert.deepEqual(prioritizeMatchedTags(itemTags, [], 3), itemTags.slice(0, 3));
  assert.deepEqual(prioritizeMatchedTags(itemTags, null, 5), itemTags.slice(0, 5));
  assert.deepEqual(prioritizeMatchedTags(null, ['x'], 3), []);
  assert.equal(itemTags[0], 'VibeCoding');
});

test('v46 alias rewrites keep qualifiers and slash-compact spellings expand (htmlcss, shadcnui)', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  assert.ok(js.includes('function buildWorkbenchVariantSpecs(query, canonical) {'));
  assert.ok(js.includes('v46: rewrites substitute the alias inside the WHOLE query'));
  assert.ok(js.includes('v46: slash products ("HTML/CSS", "shadcn/ui", "CI/CD") become compact'));
  assert.ok(js.includes('return hits.filter((hit) => (Array.isArray(hit.terms) ? hit.terms : [])'));

  const fnMatch = (name) => {
    const m = js.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\r?\\n\\}`));
    assert.ok(m, `${name} helper body found`);
    return m[0];
  };
  const {
    compactWorkbenchTag,
    buildTagCanonicalizer,
    buildWorkbenchVariantSpecs,
    buildWorkbenchQueryVariants,
    expandWorkbenchQuery,
    mergeAliasSearchHits
  } = new Function(
    `${fnMatch('compactWorkbenchTag')}\n${fnMatch('buildTagCanonicalizer')}\n${fnMatch('buildWorkbenchVariantSpecs')}\n${fnMatch('buildWorkbenchQueryVariants')}\n${fnMatch('expandWorkbenchQuery')}\n${fnMatch('mergeAliasSearchHits')}\nreturn { compactWorkbenchTag, buildTagCanonicalizer, buildWorkbenchVariantSpecs, buildWorkbenchQueryVariants, expandWorkbenchQuery, mergeAliasSearchHits };`
  )();

  const knowledge = JSON.parse(fs.readFileSync(path.join(root, 'data/knowledge.json'), 'utf8'));
  const items = Object.values(knowledge).flat()
    .filter((x) => x && typeof x === 'object' && x.title)
    .map((x, i) => ({ ...x, _key: `k:${i}` }));
  const canon = buildTagCanonicalizer(items);

  assert.equal(compactWorkbenchTag('HTML/CSS'), 'htmlcss');
  assert.equal(compactWorkbenchTag('shadcn/ui'), 'shadcnui');
  assert.equal(canon.get('htmlcss'), 'HTML/CSS');
  assert.equal(canon.get('shadcnui'), 'shadcn/ui');
  assert.ok(!canon.has('githubcomfoo') && !canon.has('comfoo'), 'URL paths stay out of the alias map');

  // Alias rewrites substitute inside the whole query, keeping every qualifier.
  assert.deepEqual(buildWorkbenchQueryVariants('VibeCoding 设计', canon), ['VibeCoding 设计', 'Vibe Coding 设计']);
  assert.deepEqual(buildWorkbenchQueryVariants('ClaudeCode MCP', canon), ['ClaudeCode MCP', 'Claude Code MCP']);
  assert.deepEqual(buildWorkbenchQueryVariants('mcp-server 工具', canon), ['mcp-server 工具', 'mcp server 工具']);
  assert.deepEqual(buildWorkbenchQueryVariants('htmlcss', canon), ['htmlcss', 'HTML/CSS']);
  assert.deepEqual(buildWorkbenchQueryVariants('shadcnui', canon), ['shadcnui', 'shadcn/ui']);
  assert.deepEqual(buildWorkbenchQueryVariants('htmlcss 设计', canon), ['htmlcss 设计', 'HTML/CSS 设计']);
  assert.deepEqual(
    buildWorkbenchQueryVariants('gpt5 平台', canon).map((x) => x.toLowerCase()),
    ['gpt5 平台', 'gpt-5 平台', 'gpt 5 平台']
  );
  assert.equal(expandWorkbenchQuery('htmlcss', canon), 'htmlcss HTML/CSS');
  assert.deepEqual(buildWorkbenchVariantSpecs('VibeCoding 设计', canon)[0].required, ['vibecoding']);

  const searchWithAliases = (pool, query, options = {}) => {
    const specs = buildWorkbenchVariantSpecs(query, canon);
    if (!specs.length) return [];
    if (specs.length === 1) return searchItems(pool, specs[0].query, options);
    const limit = Number.isFinite(options.limit) ? options.limit : Number.MAX_SAFE_INTEGER;
    const lists = specs.map((spec) => {
      const hits = searchItems(pool, spec.query, { ...options, limit: Number.MAX_SAFE_INTEGER });
      if (!spec.required.length) return hits;
      return hits.filter((hit) => (Array.isArray(hit.terms) ? hit.terms : [])
        .some((term) => spec.required.includes(String(term).toLowerCase())));
    });
    return mergeAliasSearchHits(lists, limit);
  };
  const titles = (q) => searchWithAliases(items, q).map((h) => h.item.title);

  // Compact + qualifier matches the spaced spelling exactly (no dropped 设计/工具/平台).
  assert.deepEqual(titles('VibeCoding 设计'), titles('Vibe Coding 设计'));
  assert.deepEqual(titles('ClaudeCode MCP'), titles('Claude Code MCP'));
  assert.deepEqual(titles('mcp-server 工具'), titles('mcp server 工具'));
  assert.deepEqual(titles('nextjs 设计'), titles('Next.js 设计'));
  assert.deepEqual(titles('gpt5 平台'), titles('GPT-5 平台'));
  assert.ok(titles('VibeCoding 设计').length >= 5);

  // Slash spellings: htmlcss -> HTML/CSS, shadcnui -> shadcn/ui.
  assert.deepEqual(titles('htmlcss'), titles('HTML/CSS'));
  assert.deepEqual(titles('shadcnui'), titles('shadcn/ui'));
  assert.ok(titles('htmlcss').length >= 4);
  assert.ok(titles('htmlcss').includes('Vibe 网站设计生产线'));
  assert.ok(titles('shadcnui').includes('AI 界面与原型生成'));
  assert.deepEqual(titles('htmlcss 设计'), titles('HTML/CSS 设计'));

  // Raw variant filter: qualifier-only 工具 entries never leak into mcp-server 工具.
  const mcpTools = titles('mcp-server 工具');
  assert.ok(mcpTools.includes('MCP Server 极速脚手架与工具规范'));
  assert.ok(mcpTools.every((t) => !['工具收藏', '视频生成工具', '图像生成工具', '语音合成工具'].includes(t)));
});

test('v48 workbench typography: every font-size in workbench.css is at least 11px (Apple HIG legibility floor)', () => {
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // v46 audit flagged 11 sub-11px declarations (10px x4, 10.5px x7); none may remain.
  const small = [];
  const re = /font-size:\s*([0-9.]+)(px|rem|em|pt)/g;
  let m;
  while ((m = re.exec(css))) {
    const v = Number(m[1]);
    const px = m[2] === 'px' ? v : m[2] === 'pt' ? (v * 4) / 3 : v * 16;
    if (px < 11 - 1e-6) {
      const line = css.slice(0, m.index).split('\n').length;
      small.push(`${line}:${m[0]}`);
    }
  }
  assert.deepEqual(small, [], `sub-11px font sizes remain: ${small.join(', ')}`);

  for (const selector of [
    '.wb-scope-count',
    '.wb-feed-head-meta .mono-dim',
    '.wb-item-tag',
    '.wb-trail-label',
    '.wb-tier-pill',
    '.wb-pipe-num',
    '.wb-cnode-center-label',
    '.wb-lab-empty-tag',
    '.wb-toc-label',
    '.wb-toc-count'
  ]) {
    const idx = css.indexOf(`${selector} {`);
    assert.ok(idx >= 0, `${selector} exists`);
    const block = css.slice(idx, css.indexOf('}', idx));
    assert.ok(block.includes('font-size: 11px;'), `${selector} sits on the 11px floor`);
  }

  // Constellation labels (desktop base + mobile override) also stay >= 11px.
  const nodeLabels = css.match(/\.wb-cnode-label \{[\s\S]*?font-size: ([0-9.]+)px;/g) || [];
  assert.ok(nodeLabels.length >= 2);
  for (const block of nodeLabels) {
    const px = Number(block.match(/font-size: ([0-9.]+)px/)[1]);
    assert.ok(px >= 11, `wb-cnode-label is ${px}px`);
  }
});

test('v50 workbench touch targets: every coarse-pointer rule is >= 44px and covers all workbench controls', () => {
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Collect every @media (pointer: coarse) { ... } block with balanced braces.
  const blocks = [];
  const marker = '@media (pointer: coarse)';
  let from = 0;
  while (true) {
    const at = css.indexOf(marker, from);
    if (at < 0) break;
    const open = css.indexOf('{', at);
    let depth = 0;
    let end = -1;
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') {
        depth--;
        if (depth === 0) { end = i; break; }
      }
    }
    assert.ok(end > open, 'coarse block is balanced');
    blocks.push(css.slice(open + 1, end));
    from = end + 1;
  }
  assert.ok(blocks.length >= 3, 'coarse blocks exist');
  const coarse = blocks.join('\n');

  // Apple HIG: touch targets are at least 44x44pt. No coarse rule may shrink a
  // control below 44px in height/width (v36's 30-36px values are gone).
  const dims = [];
  const dimRe = /(?:^|[;{\s])((?:min-)?(?:height|width))\s*:\s*([0-9.]+)px/g;
  let m;
  while ((m = dimRe.exec(coarse))) {
    const px = Number(m[2]);
    if (px < 44 - 1e-6) dims.push(`${m[1]}: ${px}px`);
  }
  assert.deepEqual(dims, [], `sub-44px coarse rules remain: ${dims.join(', ')}`);

  const required = [
    '.wb-search-box',
    '.wb-search-box input',
    '.wb-search-clear',
    '.wb-scope-pill',
    '.wb-tab-btn',
    '.wb-tag-chip',
    '.wb-toc-pill',
    '.wb-reader-btn',
    '.wb-pager-top',
    '.wb-pager-list',
    '.wb-copy-link',
    '.wb-sort-select',
    '.wb-mini-btn',
    '.wb-doc-tag',
    '.wb-inline-link',
    '.wb-code-copy',
    '.wb-trail-pill',
    '.wb-prompt-select',
    '.wb-var-field input',
    '.wb-rag-bar input',
    '.wb-inspect-actions .btn-subtle',
    '.wb-inspect-actions .btn-white-sm',
    '.wb-prompt-toolbar .btn-subtle',
    '.wb-prompt-toolbar .btn-white-sm',
    '.wb-rag-bar .btn-white-sm',
    '.wb-search-history-chip',
    '.wb-search-history-clear',
    '.wb-search-history-remove',
    '.wb-active-chip',
    '.wb-active-reset',
    '.wb-related-card',
    '.wb-empty .btn-subtle',
    '.wb-empty .btn-white-sm',
    '.wb-reader-notice-btn',
    '.wb-load-more',
    '.wb-cnode-sat',
    '.wb-inspect-body .code-copy-btn'
  ];
  for (const sel of required) {
    const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[},\\s])${escaped}\\s*(?:,[^{]*)?\\{[^}]*\\b(?:min-)?(?:height|width)\\s*:\\s*([0-9.]+)px`);
    const hit = coarse.match(re);
    assert.ok(hit, `${sel} has a coarse-pointer sizing rule`);
    assert.ok(Number(hit[1]) >= 44, `${sel} coarse size is ${hit[1]}px`);
  }

  // Desktop density is untouched: base (non-coarse) rules keep their compact sizes.
  for (const [sel, prop, px] of [
    ['.wb-search-box', 'height', 40],
    ['.wb-scope-pill', 'height', 32],
    ['.wb-reader-btn', 'height', 30],
    ['.wb-mini-btn', 'height', 22],
    ['.wb-sort-select', 'height', 26],
    ['.wb-doc-tag', 'height', 22]
  ]) {
    const idx = css.indexOf(`${sel} {`);
    assert.ok(idx >= 0, `${sel} base rule exists`);
    const block = css.slice(idx, css.indexOf('}', idx));
    assert.ok(new RegExp(`(?:^|[;\\s])${prop}:\\s*${px}px`).test(block), `${sel} keeps desktop ${prop}: ${px}px`);
  }
});

test('v51 underscore identifiers become compact aliases (bookoverview, nodejscompat, compatibilityflags, cachename)', () => {
  const js = fs.readFileSync(path.join(root, 'js/workbench.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));
  assert.ok(js.includes('v51: underscore identifiers from item text'));
  assert.ok(js.includes('(?:^|[^A-Za-z0-9_./-])([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)'));

  const fnMatch = (name) => {
    const m = js.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\r?\\n\\}`));
    assert.ok(m, `${name} helper body found`);
    return m[0];
  };
  const {
    compactWorkbenchTag,
    buildTagCanonicalizer,
    buildWorkbenchVariantSpecs,
    buildWorkbenchQueryVariants,
    mergeAliasSearchHits
  } = new Function(
    `${fnMatch('compactWorkbenchTag')}\n${fnMatch('buildTagCanonicalizer')}\n${fnMatch('buildWorkbenchVariantSpecs')}\n${fnMatch('buildWorkbenchQueryVariants')}\n${fnMatch('mergeAliasSearchHits')}\nreturn { compactWorkbenchTag, buildTagCanonicalizer, buildWorkbenchVariantSpecs, buildWorkbenchQueryVariants, mergeAliasSearchHits };`
  )();

  // Synthetic corpus: underscore identifiers are indexed, URL path segments and
  // leading-underscore tokens are not.
  const synthetic = buildTagCanonicalizer([{
    title: 'x',
    content: 'BOOK_OVERVIEW.md and nodejs_compat + compatibility_flags + CACHE_NAME; ' +
      'see https://example.com/a/foo_bar and __init__ and _private and normal_snake_case'
  }]);
  assert.equal(synthetic.get('bookoverview'), 'BOOK_OVERVIEW');
  assert.equal(synthetic.get('nodejscompat'), 'nodejs_compat');
  assert.equal(synthetic.get('compatibilityflags'), 'compatibility_flags');
  assert.equal(synthetic.get('cachename'), 'CACHE_NAME');
  assert.equal(synthetic.get('normalsnakecase'), 'normal_snake_case');
  assert.ok(!synthetic.has('foobar'), 'URL path segments stay out of the alias map');
  assert.ok(!synthetic.has('init'), 'leading-underscore dunders stay out of the alias map');
  assert.ok(!synthetic.has('private'), 'leading-underscore tokens stay out of the alias map');

  const knowledge = JSON.parse(fs.readFileSync(path.join(root, 'data/knowledge.json'), 'utf8'));
  const items = Object.values(knowledge).flat()
    .filter((x) => x && typeof x === 'object' && x.title)
    .map((x, i) => ({ ...x, _key: `k:${i}` }));
  const canon = buildTagCanonicalizer(items);

  assert.equal(canon.get('bookoverview'), 'BOOK_OVERVIEW');
  assert.equal(canon.get('nodejscompat'), 'nodejs_compat');
  assert.equal(canon.get('compatibilityflags'), 'compatibility_flags');
  assert.equal(canon.get('cachename'), 'CACHE_NAME');
  assert.deepEqual(buildWorkbenchQueryVariants('bookoverview', canon), ['bookoverview', 'BOOK_OVERVIEW']);
  assert.deepEqual(buildWorkbenchQueryVariants('nodejscompat', canon), ['nodejscompat', 'nodejs_compat']);
  assert.deepEqual(buildWorkbenchQueryVariants('compatibilityflags', canon), ['compatibilityflags', 'compatibility_flags']);
  assert.deepEqual(buildWorkbenchQueryVariants('cachename', canon), ['cachename', 'CACHE_NAME']);
  assert.deepEqual(buildWorkbenchVariantSpecs('bookoverview', canon)[0].required, ['bookoverview']);

  // Existing alias spellings keep working (no underscore regression).
  assert.equal(compactWorkbenchTag('CACHE_NAME'), 'cachename');
  assert.deepEqual(buildWorkbenchQueryVariants('htmlcss', canon), ['htmlcss', 'HTML/CSS']);
  assert.deepEqual(buildWorkbenchQueryVariants('VibeCoding', canon), ['VibeCoding', 'Vibe Coding']);

  const searchWithAliases = (pool, query, options = {}) => {
    const specs = buildWorkbenchVariantSpecs(query, canon);
    if (!specs.length) return [];
    if (specs.length === 1) return searchItems(pool, specs[0].query, options);
    const limit = Number.isFinite(options.limit) ? options.limit : Number.MAX_SAFE_INTEGER;
    const lists = specs.map((spec) => {
      const hits = searchItems(pool, spec.query, { ...options, limit: Number.MAX_SAFE_INTEGER });
      if (!spec.required.length) return hits;
      return hits.filter((hit) => (Array.isArray(hit.terms) ? hit.terms : [])
        .some((term) => spec.required.includes(String(term).toLowerCase())));
    });
    return mergeAliasSearchHits(lists, limit);
  };
  const titles = (q) => searchWithAliases(items, q).map((h) => h.item.title);

  // Muse acceptance cases: compact spelling hits exactly the same single article
  // as the underscore spelling, with no unrelated results leaking in.
  const cases = [
    ['bookoverview', 'BOOK_OVERVIEW', 'Cangjie：长内容蒸馏成 Agent Skills'],
    ['nodejscompat', 'nodejs_compat', 'Cloudflare Pages + Workers 零成本个人全栈架构'],
    ['compatibilityflags', 'compatibility_flags', 'Cloudflare Pages + Workers 零成本个人全栈架构'],
    ['cachename', 'CACHE_NAME', '前端性能与 60fps 交互体检工作流']
  ];
  for (const [compact, underscore, expected] of cases) {
    const compactHits = titles(compact);
    assert.deepEqual(compactHits, titles(underscore), `${compact} matches ${underscore}`);
    assert.deepEqual(compactHits, [expected], `${compact} returns exactly the expected article`);
  }
  assert.deepEqual(titles('BOOK OVERVIEW'), ['Cangjie：长内容蒸馏成 Agent Skills']);
});

test('v52 style.css non-lab typography: no font-size below the 11px HIG floor outside the Interactive Labs section', () => {
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // The Interactive Labs block (style.css "8 INTERACTIVE LABS" .. "FOCUS TIMER
  // POPOVER") is owned by lab-7/lab-8; v52 only raises the 29 legacy sub-11px
  // sizes in the rest of style.css (Muse #392).
  const labStart = css.indexOf('/* ===== 8 INTERACTIVE LABS ===== */');
  const labEnd = css.indexOf('/* ===== FOCUS TIMER POPOVER ===== */');
  assert.ok(labStart > 0 && labEnd > labStart, 'Interactive Labs section bounds found');
  const labBlock = css.slice(labStart, labEnd);
  const nonLab = css.slice(0, labStart) + css.slice(labEnd);

  const small = [];
  const re = /font-size:\s*([0-9.]+)(px|rem|pt|em)/g;
  let m;
  while ((m = re.exec(nonLab))) {
    const v = Number(m[1]);
    const unit = m[2];
    if (unit === 'em') continue; // relative headings/code scale from a >= 11px base
    const px = unit === 'px' ? v : unit === 'pt' ? (v * 4) / 3 : v * 16;
    if (px < 11 - 1e-6) small.push(`${v}${unit}`);
  }
  assert.deepEqual(small, [], `non-lab style.css font sizes below 11px: ${small.join(', ')}`);

  // The 29 legacy values are gone (the v48 snapshot had 10/10.5/9.5px here).
  for (const legacy of ['font-size: 10.5px', 'font-size: 10px', 'font-size: 9.5px']) {
    assert.ok(!nonLab.includes(legacy), `non-lab style.css no longer contains "${legacy}"`);
  }
  // Non-lab has no font shorthand hiding a small size.
  assert.ok(!/^\s*font:\s/m.test(nonLab), 'non-lab style.css has no font shorthand');

  // The lab section is untouched by v52 (still 11 legacy declarations there).
  assert.equal((labBlock.match(/font-size:\s*(?:10\.5|10|9\.5)px/g) || []).length, 11);
});

test('v53 motion round batch 1: Apple HIG panels 1-5 and xiaxia items 6-7', () => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const html = read('index.html');
  const style = read('style.css');
  const wbCss = read('workbench.css');
  const app = read('js/app.js');
  const wb = read('js/workbench.js');
  const sw = read('sw.js');
  assert.ok(html.includes('v=20270101-v53'));
  assert.ok(sw.includes('vibekb-studio-v53'));

  // Motion tokens live with the project design tokens.
  assert.ok(style.includes('--ease-nordic: cubic-bezier(0.22, 1, 0.36, 1);'));
  assert.ok(style.includes('--ease-spring: cubic-bezier(0.34, 1.32, 0.64, 1);'));
  assert.ok(style.includes('--dur-view: 180ms;'));
  assert.ok(style.includes('--dur-sheet: 320ms;'));

  // Panel 1 — topbar: real buttons, aria-current/aria-pressed, press 0.98, 200ms icon swap, 180ms crossfade.
  assert.ok(html.includes('<button type="button" class="nav-pill active" data-view="overview" aria-current="page">'));
  assert.ok(html.includes('id="topbar-theme-btn" type="button" title="切换明暗主题 (T)" aria-label="切换明暗主题" aria-pressed="true"'));
  assert.ok(app.includes('function syncThemeButton('));
  assert.ok(app.includes('localStorage.getItem(KEYS.theme)'));
  assert.ok(app.includes("btn.setAttribute('aria-current', 'page')"));
  assert.ok(app.includes('el.classList.add(\'view-enter\')'));
  assert.ok(style.includes('.nav-pill:active') && style.includes('transform: scale(0.98);'));
  assert.ok(style.includes('@keyframes themeIconSwap') && style.includes('themeIconSwap 200ms var(--ease-nordic)'));
  assert.ok(style.includes('@keyframes viewCrossfade') && style.includes('var(--dur-view, 180ms)'));

  // Panel 2 — command palette: combobox/listbox + aria-activedescendant, 120ms backdrop + 220ms spring, instant highlight.
  assert.ok(html.includes('role="combobox" aria-expanded="true" aria-controls="cmd-results" aria-autocomplete="list" aria-activedescendant=""'));
  assert.ok(html.includes('<div class="cmd-results" id="cmd-results" role="listbox" aria-label="搜索结果"></div>'));
  assert.ok(app.includes('id="cmd-opt-${idx}" role="option" aria-selected='));
  assert.ok(app.includes("setAttribute('aria-activedescendant', `cmd-opt-${state.cmdIndex}`)"));
  assert.ok(style.includes('transition: opacity 120ms ease-out;'));
  assert.ok(style.includes('transform: translateY(-4px) scale(0.96);'));
  assert.ok(style.includes('transition: transform 220ms var(--ease-spring);'));
  assert.ok(style.includes('.cmd-item {\n  transition: background 0.08s ease-out'));
  assert.ok(style.includes('.cmd-item.selected, .cmd-item:hover { background: var(--hover-tint);'));

  // Panel 3 — reading drawer: 320ms spring slide + mobile pull-to-close with threshold + reduced-motion fade.
  assert.ok(style.includes('transition: transform var(--dur-sheet, 320ms) var(--ease-spring)'));
  assert.ok(style.includes('.reader-drawer.is-pulling {\n  transition: none;'));
  assert.ok(app.includes("drawer.classList.add('is-pulling')"));
  assert.ok(app.includes("drawer.classList.add('is-pull-closing')"));
  assert.ok(app.includes('const threshold = Math.min(140, Math.max(72, drawer.getBoundingClientRect().height * 0.22));'));
  assert.ok(app.includes("(prefers-reduced-motion: reduce)"));
  assert.ok(style.includes('transition: opacity 120ms ease-out !important;'));
  assert.ok(app.includes("if (wasOpen) restoreFocusAfterOverlay();"));

  // Panel 4 — note modal: blur fade 200ms + 0.97→1 scale + mobile bottom sheet + native validation.
  assert.ok(style.includes('transition: opacity 200ms ease-out, backdrop-filter 200ms ease-out'));
  assert.ok(style.includes('transform: translateY(4px) scale(0.97);'));
  assert.ok(style.includes('backdrop-filter: blur(8px);'));
  assert.ok(style.includes('border-radius: 16px 16px 0 0;'));
  assert.ok(html.includes('id="note-title" placeholder="例如：Cursor Rules 最佳实践" required'));
  assert.ok(html.includes('id="note-content" rows="10" required'));
  assert.ok(app.includes("$('note-form').addEventListener('submit'"));

  // Panel 5 — cards: 150ms hover lift, native checkbox compare with visible focus, bookmark aria-pressed.
  assert.ok(style.includes('.tool-card,\n.project-card {\n  transition: transform 150ms var(--ease-nordic)'));
  assert.ok(style.includes('transform: translateY(-2px);'));
  assert.ok(style.includes('.compare-toggle-btn:focus-within'));
  assert.ok(app.includes('<label class="compare-toggle-btn${isCompared ? \' selected\' : \'\'}"><input type="checkbox" class="compare-toggle-input" data-compare='));
  assert.ok(app.includes("const compareInput = e.target.closest('.compare-toggle-input');"));
  assert.ok(app.includes("btn.setAttribute('aria-pressed', saved ? 'true' : 'false');"));
  assert.ok(app.includes('aria-pressed="${isSaved ? \'true\' : \'false\'}"'));
  assert.ok(html.includes('id="drawer-bookmark-btn" type="button" aria-pressed="false"'));

  // Item 6 — reader tabs: stretch labels + sliding indicator + ARIA tabs + arrow keys.
  assert.ok(html.includes('<span class="wb-tab-indicator" aria-hidden="true"></span>'));
  assert.equal((html.match(/class="wb-tab-label-short"/g) || []).length, 3);
  assert.equal((html.match(/class="wb-tab-label-full"/g) || []).length, 3);
  assert.ok(html.includes('id="wb-tab-inspect" aria-selected="true" aria-controls="wb-panel-inspect" tabindex="0" data-wb-tab="inspect" aria-label="阅读"'));
  assert.ok(html.includes('id="wb-tab-prompt" aria-selected="false" aria-controls="wb-panel-prompt" tabindex="-1" data-wb-tab="prompt" aria-label="Prompt 拼装"'));
  assert.ok(html.includes('id="wb-tab-rag" aria-selected="false" aria-controls="wb-panel-rag" tabindex="-1" data-wb-tab="rag" aria-label="本地 RAG"'));
  assert.ok(wbCss.includes('.wb-tab-label {\n  display: inline-grid;'));
  assert.ok(wbCss.includes('.wb-tab-label-short,\n.wb-tab-label-full {\n  grid-area: 1 / 1;'));
  assert.ok(wbCss.includes('transition: max-width 0.34s var(--ease-nordic), opacity 0.24s var(--ease-nordic);'));
  assert.ok(wbCss.includes('.wb-tab-btn.is-active .wb-tab-label-short {\n  max-width: 0;'));
  assert.ok(wbCss.includes('.wb-tab-btn.is-active .wb-tab-label-full {\n  max-width: 8em;'));
  assert.ok(wbCss.includes('.wb-tab-indicator {\n  position: absolute;'));
  assert.ok(wbCss.includes('transition: transform 0.34s var(--ease-nordic), width 0.34s var(--ease-nordic)'));
  assert.ok(wb.includes('function positionTabIndicator(') && wb.includes('function followTabIndicator('));
  assert.ok(wb.includes("list?.querySelector('.wb-tab-indicator')"));
  assert.ok(wb.includes("const tabEl = e.target.closest('[data-wb-tab]');"));

  // Item 7 — scope bar: persistent sliding thumb, count bounce, aria-pressed, Left/Right arrows.
  assert.ok(wbCss.includes('.wb-scope-indicator {\n  position: absolute;'));
  assert.ok(wbCss.includes('transition: transform 0.42s var(--ease-nordic), width 0.42s var(--ease-nordic)'));
  assert.ok(wbCss.includes('@keyframes scopeCountPop') && wbCss.includes('.wb-scope-pill.is-popping .wb-scope-count'));
  assert.ok(wb.includes('function positionScopeIndicator('));
  assert.ok(wb.includes("let indicator = els.scopeBar.querySelector('.wb-scope-indicator');"));
  assert.ok(wb.includes("indicator.className = 'wb-scope-indicator';"));
  assert.ok(wb.includes("indicator.setAttribute('aria-hidden', 'true');"));
  assert.ok(wb.includes("const scopeEl = e.target.closest('.wb-scope-pill');"));
  assert.ok(wb.includes("if (scopeEl && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key))"));
  assert.ok(wb.includes('aria-pressed="${active}"'));
  assert.ok(wb.includes('aria-pressed="${wbState.savedOnly}"'));
  assert.ok(wb.includes('pendingScopePop = true;'));

  // Reduced motion: stretch labels, sliding thumb, and count bounce are disabled explicitly.
  const rmBlock = wbCss.slice(wbCss.indexOf('@media (prefers-reduced-motion: reduce) {\n  .wb-tab-indicator'));
  assert.ok(rmBlock.includes('.wb-tab-indicator,'));
  assert.ok(rmBlock.includes('.wb-tab-label-short,'));
  assert.ok(rmBlock.includes('.wb-tab-label-full,'));
  assert.ok(rmBlock.includes('.wb-scope-indicator,'));
  assert.ok(rmBlock.includes('transition: none !important;'));
  assert.ok(rmBlock.includes('animation: none !important;'));

  // Project-token focus ring on the scope pills stays intact.
  assert.ok(wbCss.includes('.wb-scope-pill:focus-visible,'));
  assert.ok(wbCss.includes('.wb-tab-btn:focus-visible,'));
});

test('v53 item 6 stretch-label 360px contract: no wrap, stable container width, no squeeze clipping', () => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const html = read('index.html');
  const wbCss = read('workbench.css');

  // Three real tab buttons inside one tablist; the indicator is decorative only.
  assert.equal((html.match(/role="tab"/g) || []).length >= 3, true);
  assert.ok(html.includes('<div class="wb-inspector-tabs" role="tablist" aria-label="工作台面板">'));
  assert.equal((html.match(/data-wb-tab="/g) || []).length, 3);

  // Base button never wraps and never shrinks; labels are single-line grid overlays
  // so swapping short ↔ full text can never change the strip's height or wrap.
  const baseBtn = wbCss.slice(wbCss.indexOf('.wb-tab-btn {'), wbCss.indexOf('.wb-tab-btn svg {'));
  assert.ok(baseBtn.includes('white-space: nowrap;'));
  assert.ok(baseBtn.includes('flex-shrink: 0;'));
  assert.ok(wbCss.includes('.wb-tab-label-short,\n.wb-tab-label-full {\n  grid-area: 1 / 1;\n  display: block;\n  white-space: nowrap;\n  overflow: hidden;'));

  // At <=560px the tablist spans the full row (stable width) and the compact
  // labels fit three tabs inside 360px: 60 + 60 + 58 + gaps/padding < 300px.
  const narrowIdx = wbCss.indexOf('@media (max-width: 560px) {\n  .workspace {\n    padding-top: 12px !important;');
  assert.ok(narrowIdx > 0, 'mobile <=560 inspector rule found');
  const narrow = wbCss.slice(narrowIdx, narrowIdx + 900);
  assert.ok(narrow.includes('.wb-inspector-tabs {\n    width: 100%;'));
  assert.ok(narrow.includes('flex: 1 1 auto;'));
  assert.ok(narrow.includes('font-size: 12px;'));
  assert.ok(!/white-space:\s*normal/.test(narrow), 'mobile tabs never wrap');

  // Full labels stay short enough for 360px: the longest is "Prompt 拼装" (≤ 8em cap).
  const fullLabels = [...html.matchAll(/class="wb-tab-label-full">([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(fullLabels, ['阅读', 'Prompt 拼装', '本地 RAG']);
  assert.ok(wbCss.includes('max-width: 8em;'));
  assert.ok(wbCss.includes('overflow: hidden;'));

  // Coarse pointers keep the 44px floor on both tab controls and scope pills.
  assert.ok(wbCss.includes('.wb-scope-pill,\n  .wb-tab-btn,\n  .wb-tag-chip {\n    min-height: 44px;'));
});

test('v53 motion batch 2 (items 8-12): news skeleton switch, bookmark jelly, refresh ring, save-note capsule, calm bottom toast', () => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const html = read('index.html');
  const style = read('style.css');
  const app = read('js/app.js');
  const wb = read('js/workbench.js');

  // Item 8 — feed skeleton switch: 4 same-height aria-hidden skeletons, aria-busy, fade out/in.
  assert.equal((html.match(/class="news-skeleton" aria-hidden="true"/g) || []).length, 4);
  assert.ok(html.includes('class="news-feed news-feed-skeleton-enter" id="grid-news" aria-busy="true" data-feed-state="skeleton"'));
  assert.ok(style.includes('.news-skeleton {\n  height: 132px;\n  justify-content: center;\n}'));
  assert.ok(style.includes('.news-feed.is-fading-out {'));
  assert.ok(style.includes('animation: newsSkeletonIn 260ms var(--ease-nordic) both;'));
  assert.ok(style.includes('animation: newsItemFadeIn 300ms var(--ease-nordic) backwards;'));
  assert.ok(app.includes("feed.setAttribute('aria-busy', newsBusy ? 'true' : 'false');"));
  assert.ok(app.includes('news-feed-skeleton-enter'));
  assert.ok(app.includes('news-feed-enter'));
  assert.ok(app.includes('feed.dataset.fadeToken = token;'));
  assert.ok(app.includes('newsRefreshing: false,'));

  // Item 9 — bookmark star jelly: single restrained bounce, reverse on unstar, aria-pressed.
  assert.ok(style.includes('@keyframes bookmarkJelly {'));
  assert.ok(style.includes('@keyframes bookmarkJellyOut {'));
  assert.ok(style.includes('animation: bookmarkJelly 440ms var(--ease-spring) 1;'));
  assert.ok(style.includes('animation: bookmarkJellyOut 340ms var(--ease-nordic) 1;'));
  assert.ok(app.includes('function playBookmarkJelly(btn, saved) {'));
  assert.ok(app.includes("btn.classList.add(saved ? 'is-jelly' : 'is-jelly-out');"));
  assert.ok(app.includes("playBookmarkJelly(btn, saved);"));
  assert.ok(wb.includes("jellyTarget.classList.add(nowSaved ? 'is-jelly' : 'is-jelly-out');"));

  // Item 10 — news refresh ring: button + aria-busy, disabled while loading, visible 「刷新中…」.
  assert.ok(html.includes('id="news-refresh-btn" type="button" title="强制刷新" aria-busy="false"'));
  assert.ok(html.includes('<span class="refresh-label">刷新</span>'));
  assert.ok(style.includes('#news-refresh-btn.is-loading .refresh-icon { animation: spin 0.9s linear infinite; }'));
  assert.ok(style.includes('#news-refresh-btn:disabled { cursor: progress; opacity: 0.78; }'));
  assert.ok(app.includes("if (btn.disabled || state.newsRefreshing) return;"));
  assert.ok(app.includes("btn.setAttribute('aria-busy', 'true');"));
  assert.ok(app.includes("if (label) label.textContent = '刷新中…';"));
  assert.ok(app.includes("btn.setAttribute('aria-busy', 'false');"));
  assert.ok(app.includes("if (label) label.textContent = '刷新';"));

  // Item 11 — news save-note capsule: press scale → 「已存」 + check, aria-pressed, existing toast, 44px coarse.
  assert.ok(style.includes('.news-save-note-btn:active { transform: scale(0.975); }'));
  assert.ok(style.includes('.news-save-note-btn[aria-pressed="true"] .news-save-note-check {'));
  assert.ok(style.includes('border-radius: 999px;'));
  assert.ok(app.includes("const newsNoteId = (item) => `local-news-${item.id || item._key || ''}`;"));
  assert.ok(app.includes('aria-pressed="${isNoteSaved ? \'true\' : \'false\'}"'));
  assert.ok(app.includes('news-save-note-check'));
  assert.ok(app.includes("isNoteSaved ? '已存' : '存笔记'"));
  assert.ok(app.includes("showToast('已将资讯转存为本地笔记'"));

  // Item 12 — calm bottom toast: pill, auto-dismiss, hover/focus pause, aria-live + role=status, reduced-motion fade.
  assert.ok(html.includes('<div class="toast-stack" id="toast-stack" role="status" aria-live="polite" aria-atomic="false"></div>'));
  assert.ok(style.includes('.toast-stack {\n  left: 0;\n  right: 0;\n  bottom: 22px;'));
  assert.ok(style.includes('border-radius: 999px;'));
  assert.ok(style.includes('.toast.is-leaving {'));
  assert.ok(style.includes('@keyframes toastPillIn {'));
  assert.ok(app.includes("el.addEventListener('mouseenter', pause);"));
  assert.ok(app.includes("el.addEventListener('mouseleave', resume);"));
  assert.ok(app.includes("el.addEventListener('focusin', pause);"));
  assert.ok(app.includes("el.addEventListener('focusout', (e) => {"));
  assert.ok(app.includes("if (!el.contains(e.relatedTarget)) resume();"));
  assert.ok(!app.includes('btn.focus()') && !app.includes('el.focus()'), 'toast never steals focus');

  // Coarse pointers: 44px floor for bookmark, save-note, refresh, toast action.
  assert.ok(style.includes('.card-bookmark,\n  .news-save-note-btn,\n  #news-refresh-btn,\n  .toast-action {\n    min-height: 44px;'));
  assert.ok(style.includes('.card-bookmark {\n    min-width: 44px;\n  }'));

  // Reduced motion: skeleton fade/opacity only, jelly + ring disabled, toast fade only.
  const rmIdx = style.indexOf('@media (prefers-reduced-motion: reduce) {\n  .news-feed.news-feed-enter .news-item');
  assert.ok(rmIdx > 0, 'batch 2 reduced-motion block present');
  const rm = style.slice(rmIdx);
  assert.ok(rm.includes('animation: newsFadeOnly 0.2s ease-out backwards !important;'));
  assert.ok(rm.includes('animation: skelBreath 1.8s ease-in-out infinite !important;'));
  assert.ok(rm.includes('.card-bookmark.is-jelly svg,'));
  assert.ok(rm.includes('animation: none !important;'));
  assert.ok(rm.includes('#news-refresh-btn.is-loading .refresh-icon {\n    animation: none !important;'));
  assert.ok(rm.includes('.toast.is-leaving {\n    transform: none !important;'));
});
