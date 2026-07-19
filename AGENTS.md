# Knowledge Hub Project Rules

## Protected News Pipeline

The deployed news system is production behavior and must remain unchanged unless the user explicitly requests a news-related change.

Protected files and behavior:
- `worker.mjs`
- `worker-wrangler.toml`
- RSS sources and category mappings in `fetch-rss.js`
- News loading, filtering, refresh, and fallback logic in `script.js`
- Cloudflare KV binding `NEWS_KV`
- Cron schedule `0 */3 * * *`
- Worker URL `https://knowledge-hub-rss.fjony5754.workers.dev`
- Free translation pipeline: Google GTX primary, Microsoft Edge fallback, KV translation cache

Rules:
- Do not modify, refactor, replace, remove, or redeploy the news pipeline as part of unrelated work.
- Do not change RSS sources, categories, update frequency, API routes, KV data, or caching unless the user explicitly asks.
- Do not replace the free translation providers or introduce paid translation APIs unless the user explicitly asks.
- Before any deployment for unrelated changes, verify the protected files above are unchanged.
- Preserve the current Chinese-news behavior and all five categories: AI, 科技, 财经, 股票/投资, 编程.
- Never store Cloudflare tokens or other secrets in project files.

## Verification

For unrelated site changes, deploy only after confirming the news API still responds:

```text
https://knowledge-hub-rss.fjony5754.workers.dev/api/status
https://knowledge-hub-rss.fjony5754.workers.dev/api/news
```
