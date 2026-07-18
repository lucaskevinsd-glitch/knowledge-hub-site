const test = require('node:test');
const assert = require('node:assert/strict');

const {
  parseFeedEntries,
  normalizeArticles,
  fetchAllFeeds,
} = require('../fetch-rss.js');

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
