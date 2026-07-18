# Knowledge Hub RSS Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Repair the Knowledge Hub site, fix current obvious bugs, and make Cloudflare Worker fetch RSS news automatically every 2 hours.

**Architecture:** Keep the existing static frontend plus Worker/KV design. Repair the Worker fetch lifecycle, strengthen RSS parsing, fix the frontend refresh path, and make the local fallback fetch script self-contained and correct.

**Tech Stack:** HTML, CSS, vanilla JavaScript, Cloudflare Worker, Cloudflare KV, Node.js built-in test runner

## Global Constraints
- Keep the current project architecture and prefer minimal changes.
- Use Cloudflare Worker plus Cron for the 2-hour RSS schedule.
- Keep embedded news in `index.html` as fallback only.
- Do not introduce unnecessary dependencies.

---

### Task 1: Add regression tests for RSS parsing and local aggregation
- [x] Write failing tests for RSS item parsing, Atom entry parsing, and aggregation.
- [x] Run `node --test tests/rss.test.js` and verify.
- [x] Export only the minimal helpers needed by the tests.
- [x] Re-run `node --test tests/rss.test.js` until green.

### Task 2: Repair the local fallback fetch script
- [x] Remove the external XML parser dependency.
- [x] Return fetched article arrays correctly from each feed result.
- [x] Keep output compatible with the `global_news` array in `index.html`.
- [x] Re-run `node --test tests/rss.test.js` and `node --check fetch-rss.js`.

### Task 3: Repair the Worker fetch and scheduling pipeline
- [x] Add parsing helpers so Atom feeds are supported.
- [x] Add `scheduled(controller, env, ctx)` to run the fetch job on cron.
- [x] Change cron to every 2 hours.
- [x] Warm the cache automatically on first `/api/news` request when KV is empty.
- [x] Run `node --check worker.mjs`.

### Task 4: Repair the frontend news refresh and fallback behavior
- [x] Make bad HTTP responses fail explicitly.
- [x] Point manual refresh logic to `/api/refresh`.
- [x] Preserve embedded fallback data when Worker is unavailable.
- [x] Cache once and filter categories client-side.
- [x] Run `node --check script.js`.

### Task 5: Verify end-to-end behavior and document outcome
- [x] Run `node --test tests/rss.test.js`.
- [x] Run syntax checks for `fetch-rss.js`, `worker.mjs`, `script.js`.
- [x] Run local worker harness for `/api/refresh`, `/api/news`, category filter, and `scheduled()`.
- [x] Document residual production deploy requirement due to missing Cloudflare login/token in this environment.
