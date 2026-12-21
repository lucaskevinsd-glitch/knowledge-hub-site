# Page & Overlay Overrides — Cmd+K, Scratchpad, Flashcards, Labs & Mobile

> Inherits all tokens and rules from [`../MASTER.md`](../MASTER.md).

## 1. Command Palette (`Cmd+K`) & Modals

- **Surface**: Uses `--dialog-bg` with `--border-strong` and `--shadow-lg`.
- **Selection / Hover**: `.cmd-item.selected` and `.cmd-item:hover` use `--hover-tint` with a subtle `1px` `--border-strong` or left accent indicator so active items are unmistakable in both Warm Swiss Paper light mode and Obsidian dark mode.
- **Mobile (`≤ 680px`)**:
  - `.modal-backdrop` switches to `padding: 16px 12px;` with `align-items: flex-start`.
  - Dialogs clamp to `max-height: calc(100dvh - 32px)` and scroll internally (`display: flex; flex-direction: column`).
  - `.cmd-item-sub` uses `max-width: 100%` (never fixed `400px`) to prevent horizontal overflow on 375px screens.
  - `.cmd-item` minimum height `44px` on touch screens.

## 2. Quick-Capture Scratchpad (`Q`) & Focus Timer Popover

- **Surface**: `.scratchpad-popover` (note: previously mis-targeted as `.scratchpad-drawer`) and `.flow-popover` both use `var(--dropdown-bg)` so they render cleanly as frosted paper in light mode and obsidian glass in dark mode.
- **Mobile (`≤ 680px`)**:
  - `.scratchpad-popover`: Full-width inset sheet (`left: 12px; right: 12px; bottom: 12px; width: auto; max-height: calc(100dvh - 108px);`).
  - `.flow-popover`: Anchored cleanly below the 2-row mobile topbar (`top: 94px; left: 12px; right: 12px; width: auto;`).

## 3. 3D Flashcards (`R`)

- **Rating Controls**: `.fc-rate-btn` uses `var(--subtle-tint)`; `.fc-rate-btn.easy` uses `var(--btn-primary-bg)` / `var(--btn-primary-text)` so it stays high-contrast in both dark and light modes.
- **Progress Track**: `.fc-bar-track` uses `var(--active-tint)`.
- **Reduced Motion**: When `prefers-reduced-motion: reduce` is active, disable 3D flip animation duration (`transition: none`).
- **Mobile (`≤ 680px`)**: Compact card padding (`20px 18px`), fluid question typography (`clamp(18px, 5vw, 22px)`), stacked/wrapped rating buttons with `min-height: 44px`, and full-width add-card inputs.

## 4. Interactive Labs (Spatial Canvas, Graph, Prompt Workbench, Sandbox, Toolbox, Kanban, Quake Terminal)

- **Monospace Editors & Output**: `.wb-output-pre`, `.sandbox-textarea`, `.tb-textarea`, `.console-line`, `.vt-line code`, `.vt-rag-text` all use `var(--prose-code-text)` on `var(--code-bg)` / `var(--terminal-bg)`.
- **Spatial Canvas & Knowledge Graph**:
  - Stage background uses `var(--canvas-bg)` and dot-grid uses `var(--canvas-dot)`.
  - Floating HUD (`.sc-hud`) and Graph Legend (`.graph-legend`) use `var(--floating-pill-bg)`.
  - Canvas nodes (`.sc-node`) use `var(--dropdown-bg)`; ports (`.sc-port`) use `border-color: var(--canvas-bg)`; temporary drag wire (`.sc-wire-temp`) uses `var(--text)`.
- **Quake Vibe Terminal**:
  - Surface uses `var(--terminal-bg)`, header uses `var(--subtle-tint)`, row hover uses `var(--hover-tint)`.
  - Mobile (`≤ 680px`): `height: min(62dvh, 420px); bottom: 10px; width: calc(100vw - 16px);`; `.vt-help-grid` collapses to `1fr`; header wraps cleanly.
- **Labs Dropdown Semantic Tags (`查 / 用 / 记`)**:
  - Dedicated `--tag-find-*`, `--tag-use-*`, `--tag-keep-*` tokens guarantee ≥ 4.5:1 AA contrast on both dark obsidian and light paper surfaces.
