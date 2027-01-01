/* =========================================================
   js/canvas.js — Vibe Infinite Spatial Canvas (Obsidian/Figma Style)
   Pan/Zoom Dot-Grid · Draggable Cards · Live Bezier Wires · Auto-Layout
   ========================================================= */

import { escapeHtml } from './markdown.js';

const STORAGE_KEY = 'vibekb_spatial_canvas_v1';

const DEFAULT_CANVAS = {
  nodes: [
    {
      id: 'n-hub',
      x: 120,
      y: 120,
      w: 250,
      kind: 'hub',
      color: '#7c86f2',
      title: 'Vibe Coding 核心工作流',
      body: '审美参考 → 架构骨架 → AI 迭代 → 签名交互 → 自动化验收上线'
    },
    {
      id: 'n-skill',
      x: 460,
      y: 60,
      w: 240,
      kind: 'skill',
      color: '#38bdf8',
      title: 'AGENTS.md / SKILL.md',
      body: '用 30 行精确约束锁定受保护文件与交付验收命令。'
    },
    {
      id: 'n-edge',
      x: 460,
      y: 230,
      w: 240,
      kind: 'arch',
      color: '#22c55e',
      title: 'Cloudflare Pages + Workers',
      body: '零成本全球边缘托管 + Cron 定时抓取 22 个国际科技源。'
    },
    {
      id: 'n-ship',
      x: 780,
      y: 145,
      w: 230,
      kind: 'note',
      color: '#f59e0b',
      title: '持续沉淀与复利',
      body: '双击空白处新建节点，拖拽右侧圆点连线，支持直接导入站内任意知识卡片。'
    }
  ],
  edges: [
    { id: 'e-1', from: 'n-hub', to: 'n-skill' },
    { id: 'e-2', from: 'n-hub', to: 'n-edge' },
    { id: 'e-3', from: 'n-skill', to: 'n-ship' },
    { id: 'e-4', from: 'n-edge', to: 'n-ship' }
  ]
};

export function buildBezierPath(x1, y1, x2, y2) {
  const dx = Math.max(60, Math.abs(x2 - x1) * 0.52);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function computeZoomCamera({ cam, nextScale, anchorX, anchorY }) {
  const clamped = Math.max(0.35, Math.min(2, nextScale));
  return {
    x: anchorX - ((anchorX - cam.x) / cam.scale) * clamped,
    y: anchorY - ((anchorY - cam.y) / cam.scale) * clamped,
    scale: clamped
  };
}

export function computeCanvasBounds(nodes, getHeight = () => 112, pad = 64) {
  if (!Array.isArray(nodes) || !nodes.length) {
    return { minX: 0, minY: 0, width: 900, height: 520 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const w = n.w || 240;
    const h = Math.max(88, getHeight(n.id) || 112);
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + w);
    maxY = Math.max(maxY, n.y + h);
  }
  const ox = Math.floor(minX - pad);
  const oy = Math.floor(minY - pad);
  return {
    minX: ox,
    minY: oy,
    width: Math.max(640, Math.ceil(maxX - ox + pad)),
    height: Math.max(360, Math.ceil(maxY - oy + pad))
  };
}

export function findDropTargetNodeId(clientX, clientY, fallbackTarget = null, doc = typeof document !== 'undefined' ? document : null) {
  const hit = doc && typeof doc.elementFromPoint === 'function'
    ? doc.elementFromPoint(clientX, clientY)
    : null;
  const nodeEl = hit?.closest?.('[data-sc-node]') || fallbackTarget?.closest?.('[data-sc-node]');
  return nodeEl?.getAttribute?.('data-sc-node') || null;
}

export function createSpatialCanvas({ container, getKnowledgeItems, onOpenItem, onToast }) {
  if (!container) return null;

  const cloneDefault = () => JSON.parse(JSON.stringify(DEFAULT_CANVAS));
  let data = cloneDefault();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.nodes)) {
      data = {
        nodes: saved.nodes,
        edges: Array.isArray(saved.edges) ? saved.edges : []
      };
    }
  } catch {}

  const cam = { x: 20, y: 20, scale: 1 };
  let draggingNode = null;
  let panning = false;
  let panStart = { x: 0, y: 0, cx: 0, cy: 0 };
  let connectingFrom = null;
  let tempWireEnd = null;
  let selectedNodeId = null;

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
  }

  container.innerHTML = `
    <div class="sc-toolbar-shell" data-fab-open="false">
      <button type="button" class="sc-fab-toggle" id="sc-fab-toggle" aria-expanded="false" aria-controls="sc-toolbar-actions">工具栏 ▾</button>
      <div class="sc-toolbar" id="sc-toolbar-actions">
        <div class="sc-tool-left">
          <button type="button" class="btn-white-sm" id="sc-add-node">+ 新建节点</button>
          <select id="sc-import-select" class="sc-select" aria-label="从知识库导入">
            <option value="">+ 从知识库拖入卡片...</option>
          </select>
          <button type="button" class="btn-subtle" id="sc-auto-layout">自动排版</button>
          <button type="button" class="btn-subtle" id="sc-reset-cam">重置视角</button>
          <button type="button" class="btn-subtle" id="sc-reset-default">重置默认</button>
        </div>
        <div class="sc-tool-right">
          <span class="mono-dim" id="sc-zoom-label">100%</span>
          <button type="button" class="icon-btn-sm" id="sc-zoom-out" aria-label="缩小画布">−</button>
          <button type="button" class="icon-btn-sm" id="sc-zoom-in" aria-label="放大画布">+</button>
          <button type="button" class="btn-subtle" id="sc-export-svg">导出 SVG</button>
        </div>
      </div>
    </div>
    <div class="sc-viewport" id="sc-viewport" tabindex="0" aria-label="空间画布，可拖拽平移、滚轮缩放、Delete 删除选中节点">
      <div class="sc-world" id="sc-world">
        <svg class="sc-wires" id="sc-wires" width="4000" height="4000" style="overflow:visible"></svg>
        <div class="sc-nodes" id="sc-nodes"></div>
      </div>
      <div class="sc-hud">
        <span>双击空白新建 · 拖拽画布平移 · 滚轮缩放 · 拖右侧圆点连线 · Delete 删除选中</span>
      </div>
    </div>
  `;

  const toolbarShell = container.querySelector('.sc-toolbar-shell');
  const fabToggle = container.querySelector('#sc-fab-toggle');
  if (fabToggle && toolbarShell) {
    const setFabOpen = (open) => {
      toolbarShell.setAttribute('data-fab-open', open ? 'true' : 'false');
      fabToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      fabToggle.textContent = open ? '收起工具栏 ▴' : '工具栏 ▾';
    };
    fabToggle.addEventListener('click', () => {
      const next = toolbarShell.getAttribute('data-fab-open') !== 'true';
      setFabOpen(next);
    });
    toolbarShell.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && toolbarShell.getAttribute('data-fab-open') === 'true') {
        e.preventDefault();
        setFabOpen(false);
        fabToggle.focus();
      }
    });
  }

  const viewport = container.querySelector('#sc-viewport');
  const world = container.querySelector('#sc-world');
  const wiresSvg = container.querySelector('#sc-wires');
  const nodesLayer = container.querySelector('#sc-nodes');
  const importSelect = container.querySelector('#sc-import-select');
  const zoomLabel = container.querySelector('#sc-zoom-label');

  function syncImportOptions() {
    if (!importSelect || !getKnowledgeItems) return;
    const items = getKnowledgeItems().slice(0, 30);
    importSelect.innerHTML = `<option value="">+ 从知识库导入卡片 (${items.length})...</option>` +
      items.map(it => `<option value="${escapeHtml(it._key)}">[${escapeHtml(it.label || it._kind)}] ${escapeHtml(it.title)}</option>`).join('');
  }

  function applyCamera() {
    world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`;
    viewport.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    viewport.style.backgroundSize = `${24 * cam.scale}px ${24 * cam.scale}px`;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(cam.scale * 100)}%`;
  }

  function zoomAroundCenter(factor) {
    const anchorX = (viewport.clientWidth || 640) / 2;
    const anchorY = (viewport.clientHeight || 400) / 2;
    const next = computeZoomCamera({
      cam,
      nextScale: cam.scale * factor,
      anchorX,
      anchorY
    });
    cam.x = next.x;
    cam.y = next.y;
    cam.scale = next.scale;
    applyCamera();
  }

  function screenToWorld(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - cam.x) / cam.scale,
      y: (clientY - rect.top - cam.y) / cam.scale
    };
  }

  function getNodeHeight(nodeId) {
    const el = nodesLayer.querySelector(`[data-sc-node="${CSS.escape(nodeId)}"]`);
    return el ? el.offsetHeight : 112;
  }

  function renderWires() {
    let paths = '';
    data.edges.forEach(edge => {
      const a = data.nodes.find(n => n.id === edge.from);
      const b = data.nodes.find(n => n.id === edge.to);
      if (!a || !b) return;
      const x1 = a.x + (a.w || 240);
      const y1 = a.y + getNodeHeight(a.id) / 2;
      const x2 = b.x;
      const y2 = b.y + getNodeHeight(b.id) / 2;
      const d = buildBezierPath(x1, y1, x2, y2);
      paths += `
        <g class="sc-wire-group" data-edge-id="${escapeHtml(edge.id)}">
          <path class="sc-wire-hit" d="${d}" />
          <path class="sc-wire-base" d="${d}" />
          <path class="sc-wire-pulse" d="${d}" />
        </g>
      `;
    });

    if (connectingFrom && tempWireEnd) {
      const a = data.nodes.find(n => n.id === connectingFrom);
      if (a) {
        const x1 = a.x + (a.w || 240);
        const y1 = a.y + getNodeHeight(a.id) / 2;
        const d = buildBezierPath(x1, y1, tempWireEnd.x, tempWireEnd.y);
        paths += `<path class="sc-wire-temp" d="${d}" />`;
      }
    }
    wiresSvg.innerHTML = paths;
  }

  function renderNodes() {
    nodesLayer.innerHTML = data.nodes.map(node => {
      const isSel = selectedNodeId === node.id;
      return `
        <div class="sc-node${isSel ? ' is-selected' : ''}" data-sc-node="${escapeHtml(node.id)}"
             style="left:${node.x}px;top:${node.y}px;width:${node.w || 240}px;--node-color:${escapeHtml(node.color || '#7c86f2')}">
          <div class="sc-node-bar" data-sc-drag="${escapeHtml(node.id)}">
            <span class="sc-node-dot"></span>
            <span class="sc-node-kind">${escapeHtml((node.kind || 'note').toUpperCase())}</span>
            <div class="sc-node-ops">
              ${node.refKey ? `<button type="button" class="sc-mini-btn" data-sc-open="${escapeHtml(node.refKey)}" title="打开原文" aria-label="打开原文">↗</button>` : ''}
              <button type="button" class="sc-mini-btn" data-sc-del="${escapeHtml(node.id)}" title="删除节点" aria-label="删除节点">×</button>
            </div>
          </div>
          <div class="sc-node-title" contenteditable="true" spellcheck="false" data-sc-field="title" data-sc-id="${escapeHtml(node.id)}">${escapeHtml(node.title)}</div>
          <div class="sc-node-body" contenteditable="true" spellcheck="false" data-sc-field="body" data-sc-id="${escapeHtml(node.id)}">${escapeHtml(node.body || '')}</div>
          <button type="button" class="sc-port sc-port-in" data-sc-port-in="${escapeHtml(node.id)}" title="连线接入点" aria-label="连线接入点"></button>
          <button type="button" class="sc-port sc-port-out" data-sc-port-out="${escapeHtml(node.id)}" title="拖拽此圆点连接到其他卡片" aria-label="拖拽连线起点"></button>
        </div>
      `;
    }).join('');
    requestAnimationFrame(renderWires);
  }

  function deleteNodeById(id) {
    data.nodes = data.nodes.filter(n => n.id !== id);
    data.edges = data.edges.filter(ed => ed.from !== id && ed.to !== id);
    if (selectedNodeId === id) selectedNodeId = null;
    persist();
    renderNodes();
  }

  function addNode({ title = '新灵感节点', body = '点击此处直接编辑内容...', kind = 'note', color = '#7c86f2', x, y, refKey = '' } = {}) {
    const id = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cx = typeof x === 'number' ? x : Math.round((160 - cam.x) / cam.scale + (data.nodes.length % 4) * 32);
    const cy = typeof y === 'number' ? y : Math.round((120 - cam.y) / cam.scale + (data.nodes.length % 4) * 28);
    data.nodes.push({ id, x: cx, y: cy, w: 245, kind, color, title, body, refKey });
    selectedNodeId = id;
    persist();
    renderNodes();
    return id;
  }

  function autoLayout() {
    const cols = 3;
    data.nodes.forEach((n, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      n.x = 80 + col * 320;
      n.y = 70 + row * 195;
    });
    cam.x = 20; cam.y = 20; cam.scale = 1;
    persist();
    applyCamera();
    renderNodes();
    onToast && onToast('空间画布已自动网格整理');
  }

  function exportSvgSnapshot() {
    const bounds = computeCanvasBounds(data.nodes, getNodeHeight, 64);
    const edgePaths = data.edges.map(e => {
      const a = data.nodes.find(n => n.id === e.from);
      const b = data.nodes.find(n => n.id === e.to);
      if (!a || !b) return '';
      const ha = getNodeHeight(a.id);
      const hb = getNodeHeight(b.id);
      const d = buildBezierPath(
        a.x - bounds.minX + (a.w || 240),
        a.y - bounds.minY + ha / 2,
        b.x - bounds.minX,
        b.y - bounds.minY + hb / 2
      );
      return `<path d="${d}" fill="none" stroke="#7c86f2" stroke-width="2" stroke-opacity="0.7"/>`;
    }).join('');
    const nodeRects = data.nodes.map(n => {
      const w = n.w || 240;
      const h = Math.max(96, getNodeHeight(n.id));
      return `
      <g transform="translate(${n.x - bounds.minX},${n.y - bounds.minY})">
        <rect width="${w}" height="${h}" rx="10" fill="#111318" stroke="rgba(255,255,255,0.16)"/>
        <rect width="${w}" height="3" rx="2" fill="${escapeHtml(n.color || '#7c86f2')}"/>
        <text x="14" y="30" fill="#f7f8f8" font-family="Inter,sans-serif" font-size="13" font-weight="600">${escapeHtml((n.title || '').slice(0, 26))}</text>
        <text x="14" y="54" fill="#9ea5b0" font-family="Inter,sans-serif" font-size="11">${escapeHtml((n.body || '').slice(0, 34))}</text>
      </g>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}" viewBox="0 0 ${bounds.width} ${bounds.height}"><rect width="100%" height="100%" fill="#08090a"/>${edgePaths}${nodeRects}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vibekb-spatial-canvas.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast && onToast('已导出空间画布矢量 SVG');
  }

  // Pointer & Wheel Interactions
  viewport.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const portOut = e.target.closest('[data-sc-port-out]');
    if (portOut) {
      e.stopPropagation();
      connectingFrom = portOut.getAttribute('data-sc-port-out');
      tempWireEnd = screenToWorld(e.clientX, e.clientY);
      renderWires();
      return;
    }

    const dragBar = e.target.closest('[data-sc-drag]');
    if (dragBar && !e.target.closest('button')) {
      e.stopPropagation();
      const id = dragBar.getAttribute('data-sc-drag');
      const node = data.nodes.find(n => n.id === id);
      if (!node) return;
      selectedNodeId = id;
      const pt = screenToWorld(e.clientX, e.clientY);
      draggingNode = { node, dx: pt.x - node.x, dy: pt.y - node.y };
      nodesLayer.querySelectorAll('.sc-node').forEach(el => el.classList.toggle('is-selected', el.getAttribute('data-sc-node') === id));
      return;
    }

    if (e.target.closest('.sc-node')) return;

    selectedNodeId = null;
    nodesLayer.querySelectorAll('.sc-node.is-selected').forEach(el => el.classList.remove('is-selected'));
    panning = true;
    panStart = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
    viewport.classList.add('is-panning');
  });

  const handlePointerMove = (e) => {
    if (!container.isConnected) { destroy(); return; }
    if (draggingNode) {
      const pt = screenToWorld(e.clientX, e.clientY);
      draggingNode.node.x = Math.round(pt.x - draggingNode.dx);
      draggingNode.node.y = Math.round(pt.y - draggingNode.dy);
      const escapedId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(draggingNode.node.id)
        : String(draggingNode.node.id).replace(/["\\]/g, '\\$&');
      const el = nodesLayer.querySelector(`[data-sc-node="${escapedId}"]`);
      if (el) {
        el.style.left = `${draggingNode.node.x}px`;
        el.style.top = `${draggingNode.node.y}px`;
      }
      renderWires();
      return;
    }
    if (connectingFrom) {
      tempWireEnd = screenToWorld(e.clientX, e.clientY);
      renderWires();
      return;
    }
    if (panning) {
      cam.x = panStart.cx + (e.clientX - panStart.x);
      cam.y = panStart.cy + (e.clientY - panStart.y);
      applyCamera();
    }
  };

  const handlePointerUp = (e) => {
    if (!container.isConnected) { destroy(); return; }
    if (draggingNode) {
      draggingNode = null;
      persist();
    }
    if (connectingFrom) {
      const toId = findDropTargetNodeId(e.clientX, e.clientY, e.target);
      if (toId && toId !== connectingFrom) {
        const exists = data.edges.some(ed => ed.from === connectingFrom && ed.to === toId);
        if (!exists) {
          data.edges.push({ id: `e-${Date.now()}`, from: connectingFrom, to: toId });
          persist();
          onToast && onToast('已连接两个知识节点（点击连线可断开）');
        }
      }
      connectingFrom = null;
      tempWireEnd = null;
      renderWires();
    }
    if (panning) {
      panning = false;
      viewport.classList.remove('is-panning');
    }
  };

  // Touch scrolling / OS gestures cancel the pointer stream: never leave a stuck drag or pan.
  const handlePointerCancel = () => {
    if (!container.isConnected) { destroy(); return; }
    if (draggingNode) {
      draggingNode = null;
      persist();
    }
    if (connectingFrom) {
      connectingFrom = null;
      tempWireEnd = null;
      renderWires();
    }
    if (panning) {
      panning = false;
      viewport.classList.remove('is-panning');
    }
  };

  function destroy() {
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
  }

  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerCancel);

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const rect = viewport.getBoundingClientRect();
    const next = computeZoomCamera({
      cam,
      nextScale: cam.scale * factor,
      anchorX: e.clientX - rect.left,
      anchorY: e.clientY - rect.top
    });
    cam.x = next.x;
    cam.y = next.y;
    cam.scale = next.scale;
    applyCamera();
  }, { passive: false });

  viewport.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.target.isContentEditable) return;
    if (e.key === 'Escape') {
      if (connectingFrom) {
        connectingFrom = null;
        tempWireEnd = null;
        renderWires();
      } else if (selectedNodeId) {
        selectedNodeId = null;
        nodesLayer.querySelectorAll('.sc-node.is-selected').forEach(el => el.classList.remove('is-selected'));
      }
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId) {
      e.preventDefault();
      deleteNodeById(selectedNodeId);
      onToast && onToast('已删除选中节点');
    }
  });

  viewport.addEventListener('dblclick', (e) => {
    if (e.target.closest('.sc-node')) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    addNode({ x: Math.round(pt.x - 120), y: Math.round(pt.y - 40) });
  });

  nodesLayer.addEventListener('input', (e) => {
    const id = e.target.getAttribute('data-sc-id');
    const field = e.target.getAttribute('data-sc-field');
    if (!id || !field) return;
    const node = data.nodes.find(n => n.id === id);
    if (node) {
      node[field] = e.target.textContent;
      persist();
      renderWires();
    }
  });

  nodesLayer.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-sc-del]');
    if (delBtn) {
      deleteNodeById(delBtn.getAttribute('data-sc-del'));
      return;
    }
    const openBtn = e.target.closest('[data-sc-open]');
    if (openBtn && onOpenItem) {
      onOpenItem(openBtn.getAttribute('data-sc-open'));
    }
  });

  wiresSvg.addEventListener('click', (e) => {
    const grp = e.target.closest('[data-edge-id]');
    if (!grp) return;
    const id = grp.getAttribute('data-edge-id');
    data.edges = data.edges.filter(ed => ed.id !== id);
    persist();
    renderWires();
    onToast && onToast('已断开连线');
  });

  container.querySelector('#sc-add-node').addEventListener('click', () => addNode());
  container.querySelector('#sc-auto-layout').addEventListener('click', autoLayout);
  container.querySelector('#sc-reset-cam').addEventListener('click', () => {
    cam.x = 20; cam.y = 20; cam.scale = 1;
    applyCamera();
  });
  container.querySelector('#sc-reset-default').addEventListener('click', () => {
    data = cloneDefault();
    selectedNodeId = null;
    cam.x = 20; cam.y = 20; cam.scale = 1;
    persist();
    applyCamera();
    renderNodes();
    onToast && onToast('已恢复默认空间画布');
  });
  container.querySelector('#sc-zoom-in').addEventListener('click', () => zoomAroundCenter(1.15));
  container.querySelector('#sc-zoom-out').addEventListener('click', () => zoomAroundCenter(0.85));
  container.querySelector('#sc-export-svg').addEventListener('click', exportSvgSnapshot);

  importSelect.addEventListener('change', () => {
    const key = importSelect.value;
    if (!key || !getKnowledgeItems) return;
    const item = getKnowledgeItems().find(x => x._key === key);
    if (item) {
      const colorMap = { skill: '#7c86f2', tool: '#38bdf8', note: '#22c55e', project: '#f59e0b' };
      addNode({
        title: item.title,
        body: (item.desc || item.content || '').slice(0, 120),
        kind: item.label || item._kind,
        color: colorMap[item._kind] || '#7c86f2',
        refKey: item._key
      });
      onToast && onToast(`已将「${item.title}」添加到空间画布`);
    }
    importSelect.value = '';
  });

  applyCamera();
  renderNodes();
  syncImportOptions();

  return {
    addNode,
    syncImportOptions,
    refresh: () => { syncImportOptions(); renderNodes(); },
    destroy
  };
}
