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

export function hexToRgb(hex) {
  let h = String(hex || '').trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  const num = parseInt(h, 16);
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

export function createToolbox({ container, onCopy, onToast }) {
  if (!container) return null;
  let activeTool = 'json';

  function render() {
    container.innerHTML = `
      <div class="tb-tabs">
        <button type="button" class="chip${activeTool === 'json' ? ' active' : ''}" data-tb-tab="json">JSON 格式化</button>
        <button type="button" class="chip${activeTool === 'token' ? ' active' : ''}" data-tb-tab="token">Token & 成本估算</button>
        <button type="button" class="chip${activeTool === 'regex' ? ' active' : ''}" data-tb-tab="regex">正则实验室</button>
        <button type="button" class="chip${activeTool === 'color' ? ' active' : ''}" data-tb-tab="color">配色对比度</button>
        <button type="button" class="chip${activeTool === 'codec' ? ' active' : ''}" data-tb-tab="codec">Base64 / URL / UUID</button>
      </div>
      <div class="tb-stage" id="tb-stage"></div>
    `;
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
            <textarea id="tb-json-in" class="tb-textarea" spellcheck="false">{"studio":"VIBE.KB","stack":["Cloudflare","ES Modules","Canvas"],"ready":true}</textarea>
          </div>
          <div class="tb-pane">
            <div class="tb-bar"><span id="tb-json-status">VALID JSON</span><button type="button" class="text-toggle" id="tb-json-copy">复制结果</button></div>
            <pre id="tb-json-out" class="tb-pre"></pre>
          </div>
        </div>`;
      const input = stage.querySelector('#tb-json-in');
      const out = stage.querySelector('#tb-json-out');
      const st = stage.querySelector('#tb-json-status');
      const run = (indent = 2) => {
        const res = formatJsonSafe(input.value, indent);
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
      input.addEventListener('input', () => run(2));
      stage.querySelector('#tb-json-fmt').addEventListener('click', () => run(2));
      stage.querySelector('#tb-json-min').addEventListener('click', () => run(0));
      stage.querySelector('#tb-json-copy').addEventListener('click', () => onCopy(out.textContent, '已复制 JSON'));
      run(2);
      return;
    }

    if (activeTool === 'token') {
      stage.innerHTML = `
        <div class="tb-split">
          <div class="tb-pane">
            <div class="tb-bar"><span>PROMPT / CODE INPUT</span><button type="button" class="text-toggle" id="tb-tok-clear">清空</button></div>
            <textarea id="tb-tok-in" class="tb-textarea" placeholder="粘贴任意 Prompt、文章或代码，实时估算 Token 与主流模型调用成本...">请帮我把这份前端架构设计重构为零依赖 ES Modules，并补充单元测试与明暗主题切换。</textarea>
          </div>
          <div class="tb-pane tb-pad">
            <div class="tb-metrics" id="tb-tok-metrics"></div>
            <div class="tb-cost-list" id="tb-tok-costs"></div>
          </div>
        </div>`;
      const input = stage.querySelector('#tb-tok-in');
      const update = () => {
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
      stage.querySelector('#tb-tok-clear').addEventListener('click', () => { input.value = ''; update(); });
      update();
      return;
    }

    if (activeTool === 'regex') {
      stage.innerHTML = `
        <div class="tb-rx-bar">
          <input type="text" id="tb-rx-pat" value="\\{\\{([^{}]+)\\}\\}" placeholder="输入正则表达式...">
          <input type="text" id="tb-rx-flags" value="g" class="tb-rx-flags" placeholder="flags">
          <span class="mono-dim" id="tb-rx-count">0 匹配</span>
        </div>
        <div class="tb-split">
          <div class="tb-pane">
            <div class="tb-bar"><span>TEST STRING</span></div>
            <textarea id="tb-rx-sample" class="tb-textarea" spellcheck="false">项目：{{项目名}}，技术栈：{{技术栈}}，目标：{{核心目标}}。</textarea>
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
        const res = testRegexSafe(pat.value, flg.value, smp.value);
        if (res.ok) {
          out.innerHTML = res.highlighted;
          cnt.textContent = `${res.matches.length} 处匹配`;
        } else {
          out.textContent = `Regex Error: ${res.error}`;
          cnt.textContent = '语法错误';
        }
      };
      [pat, flg, smp].forEach(el => el.addEventListener('input', run));
      run();
      return;
    }

    if (activeTool === 'color') {
      stage.innerHTML = `
        <div class="tb-color-grid">
          <div class="tb-color-ctrl">
            <input type="color" id="tb-color-picker" value="#f59e0b">
            <input type="text" id="tb-color-hex" value="#f59e0b" maxlength="7">
            <button type="button" class="btn-subtle" id="tb-color-copy">复制 HEX</button>
          </div>
          <div class="tb-color-cards" id="tb-color-cards"></div>
        </div>`;
      const picker = stage.querySelector('#tb-color-picker');
      const hexIn = stage.querySelector('#tb-color-hex');
      const cards = stage.querySelector('#tb-color-cards');
      const update = (hex) => {
        const rgb = hexToRgb(hex);
        if (!rgb) return;
        const onDark = contrastRatio(hex, '#0b0c0e');
        const onLight = contrastRatio(hex, '#ffffff');
        const badge = (r) => r >= 7 ? 'AAA ✓' : (r >= 4.5 ? 'AA ✓' : '低对比度');
        cards.innerHTML = `
          <div class="tb-swatch" style="background:#0b0c0e;color:${escapeHtml(hex)}">
            <strong>深色背景 #0B0C0E</strong>
            <span>对比度 ${onDark}:1 · ${badge(onDark)}</span>
          </div>
          <div class="tb-swatch" style="background:#ffffff;color:${escapeHtml(hex)}">
            <strong>浅色背景 #FFFFFF</strong>
            <span>对比度 ${onLight}:1 · ${badge(onLight)}</span>
          </div>
          <div class="tb-swatch" style="background:${escapeHtml(hex)};color:#0b0c0e">
            <strong>RGB(${rgb.r}, ${rgb.g}, ${rgb.b})</strong>
            <span>HEX ${escapeHtml(hex.toUpperCase())}</span>
          </div>`;
      };
      picker.addEventListener('input', () => { hexIn.value = picker.value; update(picker.value); });
      hexIn.addEventListener('input', () => { if (hexToRgb(hexIn.value)) { picker.value = hexIn.value; update(hexIn.value); } });
      stage.querySelector('#tb-color-copy').addEventListener('click', () => onCopy(hexIn.value.toUpperCase(), '已复制色值'));
      update('#f59e0b');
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
          <div class="tb-bar"><span>INPUT</span></div>
          <textarea id="tb-codec-in" class="tb-textarea" placeholder="输入文本..."></textarea>
        </div>
        <div class="tb-pane">
          <div class="tb-bar"><span>OUTPUT</span><button type="button" class="text-toggle" id="tb-codec-copy">复制结果</button></div>
          <pre id="tb-codec-out" class="tb-pre"></pre>
        </div>
      </div>`;
    const cin = stage.querySelector('#tb-codec-in');
    const cout = stage.querySelector('#tb-codec-out');
    stage.querySelector('#tb-b64-enc').addEventListener('click', () => {
      try { cout.textContent = btoa(unescape(encodeURIComponent(cin.value))); } catch (e) { cout.textContent = e.message; }
    });
    stage.querySelector('#tb-b64-dec').addEventListener('click', () => {
      try { cout.textContent = decodeURIComponent(escape(atob(cin.value.trim()))); } catch (e) { cout.textContent = 'Base64 解码失败'; }
    });
    stage.querySelector('#tb-url-enc').addEventListener('click', () => { cout.textContent = encodeURIComponent(cin.value); });
    stage.querySelector('#tb-url-dec').addEventListener('click', () => {
      try { cout.textContent = decodeURIComponent(cin.value); } catch { cout.textContent = 'URL 解码失败'; }
    });
    stage.querySelector('#tb-uuid-gen').addEventListener('click', () => {
      const id = (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      }));
      cout.textContent = id;
      onToast && onToast('已生成新的 UUID v4');
    });
    stage.querySelector('#tb-codec-copy').addEventListener('click', () => onCopy(cout.textContent, '已复制输出结果'));
  }

  container.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tb-tab]');
    if (tab) {
      activeTool = tab.getAttribute('data-tb-tab');
      render();
    }
  });

  render();
  return { render };
}
