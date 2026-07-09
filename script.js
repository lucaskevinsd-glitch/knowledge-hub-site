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

/* Reverse map: data category → slug */
var CATEGORY_REVERSE_MAP = {};
for (var k in CATEGORY_SLUG_MAP) {
  CATEGORY_REVERSE_MAP[CATEGORY_SLUG_MAP[k]] = k;
}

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
  if (grid) grid.style.display = 'none';
  var breadcrumb = document.getElementById('news-breadcrumb');
  if (breadcrumb) breadcrumb.style.display = 'none';
  var desc = document.getElementById('news-section-desc');
  if (desc) desc.textContent = '选择下方分类标签，进入对应新闻页面浏览。';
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
  var dataCat = slug === 'all' ? null : (CATEGORY_SLUG_MAP[slug] || slug);
  var news = SITE_DATA.global_news || [];
  var filtered = slug === 'all' ? news : news.filter(function(n) { return n.category === dataCat; });

  /* Show breadcrumb and news grid */
  var breadcrumb = document.getElementById('news-breadcrumb');
  var bcLabel = document.getElementById('breadcrumb-current');
  var grid = document.getElementById('grid-global_news');
  var desc = document.getElementById('news-section-desc');

  if (breadcrumb) breadcrumb.style.display = 'flex';
  if (bcLabel) bcLabel.textContent = dataCat ? catColor(dataCat).label : '全部';
  if (grid) grid.style.display = '';
  if (desc) {
    desc.textContent = dataCat
      ? '正在浏览「' + catColor(dataCat).label + '」分类下的新闻。'
      : '正在浏览全部新闻。';
  }

  /* Render */
  renderNewsCards('grid-global_news', filtered, { showSource: true });
  renderNewsFilters(slug === 'all' ? '全部' : (dataCat ? catColor(dataCat).label : slug));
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
  handleRouteChange();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
