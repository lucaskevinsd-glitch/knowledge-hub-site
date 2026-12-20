/* =========================================================
   js/skill-builder.js — Interactive Agent Skill Forger
   Compose, Preview, Export SKILL.md & Publish to Local Skills
   ========================================================= */

import { escapeHtml, mdToHtml } from './markdown.js';

const DRAFT_KEY = 'vibekb_skill_draft_v1';

const DEFAULT_SPEC = {
  slug: 'vibe-ui-polish',
  title: 'Vibe UI 质感精修工作流',
  description: '用于消除 AI 模板感、建立 1px 细线空间秩序、字体三角与触感微交互的前端精修技能。',
  triggers: '当用户要求重构页面 UI、提升设计高级感、去除廉价渐变或统一明暗主题时激活。',
  steps: [
    '审计当前色彩对比度与排版层级，确定唯一主强调色与中性背景层次',
    '替换同质化卡片结构，按内容密度区分 Bento、目录列表与滑出抽屉',
    '补充键盘快捷键（⌘K / ESC）、空状态与移动端断点适配',
    '执行静态语法校验、自动化测试并核对暗色/浅色双主题'
  ],
  antiPatterns: [
    '禁止堆叠霓虹紫蓝渐变与无意义的炫光球',
    '禁止用阻断式全屏欢迎页拖慢首屏访问',
    '禁止把几百 KB 静态数据直接内联进 HTML'
  ],
  verifyCmd: 'node --check js/app.js && node --test tests/*.test.*'
};

export function compileSkillMarkdown(spec) {
  const slug = String(spec.slug || 'custom-skill').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const title = String(spec.title || 'Untitled Skill').trim();
  const desc = String(spec.description || '').trim();
  const triggers = String(spec.triggers || '').trim();
  const steps = (spec.steps || []).map(s => String(s).trim()).filter(Boolean);
  const anti = (spec.antiPatterns || []).map(s => String(s).trim()).filter(Boolean);
  const verify = String(spec.verifyCmd || '').trim();

  const lines = [
    '---',
    `name: ${slug}`,
    `description: ${desc || title}`,
    '---',
    '',
    `# ${title}`,
    '',
    '## 激活条件 (When to Use)',
    triggers || '- 根据用户任务上下文按需激活',
    '',
    '## 执行步骤 (Workflow)',
    ...(steps.length ? steps.map((s, i) => `${i + 1}. ${s}`) : ['1. 明确需求边界并执行最小可行改动']),
    '',
    '## 反模式与约束 (Anti-Patterns)',
    ...(anti.length ? anti.map(a => `- ${a}`) : ['- 避免无故改动受保护的生产文件'])
  ];

  if (verify) {
    lines.push('', '## 验收命令 (Verification)', '```bash', verify, '```');
  }

  return lines.join('\n');
}

export function createSkillForger({ container, onCopy, onDownload, onPublishSkill, onToast }) {
  if (!container) return null;
  let spec = { ...DEFAULT_SPEC };
  let previewMode = 'raw'; // 'raw' | 'rendered'

  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (saved && saved.title) spec = { ...DEFAULT_SPEC, ...saved };
  } catch {}

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(spec)); } catch {}
  }

  function renderOutput() {
    const outEl = container.querySelector('#sf-output');
    if (!outEl) return;
    const md = compileSkillMarkdown(spec);
    if (previewMode === 'rendered') {
      outEl.className = 'sf-rendered prose';
      outEl.innerHTML = mdToHtml(md).html;
    } else {
      outEl.className = 'wb-output-pre sf-raw';
      outEl.textContent = md;
    }
    const stat = container.querySelector('#sf-stat');
    if (stat) stat.textContent = `${md.length} 字符 · ${md.split('\n').length} 行`;
  }

  function render() {
    container.innerHTML = `
      <div class="sf-grid">
        <div class="sf-form-card">
          <div class="form-row">
            <label class="field">
              <span>Skill 标题</span>
              <input type="text" id="sf-title" value="${escapeHtml(spec.title)}">
            </label>
            <label class="field field-sm">
              <span>Slug 标识</span>
              <input type="text" id="sf-slug" value="${escapeHtml(spec.slug)}">
            </label>
          </div>
          <label class="field">
            <span>一句话描述 (frontmatter description)</span>
            <input type="text" id="sf-desc" value="${escapeHtml(spec.description)}">
          </label>
          <label class="field">
            <span>触发条件 (When to Use)</span>
            <input type="text" id="sf-triggers" value="${escapeHtml(spec.triggers)}">
          </label>
          <label class="field">
            <span>核心工作流步骤（每行一步）</span>
            <textarea id="sf-steps" rows="4">${escapeHtml((spec.steps || []).join('\n'))}</textarea>
          </label>
          <label class="field">
            <span>反模式与红线约束（每行一条）</span>
            <textarea id="sf-anti" rows="3">${escapeHtml((spec.antiPatterns || []).join('\n'))}</textarea>
          </label>
          <label class="field">
            <span>验收命令 (Verification)</span>
            <input type="text" id="sf-verify" value="${escapeHtml(spec.verifyCmd || '')}">
          </label>
        </div>

        <div class="sf-preview-card">
          <div class="sandbox-bar">
            <span>SKILL.MD OUTPUT</span>
            <div class="sandbox-bar-right">
              <span class="mono-dim" id="sf-stat"></span>
              <button type="button" class="vp-btn${previewMode === 'raw' ? ' active' : ''}" data-sf-mode="raw">源码</button>
              <button type="button" class="vp-btn${previewMode === 'rendered' ? ' active' : ''}" data-sf-mode="rendered">渲染</button>
            </div>
          </div>
          <div id="sf-output"></div>
          <div class="sf-actions-bar">
            <button type="button" class="btn-subtle" id="sf-copy-btn">复制 SKILL.md</button>
            <button type="button" class="btn-subtle" id="sf-download-btn">下载 SKILL.md</button>
            <button type="button" class="btn-primary-sm" id="sf-publish-btn">发布到我的 Skills 库</button>
          </div>
        </div>
      </div>
    `;

    const syncFromInputs = () => {
      spec.title = container.querySelector('#sf-title').value;
      spec.slug = container.querySelector('#sf-slug').value;
      spec.description = container.querySelector('#sf-desc').value;
      spec.triggers = container.querySelector('#sf-triggers').value;
      spec.steps = container.querySelector('#sf-steps').value.split(/\r?\n/);
      spec.antiPatterns = container.querySelector('#sf-anti').value.split(/\r?\n/);
      spec.verifyCmd = container.querySelector('#sf-verify').value;
      saveDraft();
      renderOutput();
    };

    ['#sf-title', '#sf-slug', '#sf-desc', '#sf-triggers', '#sf-steps', '#sf-anti', '#sf-verify'].forEach(sel => {
      container.querySelector(sel).addEventListener('input', syncFromInputs);
    });

    container.querySelectorAll('[data-sf-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        previewMode = btn.getAttribute('data-sf-mode');
        container.querySelectorAll('[data-sf-mode]').forEach(b => b.classList.toggle('active', b === btn));
        renderOutput();
      });
    });

    container.querySelector('#sf-copy-btn').addEventListener('click', () => {
      onCopy && onCopy(compileSkillMarkdown(spec), '已复制 SKILL.md 全文');
    });

    container.querySelector('#sf-download-btn').addEventListener('click', () => {
      onDownload && onDownload(`${spec.slug || 'SKILL'}.md`, compileSkillMarkdown(spec));
      onToast && onToast('已下载 SKILL.md');
    });

    container.querySelector('#sf-publish-btn').addEventListener('click', () => {
      if (!spec.title.trim()) return;
      onPublishSkill && onPublishSkill({
        id: `local-skill-${Date.now()}`,
        label: 'Custom Skill',
        title: spec.title.trim(),
        desc: spec.description.trim() || '自定义锻造的 Agent Skill',
        tags: [spec.slug || 'skill', 'SKILL.md'],
        content: compileSkillMarkdown(spec)
      });
    });

    renderOutput();
  }

  render();
  return { render };
}
