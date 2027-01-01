/* =========================================================
   js/skill-builder.js — Dual-Mode Agent Skill & Rules Studio
   Compose SKILL.md OR Project Rules (AGENTS.md / .cursorrules / CLAUDE.md)
   ========================================================= */

import { escapeHtml, mdToHtml } from './markdown.js';

const DRAFT_KEY = 'vibekb_skill_draft_v2';

const DEFAULT_SPEC = {
  slug: 'vibe-ui-polish',
  title: 'Vibe UI 质感精修工作流',
  description: '用于消除 AI 模板感、建立 1px 细线空间秩序、字体层级与触感微交互的前端精修技能。',
  triggers: '当用户要求重构页面 UI、提升设计高级感、去除廉价渐变或统一视觉体系时激活。',
  steps: [
    '审计当前色彩对比度与排版层级，确定唯一主强调色与中性背景层次',
    '替换同质化卡片结构，按内容密度区分 Bento、目录列表与滑出抽屉',
    '补充键盘快捷键（⌘K / ESC）、空状态与移动端断点适配',
    '执行静态语法校验、自动化测试并验证交互流畅度'
  ],
  antiPatterns: [
    '禁止堆叠霓虹紫蓝渐变与无意义的炫光球',
    '禁止用阻断式全屏欢迎页拖慢首屏访问',
    '禁止把几百 KB 静态数据直接内联进 HTML'
  ],
  verifyCmd: 'node --check js/app.js && node --test tests/*.test.*'
};

const RULES_PRESETS = {
  nextjs: {
    targetFile: 'AGENTS.md',
    projectName: 'Next.js App Router SaaS',
    stack: 'Next.js 15, TypeScript, Tailwind CSS, Prisma / Drizzle',
    conventions: [
      '默认使用 React Server Components，仅在需要交互状态时标记 "use client"',
      '所有 API Route 和 Server Actions 必须使用 Zod 校验输入',
      'UI 组件统一遵循 Linear / Vercel 极简深色规范，避免过度阴影'
    ],
    protectedFiles: ['prisma/schema.prisma', '.env*', 'middleware.ts'],
    verifyCmd: 'npm run typecheck && npm run lint && npm run build'
  },
  workers: {
    targetFile: 'CLAUDE.md',
    projectName: 'Cloudflare Workers + Pages App',
    stack: 'Cloudflare Workers, Pages, Vanilla ES Modules, KV / D1',
    conventions: [
      '保持零多余框架依赖，优先使用 Web Standard API（fetch / Request / Response）',
      '所有外部数据拉取必须提供离线降级缓存与超时保护',
      '静态资源更新必须同步更新版本号或 Service Worker 缓存键'
    ],
    protectedFiles: ['worker.mjs', 'wrangler.toml', 'fetch-rss.js'],
    verifyCmd: 'node --check js/app.js && node --test tests/*.test.*'
  },
  fastapi: {
    targetFile: '.cursorrules',
    projectName: 'Python FastAPI AI Backend',
    stack: 'Python 3.12, FastAPI, Pydantic v2, SQLAlchemy Async, uv',
    conventions: [
      '所有路由函数必须显式声明 Pydantic Request/Response 模型与类型注解',
      '数据库读写统一通过 async session 依赖注入，禁止在路由中裸写 SQL',
      '外部 LLM 调用必须设置 timeout、retry 与结构化日志追踪'
    ],
    protectedFiles: ['alembic/env.py', 'pyproject.toml', '.env'],
    verifyCmd: 'uv run pytest && uv run ruff check .'
  }
};

export function sanitizeSkillSlug(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'custom-skill';
}

export function sanitizeTargetFilename(raw, fallback = 'AGENTS.md') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function getStudioFilename(studioMode, spec, rules) {
  if (studioMode === 'rules') {
    return sanitizeTargetFilename(rules?.targetFile, 'AGENTS.md');
  }
  return `${sanitizeSkillSlug(spec?.slug)}.md`;
}

export function compileSkillMarkdown(spec) {
  const rawSlug = String(spec.slug || 'custom-skill').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const slug = rawSlug.replace(/-+/g, '') ? rawSlug : 'custom-skill';
  const title = String(spec.title || 'Untitled Skill').trim();
  const desc = String(spec.description || '').trim();
  const triggers = String(spec.triggers || '').trim();
  const steps = (spec.steps || []).map(s => String(s).trim()).filter(Boolean);
  const anti = (spec.antiPatterns || []).map(a => String(a).trim()).filter(Boolean);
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

export function compileProjectRules(rules) {
  const name = String(rules.projectName || 'My Vibe Project').trim();
  const stack = String(rules.stack || '').trim();
  const conv = (rules.conventions || []).map(s => String(s).trim()).filter(Boolean);
  const prot = (rules.protectedFiles || []).map(s => String(s).trim()).filter(Boolean);
  const verify = String(rules.verifyCmd || '').trim();

  const lines = [
    `# ${name} — AI Coding Agent Rules`,
    '',
    '## Tech Stack',
    `- ${stack || 'TypeScript / Modern Web'}`,
    '',
    '## Engineering Conventions',
    ...(conv.length ? conv.map(c => `- ${c}`) : ['- Keep changes minimal, modular, and well-tested.']),
    '',
    '## Protected Files (DO NOT MODIFY WITHOUT EXPLICIT APPROVAL)',
    ...(prot.length ? prot.map(p => `- \`${p}\``) : ['- `.env`']),
    '',
    '## Before Finishing Any Task',
    '1. Verify all modified files pass static checks and automated tests.',
    '2. Keep responses concise and report exact file paths changed.'
  ];

  if (verify) {
    lines.push('', '```bash', verify, '```');
  }

  return lines.join('\n');
}

export function createSkillForger({ container, onCopy, onDownload, onPublishSkill, onToast }) {
  if (!container) return null;
  let studioMode = 'skill'; // 'skill' | 'rules'
  let activePreset = 'workers';
  let spec = { ...DEFAULT_SPEC, steps: [...DEFAULT_SPEC.steps], antiPatterns: [...DEFAULT_SPEC.antiPatterns] };
  let rules = { ...RULES_PRESETS.workers, conventions: [...RULES_PRESETS.workers.conventions], protectedFiles: [...RULES_PRESETS.workers.protectedFiles] };
  let previewMode = 'raw';

  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (saved?.spec?.title) spec = { ...DEFAULT_SPEC, ...saved.spec };
    if (saved?.rules?.projectName) rules = { ...RULES_PRESETS.workers, ...saved.rules };
  } catch {}

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ spec, rules })); } catch {}
  }

  function getCompiled() {
    return studioMode === 'skill' ? compileSkillMarkdown(spec) : compileProjectRules(rules);
  }

  function getFilename() {
    return getStudioFilename(studioMode, spec, rules);
  }

  function computeStepsDone() {
    if (studioMode === 'skill') {
      const checks = [
        Boolean(spec.title?.trim() && spec.slug?.trim()),
        Boolean(spec.description?.trim() && spec.triggers?.trim()),
        Boolean((spec.steps || []).some(s => s.trim())),
        Boolean(spec.verifyCmd?.trim())
      ];
      return { checks, count: checks.filter(Boolean).length, labels: ['定位', '触发', '步骤', '验收'] };
    }
    const checks = [
      Boolean(rules.projectName?.trim() && rules.targetFile?.trim()),
      Boolean(rules.stack?.trim()),
      Boolean((rules.conventions || []).some(s => s.trim())),
      Boolean(rules.verifyCmd?.trim())
    ];
    return { checks, count: checks.filter(Boolean).length, labels: ['项目', '技术栈', '约定', '验收'] };
  }

  function syncStepProgress() {
    const bar = container.querySelector('#sf-step-progress');
    if (!bar) return;
    const { checks, count, labels } = computeStepsDone();
    bar.setAttribute('aria-valuenow', String(count));
    bar.setAttribute('aria-valuetext', `已完成 ${count} / 4 步`);
    const fill = bar.querySelector('.sf-step-line-fill');
    if (fill) fill.style.width = `${(count / 4) * 100}%`;
    bar.querySelectorAll('.sf-step-dot').forEach((dot, i) => {
      dot.classList.toggle('is-done', Boolean(checks[i]));
      const lbl = dot.querySelector('.sf-step-label');
      if (lbl && labels[i]) lbl.textContent = labels[i];
    });
  }

  function renderOutput() {
    const outEl = container.querySelector('#sf-output');
    if (!outEl) return;
    const md = getCompiled();
    const filename = getFilename();
    if (previewMode === 'rendered') {
      outEl.className = 'sf-rendered prose';
      outEl.innerHTML = mdToHtml(md).html;
    } else {
      outEl.className = 'wb-output-pre sf-raw';
      outEl.textContent = md;
    }
    const stat = container.querySelector('#sf-stat');
    if (stat) stat.textContent = `${md.length} 字符 · ${md.split('\n').length} 行`;
    const fileLabel = container.querySelector('#sf-filename');
    if (fileLabel) fileLabel.textContent = filename.toUpperCase();
    const dlBtn = container.querySelector('#sf-download-btn');
    if (dlBtn && !dlBtn.classList.contains('is-confirmed')) dlBtn.textContent = `下载 ${filename}`;
    syncStepProgress();
  }

  function render() {
    const isSkill = studioMode === 'skill';
    const outFilename = getFilename();

    container.innerHTML = `
      <div class="sf-mode-tabs">
        <div class="chip-group" role="tablist" aria-label="工坊模式">
          <button type="button" class="chip${isSkill ? ' active' : ''}" role="tab" aria-selected="${isSkill}" data-sf-studio="skill">Agent Skill (SKILL.md)</button>
          <button type="button" class="chip${!isSkill ? ' active' : ''}" role="tab" aria-selected="${!isSkill}" data-sf-studio="rules">项目规则 (AGENTS.md / .cursorrules)</button>
        </div>
        ${!isSkill ? `
          <div class="sf-preset-pills">
            <span class="topic-label">快速预设</span>
            <button type="button" class="topic-pill${activePreset === 'nextjs' ? ' active' : ''}" aria-pressed="${activePreset === 'nextjs'}" data-rules-preset="nextjs">Next.js SaaS</button>
            <button type="button" class="topic-pill${activePreset === 'workers' ? ' active' : ''}" aria-pressed="${activePreset === 'workers'}" data-rules-preset="workers">Cloudflare Workers</button>
            <button type="button" class="topic-pill${activePreset === 'fastapi' ? ' active' : ''}" aria-pressed="${activePreset === 'fastapi'}" data-rules-preset="fastapi">Python FastAPI</button>
          </div>
        ` : ''}
      </div>

      <div class="sf-step-progress" id="sf-step-progress" role="progressbar" aria-label="锻造步骤进度" aria-valuemin="0" aria-valuemax="4" aria-valuenow="4">
        <div class="sf-step-line" aria-hidden="true"><span class="sf-step-line-fill" style="width:100%"></span></div>
        <div class="sf-step-dots">
          <span class="sf-step-dot is-done"><i aria-hidden="true"></i><span class="sf-step-label">定位</span></span>
          <span class="sf-step-dot is-done"><i aria-hidden="true"></i><span class="sf-step-label">触发</span></span>
          <span class="sf-step-dot is-done"><i aria-hidden="true"></i><span class="sf-step-label">步骤</span></span>
          <span class="sf-step-dot is-done"><i aria-hidden="true"></i><span class="sf-step-label">验收</span></span>
        </div>
      </div>

      <div class="sf-grid">
        <div class="sf-form-card">
          ${isSkill ? `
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
          ` : `
            <div class="form-row">
              <label class="field">
                <span>项目名称</span>
                <input type="text" id="rl-name" value="${escapeHtml(rules.projectName)}">
              </label>
              <label class="field field-sm">
                <span>目标文件名</span>
                <input type="text" id="rl-file" value="${escapeHtml(rules.targetFile)}">
              </label>
            </div>
            <label class="field">
              <span>核心技术栈 (Tech Stack)</span>
              <input type="text" id="rl-stack" value="${escapeHtml(rules.stack)}">
            </label>
            <label class="field">
              <span>工程规范与代码风格（每行一条）</span>
              <textarea id="rl-conv" rows="4">${escapeHtml((rules.conventions || []).join('\n'))}</textarea>
            </label>
            <label class="field">
              <span>受保护文件（每行一个路径，禁止 AI 擅自修改）</span>
              <textarea id="rl-prot" rows="3">${escapeHtml((rules.protectedFiles || []).join('\n'))}</textarea>
            </label>
            <label class="field">
              <span>提交前验收命令</span>
              <input type="text" id="rl-verify" value="${escapeHtml(rules.verifyCmd || '')}">
            </label>
          `}
        </div>

        <div class="sf-preview-card">
          <div class="sandbox-bar">
            <span id="sf-filename">${escapeHtml(outFilename.toUpperCase())}</span>
            <div class="sandbox-bar-right">
              <span class="mono-dim" id="sf-stat" aria-live="polite"></span>
              <button type="button" class="vp-btn${previewMode === 'raw' ? ' active' : ''}" aria-pressed="${previewMode === 'raw'}" data-sf-mode="raw">源码</button>
              <button type="button" class="vp-btn${previewMode === 'rendered' ? ' active' : ''}" aria-pressed="${previewMode === 'rendered'}" data-sf-mode="rendered">渲染</button>
            </div>
          </div>
          <div id="sf-output"></div>
          <div class="sf-actions-bar">
            <button type="button" class="btn-subtle" id="sf-reset-btn">重置默认</button>
            <button type="button" class="btn-subtle" id="sf-copy-btn">复制全文</button>
            <button type="button" class="btn-subtle" id="sf-download-btn">下载 ${escapeHtml(outFilename)}</button>
            ${isSkill ? '<button type="button" class="btn-white-sm" id="sf-publish-btn">发布到我的 Skills 库</button>' : ''}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-sf-studio]').forEach(btn => {
      btn.addEventListener('click', () => {
        studioMode = btn.getAttribute('data-sf-studio');
        render();
      });
    });

    container.querySelectorAll('[data-rules-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-rules-preset');
        if (RULES_PRESETS[key]) {
          activePreset = key;
          rules = {
            ...RULES_PRESETS[key],
            conventions: [...RULES_PRESETS[key].conventions],
            protectedFiles: [...RULES_PRESETS[key].protectedFiles]
          };
          saveDraft();
          render();
          onToast?.(`已载入 ${rules.projectName} 规则预设`);
        }
      });
    });

    if (isSkill) {
      const syncSkill = () => {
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
        container.querySelector(sel).addEventListener('input', syncSkill);
      });
    } else {
      const syncRules = () => {
        rules.projectName = container.querySelector('#rl-name').value;
        rules.targetFile = container.querySelector('#rl-file').value;
        rules.stack = container.querySelector('#rl-stack').value;
        rules.conventions = container.querySelector('#rl-conv').value.split(/\r?\n/);
        rules.protectedFiles = container.querySelector('#rl-prot').value.split(/\r?\n/);
        rules.verifyCmd = container.querySelector('#rl-verify').value;
        saveDraft();
        renderOutput();
      };
      ['#rl-name', '#rl-file', '#rl-stack', '#rl-conv', '#rl-prot', '#rl-verify'].forEach(sel => {
        container.querySelector(sel).addEventListener('input', syncRules);
      });
    }

    container.querySelectorAll('[data-sf-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        previewMode = btn.getAttribute('data-sf-mode');
        container.querySelectorAll('[data-sf-mode]').forEach(b => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderOutput();
      });
    });

    container.querySelector('#sf-reset-btn').addEventListener('click', () => {
      if (studioMode === 'skill') {
        spec = { ...DEFAULT_SPEC, steps: [...DEFAULT_SPEC.steps], antiPatterns: [...DEFAULT_SPEC.antiPatterns] };
        saveDraft();
        render();
        onToast?.('已恢复默认 Skill 模板');
      } else {
        const preset = RULES_PRESETS[activePreset] || RULES_PRESETS.workers;
        rules = { ...preset, conventions: [...preset.conventions], protectedFiles: [...preset.protectedFiles] };
        saveDraft();
        render();
        onToast?.(`已恢复 ${rules.projectName} 默认规则`);
      }
    });

    const flashConfirm = (btn, confirmText, restoreText) => {
      if (!btn) return;
      btn.classList.add('is-confirmed');
      btn.textContent = confirmText;
      const t = setTimeout(() => {
        btn.classList.remove('is-confirmed');
        if (btn.isConnected) btn.textContent = restoreText();
      }, 1200);
      if (typeof t.unref === 'function') t.unref();
    };

    container.querySelector('#sf-copy-btn').addEventListener('click', (e) => {
      const filename = getFilename();
      onCopy?.(getCompiled(), `已复制 ${filename} 全文`);
      flashConfirm(e.currentTarget, '✓ 已复制', () => '复制全文');
    });

    container.querySelector('#sf-download-btn').addEventListener('click', (e) => {
      const filename = getFilename();
      onDownload?.(filename, getCompiled());
      onToast?.(`已下载 ${filename}`);
      flashConfirm(e.currentTarget, '✓ 已导出', () => `下载 ${getFilename()}`);
    });

    container.querySelector('#sf-publish-btn')?.addEventListener('click', () => {
      const title = spec.title.trim();
      if (!title) {
        onToast?.('请先填写 Skill 标题再发布');
        container.querySelector('#sf-title')?.focus();
        return;
      }
      onPublishSkill?.({
        id: `local-skill-${Date.now()}`,
        label: 'Custom Skill',
        title,
        desc: spec.description.trim() || '自定义锻造的 Agent Skill',
        tags: [sanitizeSkillSlug(spec.slug), 'SKILL.md'],
        content: compileSkillMarkdown(spec)
      });
    });

    renderOutput();
  }

  render();
  return { render };
}
