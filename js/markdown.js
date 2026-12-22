/* =========================================================
   js/markdown.js — Offline Syntax Highlighter & Markdown Engine
   ========================================================= */

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function estimateReadTime(text) {
  const clean = String(text || '').replace(/\s+/g, '');
  if (!clean.length) return '1 min';
  return Math.max(1, Math.round(clean.length / 420)) + ' min read';
}

/**
 * Lightweight, zero-dependency, XSS-safe tokenizer for code blocks.
 * Supports JS/TS, JSON, HTML/XML, CSS, Bash/Shell, TOML, Python.
 */
export function highlightCode(rawCode, lang = '') {
  const l = String(lang || '').toLowerCase();
  const safe = escapeHtml(rawCode);

  // Use placeholder tokens so later regexes never corrupt earlier spans
  const tokens = [];
  const stash = (cls, text) => {
    const idx = tokens.length;
    tokens.push(`<span class="tok-${cls}">${text}</span>`);
    return `\u0000T${idx}\u0000`;
  };

  let out = safe;

  // Comments
  if (/^(html|xml|svg)$/.test(l)) {
    out = out.replace(/&lt;!--[\s\S]*?--&gt;/g, m => stash('comment', m));
    out = out.replace(/(&lt;\/?)([a-zA-Z][\w:-]*)/g, (_, br, tag) => br + stash('tag', tag));
    out = out.replace(/\b([a-zA-Z-:]+)(=)(&quot;[^&]*?&quot;)/g, (_, a, eq, v) => stash('attr', a) + eq + stash('string', v));
  } else if (/^(css|scss)$/.test(l)) {
    out = out.replace(/\/\*[\s\S]*?\*\//g, m => stash('comment', m));
    out = out.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, m => stash('string', m));
    out = out.replace(/(#[0-9a-fA-F]{3,8}\b)/g, m => stash('number', m));
    out = out.replace(/\b(\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms)?)\b/g, m => stash('number', m));
    out = out.replace(/([a-zA-Z-]+)(?=\s*:)/g, m => stash('attr', m));
  } else {
    // Line comments (// or #)
    out = out.replace(/(\/\*[\s\S]*?\*\/)/g, m => stash('comment', m));
    out = out.replace(/(^|[^:])(\/\/[^\n]*)/gm, (_, pre, c) => pre + stash('comment', c));
    if (/^(bash|sh|shell|zsh|toml|py|python|yaml|yml)$/.test(l)) {
      out = out.replace(/(#[^\n]*)/g, m => stash('comment', m));
    }
    // Strings
    out = out.replace(/(&quot;(?:\\.|[^&\\])*?&quot;|&#39;(?:\\.|[^&\\])*?&#39;|`(?:\\.|[^`\\])*?`)/g, m => stash('string', m));
    // JSON keys
    if (l === 'json') {
      out = out.replace(/\u0000T(\d+)\u0000(?=\s*:)/g, (_, idx) => {
        tokens[idx] = tokens[idx].replace('tok-string', 'tok-attr');
        return `\u0000T${idx}\u0000`;
      });
    }
    // Keywords
    const kw = /\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|async|await|try|catch|finally|throw|new|class|extends|import|export|from|default|true|false|null|undefined|def|in|not|and|or|npx|npm|node|git|curl)\b/g;
    out = out.replace(kw, m => stash('keyword', m));
    // Numbers
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, m => stash('number', m));
  }

  return out.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
}

/**
 * Full-featured safe Markdown -> HTML renderer with:
 * - Syntax highlighted code blocks + Copy button
 * - Headings with stable anchor IDs for TOC
 * - Tables, task checkboxes, blockquotes, nested lists, inline formatting
 */
export function mdToHtml(md, options = {}) {
  if (!md) return { html: '', codeBlocks: [] };
  const idPrefix = typeof options?.idPrefix === 'string' && /^[a-zA-Z][\w-]*$/.test(options.idPrefix)
    ? options.idPrefix
    : 'doc-h-';
  const codeBlocks = [];
  let text = String(md).replace(/\r\n/g, '\n');

  text = text.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push({ lang: lang || 'text', code: code.replace(/^\n+|\n+$/g, '') });
    return `\n%%CODEBLOCK_${idx}%%\n`;
  });

  const lines = text.split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  let headingIndex = 0;

  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };

  const inline = (s) => {
    let safe = escapeHtml(s);
    safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
    safe = safe.replace(/\[\[([^\[\]]+)\]\]/g, (_, target) => `<button type="button" class="wiki-link" data-wiki-link="${target}">${target}</button>`);
    safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    safe = safe.replace(/(^|[\s(>])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return safe;
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) { closeLists(); continue; }

    const cbMatch = trimmed.match(/^%%CODEBLOCK_(\d+)%%$/);
    if (cbMatch) {
      closeLists();
      const idx = Number(cbMatch[1]);
      const block = codeBlocks[idx];
      const highlighted = highlightCode(block.code, block.lang);
      out.push(
        `<div class="code-block">` +
          `<div class="code-block-head">` +
            `<span class="code-lang">${escapeHtml(block.lang)}</span>` +
            `<button type="button" class="code-copy-btn" data-code-idx="${idx}">复制代码</button>` +
          `</div>` +
          `<pre><code>${highlighted}</code></pre>` +
        `</div>`
      );
      continue;
    }

    if (/^---+$/.test(trimmed)) { closeLists(); out.push('<hr>'); continue; }

    // Markdown table support
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim())) {
      closeLists();
      const parseRow = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const headers = parseRow(trimmed);
      i += 1; // skip separator
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        i += 1;
        rows.push(parseRow(lines[i]));
      }
      out.push(
        `<div class="md-table-wrap"><table class="md-table"><thead><tr>${headers.map(h => `<th>${inline(h)}</th>`).join('')}</tr></thead>` +
        `<tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      );
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const level = Math.min(4, Math.max(2, hMatch[1].length));
      const hid = `${idPrefix}${headingIndex++}`;
      out.push(`<h${level} id="${hid}">${inline(hMatch[2])}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote>${inline(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    const taskMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (taskMatch) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul class="task-list">'); inUl = true; }
      const checked = taskMatch[1].toLowerCase() === 'x';
      out.push(`<li class="task-item"><span class="task-box${checked ? ' checked' : ''}">${checked ? '✓' : ''}</span><span>${inline(taskMatch[2])}</span></li>`);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push(`<li>${inline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${inline(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }

    closeLists();
    out.push(`<p>${inline(trimmed)}</p>`);
  }

  closeLists();
  return { html: out.join('\n'), codeBlocks };
}
