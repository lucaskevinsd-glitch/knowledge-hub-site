const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

// -- RSS Feed Definitions --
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
const CATEGORY_ORDER = ['AI', '科技', '财经', '股票/投资', '编程'];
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
    .replace(/&#(\d+);/g, function(_, code) {
      return String.fromCharCode(Number(code));
    });
}

function stripHtml(str) {
  return decodeEntities(str)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(text, patterns) {
  for (let i = 0; i < patterns.length; i++) {
    const match = text.match(patterns[i]);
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

function extractCategories(block) {
  const tags = [];
  const termRegex = /<category[^>]*term=["']([^"']+)["'][^>]*\/?>(?:<\/category>)?/gi;
  let match;
  while ((match = termRegex.exec(block)) !== null) {
    if (match[1]) tags.push(stripHtml(match[1]));
  }
  const textRegex = /<category[^>]*>([\s\S]*?)<\/category>/gi;
  while ((match = textRegex.exec(block)) !== null) {
    if (match[1]) tags.push(stripHtml(match[1]));
  }
  return tags.filter(Boolean).slice(0, 3);
}

function parseFeedEntries(xml) {
  const blocks = extractFeedBlocks(xml, 'item').concat(extractFeedBlocks(xml, 'entry'));
  return blocks.map(function(block) {
    const title = stripHtml(firstMatch(block, [/<title[^>]*>([\s\S]*?)<\/title>/i])).slice(0, MAX_TITLE_LEN);
    if (!title) return null;

    const desc = stripHtml(firstMatch(block, [
      /<description[^>]*>([\s\S]*?)<\/description>/i,
      /<summary[^>]*>([\s\S]*?)<\/summary>/i,
      /<content(?::encoded)?[^>]*>([\s\S]*?)<\/content(?::encoded)?>/i,
    ])).slice(0, MAX_SUMMARY_LEN);

    return {
      title,
      link: extractLink(block),
      desc,
      pubDate: firstMatch(block, [
        /<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i,
        /<published[^>]*>([\s\S]*?)<\/published>/i,
        /<updated[^>]*>([\s\S]*?)<\/updated>/i,
        /<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i,
      ]),
      tags: extractCategories(block),
    };
  }).filter(Boolean);
}

function normalizeArticles(entries, feed) {
  return entries
    .slice(0, MAX_ITEMS_PER_FEED)
    .map(function(it) {
      return {
        id: Buffer.from(`${feed.sourceName}-${it.title}`).toString('base64').slice(0, 20),
        title: it.title,
        summary: it.desc,
        url: it.link,
        category: feed.category,
        source: feed.sourceName,
        time: it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString(),
        tags: it.tags,
      };
    });
}

function dedupeArticles(articles) {
  const seen = new Set();
  return articles.filter(function(article) {
    const key = article.title.slice(0, 30).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sortArticles(articles) {
  return articles.slice().sort(function(a, b) {
    return (new Date(b.time).getTime() || 0) - (new Date(a.time).getTime() || 0);
  });
}

function groupByCategory(articles) {
  const categories = {};
  CATEGORY_ORDER.forEach(function(category) {
    categories[category] = [];
  });
  articles.forEach(function(article) {
    if (!categories[article.category]) categories[article.category] = [];
    categories[article.category].push(article);
  });
  return categories;
}

function fetchURL(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client.get(url, { headers: { 'User-Agent': 'KnowledgeHub-RSS-Fetcher/1.0' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        resolve(fetchURL(res.headers.location));
        return;
      }

      if (res.statusCode && res.statusCode >= 400) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }

      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

async function fetchAllFeeds(fetchImpl) {
  const request = fetchImpl || fetchURL;
  const results = await Promise.allSettled(
    ACTIVE_FEEDS.map(async function(feed) {
      const xml = await request(feed.url);
      const articles = normalizeArticles(parseFeedEntries(xml), feed);
      return { feed: feed.sourceName, status: 'ok', articles };
    })
  );

  let allArticles = [];
  let successCount = 0;
  let failCount = 0;

  results.forEach(function(result) {
    if (result.status === 'fulfilled') {
      allArticles = allArticles.concat(result.value.articles);
      successCount += 1;
      return;
    }
    failCount += 1;
    console.warn(`  Warning: ${result.reason && result.reason.message ? result.reason.message : 'Unknown feed error'}`);
  });

  allArticles = sortArticles(dedupeArticles(allArticles));
  const categories = groupByCategory(allArticles);

  return {
    categories,
    catOrder: CATEGORY_ORDER.slice(),
    total: allArticles.length,
    successCount,
    failCount,
    articles: allArticles,
  };
}

function updateHTML(newsData) {
  const htmlPath = path.join(__dirname, 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf-8');
  const newsJson = JSON.stringify(newsData.articles, null, 2);
  const newsRegex = /("global_news"\s*:\s*)\[[\s\S]*?\](\s*[},])/;
  html = html.replace(newsRegex, `$1${newsJson}$2`);
  fs.writeFileSync(htmlPath, html, 'utf-8');
  console.log(`Updated index.html with ${newsData.articles.length} articles`);
}

async function main() {
  try {
    const result = await fetchAllFeeds();
    if (result.total > 0) {
      updateHTML(result);
      console.log(`Fetch complete: ${result.total} articles, ${result.successCount} feeds succeeded, ${result.failCount} feeds failed.`);
      return;
    }

    console.error('No articles fetched. Check feed URLs or network.');
    process.exit(1);
  } catch (err) {
    console.error('Fatal:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  FEEDS: ACTIVE_FEEDS,
  parseFeedEntries,
  normalizeArticles,
  dedupeArticles,
  sortArticles,
  groupByCategory,
  fetchAllFeeds,
};
