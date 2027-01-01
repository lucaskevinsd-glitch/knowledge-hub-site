/* =========================================================
   js/toolbox.js — Vibe Dev Toolbox (Zero-Dependency Utilities)
   JSON · Token Estimator · Regex Lab · Color Contrast · Codec/UUID
   ========================================================= */

import { escapeHtml } from './markdown.js';

export function formatJsonSafe(raw, indent = 2) {
  try {
    const parsed = JSON.parse(raw);
    return { ok: true, output: JSON.stringify(parsed, null, indent), keys: typeof parsed === 'object' && parsed ? Object.keys(parsed).length : 0 };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export function estimateTokens(text) {
  const s = String(text || '');
  const cjk = (s.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g) || []).length;
  const nonCjk = s.length - cjk;
  const tokens = Math.ceil(cjk * 1.45 + nonCjk / 3.8);
  const words = s.trim() ? s.trim().split(/\s+/).length : 0;
  return {
    chars: s.length,
    cjk,
    words,
    tokens,
    costs: [
      { model: 'Claude Sonnet / GPT-5', input: (tokens / 1e6) * 3.0, output: (tokens / 1e6) * 15.0 },
      { model: 'Claude Opus / Pro', input: (tokens / 1e6) * 15.0, output: (tokens / 1e6) * 75.0 },
      { model: 'Gemini Flash / Mini', input: (tokens / 1e6) * 0.15, output: (tokens / 1e6) * 0.6 }
    ]
  };
}

export function testRegexSafe(pattern, flags, sample) {
  if (!pattern) return { ok: true, matches: [], highlighted: escapeHtml(sample) };
  try {
    const safeFlags = flags.includes('g') ? flags : `${flags}g`;
    const re = new RegExp(pattern, safeFlags);
    const matches = [];
    let lastIndex = 0;
    let html = '';
    let m;
    let guard = 0;
    while ((m = re.exec(sample)) !== null && guard++ < 200) {
      matches.push({ text: m[0], index: m.index, groups: m.slice(1) });
      html += escapeHtml(sample.slice(lastIndex, m.index));
      html += `<mark class="rx-hit">${escapeHtml(m[0])}</mark>`;
      lastIndex = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex += 1;
    }
    html += escapeHtml(sample.slice(lastIndex));
    return { ok: true, matches, highlighted: html };
  } catch (err) {
    return { ok: false, error: err.message, matches: [], highlighted: escapeHtml(sample) };
  }
}

export function normalizeHex(hex) {
  let h = String(hex || '').trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return `#${h.toLowerCase()}`;
}

export function hexToRgb(hex) {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const num = parseInt(norm.slice(1), 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function luminance({ r, g, b }) {
  const toLin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function contrastRatio(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return null;
  const l1 = luminance(a);
  const l2 = luminance(b);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return Math.round(ratio * 100) / 100;
}

export function pickReadableTextColor(bgHex) {
  const dark = contrastRatio(bgHex, '#0b0c0e') ?? 0;
  const light = contrastRatio(bgHex, '#ffffff') ?? 0;
  return dark >= light ? '#0b0c0e' : '#ffffff';
}

export function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function decodeBase64Utf8(raw) {
  let clean = String(raw ?? '').trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!clean) return '';
  const pad = clean.length % 4;
  if (pad === 1) throw new Error('Invalid Base64 length');
  if (pad > 1) clean += '='.repeat(4 - pad);
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function createToolbox({ container, onCopy, onToast }) {
  if (!container) return null;
  const TAB_ORDER = ['json', 'token', 'regex', 'color', 'codec'];
  let activeTool = 'json';
  const toolState = {
    json: {
      input: '{"studio":"VIBE.KB","stack":["Cloudflare","ES Modules","Canvas"],"ready":true}',
      indent: 2
    },
    token: {
      input: '请帮我把这份前端架构设计重构为零依赖 ES Modules，并补充单元测试与明暗主题切换。'
    },
    regex: {
      pattern: '\\{\\{([^{}]+)\\}\\}',
      flags: 'g',
      sample: '项目：{{项目名}}，技术栈：{{技术栈}}，目标：{{核心目标}}。'
    },
    color: {
      hex: '#f59e0b'
    },
    codec: {
      input: '',
      output: ''
    }
  };

  function copySafe(text, okMsg) {
    if (!text) {
      onToast?.('当前没有可复制的内容');
      return;
    }
    onCopy?.(text, okMsg);
  }

  function syncTabIndicator() {
    const tablist = container.querySelector('.tb-tabs');
    const activeBtn = tablist?.querySelector('.chip.active');
    if (!tablist || !activeBtn) return;
    let ind = tablist.querySelector('.tb-tab-indicator');
    if (!ind && typeof document !== 'undefined' && typeof document.createElement === 'function') {
      ind = document.createElement('span');
      ind.className = 'tb-tab-indicator';
      ind.setAttribute('aria-hidden', 'true');
      tablist.appendChild(ind);
    }
    if (!ind || !ind.style) return;
    const left = activeBtn.offsetLeft || 0;
    const width = activeBtn.offsetWidth || 0;
    if (width > 0) {
      ind.style.transform = `translateX(${left}px)`;
      ind.style.width = `${width}px`;
      ind.style.opacity = '1';
    }
  }

  function flashButton(btn, label) {
    if (!btn) return;
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    btn.classList.add('is-copied');
    if (label) btn.textContent = label;
    const t = setTimeout(() => {
      btn.classList.remove('is-copied');
      if (btn.isConnected) btn.textContent = orig;
    }, 1000);
    if (typeof t.unref === 'function') t.unref();
  }

  function render() {
    container.innerHTML = `
      <div class="tb-tabs" role="tablist" aria-label="开发者工具箱">
        <button type="button" class="chip${activeTool === 'json' ? ' active' : ''}" role="tab" aria-selected="${activeTool === 'json'}" data-tb-tab="json">JSON 格式化</button>
        <button type="button" class="chip${activeTool === 'token' ? ' active' : ''}" role="tab" aria-selected="${activeTool === 'token'}" data-tb-tab="token">Token & 成本估算</button>
        <button type="button" class="chip${activeTool === 'regex' ? ' active' : ''}" role="tab" aria-selected="${activeTool === 'regex'}" data-tb-tab="regex">正则实验室</button>
        <button type="button" class="chip${activeTool === 'color' ? ' active' : ''}" role="tab" aria-selected="${activeTool === 'color'}" data-tb-tab="color">配色对比度</button>
        <button type="button" class="chip${activeTool === 'codec' ? ' active' : ''}" role="tab" aria-selected="${activeTool === 'codec'}" data-tb-tab="codec">Base64 / URL / UUID</button>
      </div>
      <div class="tb-stage" id="tb-stage"></div>
    `;
    syncTabIndicator();
    renderStage();
  }

  function renderStage() {
    const stage = container.querySelector('#tb-stage');
    if (!stage) return;

    if (activeTool === 'json') {
      stage.innerHTML = `
        <div class="tb-split">
          <div class="tb-pane">
            <div class="tb-bar"><span>INPUT JSON</span><div class="tb-bar-btns"><button type="button" class="text-toggle" id="tb-json-fmt">格式化</button><button type="button" class="text-toggle" id="tb-json-min">压缩</button></div></div>
            <textarea id="tb-json-in" class="tb-textarea" spellcheck="false">${escapeHtml(toolState.json.input)}</textarea>
          </div>
          <div class="tb-pane">
            <div class="tb-bar"><span id="tb-json-status">VALID JSON</span><button type="button" class="text-toggle" id="tb-json-copy">复制结果</button></div>
            <pre id="tb-json-out" class="tb-pre"></pre>
          </div>
        </div>`;
      const input = stage.querySelector('#tb-json-in');
      const out = stage.querySelector('#tb-json-out');
      const st = stage.querySelector('#tb-json-status');
      let lastOk = false;
      const run = (indent = toolState.json.indent) => {
        toolState.json.input = input.value;
        toolState.json.indent = indent;
        const res = formatJsonSafe(input.value, indent);
        lastOk = res.ok;
        if (res.ok) {
          out.textContent = res.output;
          st.textContent = `VALID JSON · ${res.output.length} 字符`;
          st.classList.remove('tb-err');
        } else {
          out.textContent = res.error;
          st.textContent = 'SYNTAX ERROR';
          st.classList.add('tb-err');
        }
      };
      input.addEventListener('input', () => run(toolState.json.indent));
      stage.querySelector('#tb-json-fmt').addEventListener('click', (e) => { run(2); flashButton(e.currentTarget, '✓ 已格式化'); });
      stage.querySelector('#tb-json-min').addEventListener('click', (e) => { run(0); flashButton(e.currentTarget, '✓ 已压缩'); });
      stage.querySelector('#tb-json-copy').addEventListener('click', (e) => {
        if (!lastOk) {
          onToast?.('JSON 存在语法错误，请修正后再复制');
          return;
        }
        copySafe(out.textContent, '已复制 JSON');
        flashButton(e.currentTarget, '✓ 已复制');
      });
      run(toolState.json.indent);
      return;
    }

    if (activeTool === 'token') {
      stage.innerHTML = `
        <div class="tb-split">
          <div class="tb-pane">
            <div class="tb-bar"><span>PROMPT / CODE INPUT</span><button type="button" class="text-toggle" id="tb-tok-clear">清空</button></div>
            <textarea id="tb-tok-in" class="tb-textarea" placeholder="粘贴任意 Prompt、文章或代码，实时估算 Token 与主流模型调用成本...">${escapeHtml(toolState.token.input)}</textarea>
          </div>
          <div class="tb-pane tb-pad">
            <div class="tb-metrics" id="tb-tok-metrics"></div>
            <div class="tb-cost-list" id="tb-tok-costs"></div>
          </div>
        </div>`;
      const input = stage.querySelector('#tb-tok-in');
      const update = () => {
        toolState.token.input = input.value;
        const r = estimateTokens(input.value);
        stage.querySelector('#tb-tok-metrics').innerHTML = `
          <div class="tb-stat"><span>估算 Tokens</span><strong>${r.tokens.toLocaleString()}</strong></div>
          <div class="tb-stat"><span>总字符</span><strong>${r.chars.toLocaleString()}</strong></div>
          <div class="tb-stat"><span>中文字符</span><strong>${r.cjk.toLocaleString()}</strong></div>`;
        stage.querySelector('#tb-tok-costs').innerHTML = r.costs.map(c =>
          `<div class="tb-cost-row"><span>${escapeHtml(c.model)}</span><code>In $${c.input.toFixed(5)} · Out $${c.output.toFixed(5)}</code></div>`
        ).join('');
      };
      input.addEventListener('input', update);
      stage.querySelector('#tb-tok-clear').addEventListener('click', () => { input.value = ''; update(); input.focus(); });
      update();
      return;
    }

    if (activeTool === 'regex') {
      stage.innerHTML = `
        <div class="tb-rx-bar">
          <input type="text" id="tb-rx-pat" value="${escapeHtml(toolState.regex.pattern)}" placeholder="输入正则表达式...">
          <input type="text" id="tb-rx-flags" value="${escapeHtml(toolState.regex.flags)}" class="tb-rx-flags" placeholder="flags" aria-label="正则标志">
          <span class="mono-dim" id="tb-rx-count" aria-live="polite">0 匹配</span>
        </div>
        <div class="tb-split">
          <div class="tb-pane">
            <div class="tb-bar"><span>TEST STRING</span></div>
            <textarea id="tb-rx-sample" class="tb-textarea" spellcheck="false">${escapeHtml(toolState.regex.sample)}</textarea>
          </div>
          <div class="tb-pane">
            <div class="tb-bar"><span>MATCH HIGHLIGHT</span></div>
            <div id="tb-rx-out" class="tb-pre tb-rx-preview"></div>
          </div>
        </div>`;
      const pat = stage.querySelector('#tb-rx-pat');
      const flg = stage.querySelector('#tb-rx-flags');
      const smp = stage.querySelector('#tb-rx-sample');
      const out = stage.querySelector('#tb-rx-out');
      const cnt = stage.querySelector('#tb-rx-count');
      const run = () => {
        toolState.regex.pattern = pat.value;
        toolState.regex.flags = flg.value;
        toolState.regex.sample = smp.value;
        const res = testRegexSafe(pat.value, flg.value, smp.value);
        if (res.ok) {
          out.innerHTML = res.highlighted;
          cnt.textContent = `${res.matches.length} 处匹配`;
          cnt.classList.remove('tb-err');
        } else {
          out.textContent = `Regex Error: ${res.error}`;
          cnt.textContent = '语法错误';
          cnt.classList.add('tb-err');
        }
      };
      [pat, flg, smp].forEach(el => el.addEventListener('input', run));
      run();
      return;
    }

    if (activeTool === 'color') {
      const initHex = normalizeHex(toolState.color.hex) || '#f59e0b';
      stage.innerHTML = `
        <div class="tb-color-grid">
          <div class="tb-color-ctrl">
            <input type="color" id="tb-color-picker" value="${escapeHtml(initHex)}" aria-label="选择颜色">
            <input type="text" id="tb-color-hex" value="${escapeHtml(initHex)}" maxlength="7" aria-label="HEX 色值">
            <button type="button" class="btn-subtle" id="tb-color-copy">复制 HEX</button>
          </div>
          <div class="tb-color-cards" id="tb-color-cards"></div>
        </div>`;
      const picker = stage.querySelector('#tb-color-picker');
      const hexIn = stage.querySelector('#tb-color-hex');
      const cards = stage.querySelector('#tb-color-cards');
      const update = (rawHex) => {
        const norm = normalizeHex(rawHex);
        if (!norm) return;
        toolState.color.hex = norm;
        const rgb = hexToRgb(norm);
        const onDark = contrastRatio(norm, '#0b0c0e');
        const onLight = contrastRatio(norm, '#ffffff');
        const swatchFg = pickReadableTextColor(norm);
        const badge = (r) => r >= 7 ? 'AAA ✓' : (r >= 4.5 ? 'AA ✓' : '低对比度');
        cards.innerHTML = `
          <div class="tb-swatch" style="background:#0b0c0e;color:${escapeHtml(norm)}">
            <strong>深色背景 #0B0C0E</strong>
            <span>对比度 ${onDark}:1 · ${badge(onDark)}</span>
          </div>
          <div class="tb-swatch" style="background:#ffffff;color:${escapeHtml(norm)}">
            <strong>浅色背景 #FFFFFF</strong>
            <span>对比度 ${onLight}:1 · ${badge(onLight)}</span>
          </div>
          <div class="tb-swatch" style="background:${escapeHtml(norm)};color:${swatchFg}">
            <strong>RGB(${rgb.r}, ${rgb.g}, ${rgb.b})</strong>
            <span>HEX ${escapeHtml(norm.toUpperCase())}</span>
          </div>`;
      };
      picker.addEventListener('input', () => {
        hexIn.value = picker.value;
        update(picker.value);
      });
      hexIn.addEventListener('input', () => {
        const norm = normalizeHex(hexIn.value);
        if (norm) {
          picker.value = norm;
          update(norm);
        }
      });
      hexIn.addEventListener('blur', () => {
        const norm = normalizeHex(hexIn.value);
        hexIn.value = norm || toolState.color.hex;
      });
      stage.querySelector('#tb-color-copy').addEventListener('click', () => {
        const norm = normalizeHex(hexIn.value) || toolState.color.hex;
        copySafe(norm.toUpperCase(), '已复制色值');
      });
      update(initHex);
      return;
    }

    // Codec / UUID
    stage.innerHTML = `
      <div class="tb-codec-bar">
        <button type="button" class="btn-subtle" id="tb-b64-enc">Base64 编码</button>
        <button type="button" class="btn-subtle" id="tb-b64-dec">Base64 解码</button>
        <button type="button" class="btn-subtle" id="tb-url-enc">URL 编码</button>
        <button type="button" class="btn-subtle" id="tb-url-dec">URL 解码</button>
        <button type="button" class="btn-subtle-accent" id="tb-uuid-gen">生成 UUID v4</button>
      </div>
      <div class="tb-split">
        <div class="tb-pane">
          <div class="tb-bar"><span>INPUT</span><button type="button" class="text-toggle" id="tb-codec-swap">输出→输入</button></div>
          <textarea id="tb-codec-in" class="tb-textarea" placeholder="输入文本...">${escapeHtml(toolState.codec.input)}</textarea>
        </div>
        <div class="tb-pane">
          <div class="tb-bar"><span>OUTPUT</span><button type="button" class="text-toggle" id="tb-codec-copy">复制结果</button></div>
          <pre id="tb-codec-out" class="tb-pre">${escapeHtml(toolState.codec.output)}</pre>
        </div>
      </div>`;
    const cin = stage.querySelector('#tb-codec-in');
    const cout = stage.querySelector('#tb-codec-out');
    const setOut = (val) => {
      toolState.codec.output = val;
      cout.textContent = val;
    };
    cin.addEventListener('input', () => { toolState.codec.input = cin.value; });
    stage.querySelector('#tb-b64-enc').addEventListener('click', () => {
      try { setOut(encodeBase64Utf8(cin.value)); } catch (e) { setOut(e.message); }
    });
    stage.querySelector('#tb-b64-dec').addEventListener('click', () => {
      try { setOut(decodeBase64Utf8(cin.value)); } catch { setOut('Base64 解码失败'); }
    });
    stage.querySelector('#tb-url-enc').addEventListener('click', () => { setOut(encodeURIComponent(cin.value)); });
    stage.querySelector('#tb-url-dec').addEventListener('click', () => {
      try { setOut(decodeURIComponent(cin.value)); } catch { setOut('URL 解码失败'); }
    });
    stage.querySelector('#tb-uuid-gen').addEventListener('click', () => {
      const id = (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      }));
      setOut(id);
      onToast?.('已生成新的 UUID v4');
    });
    stage.querySelector('#tb-codec-swap').addEventListener('click', () => {
      if (!cout.textContent) return;
      cin.value = cout.textContent;
      toolState.codec.input = cin.value;
      cin.focus();
    });
    stage.querySelector('#tb-codec-copy').addEventListener('click', () => copySafe(cout.textContent, '已复制输出结果'));
  }

  container.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tb-tab]');
    if (tab) {
      activeTool = tab.getAttribute('data-tb-tab');
      render();
    }
  });

  container.addEventListener('keydown', (e) => {
    const tab = e.target.closest('[data-tb-tab]');
    if (!tab) return;
    const idx = TAB_ORDER.indexOf(tab.getAttribute('data-tb-tab'));
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_ORDER.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      activeTool = TAB_ORDER[nextIdx];
      render();
      container.querySelector(`[data-tb-tab="${activeTool}"]`)?.focus();
    }
  });

  render();
  return { render };
}
