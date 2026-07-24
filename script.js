/* ===== DATA ===== */
var SITE_DATA = JSON.parse(document.getElementById('site-data').textContent);
var AI_TOOLS_DATA = JSON.parse(document.getElementById('ai-tools-data').textContent);

/* ===== RSS WORKER API URL ── edit this to your deployed worker URL ── */
var RSS_WORKER_URL = 'https://knowledge-hub-rss.fjony5754.workers.dev';

/* ===== CATEGORY CONFIG FOR NEWS ── */
var NEWS_CATEGORIES = ['全部', 'AI', '科技', '财经', '股票/投资', '编程'];

/* ===== NEWS CATEGORY COLORS (dark tech chips) ===== */
var CAT_COLORS = {
  tech:         { bg: 'rgba(45,212,191,0.12)', text: '#5eead4', label: '科技' },
  world:        { bg: 'rgba(56,189,248,0.12)', text: '#7dd3fc', label: '国际' },
  science:      { bg: 'rgba(167,139,250,0.14)', text: '#c4b5fd', label: '科学' },
  business:     { bg: 'rgba(251,191,36,0.12)', text: '#fcd34d', label: '商业' },
  sports:       { bg: 'rgba(45,212,191,0.12)', text: '#5eead4', label: '体育' },
  health:       { bg: 'rgba(248,113,113,0.12)', text: '#fca5a5', label: '健康' },
  'AI/智能体':  { bg: 'rgba(129,140,248,0.14)', text: '#a5b4fc', label: 'AI' },
  科技:          { bg: 'rgba(45,212,191,0.12)', text: '#5eead4', label: '科技' },
  国际:          { bg: 'rgba(56,189,248,0.12)', text: '#7dd3fc', label: '国际' },
  科学:         { bg: 'rgba(167,139,250,0.14)', text: '#c4b5fd', label: '科学' },
  商业:         { bg: 'rgba(251,191,36,0.12)', text: '#fcd34d', label: '商业' },
  体育:         { bg: 'rgba(45,212,191,0.12)', text: '#5eead4', label: '体育' },
  健康:         { bg: 'rgba(248,113,113,0.12)', text: '#fca5a5', label: '健康' },
  AI:            { bg: 'rgba(129,140,248,0.14)', text: '#a5b4fc', label: 'AI' }
};

/* Merge news-specific colors */
var NEWS_CAT_COLORS = {
  'AI':          { bg: 'rgba(129,140,248,0.14)', text: '#a5b4fc', label: 'AI' },
  '科技':         { bg: 'rgba(45,212,191,0.12)', text: '#5eead4', label: '科技' },
  '财经':         { bg: 'rgba(251,191,36,0.12)', text: '#fcd34d', label: '财经' },
  '股票/投资':    { bg: 'rgba(56,189,248,0.12)', text: '#7dd3fc', label: '股票/投资' },
  '编程':         { bg: 'rgba(248,113,113,0.12)', text: '#fca5a5', label: '编程' },
};
for (var k in NEWS_CAT_COLORS) {
  CAT_COLORS[k] = NEWS_CAT_COLORS[k];
}

function catColor(cat) {
  return CAT_COLORS[cat] || { bg: 'rgba(255,255,255,0.06)', text: '#a8a8bc', label: cat };
}

function buildCardShell(bannerStyle, bodyHtml, delay, attrs) {
  attrs = attrs || '';
  return '<div class="card" ' + attrs + ' style="animation-delay:' + delay + 's">' +
    '<div class="card-banner" style="background:' + bannerStyle + '"></div>' +
    '<div class="card-inner"><div class="card-body">' + bodyHtml + '</div></div></div>';
}

/* ===== LOAD NEWS FROM RSS WORKER ── */
var CACHED_NEWS = null;
var CACHED_META = null;
var NEWS_LOAD_PROMISE = null;

function filterNewsByCategory(news, category) {
  if (!category || category === '全部') return news.slice();
  return news.filter(function(item) {
    return item.category === category;
  });
}

function loadNews(category) {
  if (CACHED_NEWS) {
    return Promise.resolve(filterNewsByCategory(CACHED_NEWS, category));
  }

  if (NEWS_LOAD_PROMISE) {
    return NEWS_LOAD_PROMISE.then(function(news) {
      return filterNewsByCategory(news, category);
    });
  }

  NEWS_LOAD_PROMISE = fetch(RSS_WORKER_URL + '/api/news')
    .then(function(r) {
      if (!r.ok) {
        throw new Error('HTTP ' + r.status);
      }
      return r.json();
    })
    .then(function(data) {
      CACHED_NEWS = data.articles || [];
      CACHED_META = data.metadata || {};
      NEWS_LOAD_PROMISE = null;
      return CACHED_NEWS;
    })
    .catch(function(err) {
      console.warn('Failed to load news from worker:', err.message);
      NEWS_LOAD_PROMISE = null;
      CACHED_NEWS = SITE_DATA.global_news || [];
      CACHED_META = { error: 'Using cached data' };
      return CACHED_NEWS;
    });

  return NEWS_LOAD_PROMISE.then(function(news) {
    return filterNewsByCategory(news, category);
  });
}

function forceRefresh() {
  NEWS_LOAD_PROMISE = null;
  CACHED_NEWS = null;
  return fetch(RSS_WORKER_URL + '/api/refresh')
    .then(function(r) {
      if (!r.ok) {
        throw new Error('HTTP ' + r.status);
      }
      return r.json();
    })
    .then(function(data) {
      CACHED_META = (data && data.metadata) || data || {};
      return loadNews('全部');
    });
}

function getNewsMetadata() {
  return CACHED_META;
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

/* ===== ROUTE HANDLERS ===== */

function renderHome() {
  document.querySelectorAll('.section').forEach(function(s) { s.style.display = ''; });

  renderAiTools();
  renderAiSkills();
  renderKnowledgeBase();
  renderDeployments();

  renderNewsFilters('全部');

  var grid = document.getElementById('grid-global_news');
  if (grid) grid.style.display = 'none';
  var breadcrumb = document.getElementById('news-breadcrumb');
  if (breadcrumb) breadcrumb.style.display = 'none';
  var desc = document.getElementById('news-section-desc');
  if (desc) desc.textContent = '点击下方分类标签，进入对应新闻页面浏览。';
}

function renderCategoryPage(slug) {
  document.querySelectorAll('.section').forEach(function(s) { s.style.display = 'none'; });

  var section = document.getElementById('global-news');
  if (section) {
    section.style.display = '';
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  var catLabel = slug === 'all' ? '全部' : decodeURIComponent(slug);
  var grid = document.getElementById('grid-global_news');
  var breadcrumb = document.getElementById('news-breadcrumb');
  var bcLabel = document.getElementById('breadcrumb-current');
  var desc = document.getElementById('news-section-desc');

  if (breadcrumb) breadcrumb.style.display = 'flex';
  if (bcLabel) bcLabel.textContent = catLabel;
  if (grid) {
    grid.style.display = '';
    grid.innerHTML = '<div class="empty-state"><div class="empty-icon">&#128229;</div><p>加载中...</p></div>';
  }
  if (desc) {
    desc.textContent = catLabel === '全部'
      ? '正在浏览全部新闻。'
      : '正在浏览「' + catLabel + '」分类下的新闻。';
  }

  renderNewsFilters(catLabel);

  loadNews(catLabel).then(function(news) {
    renderNewsCards('grid-global_news', news, { showSource: true });
    if (desc) {
      desc.textContent = catLabel === '全部'
        ? '共 ' + news.length + ' 条新闻。'
        : '「' + catLabel + '」分类下共 ' + news.length + ' 条新闻。';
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
      return '<span class="news-tag">' + escapeHtml(t) + '</span>';
    }).join('');
    var timeStr = formatNewsTime(item.time || '');
    var sourceHtml = (options.showSource && item.source)
      ? '<span class="news-source">' + escapeHtml(item.source) + '</span>' : '';
    return '<div class="news-card" data-id="' + escapeHtml(item.id) + '" style="animation-delay:' + (i * 0.03) + 's">' +
      '<div class="news-header">' +
        '<span class="news-category-badge" style="background:' + cc.bg + ';color:' + cc.text + '">' + escapeHtml(cc.label) + '</span>' +
        sourceHtml +
      '</div>' +
      '<h3 class="news-title">' + escapeHtml(item.title) + '</h3>' +
      '<p class="news-summary">' + escapeHtml(item.summary || '') + '</p>' +
      '<div class="news-tags">' + tagsHtml + '</div>' +
      '<span class="news-time">' + escapeHtml(timeStr) + '</span>' +
    '</div>';
  }).join('');

  container.querySelectorAll('.news-card').forEach(function(card) {
    card.addEventListener('click', function() {
      var itemId = card.getAttribute('data-id');
      var item = sorted.find(function(s) { return s.id === itemId; });
      if (!item) return;
      var sourceHtml = item.source ? '<p><strong>来源:</strong> ' + escapeHtml(item.source) + '</p>' : '';
      var urlHtml = item.url ? '<p><a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener">原文链接 &rarr;</a></p>' : '';
      var contentHtml = item.full_content ? '<hr>' + mdToHtml(item.full_content) : '';
      openModal('资讯', item.title, sourceHtml + urlHtml + contentHtml, item.tags || []);
    });
  });
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNewsTime(timeStr) {
  if (!timeStr) return '';
  var d = new Date(timeStr);
  if (isNaN(d.getTime())) return timeStr;
  var now = Date.now();
  var diff = now - d.getTime();
  if (diff < 0) return d.toLocaleString();
  if (diff < 3600000) return Math.max(1, Math.floor(diff / 60000)) + '分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
  if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';
  return d.toLocaleDateString();
}

/* ===== TIME PARSING ===== */
function parseTime(timeStr) {
  if (!timeStr) return 0;
  var d = new Date(timeStr);
  if (!isNaN(d.getTime())) return d.getTime();
  var now = Date.now();
  if (timeStr.indexOf('分钟前') !== -1) {
    var m = parseInt(timeStr, 10);
    return isNaN(m) ? now : now - m * 60000;
  }
  if (timeStr.indexOf('小时前') !== -1) {
    var h = parseInt(timeStr, 10);
    return isNaN(h) ? now : now - h * 3600000;
  }
  if (timeStr.indexOf('天前') !== -1) {
    var dy = parseInt(timeStr, 10);
    return isNaN(dy) ? now : now - dy * 86400000;
  }
  return 0;
}

/* ===== NEWS FILTER BUTTONS (now links) ===== */
function renderNewsFilters(activeCat) {
  var container = document.getElementById('news-category-filters');
  if (!container) return;
  var cats = NEWS_CATEGORIES;

  container.innerHTML = cats.map(function(cat) {
    var slug = cat === '全部' ? 'all' : encodeURIComponent(cat);
    var isActive = activeCat === cat;
    return '<a href="#/category/' + slug + '" class="news-filter-btn' + (isActive ? ' active' : '') + '">' + cat + '</a>';
  }).join('');
}

/* ===== RENDER AI TOOLS ===== */
function renderAiTools() {
  var grid = document.getElementById('grid-ai_tools');
  if (!grid) return;
  var items = AI_TOOLS_DATA.ai_tools || [];
  grid.innerHTML = items.map(function(item, i) {
    var body =
      '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '22">' + item.label + '</span>' +
      '<h3 class="card-title">' + item.title + '</h3>' +
      '<p class="card-desc">' + item.desc + '</p>';
    return buildCardShell(item.gradient, body, i * 0.06, 'data-index="' + i + '"');
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function() {
      var idx = parseInt(card.getAttribute('data-index'), 10);
      var item = items[idx];
      openModal('AI 工具', item.title, mdToHtml(item.content || ''), [item.label]);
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
    var body =
      '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '22">' + item.label + '</span>' +
      '<h3 class="card-title">' + item.title + '</h3>' +
      '<p class="card-desc">' + item.desc + '</p>' +
      '<div class="card-tags">' + tagsHtml + '</div>';
    var banner = item.gradient || ('linear-gradient(135deg,' + item.label_color + ',#134e4a)');
    return buildCardShell(banner, body, i * 0.06, 'data-index="' + i + '"');
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function() {
      var idx = parseInt(card.getAttribute('data-index'), 10);
      var item = items[idx];
      openModal('AI 技能', item.title, mdToHtml(item.content || ''), (item.tags || []).concat([item.label]));
    });
  });
}

/* ===== RENDER KNOWLEDGE BASE ===== */
function renderKnowledgeBase() {
  var grid = document.getElementById('grid-knowledge_base');
  if (!grid) return;
  var items = SITE_DATA.knowledge_base || [];
  grid.innerHTML = items.map(function(item, i) {
    var body =
      '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '22">' + item.label + '</span>' +
      '<h3 class="card-title">' + item.title + '</h3>' +
      '<p class="card-desc">' + item.desc + '</p>';
    return buildCardShell(item.gradient, body, i * 0.06, 'data-index="' + i + '"');
  }).join('');

  grid.querySelectorAll('.card').forEach(function(card) {
    card.addEventListener('click', function() {
      var idx = parseInt(card.getAttribute('data-index'), 10);
      var item = items[idx];
      openModal('知识库', item.title, mdToHtml(item.content || ''), [item.label]);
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
    var body =
      '<span class="card-label" style="color:' + item.label_color + ';background:' + item.label_color + '22">' + item.label + '</span>' +
      '<h3 class="card-title">' + item.title + '</h3>' +
      '<p class="card-desc">' + item.desc + '</p>' +
      '<div style="margin-top:10px">' + linkHtml + '</div>';
    return buildCardShell(item.gradient, body, i * 0.06, 'data-url="' + (item.url || '') + '"');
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
          openModal('部署项目', item.title, mdToHtml(item.content || ''), [item.label]);
        }
      }
    });
  });
}

/* ===== SIMPLE MARKDOWN → HTML ===== */
function mdToHtml(md) {
  if (!md) return '';
  var codeBlocks = [];
  var html = String(md)
    .replace(/```[\w-]*\n?([\s\S]*?)```/g, function(_, code) {
      codeBlocks.push(code.replace(/^\n+|\n+$/g, ''));
      return '%%CODEBLOCK' + (codeBlocks.length - 1) + '%%';
    })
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
  html = '<p>' + html + '</p>';
  codeBlocks.forEach(function(code, i) {
    var safe = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(
      '%%CODEBLOCK' + i + '%%',
      '</p><pre style="background:#08080c;padding:12px;border-radius:8px;font-size:13px;overflow-x:auto;line-height:1.5"><code>' + safe + '</code></pre><p>'
    );
  });
  return html.replace(/<p>\s*<\/p>/g, '');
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

/* ===== GATE / INTRO (canvas neural mesh) ===== */
var GATE_SESSION_KEY = 'kh_gate_entered_v1';
var gateEntered = false;
var gateRaf = 0;

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function initGateCanvas() {
  var canvas = document.getElementById('gate-canvas');
  if (!canvas) return null;
  var ctx = canvas.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var nodes = [];
  var mouse = { x: -9999, y: -9999, active: false };
  var w = 0, h = 0;
  var reduce = prefersReducedMotion();

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var count = Math.floor((w * h) / 14000);
    count = Math.max(36, Math.min(count, reduce ? 48 : 110));
    nodes = [];
    for (var i = 0; i < count; i++) {
      nodes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * (reduce ? 0.15 : 0.35),
        vy: (Math.random() - 0.5) * (reduce ? 0.15 : 0.35),
        r: Math.random() * 1.6 + 0.6
      });
    }
  }

  function onMove(e) {
    var t = e.touches ? e.touches[0] : e;
    mouse.x = t.clientX;
    mouse.y = t.clientY;
    mouse.active = true;
  }
  function onLeave() {
    mouse.active = false;
    mouse.x = -9999;
    mouse.y = -9999;
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('touchmove', onMove, { passive: true });
  window.addEventListener('mouseleave', onLeave);
  resize();

  var linkDist = reduce ? 90 : 130;
  var mouseDist = reduce ? 120 : 180;

  function frame() {
    if (gateEntered) return;
    ctx.clearRect(0, 0, w, h);

    // soft radial glow under cursor / center
    var gx = mouse.active ? mouse.x : w * 0.5;
    var gy = mouse.active ? mouse.y : h * 0.42;
    var g = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.45);
    g.addColorStop(0, 'rgba(45, 212, 191, 0.07)');
    g.addColorStop(0.35, 'rgba(56, 189, 248, 0.04)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      n.x += n.vx;
      n.y += n.vy;
      if (n.x < 0 || n.x > w) n.vx *= -1;
      if (n.y < 0 || n.y > h) n.vy *= -1;

      if (mouse.active) {
        var mdx = n.x - mouse.x;
        var mdy = n.y - mouse.y;
        var md = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
        if (md < mouseDist) {
          n.vx += (mdx / md) * 0.02;
          n.vy += (mdy / md) * 0.02;
        }
      }

      var sp = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
      if (sp > 0.9) {
        n.vx *= 0.96;
        n.vy *= 0.96;
      }
    }

    for (var a = 0; a < nodes.length; a++) {
      for (var b = a + 1; b < nodes.length; b++) {
        var dx = nodes[a].x - nodes[b].x;
        var dy = nodes[a].y - nodes[b].y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < linkDist) {
          var alpha = (1 - dist / linkDist) * 0.35;
          ctx.strokeStyle = 'rgba(45, 212, 191,' + alpha + ')';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(nodes[a].x, nodes[a].y);
          ctx.lineTo(nodes[b].x, nodes[b].y);
          ctx.stroke();
        }
      }
      if (mouse.active) {
        var dxm = nodes[a].x - mouse.x;
        var dym = nodes[a].y - mouse.y;
        var dm = Math.sqrt(dxm * dxm + dym * dym);
        if (dm < mouseDist) {
          var am = (1 - dm / mouseDist) * 0.55;
          ctx.strokeStyle = 'rgba(56, 189, 248,' + am + ')';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(nodes[a].x, nodes[a].y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
      }
    }

    for (var p = 0; p < nodes.length; p++) {
      var node = nodes[p];
      ctx.beginPath();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mouse.active) {
      ctx.beginPath();
      ctx.fillStyle = 'rgba(45, 212, 191, 0.9)';
      ctx.shadowColor = 'rgba(45, 212, 191, 0.8)';
      ctx.shadowBlur = 16;
      ctx.arc(mouse.x, mouse.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    gateRaf = requestAnimationFrame(frame);
  }

  frame();
  return {
    destroy: function() {
      cancelAnimationFrame(gateRaf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    }
  };
}

function setGateStatus(text) {
  var el = document.getElementById('gate-status-text');
  if (el) el.textContent = text;
}

function enterSiteFromGate() {
  if (gateEntered) return;
  gateEntered = true;
  try { sessionStorage.setItem(GATE_SESSION_KEY, '1'); } catch (e) {}

  var gate = document.getElementById('site-gate');
  var body = document.body;
  setGateStatus('access granted · loading hub…');

  if (gate) {
    gate.classList.add('is-leaving');
    setTimeout(function() {
      gate.classList.add('is-gone');
      body.classList.remove('gate-active');
      if (window.__gateCanvas && window.__gateCanvas.destroy) {
        window.__gateCanvas.destroy();
      }
    }, prefersReducedMotion() ? 200 : 900);
  } else {
    body.classList.remove('gate-active');
  }
}

function initGate() {
  var gate = document.getElementById('site-gate');
  if (!gate) {
    document.body.classList.remove('gate-active');
    return;
  }

  var skip = false;
  try { skip = sessionStorage.getItem(GATE_SESSION_KEY) === '1'; } catch (e) {}
  // deep-link: news category or hash section should skip gate
  var hash = window.location.hash || '';
  if (hash.indexOf('#/category/') === 0 || hash === '#ai-tools' || hash === '#ai-skills' || hash === '#knowledge' || hash === '#deployments' || hash === '#global-news') {
    skip = true;
  }

  if (skip) {
    gateEntered = true;
    gate.classList.add('is-gone');
    document.body.classList.remove('gate-active');
    return;
  }

  window.__gateCanvas = initGateCanvas();

  var phrases = [
    'initializing neural mesh…',
    'syncing skill registry…',
    'calibrating knowledge graph…',
    'ready for entry'
  ];
  var pi = 0;
  var statusTimer = setInterval(function() {
    if (gateEntered) { clearInterval(statusTimer); return; }
    pi = Math.min(pi + 1, phrases.length - 1);
    setGateStatus(phrases[pi]);
    if (pi >= phrases.length - 1) clearInterval(statusTimer);
  }, 900);

  var btn = document.getElementById('gate-enter');
  if (btn) btn.addEventListener('click', enterSiteFromGate);

  var wheelAcc = 0;
  function onWheel(e) {
    if (gateEntered) return;
    if (e.deltaY > 0) {
      wheelAcc += e.deltaY;
      if (wheelAcc > 40) enterSiteFromGate();
    }
  }
  window.addEventListener('wheel', onWheel, { passive: true });

  var touchY = null;
  window.addEventListener('touchstart', function(e) {
    if (e.touches && e.touches[0]) touchY = e.touches[0].clientY;
  }, { passive: true });
  window.addEventListener('touchend', function(e) {
    if (gateEntered || touchY == null) return;
    var y = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : touchY;
    if (touchY - y > 48) enterSiteFromGate();
    touchY = null;
  }, { passive: true });

  window.addEventListener('keydown', function(e) {
    if (gateEntered) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'PageDown') {
      e.preventDefault();
      enterSiteFromGate();
    }
  });
}

/* ===== INIT ===== */
function init() {
  initGate();
  initNavToggle();
  handleRouteChange();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
