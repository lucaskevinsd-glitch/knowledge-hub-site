# Knowledge Hub RSS Repair Design

## Goal

Repair the current Knowledge Hub site so the visible site works, the RSS pipeline is reliable, and Cloudflare Worker fetches and refreshes news every 3 hours.

## Chosen Approach

Keep the existing architecture with minimal correct changes:
- static frontend remains in `index.html`, `style.css`, and `script.js`
- Cloudflare Worker remains the live RSS API backed by KV
- embedded news inside `index.html` remains a fallback only
- local `fetch-rss.js` remains a manual fallback/update tool

## Required Changes

### Frontend
- Prefer Worker `/api/news`, fall back to embedded `site-data` news
- Call `/api/refresh` for manual refresh
- Cache all news once, then filter by category on the client
- Escape HTML when rendering news cards

### Worker
- Use the 22 user-requested RSS URLs across AI, tech, finance, stocks/investment, and programming.
- Cron every 3 hours: `0 */3 * * *`
- Implement `scheduled()` so cron actually runs the fetch job
- Support RSS and Atom
- Warm cache when `/api/news` is requested with empty KV
- Return metadata including success/failure feed counts

### Local Feed Script
- Remove external XML parser dependency
- Return fetched articles correctly from each settled feed result
- Keep output compatible with `global_news`

## Verification Results
- `node --test tests/rss.test.js` -> 4/4 pass
- `node --check fetch-rss.js` / `worker.mjs` / `script.js` -> pass
- Direct worker harness:
  - `/api/refresh` returned 80 articles (6 successful feeds, 16 failed feeds)
  - `/api/news` returned 80 articles
  - `/api/news?cat=AI` returned 15 AI articles
  - `scheduled()` wrote KV keys `all_news` and `metadata`

## Deployment Note
Local code is ready. Production deploy requires Cloudflare auth:
```bash
wrangler login
npx wrangler deploy --config worker-wrangler.toml
```
Then force first fill:
```bash
curl https://knowledge-hub-rss.fjony5754.workers.dev/api/refresh
```
