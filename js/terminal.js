/* =========================================================
   js/terminal.js — Quake-Style Vibe Shell + Local Evidence RAG
   Zero-dependency CLI over your Knowledge Base & 800+ News Feed
   ========================================================= */

import { escapeHtml } from './markdown.js';
import { searchItems } from './search.js';

export function queryLocalRag(question, items) {
  const q = String(question || '').trim();
  if (!q || !Array.isArray(items)) return { answer: '', citations: [], terms: [] };

  const ranked = searchItems(items, q, { limit: 8 });
  if (!ranked.length) {
    return {
      answer: `在当前知识库与实时资讯中未检索到与「${q}」直接匹配的内容。你可以试试更短的关键词，或用 new ${q} 立即沉淀一条新笔记。`,
      citations: [],
      terms: []
    };
  }

  // A strong curated answer should lead with durable knowledge. News is kept
  // only when it is nearly as strong; weaker lexical coincidences are dropped.
  let hits = ranked;
  if (ranked[0].item._kind !== 'news') {
    const top = ranked[0];
    hits = [
      top,
      ...ranked.slice(1).filter(hit =>
        hit.item._kind === 'news' ? hit.score >= top.score * 0.85 : hit.score >= top.score * 0.25
      )
    ].slice(0, 4);
  } else {
    hits = ranked.slice(0, 4);
  }

  const lines = [`基于你的个人知识引擎，检索到 ${hits.length} 条相关证据（本地匹配，无需联网）：`];
  hits.forEach((hit, idx) => {
    const evidence = String(hit.snippet || hit.item.desc || hit.item.summary || '').replace(/\s+/g, ' ').trim();
    lines.push(`[${idx + 1}] ${hit.item.title} — ${evidence}`);
  });

  return {
    answer: lines.join('\n'),
    citations: hits.map((hit, idx) => ({
      index: idx + 1,
      key: hit.item._key,
      title: hit.item.title,
      kind: hit.item.label || hit.item.category || hit.item._kind,
      snippet: hit.snippet,
      score: Number(hit.score.toFixed(2)),
      terms: hit.terms
    })),
    terms: [...new Set(hits.flatMap(hit => hit.terms))]
  };
}

const COMMANDS = ['help', 'ask', 'ls', 'search', 'open', 'new', 'stats', 'goto', 'clear'];
const LS_KINDS = ['skills', 'tools', 'notes', 'projects', 'news'];
const GOTO_VIEWS = [
  'overview', 'skills', 'tools', 'notes', 'news', 'projects', 'prompts', 'saved',
  'graph', 'sandbox', 'toolbox', 'kanban', 'diagram', 'forge', 'flashcards', 'canvas'
];
const VALID_GOTO_VIEWS = new Set(GOTO_VIEWS);
const MAX_OUTPUT_ROWS = 120;

export function autocompleteTerminalInput(raw) {
  const value = String(raw || '');
  const trimmed = value.trimStart();
  if (!trimmed) return null;

  const hasSpace = /\s/.test(trimmed);
  if (!hasSpace) {
    const lower = trimmed.toLowerCase();
    const match = COMMANDS.find(c => c.startsWith(lower));
    return match ? `${match} ` : null;
  }

  const [cmd, ...rest] = trimmed.split(/\s+/);
  const lc = cmd.toLowerCase();
  const argPrefix = rest.join(' ').toLowerCase();

  if (lc === 'ls') {
    const match = LS_KINDS.find(k => k.startsWith(argPrefix));
    return match ? `ls ${match}` : null;
  }
  if (lc === 'goto' || lc === 'cd') {
    const match = GOTO_VIEWS.find(v => v.startsWith(argPrefix));
    return match ? `${lc} ${match}` : null;
  }
  return null;
}

export function createVibeTerminal({ overlay, getItems, onOpenItem, onNavigate, onCreateNote, onToast }) {
  if (!overlay) return null;

  const output = overlay.querySelector('#vt-output');
  const input = overlay.querySelector('#vt-input');
  const closeBtn = overlay.querySelector('#vt-close-btn');
  const history = [];
  let histIdx = -1;
  let draftInput = '';
  let previousFocus = null;
  let focusTimer = 0;
  const activeRafs = new Set();

  function cancelStreams() {
    if (focusTimer) {
      clearTimeout(focusTimer);
      focusTimer = 0;
    }
    activeRafs.forEach(id => cancelAnimationFrame(id));
    activeRafs.clear();
  }

  function scrollBottom() {
    if (output) output.scrollTop = output.scrollHeight;
  }

  function printHtml(html, cls = '') {
    if (!output) return null;
    while (output.childElementCount >= MAX_OUTPUT_ROWS) {
      output.removeChild(output.firstElementChild);
    }
    const row = document.createElement('div');
    row.className = `vt-line ${cls}`.trim();
    row.innerHTML = html;
    output.appendChild(row);
    scrollBottom();
    return row;
  }

  function printWelcome() {
    cancelStreams();
    if (!output) return;
    output.innerHTML = '';
    printHtml(
      `<span class="vt-accent">VIBE.KB SHELL v17</span> <span class="vt-dim">— 个人知识引擎交互终端 · 本地证据检索已就绪</span>`
    );
    printHtml(
      `<span class="vt-dim">试试输入：</span> <code>ask 如何设计 Linear 风格深色 UI</code> · <code>ls skills</code> · <code>search Claude</code> · <code>goto canvas</code> · <code>help</code>`
    );
  }

  function appendCitations(row, citations, query) {
    if (!citations.length || !row.isConnected) return;
    const cites = document.createElement('div');
    cites.className = 'vt-cites';
    cites.innerHTML = citations.map(c =>
      `<button type="button" class="vt-cite-btn" data-vt-open="${escapeHtml(c.key)}" data-vt-query="${escapeHtml(query)}" title="打开原文并定位匹配证据">[${c.index}] ${escapeHtml(c.title)} ↗</button>`
    ).join('');
    row.appendChild(cites);
    scrollBottom();
  }

  function streamText(row, text, citations = [], query = '') {
    if (!row) return;
    const pre = document.createElement('div');
    pre.className = 'vt-rag-text';
    row.appendChild(pre);

    const reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof requestAnimationFrame !== 'function') {
      pre.textContent = text;
      appendCitations(row, citations, query);
      scrollBottom();
      return;
    }

    let i = 0;
    let rafId = 0;
    const step = () => {
      activeRafs.delete(rafId);
      if (!pre.isConnected) return;
      i += 6;
      pre.textContent = text.slice(0, i);
      scrollBottom();
      if (i < text.length) {
        rafId = requestAnimationFrame(step);
        activeRafs.add(rafId);
      } else {
        appendCitations(row, citations, query);
      }
    };
    rafId = requestAnimationFrame(step);
    activeRafs.add(rafId);
  }

  function runCommand(raw) {
    const cmdLine = String(raw || '').trim();
    if (!cmdLine) return;
    if (history[0] !== cmdLine) {
      history.unshift(cmdLine);
    }
    histIdx = -1;
    draftInput = '';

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
          <div><code>ask &lt;问题&gt;</code></div><div>本地证据检索 RAG：相关度排序 + 原文摘录定位</div>
          <div><code>ls [skills|tools|notes|news|projects]</code></div><div>列出指定模块的所有条目（可直接点击打开）</div>
          <div><code>search &lt;关键词&gt;</code></div><div>按相关度全文检索标题、标签、摘要与正文</div>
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
      const bar = (n, max) => (n <= 0 ? '·' : '█'.repeat(Math.max(1, Math.min(18, Math.round((n / Math.max(1, max)) * 18)))));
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
      const map = { skills: 'skill', skill: 'skill', tools: 'tool', tool: 'tool', notes: 'note', note: 'note', projects: 'project', project: 'project', news: 'news' };
      const argLower = arg.toLowerCase();
      if (argLower && !map[argLower]) {
        printHtml(`<span class="vt-err">未知分类「${escapeHtml(arg)}」。可选：skills / tools / notes / projects / news</span>`);
        return;
      }
      const kind = map[argLower];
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
      const hits = searchItems(all, arg, { limit: 10 });
      if (!hits.length) { printHtml(`<span class="vt-dim">未找到包含「${escapeHtml(arg)}」的条目</span>`); return; }
      printHtml(`<span class="vt-dim">找到 ${hits.length} 条结果（按相关度排序，点击打开）：</span>` + hits.map(({ item: it, snippet }) =>
        `<button type="button" class="vt-row-link" data-vt-open="${escapeHtml(it._key)}" data-vt-query="${escapeHtml(arg)}" title="${escapeHtml(snippet)}"><span class="vt-badge">${escapeHtml(it._kind.toUpperCase())}</span><span class="vt-row-title">${escapeHtml(it.title)}</span><span class="vt-row-snippet">${escapeHtml(snippet)}</span></button>`
      ).join(''));
      return;
    }

    if (lc === 'open') {
      if (!arg) { printHtml(`<span class="vt-err">用法：open &lt;标题关键词&gt;</span>`); return; }
      const hit = searchItems(all, arg, { limit: 1 })[0]?.item;
      if (!hit) { printHtml(`<span class="vt-err">未找到匹配「${escapeHtml(arg)}」的文档</span>`); return; }
      printHtml(`<span class="vt-ok">正在打开：${escapeHtml(hit.title)}</span>`);
      onOpenItem && onOpenItem(hit, { query: arg });
      return;
    }

    if (lc === 'goto' || lc === 'cd') {
      const target = arg.toLowerCase() || 'overview';
      if (!VALID_GOTO_VIEWS.has(target)) {
        printHtml(`<span class="vt-err">未知视图「${escapeHtml(arg)}」。可选：${GOTO_VIEWS.join(' / ')}</span>`);
        return;
      }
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
      streamText(row, answer, citations, arg);
      return;
    }

    // Fallback: treat unknown multi-word Chinese/natural input directly as `ask`!
    const { answer, citations } = queryLocalRag(cmdLine, all);
    const row = printHtml('', 'vt-rag-row');
    streamText(row, answer, citations, cmdLine);
  }

  function open() {
    previousFocus = document.activeElement && typeof document.activeElement.focus === 'function'
      ? document.activeElement
      : null;
    overlay.hidden = false;
    overlay.classList.add('open');
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      focusTimer = 0;
      if (!overlay.hidden) input?.focus();
    }, 30);
  }

  function close() {
    if (focusTimer) {
      clearTimeout(focusTimer);
      focusTimer = 0;
    }
    overlay.classList.remove('open');
    overlay.hidden = true;
    if (previousFocus && previousFocus.isConnected) {
      previousFocus.focus();
    }
    previousFocus = null;
  }

  function toggle() {
    if (overlay.hidden) open();
    else close();
  }

  output?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vt-open]');
    if (!btn) return;
    const key = btn.getAttribute('data-vt-open');
    const hit = (getItems ? getItems() : []).find(x => x._key === key);
    const query = btn.getAttribute('data-vt-query') || '';
    if (hit && onOpenItem) onOpenItem(hit, query ? { query } : undefined);
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = input.value;
      input.value = '';
      runCommand(val);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length && histIdx < history.length - 1) {
        if (histIdx === -1) draftInput = input.value;
        histIdx++;
        input.value = history[histIdx];
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx > 0) {
        histIdx--;
        input.value = history[histIdx];
      } else if (histIdx === 0) {
        histIdx = -1;
        input.value = draftInput;
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const completed = autocompleteTerminalInput(input.value);
      if (completed) input.value = completed;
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
  return { open, close, toggle, runCommand, destroy: cancelStreams };
}
