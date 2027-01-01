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
  computeMagneticOffset,
  initHeroPosterCanvas,
  initMagneticButtons,
  triggerViewEntrance,
  staggerCards
} from '../js/motion.js';
import {
  clampTooltipPosition,
  exceededDragThreshold,
  createKnowledgeGraph
} from '../js/graph.js';
import {
  filterFlashcards,
  createFlashcards
} from '../js/flashcards.js';
import {
  estimateDiagramBoxWidth,
  renderDiagramSvg,
  resolveDiagramSvgForExport
} from '../js/diagram.js';
import {
  computeZoomCamera,
  computeCanvasBounds,
  findDropTargetNodeId,
  createSpatialCanvas
} from '../js/canvas.js';
import {
  sanitizeTaskList,
  filterTasksByPriority,
  moveTaskInList,
  createKanban
} from '../js/tasks.js';
import {
  escapeInlineScript,
  escapeInlineStyle,
  buildSandboxHtml,
  createSandbox
} from '../js/sandbox.js';
import {
  autocompleteTerminalInput,
  createVibeTerminal
} from '../js/terminal.js';
import {
  initOverviewAnchorBar,
  initCardSpecularSheen,
  initExternalProjectBadges
} from '../js/ui-polish.js';
import {
  normalizeSoundscapeMode,
  clampSoundscapeVolume,
  generateSeamlessNoiseSamples,
  createSoundscape
} from '../js/soundscape.js';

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
  assert.match(cyclicSvg, /var\(--surface-elevated/);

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

test('soundscape normalizes modes, clamps volumes, and builds clipped seamless noise loops', () => {
  assert.equal(normalizeSoundscapeMode('RAIN'), 'rain');
  assert.equal(normalizeSoundscapeMode(' brown '), 'brown');
  assert.equal(normalizeSoundscapeMode('drone'), 'drone');
  assert.equal(normalizeSoundscapeMode('unknown'), 'off');
  assert.equal(normalizeSoundscapeMode(null), 'off');

  assert.equal(clampSoundscapeVolume(0.5, 0.25), 0.5);
  assert.equal(clampSoundscapeVolume('0', 0.25), 0);
  assert.equal(clampSoundscapeVolume(-0.2, 0.25), 0);
  assert.equal(clampSoundscapeVolume(1.8, 0.25), 1);
  assert.equal(clampSoundscapeVolume(Number.NaN, 0.25), 0.25);
  assert.equal(clampSoundscapeVolume('', 0.25), 0.25);

  const pink = generateSeamlessNoiseSamples('pink', 4096, () => 0.9);
  const brown = generateSeamlessNoiseSamples('brown', 4096, () => 0.1);
  assert.equal(pink.length, 4096);
  assert.equal(brown.length, 4096);
  for (const s of pink) assert.ok(s >= -0.95 && s <= 0.95);
  for (const s of brown) assert.ok(s >= -0.95 && s <= 0.95);
  // End sample smoothly converges toward the start sample for click-free looping
  assert.ok(Math.abs(brown[brown.length - 1] - brown[0]) < 0.05);
});

test('soundscape handles missing AudioContext, caches noise buffers, avoids redundant restarts, and suspends on off', () => {
  // Missing / throwing AudioContext must keep mode as 'off'
  const unavailable = createSoundscape({
    AudioContextClass: class BrokenCtx {
      constructor() {
        throw new Error('NotAllowedError');
      }
    }
  });
  assert.equal(unavailable.setMode('rain'), 'off');
  assert.equal(unavailable.getMode(), 'off');
  assert.equal(unavailable.isPlaying(), false);

  let createBufferCalls = 0;
  let createBufferSourceCalls = 0;
  let suspendCalls = 0;
  let resumeCalls = 0;
  let closeCalls = 0;

  class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.sampleRate = 1000;
      this.currentTime = 1;
      this.destination = {};
    }
    resume() {
      resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      suspendCalls += 1;
      this.state = 'suspended';
      return Promise.resolve();
    }
    close() {
      closeCalls += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
    createGain() {
      return {
        gain: {
          value: 1,
          cancelScheduledValues() {},
          setValueAtTime(v) { this.value = v; },
          linearRampToValueAtTime(v) { this.value = v; },
          setTargetAtTime(v) { this.value = v; }
        },
        connect() {},
        disconnect() {}
      };
    }
    createBuffer(channels, len) {
      createBufferCalls += 1;
      const arr = new Float32Array(len);
      return { getChannelData: () => arr };
    }
    createBufferSource() {
      createBufferSourceCalls += 1;
      return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} };
    }
    createBiquadFilter() {
      return { type: '', frequency: { value: 0 }, connect() {}, disconnect() {} };
    }
    createOscillator() {
      return { type: '', frequency: { value: 0 }, detune: { value: 0 }, connect() {}, disconnect() {}, start() {}, stop() {} };
    }
  }

  const sc = createSoundscape({ AudioContextClass: MockAudioContext, fadeOutMs: 0, fadeInMs: 0 });
  assert.equal(sc.setMode('rain'), 'rain');
  assert.equal(sc.isPlaying(), true);
  assert.equal(createBufferCalls, 1);
  assert.equal(createBufferSourceCalls, 1);
  assert.equal(resumeCalls, 1);

  // Re-selecting the active mode does not tear down and restart audio
  assert.equal(sc.setMode('rain'), 'rain');
  assert.equal(createBufferSourceCalls, 1);

  // Switching to drone and back to rain reuses cached pink noise buffer
  assert.equal(sc.setMode('drone'), 'drone');
  assert.equal(sc.setMode('rain'), 'rain');
  assert.equal(createBufferCalls, 1);
  assert.equal(createBufferSourceCalls, 2);

  // Volume updates clamp and reject NaN without zeroing out
  assert.equal(sc.setVolume(0.6), 0.6);
  assert.equal(sc.setVolume('invalid'), 0.6);
  assert.equal(sc.getVolume(), 0.6);

  // Turning off suspends idle context
  assert.equal(sc.setMode('off'), 'off');
  assert.equal(sc.isPlaying(), false);
  assert.equal(suspendCalls, 1);

  sc.dispose();
  assert.equal(closeCalls, 1);
});

test('motion computeMagneticOffset clamps offsets and guards zero/invalid rects', () => {
  assert.deepEqual(computeMagneticOffset({ clientX: 50, clientY: 20, rect: null }), { dx: 0, dy: 0 });
  assert.deepEqual(computeMagneticOffset({ clientX: 50, clientY: 20, rect: { left: 0, top: 0, width: 0, height: 40 } }), { dx: 0, dy: 0 });

  // Center of button -> zero offset
  assert.deepEqual(
    computeMagneticOffset({ clientX: 150, clientY: 120, rect: { left: 100, top: 100, width: 100, height: 40 } }),
    { dx: 0, dy: 0 }
  );

  // Far beyond edges -> clamped to +-maxX/2, +-maxY/2
  assert.deepEqual(
    computeMagneticOffset({ clientX: 999, clientY: -500, rect: { left: 100, top: 100, width: 100, height: 40 }, maxX: 10, maxY: 8 }),
    { dx: 5, dy: -4 }
  );
});

test('motion hero canvas respects reduced-motion, pauses when hidden, and cleans up on destroy', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  let rafCalls = 0;
  let cancelCalls = 0;
  let drawCalls = 0;
  const winListeners = new Map();
  const docListeners = new Map();
  const canvasListeners = new Map();

  let reduced = true;
  globalThis.window = {
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: reduced }),
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (winListeners.get(ev) === fn) winListeners.delete(ev); }
  };
  globalThis.document = {
    hidden: false,
    documentElement: { getAttribute: () => 'dark' },
    addEventListener: (ev, fn) => docListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (docListeners.get(ev) === fn) docListeners.delete(ev); }
  };
  globalThis.requestAnimationFrame = () => ++rafCalls;
  globalThis.cancelAnimationFrame = () => { cancelCalls += 1; };

  const mockCtx = {
    setTransform() {},
    clearRect() { drawCalls += 1; },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    arc() {},
    setLineDash() {},
    fill() {},
    fillText() {}
  };
  const mockCanvas = {
    isConnected: true,
    width: 0,
    height: 0,
    getContext: () => mockCtx,
    getBoundingClientRect: () => ({ width: 320, height: 240, left: 0, top: 0 }),
    addEventListener: (ev, fn) => canvasListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (canvasListeners.get(ev) === fn) canvasListeners.delete(ev); }
  };

  try {
    // Null/missing context returns safe no-op handle without throwing
    const safeNull = initHeroPosterCanvas({ getContext: () => null });
    assert.equal(typeof safeNull.destroy, 'function');

    // Reduced-motion renders one static frame with zero RAF loop
    const handle1 = initHeroPosterCanvas(mockCanvas);
    assert.equal(drawCalls, 1);
    assert.equal(rafCalls, 0);

    // Non-reduced mode starts RAF; re-initializing same canvas cleans up previous listeners first
    reduced = false;
    const handle2 = initHeroPosterCanvas(mockCanvas);
    assert.equal(rafCalls, 1);

    // Hidden document pauses RAF loop
    globalThis.document.hidden = true;
    docListeners.get('visibilitychange')();
    assert.equal(cancelCalls, 1);

    handle2.destroy();
    assert.equal(winListeners.size, 0);
    assert.equal(docListeners.size, 0);
    assert.equal(canvasListeners.size, 0);
    handle1.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('motion magnetic buttons and batched staggerCards avoid leaks, touch jitter, and layout thrashing', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;

  const docListeners = new Map();
  let reduced = false;
  let offsetReads = 0;

  const makeCard = () => {
    const classes = new Set(['card-reveal']);
    const styles = new Map();
    return {
      classes,
      styles,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c)
      },
      style: {
        setProperty: (k, v) => styles.set(k, v),
        removeProperty: (k) => styles.delete(k)
      },
      get offsetWidth() {
        offsetReads += 1;
        return 200;
      }
    };
  };
  const cards = [makeCard(), makeCard(), makeCard(), makeCard()];

  globalThis.window = {
    matchMedia: () => ({ matches: reduced })
  };
  globalThis.document = {
    addEventListener: (ev, fn) => {
      const list = docListeners.get(ev) || [];
      list.push(fn);
      docListeners.set(ev, list);
    },
    removeEventListener: (ev, fn) => {
      const list = docListeners.get(ev) || [];
      docListeners.set(ev, list.filter(x => x !== fn));
    },
    querySelectorAll: () => cards
  };

  try {
    // Idempotent initMagneticButtons: calling twice registers listeners only once
    const m1 = initMagneticButtons();
    const m2 = initMagneticButtons();
    assert.equal(docListeners.get('pointermove').length, 1);

    const btn = {
      style: { transform: '' },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 40 }),
      contains: (node) => node === childEl
    };
    const childEl = { closest: () => btn };
    const outsideEl = {};

    // Touch pointers are ignored
    docListeners.get('pointermove')[0]({ pointerType: 'touch', target: childEl, clientX: 90, clientY: 30 });
    assert.equal(btn.style.transform, '');

    // Mouse pointer applies transform
    docListeners.get('pointermove')[0]({ pointerType: 'mouse', target: childEl, clientX: 100, clientY: 40 });
    assert.equal(btn.style.transform, 'translate3d(5px, 4px, 0)');

    // Moving to a child inside the same button does NOT reset transform (no flicker)
    docListeners.get('pointerout')[0]({ target: childEl, relatedTarget: childEl });
    assert.equal(btn.style.transform, 'translate3d(5px, 4px, 0)');

    // Moving outside resets transform
    docListeners.get('pointerout')[0]({ target: childEl, relatedTarget: outsideEl });
    assert.equal(btn.style.transform, '');

    m1.destroy();
    m2.destroy();
    assert.equal(docListeners.get('pointermove').length, 0);

    // Batched staggerCards reads offsetWidth only ONCE for all 4 cards
    staggerCards('.card');
    assert.equal(offsetReads, 1);
    assert.equal(cards[3].styles.get('--stagger'), '90ms');
    assert.equal(cards[3].classes.has('card-reveal'), true);

    // Reduced-motion skips view entrance and card-reveal animations
    reduced = true;
    const viewEl = makeCard();
    viewEl.classes.add('view-enter');
    triggerViewEntrance(viewEl);
    assert.equal(viewEl.classes.has('view-enter'), false);

    staggerCards('.card');
    assert.equal(cards[0].classes.has('card-reveal'), false);
    assert.equal(cards[0].styles.has('--stagger'), false);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('sandbox enforces strict iframe source check and graph exposes destroy cleanup', () => {
  const sandboxSrc = fs.readFileSync(path.join(ROOT, 'js/sandbox.js'), 'utf8');
  const graphSrc = fs.readFileSync(path.join(ROOT, 'js/graph.js'), 'utf8');

  assert.match(sandboxSrc, /if \(!editor\.isConnected\)/);
  assert.match(sandboxSrc, /if \(!iframe \|\| !iframe\.contentWindow \|\| e\.source !== iframe\.contentWindow\) return;/);

  assert.match(graphSrc, /function destroy\(\)/);
  assert.match(graphSrc, /document\.removeEventListener\('visibilitychange', onVisibilityChange\)/);
  assert.match(graphSrc, /return \{ build, start, resetCamera, zoomBy, setFilter, setSearch, destroy \};/);
});

test('sandbox handleMessage runs cleanly when editor is connected and unregisters when detached', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevLocalStorage = globalThis.localStorage;

  const winListeners = new Map();
  const appended = [];
  const iframeWin = { id: 'sandbox-frame' };
  const editor = {
    isConnected: true,
    value: '',
    addEventListener() {}
  };
  const iframe = {
    hidden: false,
    srcdoc: '',
    contentWindow: iframeWin,
    classList: { remove() {}, add() {} }
  };
  const mdPreview = { hidden: true, innerHTML: '' };
  const consoleEl = {
    innerHTML: '',
    scrollTop: 0,
    scrollHeight: 0,
    get childElementCount() { return appended.length; },
    get firstElementChild() { return appended[0]; },
    removeChild(n) { const i = appended.indexOf(n); if (i >= 0) appended.splice(i, 1); },
    appendChild(n) { appended.push(n); }
  };

  globalThis.window = {
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (winListeners.get(ev) === fn) winListeners.delete(ev); }
  };
  globalThis.document = {
    querySelectorAll: () => [],
    createElement: () => ({ className: '', innerHTML: '' })
  };
  globalThis.localStorage = {
    getItem: () => null,
    setItem() {}
  };

  try {
    const sb = createSandbox({ editor, iframe, mdPreview, consoleEl });
    const onMessage = winListeners.get('message');
    assert.equal(typeof onMessage, 'function');

    // Connected editor + matching iframe.contentWindow appends console log
    onMessage({ source: iframeWin, data: { __vibeSandboxLog: true, level: 'log', msg: 'hello' } });
    assert.equal(appended.length, 1);
    assert.match(appended[0].innerHTML, /hello/);

    // Foreign source is ignored
    onMessage({ source: {}, data: { __vibeSandboxLog: true, level: 'log', msg: 'spoof' } });
    assert.equal(appended.length, 1);

    // Detached editor cleans up window listener without throwing
    editor.isConnected = false;
    onMessage({ source: iframeWin, data: { __vibeSandboxLog: true, level: 'log', msg: 'after' } });
    assert.equal(winListeners.has('message'), false);
    assert.equal(appended.length, 1);

    sb.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.localStorage = prevLocalStorage;
  }
});

test('graph runtime guards missing 2D context, handles tap/keyboard selection, and auto-destroys when detached', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const prevRO = globalThis.ResizeObserver;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const docListeners = new Map();
  const canvasListeners = new Map();
  let rafSeq = 0;
  let canceledIds = [];
  let roDisconnected = false;

  const mockCtx = {
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    arc() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    fill() {},
    fillText() {}
  };
  const attrs = new Map();
  const canvas = {
    isConnected: true,
    width: 0,
    height: 0,
    clientWidth: 640,
    clientHeight: 400,
    style: { cursor: '' },
    getContext: () => mockCtx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
    hasAttribute: (k) => attrs.has(k),
    setAttribute: (k, v) => attrs.set(k, v),
    setPointerCapture() { throw new Error('synthetic pointer'); },
    addEventListener: (ev, fn) => canvasListeners.set(ev, fn)
  };
  const tooltip = { hidden: true, innerHTML: '', offsetWidth: 160, offsetHeight: 48, style: { left: '', top: '' } };

  globalThis.window = { devicePixelRatio: 1 };
  globalThis.document = {
    hidden: false,
    documentElement: { getAttribute: () => 'dark' },
    addEventListener: (ev, fn) => docListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (docListeners.get(ev) === fn) docListeners.delete(ev); }
  };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#f59e0b' });
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() { roDisconnected = true; }
  };
  globalThis.requestAnimationFrame = () => ++rafSeq;
  globalThis.cancelAnimationFrame = (id) => { canceledIds.push(id); };

  try {
    // Missing 2D context returns safe no-op handle
    const noop = createKnowledgeGraph({ canvas: { getContext: () => null }, tooltip });
    assert.equal(typeof noop.destroy, 'function');
    noop.build([]);
    noop.start();
    noop.destroy();

    const selected = [];
    const graph = createKnowledgeGraph({ canvas, tooltip, onSelectItem: (item) => selected.push(item) });
    const items = [
      { _key: 'skill-1', _kind: 'skill', title: 'Agent Skill', desc: 'Workflow guide', tags: ['ai'] },
      { _key: 'note-1', _kind: 'note', title: 'Cloudflare Note', desc: 'Edge deploy', tags: ['cloudflare'] }
    ];
    graph.build(items);
    graph.start();
    assert.equal(rafSeq, 1);

    // Keyboard navigation focuses first node and Enter selects it
    let prevented = false;
    canvasListeners.get('keydown')({ key: 'ArrowRight', preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(tooltip.hidden, false);
    assert.match(tooltip.innerHTML, /Agent Skill/);

    canvasListeners.get('keydown')({ key: 'Enter', preventDefault() {} });
    assert.equal(selected.length, 1);
    assert.equal(selected[0]._key, 'skill-1');

    // Pointerdown with throwing setPointerCapture never crashes
    canvasListeners.get('pointerdown')({ pointerType: 'mouse', button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    canvasListeners.get('pointerup')({ clientX: 10, clientY: 10 });

    // Detached canvas auto-destroys on visibilitychange
    canvas.isConnected = false;
    docListeners.get('visibilitychange')();
    assert.equal(docListeners.has('visibilitychange'), false);
    assert.equal(roDisconnected, true);
    assert.ok(canceledIds.length >= 1);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.getComputedStyle = prevGetComputedStyle;
    globalThis.ResizeObserver = prevRO;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('terminal runtime validates goto/ls commands, cancels streams, and restores focus cleanly', async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const rows = [];
  let rafSeq = 0;
  const canceled = [];
  let inputFocused = 0;
  let prevFocusRestored = 0;
  const prevEl = { isConnected: true, focus() { prevFocusRestored += 1; } };

  const output = {
    innerHTML: '',
    scrollTop: 0,
    scrollHeight: 100,
    get childElementCount() { return rows.length; },
    get firstElementChild() { return rows[0]; },
    removeChild(n) { const i = rows.indexOf(n); if (i >= 0) rows.splice(i, 1); },
    appendChild(n) { rows.push(n); },
    addEventListener() {}
  };
  const input = { value: '', focus() { inputFocused += 1; }, addEventListener() {} };
  const classes = new Set();
  const overlay = {
    hidden: true,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    querySelector: (sel) => (sel === '#vt-output' ? output : sel === '#vt-input' ? input : null),
    querySelectorAll: () => [],
    addEventListener() {}
  };

  globalThis.window = { matchMedia: () => ({ matches: false }) };
  globalThis.document = {
    activeElement: prevEl,
    createElement: () => ({
      className: '',
      innerHTML: '',
      textContent: '',
      isConnected: true,
      children: [],
      appendChild(c) { this.children.push(c); }
    })
  };
  globalThis.requestAnimationFrame = () => ++rafSeq;
  globalThis.cancelAnimationFrame = (id) => { canceled.push(id); };

  try {
    const navigated = [];
    const createdNotes = [];
    const items = [
      { _key: 's1', _kind: 'skill', title: 'Linear UI Design', desc: 'Dark theme craft', tags: ['ui'] }
    ];
    const term = createVibeTerminal({
      overlay,
      getItems: () => items,
      onNavigate: (v) => navigated.push(v),
      onCreateNote: (t) => createdNotes.push(t)
    });

    // Opening then immediately closing cancels the 30ms focus timer and restores prior focus
    term.open();
    term.close();
    assert.equal(prevFocusRestored, 1);
    await new Promise(r => setTimeout(r, 45));
    assert.equal(inputFocused, 0);

    // Valid & invalid goto commands
    term.runCommand('goto canvas');
    assert.deepEqual(navigated, ['canvas']);
    term.runCommand('goto nonexistent-view');
    assert.deepEqual(navigated, ['canvas']);
    assert.match(rows[rows.length - 1].innerHTML, /未知视图/);

    // Invalid ls category prints error; new note invokes callback
    term.runCommand('ls unknown');
    assert.match(rows[rows.length - 1].innerHTML, /未知分类/);
    term.runCommand('new Edge Cache Note');
    assert.deepEqual(createdNotes, ['Edge Cache Note']);

    // ask starts a streaming RAF and clear cancels it
    term.runCommand('ask Linear UI');
    assert.equal(rafSeq, 1);
    term.runCommand('clear');
    assert.deepEqual(canceled, [1]);

    term.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('spatial canvas runtime handles pointer lifecycle and auto-cleans window listeners when detached', () => {
  const prevWindow = globalThis.window;
  const prevLocalStorage = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;

  const winListeners = new Map();
  const makeEl = () => {
    const listeners = new Map();
    const classes = new Set();
    return {
      innerHTML: '',
      textContent: '',
      value: '',
      clientWidth: 800,
      clientHeight: 500,
      style: {},
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => (force ? classes.add(c) : classes.delete(c)),
        has: (c) => classes.has(c)
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 }),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (ev, fn) => listeners.set(ev, fn),
      _listeners: listeners,
      _classes: classes
    };
  };

  const els = {
    '#sc-viewport': makeEl(),
    '#sc-world': makeEl(),
    '#sc-wires': makeEl(),
    '#sc-nodes': makeEl(),
    '#sc-import-select': makeEl(),
    '#sc-zoom-label': makeEl(),
    '#sc-add-node': makeEl(),
    '#sc-auto-layout': makeEl(),
    '#sc-reset-cam': makeEl(),
    '#sc-reset-default': makeEl(),
    '#sc-zoom-in': makeEl(),
    '#sc-zoom-out': makeEl(),
    '#sc-export-svg': makeEl()
  };
  const container = {
    isConnected: true,
    innerHTML: '',
    querySelector: (sel) => els[sel] || null
  };

  globalThis.window = {
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (winListeners.get(ev) === fn) winListeners.delete(ev); }
  };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.requestAnimationFrame = () => 1;

  try {
    const sc = createSpatialCanvas({ container, getKnowledgeItems: () => [] });
    assert.equal(winListeners.has('pointermove'), true);
    assert.equal(winListeners.has('pointerup'), true);
    assert.equal(winListeners.has('pointercancel'), true);

    // Start pan on empty viewport, move, then cancel
    els['#sc-viewport']._listeners.get('pointerdown')({
      button: 0,
      clientX: 100,
      clientY: 100,
      target: { closest: () => null }
    });
    assert.equal(els['#sc-viewport']._classes.has('is-panning'), true);

    winListeners.get('pointermove')({ clientX: 140, clientY: 120 });
    assert.match(els['#sc-world'].style.transform, /translate\(60px, 40px\)/);

    winListeners.get('pointercancel')();
    assert.equal(els['#sc-viewport']._classes.has('is-panning'), false);

    // Detaching container auto-unregisters all 3 window listeners
    container.isConnected = false;
    winListeners.get('pointermove')({ clientX: 150, clientY: 150 });
    assert.equal(winListeners.size, 0);

    // Explicit destroy remains idempotent
    sc.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocalStorage;
    globalThis.requestAnimationFrame = prevRaf;
  }
});

test('kanban runtime handles add, move to done, priority filter, delete, and deduplicated import', () => {
  const prevLocalStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v)
  };

  let clickHandler = null;
  let submitHandler = null;
  let titleInputVal = '';
  let tagInputVal = 'AI';
  let prioInputVal = 'P0';
  const formMock = { addEventListener: (ev, fn) => { if (ev === 'submit') submitHandler = fn; } };
  const container = {
    innerHTML: '',
    addEventListener: (ev, fn) => { if (ev === 'click') clickHandler = fn; },
    querySelector: (sel) => {
      if (sel === '#kb-add-form') return formMock;
      if (sel === '#kb-task-input') return { value: titleInputVal, focus() {} };
      if (sel === '#kb-task-tag') return { value: tagInputVal };
      if (sel === '#kb-task-prio') return { value: prioInputVal };
      return null;
    },
    querySelectorAll: () => []
  };

  try {
    const shipped = [];
    const toasts = [];
    const kb = createKanban({
      container,
      onShip: (t) => shipped.push(t),
      onToast: (m) => toasts.push(m)
    });
    assert.equal(kb.getTasks().length, 4);

    // Empty title is rejected with toast
    titleInputVal = '   ';
    submitHandler({ preventDefault() {} });
    assert.equal(kb.getTasks().length, 4);
    assert.equal(toasts.at(-1), '请输入任务内容');

    // Adding a valid task prepends and persists it
    titleInputVal = 'Ship lab-6 runtime tests';
    submitHandler({ preventDefault() {} });
    assert.equal(kb.getTasks().length, 5);
    const created = kb.getTasks()[0];
    assert.equal(created.title, 'Ship lab-6 runtime tests');
    assert.equal(created.priority, 'P0');

    // Moving created task to done triggers onShip
    clickHandler({
      target: {
        closest: (sel) => sel === '[data-kb-move]'
          ? { getAttribute: (a) => (a === 'data-kb-move' ? created.id : 'done') }
          : null
      }
    });
    assert.equal(shipped.length, 1);
    assert.equal(shipped[0].id, created.id);

    // Import deduplicates existing ids and adds new valid ones
    kb.importTasks([
      { id: created.id, title: 'Duplicate ignored', priority: 'P1', col: 'backlog' },
      { id: 't-imported', title: 'Imported task', priority: 'P2', col: 'doing' }
    ]);
    assert.equal(kb.getTasks().length, 6);
    assert.ok(kb.getTasks().some(t => t.id === 't-imported'));

    // Deleting removes task
    clickHandler({
      target: {
        closest: (sel) => sel === '[data-kb-del]'
          ? { getAttribute: () => 't-imported' }
          : null
      }
    });
    assert.equal(kb.getTasks().length, 5);
  } finally {
    globalThis.localStorage = prevLocalStorage;
  }
});

test('flashcards runtime handles flip a11y, rating, unmastered filter, and custom card create/delete', () => {
  const prevLocalStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v)
  };

  let cardListeners = new Map();
  let filterClick = null;
  let formSubmit = null;
  let frontVal = 'What is RAG?';
  let backVal = 'Retrieval-Augmented Generation';
  let tagVal = 'AI';
  const cardClasses = new Set();
  const cardAttrs = new Map();
  const frontAttrs = new Map();
  const backAttrs = new Map();
  const backBtn = { tabIndex: -1 };

  const makeCardEl = () => {
    cardListeners = new Map();
    return {
      classList: { toggle: (c, f) => (f ? cardClasses.add(c) : cardClasses.delete(c)) },
      setAttribute: (k, v) => cardAttrs.set(k, v),
      focus() {},
      querySelector: (sel) => {
        if (sel === '.fc-front') return { setAttribute: (k, v) => frontAttrs.set(k, v) };
        if (sel === '.fc-back') return { setAttribute: (k, v) => backAttrs.set(k, v), querySelectorAll: () => [backBtn] };
        return null;
      },
      addEventListener: (ev, fn) => cardListeners.set(ev, fn)
    };
  };

  const container = {
    innerHTML: '',
    querySelector: (sel) => {
      if (sel === '#fc-card') return makeCardEl();
      if (sel === '#fc-filter-toggle') return { addEventListener: (_, fn) => { filterClick = fn; } };
      if (sel === '#fc-add-form') return { addEventListener: (_, fn) => { formSubmit = fn; } };
      if (sel === '#fc-new-front') return { value: frontVal, focus() {} };
      if (sel === '#fc-new-back') return { value: backVal, focus() {} };
      if (sel === '#fc-new-tag') return { value: tagVal };
      return null;
    }
  };

  try {
    const reviews = [];
    const toasts = [];
    createFlashcards({
      container,
      onReview: (s) => reviews.push(s),
      onToast: (m) => toasts.push(m)
    });

    // Clicking card flips it and updates aria-pressed + back button tabIndex
    cardListeners.get('click')({ target: { closest: () => null } });
    assert.equal(cardAttrs.get('aria-pressed'), 'true');
    assert.equal(frontAttrs.get('aria-hidden'), 'true');
    assert.equal(backAttrs.get('aria-hidden'), 'false');
    assert.equal(backBtn.tabIndex, 0);

    // Rating via keyboard '3' records mastery and invokes onReview
    cardListeners.get('keydown')({ key: '3', target: { closest: () => null }, preventDefault() {} });
    assert.deepEqual(reviews, [3]);

    // Switching to unmastered filter hides the mastered card
    filterClick();
    assert.match(container.innerHTML, /1 \/ 5/);

    // Adding a custom card persists and renders delete button
    formSubmit({ preventDefault() {} });
    assert.match(container.innerHTML, /What is RAG\?/);
    assert.match(container.innerHTML, /fc-delete-custom/);

    // Deleting the custom card removes it cleanly
    cardListeners.get('click')({
      stopPropagation() {},
      target: { closest: (sel) => (sel === '#fc-delete-custom' ? {} : null) }
    });
    assert.equal(toasts.at(-1), '已删除自定义闪卡');
  } finally {
    globalThis.localStorage = prevLocalStorage;
  }
});

test('ui-polish runtime respects reduced-motion, coalesces sheen RAF, and annotates project badges idempotently', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevMO = globalThis.MutationObserver;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const docListeners = new Map();
  const winListeners = new Map();
  const rafQueue = [];
  let reduced = true;
  let scrollToCalls = [];
  let scrollIntoViewCalls = [];
  let rectReads = 0;

  const makeEl = (id, extras = {}) => {
    const classes = new Set();
    const attrs = new Map();
    const styles = new Map();
    const children = [];
    const listeners = new Map();
    return {
      id,
      hidden: false,
      isConnected: true,
      dataset: {},
      textContent: '',
      children,
      classList: {
        toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
        has: (c) => classes.has(c)
      },
      style: {
        setProperty: (k, v) => styles.set(k, v),
        getProperty: (k) => styles.get(k)
      },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: (k) => attrs.get(k),
      removeAttribute: (k) => attrs.delete(k),
      appendChild: (c) => children.push(c),
      addEventListener: (ev, fn) => listeners.set(ev, fn),
      removeEventListener: (ev, fn) => { if (listeners.get(ev) === fn) listeners.delete(ev); },
      scrollIntoView: (opts) => scrollIntoViewCalls.push(opts),
      getBoundingClientRect: () => { rectReads += 1; return { left: 0, top: 100, width: 200, height: 100 }; },
      _classes: classes,
      _attrs: attrs,
      _listeners: listeners,
      ...extras
    };
  };

  const pillSkills = makeEl('pill-skills', { dataset: { spyTarget: 'sec-skills' } });
  const secSkills = makeEl('sec-skills');
  const hero = makeEl('hero-band');
  const topBtn = makeEl('oa-top-btn');
  const currentLabel = makeEl('oa-current-label');
  const bar = makeEl('overview-anchor-bar', {
    querySelectorAll: () => [pillSkills],
    querySelector: () => null
  });

  const extAnchor = makeEl('ext-a', { href: 'https://example.com/demo' });
  const extLinkRow = makeEl('ext-row', { querySelector: (s) => (s === 'a[href]' ? extAnchor : null) });
  const extCard = makeEl('ext-card', { querySelector: (s) => (s === '.project-link' ? extLinkRow : null) });
  const intLinkRow = makeEl('int-row', { querySelector: () => null });
  const intCard = makeEl('int-card', { querySelector: (s) => (s === '.project-link' ? intLinkRow : null) });
  const gridProjects = makeEl('grid-projects', { querySelectorAll: () => [extCard, intCard] });

  const byId = {
    'overview-anchor-bar': bar,
    'hero-band': hero,
    'oa-current-label': currentLabel,
    'oa-top-btn': topBtn,
    'sec-skills': secSkills,
    'grid-projects': gridProjects
  };

  globalThis.window = {
    scrollY: 400,
    matchMedia: (q) => ({ matches: q.includes('reduced-motion') ? reduced : false }),
    scrollTo: (opts) => scrollToCalls.push(opts),
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (winListeners.get(ev) === fn) winListeners.delete(ev); }
  };
  globalThis.document = {
    getElementById: (id) => byId[id] || null,
    createElement: () => ({ className: '', textContent: '', title: '' }),
    addEventListener: (ev, fn) => docListeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (docListeners.get(ev) === fn) docListeners.delete(ev); }
  };
  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() {}
    disconnect() {}
  };
  globalThis.requestAnimationFrame = (fn) => { rafQueue.push(fn); return rafQueue.length; };
  globalThis.cancelAnimationFrame = () => {};

  try {
    // Overview anchor bar: reduced-motion uses behavior 'auto' on click and back-to-top
    const anchorHandle = initOverviewAnchorBar();
    assert.equal(bar._classes.has('is-stuck'), true);
    assert.equal(pillSkills._attrs.get('aria-current'), 'true');
    assert.equal(currentLabel.textContent, 'Agent Skills');

    docListeners.get('click')({
      target: { closest: () => pillSkills },
      preventDefault() {}
    });
    assert.equal(scrollIntoViewCalls[0].behavior, 'auto');

    topBtn._listeners.get('click')();
    assert.equal(scrollToCalls[0].behavior, 'auto');
    anchorHandle.destroy();
    assert.equal(docListeners.has('click'), false);

    // Card specular sheen: ignores touch and coalesces multiple mouse pointermoves into 1 RAF
    reduced = false;
    rectReads = 0;
    const sheenCard = makeEl('card-1');
    const sheenHandle = initCardSpecularSheen();
    const onMove = docListeners.get('pointermove');
    onMove({ pointerType: 'touch', target: { closest: () => sheenCard }, clientX: 50, clientY: 150 });
    assert.equal(rafQueue.length, 0);

    onMove({ pointerType: 'mouse', target: { closest: () => sheenCard }, clientX: 50, clientY: 150 });
    onMove({ pointerType: 'mouse', target: { closest: () => sheenCard }, clientX: 100, clientY: 150 });
    assert.equal(rafQueue.length, 1);
    rafQueue.shift()();
    assert.equal(rectReads, 1);
    assert.equal(sheenCard.style.getProperty('--mx'), '50.0%');
    assert.equal(sheenCard.style.getProperty('--my'), '50.0%');
    sheenHandle.destroy();
    assert.equal(docListeners.has('pointermove'), false);

    // External project badges annotate once and stay idempotent
    const badgeHandle = initExternalProjectBadges();
    assert.equal(extCard.dataset.destType, 'external');
    assert.equal(intCard.dataset.destType, 'internal');
    assert.equal(extLinkRow.children.length, 1);
    assert.equal(intLinkRow.children.length, 1);
    badgeHandle.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.MutationObserver = prevMO;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('diagram studio SVG meets >=11px font floor and binds live site theme variables', () => {
  const svg = renderDiagramSvg('A [Frontend] -> B [Backend]', 'LR');
  const fontMatches = [...svg.matchAll(/font-size="([0-9.]+)"/g)].map(m => parseFloat(m[1]));
  assert.ok(fontMatches.length >= 2);
  for (const px of fontMatches) {
    assert.ok(px >= 11, `diagram SVG font-size ${px}px must be >= 11px`);
  }
  assert.match(svg, /fill="var\(--surface-elevated,/);
  assert.match(svg, /fill="var\(--text,/);
  assert.match(svg, /stroke="var\(--border-strong,/);

  const exportedLight = resolveDiagramSvgForExport(svg, {
    accent: '#4c56c8',
    bgElevated: '#ffffff',
    textPrimary: '#15171c',
    textMuted: '#626a79',
    borderSubtle: 'rgba(21,23,28,0.18)'
  });
  assert.doesNotMatch(exportedLight, /var\(--/);
  assert.match(exportedLight, /fill="#ffffff"/);
  assert.match(exportedLight, /fill="#15171c"/);
  assert.match(exportedLight, /fill="#626a79"/);
});

test('motion engine canvas HUD readout meets >=11px font floor and WCAG AA alpha', () => {
  const src = fs.readFileSync(new URL('../js/motion.js', import.meta.url), 'utf8');
  const fontMatch = src.match(/ctx\.font\s*=\s*'500\s+(\d+(?:\.\d+)?)px\s+"IBM Plex Mono"/);
  assert.ok(fontMatch, 'expected HUD ctx.font declaration');
  assert.ok(parseFloat(fontMatch[1]) >= 11, `motion HUD font size ${fontMatch[1]}px must be >= 11px`);

  const fillMatch = src.match(/rgba\(243,241,236,([0-9.]+)\)'\s*:\s*'rgba\(17,17,17,([0-9.]+)\)'/);
  assert.ok(fillMatch, 'expected HUD readout rgba fillStyle');
  assert.ok(parseFloat(fillMatch[1]) >= 0.6, 'dark HUD readout alpha should be >= 0.6');
  assert.ok(parseFloat(fillMatch[2]) >= 0.6, 'light HUD readout alpha should be >= 0.6');
});

test('style.css lab-exclusive selectors meet >=11px font floor and dual-theme WCAG AA contrast', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  const requiredSelectors = [
    '.sandbox-bar, .tb-bar',
    '.sandbox-console-head',
    '.vp-btn',
    '.kanban-kicker',
    '.prio-badge',
    '.kb-move-btn',
    '.shipped-label',
    '.sc-node-kind',
    '.sc-hud',
    '.vt-badge'
  ];

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const sel of requiredSelectors) {
    const ruleRe = new RegExp(`(?:^|\\n)\\s*${escapeRe(sel)}\\s*\\{([^}]*)\\}`, 'm');
    const match = css.match(ruleRe);
    assert.ok(match, `expected CSS rule for ${sel}`);
    const fontMatch = match[1].match(/font-size:\s*([0-9.]+)px/);
    assert.ok(fontMatch, `expected px font-size in ${sel}`);
    assert.ok(
      parseFloat(fontMatch[1]) >= 11,
      `${sel} font-size ${fontMatch[1]}px must be >= 11px`
    );
  }

  // Scan all lab-prefixed rules in style.css for any <11px font-size
  const labPrefixRe = /\.(?:sandbox|tb|vp|fc|kanban|kb|prio|shipped-label|sc|vt|diagram|sf|console)(?:-[\w-]+)?/;
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
    const selector = m[1].trim();
    const body = m[2];
    if (!labPrefixRe.test(selector)) continue;
    for (const fm of body.matchAll(/font-size:\s*([0-9.]+)px/g)) {
      const px = parseFloat(fm[1]);
      assert.ok(px >= 11, `lab rule "${selector}" has font-size ${px}px (< 11px)`);
    }
  }

  // Verify contrast fixes for console & kanban tokens in both dark and light themes
  // (including workbench.css runtime overrides of --bg-subtle and --text-secondary)
  assert.match(css, /\.console-ts\s*\{\s*color:\s*var\(--text-secondary\);\s*\}/);
  assert.match(css, /\.prio-p0\s*\{[^}]*color:\s*#f87171;/);
  assert.match(css, /\.prio-p2\s*\{[^}]*color:\s*var\(--text-secondary\);/);

  const hexToRgb = (hex) => {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const blend = (fg, alpha, bg) => fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha)));
  const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

  const extractLightColor = (cls) => {
    const m = css.match(new RegExp(`html\\[data-theme="light"\\]\\s*\\.${cls}\\s*\\{[^}]*color:\\s*(#[0-9a-fA-F]{6}|var\\(--[\\w-]+\\))`));
    assert.ok(m, `expected light-theme color override for .${cls}`);
    return m[1];
  };

  const lightCodeBg = '#f3f2ed';
  const darkCodeBg = '#0a0b0d';
  const darkSubtleBg = '#12151d';
  const lightSubtleBg = '#efede7';
  const darkDangerSoftBg = rgbToHex(blend(hexToRgb('#ef4444'), 0.14, hexToRgb(darkSubtleBg)));
  const lightDangerSoftBg = rgbToHex(blend(hexToRgb('#dc2626'), 0.10, hexToRgb(lightSubtleBg)));
  const lightSubtleTintBg = rgbToHex(blend(hexToRgb('#15171c'), 0.035, hexToRgb(lightSubtleBg)));

  const lightWarn = extractLightColor('console-warn');
  const lightError = extractLightColor('console-error');
  const lightPrioP0 = extractLightColor('prio-p0');
  const lightShipped = extractLightColor('shipped-label');

  assert.ok(contrastRatio(lightWarn, lightCodeBg) >= 4.5, `light .console-warn contrast ${contrastRatio(lightWarn, lightCodeBg)} < 4.5`);
  assert.ok(contrastRatio(lightError, lightCodeBg) >= 4.5, `light .console-error contrast ${contrastRatio(lightError, lightCodeBg)} < 4.5`);
  assert.ok(contrastRatio('#fbbf24', darkCodeBg) >= 4.5);
  assert.ok(contrastRatio('#f87171', darkCodeBg) >= 4.5);
  assert.ok(contrastRatio('#9ba4b5', darkCodeBg) >= 4.5);
  assert.ok(contrastRatio('#52525b', lightCodeBg) >= 4.5);
  assert.ok(contrastRatio('#f87171', darkDangerSoftBg) >= 4.5);
  assert.ok(contrastRatio(lightPrioP0, lightDangerSoftBg) >= 4.5, `light .prio-p0 contrast ${contrastRatio(lightPrioP0, lightDangerSoftBg)} < 4.5`);
  assert.ok(contrastRatio('#52525b', lightSubtleTintBg) >= 4.5);
  assert.ok(contrastRatio(lightShipped, lightSubtleBg) >= 4.5, `light .shipped-label contrast ${contrastRatio(lightShipped, lightSubtleBg)} < 4.5`);
});

test('lab-9 coarse-pointer touch targets cover all 12 lab containers with >=44px floor', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const start = css.indexOf('/* ===== LAB-9 COARSE-POINTER TOUCH TARGETS');
  const end = css.indexOf('/* ===== WARM SWISS PAPER LIGHT THEME');
  assert.ok(start > 0 && end > start, 'LAB-9 coarse-pointer block present in style.css');
  const block = css.slice(start, end);
  assert.match(block, /@media\s*\(pointer:\s*coarse\)/);

  const requiredContainers = [
    '#sec-graph', '#sec-sandbox', '#sec-diagram', '#sec-prompts',
    '#prompt-backdrop', '#vibe-terminal', '#flow-popover', '#sec-flashcards',
    '#sec-kanban', '#sec-forge', '#sec-toolbox', '#sec-canvas'
  ];
  for (const id of requiredContainers) {
    assert.ok(block.includes(`${id} :is(button, input, select, [role="button"], [role="tab"])`), `missing coarse 44px rule for ${id}`);
  }
  assert.match(block, /min-width:\s*44px;/);
  assert.match(block, /min-height:\s*44px;/);
  assert.match(block, /#sec-canvas\s+\.sc-port\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;[^}]*background-clip:\s*content-box;/s);
});

test('lab-motion-1 converges motion tokens, Apple HIG 5-panel rules, reduced-motion, and diagram aria-live', async () => {
  const { LAB_MOTION_TOKENS, prefersReducedMotion, pulseMotionClass } = await import('../js/motion.js');
  assert.equal(typeof prefersReducedMotion, 'function');
  assert.equal(LAB_MOTION_TOKENS.durFast, 150);
  assert.equal(LAB_MOTION_TOKENS.durSheet, 240);

  const classes = new Set();
  const fakeEl = {
    offsetWidth: 100,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      has: (c) => classes.has(c)
    }
  };
  pulseMotionClass(fakeEl, 'lab-fade-in', 20);
  assert.equal(classes.has('lab-fade-in'), true);
  await new Promise(r => setTimeout(r, 35));
  assert.equal(classes.has('lab-fade-in'), false);

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(css.includes('/* ===== LAB MOTION BATCH 1: APPLE HIG 5 LAB PANELS'));
  assert.match(css, /--lab-spring:\s*cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\)/);
  assert.match(css, /#sec-sandbox\s+\.sb-tab-indicator/);
  assert.match(css, /#prompt-backdrop\.open\s+\.editor-dialog/);
  assert.match(css, /#vibe-terminal\.open/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

  const dgSrc = fs.readFileSync(path.join(ROOT, 'js', 'diagram.js'), 'utf8');
  assert.ok(dgSrc.includes('id="dg-live-status"') && dgSrc.includes('aria-live="polite"'));
  const sbSrc = fs.readFileSync(path.join(ROOT, 'js', 'sandbox.js'), 'utf8');
  assert.ok(sbSrc.includes('sb-tab-indicator') && sbSrc.includes('pulseMotionClass'));
});

test('lab-motion-2 wires xiaxia-motion 6 lab panels, a11y progress/live regions, and 360px canvas fab toolbar', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(css.includes('/* ===== LAB MOTION BATCH 2: XIAXIA-MOTION 6 LAB PANELS'));
  assert.match(css, /#flow-popover\s+\.sound-wave-bars/);
  assert.match(css, /#sec-flashcards\s+\.fc-bar-liquid/);
  assert.match(css, /#sec-flashcards\s+\.fc-count-flip\.is-flipping/);
  assert.match(css, /#sec-kanban\s+\.kanban-card\.kb-just-moved/);
  assert.match(css, /#sec-forge\s+\.sf-step-progress/);
  assert.match(css, /#sec-toolbox\s+\.tb-tab-indicator/);
  assert.match(css, /#sec-canvas\s+\.sc-fab-toggle/);

  const soundSrc = fs.readFileSync(path.join(ROOT, 'js', 'soundscape.js'), 'utf8');
  assert.ok(soundSrc.includes('sound-wave-bars') && soundSrc.includes('aria-valuetext') && soundSrc.includes('aria-pressed'));

  const fcSrc = fs.readFileSync(path.join(ROOT, 'js', 'flashcards.js'), 'utf8');
  assert.ok(fcSrc.includes('role="progressbar"') && fcSrc.includes('fc-count-flip'));

  const kbSrc = fs.readFileSync(path.join(ROOT, 'js', 'tasks.js'), 'utf8');
  assert.ok(kbSrc.includes('id="kb-live-status"') && kbSrc.includes('aria-live="polite"') && kbSrc.includes('ArrowRight') && kbSrc.includes('reorderTask'));

  const sfSrc = fs.readFileSync(path.join(ROOT, 'js', 'skill-builder.js'), 'utf8');
  assert.ok(sfSrc.includes('id="sf-step-progress"') && sfSrc.includes('is-confirmed'));

  const tbSrc = fs.readFileSync(path.join(ROOT, 'js', 'toolbox.js'), 'utf8');
  assert.ok(tbSrc.includes('tb-tab-indicator') && tbSrc.includes('is-copied'));

  const cvSrc = fs.readFileSync(path.join(ROOT, 'js', 'canvas.js'), 'utf8');
  assert.ok(cvSrc.includes('id="sc-fab-toggle"') && cvSrc.includes('aria-expanded="false"') && cvSrc.includes('aria-controls="sc-toolbar-actions"'));
});
