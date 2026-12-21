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
  pushTrail,
  computeWorkbenchHealth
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

test('index.html, workbench.css, and sw.js wire the live workbench cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'workbench.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  for (const id of [
    'wb-search-input',
    'wb-scope-bar',
    'wb-tag-bar',
    'wb-feed-list',
    'wb-panel-inspect',
    'wb-panel-prompt',
    'wb-panel-rag',
    'topbar-theme-btn'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing workbench DOM #${id}`);
  }
  assert.ok(html.includes('workbench.css'));
  assert.ok(!html.includes('overview-anchor-bar'), 'Redundant overview-anchor-bar should be removed');
  assert.ok(css.includes('@media (max-width: 960px)'));
  assert.ok(css.includes('@media (max-width: 560px)'));
  assert.match(css, /\.wb-inspector-tabs\s*\{[^}]*overflow-x:\s*auto/s, 'Inspector tabs should horizontally scroll when narrow');
  assert.match(css, /\.wb-tab-btn\s*\{[^}]*white-space:\s*nowrap/s, 'Inspector tab buttons must never wrap text');
  assert.ok(sw.includes('./workbench.css'));
  assert.ok(sw.includes('./js/workbench.js'));
  assert.ok(sw.includes('./js/workbench-model.js'));
});
