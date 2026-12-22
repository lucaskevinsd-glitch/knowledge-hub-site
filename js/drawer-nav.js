/* ==========================================================================
   js/drawer-nav.js — Pure Reading Drawer Navigation & Scroll-Spy Helpers
   Zero DOM dependencies: progress calculation, TOC heading selection,
   active section tracking, scroll target computation, and back-to-top state.
   ========================================================================== */

/**
 * Compute integer reading progress percentage (0..100) for a scroll container.
 */
export function computeReadingProgress(scrollTop = 0, scrollHeight = 0, clientHeight = 0) {
  const max = Math.max(0, Number(scrollHeight) - Number(clientHeight));
  if (max <= 0) return 0;
  const clamped = Math.max(0, Math.min(max, Number(scrollTop) || 0));
  return Math.round((clamped / max) * 100);
}

/**
 * Pick headings for the reading drawer TOC:
 * prefer H2 sections when there are at least 2; otherwise fall back to H2+H3
 * when a document is structured with subheadings.
 */
export function selectTocHeadings(h2Headings = [], h23Headings = [], minCount = 2) {
  const primary = Array.isArray(h2Headings) ? h2Headings.filter(Boolean) : [];
  if (primary.length >= minCount) return primary;
  const fallback = Array.isArray(h23Headings) ? h23Headings.filter(Boolean) : [];
  if (fallback.length >= minCount) return fallback;
  return [];
}

/**
 * Determine which TOC heading is currently active for the given scrollTop.
 * `headings` is an ordered array of `{ id: string, top: number }` where `top`
 * is the heading's vertical offset relative to the scroll container's top.
 */
export function findActiveHeadingId(headings = [], scrollTop = 0, offset = 96) {
  if (!Array.isArray(headings) || !headings.length) return '';
  const threshold = (Number(scrollTop) || 0) + (Number(offset) || 0);
  let activeId = headings[0]?.id || '';
  for (const h of headings) {
    if (!h || !h.id) continue;
    if (Number(h.top) <= threshold) {
      activeId = h.id;
    } else {
      break;
    }
  }
  return activeId;
}

/**
 * Compute the exact `scrollTop` inside the drawer scroller so a target heading
 * lands cleanly below the top padding with breathing room.
 */
export function computeDrawerScrollTarget(containerTop = 0, containerScrollTop = 0, targetTop = 0, topMargin = 20) {
  const raw = (Number(containerScrollTop) || 0) + ((Number(targetTop) || 0) - (Number(containerTop) || 0)) - (Number(topMargin) || 0);
  return Math.max(0, Math.round(raw));
}

/**
 * Whether the floating "back to top" pill should be visible inside the drawer.
 */
export function shouldShowDrawerBackTop(scrollTop = 0, threshold = 280) {
  return (Number(scrollTop) || 0) >= (Number(threshold) || 280);
}
