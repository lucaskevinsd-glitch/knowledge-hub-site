# VIBE.KB Design System — Master Specification

> Generated and curated via **UI UX Pro Max** (`Minimalism & Swiss Style` + `Dark Mode (OLED)` + `Accessible & Ethical` + `Developer Mono` typography).
> Single Source of Truth for `knowledge-hub-site` (`https://lucaskevin.eu.cc/`).

## 1. Visual Direction & Principles

- **Product Type**: Personal Developer Knowledge Engine & Interactive Workbench (`VIBE.KB`).
- **Dual-Theme Aesthetic**:
  - **Dark Mode (`data-theme="dark"`, default)**: Obsidian Void (`#08090a`) with hairline borders, elevated glass overlays, specular top highlights, and crisp indigo accent (`#7c86f2`).
  - **Light Mode (`data-theme="light"`)**: Warm Swiss Paper (`#f7f6f2`) with pure white cards (`#ffffff`), ink typography (`#15171c`), crisp visible borders, and deep indigo accent (`#4c56c8`).
- **Core UI UX Pro Max Rules**:
  - **Zero hardcoded single-theme surfaces**: Every overlay, drawer, modal, popover, terminal, and interactive lab MUST consume semantic CSS variables (`--dropdown-bg`, `--overlay-bg`, `--hover-tint`, `--active-tint`, `--canvas-bg`, `--canvas-dot`, `--prose-code-text`).
  - **WCAG Contrast**: Body text ≥ 7:1 (AAA), secondary/muted text ≥ 4.5:1 (AA), interactive accents ≥ 4.5:1 (AA) in **both** dark and light modes.
  - **Stable Hover & Focus**: No layout-shifting scale transforms on cards; smooth `150–220ms` color/border/shadow transitions; crisp `2px solid var(--accent)` `:focus-visible` rings on all keyboard-focusable controls.
  - **Touch & Mobile First**: `touch-action: manipulation` on interactive controls; `min-height: 40–44px` touch targets on mobile (`≤ 680px` / `pointer: coarse`); `100dvh` viewport clamping for overlays; zero horizontal scroll at `375px`, `768px`, `1024px`, `1440px`; never hide actions behind hover-only on touch devices.
  - **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` disables non-essential animations, shimmers, 3D flips, and pointer sheen.

---

## 2. Semantic Color Tokens

| Token | Dark (`:root`) | Light (`[data-theme="light"]`) | Role / Contrast Target |
|---|---|---|---|
| `--bg` | `#08090a` | `#f7f6f2` | Page canvas |
| `--bg-subtle` | `#0c0d0f` | `#efede7` | Bars, footers, secondary panels |
| `--surface` | `#0f1114` | `#ffffff` | Primary cards, lab shells |
| `--surface-hover` | `#14171c` | `#f2f0ea` | Interactive card hover |
| `--surface-elevated` | `#171a20` | `#ffffff` | Tooltips, toasts, elevated cards |
| `--text` | `#f7f8f8` | `#15171c` | Primary ink (AAA ≥ 7:1) |
| `--text-secondary` | `#a3aab6` | `#4a5160` | Supporting copy (AA ≥ 4.5:1) |
| `--text-muted` | `#868f9c` | `#626a79` | Metadata, kickers (AA ≥ 4.5:1) |
| `--accent` | `#7c86f2` | `#4c56c8` | Primary interactive accent (AA ≥ 4.5:1) |
| `--accent-solid` | `#5e6ad2` | `#444ec2` | Filled accent buttons |
| `--accent-soft` | `rgba(124, 134, 242, 0.14)` | `rgba(76, 86, 200, 0.10)` | Active pills, highlights |
| `--btn-primary-bg` | `#ffffff` | `#15171c` | High-contrast CTA / easy rating button |
| `--btn-primary-text` | `#08090a` | `#ffffff` | Text on primary CTA |
| `--hover-tint` | `rgba(255, 255, 255, 0.06)` | `rgba(21, 23, 28, 0.055)` | Row/item hover & Cmd+K selection |
| `--active-tint` | `rgba(255, 255, 255, 0.10)` | `rgba(21, 23, 28, 0.095)` | Active nav pill / preset |
| `--subtle-tint` | `rgba(255, 255, 255, 0.03)` | `rgba(21, 23, 28, 0.035)` | Subtle chip/button fill |
| `--dropdown-bg` | `rgba(15, 17, 21, 0.96)` | `rgba(255, 255, 255, 0.97)` | Dropdowns, popovers, scratchpad, dock |
| `--terminal-bg` | `rgba(10, 11, 14, 0.96)` | `rgba(252, 251, 248, 0.97)` | Quake Vibe Terminal overlay |
| `--floating-pill-bg` | `rgba(12, 13, 16, 0.88)` | `rgba(255, 255, 255, 0.92)` | Graph legend, Canvas HUD |
| `--canvas-bg` | `#070809` | `#f1efe9` | Spatial Canvas & Graph stage |
| `--canvas-dot` | `rgba(255, 255, 255, 0.10)` | `rgba(21, 23, 28, 0.14)` | Spatial dot-grid pattern |
| `--code-bg` | `#0a0b0d` | `#f3f2ed` | Code blocks, editors, terminal input |
| `--prose-code-text` | `#e8edf5` | `#1c2028` | Monospace output & editor ink |

---

## 3. Typography & Scale

- **Sans**: `'Inter', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
- **Mono**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
- **Base body**: `14.5px / 1.6`; **Reader prose**: `--prose-size: 15.5px / 1.8`, measure `65ch–72ch`.
- **Headings**: Tight negative tracking (`-0.02em` to `-0.03em`), `text-wrap: balance` on mobile hero.

---

## 4. Z-Index & Layering Scale

| Layer | Z-Index | Components |
|---|---|---|
| Ambient glow | `0` | `.horizon-glow` |
| Sticky anchor rail | `45` | `.overview-anchor-bar` |
| Sticky topbar | `60` | `.topbar` |
| Floating docks | `70` | `.compare-dock` |
| Menus & Popovers | `80–88` | `.dropdown-panel` (`80`), `.flow-popover` (`85`), `.scratchpad-popover` (`88`) |
| Reading Drawer | `100–105` | `.drawer-backdrop`, `.reader-drawer` |
| Modals & Cmd+K | `120` | `.modal-backdrop` (`.cmd-dialog`, `.editor-dialog`, `.shortcuts-dialog`, `.compare-dialog`) |
| Quake Terminal | `135` | `.vibe-terminal` |
| Toasts & Selection | `150–160` | `.toast-stack` (`150`), `.sel-popover` (`160`) |

---

## 5. Anti-Patterns to Avoid

1. Never use `rgba(255, 255, 255, 0.0x)` for interactive hover/selected states without a light-mode counterpart (use `--hover-tint` / `--active-tint`).
2. Never hardcode `#e2e8f0`, `#cbd5e1`, `#ffffff`, or `#070809` inside Labs or Overlays that switch themes.
3. Never use raw `100vh` without a `100dvh` companion on mobile overlays.
4. Never hide secondary card actions (such as "存为笔记" on news items) behind `:hover` on touch devices.
5. Never use emoji characters as primary UI icons where crisp SVG icons belong.
