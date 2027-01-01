/* =========================================================
   js/diagram.js — Zero-Dependency Architecture Diagram Studio
   Simple Arrow DSL -> Crisp Vector SVG + LR/TD Layout + Export
   ========================================================= */

import { escapeHtml } from './markdown.js';
import { pulseMotionClass, LAB_MOTION_TOKENS } from './motion.js';

const STORAGE_KEY = 'vibekb_diagram_v1';

const PRESETS = [
  {
    name: 'VIBE.KB 全栈架构',
    dir: 'LR',
    dsl: `Browser [VIBE.KB SPA] -> Pages [Cloudflare Pages]
Browser -> Worker [RSS Worker API]
Worker -> KV [Cloudflare KV]
Cron [每 3 小时] -> Worker
Worker -> Translate [GTX / Edge 免费翻译]`
  },
  {
    name: 'Vibe Coding 迭代闭环',
    dir: 'LR',
    dsl: `Idea [一句话需求] -> Spec [边界与设计]
Spec -> Build [模块化实现]
Build -> Test [自动化测试]
Test -> Ship [部署上线]
Ship -> Learn [沉淀 Skill / 笔记]`
  },
  {
    name: 'AI Agent Skill 流水线',
    dir: 'TD',
    dsl: `User Prompt [用户输入] -> Router [意图识别]
Router -> Skill [加载 SKILL.md]
Skill -> Tools [读写文件 / 执行命令]
Tools -> Verify [回归校验]
Verify -> Reply [结构化交付]`
  }
];

function measureDisplayUnits(str) {
  let units = 0;
  for (const ch of String(str || '')) {
    units += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.75 : 1;
  }
  return units;
}

function truncateDisplay(str, maxUnits) {
  const s = String(str || '');
  if (measureDisplayUnits(s) <= maxUnits) return s;
  let out = '';
  let units = 0;
  for (const ch of s) {
    const w = /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.75 : 1;
    if (units + w > maxUnits - 1.5) break;
    out += ch;
    units += w;
  }
  return `${out}…`;
}

export function estimateDiagramBoxWidth(nodes) {
  if (!Array.isArray(nodes) || !nodes.length) return 166;
  let maxUnits = 15;
  for (const n of nodes) {
    maxUnits = Math.max(
      maxUnits,
      measureDisplayUnits(n.label),
      measureDisplayUnits(n.sub) * 0.84
    );
  }
  return Math.max(166, Math.min(264, Math.ceil(maxUnits * 8.4 + 34)));
}

export function resolveDiagramSvgForExport(svg, tokens = {}) {
  const palette = {
    accent: tokens.accent || '#f59e0b',
    bgElevated: tokens.bgElevated || '#171a20',
    textPrimary: tokens.textPrimary || '#f7f8f8',
    textMuted: tokens.textMuted || '#868f9c',
    borderSubtle: tokens.borderSubtle || 'rgba(255,255,255,0.16)'
  };
  return String(svg || '')
    .replace(/var\(--accent,\s*[^)]+\)/g, palette.accent)
    .replace(/var\(--(?:surface-elevated|bg-elevated),\s*[^)]+\)/g, palette.bgElevated)
    .replace(/var\(--(?:text|text-primary),\s*[^)]+\)/g, palette.textPrimary)
    .replace(/var\(--text-muted,\s*[^)]+\)/g, palette.textMuted)
    .replace(/var\(--(?:border-strong|border-subtle),\s*[^)]+\)/g, palette.borderSubtle);
}

export function parseDiagramDsl(dsl) {
  const nodeMap = new Map();
  const edges = [];

  const ensureNode = (raw) => {
    const clean = raw.trim();
    if (!clean) return null;
    const m = clean.match(/^(.+?)\s*\[(.+?)\]$/);
    const id = (m ? m[1] : clean).trim();
    const sub = m ? m[2].trim() : '';
    if (!nodeMap.has(id)) {
      nodeMap.set(id, { id, label: id, sub });
    } else if (sub && !nodeMap.get(id).sub) {
      nodeMap.get(id).sub = sub;
    }
    return id;
  };

  String(dsl || '').split(/\r?\n/).forEach(line => {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) return;
    const parts = t.split(/\s*-+>\s*/);
    if (parts.length === 1) {
      ensureNode(parts[0]);
      return;
    }
    for (let i = 0; i < parts.length - 1; i++) {
      const from = ensureNode(parts[i]);
      const to = ensureNode(parts[i + 1]);
      if (from && to) edges.push({ from, to });
    }
  });

  return { nodes: Array.from(nodeMap.values()), edges };
}

export function renderDiagramSvg(dsl, dir = 'LR') {
  const { nodes, edges } = parseDiagramDsl(dsl);
  if (!nodes.length) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220"><text x="300" y="110" text-anchor="middle" fill="var(--text-muted, #64748b)" font-family="monospace" font-size="13">输入节点关系，如：A [前端] -> B [后端]</text></svg>';
  }

  // Assign topological layers via BFS
  const indeg = new Map(nodes.map(n => [n.id, 0]));
  const adj = new Map(nodes.map(n => [n.id, []]));
  edges.forEach(e => {
    if (adj.has(e.from) && indeg.has(e.to)) {
      adj.get(e.from).push(e.to);
      indeg.set(e.to, indeg.get(e.to) + 1);
    }
  });

  const layer = new Map();
  const queue = [];
  nodes.forEach(n => {
    if (indeg.get(n.id) === 0) { layer.set(n.id, 0); queue.push(n.id); }
  });
  if (!queue.length) { layer.set(nodes[0].id, 0); queue.push(nodes[0].id); }

  let guard = 0;
  while (queue.length && guard++ < 500) {
    const cur = queue.shift();
    const curL = layer.get(cur) || 0;
    for (const nxt of (adj.get(cur) || [])) {
      if (nxt === cur) continue;
      if (!layer.has(nxt) || layer.get(nxt) < curL + 1) {
        layer.set(nxt, Math.min(curL + 1, nodes.length - 1));
        queue.push(nxt);
      }
    }
  }
  nodes.forEach(n => { if (!layer.has(n.id)) layer.set(n.id, 0); });

  const groups = new Map();
  nodes.forEach(n => {
    const l = layer.get(n.id);
    if (!groups.has(l)) groups.set(l, []);
    groups.get(l).push(n);
  });

  const boxW = estimateDiagramBoxWidth(nodes);
  const boxH = 58;
  const gapX = dir === 'LR' ? 68 : 34;
  const gapY = dir === 'LR' ? 30 : 58;
  const hasBackEdge = edges.some(e => (layer.get(e.from) ?? 0) >= (layer.get(e.to) ?? 0));
  const padX = hasBackEdge && dir === 'TD' ? 56 : 36;
  const padY = hasBackEdge && dir === 'LR' ? 56 : 36;

  const layerKeys = Array.from(groups.keys()).sort((a, b) => a - b);
  const maxGroupSize = Math.max(1, ...layerKeys.map(k => groups.get(k).length));
  const maxCrossSpan = dir === 'LR'
    ? maxGroupSize * boxH + (maxGroupSize - 1) * gapY
    : maxGroupSize * boxW + (maxGroupSize - 1) * gapX;

  const pos = new Map();
  let maxX = 0;
  let maxY = 0;

  layerKeys.forEach((l, li) => {
    const grp = groups.get(l);
    const span = dir === 'LR'
      ? grp.length * boxH + (grp.length - 1) * gapY
      : grp.length * boxW + (grp.length - 1) * gapX;
    const crossOffset = Math.round((maxCrossSpan - span) / 2);

    grp.forEach((n, gi) => {
      const x = dir === 'LR'
        ? padX + li * (boxW + gapX)
        : padX + crossOffset + gi * (boxW + gapX);
      const y = dir === 'LR'
        ? padY + crossOffset + gi * (boxH + gapY)
        : padY + li * (boxH + gapY);
      pos.set(n.id, { x, y, cx: x + boxW / 2, cy: y + boxH / 2, layer: l });
      maxX = Math.max(maxX, x + boxW + padX);
      maxY = Math.max(maxY, y + boxH + padY);
    });
  });

  const w = Math.max(540, maxX);
  const h = Math.max(240, maxY);

  const edgePaths = edges.map(e => {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) return '';
    const isBack = a.layer >= b.layer;
    let d;
    if (isBack) {
      if (dir === 'LR') {
        const archY = Math.max(14, Math.min(a.y, b.y) - 34);
        d = `M ${a.cx} ${a.y} C ${a.cx} ${archY}, ${b.cx} ${archY}, ${b.cx} ${b.y}`;
      } else {
        const archX = Math.max(14, Math.min(a.x, b.x) - 36);
        d = `M ${a.x} ${a.cy} C ${archX} ${a.cy}, ${archX} ${b.cy}, ${b.x} ${b.cy}`;
      }
      return `<path d="${d}" fill="none" stroke="var(--accent, #f59e0b)" stroke-opacity="0.72" stroke-width="1.6" stroke-dasharray="5 4" marker-end="url(#dg-arrow)" data-edge-kind="back"/>`;
    }

    if (dir === 'LR') {
      const x1 = a.x + boxW;
      const y1 = a.cy;
      const x2 = b.x;
      const y2 = b.cy;
      const mx = (x1 + x2) / 2;
      d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
    } else {
      const x1 = a.cx;
      const y1 = a.y + boxH;
      const x2 = b.cx;
      const y2 = b.y;
      const my = (y1 + y2) / 2;
      d = `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
    }
    return `<path d="${d}" fill="none" stroke="var(--accent, #f59e0b)" stroke-opacity="0.68" stroke-width="1.8" marker-end="url(#dg-arrow)"/>`;
  }).join('');

  const maxLabelUnits = Math.max(14, Math.floor((boxW - 24) / 8.2));
  const maxSubUnits = Math.max(16, Math.floor((boxW - 24) / 6.8));

  const nodeEls = nodes.map((n, idx) => {
    const p = pos.get(n.id);
    const accentNode = idx === 0;
    const stroke = accentNode ? 'var(--accent, #f59e0b)' : 'var(--border-strong, rgba(255,255,255,0.16))';
    const labelY = n.sub ? p.y + 25 : p.y + 34;
    const shownLabel = truncateDisplay(n.label, maxLabelUnits);
    const shownSub = n.sub ? truncateDisplay(n.sub, maxSubUnits) : '';
    const titleText = n.sub ? `${n.label} — ${n.sub}` : n.label;
    return `
      <g>
        <title>${escapeHtml(titleText)}</title>
        <rect x="${p.x}" y="${p.y}" width="${boxW}" height="${boxH}" rx="11" fill="var(--surface-elevated, #171a20)" stroke="${stroke}" stroke-width="${accentNode ? 1.6 : 1.1}"/>
        <text x="${p.cx}" y="${labelY}" text-anchor="middle" fill="var(--text, #f7f8f8)" font-family="'Space Grotesk','Noto Sans SC',sans-serif" font-size="13" font-weight="600">${escapeHtml(shownLabel)}</text>
        ${shownSub ? `<text x="${p.cx}" y="${p.y + 44}" text-anchor="middle" fill="var(--text-muted, #868f9c)" font-family="'JetBrains Mono','Noto Sans SC',monospace" font-size="11">${escapeHtml(shownSub)}</text>` : ''}
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="diagram-svg" role="img" aria-label="系统架构图 (${nodes.length} 个节点)">
    <defs>
      <marker id="dg-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent, #f59e0b)"/>
      </marker>
    </defs>
    ${edgePaths}
    ${nodeEls}
  </svg>`;
}

export function createDiagramStudio({ container, onToast, onSaveAsNote }) {
  if (!container) return null;
  let presetIdx = 0;
  let dir = PRESETS[0].dir;
  let dsl = PRESETS[0].dsl;

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved.dsl === 'string') {
      dsl = saved.dsl;
      dir = saved.dir === 'TD' ? 'TD' : 'LR';
    }
  } catch {}

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ dsl, dir })); } catch {}
  }

  function readThemeTokens() {
    try {
      const cs = getComputedStyle(document.documentElement);
      return {
        accent: cs.getPropertyValue('--accent').trim() || '#f59e0b',
        bgElevated: cs.getPropertyValue('--surface-elevated').trim() || cs.getPropertyValue('--bg-elevated').trim() || '#171a20',
        textPrimary: cs.getPropertyValue('--text').trim() || cs.getPropertyValue('--text-primary').trim() || '#f7f8f8',
        textMuted: cs.getPropertyValue('--text-muted').trim() || '#868f9c',
        borderSubtle: cs.getPropertyValue('--border-strong').trim() || cs.getPropertyValue('--border-subtle').trim() || 'rgba(255,255,255,0.16)'
      };
    } catch {
      return {};
    }
  }

  function render() {
    container.innerHTML = `
      <div class="diagram-shell">
        <div class="diagram-pane">
          <div class="sandbox-bar">
            <span>DIAGRAM DSL (A [副标题] -> B)</span>
            <div class="sandbox-bar-right" role="group" aria-label="布局方向">
              <button type="button" class="vp-btn${dir === 'LR' ? ' active' : ''}" data-dg-dir="LR" aria-pressed="${dir === 'LR' ? 'true' : 'false'}">横向 LR</button>
              <button type="button" class="vp-btn${dir === 'TD' ? ' active' : ''}" data-dg-dir="TD" aria-pressed="${dir === 'TD' ? 'true' : 'false'}">纵向 TD</button>
            </div>
          </div>
          <textarea id="dg-input" class="sandbox-textarea" spellcheck="false" aria-label="架构图 DSL 编辑器">${escapeHtml(dsl)}</textarea>
        </div>
        <div class="diagram-pane">
          <div class="sandbox-bar">
            <span>VECTOR SVG PREVIEW</span>
            <div class="sandbox-bar-right">
              <button type="button" class="text-toggle" id="dg-preset-btn">换个架构示例</button>
              <button type="button" class="text-toggle" id="dg-export-svg">导出 .svg</button>
              <button type="button" class="text-toggle" id="dg-save-note">存为笔记</button>
            </div>
          </div>
          <div class="diagram-canvas-wrap" id="dg-preview"></div>
          <span class="sr-only" id="dg-live-status" aria-live="polite"></span>
        </div>
      </div>
    `;

    const input = container.querySelector('#dg-input');
    const preview = container.querySelector('#dg-preview');
    const liveStatus = container.querySelector('#dg-live-status');
    const dirBtns = Array.from(container.querySelectorAll('[data-dg-dir]'));

    const announce = (msg) => {
      if (liveStatus) liveStatus.textContent = msg;
    };

    const syncDirButtons = () => {
      dirBtns.forEach(btn => {
        const active = btn.getAttribute('data-dg-dir') === dir;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    };

    const update = ({ animate = false } = {}) => {
      dsl = input.value;
      preview.innerHTML = renderDiagramSvg(dsl, dir);
      if (animate) pulseMotionClass(preview, 'lab-fade-in', LAB_MOTION_TOKENS.durMed);
      persist();
    };
    input.addEventListener('input', () => update());

    dirBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const nextDir = btn.getAttribute('data-dg-dir');
        if (nextDir === dir) return;
        dir = nextDir;
        syncDirButtons();
        update({ animate: true });
        announce(`架构图方向已切换为 ${dir === 'LR' ? '横向 LR' : '纵向 TD'}`);
      });
    });

    container.querySelector('#dg-preset-btn').addEventListener('click', () => {
      presetIdx = (presetIdx + 1) % PRESETS.length;
      dsl = PRESETS[presetIdx].dsl;
      dir = PRESETS[presetIdx].dir;
      input.value = dsl;
      syncDirButtons();
      update({ animate: true });
      const msg = `已切换架构图：${PRESETS[presetIdx].name}`;
      announce(msg);
      onToast && onToast(msg);
    });

    container.querySelector('#dg-export-svg').addEventListener('click', () => {
      const svg = resolveDiagramSvgForExport(renderDiagramSvg(dsl, dir), readThemeTokens());
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vibekb-architecture.svg';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      announce('已导出矢量架构图 .svg');
      onToast && onToast('已导出矢量架构图 .svg');
    });

    container.querySelector('#dg-save-note').addEventListener('click', () => {
      if (!dsl.trim()) {
        announce('请先输入架构图 DSL 内容');
        onToast && onToast('请先输入架构图 DSL 内容');
        input.focus();
        return;
      }
      announce('已保存架构图草稿至笔记');
      onSaveAsNote && onSaveAsNote({
        title: `架构图草稿 · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        label: 'Architecture',
        desc: '从架构绘图板保存的系统拓扑 DSL',
        content: `## 系统架构 DSL (${dir})\n\`\`\`text\n${dsl}\n\`\`\``
      });
    });

    update();
  }

  render();
  return { render };
}
