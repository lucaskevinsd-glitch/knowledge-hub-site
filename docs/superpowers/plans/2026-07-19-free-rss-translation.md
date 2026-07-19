# Free RSS Translation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically translate English RSS titles and summaries into Simplified Chinese without a paid API.

**Architecture:** The Cloudflare Worker will translate only non-Chinese text after RSS aggregation. Google GTX is the primary endpoint, Microsoft Edge Translate is the fallback, and successful translations are cached in the existing KV namespace so unchanged articles are not translated again.

**Tech Stack:** Cloudflare Worker, Cloudflare KV, Google GTX free endpoint, Microsoft Edge free translation endpoint, Node.js test runner

## Global Constraints

- Keep the 22 approved RSS URLs and the 3-hour cron schedule unchanged.
- Do not add paid translation APIs or secrets.
- Preserve original English text and use it whenever both free translation services fail.
- Never block RSS publication because translation failed.

---

### Task 1: Translation helpers

**Files:**
- Modify: `worker.mjs`
- Create: `tests/translation.test.mjs`

- [ ] Add failing tests for CJK detection, GTX translation, Edge fallback, and cached translation reuse.
- [ ] Run `node --test tests/translation.test.mjs` and confirm the tests fail because the helpers do not exist.
- [ ] Implement the minimum helper functions required by the tests.
- [ ] Run the test again and confirm it passes.

### Task 2: Worker integration and KV caching

**Files:**
- Modify: `worker.mjs`

- [ ] Read the translation cache once per fetch job.
- [ ] Translate only English titles and summaries not already in cache.
- [ ] Store translated text plus original text on each article.
- [ ] Write the pruned translation cache once per fetch job.
- [ ] Record translation counts and failures in metadata.

### Task 3: Deploy and verify

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/DEPLOY.md`

- [ ] Run all tests and syntax checks.
- [ ] Deploy the Worker without changing the RSS list or cron.
- [ ] Force one refresh and verify Chinese titles are returned.
- [ ] Commit and push the verified configuration to GitHub.
