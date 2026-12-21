/* =========================================================
   js/graph.js — Interactive Zoomable/Pannable Knowledge Graph
   ========================================================= */

import { escapeHtml } from './markdown.js';

export function createKnowledgeGraph({ canvas, tooltip, onSelectItem }) {
  const ctx = canvas.getContext('2d');
  let nodes = [];
  let edges = [];
  let filterKind = 'all';
  let searchQuery = '';
  let hoverNode = null;
  let dragNode = null;
  let isPanning = false;
  let panStart = { x: 0, y: 0 };
  let dragMoved = false;
  let rafId = 0;

  // Camera transform
  let cam = { x: 0, y: 0, zoom: 1 };

  const getAccent = () =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f59e0b';

  function screenToWorld(sx, sy) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (sx - rect.width / 2 - cam.x) / cam.zoom + rect.width / 2,
      y: (sy - rect.height / 2 - cam.y) / cam.zoom + rect.height / 2
    };
  }

  function build(items) {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 960;
    const h = rect.height || 460;
    const cx = w / 2;
    const cy = h / 2;

    let filtered = items.slice();
    if (filterKind !== 'all') {
      filtered = filtered.filter(x => x._kind === filterKind);
    }

    nodes = [{
      id: 'hub-center',
      title: 'VIBE.KB',
      desc: '个人 Vibe Coding 知识中枢 · 点击任意周边节点进入阅读',
      kind: 'hub',
      keywords: 'vibe kb hub',
      x: cx,
      y: cy,
      vx: 0,
      vy: 0,
      r: 22,
      fixed: true
    }];

    filtered.forEach((item, idx) => {
      const angle = (idx / Math.max(1, filtered.length)) * Math.PI * 2 - Math.PI / 2;
      const ring = idx % 2 === 0 ? 0.30 : 0.42;
      const radius = Math.min(w, h) * ring;
      nodes.push({
        id: item._key,
        item,
        title: item.title,
        desc: item.desc || '',
        kind: item._kind,
        keywords: `${item.title || ''} ${item.label || ''} ${(item.tags || []).join(' ')} ${(item.stack || []).join(' ')}`.toLowerCase(),
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        r: item._kind === 'skill' ? 13 : (item._kind === 'project' ? 12 : 10.5)
      });
    });

    edges = [];
    const sharedTerms = ['ai', 'agent', 'vibe', 'skill', 'code', 'llm', 'prompt', 'pwa', 'cloudflare', '开发', '模型', '工具'];
    for (let i = 1; i < nodes.length; i++) {
      edges.push({ a: 0, b: i, strength: 0.38 });
      for (let j = i + 1; j < nodes.length; j++) {
        let connected = nodes[i].kind === nodes[j].kind;
        if (!connected) {
          for (const t of sharedTerms) {
            if (nodes[i].keywords.includes(t) && nodes[j].keywords.includes(t)) {
              connected = true;
              break;
            }
          }
        }
        if (connected && Math.abs(i - j) <= 4) {
          edges.push({ a: i, b: j, strength: 0.16 });
        }
      }
    }
  }

  function resetCamera() {
    cam = { x: 0, y: 0, zoom: 1 };
  }

  function zoomBy(factor) {
    cam.zoom = Math.max(0.55, Math.min(2.2, cam.zoom * factor));
  }

  function setFilter(kind, items) {
    filterKind = kind;
    build(items);
  }

  function setSearch(q) {
    searchQuery = (q || '').trim().toLowerCase();
  }

  function isMatch(node) {
    if (!searchQuery || node.kind === 'hub') return true;
    return node.keywords.includes(searchQuery) || (node.desc || '').toLowerCase().includes(searchQuery);
  }

  function step() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const tw = Math.floor(rect.width * dpr);
      const th = Math.floor(rect.height * dpr);
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }

      const w = rect.width;
      const h = rect.height;
      if (nodes.length) {
        nodes[0].x = w / 2;
        nodes[0].y = h / 2;
      }

      // Physics
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        if (dragNode === n) continue;
        n.vx += (w / 2 - n.x) * 0.00085;
        n.vy += (h / 2 - n.y) * 0.00085;
        for (let j = 0; j < nodes.length; j++) {
          if (i === j) continue;
          const o = nodes[j];
          const dx = n.x - o.x;
          const dy = n.y - o.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const minD = j === 0 ? 124 : 94;
          if (dist < minD) {
            const f = (minD - dist) * 0.024;
            n.vx += (dx / dist) * f;
            n.vy += (dy / dist) * f;
          }
        }
      }

      for (let e = 0; e < edges.length; e++) {
        const a = nodes[edges[e].a];
        const b = nodes[edges[e].b];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetLen = edges[e].a === 0 ? Math.min(w, h) * 0.36 : 138;
        const sf = (dist - targetLen) * 0.002 * edges[e].strength;
        if (!a.fixed && dragNode !== a) { a.vx += (dx / dist) * sf; a.vy += (dy / dist) * sf; }
        if (!b.fixed && dragNode !== b) { b.vx -= (dx / dist) * sf; b.vy -= (dy / dist) * sf; }
      }

      for (let k = 1; k < nodes.length; k++) {
        const nd = nodes[k];
        if (dragNode === nd) continue;
        nd.vx *= 0.86;
        nd.vy *= 0.86;
        nd.x += nd.vx;
        nd.y += nd.vy;
      }

      // Render
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2 + cam.x, h / 2 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-w / 2, -h / 2);

      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const accent = getAccent();
      const colorMap = {
        hub: accent,
        skill: accent,
        tool: '#38bdf8',
        note: '#10b981',
        project: '#a78bfa'
      };

      // Subtle concentric orbit guide rings
      ctx.strokeStyle = isLight ? 'rgba(20, 22, 26, 0.045)' : 'rgba(255, 255, 255, 0.035)';
      ctx.lineWidth = 1;
      [0.24, 0.39].forEach(r => {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, Math.min(w, h) * r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Edges
      for (let ei = 0; ei < edges.length; ei++) {
        const ea = nodes[edges[ei].a];
        const eb = nodes[edges[ei].b];
        const hi = hoverNode && (ea === hoverNode || eb === hoverNode);
        const dim = searchQuery && (!isMatch(ea) || !isMatch(eb));
        ctx.beginPath();
        ctx.moveTo(ea.x, ea.y);
        ctx.lineTo(eb.x, eb.y);
        ctx.strokeStyle = hi
          ? accent
          : (isLight ? `rgba(20, 22, 26, ${dim ? 0.03 : 0.1})` : `rgba(255, 255, 255, ${dim ? 0.025 : 0.09})`);
        ctx.lineWidth = hi ? 1.7 : 1;
        ctx.stroke();
      }

      // Nodes
      for (let ni = 0; ni < nodes.length; ni++) {
        const node = nodes[ni];
        const col = colorMap[node.kind] || accent;
        const active = hoverNode === node;
        const matched = isMatch(node);
        ctx.globalAlpha = matched ? 1 : 0.2;

        if (active || node.kind === 'hub' || (searchQuery && matched)) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.r + 8, 0, Math.PI * 2);
          ctx.fillStyle = node.kind === 'hub' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.22)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(node.x, node.y, active ? node.r + 2.2 : node.r, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();

        ctx.font = node.kind === 'hub'
          ? '700 11px "JetBrains Mono", monospace'
          : '500 11.5px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = isLight ? '#14161a' : '#e5e7eb';
        const shortTitle = node.title.length > 14 ? node.title.slice(0, 13) + '…' : node.title;
        ctx.fillText(shortTitle, node.x, node.y + node.r + 16);
      }

      ctx.globalAlpha = 1;
      ctx.restore();
    }

    rafId = requestAnimationFrame(step);
  }

  function start() {
    if (rafId) cancelAnimationFrame(rafId);
    step();
  }

  function hitNode(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const pt = screenToWorld(sx, sy);
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const dx = pt.x - n.x;
      const dy = pt.y - n.y;
      if (dx * dx + dy * dy <= (n.r + 9) * (n.r + 9)) {
        return { node: n, sx, sy, world: pt };
      }
    }
    return { node: null, sx, sy, world: pt };
  }

  function stopPointerInteraction() {
    dragNode = null;
    isPanning = false;
    if (tooltip) tooltip.hidden = true;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const hit = hitNode(e.clientX, e.clientY);
    dragMoved = false;
    if (hit.node && !hit.node.fixed) {
      dragNode = hit.node;
      canvas.setPointerCapture(e.pointerId);
    } else {
      isPanning = true;
      panStart = { x: e.clientX - cam.x, y: e.clientY - cam.y };
      canvas.setPointerCapture(e.pointerId);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const hit = hitNode(e.clientX, e.clientY);
    if (dragNode) {
      dragNode.x = hit.world.x;
      dragNode.y = hit.world.y;
      dragNode.vx = 0;
      dragNode.vy = 0;
      dragMoved = true;
    } else if (isPanning) {
      cam.x = e.clientX - panStart.x;
      cam.y = e.clientY - panStart.y;
      dragMoved = true;
    }
    hoverNode = hit.node;
    canvas.style.cursor = hit.node ? 'pointer' : (isPanning ? 'grabbing' : 'grab');

    if (tooltip) {
      if (hit.node && hit.node.item) {
        tooltip.hidden = false;
        tooltip.innerHTML = `<strong>${escapeHtml(hit.node.title)}</strong><span>${escapeHtml(hit.node.desc || '点击节点打开阅读')}</span>`;
        tooltip.style.left = `${Math.min(canvas.clientWidth - 270, Math.max(12, hit.sx + 16))}px`;
        tooltip.style.top = `${Math.max(12, hit.sy - 20)}px`;
      } else {
        tooltip.hidden = true;
      }
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    const hit = hitNode(e.clientX, e.clientY);
    if (!dragMoved && hit.node && hit.node.item && typeof onSelectItem === 'function') {
      onSelectItem(hit.node.item);
    }
    dragNode = null;
    isPanning = false;
  });

  canvas.addEventListener('pointerleave', () => {
    hoverNode = null;
    stopPointerInteraction();
  });

  // Browser takes over the gesture (e.g. touch scroll) -> release drag/pan state.
  canvas.addEventListener('pointercancel', () => {
    hoverNode = null;
    stopPointerInteraction();
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.1 : 0.91);
  }, { passive: false });

  return { build, start, resetCamera, zoomBy, setFilter, setSearch };
}
