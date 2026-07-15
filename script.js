/* ===== DATA ===== */
var SITE_DATA = JSON.parse(document.getElementById('site-data').textContent);
var AI_TOOLS_DATA = JSON.parse(document.getElementById('ai-tools-data').textContent);

/* ===== CATEGORY SLUG MAP (URL slug → data category) ===== */
var CATEGORY_SLUG_MAP = {
  'tech': '科技',
  'world': '国际',
  'science': '科学',
  'business': '商业',
  'sports': '体育',
  'health': '健康',
  'AI': 'AI/智能体'
};

/* Reverse map: data category → URL-safe slug */
var CATEGORY_REVERSE_MAP = {
  '科技': 'tech',
  '国际': 'world',
  '科学': 'science',
  '商业': 'business',
  '体育': 'sports',
  '健康': 'health',
  'AI/智能体': 'AI'
};

/* ===== NEWS CATEGORY COLORS ===== */
var CAT_COLORS = {
  tech:         { bg: '#e8f5e9', text: '#2e7d32', label: '科技' },
  world:        { bg: '#e3f2fd', text: '#1565c0', label: '国际' },
  science:      { bg: '#f3e5f5', text: '#7b1fa2', label: '科学' },
  business:     { bg: '#fff3e0', text: '#e65100', label: '商业' },
  sports:       { bg: '#e0f7fa', text: '#00838f', label: '体育' },
  health:       { bg: '#fce4ec', text: '#c62828', label: '健康' },
  'AI/智能体':  { bg: '#ede7f6', text: '#4527a0', label: 'AI' },
  科技:          { bg: '#e8f5e9', text: '#2e7d32', label: '科技' },
  国际:          { bg: '#e3f2fd', text: '#1565c0', label: '国际' },
  科学:          { bg: '#f3e5f5', text: '#7b1fa2', label: '科学' },
  商业:          { bg: '#fff3e0', text: '#e65100', label: '商业' },
  体育:          { bg: '#e0f7fa', text: '#00838f', label: '体育' },
  健康:          { bg: '#fce4ec', text: '#c62828', label: '健康' },
  AI:            { bg: '#ede7f6', text: '#4527a0', label: 'AI' }
};

function catColor(cat) {
  return CAT_COLORS[cat] || { bg: '#f0f0f5', text: '#4a4a68', label: cat };
}

/* ===== ROUTER ===== */
var ROUTES = {
  home:         { pattern: /^#$/, handler: renderHome },
  category:     { pattern: /^#\/category\/(.+)$/, handler: renderCategoryPage },
  section:      { pattern: /^#(ai-tools|ai-skills|global-news|knowledge|deployments)$/, handler: renderSectionAnchor }
};

var currentRoute = null;

function parseRoute() {
  var hash = window.location.hash || '#';
  for (var key in ROUTES) {
    var m = hash.match(ROUTES[key].pattern);
    if (m) return { name: key, params: m.slice(1), handler: ROUTES[key].handler };
  }
  return { name: 'home', params: [], handler: renderHome };
}

function navigateTo(hashValue) {
  window.location.hash = hashValue;
}

function handleRouteChange() {
  var route = parseRoute();
  if (currentRoute && currentRoute.name === route.name &&
      JSON.stringify(currentRoute.params) === JSON.stringify(route.params)) {
    return;
  }
  currentRoute = route;
  route.handler.apply(null, route.params);
}

window.addEventListener('hashchange', handleRouteChange);

/* ===== NEWS DEDUPLICATION (per-category, no cross-category dedup) ===== */
function deduplicateNews(items) {
  /*
   * Deduplicate within each category only.
   * Uses item.title as the key — two articles with the exact same title
   * in the same category are considered duplicates.
   * Items without a title are kept (incomplete but not duplicate).
   */
  var result = [];
  var seenTitles = {};

  items.forEach(function(item) {
    var title = (item.title || '').trim();
    if (title && title in seenTitles) return;
    if (title) seenTitles[title] = true;
    result.push(item);
  });

  return result;
}

/* ===== RSS NEWS FEED CONFIGURATION ===== */
var RSS_FEEDS = {
  '科技':      'https://feeds.bbci.co.uk/news/technology/rss.xml',
  '国际':      'https://feeds.bbci.co.uk/news/world/rss.xml',
  '科学':      'https://news.google.com/rss/search?q=science&hl=en-US&gl=US&ceid=US:en',
  '商业':      'https://feeds.bbci.co.uk/news/business/rss.xml',
  '体育':      'https://feeds.bbci.co.uk/sport/rss.xml',
  '健康':      'https://feeds.bbci.co.uk/news/health/rss.xml',
  'AI/智能体': 'https://www.artificialintelligence-news.com/feed/'
};

var RSS2JSON_API = 'https://api.rss2json.com/v1/api.json?rss_url=';
var MAX_ITEMS_PER_CATEGORY = 8;
var NEWS_CACHE_TTL = 15 * 60 * 1000; // 15 minutes
var _newsCache = {}; // { category: { items: [...], timestamp: number } }

/* ===== TRANSLATION ===== */
var _translationCache = {}; // { text: 'translated text' }

function translateText(text) {
  if (!text) return Promise.resolve('');
  if (_translationCache[text]) return Promise.resolve(_translationCache[text]);

  // Try MyMemory free translation API (English → Chinese Simplified)
  var url = 'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(text.substring(0, 450)) + '&langpair=en|zh-CN';

  return fetch(url)
    .then(function(res) { return res.json(); })
    .then(function(data) {
      if (data.responseStatus === 200 && data.responseData?.translatedText) {
        var translated = data.responseData.translatedText.trim();
        _translationCache[text] = translated;
        return translated;
      }
      return text;
    })
    .catch(function() {
      return text;
    });
}

/* ===== SERIAL TRANSLATOR — avoids rate-limit failures ===== */
function translateBatch(items, fields) {
  /*
   * Translates `fields` array on each item, one at a time.
   * Serial execution prevents MyMemory API rate-limit from dropping translations.
   */
  var chain = Promise.resolve();
  items.forEach(function(item) {
    chain = chain.then(function() {
      var promises = fields.map(function(field) {
        return translateText(item[field] || '');
      });
      return Promise.all(promises).then(function(results) {
        fields.forEach(function(field, i) {
          if (results[i] && results[i] !== item[field]) {
            item[field] = results[i];
          }
        });
      });
    });
  });
  return chain;
}

/* ===== BATCH TRANSLATOR WITH PROGRESS — fast + reliable ===== */
function translateBatchWithProgress(items, fields, onProgress) {
  /*
   * Translates items in parallel batches of 3 to avoid rate-limit.
   * Calls onProgress(current, total, category) for UI feedback.
   */
  var batchSize = 3;
  var chains = [];
  for (var i = 0; i < items.length; i += batchSize) {
    var batch = items.slice(i, i + batchSize);
    var chain = Promise.resolve();
    batch.forEach(function(item) {
      chain = chain.then(function() {
        var promises = fields.map(function(field) {
          return translateText(item[field] || '');
        });
        return Promise.all(promises).then(function(results) {
          fields.forEach(function(field, fi) {
            if (results[fi] && results[fi] !== item[field]) {
              item[field] = results[fi];
            }
          });
        });
      });
    });
    chains.push(chain);
  }
  // Execute batches sequentially with progress updates
  var executed = 0;
  var total = items.length;
  var chain = Promise.resolve();
  chains.forEach(function(batchChain) {
    chain = chain.then(function() {
      return batchChain.then(function() {
        executed += batchSize;
        if (onProgress) onProgress(Math.min(executed, total), total);
      });
    });
  });
  return chain;
}

/* ===== RSS FETCHING ===== */
function cleanHtml(html) {
  if (!html) return '';
  var div = document.createElement('div');
  div.innerHTML = html;
  return div.textContent.replace(/\s+/g, ' ').substring(0, 200);
}

function formatDateRelative(dateStr) {
  if (!dateStr) return '';
  var date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;

  var now = new Date();
  var diffMs = now - date;
  var diffMin = Math.floor(Math.abs(diffMs) / 60000);
  var diffHour = Math.floor(Math.abs(diffMs) / 3600000);
  var diffDay = Math.floor(Math.abs(diffMs) / 86400000);

  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return diffMin + '分钟前';
  if (diffHour < 24) return diffHour + '小时前';
  if (diffDay < 7) return diffDay + '天前';
  return date.toISOString().split('T')[0];
}

function fetchRssFeed(category) {
  var feedUrl = RSS_FEEDS[category];
  if (!feedUrl) return Promise.resolve([]);

  // Always fetch fresh news — no caching

  // Removed `count` param — rss2json requires API key for it (422 error otherwise)
  var apiUrl = RSS2JSON_API + encodeURIComponent(feedUrl);

  return fetch(apiUrl)
    .then(function(res) { return res.json(); })
    .then(function(data) {
      if (data.status !== 'ok' || !data.items || data.items.length === 0) {
        throw new Error('rss2json returned empty or invalid response for ' + category);
      }

      var items = data.items.slice(0, MAX_ITEMS_PER_CATEGORY).map(function(item, index) {
        return {
          id: 'rss-' + category.replace(/\//g, '-').replace(/[^a-zA-Z一-鿿\u{9000}-\u{afff}]/gu, '') + '-' + index,
          category: category,
          title: cleanHtml(item.title),
          summary: cleanHtml(item.description || ''),
          rawTitle: cleanHtml(item.title),
          rawSummary: cleanHtml(item.description || ''),
          source: data.feed.title || item.author || extractDomain(feedUrl),
          pubDate: item.pubDate,
          time: formatDateRelative(item.pubDate),
          tags: extractTags(item.categories || []),
          url: item.link
        };
      });

      // Filter out stale news (older than 60 days)
      var now = Date.now();
      var sixtyDays = 60 * 24 * 60 * 60 * 1000;
      items = items.filter(function(item) {
        if (!item.pubDate) return false;
        var pubTime = new Date(item.pubDate).getTime();
        if (isNaN(pubTime)) return false;
        return (now - pubTime) <= sixtyDays;
      });

      if (items.length === 0) {
        throw new Error('No recent news for ' + category + ' (all older than 60 days or invalid)');
      }

      // Translate titles and summaries to Chinese (batch parallel for speed)
      return translateBatchWithProgress(items, ['title', 'summary']).then(function() {
        return items;
      });
    })
    .catch(function(err) {
      console.warn('Failed to fetch RSS for ' + category + ':', err.message);
      return [];
    });
}

function extractDomain(url) {
  try {
    var u = new URL(url);
    return u.hostname.replace('www.', '');
  } catch(e) { return 'News'; }
}

function extractTags(categories) {
  if (!categories || categories.length === 0) return [];
  return categories.slice(0, 3);
}

/* ===== LOAD ALL NEWS ===== */
function loadAllNews() {
  return loadAllNewsWithProgress(null);
}

function loadAllNewsWithProgress(onProgress) {
  var categories = Object.keys(RSS_FEEDS);
  var totalCats = categories.length;

  var promises = categories.map(function(cat, catIndex) {
    return fetchRssFeed(cat).then(function(items) {
      if (onProgress) onProgress('正在翻译新闻 (' + (catIndex + 1) + '/' + totalCats + ')...');
      return items.map(function(item) {
        item.category = cat;
        return item;
      });
    });
  });

  return Promise.all(promises).then(function(results) {
    var allNews = results.flat();
    return deduplicateNews(allNews);
  });
}

/* ===== CLEAR NEWS CACHE ===== */
function clearNewsCache() {
  _newsCache = {};
}

/* ===== REFRESH ALL NEWS ===== */
function refreshAllNews() {
  clearNewsCache();
  var btn = document.getElementById('refresh-news-btn');
  if (btn) {
    btn.textContent = '↻ 刷新中...';
    btn.disabled = true;
  }
  loadAllNews().then(function(allNews) {
    if (btn) {
      btn.innerHTML = '&#x21bb; 刷新新闻';
      btn.disabled = false;
    }
    // Re-render current view if on a category page
    var route = parseRoute();
    if (route && route.handler === renderCategoryPage) {
      renderCategoryPage(route.params[0]);
    }
  });
}

/* ===== ROUTE HANDLERS ===== */

function renderHome() {
  /* Show all sections */
  document.querySelectorAll('.section').forEach(function(s) { s.style.display = ''; });

  renderAiTools();
  renderAiSkills();
  renderKnowledgeBase();
  renderDeployments();

  /* Global News section: show filters only, NO news cards */
  var filtersEl = document.getElementById('news-category-filters');
  if (filtersEl) renderNewsFilters('全部');

  /* Hide news grid and breadcrumb on home */
  var grid = document.getElementById('grid-global_news');
  if (grid) {
    grid.style.display = 'none';
    grid.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128274;</div><p>点击分类标签加载新闻</p></div>';
  }
  var breadcrumb = document.getElementById('news-breadcrumb');
  if (breadcrumb) breadcrumb.style.display = 'none';
  var desc = document.getElementById('news-section-desc');
  if (desc) desc.textContent = '点击下方分类标签，进入对应新闻页面浏览。数据来源：实时 RSS 订阅。';
}

function renderCategoryPage(slug) {
  /* Hide all sections */
  document.querySelectorAll('.section').forEach(function(s) { s.style.display = 'none'; });

  /* Show only global-news */
  var section = document.getElementById('global-news');
  if (section) {
    section.style.display = '';
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* Map slug to data category */
  var decodedSlug = slug;
  try { decodedSlug = decodeURIComponent(slug); } catch(e) {}
  var dataCat = decodedSlug === 'all' ? null : (CATEGORY_SLUG_MAP[decodedSlug] || decodedSlug);

  /* Show loading state */
  var breadcrumb = document.getElementById('news-breadcrumb');
  var bcLabel = document.getElementById('breadcrumb-current');
  var grid = document.getElementById('grid-global_news');
  var desc = document.getElementById('news-section-desc');

  if (breadcrumb) breadcrumb.style.display = 'flex';
  if (bcLabel) bcLabel.textContent = dataCat ? catColor(dataCat).label : '全部';
  if (grid) { grid.style.display = ''; }
  if (desc) desc.textContent = '正在加载新闻...';
  if (grid) grid.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128268;</div><p>加载中...</p></div>';

  /* Fetch real news from RSS feeds */
  loadAllNewsWithProgress(function(progressText) {
    if (desc) desc.textContent = progressText;
  }).then(function(allNews) {
    var filtered = slug === 'all' ? allNews : allNews.filter(function(n) { return n.category === dataCat; });

    if (filtered.length === 0) {
      grid.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128270;</div><p>暂无新闻，请稍后再试</p></div>';
      if (desc) desc.textContent = '暂无新闻数据。';
      return;
    }

    renderNewsCards('grid-global_news', filtered, { showSource: true });
    renderNewsFilters(slug === 'all' ? '全部' : (dataCat ? catColor(dataCat).label : slug));
    if (desc) {
      desc.textContent = dataCat
        ? '正在浏览「' + catColor(dataCat).label + '」分类下的新闻，数据来源：实时 RSS 订阅。'
        : '正在浏览全部新闻，数据来源：实时 RSS 订阅。';
    }
  });
}

function renderSectionAnchor(sectionId) {
  document.querySelectorAll('.section').forEach(function(s) { s.style.display = ''; });
  var el = document.getElementById(sectionId);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ===== NEWS CARD COMPONENT ===== */
function renderNewsCards(containerId, items, options) {
  options = options || {};
  var container = document.getElementById(containerId);
  if (!container) return;

  /* Sort by time descending (newest first) */
  var sorted = items.slice().sort(function(a, b) {
    return parseTime(b.time) - parseTime(a.time);
  });

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128269;</div><p>暂无新闻</p></div>';
    return;
  }

  container.innerHTML = sorted.map(function(item, i) {
    var cc = catColor(item.category);
    var tagsHtml = (item.tags || []).slice(0, 3).map(function(t) {
      return '<span class="news-tag">' + t + '</span>';
    }).join('');
    var timeStr = item.time || '';
    var sourceHtml = (options.showSource && item.source)
      ? '<span class="news-source">' + item.source + '</span>' : '';
    return '<div class="news-card" data-id="' + item.id + '" style="animation-delay:' + (i * 0.03) + 's">' +
      '<div class="news-header">' +
        '<span class="news-category-badge" style="background:' + cc.bg + ';color:' + cc.text + '">' + cc.label + '</span>' +
        sourceHtml +
      '</div>' +
      '<h3 class="news-title">' + item.title + '</h3>' +
      '<p class="news-summary">' + item.summary + '</p>' +
      '<div class="news-tags">' + tagsHtml + '</div>' +
      '<span class="news-time">' + timeStr + '</span>' +
    '</div>';
  }).join('');

  /* Attach click listeners */
  container.querySelectorAll('.news-card').forEach(function(card) {
    card.addEventListener('click', function() {
      var itemId = card.getAttribute('data-id');
      var item = sorted.find(function(s) { return s.id === itemId; });
      if (!item) return;
      var tags = (item.tags || []).map(function(t) {
        return '<span class="modal-tag">' + t + '</span>';
      }).join('');
      var sourceHtml = item.source ? '<p><strong>来源:</strong> ' + item.source + '</p>' : '';
      var urlHtml = item.url ? '<p><a href="' + item.url + '" target="_blank" rel="noopener">原文链接 &rarr;</a></p>' : '';
      var contentHtml = item.full_content ? '<hr>' + mdToHtml(item.full_content) : '';
      openModal('资讯', item.title,
        sourceHtml + urlHtml + contentHtml,
        tags.split('<span class="modal-tag">').slice(1).map(function(t) { return '</span>' + t; })
      );
    });
  });
}

/* ===== TIME PARSING ===== */
function parseTime(timeStr) {
  if (!timeStr) return 0;
  var d = new Date(timeStr);
  if (!isNaN(d.getTime())) return d.getTime();
  var now = Date.now();
  if (timeStr.indexOf('分钟前') !== -1) {
    var m = parseInt(timeStr);
    return isNaN(m) ? now : now - m * 60000;
  }
  if (timeStr.indexOf('小时前') !== -1) {
    var h = parseInt(timeStr);
    return isNaN(h) ? now : now - h * 3600000;
  }
  if (timeStr.indexOf('天前') !== -1) {
    var dy = parseInt(timeStr);
    return isNaN(dy) ? now : now - dy * 86400000;
  }
  return 0;
}

/* ===== NEWS FILTER BUTTONS (now links) ===== */
function renderNewsFilters(activeCat) {
  var container = document.getElementById('news-category-filters');
  if (!container) return;
  var cats = ['全部', '科技', '国际', '科学', '商业', '体育', '健康', 'AI'];

  container.innerHTML = cats.map(function(cat) {
    var slug = cat === '全部' ? 'all' : (CATEGORY_REVERSE_MAP[cat] || cat);
    var isActive = (activeCat === cat) || (activeCat === '全部' && cat === '全部');
    return '<a href="#/category/' + slug + '" class="news-filter-btn' + (isActive ? ' active' : '') + '">' + cat + '</a>';
  }).join('');
}

/* ===== RENDER AI TOOLS ===== */
function renderAiTools() {
  var grid = document.getElementById('grid-ai_tools');
  if (!grid) return;
  var items = AI_TOOLS_DATA.ai_tools || [];
  grid.innerHTML = items.map(function(item, i) {
    return '<div class="card" data-index="' + i + '" style="animation-delay:' + (i * 0.06) + 's">' +
      '<div class="card-banner" style="background:' + item.gradient + '"></div>' +
      '<div class="card-body">' +
        '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '15">' + item.label + '</span>' +
        '<h3 class="card-title">' + item.title + '</h3>' +
        '<p class="card-desc">' + item.desc + '</p>' +
      '</div></div>';
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function() {
      var idx = parseInt(card.getAttribute('data-index'));
      var item = items[idx];
      openModal('AI 工具', item.title, item.content, [item.label]);
    });
  });
}

/* ===== RENDER AI SKILLS ===== */
function renderAiSkills() {
  var grid = document.getElementById('grid-ai_skills');
  if (!grid) return;
  var items = SITE_DATA.ai_skills || [];
  grid.innerHTML = items.map(function(item, i) {
    var tagsHtml = (item.tags || []).map(function(t) {
      return '<span class="card-tag">' + t + '</span>';
    }).join('');
    return '<div class="card" data-index="' + i + '" style="animation-delay:' + (i * 0.06) + 's">' +
      '<div class="card-banner" style="background:' + (item.gradient || 'linear-gradient(135deg,' + item.label_color + ',#ccc)') + '"></div>' +
      '<div class="card-body">' +
        '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '15">' + item.label + '</span>' +
        '<h3 class="card-title">' + item.title + '</h3>' +
        '<p class="card-desc">' + item.desc + '</p>' +
        '<div class="card-tags">' + tagsHtml + '</div>' +
      '</div></div>';
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function() {
      var idx = parseInt(card.getAttribute('data-index'));
      var item = items[idx];
      openModal('AI 技能', item.title, item.content, (item.tags || []).concat([item.label]));
    });
  });
}

/* ===== RENDER KNOWLEDGE BASE ===== */
function renderKnowledgeBase() {
  var grid = document.getElementById('grid-knowledge_base');
  if (!grid) return;
  var items = SITE_DATA.knowledge_base || [];
  grid.innerHTML = items.map(function(item, i) {
    return '<div class="card" data-index="' + i + '" style="animation-delay:' + (i * 0.06) + 's">' +
      '<div class="card-banner" style="background:' + item.gradient + '"></div>' +
      '<div class="card-body">' +
        '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '15">' + item.label + '</span>' +
        '<h3 class="card-title">' + item.title + '</h3>' +
        '<p class="card-desc">' + item.desc + '</p>' +
      '</div></div>';
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function() {
      var idx = parseInt(card.getAttribute('data-index'));
      var item = items[idx];
      openModal('知识库', item.title, item.content, [item.label]);
    });
  });
}

/* ===== RENDER DEPLOYMENTS ===== */
function renderDeployments() {
  var grid = document.getElementById('grid-deployments');
  if (!grid) return;
  var items = SITE_DATA.deployments || [];
  grid.innerHTML = items.map(function(item, i) {
    var linkHtml = item.url
      ? '<a href="' + item.url + '" target="_blank" rel="noopener" class="card-link">访问项目 &rarr;</a>'
      : '';
    return '<div class="card" data-url="' + (item.url || '') + '" style="animation-delay:' + (i * 0.06) + 's">' +
      '<div class="card-banner" style="background:' + item.gradient + '"></div>' +
      '<div class="card-body">' +
        '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '15">' + item.label + '</span>' +
        '<h3 class="card-title">' + item.title + '</h3>' +
        '<p class="card-desc">' + item.desc + '</p>' +
        '<div style="margin-top:14px">' + linkHtml + '</div>' +
      '</div></div>';
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function(e) {
      var url = card.getAttribute('data-url');
      if (url && !e.target.closest('.card-link')) {
        window.open(url, '_blank');
      } else if (url && e.target.closest('.card-link')) {
        /* let the <a> handle it */
      } else {
        var idx = Array.prototype.indexOf.call(grid.children, card);
        var item = items[idx];
        if (item && item.content) {
          openModal('部署项目', item.title, item.content, [item.label]);
        }
      }
    });
  });
}

/* ===== SIMPLE MARKDOWN → HTML ===== */
function mdToHtml(md) {
  if (!md) return '';
  var html = md
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/^\- (.+)$/gm, '<li>$1</li>')
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    .replace(/^---$/gm, '<hr>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');
  html = html.replace(/(<li>.*?<\/li>(?:<br>)?)+/g, function(match) {
    return '<ul>' + match.replace(/<br>/g, '') + '</ul>';
  });
  return '<p>' + html + '</p>';
}

/* ===== MODAL ===== */
function openModal(label, title, bodyContent, tags) {
  var overlay = document.getElementById('modalOverlay');
  document.getElementById('modalLabel').textContent = typeof label === 'string' ? label : '';
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = typeof bodyContent === 'string' ? bodyContent : bodyContent.join('');
  var tagsEl = document.getElementById('modalTags');
  tagsEl.innerHTML = '';
  if (tags && tags.length > 0) {
    tags.forEach(function(t) {
      var span = document.createElement('span');
      span.className = 'modal-tag';
      span.textContent = t;
      tagsEl.appendChild(span);
    });
  }
  overlay.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('active');
  document.body.style.overflow = '';
}

document.getElementById('modalOverlay').addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') closeModal();
});

/* ===== ADD GUIDE MODAL ===== */
function showAddGuide() {
  openModal('指南', '如何添加新内容',
    '<p>编辑 <code>index.html</code> 文件中的 <code>&lt;script id="site-data"&gt;</code> 部分。</p>' +
    '<h2>添加 AI 工具 / 知识库 / 部署项目</h2>' +
    '<pre style="background:#f0f0f5;padding:12px;border-radius:6px;font-size:13px;overflow-x:auto;">{\n  "id": "my-item",\n  "label": "标签",\n  "label_color": "#6c5ce7",\n  "title": "标题",\n  "desc": "简短描述",\n  "gradient": "linear-gradient(135deg, #6c5ce7, #a29bfe)",\n  "content": "详细内容 (支持 Markdown)"\n}</pre>' +
    '<h2>添加 AI 技能</h2>' +
    '<pre style="background:#f0f0f5;padding:12px;border-radius:6px;font-size:13px;overflow-x:auto;">{\n  "id": "my-skill",\n  "label": "技能名",\n  "label_color": "#6c5ce7",\n  "title": "显示标题",\n  "desc": "描述",\n  "tags": ["标签1", "标签2"],\n  "content": "详细内容"\n}</pre>',
    []
  );
}

/* ===== THEME TOGGLE ===== */
function initThemeToggle() {
  var toggle = document.getElementById('themeToggle');
  if (!toggle) return;

  /* Check saved preference or system preference */
  var saved = localStorage.getItem('kh-theme');
  var isDark = false;

  if (saved === 'dark') {
    isDark = true;
  } else if (saved === 'light') {
    isDark = false;
  } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    isDark = true;
  }

  /* Apply dark background layers to body */
  if (isDark) {
    document.body.classList.add('dark-bg');
    toggle.innerHTML = '&#x2600;&#xFE0F;'; /* sun */
  } else {
    document.body.classList.remove('dark-bg');
    toggle.innerHTML = '&#x1F319;'; /* moon */
  }

  toggle.addEventListener('click', function() {
    var currentlyDark = document.body.classList.contains('dark-bg');
    if (currentlyDark) {
      document.body.classList.remove('dark-bg');
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('kh-theme', 'light');
      toggle.innerHTML = '&#x1F319;';
    } else {
      document.body.classList.add('dark-bg');
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('kh-theme', 'dark');
      toggle.innerHTML = '&#x2600;&#xFE0F;';
    }
  });
}

/* ===== SCROLL REVEAL (IntersectionObserver) ===== */
function initScrollReveal() {
  if (!('IntersectionObserver' in window)) return;

  var revealElements = document.querySelectorAll('.card, .section-inner > .section-title, .section-inner > .section-desc, .hero');

  var observer = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -40px 0px'
  });

  /* Add reveal class to cards and sections */
  document.querySelectorAll('.card').forEach(function(card) {
    card.classList.add('reveal');
    observer.observe(card);
  });

  document.querySelectorAll('.section').forEach(function(section) {
    section.classList.add('reveal');
    observer.observe(section);
  });
}

/* ===== MOBILE NAV TOGGLE ===== */
function initNavToggle() {
  var toggle = document.querySelector('.nav-toggle');
  var links = document.querySelector('.nav-links');
  if (toggle && links) {
    toggle.addEventListener('click', function() {
      links.classList.toggle('open');
    });
    links.querySelectorAll('a').forEach(function(a) {
      a.addEventListener('click', function() {
        links.classList.remove('open');
      });
    });
  }
}

/* ===== INIT ===== */
function init() {
  initNavToggle();
  initThemeToggle();
  initScrollReveal();
  handleRouteChange();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
