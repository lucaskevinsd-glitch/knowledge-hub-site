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
  buildSandboxHtml,
  createSandbox
} from '../js/sandbox.js';
import {
  autocompleteTerminalInput
} from '../js/terminal.js';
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
