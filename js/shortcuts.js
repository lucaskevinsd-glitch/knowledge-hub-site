/* =========================================================
   js/shortcuts.js — Pure keyboard shortcut & route helpers
   Kept free of DOM access so the rules can be unit-tested.
   ========================================================= */

export const APP_VIEWS = [
  'overview', 'canvas', 'graph', 'prompts', 'sandbox', 'toolbox', 'diagram',
  'kanban', 'forge', 'flashcards', 'skills', 'tools', 'notes', 'news',
  'projects', 'saved'
];

export const MODAL_IDS = [
  'cmd-backdrop', 'note-backdrop', 'prompt-backdrop', 'compare-backdrop', 'shortcuts-backdrop'
];

/* Single-key shortcuts (no Ctrl / Meta / Alt modifier allowed). */
export const KEY_SHORTCUTS = {
  '/': { type: 'open-palette' },
  '`': { type: 'toggle-terminal' },
  '[': { type: 'toggle-sidebar' },
  '?': { type: 'open-shortcuts' },
  q: { type: 'toggle-scratchpad' },
  n: { type: 'open-note-editor' },
  t: { type: 'toggle-theme' },
  c: { type: 'view', view: 'canvas' },
  g: { type: 'view', view: 'graph' },
  p: { type: 'view', view: 'prompts' },
  s: { type: 'view', view: 'sandbox' },
  b: { type: 'view', view: 'toolbox' },
  d: { type: 'view', view: 'diagram' },
  k: { type: 'view', view: 'kanban' },
  f: { type: 'view', view: 'forge' },
  r: { type: 'view', view: 'flashcards' },
  h: { type: 'view', view: 'overview' }
};

/**
 * Decide what a keydown event should do.
 * Returns null (let the browser handle it) or an action object:
 *   { type: 'close-palette' | 'open-palette' | 'escape' | 'drawer-prev' | 'drawer-next'
 *           | 'toggle-terminal' | 'toggle-sidebar' | 'open-shortcuts' | 'toggle-scratchpad'
 *           | 'open-note-editor' | 'toggle-theme' | 'view', view? }
 * `preventDefault` is true for every handled action.
 */
export function resolveShortcut({
  key = '',
  ctrlKey = false,
  metaKey = false,
  altKey = false,
  shiftKey = false,
  isComposing = false,
  inInput = false,
  paletteOpen = false,
  modalOpen = false,
  drawerOpen = false,
  canDrawerPrev = false,
  canDrawerNext = false
} = {}) {
  if (isComposing) return null;
  const k = String(key).toLowerCase();
  const mod = ctrlKey || metaKey;

  // Ctrl/Cmd+K toggles the command palette from anywhere (even inside inputs).
  if (mod && !altKey && k === 'k') {
    return { type: paletteOpen ? 'close-palette' : 'open-palette', preventDefault: true };
  }

  // Escape always bubbles up to close whatever is open.
  if (key === 'Escape') {
    return { type: 'escape', preventDefault: true };
  }

  if (inInput) return null;

  // While a modal dialog is open, swallow bare-key shortcuts so the view behind
  // the dialog never changes unexpectedly. Ctrl/Cmd/Alt combos still pass through
  // (e.g. Ctrl+C to copy selected text).
  if (modalOpen) return null;

  // Inside the reading drawer only the prev/next arrows are shortcuts.
  if (drawerOpen) {
    if (key === 'ArrowLeft' && canDrawerPrev) return { type: 'drawer-prev', preventDefault: true };
    if (key === 'ArrowRight' && canDrawerNext) return { type: 'drawer-next', preventDefault: true };
    return null;
  }

  // Bare-key shortcuts must not hijack browser/OS combos such as Ctrl+C,
  // Ctrl+F, Ctrl+R, Ctrl+S, Ctrl+P, Ctrl+D, etc.
  if (mod || altKey) return null;

  const action = KEY_SHORTCUTS[key === '?' ? '?' : k];
  if (!action) return null;
  if (key === '?' && !shiftKey) return null;
  return { ...action, preventDefault: true };
}

/**
 * Parse a location hash into a route descriptor.
 *   '#/category/AI' -> { type: 'category', category: 'AI' }
 *   '#/canvas'      -> { type: 'view', view: 'canvas' }
 *   anything else   -> { type: 'view', view: 'overview' }
 */
export function parseHashRoute(hash) {
  const raw = hash || '#/';
  const catMatch = raw.match(/^#\/category\/(.+)$/);
  if (catMatch) {
    let cat = catMatch[1];
    try { cat = decodeURIComponent(cat); } catch {}
    return { type: 'category', category: cat === 'all' ? '全部' : cat };
  }
  const viewMatch = raw.match(/^#\/([a-z-]+)$/);
  if (viewMatch && APP_VIEWS.includes(viewMatch[1])) {
    return { type: 'view', view: viewMatch[1] };
  }
  return { type: 'view', view: 'overview' };
}
