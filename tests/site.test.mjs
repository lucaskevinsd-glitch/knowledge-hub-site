import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml, estimateReadTime, highlightCode, mdToHtml } from '../js/markdown.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

test('data/knowledge.json has valid structured collections', () => {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'data/knowledge.json'), 'utf8'));
  assert.ok(Array.isArray(data.ai_skills) && data.ai_skills.length >= 5);
  assert.ok(Array.isArray(data.ai_tools) && data.ai_tools.length >= 6);
  assert.ok(Array.isArray(data.knowledge_base) && data.knowledge_base.length >= 6);
  assert.ok(Array.isArray(data.deployments) && data.deployments.length >= 4);

  for (const tool of data.ai_tools) {
    assert.ok(tool.title && tool.label && tool.tier && tool.bestFor, `tool ${tool.id} missing structured fields`);
  }
  for (const dep of data.deployments) {
    assert.ok(dep.title && dep.desc && Array.isArray(dep.stack), `deployment ${dep.id} missing fields`);
  }
});

test('data/fallback-news.json is a non-empty array', () => {
  const news = JSON.parse(fs.readFileSync(path.join(root, 'data/fallback-news.json'), 'utf8'));
  assert.ok(Array.isArray(news) && news.length > 50);
});

test('markdown engine escapes XSS and renders headings, tables, tasks, and syntax highlighted code', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.match(estimateReadTime('hello world'), /min read$/);

  const hl = highlightCode('const x = "vibe"; // ok', 'js');
  assert.ok(hl.includes('tok-keyword'));
  assert.ok(hl.includes('tok-string'));
  assert.ok(hl.includes('tok-comment'));

  const md = [
    '## Section One',
    '- [x] Done task',
    '- [ ] Open task',
    '',
    '| Key | Val |',
    '| --- | --- |',
    '| A | 1 |',
    '',
    '```js',
    'const ok = true;',
    '```'
  ].join('\n');

  const { html, codeBlocks } = mdToHtml(md);
  assert.ok(html.includes('<h2 id="doc-h-0">Section One</h2>'));
  assert.ok(html.includes('task-box checked'));
  assert.ok(html.includes('<table class="md-table">'));
  assert.ok(html.includes('tok-keyword'));
  assert.equal(codeBlocks.length, 1);
  assert.equal(codeBlocks[0].lang, 'js');
});

test('index.html wires ES module entry and all critical studio anchors', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('type="module" src="js/app.js'));
  const requiredIds = [
    'knowledge-graph-canvas',
    'prompt-template-list',
    'sb-editor',
    'sb-iframe',
    'sb-console',
    'heatmap-grid',
    'notes-reader-pane',
    'compare-dock',
    'compare-backdrop',
    'drawer-backdrop',
    'cmd-backdrop'
  ];
  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM element #${id}`);
  }
});

import { formatJsonSafe, estimateTokens, testRegexSafe, hexToRgb, contrastRatio } from '../js/toolbox.js';

test('toolbox utilities: JSON, tokens, regex, and WCAG contrast ratio', () => {
  const okJson = formatJsonSafe('{"a":1,"b":2}', 2);
  assert.equal(okJson.ok, true);
  assert.equal(okJson.keys, 2);
  assert.equal(formatJsonSafe('{bad}').ok, false);

  const tok = estimateTokens('你好世界 hello world');
  assert.equal(tok.cjk, 4);
  assert.ok(tok.tokens >= 6);
  assert.equal(tok.costs.length, 3);

  const rx = testRegexSafe('\\{\\{([^{}]+)\\}\\}', 'g', 'Hello {{name}} from {{city}}');
  assert.equal(rx.ok, true);
  assert.equal(rx.matches.length, 2);
  assert.ok(rx.highlighted.includes('<mark class="rx-hit">{{name}}</mark>'));
  assert.equal(testRegexSafe('[unclosed', 'g', 'abc').ok, false);

  assert.deepEqual(hexToRgb('#f59e0b'), { r: 245, g: 158, b: 11 });
  const ratio = contrastRatio('#f59e0b', '#0b0c0e');
  assert.ok(ratio > 8, `Expected high contrast ratio on obsidian, got ${ratio}`);
});

import { moveTaskInList } from '../js/tasks.js';

test('kanban task movement & PWA manifest integrity', () => {
  const sample = [{ id: '1', col: 'backlog' }, { id: '2', col: 'doing' }];
  const moved = moveTaskInList(sample, '1', 'done');
  assert.equal(moved[0].col, 'done');
  assert.equal(moved[1].col, 'doing');
  assert.equal(sample[0].col, 'backlog'); // immutable

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.short_name, 'VIBE.KB');
  assert.ok(fs.existsSync(path.join(root, 'assets/favicon.svg')));
});

import { parseDiagramDsl, renderDiagramSvg } from '../js/diagram.js';

test('architecture diagram DSL parser & vector SVG renderer + service worker', () => {
  const parsed = parseDiagramDsl('Client [Browser] -> API [Worker] -> DB [KV]');
  assert.equal(parsed.nodes.length, 3);
  assert.equal(parsed.edges.length, 2);
  assert.equal(parsed.nodes[0].sub, 'Browser');

  const svg = renderDiagramSvg('A [Start] -> B [End]', 'LR');
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('Start') && svg.includes('End') && svg.includes('dg-arrow'));
  assert.ok(fs.existsSync(path.join(root, 'sw.js')));
});

import { compileSkillMarkdown, compileProjectRules } from '../js/skill-builder.js';

test('skill forger compiles SKILL.md and project rules (AGENTS.md/.cursorrules) and markdown renders [[wiki-links]]', () => {
  const md = compileSkillMarkdown({
    slug: 'Test Skill!',
    title: 'My Skill',
    description: 'Desc',
    triggers: 'When testing',
    steps: ['Step A', 'Step B'],
    antiPatterns: ['Avoid X'],
    verifyCmd: 'npm test'
  });
  assert.ok(md.startsWith('---\nname: test-skill-\ndescription: Desc\n---'));
  assert.ok(md.includes('1. Step A') && md.includes('2. Step B'));
  assert.ok(md.includes('```bash\nnpm test\n```'));

  const rulesMd = compileProjectRules({
    projectName: 'Demo App',
    stack: 'Next.js 15, Tailwind',
    conventions: ['Use Zod'],
    protectedFiles: ['worker.mjs'],
    verifyCmd: 'npm test'
  });
  assert.ok(rulesMd.includes('# Demo App — AI Coding Agent Rules'));
  assert.ok(rulesMd.includes('`worker.mjs`'));
  assert.ok(rulesMd.includes('- Use Zod'));

  const rendered = mdToHtml('参考 [[AI 编程助手]] 获取更多信息');
  assert.ok(rendered.html.includes('data-wiki-link="AI 编程助手"'));
});

import { computeMasteryStats } from '../js/flashcards.js';

test('flashcards mastery stats calculation', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const stats = computeMasteryStats(cards, { a: 3, b: 2, c: 3 });
  assert.deepEqual(stats, { total: 4, mastered: 2, pct: 50 });
});

import { buildBezierPath } from '../js/canvas.js';
import { queryLocalRag } from '../js/terminal.js';

test('spatial canvas bezier wire path & local RAG semantic retrieval', () => {
  const pathStr = buildBezierPath(100, 50, 300, 150);
  assert.ok(pathStr.startsWith('M 100 50 C '));
  assert.ok(pathStr.endsWith('300 150'));

  const corpus = [
    { _key: 'note:1', _kind: 'note', title: 'Linear 深色 UI 视觉规范', desc: '1px 细线边框与纯白按钮', tags: ['Linear', 'CSS'] },
    { _key: 'note:2', _kind: 'note', title: 'Python 异步爬虫', desc: 'asyncio 并发抓取', tags: ['Python'] }
  ];
  const res = queryLocalRag('Linear 深色 UI 怎么设计', corpus);
  assert.equal(res.citations.length, 1);
  assert.equal(res.citations[0].key, 'note:1');
  assert.ok(res.answer.includes('[1] Linear 深色 UI 视觉规范'));
});

import { APP_VIEWS, resolveShortcut, parseHashRoute } from '../js/shortcuts.js';

test('keyboard shortcuts: browser combos, IME, inputs, modals and drawer are respected', () => {
  // Bare key opens a view.
  assert.deepEqual(resolveShortcut({ key: 'c' }), { type: 'view', view: 'canvas', preventDefault: true });
  assert.equal(resolveShortcut({ key: '?' , shiftKey: true }).type, 'open-shortcuts');

  // Browser/OS combos must never be hijacked (Ctrl+C copy, Ctrl+R reload, Ctrl+F find...).
  for (const key of ['c', 'r', 'f', 'p', 's', 'd', 'b', 't', 'h', 'g', 'n', 'q']) {
    assert.equal(resolveShortcut({ key, ctrlKey: true }), null, `Ctrl+${key} should pass through`);
    assert.equal(resolveShortcut({ key, metaKey: true }), null, `Cmd+${key} should pass through`);
    assert.equal(resolveShortcut({ key, altKey: true }), null, `Alt+${key} should pass through`);
  }
  // Ctrl/Cmd+K is the one combo we own: it toggles the command palette.
  assert.equal(resolveShortcut({ key: 'k', ctrlKey: true }).type, 'open-palette');
  assert.equal(resolveShortcut({ key: 'K', metaKey: true, inInput: true }).type, 'open-palette');
  assert.equal(resolveShortcut({ key: 'k', ctrlKey: true, paletteOpen: true }).type, 'close-palette');

  // IME composition, text inputs and open modals swallow shortcuts.
  assert.equal(resolveShortcut({ key: 'c', isComposing: true }), null);
  assert.equal(resolveShortcut({ key: 'c', inInput: true }), null);
  assert.equal(resolveShortcut({ key: 'c', modalOpen: true }), null);
  assert.equal(resolveShortcut({ key: 'n', modalOpen: true }), null);
  assert.equal(resolveShortcut({ key: 'Escape', modalOpen: true }).type, 'escape');

  // Drawer: arrows navigate only when available; other bare keys do nothing.
  assert.equal(resolveShortcut({ key: 'ArrowLeft', drawerOpen: true, canDrawerPrev: true }).type, 'drawer-prev');
  assert.equal(resolveShortcut({ key: 'ArrowRight', drawerOpen: true, canDrawerNext: false }), null);
  assert.equal(resolveShortcut({ key: 'c', drawerOpen: true }), null);
});

test('hash routing round-trips every app view, including the spatial canvas', () => {
  assert.ok(APP_VIEWS.includes('canvas'));
  for (const view of APP_VIEWS) {
    assert.deepEqual(parseHashRoute(`#/${view}`), { type: 'view', view });
  }
  assert.deepEqual(parseHashRoute('#/canvas'), { type: 'view', view: 'canvas' });
  assert.deepEqual(parseHashRoute('#/category/AI'), { type: 'category', category: 'AI' });
  assert.deepEqual(parseHashRoute('#/category/all'), { type: 'category', category: '全部' });
  assert.deepEqual(parseHashRoute('#/category/%E7%A7%91%E6%8A%80'), { type: 'category', category: '科技' });
  assert.deepEqual(parseHashRoute('#/unknown-view'), { type: 'view', view: 'overview' });
  assert.deepEqual(parseHashRoute(''), { type: 'view', view: 'overview' });
});

import { emptyStateHtml, heroStatsModel } from '../js/ui-state.js';

test('loading states never show fake zeros; empty states are actionable and escaped', () => {
  // Before any data arrives every counter is a pending placeholder, not 0.
  const loading = heroStatsModel({});
  assert.equal(loading.pending, true);
  assert.ok(loading.items.every(i => i.pending && i.value === null && !i.hidden));

  // Knowledge loaded but news still loading: 3 real numbers + 1 placeholder.
  const partial = heroStatsModel({ knowledgeLoaded: true, counts: { skills: 7, tools: 9, notes: 12, news: 80 } });
  assert.equal(partial.pending, true);
  assert.deepEqual(partial.items.map(i => [i.id, i.value, i.pending, i.hidden]), [
    ['skills', 7, false, false],
    ['tools', 9, false, false],
    ['notes', 12, false, false],
    ['news', null, true, false]
  ]);

  // Knowledge request failed: hide knowledge counters instead of showing 0.
  const failed = heroStatsModel({ knowledgeError: true, newsLoaded: true, counts: { news: 80 } });
  assert.equal(failed.error, true);
  assert.equal(failed.pending, false);
  assert.deepEqual(failed.items.map(i => [i.id, i.hidden]), [
    ['skills', true], ['tools', true], ['notes', true], ['news', false]
  ]);

  // Everything ready, including legitimate zero counts.
  const ready = heroStatsModel({ knowledgeLoaded: true, newsLoaded: true, counts: { skills: 0, tools: 2, notes: 3, news: 4 } });
  assert.equal(ready.pending, false);
  assert.equal(ready.items[0].value, 0);
  assert.equal(ready.items[0].pending, false);

  const html = emptyStateHtml({
    title: '没有 <匹配> 的笔记',
    desc: '试试清空搜索 & 重试',
    actions: [
      { label: '重新加载', action: 'retry-knowledge', primary: true },
      { label: '去锻造台', view: 'forge' }
    ]
  });
  assert.ok(html.includes('没有 &lt;匹配&gt; 的笔记'));
  assert.ok(html.includes('data-empty-action="retry-knowledge"'));
  assert.ok(html.includes('data-view="forge"'));
  assert.ok(html.includes('role="status"'));
  assert.ok(!html.includes('<匹配>'));
});

test('dark and light themes define WCAG AA contrast tokens and semantic reader prose styling', () => {
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const extractBlock = (selector) => {
    const idx = css.indexOf(selector);
    assert.ok(idx !== -1, `missing block ${selector}`);
    const open = css.indexOf('{', idx);
    const close = css.indexOf('}', open);
    return css.slice(open + 1, close);
  };
  const readHex = (block, name) => {
    const m = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(m, `missing hex token ${name}`);
    return m[1];
  };

  const dark = extractBlock(':root {');
  const light = extractBlock('html[data-theme="light"] {');

  for (const [label, block] of [['dark', dark], ['light', light]]) {
    const bg = readHex(block, '--bg');
    const drawerBg = readHex(block, '--drawer-bg');
    assert.ok(contrastRatio(readHex(block, '--text'), bg) >= 7, `${label} --text AAA contrast`);
    assert.ok(contrastRatio(readHex(block, '--text-secondary'), bg) >= 4.5, `${label} --text-secondary AA contrast`);
    assert.ok(contrastRatio(readHex(block, '--text-muted'), bg) >= 4.5, `${label} --text-muted AA contrast`);
    assert.ok(contrastRatio(readHex(block, '--prose-text'), drawerBg) >= 7, `${label} --prose-text AAA contrast`);
    assert.ok(contrastRatio(readHex(block, '--accent'), drawerBg) >= 4.5, `${label} --accent AA contrast`);
  }

  assert.ok(css.includes('background: var(--drawer-bg);'));
  assert.ok(css.includes('color: var(--prose-text);'));
  assert.ok(css.includes('.reader-drawer.wide .prose'));
});

test('UI UX Pro Max design system persisted and overlays/labs use semantic dual-theme tokens & mobile rules', () => {
  assert.ok(fs.existsSync(path.join(root, 'design-system/MASTER.md')));
  assert.ok(fs.existsSync(path.join(root, 'design-system/pages/overlays-and-labs.md')));

  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const extractBlock = (selector) => {
    const idx = css.indexOf(selector);
    assert.ok(idx !== -1, `missing block ${selector}`);
    const open = css.indexOf('{', idx);
    const close = css.indexOf('}', open);
    return css.slice(open + 1, close);
  };
  const readHex = (block, name) => {
    const m = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(m, `missing hex token ${name}`);
    return m[1];
  };

  const dark = extractBlock(':root {');
  const light = extractBlock('html[data-theme="light"] {');
  const requiredTokens = [
    '--dropdown-bg',
    '--terminal-bg',
    '--floating-pill-bg',
    '--canvas-bg',
    '--canvas-dot',
    '--btn-primary-bg',
    '--btn-primary-text',
    '--hover-tint',
    '--active-tint',
    '--subtle-tint',
    '--tag-find-text',
    '--tag-use-text',
    '--tag-keep-text'
  ];
  for (const [label, block] of [['dark', dark], ['light', light]]) {
    for (const token of requiredTokens) {
      assert.ok(block.includes(`${token}:`), `${label} theme missing ${token}`);
    }
    const surface = readHex(block, '--surface');
    for (const tagToken of ['--tag-find-text', '--tag-use-text', '--tag-keep-text']) {
      assert.ok(contrastRatio(readHex(block, tagToken), surface) >= 4.5, `${label} ${tagToken} AA contrast on surface`);
    }
  }

  // Overlays & Labs must consume semantic tokens and fix the scratchpad light-mode selector
  assert.ok(!css.includes('.scratchpad-drawer'), 'stale .scratchpad-drawer typo should be removed');
  assert.ok(css.includes('html[data-theme="light"] .scratchpad-popover'));
  assert.ok(css.includes('background: var(--terminal-bg);'));
  assert.ok(css.includes('background: var(--floating-pill-bg);'));
  assert.ok(css.includes('background-color: var(--canvas-bg);'));
  assert.ok(css.includes('.cmd-item.selected, .cmd-item:hover { background: var(--hover-tint);'));
  assert.ok(css.includes('max-height: calc(100dvh - 32px);'));
  assert.ok(css.includes('@media (pointer: coarse)'));
  assert.ok(css.includes('animation-duration: 0.01ms !important;'));
});
