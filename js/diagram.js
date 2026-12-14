/* =========================================================
   js/diagram.js — Zero-Dependency Architecture Diagram Studio
   Simple Arrow DSL -> Crisp Vector SVG + LR/TD Layout + Export
   ========================================================= */

import { escapeHtml } from './markdown.js';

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
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220"><text x="300" y="110" text-anchor="middle" fill="#64748b" font-family="monospace" font-size="13">输入节点关系，如：A [前端] -> B [后端]</text></svg>';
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
      if (!layer.has(nxt) || layer.get(nxt) < curL + 1) {
        layer.set(nxt, Math.min(curL + 1, nodes.length));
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

  const boxW = 166;
  const boxH = 58;
  const gapX = dir === 'LR' ? 68 : 34;
  const gapY = dir === 'LR' ? 30 : 58;
  const pad = 36;

  const pos = new Map();
  const layerKeys = Array.from(groups.keys()).sort((a, b) => a - b);
  let maxX = 0;
  let maxY = 0;

  layerKeys.forEach((l, li) => {
    const grp = groups.get(l);
    grp.forEach((n, gi) => {
      const x = dir === 'LR'
        ? pad + li * (boxW + gapX)
        : pad + gi * (boxW + gapX);
      const y = dir === 'LR'
        ? pad + gi * (boxH + gapY)
        : pad + li * (boxH + gapY);
      pos.set(n.id, { x, y, cx: x + boxW / 2, cy: y + boxH / 2 });
      maxX = Math.max(maxX, x + boxW + pad);
      maxY = Math.max(maxY, y + boxH + pad);
    });
  });

  const w = Math.max(540, maxX);
  const h = Math.max(240, maxY);

  const edgePaths = edges.map(e => {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) return '';
    let x1, y1, x2, y2, d;
    if (dir === 'LR') {
      x1 = a.x + boxW; y1 = a.cy;
      x2 = b.x;        y2 = b.cy;
      const mx = (x1 + x2) / 2;
      d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
    } else {
      x1 = a.cx; y1 = a.y + boxH;
      x2 = b.cx; y2 = b.y;
      const my = (y1 + y2) / 2;
      d = `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
    }
    return `<path d="${d}" fill="none" stroke="var(--accent, #f59e0b)" stroke-opacity="0.65" stroke-width="1.8" marker-end="url(#dg-arrow)"/>`;
  }).join('');

  const nodeEls = nodes.map((n, idx) => {
    const p = pos.get(n.id);
    const accentNode = idx === 0;
    const stroke = accentNode ? 'var(--accent, #f59e0b)' : 'rgba(255,255,255,0.16)';
    const labelY = n.sub ? p.y + 25 : p.y + 34;
    return `
      <g>
        <rect x="${p.x}" y="${p.y}" width="${boxW}" height="${boxH}" rx="11" fill="#14171e" stroke="${stroke}" stroke-width="${accentNode ? 1.6 : 1.1}"/>
        <text x="${p.cx}" y="${labelY}" text-anchor="middle" fill="#eef0f4" font-family="'Space Grotesk','Noto Sans SC',sans-serif" font-size="13" font-weight="600">${escapeHtml(n.label)}</text>
        ${n.sub ? `<text x="${p.cx}" y="${p.y + 44}" text-anchor="middle" fill="#9aa2b1" font-family="'JetBrains Mono','Noto Sans SC',monospace" font-size="10.5">${escapeHtml(n.sub)}</text>` : ''}
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="diagram-svg">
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
    if (saved?.dsl) { dsl = saved.dsl; dir = saved.dir || 'LR'; }
  } catch {}

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ dsl, dir })); } catch {}
  }

  function render() {
    container.innerHTML = `
      <div class="diagram-shell">
        <div class="diagram-pane">
          <div class="sandbox-bar">
            <span>DIAGRAM DSL (A [副标题] -> B)</span>
            <div class="sandbox-bar-right">
              <button type="button" class="vp-btn${dir === 'LR' ? ' active' : ''}" data-dg-dir="LR">横向 LR</button>
              <button type="button" class="vp-btn${dir === 'TD' ? ' active' : ''}" data-dg-dir="TD">纵向 TD</button>
            </div>
          </div>
          <textarea id="dg-input" class="sandbox-textarea" spellcheck="false">${escapeHtml(dsl)}</textarea>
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
        </div>
      </div>
    `;

    const input = container.querySelector('#dg-input');
    const preview = container.querySelector('#dg-preview');
    const update = () => {
      dsl = input.value;
      preview.innerHTML = renderDiagramSvg(dsl, dir);
      persist();
    };
    input.addEventListener('input', update);

    container.querySelectorAll('[data-dg-dir]').forEach(btn => {
      btn.addEventListener('click', () => {
        dir = btn.getAttribute('data-dg-dir');
        render();
      });
    });

    container.querySelector('#dg-preset-btn').addEventListener('click', () => {
      presetIdx = (presetIdx + 1) % PRESETS.length;
      dsl = PRESETS[presetIdx].dsl;
      dir = PRESETS[presetIdx].dir;
      render();
      onToast && onToast(`已切换架构图：${PRESETS[presetIdx].name}`);
    });

    container.querySelector('#dg-export-svg').addEventListener('click', () => {
      const svg = renderDiagramSvg(dsl, dir).replace(/var\(--accent,\s*#f59e0b\)/g, '#f59e0b');
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vibekb-architecture.svg';
      a.click();
      URL.revokeObjectURL(url);
      onToast && onToast('已导出矢量架构图 .svg');
    });

    container.querySelector('#dg-save-note').addEventListener('click', () => {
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
