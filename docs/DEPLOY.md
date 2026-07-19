# Deploy notes

## Local verification completed
- Worker logic verified via Node harness
- RSS/Atom parsing tests pass
- Frontend news loading/fallback/refresh fixes are in place
- English RSS titles and summaries use GTX with Edge fallback and KV caching

## Production deploy (needs your Cloudflare login)
1. `wrangler login`
2. `npx wrangler deploy --config worker-wrangler.toml`
3. `curl https://knowledge-hub-rss.fjony5754.workers.dev/api/refresh`
4. `curl https://knowledge-hub-rss.fjony5754.workers.dev/api/status`

Cron is configured as: `0 */3 * * *` (every 3 hours).

Translation requires no user-provided or private API key. GTX uses the public key shipped by Google's Translate Element client; Edge uses a short-lived public token. If both shared free endpoints fail, the Worker preserves the original English text.
