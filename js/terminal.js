/* =========================================================
   js/terminal.js — Quake-Style Vibe Shell + Local Semantic RAG
   Zero-dependency CLI over your Knowledge Base & 800+ News Feed
   ========================================================= */

import { escapeHtml } from './markdown.js';

function tokenize(text) {
  const s = String(text || '').toLowerCase();
  const words = s.match(/[a-z0-9_.-]{2,}|[\u4e00-\u9fa5]{1,}/g) || [];
  const tokens = new Set();
  words.forEach(w => {
    if (/^[\u4e00-\u9fa5]+$/.test(w) && w.length >= 2) {
      for (let i = 0; i < w.length - 1; i++) tokens.add(w.slice(i, i + 2));
      if (w.length <= 4) tokens.add(w);
    } else {
      tokens.add(w);
    }
  });
  return [...tokens];
}

export function queryLocalRag(question, items) {
  const q = String(question || '').trim();
  if (!q || !Array.isArray(items)) return { answer: '', citations: [] };
  const qTokens = tokenize(q);
  if (!qTokens.length) return { answer: '', citations: [] };

  const scored = items.map(item => {
    const title = String(item.title || '').toLowerCase();
    const desc = String(item.desc || item.summary || '').toLowerCase();
    const tags = [...(item.tags || []), ...(item.stack || []), item.label || '', item.category || ''].join(' ').toLowerCase();
    const body = String(item.content || item.full_content || '').toLowerCase();

    let score = 0;
    if (title.includes(q.toLowerCase())) score += 18;
    qTokens.forEach(t => {
      if (title.includes(t)) score += 6;
      if (tags.includes(t)) score += 4;
      if (desc.includes(t)) score += 3;
      if (body.includes(t)) score += 1.5;
    });

    // Prefer curated knowledge items slightly over raw news when tied
    if (score > 0 && item._kind !== 'news') score += 2.5;
    return { item, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);

  if (!scored.length) {
    return {
      answer: `在当前知识库与实时资讯中未检索到与「${q}」直接匹配的内容。你可以试试更短的关键词，或用 new ${q} 立即沉淀一条新笔记。`,
      citations: []
    };
  }

  const lines = [`基于你的个人知识引擎，共检索到 ${scored.length} 条高相关度来源：`];
  scored.forEach((s, idx) => {
    const raw = String(s.item.desc || s.item.summary || s.item.content || '')
      .replace(/[#*`>\n]+/g, ' ')
      .trim()
      .slice(0, 110);
    lines.push(`[${idx + 1}] ${s.item.title} — ${raw}${raw.length >= 110 ? '…' : ''}`);
  });

  return {
    answer: lines.join('\n'),
    citations: scored.map((s, idx) => ({
      index: idx + 1,
      key: s.item._key,
      title: s.item.title,
      kind: s.item.label || s.item.category || s.item._kind
    }))
  };
}

const COMMANDS = ['help', 'ask', 'ls', 'search', 'open', 'new', 'stats', 'goto', 'clear'];

export function createVibeTerminal({ overlay, getItems, onOpenItem, onNavigate, onCreateNote, onToast }) {
  if (!overlay) return null;

  const output = overlay.querySelector('#vt-output');
  const input = overlay.querySelector('#vt-input');
  const closeBtn = overlay.querySelector('#vt-close-btn');
  const history = [];
  let histIdx = -1;

  function scrollBottom() {
    if (output) output.scrollTop = output.scrollHeight;
  }

  function printHtml(html, cls = '') {
    const row = document.createElement('div');
    row.className = `vt-line ${cls}`.trim();
    row.innerHTML = html;
    output.appendChild(row);
    scrollBottom();
    return row;
  }

  function printWelcome() {
    output.innerHTML = '';
    printHtml(
      `<span class="vt-accent">VIBE.KB SHELL v17</span> <span class="vt-dim">— 个人知识引擎交互终端 · 本地 RAG 检索已就绪</span>`
    );
    printHtml(
      `<span class="vt-dim">试试输入：</span> <code>ask 如何设计 Linear 风格深色 UI</code> · <code>ls skills</code> · <code>search Claude</code> · <code>goto canvas</code> · <code>help</code>`
    );
  }

  function streamText(row, text, citations = []) {
    let i = 0;
    const pre = document.createElement('div');
    pre.className = 'vt-rag-text';
    row.appendChild(pre);
    const step = () => {
      i += 6;
      pre.textContent = text.slice(0, i);
      scrollBottom();
      if (i < text.length) {
        requestAnimationFrame(step);
      } else if (citations.length) {
        const cites = document.createElement('div');
        cites.className = 'vt-cites';
        cites.innerHTML = citations.map(c =>
          `<button type="button" class="vt-cite-btn" data-vt-open="${escapeHtml(c.key)}">[${c.index}] ${escapeHtml(c.title)} ↗</button>`
        ).join('');
        row.appendChild(cites);
        scrollBottom();
      }
    };
    requestAnimationFrame(step);
  }

  function runCommand(raw) {
    const cmdLine = raw.trim();
    if (!cmdLine) return;
    history.unshift(cmdLine);
    histIdx = -1;

    printHtml(`<span class="vt-prompt">vibe@kb:~$</span> <span>${escapeHtml(cmdLine)}</span>`, 'vt-echo');

    const [cmd, ...rest] = cmdLine.split(/\s+/);
    const arg = rest.join(' ').trim();
    const lc = cmd.toLowerCase();
    const all = getItems ? getItems() : [];

    if (lc === 'clear' || lc === 'cls') {
      printWelcome();
      return;
    }

    if (lc === 'help' || lc === '?') {
      printHtml(`
        <div class="vt-help-grid">
          <div><code>ask &lt;问题&gt;</code></div><div>本地知识库 + 实时资讯语义 RAG 流式问答</div>
          <div><code>ls [skills|tools|notes|news|projects]</code></div><div>列出指定模块的所有条目（可直接点击打开）</div>
          <div><code>search &lt;关键词&gt;</code></div><div>全文模糊检索所有知识与 800+ 资讯</div>
          <div><code>open &lt;关键词&gt;</code></div><div>直接打开最匹配条目的阅读抽屉</div>
          <div><code>new &lt;标题&gt;</code></div><div>快速创建一条本地工程笔记</div>
          <div><code>goto &lt;canvas|graph|sandbox|forge|kanban|...&gt;</code></div><div>瞬间跳转到任意视图或实验室</div>
          <div><code>stats</code></div><div>查看知识引擎实时统计与活跃指标</div>
          <div><code>clear</code></div><div>清空终端屏幕</div>
        </div>
      `);
      return;
    }

    if (lc === 'stats') {
      const counts = { skill: 0, tool: 0, note: 0, project: 0, news: 0 };
      all.forEach(it => { if (counts[it._kind] !== undefined) counts[it._kind]++; });
      const bar = (n, max) => '█'.repeat(Math.max(1, Math.min(18, Math.round((n / Math.max(1, max)) * 18))));
      printHtml(`
        <div class="vt-stats">
          <div><span class="vt-accent">SKILLS  </span> ${String(counts.skill).padStart(3)}  <span class="vt-bar">${bar(counts.skill, 15)}</span></div>
          <div><span class="vt-accent">TOOLS   </span> ${String(counts.tool).padStart(3)}  <span class="vt-bar">${bar(counts.tool, 15)}</span></div>
          <div><span class="vt-accent">NOTES   </span> ${String(counts.note).padStart(3)}  <span class="vt-bar">${bar(counts.note, 15)}</span></div>
          <div><span class="vt-accent">PROJECTS</span> ${String(counts.project).padStart(3)}  <span class="vt-bar">${bar(counts.project, 15)}</span></div>
          <div><span class="vt-accent">NEWS    </span> ${String(counts.news).padStart(3)}  <span class="vt-bar">${bar(counts.news, 900)}</span></div>
        </div>
      `);
      return;
    }

    if (lc === 'ls') {
      const map = { skills: 'skill', skill: 'skill', tools: 'tool', tool: 'tool', notes: 'note', note: 'note', projects: 'project', news: 'news' };
      const kind = map[arg.toLowerCase()];
      const list = (kind ? all.filter(x => x._kind === kind) : all.filter(x => x._kind !== 'news')).slice(0, 14);
      if (!list.length) {
        printHtml(`<span class="vt-dim">没有找到匹配的条目。试试 ls skills / ls tools / ls notes</span>`);
        return;
      }
      printHtml(list.map(it =>
        `<button type="button" class="vt-row-link" data-vt-open="${escapeHtml(it._key)}"><span class="vt-badge">${escapeHtml(it._kind.toUpperCase())}</span> ${escapeHtml(it.title)}</button>`
      ).join(''));
      return;
    }

    if (lc === 'search' || lc === 'find' || lc === 'grep') {
      if (!arg) { printHtml(`<span class="vt-err">用法：search &lt;关键词&gt;</span>`); return; }
      const q = arg.toLowerCase();
      const hits = all.filter(x => `${x.title || ''} ${x.desc || ''} ${x.summary || ''} ${(x.tags || []).join(' ')}`.toLowerCase().includes(q)).slice(0, 10);
      if (!hits.length) { printHtml(`<span class="vt-dim">未找到包含「${escapeHtml(arg)}」的条目</span>`); return; }
      printHtml(`<span class="vt-dim">找到 ${hits.length} 条结果（点击打开）：</span>` + hits.map(it =>
        `<button type="button" class="vt-row-link" data-vt-open="${escapeHtml(it._key)}"><span class="vt-badge">${escapeHtml(it._kind.toUpperCase())}</span> ${escapeHtml(it.title)}</button>`
      ).join(''));
      return;
    }

    if (lc === 'open') {
      if (!arg) { printHtml(`<span class="vt-err">用法：open &lt;标题关键词&gt;</span>`); return; }
      const q = arg.toLowerCase();
      const hit = all.find(x => (x.title || '').toLowerCase().includes(q));
      if (!hit) { printHtml(`<span class="vt-err">未找到匹配「${escapeHtml(arg)}」的文档</span>`); return; }
      printHtml(`<span class="vt-ok">正在打开：${escapeHtml(hit.title)}</span>`);
      onOpenItem && onOpenItem(hit);
      return;
    }

    if (lc === 'goto' || lc === 'cd') {
      const target = arg.toLowerCase() || 'overview';
      onNavigate && onNavigate(target);
      printHtml(`<span class="vt-ok">已切换视图 → #/${escapeHtml(target)}</span>`);
      return;
    }

    if (lc === 'new') {
      if (!arg) { printHtml(`<span class="vt-err">用法：new &lt;笔记标题&gt;</span>`); return; }
      onCreateNote && onCreateNote(arg);
      printHtml(`<span class="vt-ok">已创建本地笔记「${escapeHtml(arg)}」并写入知识图谱</span>`);
      return;
    }

    if (lc === 'ask' || lc === 'ai') {
      if (!arg) { printHtml(`<span class="vt-err">用法：ask &lt;你的问题&gt;（例如：ask 如何设计暗色 UI）</span>`); return; }
      const { answer, citations } = queryLocalRag(arg, all);
      const row = printHtml('', 'vt-rag-row');
      streamText(row, answer, citations);
      return;
    }

    // Fallback: treat unknown multi-word Chinese/natural input directly as `ask`!
    const { answer, citations } = queryLocalRag(cmdLine, all);
    const row = printHtml('', 'vt-rag-row');
    streamText(row, answer, citations);
  }

  function open() {
    overlay.hidden = false;
    overlay.classList.add('open');
    setTimeout(() => input?.focus(), 30);
  }

  function close() {
    overlay.classList.remove('open');
    overlay.hidden = true;
  }

  function toggle() {
    if (overlay.hidden) open();
    else close();
  }

  output.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vt-open]');
    if (!btn) return;
    const key = btn.getAttribute('data-vt-open');
    const hit = (getItems ? getItems() : []).find(x => x._key === key);
    if (hit && onOpenItem) onOpenItem(hit);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = input.value;
      input.value = '';
      runCommand(val);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length && histIdx < history.length - 1) {
        histIdx++;
        input.value = history[histIdx];
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx > 0) {
        histIdx--;
        input.value = history[histIdx];
      } else {
        histIdx = -1;
        input.value = '';
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const cur = input.value.trim().toLowerCase();
      const match = COMMANDS.find(c => c.startsWith(cur));
      if (match) input.value = `${match} `;
    }
  });

  closeBtn?.addEventListener('click', close);
  overlay.querySelectorAll('[data-vt-quick]').forEach(btn => {
    btn.addEventListener('click', () => {
      const cmd = btn.getAttribute('data-vt-quick');
      if (cmd) runCommand(cmd);
    });
  });

  printWelcome();
  return { open, close, toggle, runCommand };
}
