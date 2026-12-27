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
