import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchItems, highlightText } from '../js/search.js';
import { queryLocalRag } from '../js/terminal.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadCorpus() {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'data/knowledge.json'), 'utf8'));
  const items = [];
  for (const [collection, kind] of [['ai_skills', 'skill'], ['ai_tools', 'tool'], ['knowledge_base', 'note'], ['deployments', 'project']]) {
    data[collection].forEach((entry, index) => items.push({
      ...entry,
      _kind: kind,
      _key: `${kind}:${entry.id || index}`
    }));
  }
  const news = JSON.parse(fs.readFileSync(path.join(root, 'data/fallback-news.json'), 'utf8'));
  news.forEach((entry, index) => items.push({
    ...entry,
    _kind: 'news',
    _key: `news:${entry.id || index}`
  }));
  return items;
}

const corpus = loadCorpus();

test('local search ranks the right knowledge and news for mixed Chinese / English questions', () => {
  const expectations = [
    ['如何设计 Linear 风格深色 UI', 'note:linear-dark-ui-tokens'],
    ['如何避免 AI 味', 'note:anti-ai-slop-design'],
    ['Cloudflare Workers KV 免费吗', 'note:cloudflare-zero-cost-stack'],
    ['MCP server 怎么写', 'skill:mcp-server-blueprint'],
    ['LangChain 是什么', 'tool:ai-agents'],
    ['Cursor rules', 'note:cursor-claude-rules-patterns'],
    ['前端性能体检', 'skill:frontend-perf-audit'],
    ['量子计算', 'news:news-3']
  ];

  for (const [query, expectedKey] of expectations) {
    const hits = searchItems(corpus, query, { limit: 4 });
    assert.ok(hits.length > 0, `expected a result for ${query}`);
    assert.equal(hits[0].item._key, expectedKey, `unexpected top result for ${query}`);
    assert.ok(hits[0].score > 0);
    assert.ok(hits[0].snippet.length > 0);
  }

  assert.deepEqual(searchItems(corpus, 'foo bar baz', { limit: 4 }), []);
});

test('search covers document bodies, keeps code snippets intact, and reports matched terms', () => {
  const hygiene = searchItems(corpus, 'Context Hygiene', { limit: 3 });
  assert.equal(hygiene[0].item._key, 'note:vibe-coding-playbook');
  assert.match(hygiene[0].snippet, /Context Hygiene/i);
  assert.ok(hygiene[0].terms.includes('context'));
  assert.ok(hygiene[0].terms.includes('hygiene'));

  const cloudflare = searchItems(corpus, 'Cloudflare Workers 部署 RSS', { limit: 1 })[0];
  assert.equal(cloudflare.item._key, 'note:cloudflare-zero-cost-stack');
  assert.ok(cloudflare.snippet.includes('*/3 * * *'), 'markdown stripping must not damage cron syntax');

  const localOnly = [{
    _key: 'local:proxy-note',
    _kind: 'note',
    title: '部署备忘',
    desc: '内部流程',
    content: '今天验证了 Vite 热更新端口是 24678，需要同步反向代理。'
  }];
  const localHit = searchItems(localOnly, '24678', { limit: 1 })[0];
  assert.equal(localHit.item._key, 'local:proxy-note');
  assert.match(localHit.snippet, /24678/);
});

test('highlightText escapes source HTML and merges overlapping CJK query terms', () => {
  const html = highlightText('上下文卫生 <img src=x onerror=alert(1)> 上下文', '上下文卫生');
  assert.ok(html.includes('<mark class="search-hit">上下文卫生</mark>'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<img'));

  const mixed = highlightText('Linear 深色 UI 与 linear UI', ['linear', 'ui', '深色']);
  assert.equal((mixed.match(/<mark class="search-hit">/g) || []).length, 5);
  assert.match(mixed, /<mark class="search-hit">Linear<\/mark>/);
  assert.match(mixed, /<mark class="search-hit">深色<\/mark>/);
});

test('queryLocalRag returns ranked evidence snippets and a clean no-match response', () => {
  const result = queryLocalRag('如何避免 AI 味', corpus);
  assert.equal(result.citations[0].key, 'note:anti-ai-slop-design');
  assert.ok(result.answer.includes('[1] 前端审美「去 AI 味」实战清单'));
  assert.ok(result.answer.includes('本地匹配'));
  assert.ok(result.citations[0].snippet.length > 20);
  assert.ok(result.citations[0].terms.includes('ai'));
  assert.ok(result.citations[0].terms.includes('味'));

  const focused = queryLocalRag('Context Hygiene', corpus);
  assert.equal(focused.citations.length, 1, 'a fully matched curated note should not be diluted by weak coincidences');
  assert.equal(focused.citations[0].key, 'note:vibe-coding-playbook');

  const newsTopic = queryLocalRag('量子计算', corpus);
  assert.ok(newsTopic.citations.length >= 3);
  assert.ok(newsTopic.citations.every(citation => citation.key.startsWith('news:')));

  const missing = queryLocalRag('foo bar baz', corpus);
  assert.deepEqual(missing.citations, []);
  assert.match(missing.answer, /未检索到/);
});
