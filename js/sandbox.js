/* =========================================================
   js/sandbox.js — Multi-Tab HTML/CSS/JS & Markdown Scratchpad
   With Console Capture, Viewport Switcher & .html Export
   ========================================================= */

import { mdToHtml, escapeHtml } from './markdown.js';
import { pulseMotionClass, LAB_MOTION_TOKENS } from './motion.js';

const STORAGE_KEY = 'vibekb_sandbox_v2';
const MAX_CONSOLE_LINES = 200;

const PRESETS = [
  {
    name: 'Obsidian Bento 状态卡',
    tab: 'html',
    html: `<div class="card">
  <div class="tag"><span class="dot"></span>VIBE COMPONENT // 01</div>
  <h2>实时组件演算板</h2>
  <p>支持 HTML / CSS / JS 分标签编写，右侧实时渲染并捕获 Console 输出。</p>
  <button id="ping-btn">触发微交互 & 打印日志</button>
</div>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #0b0c0e;
  font-family: system-ui, -apple-system, sans-serif;
  color: #eef0f4;
}
.card {
  width: 310px;
  padding: 22px;
  border-radius: 16px;
  background: #14171e;
  border: 1px solid rgba(255,255,255,0.1);
  box-shadow: 0 24px 60px rgba(0,0,0,0.45);
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: #f59e0b;
  font-family: monospace;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 4px rgba(16,185,129,0.2);
}
h2 { margin: 12px 0 6px; font-size: 20px; }
p { margin: 0 0 18px; font-size: 13px; color: #9aa2b1; line-height: 1.65; }
button {
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-radius: 9px;
  background: #f59e0b;
  color: #0b0c0e;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.12s, background 0.15s;
}
button:hover { background: #fbbf24; }
button:active { transform: scale(0.98); }`,
    js: `let clicks = 0;
const btn = document.getElementById('ping-btn');
btn.addEventListener('click', () => {
  clicks += 1;
  btn.textContent = '已触发 ' + clicks + ' 次 ✓';
  console.log('[Vibe Sandbox] button clicked:', { clicks, ts: new Date().toLocaleTimeString() });
});
console.log('Sandbox ready — 点击按钮试试 Console 捕获');`,
    md: `## Vibe Coding 架构速记\n\n- [x] 分离 HTML / CSS / JS 演算标签\n- [x] 捕获 iframe 内的 \`console.log\` 与报错\n- [ ] 一键导出独立 \`.html\` 文件\n\n| 指标 | 目标值 | 状态 |\n| --- | --- | --- |\n| 首屏加载 | < 300ms | 达标 |\n| 主题对比度 | WCAG AA | 达标 |\n\n\`\`\`js\nexport const studio = { vibe: 'obsidian', craft: 100 };\n\`\`\``
  },
  {
    name: '极简终端仪表盘',
    tab: 'html',
    html: `<div class="term">
  <div class="bar"><span>vibe-cli — zsh</span><span id="clock">--:--:--</span></div>
  <div class="body">
    <div><span class="p">$</span> vibe status --studio</div>
    <div class="ok">✓ Knowledge Graph: interactive (zoom + pan)</div>
    <div class="ok">✓ Prompt Workbench: live {{vars}}</div>
    <div class="ok">✓ RSS Worker: 22 feeds online</div>
  </div>
</div>`,
    css: `body { margin:0; min-height:100vh; display:grid; place-items:center; background:#0b0c0e; font-family:ui-monospace,monospace; color:#e2e8f0; }
.term { width:360px; border-radius:12px; background:#111318; border:1px solid rgba(245,158,11,0.35); overflow:hidden; box-shadow:0 24px 60px rgba(0,0,0,0.5); }
.bar { padding:9px 14px; background:#181c24; font-size:11px; color:#94a3b8; display:flex; justify-content:space-between; }
.body { padding:16px; font-size:12.5px; line-height:1.9; }
.p { color:#f59e0b; } .ok { color:#10b981; }`,
    js: `const el = document.getElementById('clock');
const tick = () => { el.textContent = new Date().toLocaleTimeString(); };
tick();
setInterval(tick, 1000);
console.log('Terminal clock mounted');`,
    md: `## 终端风格 UI 规范\n\n> 保持 1px 边框与清晰等宽字体，避免多余阴影。\n\n\`\`\`bash\nnpx wrangler deploy --config worker-wrangler.toml\n\`\`\``
  }
];

export function escapeInlineScript(code) {
  return String(code || '').replace(/<\/script/gi, '<\\/script');
}

export function escapeInlineStyle(css) {
  return String(css || '').replace(/<\/style/gi, '<\\/style');
}

export function buildSandboxHtml(files, { includeBridge = false } = {}) {
  const safeCss = escapeInlineStyle(files?.css || '');
  const safeHtml = String(files?.html || '');
  const safeJs = escapeInlineScript(files?.js || '');

  if (!includeBridge) {
    return `<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>VIBE.KB Sandbox Export</title>\n<style>\n${safeCss}\n</style>\n</head>\n<body>\n${safeHtml}\n<script>\n${safeJs}\n</script>\n</body>\n</html>`;
  }

  const bridge = `<script>
(function(){
  const fmt = (val) => {
    if (val instanceof Error) return val.stack || val.message || String(val);
    if (val === null) return 'null';
    if (val === undefined) return 'undefined';
    if (typeof val === 'object') {
      const seen = new WeakSet();
      try {
        return JSON.stringify(val, (k, v) => {
          if (typeof v === 'bigint') return v.toString() + 'n';
          if (typeof v === 'object' && v !== null) {
            if (seen.has(v)) return '[Circular]';
            seen.add(v);
          }
          return v;
        });
      } catch (e) {
        return String(val);
      }
    }
    return String(val);
  };
  const send = (level, args) => {
    try {
      const msg = Array.from(args).map(fmt).join(' ');
      parent.postMessage({ __vibeSandboxLog: true, level, msg }, '*');
    } catch (e) {}
  };
  ['log','info','warn','error'].forEach(fn => {
    const orig = console[fn];
    console[fn] = function(){ send(fn === 'info' ? 'log' : fn, arguments); orig && orig.apply(console, arguments); };
  });
  window.addEventListener('error', e => send('error', [e.message || 'Script error']));
  window.addEventListener('unhandledrejection', e => send('error', ['UnhandledPromiseRejection:', e.reason]));
})();
</script>`;

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${safeCss}</style></head><body>${safeHtml}${bridge}<script>${safeJs}</script></body></html>`;
}

export function createSandbox({
  editor,
  iframe,
  mdPreview,
  consoleEl,
  statusEl,
  onSaveAsNote,
  onToast
}) {
  let presetIdx = 0;
  let activeTab = 'html'; // 'html' | 'css' | 'js' | 'md'
  let files = { html: PRESETS[0].html, css: PRESETS[0].css, js: PRESETS[0].js, md: PRESETS[0].md };
  let debounce = null;
  let lastCodeSignature = null;

  function loadSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && saved.files) {
        files = { ...files, ...saved.files };
        if (['html', 'css', 'js', 'md'].includes(saved.activeTab)) {
          activeTab = saved.activeTab;
        }
      }
    } catch (e) {}
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ activeTab, files }));
    } catch (e) {}
  }

  function appendConsole(level, text) {
    if (!consoleEl) return;
    while (consoleEl.childElementCount >= MAX_CONSOLE_LINES) {
      consoleEl.removeChild(consoleEl.firstElementChild);
    }
    const row = document.createElement('div');
    row.className = `console-line console-${level}`;
    row.innerHTML = `<span class="console-ts">${new Date().toLocaleTimeString([], { hour12: false })}</span><span>${escapeHtml(text)}</span>`;
    consoleEl.appendChild(row);
    consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  function clearConsole() {
    if (consoleEl) consoleEl.innerHTML = '';
  }

  function buildSrcdoc() {
    return buildSandboxHtml(files, { includeBridge: true });
  }

  function renderOutput({ forceReload = false } = {}) {
    if (activeTab === 'md') {
      iframe.hidden = true;
      mdPreview.hidden = false;
      mdPreview.innerHTML = mdToHtml(files.md).html || '<p style="color:var(--text-muted)">开始输入 Markdown...</p>';
    } else {
      iframe.hidden = false;
      mdPreview.hidden = true;
      const sig = `${files.html}\u0000${files.css}\u0000${files.js}`;
      if (forceReload || sig !== lastCodeSignature) {
        lastCodeSignature = sig;
        clearConsole();
        iframe.srcdoc = buildSrcdoc();
      }
    }
    save();
    if (statusEl) {
      statusEl.textContent = `已自动保存 · ${(files[activeTab] || '').length} 字符`;
    }
  }

  function syncTabIndicator(activeBtn) {
    if (!activeBtn || !activeBtn.parentElement) return;
    const list = activeBtn.parentElement;
    let indicator = list.querySelector('.sb-tab-indicator');
    if (!indicator && typeof document !== 'undefined' && typeof document.createElement === 'function') {
      indicator = document.createElement('span');
      indicator.className = 'sb-tab-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      list.appendChild(indicator);
    }
    if (!indicator || !indicator.style) return;
    const left = activeBtn.offsetLeft || 0;
    const width = activeBtn.offsetWidth || 0;
    if (width > 0) {
      indicator.style.transform = `translateX(${left}px)`;
      indicator.style.width = `${width}px`;
      indicator.style.opacity = '1';
    }
  }

  function setTab(tab, opts = {}) {
    if (!['html', 'css', 'js', 'md'].includes(tab)) return;
    const prevTab = activeTab;
    activeTab = tab;
    editor.value = files[activeTab] || '';
    let activeBtn = null;
    document.querySelectorAll('[data-sb-tab]').forEach(btn => {
      const isActive = btn.getAttribute('data-sb-tab') === activeTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      if (isActive) activeBtn = btn;
    });
    syncTabIndicator(activeBtn);
    if (prevTab !== activeTab) {
      pulseMotionClass(editor, 'lab-fade-in', LAB_MOTION_TOKENS.durMed);
      pulseMotionClass(activeTab === 'md' ? mdPreview : iframe, 'lab-fade-in', LAB_MOTION_TOKENS.durMed);
    }
    renderOutput(opts);
  }

  function setViewport(vp) {
    document.querySelectorAll('[data-sb-vp]').forEach(btn => {
      const isActive = btn.getAttribute('data-sb-vp') === vp;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    iframe.classList.remove('vp-tablet', 'vp-mobile');
    if (vp === 'tablet') iframe.classList.add('vp-tablet');
    if (vp === 'mobile') iframe.classList.add('vp-mobile');
  }

  function cyclePreset() {
    presetIdx = (presetIdx + 1) % PRESETS.length;
    const p = PRESETS[presetIdx];
    files = { html: p.html, css: p.css, js: p.js, md: p.md };
    setTab(p.tab, { forceReload: true });
    onToast && onToast(`已切换示例：${p.name}`);
  }

  function downloadHtml() {
    const html = buildSandboxHtml(files, { includeBridge: false });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vibe-sandbox-export.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast && onToast('已导出独立 .html 文件');
  }

  function saveAsNote() {
    const content = activeTab === 'md'
      ? files.md
      : `## HTML\n\`\`\`html\n${files.html}\n\`\`\`\n\n## CSS\n\`\`\`css\n${files.css}\n\`\`\`\n\n## JavaScript\n\`\`\`js\n${files.js}\n\`\`\``;
    onSaveAsNote && onSaveAsNote({
      title: `演算板快照 · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      label: activeTab === 'md' ? 'Markdown Note' : 'Code Snippet',
      desc: '从代码与 Markdown 演算板直接归档的交互片段',
      content
    });
  }

  const handleMessage = (e) => {
    if (!editor.isConnected) {
      clearTimeout(debounce);
      window.removeEventListener('message', handleMessage);
      return;
    }
    if (!iframe || !iframe.contentWindow || e.source !== iframe.contentWindow) return;
    if (e.data && e.data.__vibeSandboxLog) {
      appendConsole(e.data.level || 'log', e.data.msg || '');
    }
  };
  window.addEventListener('message', handleMessage);

  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      editor.blur();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      const val = editor.value;
      if (e.shiftKey) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        if (val.slice(lineStart, lineStart + 2) === '  ') {
          editor.value = val.slice(0, lineStart) + val.slice(lineStart + 2);
          editor.selectionStart = Math.max(lineStart, start - 2);
          editor.selectionEnd = Math.max(lineStart, end - 2);
        }
      } else {
        editor.value = val.slice(0, start) + '  ' + val.slice(end);
        editor.selectionStart = editor.selectionEnd = start + 2;
      }
      files[activeTab] = editor.value;
      if (statusEl) statusEl.textContent = '渲染中...';
      clearTimeout(debounce);
      debounce = setTimeout(() => renderOutput(), 200);
    }
  });

  editor.addEventListener('input', () => {
    files[activeTab] = editor.value;
    if (statusEl) statusEl.textContent = '渲染中...';
    clearTimeout(debounce);
    debounce = setTimeout(() => renderOutput(), 200);
  });

  loadSaved();
  setTab(activeTab, { forceReload: true });

  return {
    setTab,
    setViewport,
    cyclePreset,
    downloadHtml,
    saveAsNote,
    clearConsole,
    destroy: () => {
      clearTimeout(debounce);
      window.removeEventListener('message', handleMessage);
    },
    getActiveCode: () => files[activeTab] || ''
  };
}
