/* =========================================================
   js/tasks.js — Interactive Vibe Coding Sprint Kanban Board
   Drag & Drop · Priority Tags · Local Persistence · Heatmap Hook
   ========================================================= */

import { escapeHtml } from './markdown.js';
import { pulseMotionClass, LAB_MOTION_TOKENS } from './motion.js';

const STORAGE_KEY = 'vibekb_kanban_v1';

const COLUMNS = [
  { id: 'backlog', label: '灵感池', kicker: 'BACKLOG' },
  { id: 'doing',   label: '正在 Vibe', kicker: 'IN PROGRESS' },
  { id: 'done',    label: '已上线', kicker: 'SHIPPED' }
];

const VALID_COLS = new Set(COLUMNS.map(c => c.id));
const VALID_PRIOS = new Set(['P0', 'P1', 'P2']);

const DEFAULT_TASKS = [
  { id: 't-1', title: '将新版 VIBE.KB 部署上线到 lucaskevin.eu.cc', tag: 'Deploy', priority: 'P0', col: 'doing' },
  { id: 't-2', title: '沉淀一套自己的 Cursor / Claude Code 全局 Rules', tag: 'AI Skills', priority: 'P1', col: 'backlog' },
  { id: 't-3', title: '整理中国旅行图鉴与 FoodAtlas 的线上展示链接', tag: 'Projects', priority: 'P1', col: 'backlog' },
  { id: 't-4', title: '完成知识图谱、Prompt 工坊与演算板模块化重构', tag: 'Vibe Coding', priority: 'P0', col: 'done' }
];

export function sanitizeTaskList(raw, fallback = DEFAULT_TASKS) {
  if (!Array.isArray(raw)) return fallback.map(t => ({ ...t }));
  const seen = new Set();
  const out = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const title = String(item.title || '').trim();
    if (!title) return;
    const rawId = String(item.id || `t-restored-${idx}`).trim() || `t-restored-${idx}`;
    const id = seen.has(rawId) ? `${rawId}-${idx}` : rawId;
    seen.add(id);
    out.push({
      id,
      title,
      tag: String(item.tag || 'Vibe').trim() || 'Vibe',
      priority: VALID_PRIOS.has(item.priority) ? item.priority : 'P1',
      col: VALID_COLS.has(item.col) ? item.col : 'backlog'
    });
  });
  return out;
}

export function filterTasksByPriority(tasks, priority = 'ALL') {
  if (!Array.isArray(tasks)) return [];
  if (!priority || priority === 'ALL') return tasks.slice();
  return tasks.filter(t => t.priority === priority);
}

export function moveTaskInList(tasks, id, targetCol) {
  if (!VALID_COLS.has(targetCol)) return tasks.slice();
  return tasks.map(t => (t.id === id ? { ...t, col: targetCol } : t));
}

export function createKanban({ container, onShip, onChange, onToast }) {
  if (!container) return null;
  let tasks = [];
  let draggedId = null;
  let priorityFilter = 'ALL';
  let draftTag = 'Vibe';
  let draftPriority = 'P1';
  let idSeq = 0;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        tasks = DEFAULT_TASKS.map(t => ({ ...t }));
        return;
      }
      const saved = JSON.parse(raw);
      tasks = sanitizeTaskList(saved, DEFAULT_TASKS);
    } catch {
      tasks = DEFAULT_TASKS.map(t => ({ ...t }));
    }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); } catch {}
    onChange && onChange(tasks);
  }

  function addTask(title, tag = 'Vibe', priority = 'P1') {
    const clean = String(title || '').trim();
    if (!clean) {
      onToast && onToast('请输入任务内容');
      container.querySelector('#kb-task-input')?.focus();
      return;
    }
    const cleanTag = String(tag || 'Vibe').trim() || 'Vibe';
    const cleanPrio = VALID_PRIOS.has(priority) ? priority : 'P1';
    draftTag = cleanTag;
    draftPriority = cleanPrio;
    idSeq += 1;
    tasks.unshift({
      id: `t-${Date.now()}-${idSeq}`,
      title: clean,
      tag: cleanTag,
      priority: cleanPrio,
      col: 'backlog'
    });
    save();
    render({ focusInput: true });
    onToast && onToast('已添加新任务到灵感池');
  }

  function moveTask(id, targetCol) {
    if (!VALID_COLS.has(targetCol)) return;
    const prev = tasks.find(t => t.id === id);
    if (!prev || prev.col === targetCol) return;
    tasks = moveTaskInList(tasks, id, targetCol);
    save();
    const colLabel = COLUMNS.find(c => c.id === targetCol)?.label || targetCol;
    render({ focusTaskId: id, animateTaskId: id, announce: `任务「${prev.title}」已移至${colLabel}` });
    if (targetCol === 'done') {
      onShip && onShip(prev);
      onToast && onToast(`🎉 已完成「${prev.title}」`);
    }
  }

  function reorderTask(id, delta) {
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return;
    const cur = tasks[idx];
    const sameColIndices = tasks
      .map((t, i) => (t.col === cur.col ? i : -1))
      .filter(i => i !== -1);
    const posInCol = sameColIndices.indexOf(idx);
    const nextPos = posInCol + delta;
    if (nextPos < 0 || nextPos >= sameColIndices.length) return;
    const swapIdx = sameColIndices[nextPos];
    const next = tasks.slice();
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    tasks = next;
    save();
    render({ focusTaskId: id, animateTaskId: id, announce: `任务「${cur.title}」已${delta < 0 ? '上移' : '下移'}` });
  }

  function deleteTask(id) {
    const prev = tasks.find(t => t.id === id);
    if (!prev) return;
    tasks = tasks.filter(t => t.id !== id);
    save();
    render();
    onToast && onToast('已删除任务');
  }

  function resetDefaults() {
    tasks = DEFAULT_TASKS.map(t => ({ ...t }));
    priorityFilter = 'ALL';
    save();
    render();
    onToast && onToast('已恢复默认示例任务');
  }

  function render(opts = {}) {
    const visibleTasks = filterTasksByPriority(tasks, priorityFilter);
    const totalCount = tasks.length;
    const doneCount = tasks.filter(t => t.col === 'done').length;

    container.innerHTML = `
      <form class="kb-add-bar" id="kb-add-form">
        <input type="text" id="kb-task-input" placeholder="记录一个 Vibe Coding 灵感或待办事项..." autocomplete="off" required>
        <input type="text" id="kb-task-tag" class="kb-tag-input" placeholder="标签 (如 UI)" value="${escapeHtml(draftTag)}">
        <select id="kb-task-prio" class="kb-prio-select" aria-label="优先级">
          <option value="P0"${draftPriority === 'P0' ? ' selected' : ''}>P0 紧急</option>
          <option value="P1"${draftPriority === 'P1' ? ' selected' : ''}>P1 正常</option>
          <option value="P2"${draftPriority === 'P2' ? ' selected' : ''}>P2 想法</option>
        </select>
        <button type="submit" class="btn-primary-sm">+ 添加任务</button>
      </form>
      <div class="kb-toolbar" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <div class="kb-filter-group" role="group" aria-label="按优先级筛选" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          ${['ALL', 'P0', 'P1', 'P2'].map(p => `
            <button type="button" class="kb-move-btn${priorityFilter === p ? ' accent' : ''}" data-kb-filter="${p}" aria-pressed="${priorityFilter === p ? 'true' : 'false'}">${p === 'ALL' ? `全部 (${totalCount})` : p}</button>
          `).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:10px;font-size:12px;color:var(--text-muted);">
          <span>已完成 ${doneCount}/${totalCount}</span>
          <button type="button" class="kb-move-btn" id="kb-reset-defaults" title="恢复默认示例任务">重置示例</button>
        </div>
      </div>
      <div class="kanban-grid">
        ${COLUMNS.map(col => {
          const items = visibleTasks.filter(t => t.col === col.id);
          return `
            <div class="kanban-col" data-kb-col="${col.id}">
              <div class="kanban-col-head">
                <div>
                  <span class="kanban-kicker">${col.kicker}</span>
                  <h4>${col.label}</h4>
                </div>
                <span class="kanban-count">${items.length}</span>
              </div>
              <div class="kanban-cards" data-kb-drop="${col.id}">
                ${items.length ? items.map(t => `
                  <div class="kanban-card" draggable="true" tabindex="0" data-task-id="${escapeHtml(t.id)}" aria-label="${escapeHtml(t.title)}，位于${escapeHtml(col.label)}，左右方向键跨列移动，上下方向键调整顺序">
                    <div class="kanban-card-top">
                      <span class="prio-badge prio-${escapeHtml(t.priority.toLowerCase())}">${escapeHtml(t.priority)}</span>
                      <span class="mini-tag">${escapeHtml(t.tag)}</span>
                      <button type="button" class="kb-del-btn" data-kb-del="${escapeHtml(t.id)}" title="删除" aria-label="删除任务 ${escapeHtml(t.title)}">×</button>
                    </div>
                    <div class="kanban-card-title">${escapeHtml(t.title)}</div>
                    <div class="kanban-card-moves">
                      ${col.id !== 'backlog' ? `<button type="button" class="kb-move-btn" data-kb-move="${escapeHtml(t.id)}" data-kb-to="${col.id === 'done' ? 'doing' : 'backlog'}">← 上一步</button>` : '<span></span>'}
                      ${col.id !== 'done' ? `<button type="button" class="kb-move-btn accent" data-kb-move="${escapeHtml(t.id)}" data-kb-to="${col.id === 'backlog' ? 'doing' : 'done'}">${col.id === 'doing' ? '标记上线 ✓' : '开始做 →'}</button>` : '<span class="shipped-label">SHIPPED ✓</span>'}
                    </div>
                  </div>
                `).join('') : `<div class="kanban-empty">${priorityFilter === 'ALL' ? '拖拽卡片到这里' : `当前 ${escapeHtml(priorityFilter)} 筛选下暂无任务`}</div>`}
              </div>
            </div>`;
        }).join('')}
      </div>
      <span class="sr-only" id="kb-live-status" aria-live="polite">${escapeHtml(opts.announce || '')}</span>
    `;

    const form = container.querySelector('#kb-add-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const titleEl = container.querySelector('#kb-task-input');
      const tagEl = container.querySelector('#kb-task-tag');
      const prioEl = container.querySelector('#kb-task-prio');
      addTask(titleEl.value, tagEl.value, prioEl.value);
    });

    container.querySelectorAll('.kanban-card').forEach(card => {
      card.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.target && e.target.closest('button')) return;
        const id = card.getAttribute('data-task-id');
        const colId = card.closest('.kanban-col')?.getAttribute('data-kb-col');
        const colOrder = ['backlog', 'doing', 'done'];
        const colIdx = colOrder.indexOf(colId);
        if (e.key === 'ArrowRight' && colIdx >= 0 && colIdx < colOrder.length - 1) {
          e.preventDefault();
          moveTask(id, colOrder[colIdx + 1]);
        } else if (e.key === 'ArrowLeft' && colIdx > 0) {
          e.preventDefault();
          moveTask(id, colOrder[colIdx - 1]);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          reorderTask(id, -1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          reorderTask(id, 1);
        }
      });
      card.addEventListener('dragstart', (e) => {
        draggedId = card.getAttribute('data-task-id');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', draggedId || '');
        }
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        draggedId = null;
        card.classList.remove('dragging');
        container.querySelectorAll('.kanban-col').forEach(c => c.classList.remove('drag-over'));
      });
    });

    if (opts.animateTaskId) {
      const movedEl = Array.from(container.querySelectorAll('.kanban-card'))
        .find(el => el.getAttribute('data-task-id') === opts.animateTaskId);
      if (movedEl) pulseMotionClass(movedEl, 'kb-just-moved', LAB_MOTION_TOKENS.durSheet);
    }

    container.querySelectorAll('.kanban-col').forEach(colEl => {
      colEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        colEl.classList.add('drag-over');
      });
      colEl.addEventListener('dragleave', (e) => {
        if (e.relatedTarget && colEl.contains(e.relatedTarget)) return;
        colEl.classList.remove('drag-over');
      });
      colEl.addEventListener('drop', (e) => {
        e.preventDefault();
        colEl.classList.remove('drag-over');
        const id = draggedId || e.dataTransfer?.getData('text/plain');
        if (id) moveTask(id, colEl.getAttribute('data-kb-col'));
      });
    });

    if (opts.focusInput) {
      container.querySelector('#kb-task-input')?.focus();
    } else if (opts.focusTaskId) {
      const cardEl = Array.from(container.querySelectorAll('.kanban-card'))
        .find(el => el.getAttribute('data-task-id') === opts.focusTaskId);
      cardEl?.focus();
    }
  }

  container.addEventListener('click', (e) => {
    const filterBtn = e.target.closest('[data-kb-filter]');
    if (filterBtn) {
      priorityFilter = filterBtn.getAttribute('data-kb-filter') || 'ALL';
      render();
      return;
    }
    if (e.target.closest('#kb-reset-defaults')) {
      resetDefaults();
      return;
    }
    const moveBtn = e.target.closest('[data-kb-move]');
    if (moveBtn) {
      moveTask(moveBtn.getAttribute('data-kb-move'), moveBtn.getAttribute('data-kb-to'));
      return;
    }
    const delBtn = e.target.closest('[data-kb-del]');
    if (delBtn) {
      deleteTask(delBtn.getAttribute('data-kb-del'));
    }
  });

  load();
  render();

  return {
    getTasks: () => tasks.slice(),
    importTasks: (list) => {
      if (!Array.isArray(list)) return;
      const ids = new Set(tasks.map(t => t.id));
      sanitizeTaskList(list, []).forEach(t => {
        if (!ids.has(t.id)) {
          ids.add(t.id);
          tasks.push(t);
        }
      });
      save();
      render();
    },
    resetDefaults,
    render
  };
}
