const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  FEEDS,
  parseFeedEntries,
  normalizeArticles,
  fetchAllFeeds,
} = require('../fetch-rss.js');

const EXPECTED_FEED_URLS = [
  'https://openai.com/news/rss.xml',
  'https://huggingface.co/blog/feed.xml',
  'https://research.google/blog/rss/',
  'https://news.mit.edu/rss/topic/artificial-intelligence2',
  'https://www.marktechpost.com/feed/',
  'https://venturebeat.com/category/ai/feed/',
  'https://techcrunch.com/feed/',
  'https://feeds.arstechnica.com/arstechnica/index',
  'https://www.theverge.com/rss/index.xml',
  'https://www.wired.com/feed/rss',
  'https://github.blog/feed/',
  'https://feeds.reuters.com/Reuters/worldNews',
  'https://feeds.bbci.co.uk/news/business/rss.xml',
  'https://www.cnbc.com/id/100003114/device/rss/rss.html',
  'https://feeds.content.dowjones.io/public/rss/mw_topstories',
  'https://www.federalreserve.gov/feeds/press_all.xml',
  'https://seekingalpha.com/feed.xml',
  'https://www.etf.com/rss.xml',
  'https://www.benzinga.com/feed',
  'https://github.blog/changelog/feed/',
  'https://feeds.feedburner.com/PythonInsider',
  'https://stackoverflow.blog/feed/',
];

test('feed configuration contains the requested 22 RSS URLs', () => {
  assert.deepEqual(FEEDS.map((feed) => feed.url), EXPECTED_FEED_URLS);
  assert.deepEqual([...new Set(FEEDS.map((feed) => feed.category))], [
    'AI', '科技', '财经', '股票/投资', '编程'
  ]);
});

test('Cloudflare schedule and cache TTL are three hours', () => {
  const root = path.resolve(__dirname, '..');
  const wrangler = fs.readFileSync(path.join(root, 'worker-wrangler.toml'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'worker.mjs'), 'utf8');

  assert.match(wrangler, /crons\s*=\s*\["0 \*\/3 \* \* \*"\]/);
  assert.match(worker, /const CACHE_TTL = 60 \* 60 \* 3;/);
});

test('parseFeedEntries parses RSS item feeds', () => {
  const xml = [
    '<rss><channel>',
    '<item>',
    '<title>RSS headline</title>',
    '<link>https://example.com/rss</link>',
    '<description><![CDATA[<p>Hello RSS</p>]]></description>',
    '<pubDate>Fri, 17 Jul 2026 08:00:00 GMT</pubDate>',
    '<category>AI</category>',
    '</item>',
    '</channel></rss>'
  ].join('');

  const entries = parseFeedEntries(xml);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, 'RSS headline');
  assert.equal(entries[0].link, 'https://example.com/rss');
  assert.equal(entries[0].desc, 'Hello RSS');
  assert.deepEqual(entries[0].tags, ['AI']);
});

test('parseFeedEntries parses Atom entry feeds', () => {
  const xml = [
    '<feed>',
    '<entry>',
    '<title>Atom headline</title>',
    '<link href="https://example.com/atom" />',
    '<summary>Atom summary</summary>',
    '<updated>2026-07-17T08:00:00Z</updated>',
    '<category term="Tech" />',
    '</entry>',
    '</feed>'
  ].join('');

  const entries = parseFeedEntries(xml);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, 'Atom headline');
  assert.equal(entries[0].link, 'https://example.com/atom');
  assert.equal(entries[0].desc, 'Atom summary');
  assert.deepEqual(entries[0].tags, ['Tech']);
});

test('normalizeArticles preserves feed category and source', () => {
  const articles = normalizeArticles([
    { title: 'Headline', link: 'https://x.test', desc: 'Summary', pubDate: '2026-07-17T08:00:00Z', tags: ['x'] }
  ], { category: 'AI', sourceName: 'OpenAI' });

  assert.equal(articles.length, 1);
  assert.equal(articles[0].category, 'AI');
  assert.equal(articles[0].source, 'OpenAI');
  assert.equal(articles[0].summary, 'Summary');
});

test('fetchAllFeeds aggregates fetched articles from settled promises', async () => {
  let callCount = 0;
  const xml = [
    '<rss><channel><item>',
    '<title>Shared headline</title>',
    '<link>https://example.com/shared</link>',
    '<description>Shared summary</description>',
    '<pubDate>2026-07-17T09:00:00Z</pubDate>',
    '</item></channel></rss>'
  ].join('');

  const result = await fetchAllFeeds(async () => {
    callCount += 1;
    return xml;
  });

  assert.ok(callCount > 0);
  assert.ok(result.total > 0);
  assert.equal(result.articles.length, result.total);
  assert.ok(result.successCount > 0);
});
