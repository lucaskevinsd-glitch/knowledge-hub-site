---
name: vibe-website-design
description: "Use when the user wants a beautiful personal site, portfolio, landing page, or showcase website; when learning from vibe-coding / AI website design videos; or when building high-craft web UI with tools like Codex, Claude Code, Kimi, Google Stitch, GSAP, or open-source visual effects."
---

# Vibe Website Design

Build memorable websites the way high-performing vibe-coding creators do: **taste first → structure second → AI build → visual polish → motion → ship**.

**Core principle:** Pretty sites are not random. They come from (1) a clear aesthetic reference, (2) a tight page architecture, (3) iterative visual feedback to the AI, (4) one signature interaction, (5) performance discipline.

**Related skills:** Use `frontend-design` / `high-end-visual-design` / `ui-ux-pro-max` for deeper visual systems. This skill is the **end-to-end build workflow**.

## When to Use

- Personal portfolio / worksite / creative showcase
- Marketing landing page with premium feel
- User pastes Douyin/YouTube “AI 做网站” style tutorials
- “帮我做个好看的网站 / 作品集 / 个人站”

**Not for:** dense admin dashboards, forms-heavy CRUD, regulated enterprise UI (prefer restraint + `ui-ux-pro-max`).

## The 6-Phase Workflow (Do In Order)

### Phase 0 — Brief (2 minutes)

Lock these before any code:

| Slot | Answer |
|------|--------|
| Purpose | hire me / sell product / showcase work / brand vibe |
| Audience | who lands in 3 seconds |
| Tone (1 primary) | editorial / dark tech / soft luxury / playful experimental / brutalist |
| Modules | e.g. Hero · Work · About · Process · Contact |
| Signature moment | one thing they remember (spider cursor, video hero, liquid mesh, scroll story…) |

If any slot is empty, ask once — then proceed with a strong default.

### Phase 1 — Steal Taste, Not Layouts

Do **not** invent beauty from nothing.

1. Collect 2–5 references (Awwwards, personal sites, brand sites, Dribbble, 小米/Apple/Linear-class polish).
2. For each ref, extract only:
   - color story (bg / text / accent)
   - type contrast (display vs body)
   - spacing density
   - one motion idea
3. Name the direction in one phrase: e.g. *“dark editorial portfolio with sticky work rail”*.

**Rule:** Reference = aesthetic tokens + interaction idea. Do not pixel-clone copyrighted brands for commercial client work without permission.

### Phase 2 — Skeleton First (Ugly OK)

With Codex / Claude Code / Kimi / Cursor:

1. Generate **structure only**: sections, routing, semantic HTML, CSS variables, responsive stack.
2. Explicitly tell the model: *“No decoration yet. Correct hierarchy and spacing first.”*
3. Check: H1 hierarchy, section order, mobile single column, contact CTA exists.

**Prompt skeleton:**

```text
Build a single-page portfolio site.
Tone: [tone]. Modules: [list].
Stack: [HTML/CSS/JS | Next.js | …].
Phase: STRUCTURE ONLY — semantic sections, CSS variables for color/type/space, responsive layout.
No fancy animation, no stock illustrations, no generic Inter/Roboto.
```

### Phase 3 — Visual Iteration Loop (The Real Craft)

This is where “好看” happens. Loop 3–8 times:

1. Screenshot current UI (or describe precisely).
2. Attach 1 reference image OR paste URL style notes.
3. Give **annotated feedback** (text on screenshot mentally):
   - “Hero too short — min-height 100dvh, title 12–15vw clamp”
   - “Cards need more air — gap 32→48, radius 24”
   - “Accent only on CTA and active nav”
4. One change family per message (type OR color OR spacing OR composition — not all).

**Feedback template:**

```text
Keep structure. Visual pass only.
Reference direction: [phrase].
Change:
1) …
2) …
3) …
Do not change copy or section order.
```

### Phase 4 — Signature Motion / Media

Add **one** hero interaction, not five:

| Signature | When it fits |
|-----------|--------------|
| Full-bleed loop video / ambient reel | brand, film, product, lifestyle |
| Canvas / WebGL / particle / “spider” cursor | experimental personal brand |
| Scroll-driven storytelling (pin + scrub) | case-study heavy portfolios |
| Soft GSAP page transitions + hover magnetic CTA | agency / product marketing |
| Open-source visual component (adapted) | speed + uniqueness |

Rules:

- Motion eases: custom cubic-bezier / spring — never default `linear`.
- Prefer `transform` + `opacity`; avoid layout thrash.
- Respect `prefers-reduced-motion`.
- Lazy-load video; provide poster + muted autoplay loop.

### Phase 5 — Performance & Ship

Before “done”:

- [ ] Lighthouse-ish sanity: hero media compressed, fonts subset, no 20MB loops
- [ ] Mobile: no horizontal scroll, tap targets ≥ 44px
- [ ] Contrast OK for body text
- [ ] Deploy: Vercel / Cloudflare Pages / static host
- [ ] Real content replaces lorem; links work

## Tool Routing

| Goal | Tool pattern |
|------|----------------|
| UI mock from prompt / sketch | Google Stitch → export code/Figma |
| Full site from brief + iterate | Codex / Claude Code / Kimi / Cursor |
| Premium visual system | Apply `high-end-visual-design` rules |
| Component / palette lookup | `ui-ux-pro-max` |
| Signature experimental FX | Open-source demos + adapt (credit when required) |

**Stitch path (fast visual):**

1. Login stitch.withgoogle.com  
2. Web or Mobile → Standard (text) or Experimental (wireframe)  
3. Structured prompt → generate → conversational refine  
4. Export HTML/CSS or Figma → finish in code agent  

**Code-agent path (full control):** Phase 2–5 above.

## Page Recipes (Common Site Types)

### Personal Portfolio

```
Nav (name · work · about · contact)
Hero (name + one-line craft claim + primary CTA)
Selected Work (3–6 case cards, asymmetric grid)
About (short bio + tools + photo optional)
Contact (email / social / availability)
```

Signature options: custom cursor, project hover preview, scroll progress.

### Product / SaaS Landing

```
Nav + CTA
Hero (value prop + product visual)
Logo bar
Features (bento or 3-up)
Social proof
Pricing or How it works
Final CTA + footer
```

Signature options: product video, subtle mesh gradient, island nav.

### Experimental Showcase (“ASK THE SPIDER” class)

```
Immersive full-viewport stage
Minimal chrome
Primary interaction is the product
Secondary: about / contact as overlays
```

Build order: interaction prototype first → then wrap content chrome.

## Prompt Pack (Copy-Paste)

### A. Taste lock

```text
You are a senior web designer-engineer.
Aesthetic: [phrase].
References notes: [colors / type / spacing / motion].
Avoid: Inter, Roboto, purple-on-white AI SaaS cliché, generic 3-column feature grids, harsh shadows.
```

### B. Structure

```text
Implement the site skeleton only with semantic HTML and CSS variables:
--bg --fg --muted --accent --radius --space-1..6 --font-display --font-body
Sections: […]
Mobile-first. No animation libraries yet.
```

### C. Visual polish

```text
Visual refinement pass. Do not change IA.
Increase typographic contrast, tighten rhythm, improve card nesting (outer shell + inner core),
use hairline borders and soft ambient shadows only.
```

### D. Motion

```text
Add one signature interaction: [describe].
Use [GSAP / CSS / canvas]. Honor prefers-reduced-motion. Keep 60fps on mid mobile.
```

## Anti-Patterns (Instant Fail)

- Designing without references
- Asking AI for “modern beautiful website” with no modules/tone
- Decorating before structure
- Five competing animations
- Autoplaying heavy unmuted video
- Copying a famous brand 1:1 for client commercial use
- Shipping lorem ipsum and broken mobile layout
- Trusting a single AI pass with no screenshot feedback loop

## Red Flags — Stop and Correct

- Looks like every other AI template → re-lock Phase 1 aesthetic
- Feels busy but not premium → cut 30% elements, double whitespace
- Cool FX, weak hierarchy → kill FX until type hierarchy is clear
- Slow load → compress media before more features

## Quick Checklist Before Delivery

1. Named aesthetic direction stated
2. Modules match brief
3. One signature moment only
4. Mobile OK
5. Performance OK
6. Deployed or buildable with one command

## Output Contract (When User Asks to Design a Site)

Respond with:

1. **Direction** (1 sentence aesthetic)
2. **IA** (section list)
3. **Signature moment**
4. **Stack**
5. **Build** (code or iterative plan)
6. **Polish notes** (what you will iterate next)

Do not dump unstyled boilerplate and call it done.
