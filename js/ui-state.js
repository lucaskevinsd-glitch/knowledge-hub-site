/* =========================================================
   js/ui-state.js — Pure helpers for loading / empty UI states
   ========================================================= */

import { escapeHtml } from './markdown.js';

/**
 * Build a consistent, actionable empty state box.
 * actions: [{ label, action?, view?, primary? }]
 *   - action -> data-empty-action="<action>" (handled by app.js)
 *   - view   -> data-view="<view>" (handled by the global nav delegate)
 */
export function emptyStateHtml({ title, desc = '', actions = [] } = {}) {
  const actionsHtml = actions.length
    ? `<div class="empty-state-actions">${actions.map(a => {
        const attrs = ['type="button"', `class="btn-subtle${a.primary ? ' btn-white-sm' : ''}"`];
        if (a.action) attrs.push(`data-empty-action="${escapeHtml(a.action)}"`);
        if (a.view) attrs.push(`data-view="${escapeHtml(a.view)}"`);
        return `<button ${attrs.join(' ')}>${escapeHtml(a.label)}</button>`;
      }).join('')}</div>`
    : '';
  return `<div class="empty-box empty-state" role="status">` +
    `<div class="empty-state-title">${escapeHtml(title || '')}</div>` +
    (desc ? `<p class="empty-state-desc">${escapeHtml(desc)}</p>` : '') +
    actionsHtml +
  `</div>`;
}

/**
 * Decide how each hero counter should render.
 * - pending: data has not arrived yet -> show a skeleton placeholder, never "0".
 * - error:   knowledge.json failed -> hide the knowledge counters instead of showing 0.
 * - ready:   show the real count.
 * Returns { pending, error, items: [{ id, value, hidden, pending }] }.
 */
export function heroStatsModel({ knowledgeLoaded = false, knowledgeError = false, counts = {}, newsLoaded = false } = {}) {
  const knowledgeItems = ['skills', 'tools', 'notes'].map(id => {
    if (knowledgeError) return { id, value: null, hidden: true, pending: false };
    if (!knowledgeLoaded) return { id, value: null, hidden: false, pending: true };
    return { id, value: counts[id] ?? 0, hidden: false, pending: false };
  });
  const newsItem = newsLoaded
    ? { id: 'news', value: counts.news ?? 0, hidden: false, pending: false }
    : { id: 'news', value: null, hidden: false, pending: true };
  const items = [...knowledgeItems, newsItem];
  return {
    pending: items.some(item => item.pending),
    error: Boolean(knowledgeError),
    items
  };
}
