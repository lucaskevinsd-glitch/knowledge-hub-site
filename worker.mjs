/**
 * Knowledge Hub RSS Aggregator Worker
 *
 * Fetches RSS feeds every 2 hours, stores in KV, and serves a JSON API.
 */

const FEEDS = [
  { url: 'https://news.google.com/rss/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD&hl=zh-CN&gl=CN&ceid=CN:zh-Hans', category: 'AI', sourceName: '中文新闻·AI' },
  { url: 'https://www.jiqizhixin.com/rss', category: 'AI', sourceName: '机器之心' },
  { url: 'https://news.google.com/rss/search?q=%E7%A7%91%E6%8A%80&hl=zh-CN&gl=CN&ceid=CN:zh-Hans', category: '科技', sourceName: '中文新闻·科技' },
  { url: 'https://www.oschina.net/news/rss', category: '科技', sourceName: '开源中国' },
  { url: 'https://www.infoq.cn/feed', category: '科技', sourceName: 'InfoQ 中文' },
  { url: 'https://sspai.com/feed', category: '科技', sourceName: '少数派' },
  { url: 'https://www.solidot.org/index.rss', category: '科技', sourceName: 'Solidot' },
  { url: 'https://36kr.com/feed', category: '财经', sourceName: '36氪' },
  { url: 'https://news.google.com/rss/search?q=%E8%B4%A2%E7%BB%8F+OR+%E8%82%A1%E7%A5%A8+OR+%E6%8A%95%E8%B5%84&hl=zh-CN&gl=CN&ceid=CN:zh-Hans', category: '财经', sourceName: '中文新闻·财经' },
  { url: 'https://news.google.com/rss/search?q=%E8%82%A1%E7%A5%A8+OR+%E6%8A%95%E8%B5%84&hl=zh-CN&gl=CN&ceid=CN:zh-Hans', category: '股票/投资', sourceName: '中文新闻·股票投资' },
  { url: 'https://news.google.com/rss/search?q=%E7%BC%96%E7%A8%8B+OR+%E5%BC%80%E6%BA%90&hl=zh-CN&gl=CN&ceid=CN:zh-Hans', category: '编程', sourceName: '中文新闻·编程' },
  { url: 'https://www.oschina.net/news/rss', category: '编程', sourceName: '开源中国·编程' },
  { url: 'https://www.infoq.cn/feed', category: '编程', sourceName: 'InfoQ 中文·编程' },
];

const MAX_ITEMS_PER_FEED = 15;
const MAX_TITLE_LEN = 120;
const MAX_SUMMARY_LEN = 200;
const CACHE_TTL = 60 * 60 * 3;
const STORAGE_KEY = 'all_news';
const METADATA_KEY = 'metadata';
const RELEASE = 'requested-rss-20260718-3h';

const ACTIVE_FEEDS = [
  { url: 'https://openai.com/news/rss.xml', category: 'AI', sourceName: 'OpenAI' },
  { url: 'https://huggingface.co/blog/feed.xml', category: 'AI', sourceName: 'Hugging Face' },
  { url: 'https://research.google/blog/rss/', category: 'AI', sourceName: 'Google AI' },
  { url: 'https://news.mit.edu/rss/topic/artificial-intelligence2', category: 'AI', sourceName: 'MIT AI' },
  { url: 'https://www.marktechpost.com/feed/', category: 'AI', sourceName: 'MarkTechPost' },
  { url: 'https://venturebeat.com/category/ai/feed/', category: 'AI', sourceName: 'VentureBeat AI' },
  { url: 'https://techcrunch.com/feed/', category: '\u79d1\u6280', sourceName: 'TechCrunch' },
  { url: 'https://feeds.arstechnica.com/arstechnica/index', category: '\u79d1\u6280', sourceName: 'Ars Technica' },
  { url: 'https://www.theverge.com/rss/index.xml', category: '\u79d1\u6280', sourceName: 'The Verge' },
  { url: 'https://www.wired.com/feed/rss', category: '\u79d1\u6280', sourceName: 'Wired' },
  { url: 'https://github.blog/feed/', category: '\u79d1\u6280', sourceName: 'GitHub Blog' },
  { url: 'https://feeds.reuters.com/Reuters/worldNews', category: '\u8d22\u7ecf', sourceName: 'Reuters' },
  { url: 'https://feeds.bbci.co.uk/news/business/rss.xml', category: '\u8d22\u7ecf', sourceName: 'BBC Business' },
  { url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', category: '\u8d22\u7ecf', sourceName: 'CNBC' },
  { url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', category: '\u8d22\u7ecf', sourceName: 'MarketWatch' },
  { url: 'https://www.federalreserve.gov/feeds/press_all.xml', category: '\u8d22\u7ecf', sourceName: 'Federal Reserve' },
  { url: 'https://seekingalpha.com/feed.xml', category: '\u80a1\u7968/\u6295\u8d44', sourceName: 'Seeking Alpha' },
  { url: 'https://www.etf.com/rss.xml', category: '\u80a1\u7968/\u6295\u8d44', sourceName: 'ETF.com' },
  { url: 'https://www.benzinga.com/feed', category: '\u80a1\u7968/\u6295\u8d44', sourceName: 'Benzinga' },
  { url: 'https://github.blog/changelog/feed/', category: '\u7f16\u7a0b', sourceName: 'GitHub Changelog' },
  { url: 'https://feeds.feedburner.com/PythonInsider', category: '\u7f16\u7a0b', sourceName: 'Python Insider' },
  { url: 'https://stackoverflow.blog/feed/', category: '\u7f16\u7a0b', sourceName: 'Stack Overflow' },
];

function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripHtml(str) {
  return decodeEntities(str)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) return match[1].trim();
  }
  return '';
}

function extractFeedBlocks(xml, blockName) {
  const regex = new RegExp(`<${blockName}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${blockName}>`, 'gi');
  return xml.match(regex) || [];
}

function extractLink(block) {
  const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>(?:<\/link>)?/i);
  if (hrefMatch) return hrefMatch[1].trim();
  return stripHtml(firstMatch(block, [
    /<link[^>]*>([\s\S]*?)<\/link>/i,
    /<guid[^>]*>([\s\S]*?)<\/guid>/i,
    /<id[^>]*>([\s\S]*?)<\/id>/i,
  ]));
}

function makeId(sourceName, title) {
  const input = `${sourceName}:${title}`;
  try {
    return btoa(unescape(encodeURIComponent(input))).slice(0, 24);
  } catch (_) {
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      hash = ((hash << 5) - hash) + input.charCodeAt(i);
      hash |= 0;
    }
    return `id_${Math.abs(hash)}`;
  }
}

function safeIsoTime(value) {
  if (!value) return new Date().toISOString();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return new Date().toISOString();
  return date.toISOString();
}

function parseRss(xmlText) {
  const blocks = extractFeedBlocks(xmlText, 'item').concat(extractFeedBlocks(xmlText, 'entry'));

  return blocks.map((block) => {
    const title = stripHtml(firstMatch(block, [/<title[^>]*>([\s\S]*?)<\/title>/i])).slice(0, MAX_TITLE_LEN);
    if (!title) return null;

    return {
      title,
      link: extractLink(block),
      description: stripHtml(firstMatch(block, [
        /<description[^>]*>([\s\S]*?)<\/description>/i,
        /<summary[^>]*>([\s\S]*?)<\/summary>/i,
        /<content(?::encoded)?[^>]*>([\s\S]*?)<\/content(?::encoded)?>/i,
      ])).slice(0, MAX_SUMMARY_LEN),
      pubDate: firstMatch(block, [
        /<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i,
        /<published[^>]*>([\s\S]*?)<\/published>/i,
        /<updated[^>]*>([\s\S]*?)<\/updated>/i,
        /<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i,
      ]),
    };
  }).filter(Boolean);
}

async function fetchFeed(feed) {
  try {
    const resp = await fetch(feed.url, {
      headers: { 'User-Agent': 'KnowledgeHub-RSS-Worker/1.0' },
    });

    if (!resp.ok) {
      return { ok: false, source: feed.sourceName, error: `HTTP ${resp.status}`, items: [] };
    }

    const xml = await resp.text();
    const rawItems = parseRss(xml);
    const items = rawItems.slice(0, MAX_ITEMS_PER_FEED).map((it) => ({
      id: makeId(feed.sourceName, it.title),
      title: it.title,
      summary: it.description,
      url: it.link,
      category: feed.category,
      source: feed.sourceName,
      time: safeIsoTime(it.pubDate),
    }));

    if (items.length === 0) {
      return { ok: false, source: feed.sourceName, error: 'No RSS items found', items: [] };
    }
    return { ok: true, source: feed.sourceName, items };
  } catch (err) {
    return { ok: false, source: feed.sourceName, error: err.message, items: [] };
  }
}

async function runFetchJob(kv) {
  const results = await Promise.all(ACTIVE_FEEDS.map((feed) => fetchFeed(feed)));
  const allArticles = results.flatMap((result) => result.items);
  const seen = new Set();
  const deduped = allArticles.filter((article) => {
    const key = article.title.slice(0, 40).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  deduped.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

  const successFeeds = results.filter((result) => result.ok).length;
  const failedFeeds = results.filter((result) => !result.ok).map((result) => ({
    source: result.source,
    error: result.error,
  }));

  const metadata = {
    lastFetched: new Date().toISOString(),
    totalArticles: deduped.length,
    successFeeds,
    failedFeeds,
    cacheTtl: CACHE_TTL,
  };

  await kv.put(STORAGE_KEY, JSON.stringify(deduped), { expirationTtl: CACHE_TTL });
  await kv.put(METADATA_KEY, JSON.stringify(metadata), { expirationTtl: CACHE_TTL });

  return metadata;
}

async function getCachedNews(kv, category) {
  const raw = await kv.get(STORAGE_KEY);
  if (!raw) {
    const metadata = await runFetchJob(kv);
    const warmRaw = await kv.get(STORAGE_KEY);
    const warmArticles = warmRaw ? JSON.parse(warmRaw) : [];
    return filterByCategory(warmArticles, metadata, category);
  }

  const articles = JSON.parse(raw);
  const metaRaw = await kv.get(METADATA_KEY);
  const metadata = metaRaw ? JSON.parse(metaRaw) : {};
  return filterByCategory(articles, metadata, category);
}

function filterByCategory(articles, metadata, category) {
  let filtered = articles;
  if (category && category !== '全部') {
    filtered = articles.filter((article) => article.category === category);
  }

  return { articles: filtered, metadata };
}

function jsonResponse(payload, corsHeaders, extras) {
  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Knowledge-Hub-Release': RELEASE,
      ...corsHeaders,
      ...(extras || {}),
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const kv = env.NEWS_KV;
    const url = new URL(request.url);
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === '/api/refresh' && request.method === 'GET') {
      const metadata = await runFetchJob(kv);
      return jsonResponse({ message: 'Refresh complete.', refreshing: false, metadata }, corsHeaders);
    }

    if (url.pathname === '/api/news' && request.method === 'GET') {
      const cat = url.searchParams.get('cat');
      const result = await getCachedNews(kv, cat);
      return jsonResponse(result, corsHeaders, { 'Cache-Control': 'no-store' });
    }

    if (url.pathname === '/api/status' && request.method === 'GET') {
      const metaRaw = await kv.get(METADATA_KEY);
      const meta = metaRaw ? JSON.parse(metaRaw) : { error: 'No data' };
      return jsonResponse(meta, corsHeaders);
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runFetchJob(env.NEWS_KV));
  },
};
