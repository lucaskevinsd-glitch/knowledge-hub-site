import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  sanitizeSkillSlug,
  sanitizeTargetFilename,
  getStudioFilename,
  compileSkillMarkdown
} from '../js/skill-builder.js';
import {
  normalizeHex,
  pickReadableTextColor,
  encodeBase64Utf8,
  decodeBase64Utf8,
  contrastRatio
} from '../js/toolbox.js';
import {
  clampTooltipPosition,
  exceededDragThreshold
} from '../js/graph.js';
import {
  filterFlashcards
} from '../js/flashcards.js';
import {
  estimateDiagramBoxWidth,
  renderDiagramSvg,
  resolveDiagramSvgForExport
} from '../js/diagram.js';
import {
  computeZoomCamera,
  computeCanvasBounds,
  findDropTargetNodeId
} from '../js/canvas.js';
import {
  sanitizeTaskList,
  filterTasksByPriority,
  moveTaskInList
} from '../js/tasks.js';
import {
  escapeInlineScript,
  escapeInlineStyle,
  buildSandboxHtml
} from '../js/sandbox.js';
import {
  autocompleteTerminalInput
} from '../js/terminal.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('skill-builder sanitizes slugs and computes dynamic studio filenames safely', () => {
  assert.equal(sanitizeSkillSlug('  My Skill!! '), 'my-skill');
  assert.equal(sanitizeSkillSlug('---中文---'), 'custom-skill');
  assert.equal(sanitizeSkillSlug(''), 'custom-skill');

  assert.equal(sanitizeTargetFilename('  .cursorrules '), '.cursorrules');
  assert.equal(sanitizeTargetFilename('bad/path:name.md'), 'bad-path-name.md');
  assert.equal(sanitizeTargetFilename('   '), 'AGENTS.md');

  assert.equal(getStudioFilename('skill', { slug: 'Lab Polish' }, {}), 'lab-polish.md');
  assert.equal(getStudioFilename('rules', {}, { targetFile: 'CLAUDE.md' }), 'CLAUDE.md');

  const md = compileSkillMarkdown({ slug: '!!!', title: 'Test' });
  assert.match(md, /^---\nname: custom-skill\n/);
});

test('toolbox normalizes 3/6-digit hex, picks readable swatch foreground, and handles UTF-8 Base64', () => {
  assert.equal(normalizeHex('#F50'), '#ff5500');
  assert.equal(normalizeHex('f59e0b'), '#f59e0b');
  assert.equal(normalizeHex('not-a-hex'), null);

  assert.equal(pickReadableTextColor('#0f172a'), '#ffffff');
  assert.equal(pickReadableTextColor('#f8fafc'), '#0b0c0e');
  assert.ok(contrastRatio('#0f172a', pickReadableTextColor('#0f172a')) >= 7);
  assert.ok(contrastRatio('#f8fafc', pickReadableTextColor('#f8fafc')) >= 7);

  const sample = 'VIBE.KB 知识库 🚀 & 100% UTF-8';
  const encoded = encodeBase64Utf8(sample);
  assert.equal(decodeBase64Utf8(encoded), sample);

  // URL-safe base64 without padding
  const urlSafe = encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(decodeBase64Utf8(urlSafe), sample);
  assert.equal(decodeBase64Utf8(''), '');
});

test('graph clamps tooltips within viewport bounds and applies pointer drag thresholds', () => {
  const bottomRight = clampTooltipPosition({
    sx: 370,
    sy: 360,
    canvasWidth: 380,
    canvasHeight: 380,
    tooltipWidth: 260,
    tooltipHeight: 72
  });
  assert.ok(bottomRight.left >= 12 && bottomRight.left + 260 <= 380 - 12);
  assert.ok(bottomRight.top >= 12 && bottomRight.top + 72 <= 380 - 12);

  const topLeft = clampTooltipPosition({
    sx: 5,
    sy: 5,
    canvasWidth: 380,
    canvasHeight: 380,
    tooltipWidth: 260,
    tooltipHeight: 72
  });
  assert.equal(topLeft.left, 21);
  assert.equal(topLeft.top, 12);

  // Small jitter does not count as drag
  assert.equal(exceededDragThreshold(100, 100, 102, 102, 'mouse'), false);
  assert.equal(exceededDragThreshold(100, 100, 105, 100, 'mouse'), true);
  assert.equal(exceededDragThreshold(100, 100, 105, 104, 'touch'), false);
  assert.equal(exceededDragThreshold(100, 100, 108, 100, 'touch'), true);
});

test('lab modules wire state persistence, accessible tabs, and hidden-canvas pause', () => {
  const sbSrc = fs.readFileSync(path.join(ROOT, 'js', 'skill-builder.js'), 'utf8');
  const tbSrc = fs.readFileSync(path.join(ROOT, 'js', 'toolbox.js'), 'utf8');
  const grSrc = fs.readFileSync(path.join(ROOT, 'js', 'graph.js'), 'utf8');

  assert.match(sbSrc, /#sf-filename/);
  assert.match(sbSrc, /#sf-reset-btn/);
  assert.match(sbSrc, /role="tablist"/);

  assert.match(tbSrc, /toolState/);
  assert.match(tbSrc, /pickReadableTextColor/);
  assert.match(tbSrc, /#tb-codec-swap/);
  assert.match(tbSrc, /ArrowRight/);

  assert.match(grSrc, /document\.hidden/);
  assert.match(grSrc, /ResizeObserver/);
  assert.match(grSrc, /exceededDragThreshold/);
  assert.match(grSrc, /clampTooltipPosition/);
  assert.match(grSrc, /role.*application/);
});

test('flashcards filterFlashcards separates unmastered cards cleanly', () => {
  const cards = [
    { id: 'c1', front: 'Q1', back: 'A1' },
    { id: 'c2', front: 'Q2', back: 'A2' },
    { id: 'c3', front: 'Q3', back: 'A3' }
  ];
  const ratings = { c1: 3, c2: 2, c3: 1 };

  assert.equal(filterFlashcards(cards, ratings, 'all').length, 3);
  assert.deepEqual(
    filterFlashcards(cards, ratings, 'unmastered').map(c => c.id),
    ['c2', 'c3']
  );
  assert.deepEqual(filterFlashcards(cards, { c1: 3, c2: 3, c3: 3 }, 'unmastered'), []);
});

test('diagram sizes boxes dynamically, routes cyclic back-edges, and resolves CSS variables on export', () => {
  const narrow = estimateDiagramBoxWidth([{ label: 'API', sub: 'REST' }]);
  const wide = estimateDiagramBoxWidth([{ label: 'Cloudflare Workers Edge Gateway', sub: '全球边缘节点路由' }]);
  assert.equal(narrow, 166);
  assert.ok(wide > narrow && wide <= 264);

  const cyclicSvg = renderDiagramSvg('A [起点] -> B [处理]\nB -> A', 'LR');
  assert.match(cyclicSvg, /data-edge-kind="back"/);
  assert.match(cyclicSvg, /stroke-dasharray="5 4"/);
  assert.match(cyclicSvg, /var\(--bg-elevated/);

  const exported = resolveDiagramSvgForExport(cyclicSvg, {
    accent: '#d97706',
    bgElevated: '#ffffff',
    textPrimary: '#111827',
    textMuted: '#4b5563',
    borderSubtle: '#e5e7eb'
  });
  assert.doesNotMatch(exported, /var\(--/);
  assert.match(exported, /#ffffff/);
  assert.match(exported, /#d97706/);
});

test('spatial canvas zooms around anchor, normalizes negative export bounds, and resolves touch drop targets', () => {
  const zoomed = computeZoomCamera({
    cam: { x: 20, y: 20, scale: 1 },
    nextScale: 1.5,
    anchorX: 320,
    anchorY: 200
  });
  // World coordinate under anchor stays invariant after zoom
  const worldBeforeX = (320 - 20) / 1;
  const worldAfterX = (320 - zoomed.x) / zoomed.scale;
  assert.ok(Math.abs(worldBeforeX - worldAfterX) < 1e-6);
  assert.equal(zoomed.scale, 1.5);

  const bounds = computeCanvasBounds(
    [
      { id: 'a', x: -120, y: -80, w: 240 },
      { id: 'b', x: 300, y: 200, w: 240 }
    ],
    () => 120,
    50
  );
  assert.equal(bounds.minX, -170);
  assert.equal(bounds.minY, -130);
  assert.ok(bounds.width >= 760);
  assert.ok(bounds.height >= 500);

  const fakeNode = {
    getAttribute: (attr) => (attr === 'data-sc-node' ? 'n-target' : null)
  };
  const fakeDoc = {
    elementFromPoint: () => ({
      closest: (sel) => (sel === '[data-sc-node]' ? fakeNode : null)
    })
  };
  assert.equal(findDropTargetNodeId(100, 120, null, fakeDoc), 'n-target');
});

test('flashcards, diagram, and canvas wire keyboard a11y, in-place dir toggle, and overflow-visible wires', () => {
  const fcSrc = fs.readFileSync(path.join(ROOT, 'js', 'flashcards.js'), 'utf8');
  const dgSrc = fs.readFileSync(path.join(ROOT, 'js', 'diagram.js'), 'utf8');
  const cvSrc = fs.readFileSync(path.join(ROOT, 'js', 'canvas.js'), 'utf8');

  assert.match(fcSrc, /#fc-filter-toggle/);
  assert.match(fcSrc, /#fc-delete-custom/);
  assert.match(fcSrc, /syncFaceA11y/);
  assert.match(fcSrc, /ArrowLeft/);

  assert.match(dgSrc, /syncDirButtons/);
  assert.match(dgSrc, /aria-pressed/);
  assert.match(dgSrc, /resolveDiagramSvgForExport/);

  assert.match(cvSrc, /overflow:visible/);
  assert.match(cvSrc, /findDropTargetNodeId/);
  assert.match(cvSrc, /zoomAroundCenter/);
  assert.match(cvSrc, /#sc-reset-default/);
});

test('kanban preserves intentional empty lists, sanitizes invalid entries, and filters by priority', () => {
  assert.deepEqual(sanitizeTaskList([]), []);
  const cleaned = sanitizeTaskList([
    { id: 't-a', title: '  Ship v38 ', tag: '', priority: 'INVALID', col: 'nope' },
    { id: 't-a', title: 'Duplicate id', tag: 'UI', priority: 'P0', col: 'done' },
    { id: 't-empty', title: '   ' }
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].title, 'Ship v38');
  assert.equal(cleaned[0].tag, 'Vibe');
  assert.equal(cleaned[0].priority, 'P1');
  assert.equal(cleaned[0].col, 'backlog');
  assert.notEqual(cleaned[0].id, cleaned[1].id);

  assert.equal(filterTasksByPriority(cleaned, 'P0').length, 1);
  assert.equal(filterTasksByPriority(cleaned, 'ALL').length, 2);

  // Invalid target column does not corrupt task state
  const untouched = moveTaskInList(cleaned, cleaned[0].id, 'invalid-col');
  assert.equal(untouched[0].col, 'backlog');
});

test('sandbox escapes inline script/style closing tags and safely formats circular/error logs', () => {
  assert.equal(escapeInlineScript("const s = '</SCRIPT>';"), "const s = '<\\/script>';");
  assert.equal(escapeInlineStyle('/* </Style> */'), '/* <\\/style> */');

  const srcdoc = buildSandboxHtml(
    { html: '<div id="x"></div>', css: 'body{/* </style> */}', js: "console.log('</script>');" },
    { includeBridge: true }
  );
  assert.match(srcdoc, /unhandledrejection/);
  assert.match(srcdoc, /\[Circular\]/);
  assert.doesNotMatch(srcdoc, /console\.log\('<\/script>'\)/i);

  const exported = buildSandboxHtml(
    { html: '<p>hi</p>', css: 'p{color:red}', js: "const t = '</script>';" },
    { includeBridge: false }
  );
  assert.doesNotMatch(exported, /__vibeSandboxLog/);
  assert.match(exported, /const t = '<\\\/script>';/);
});

test('terminal autocomplete skips empty input and completes commands, ls kinds, and goto views', () => {
  assert.equal(autocompleteTerminalInput(''), null);
  assert.equal(autocompleteTerminalInput('   '), null);
  assert.equal(autocompleteTerminalInput('se'), 'search ');
  assert.equal(autocompleteTerminalInput('ls sk'), 'ls skills');
  assert.equal(autocompleteTerminalInput('goto ca'), 'goto canvas');
  assert.equal(autocompleteTerminalInput('cd fl'), 'cd flashcards');
  assert.equal(autocompleteTerminalInput('goto zzz'), null);
});

test('tasks, sandbox, and terminal wire dragleave guard, message origin check, and stream cancellation', () => {
  const tkSrc = fs.readFileSync(path.join(ROOT, 'js', 'tasks.js'), 'utf8');
  const sbSrc = fs.readFileSync(path.join(ROOT, 'js', 'sandbox.js'), 'utf8');
  const tmSrc = fs.readFileSync(path.join(ROOT, 'js', 'terminal.js'), 'utf8');

  assert.match(tkSrc, /relatedTarget/);
  assert.match(tkSrc, /dataTransfer\.setData/);
  assert.match(tkSrc, /#kb-reset-defaults/);

  assert.match(sbSrc, /iframe\.contentWindow/);
  assert.match(sbSrc, /MAX_CONSOLE_LINES/);
  assert.match(sbSrc, /lastCodeSignature/);

  assert.match(tmSrc, /cancelStreams/);
  assert.match(tmSrc, /draftInput/);
  assert.match(tmSrc, /data-vt-query="\$\{escapeHtml\(arg\)\}"/);
  assert.match(tmSrc, /prefers-reduced-motion/);
});
