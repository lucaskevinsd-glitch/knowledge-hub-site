import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACTIVE_FEEDS,
  needsChineseTranslation,
  runFetchJob,
  translateTextsWithFallback,
  translateArticles,
} from '../worker.mjs';

test('Worker runtime keeps all 22 approved RSS feeds', () => {
  assert.equal(ACTIVE_FEEDS.length, 22);
  assert.equal(ACTIVE_FEEDS[0].url, 'https://openai.com/news/rss.xml');
  assert.equal(ACTIVE_FEEDS.at(-1).url, 'https://stackoverflow.blog/feed/');
});

test('needsChineseTranslation skips Chinese and empty text', () => {
  assert.equal(needsChineseTranslation('OpenAI releases a new model'), true);
  assert.equal(needsChineseTranslation('OpenAI 发布新模型'), false);
  assert.equal(needsChineseTranslation(''), false);
});

test('translateTextsWithFallback uses GTX batch translations', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return {
      ok: true,
      async json() {
        return [['OpenAI 发布新模型', '科技股今日上涨']];
      },
    };
  };

  const result = await translateTextsWithFallback(
    ['OpenAI releases a new model', 'Technology stocks rise today'],
    fetchImpl,
  );

  assert.deepEqual(result, ['OpenAI 发布新模型', '科技股今日上涨']);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /translate-pa\.googleapis\.com/);
});

test('translateTextsWithFallback falls back to Edge', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('translate-pa.googleapis.com')) return { ok: false, status: 429 };
    if (url.includes('edge.microsoft.com/translate/auth')) {
      return { ok: true, async text() { return 'edge-token'; } };
    }
    return {
      ok: true,
      async json() {
        return [{ translations: [{ text: '备用翻译成功' }] }];
      },
    };
  };

  const result = await translateTextsWithFallback(['Fallback succeeds'], fetchImpl);

  assert.deepEqual(result, ['备用翻译成功']);
  assert.equal(calls.length, 3);
});

test('translateArticles reuses cached translations without another request', async () => {
  const articles = [{
    id: 'article-1',
    title: 'English title',
    summary: 'English summary',
    category: 'AI',
    source: 'Example',
    time: '2026-07-19T00:00:00.000Z',
  }];
  const cache = {
    'article-1': {
      sourceTitle: 'English title',
      sourceSummary: 'English summary',
      title: '中文标题',
      summary: '中文摘要',
    },
  };

  const result = await translateArticles(articles, cache, async () => {
    throw new Error('translation endpoint should not be called');
  });

  assert.equal(result.articles[0].title, '中文标题');
  assert.equal(result.articles[0].summary, '中文摘要');
  assert.equal(result.articles[0].original_title, 'English title');
  assert.equal(result.translatedArticles, 0);
  assert.equal(result.cachedArticles, 1);
});

test('translateArticles preserves original fields when both providers fail', async () => {
  const articles = [{
    id: 'article-failure',
    title: 'English title',
    summary: 'English summary',
    category: 'AI',
    source: 'Example',
    time: '2026-07-19T00:00:00.000Z',
  }];

  const result = await translateArticles(articles, {}, async (url) => {
    if (url.includes('edge.microsoft.com/translate/auth')) {
      return { ok: false, status: 503 };
    }
    return { ok: false, status: 429 };
  });

  assert.equal(result.articles[0].title, 'English title');
  assert.equal(result.articles[0].summary, 'English summary');
  assert.equal(result.articles[0].original_title, 'English title');
  assert.equal(result.articles[0].original_summary, 'English summary');
  assert.equal(result.translationFailures, 2);
});

test('runFetchJob publishes RSS before writing translated articles', async () => {
  const puts = [];
  const kv = {
    async get() { return null; },
    async put(key, value) { puts.push({ key, value: JSON.parse(value) }); },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('translate-pa.googleapis.com')) {
      return {
        ok: true,
        async json() { return [['中文标题', '中文摘要']]; },
      };
    }
    return {
      ok: true,
      async text() {
        return '<rss><channel><item><title>English title</title><link>https://example.com</link><description>English summary</description><pubDate>2026-07-19T00:00:00Z</pubDate></item></channel></rss>';
      },
    };
  };

  try {
    await runFetchJob(kv);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const articleWrites = puts.filter((entry) => entry.key === 'all_news');
  const metadataWrites = puts.filter((entry) => entry.key === 'metadata');
  assert.equal(articleWrites.length, 2);
  assert.equal(articleWrites[0].value[0].title, 'English title');
  assert.equal(articleWrites[1].value[0].title, '中文标题');
  assert.equal(metadataWrites[0].value.translation.pending, true);
  assert.equal(metadataWrites[1].value.translation.pending, false);
});
