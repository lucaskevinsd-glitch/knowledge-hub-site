/* =========================================================
   js/tasks.js — Interactive Vibe Coding Sprint Kanban Board
   Drag & Drop · Priority Tags · Local Persistence · Heatmap Hook
   ========================================================= */

import { escapeHtml } from './markdown.js';

const STORAGE_KEY = 'vibekb_kanban_v1';

const COLUMNS = [
  { id: 'backlog', label: '灵感池', kicker: 'BACKLOG' },
  { id: 'doing',   label: '正在 Vibe', kicker: 'IN PROGRESS' },
  { id: 'done',    label: '已上线', kicker: 'SHIPPED' }
];

const DEFAULT_TASKS = [
  { id: 't-1', title: '将新版 VIBE.KB 部署上线到 lucaskevin.eu.cc', tag: 'Deploy', priority: 'P0', col: 'doing' },
  { id: 't-2', title: '沉淀一套自己的 Cursor / Claude Code 全局 Rules', tag: 'AI Skills', priority: 'P1', col: 'backlog' },
  { id: 't-3', title: '整理中国旅行图鉴与 FoodAtlas 的线上展示链接', tag: 'Projects', priority: 'P1', col: 'backlog' },
  { id: 't-4', title: '完成知识图谱、Prompt 工坊与演算板模块化重构', tag: 'Vibe Coding', priority: 'P0', col: 'done' }
];

export function moveTaskInList(tasks, id, targetCol) {
  return tasks.map(t => (t.id === id ? { ...t, col: targetCol } : t));
}

export function createKanban({ container, onShip, onChange, onToast }) {
  if (!container) return null;
  let tasks = [];
  let draggedId = null;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      tasks = Array.isArray(saved) && saved.length ? saved : DEFAULT_TASKS.slice();
    } catch {
      tasks = DEFAULT_TASKS.slice();
    }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); } catch {}
    onChange && onChange(tasks);
  }

  function addTask(title, tag = 'Vibe', priority = 'P1') {
    const clean = String(title || '').trim();
    if (!clean) return;
    tasks.unshift({
      id: `t-${Date.now()}`,
      title: clean,
      tag: String(tag || 'Vibe').trim() || 'Vibe',
      priority: ['P0', 'P1', 'P2'].includes(priority) ? priority : 'P1',
      col: 'backlog'
    });
    save();
    render();
    onToast && onToast('已添加新任务到灵感池');
  }

  function moveTask(id, targetCol) {
    const prev = tasks.find(t => t.id === id);
    if (!prev || prev.col === targetCol) return;
    tasks = moveTaskInList(tasks, id, targetCol);
    save();
    render();
    if (targetCol === 'done') {
      onShip && onShip(prev);
      onToast && onToast(`🎉 已完成「${prev.title}」`);
    }
  }

  function deleteTask(id) {
    tasks = tasks.filter(t => t.id !== id);
    save();
    render();
    onToast && onToast('已删除任务');
  }

  function render() {
    container.innerHTML = `
      <form class="kb-add-bar" id="kb-add-form">
        <input type="text" id="kb-task-input" placeholder="记录一个 Vibe Coding 灵感或待办事项..." autocomplete="off" required>
        <input type="text" id="kb-task-tag" class="kb-tag-input" placeholder="标签 (如 UI)" value="Vibe">
        <select id="kb-task-prio" class="kb-prio-select" aria-label="优先级">
          <option value="P0">P0 紧急</option>
          <option value="P1" selected>P1 正常</option>
          <option value="P2">P2 想法</option>
        </select>
        <button type="submit" class="btn-primary-sm">+ 添加任务</button>
      </form>
      <div class="kanban-grid">
        ${COLUMNS.map(col => {
          const items = tasks.filter(t => t.col === col.id);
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
                  <div class="kanban-card" draggable="true" data-task-id="${escapeHtml(t.id)}">
                    <div class="kanban-card-top">
                      <span class="prio-badge prio-${escapeHtml(t.priority.toLowerCase())}">${escapeHtml(t.priority)}</span>
                      <span class="mini-tag">${escapeHtml(t.tag)}</span>
                      <button type="button" class="kb-del-btn" data-kb-del="${escapeHtml(t.id)}" title="删除">×</button>
                    </div>
                    <div class="kanban-card-title">${escapeHtml(t.title)}</div>
                    <div class="kanban-card-moves">
                      ${col.id !== 'backlog' ? `<button type="button" class="kb-move-btn" data-kb-move="${escapeHtml(t.id)}" data-kb-to="${col.id === 'done' ? 'doing' : 'backlog'}">← 上一步</button>` : '<span></span>'}
                      ${col.id !== 'done' ? `<button type="button" class="kb-move-btn accent" data-kb-move="${escapeHtml(t.id)}" data-kb-to="${col.id === 'backlog' ? 'doing' : 'done'}">${col.id === 'doing' ? '标记上线 ✓' : '开始做 →'}</button>` : '<span class="shipped-label">SHIPPED ✓</span>'}
                    </div>
                  </div>
                `).join('') : '<div class="kanban-empty">拖拽卡片到这里</div>'}
              </div>
            </div>`;
        }).join('')}
      </div>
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
      card.addEventListener('dragstart', () => {
        draggedId = card.getAttribute('data-task-id');
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        draggedId = null;
        card.classList.remove('dragging');
        container.querySelectorAll('.kanban-col').forEach(c => c.classList.remove('drag-over'));
      });
    });

    container.querySelectorAll('.kanban-col').forEach(colEl => {
      colEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        colEl.classList.add('drag-over');
      });
      colEl.addEventListener('dragleave', () => colEl.classList.remove('drag-over'));
      colEl.addEventListener('drop', (e) => {
        e.preventDefault();
        colEl.classList.remove('drag-over');
        if (draggedId) moveTask(draggedId, colEl.getAttribute('data-kb-col'));
      });
    });
  }

  container.addEventListener('click', (e) => {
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
      list.forEach(t => { if (t?.id && !ids.has(t.id)) tasks.push(t); });
      save();
      render();
    },
    render
  };
}
