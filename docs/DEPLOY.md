# Deploy notes

## Local verification completed
- Worker logic verified via Node harness
- RSS/Atom parsing tests pass
- Frontend news loading/fallback/refresh fixes are in place

## Production deploy (needs your Cloudflare login)
1. `wrangler login`
2. `npx wrangler deploy --config worker-wrangler.toml`
3. `curl https://knowledge-hub-rss.fjony5754.workers.dev/api/refresh`
4. `curl https://knowledge-hub-rss.fjony5754.workers.dev/api/status`

Cron is configured as: `0 */3 * * *` (every 3 hours).
