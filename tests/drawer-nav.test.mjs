import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mdToHtml } from '../js/markdown.js';
import {
  computeReadingProgress,
  selectTocHeadings,
  findActiveHeadingId,
  computeDrawerScrollTarget,
  shouldShowDrawerBackTop
} from '../js/drawer-nav.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('mdToHtml supports custom idPrefix so drawer headings never collide with workbench inspector IDs', () => {
  const sample = '## 一、概述\n\n内容段落。\n\n## 二、实践\n\n### 2.1 细节';
  const defaultOut = mdToHtml(sample);
  const drawerOut = mdToHtml(sample, { idPrefix: 'drawer-h-' });

  assert.match(defaultOut.html, /id="doc-h-0"/);
  assert.match(defaultOut.html, /id="doc-h-1"/);
  assert.match(drawerOut.html, /id="drawer-h-0"/);
  assert.match(drawerOut.html, /id="drawer-h-1"/);
  assert.match(drawerOut.html, /id="drawer-h-2"/);
  assert.doesNotMatch(drawerOut.html, /id="doc-h-/);

  // Invalid prefix falls back safely to doc-h-
  const unsafeOut = mdToHtml(sample, { idPrefix: '"><script>' });
  assert.match(unsafeOut.html, /id="doc-h-0"/);
});

test('computeReadingProgress clamps percentage cleanly across edge cases', () => {
  assert.equal(computeReadingProgress(0, 1000, 500), 0);
  assert.equal(computeReadingProgress(250, 1000, 500), 50);
  assert.equal(computeReadingProgress(500, 1000, 500), 100);
  assert.equal(computeReadingProgress(999, 1000, 500), 100);
  assert.equal(computeReadingProgress(-50, 1000, 500), 0);
  assert.equal(computeReadingProgress(100, 400, 600), 0);
});

test('selectTocHeadings prefers H2 sections and falls back to H2+H3 when needed', () => {
  const h2Two = [{ id: 'a' }, { id: 'b' }];
  const h23Four = [{ id: 'a' }, { id: 'a1' }, { id: 'b' }, { id: 'b1' }];
  assert.deepEqual(selectTocHeadings(h2Two, h23Four), h2Two);

  const h2One = [{ id: 'a' }];
  const h23Three = [{ id: 'a' }, { id: 'a1' }, { id: 'a2' }];
  assert.deepEqual(selectTocHeadings(h2One, h23Three), h23Three);

  assert.deepEqual(selectTocHeadings([{ id: 'only' }], [{ id: 'only' }]), []);
});

test('findActiveHeadingId tracks the active section as scrollTop advances', () => {
  const headings = [
    { id: 'drawer-h-0', top: 120 },
    { id: 'drawer-h-1', top: 480 },
    { id: 'drawer-h-2', top: 960 }
  ];

  assert.equal(findActiveHeadingId(headings, 0, 96), 'drawer-h-0');
  assert.equal(findActiveHeadingId(headings, 380, 96), 'drawer-h-0');
  assert.equal(findActiveHeadingId(headings, 400, 96), 'drawer-h-1');
  assert.equal(findActiveHeadingId(headings, 900, 96), 'drawer-h-2');
  assert.equal(findActiveHeadingId([], 200, 96), '');
});

test('computeDrawerScrollTarget and shouldShowDrawerBackTop compute accurate drawer scroll behavior', () => {
  // Container top at 60px, currently scrolled 100px, heading currently at 320px in viewport
  // Exact target: 100 + (320 - 60) - 20 = 340
  assert.equal(computeDrawerScrollTarget(60, 100, 320, 20), 340);
  // Clamps to 0 at top of document
  assert.equal(computeDrawerScrollTarget(60, 0, 70, 20), 0);

  assert.equal(shouldShowDrawerBackTop(0), false);
  assert.equal(shouldShowDrawerBackTop(279), false);
  assert.equal(shouldShowDrawerBackTop(280), true);
  assert.equal(shouldShowDrawerBackTop(640), true);
});

test('index.html, app.js, and style.css wire sticky drawer TOC, progress readout, back-top, and Escape menu layering', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(rootDir, 'js', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'style.css'), 'utf8');

  assert.match(html, /id="drawer-progress-pct"/);
  assert.match(html, /class="drawer-toc-bar" id="drawer-toc"/);
  assert.match(html, /id="drawer-back-top"/);
  assert.match(html, /id="drawer-more-btn"[^>]*aria-expanded="false"/);

  assert.match(appJs, /mdToHtml\(rawMd,\s*\{\s*idPrefix:\s*'drawer-h-'\s*\}\)/);
  assert.match(appJs, /syncDrawerScrollState/);
  assert.match(appJs, /setDrawerMoreMenu/);
  assert.match(appJs, /tocBtn\.closest\('#drawer-toc'\)/);

  assert.match(css, /\.drawer-toc-bar\s*\{/);
  assert.match(css, /\.toc-pill\.is-active/);
  assert.match(css, /\.drawer-back-top\s*\{/);
  assert.match(css, /html\[data-theme="light"\] \.drawer-back-top/);
});
