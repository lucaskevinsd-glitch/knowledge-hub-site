/* =========================================================
   js/search.js — Local evidence retrieval for VIBE.KB
   Zero-dependency, offline-friendly field-weighted TF-IDF for
   mixed Chinese / English knowledge and news collections.
   ========================================================= */

import { escapeHtml } from './markdown.js';

const WORD_RE = /[a-z0-9][a-z0-9_+#.-]*[a-z0-9+#]|[a-z0-9]/g;
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const ASCII_TERM_RE = /^[a-z0-9_+#.-]+$/;
const PREFIX_MIN_LENGTH = 4;
const PREFIX_WEIGHT = 0.72;
const DEFAULT_LIMIT = 12;
const MIN_SCORE = 1.5;
const SNIPPET_LENGTH = 164;

const STOP_WORDS = new Set([
  // English function words
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for', 'from',
  'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please', 'that', 'the',
  'this', 'to', 'was', 'we', 'what', 'when', 'where', 'which', 'who', 'why', 'will', 'with', 'your',
  // Common Chinese question words / particles (single-character queries only)
  '的', '了', '吗', '呢', '啊', '呀', '吧', '么', '和', '与', '及', '或', '在', '是', '有', '为',
  '把', '被', '就', '都', '也', '很', '还', '又', '而', '但', '若', '则', '可', '能', '会', '要',
  '让', '给', '对', '从', '到', '于', '这', '那', '哪', '我', '你', '他', '她', '它', '请'
]);

const CJK_QUERY_STOP_BIGRAMS = new Set([
  '如何', '怎么', '怎样', '什么', '为何', '为什', '是否', '可以', '能否', '请问', '一下', '我们',
  '我的', '你的', '这个', '那个', '哪些', '哪个', '以及', '还有', '或者', '还是', '就是', '一个',
  '关于', '有关', '需要', '应该', '的话', '吗呢', '是什', '么做', '么写', '么用', '么办', '么样'
]);

// Strip interrogative glue before generating Chinese bigrams. This prevents a
// generic phrase such as “是什么” from outranking the actual subject term.
const QUESTION_PHRASES_RE = /怎么样|怎么办|怎么写|怎么做|怎么用|怎么工作|怎么|怎样|为什么|为何|是什么|是啥|什么|是否|能否|可否|请问|一下|哪些|哪个|哪里|哪儿|多少|多久|多大|多长|几种|几个|如何(?:做|写|用|办)?/g;

const FIELD_WEIGHTS = { title: 9.5, keywords: 5, desc: 4.2, body: 1.35 };
const FIELD_SATURATION = { title: 1.15, keywords: 1.05, desc: 0.95, body: 0.86 };
const preparedCache = new WeakMap();

function normalizeText(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function stripMarkdown(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/```([a-z0-9_+-]*)\n?/gi, ' ')
    .replace(/```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<https?:\/\/[^>]+>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|>+|[-*+]|\d+\.)\s+/gm, ' ')
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, ' ')
    .replace(/\*\*|__|~~|`|\|/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function addCount(map, term, amount = 1) {
  map.set(term, (map.get(term) || 0) + amount);
}

function termCounts(text, { document = false } = {}) {
  const counts = new Map();
  let source = normalizeText(text);
  if (!document) {
    source = source
      .replace(QUESTION_PHRASES_RE, ' ')
      .replace(/[吗呢啊呀吧](?=\s|$)/g, ' ');
  }

  for (const word of source.match(WORD_RE) || []) {
    if (document || !STOP_WORDS.has(word)) addCount(counts, word);
  }

  for (const run of source.match(CJK_RE) || []) {
    if (run.length === 1) {
      if (document || !STOP_WORDS.has(run)) addCount(counts, run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i++) {
      const bigram = run.slice(i, i + 2);
      if (document || !CJK_QUERY_STOP_BIGRAMS.has(bigram)) addCount(counts, bigram);
    }
  }

  return counts;
}

function analyzeQuery(query) {
  const counts = termCounts(query, { document: false });
  const terms = [...counts.keys()];
  const hasNonSingleLatin = terms.some(term => !ASCII_TERM_RE.test(term) || term.length > 1);
  return terms.filter(term => {
    if (!ASCII_TERM_RE.test(term)) return true;
    if (term.length > 1) return true;
    return !hasNonSingleLatin;
  });
}

function prepareItem(item) {
  if (!item || typeof item !== 'object') return null;
  const cached = preparedCache.get(item);
  if (cached) return cached;

  const titleRaw = String(item?.title || '');
  const keywordParts = [
    ...(Array.isArray(item?.tags) ? item.tags : []),
    ...(Array.isArray(item?.stack) ? item.stack : []),
    item?.label,
    item?.category,
    item?.tier,
    item?.bestFor,
    item?.pricing,
    item?.status,
    item?.source
  ].filter(Boolean).map(String);
  const keywordsRaw = keywordParts.join(' · ');
  const descRaw = String(item?.desc || item?.summary || item?.description || '');
  const bodyRaw = String(item?.content || item?.full_content || '');
  const bodyPlain = stripMarkdown(bodyRaw);

  const title = normalizeText(titleRaw);
  const keywords = normalizeText(keywordsRaw);
  const desc = normalizeText(descRaw);
  const body = normalizeText(bodyPlain);

  const prepared = {
    item,
    raw: { title: titleRaw, keywords: keywordsRaw, desc: descRaw, body: bodyPlain },
    fields: {
      title,
      keywords,
      desc,
      body
    },
    tokens: {
      title: termCounts(title, { document: true }),
      keywords: termCounts(keywords, { document: true }),
      desc: termCounts(desc, { document: true }),
      body: termCounts(body, { document: true })
    }
  };
  preparedCache.set(item, prepared);
  return prepared;
}

function isAsciiTerm(term) {
  return ASCII_TERM_RE.test(term);
}

function fieldFrequency(map, term) {
  const exact = map.get(term) || 0;
  if (exact || !isAsciiTerm(term) || term.length < PREFIX_MIN_LENGTH) {
    return { frequency: exact, prefix: false };
  }

  let prefixFrequency = 0;
  for (const [token, count] of map) {
    if (token.length > term.length && token.startsWith(term)) {
      prefixFrequency += count * PREFIX_WEIGHT;
    }
  }
  return { frequency: prefixFrequency, prefix: prefixFrequency > 0 };
}

function documentFrequency(term, docs) {
  let df = 0;
  for (const doc of docs) {
    if (
      fieldFrequency(doc.tokens.title, term).frequency > 0 ||
      fieldFrequency(doc.tokens.keywords, term).frequency > 0 ||
      fieldFrequency(doc.tokens.desc, term).frequency > 0 ||
      fieldFrequency(doc.tokens.body, term).frequency > 0
    ) df++;
  }
  return df;
}

function extractQuotedPhrases(query) {
  const phrases = [];
  const re = /["“”']([^"“”']{2,80})["“”']/g;
  let match;
  while ((match = re.exec(query))) {
    const phrase = normalizeText(match[1]).trim();
    if (phrase) phrases.push(phrase);
  }
  return phrases;
}

function buildPlan(query, docs) {
  const raw = String(query || '').trim();
  if (!raw || !docs.length) return { raw, terms: [], phrases: [], totalWeight: 0 };

  const normalizedQuery = normalizeText(raw).replace(/\s+/g, ' ').trim();
  const phrases = extractQuotedPhrases(raw);
  if (normalizedQuery.length >= 2 && !phrases.includes(normalizedQuery)) phrases.unshift(normalizedQuery);

  const analyzed = analyzeQuery(raw);
  const terms = [];
  for (const term of analyzed) {
    const df = documentFrequency(term, docs);
    if (!df) continue;
    const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
    terms.push({ term, df, idf, weight: idf });
  }

  return {
    raw,
    normalizedQuery,
    terms,
    phrases,
    totalWeight: terms.reduce((sum, entry) => sum + entry.weight, 0)
  };
}

function phraseScore(doc, phrase) {
  if (!phrase || phrase.length < 2) return 0;
  let score = 0;
  if (doc.fields.title.includes(phrase)) score += 28;
  if (doc.fields.keywords.includes(phrase)) score += 14;
  if (doc.fields.desc.includes(phrase)) score += 10;
  if (doc.fields.body.includes(phrase)) score += 7;
  return score;
}

function scoreDocument(doc, plan) {
  let rawScore = 0;
  let matchedWeight = 0;
  const matchedTerms = [];

  for (const entry of plan.terms) {
    let weightedFields = 0;
    for (const field of ['title', 'keywords', 'desc', 'body']) {
      const { frequency } = fieldFrequency(doc.tokens[field], entry.term);
      if (frequency > 0) {
        const saturation = 1 - Math.exp(-frequency * FIELD_SATURATION[field]);
        weightedFields += FIELD_WEIGHTS[field] * saturation;
      }
    }
    if (weightedFields > 0) {
      rawScore += entry.idf * weightedFields;
      matchedWeight += entry.weight;
      matchedTerms.push(entry.term);
    }
  }

  if (!matchedTerms.length) return null;

  const coverage = plan.totalWeight > 0 ? matchedWeight / plan.totalWeight : 0;
  let score = rawScore * (0.35 + 0.65 * coverage);
  for (const phrase of plan.phrases) score += phraseScore(doc, phrase);
  if (doc.item?._kind !== 'news') score *= 1.12;

  return {
    score,
    coverage,
    matchedTerms,
    matchedLatinCount: matchedTerms.filter(isAsciiTerm).length
  };
}

function locateOccurrences(text, term) {
  const positions = [];
  if (!text || !term) return positions;

  if (isAsciiTerm(term)) {
    const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    let match;
    while ((match = pattern.exec(text))) {
      positions.push(match.index);
      if (match.index === pattern.lastIndex) pattern.lastIndex++;
    }
  } else {
    let from = 0;
    while (from <= text.length - term.length) {
      const found = text.indexOf(term, from);
      if (found === -1) break;
      positions.push(found);
      from = found + 1;
    }
  }
  return positions;
}

function cleanSnippetText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function bestWindow(text, normalizedText, terms) {
  const occurrences = [];
  for (const term of terms) {
    for (const position of locateOccurrences(normalizedText, term)) {
      occurrences.push({ position, term });
    }
  }
  if (!occurrences.length) return null;

  let best = null;
  for (const anchor of occurrences) {
    const start = Math.max(0, anchor.position - 36);
    const end = Math.min(normalizedText.length, start + SNIPPET_LENGTH);
    const inside = occurrences.filter(item => item.position >= start && item.position < end);
    const unique = new Set(inside.map(item => item.term)).size;
    const score = unique * 100 + inside.length;
    if (!best || score > best.score || (score === best.score && start < best.start)) {
      best = { score, start, end };
    }
  }
  return best;
}

function buildSnippet(doc, matchedTerms) {
  const candidates = [];
  if (doc.raw.body) candidates.push({ raw: doc.raw.body, normalized: doc.fields.body, bonus: 0.5 });
  if (doc.raw.desc) candidates.push({ raw: doc.raw.desc, normalized: doc.fields.desc, bonus: 0 });

  let best = null;
  for (const candidate of candidates) {
    const window = bestWindow(candidate.raw, candidate.normalized, matchedTerms);
    if (!window) continue;
    const score = window.score + candidate.bonus;
    if (!best || score > best.score) best = { ...window, ...candidate, score };
  }

  if (best) {
    const before = best.start > 0 ? '…' : '';
    const after = best.end < best.raw.length ? '…' : '';
    return `${before}${cleanSnippetText(best.raw.slice(best.start, best.end))}${after}`;
  }

  const fallback = cleanSnippetText(doc.raw.desc || doc.raw.body || doc.raw.title);
  if (fallback.length <= SNIPPET_LENGTH) return fallback;
  return `${fallback.slice(0, SNIPPET_LENGTH - 1).trim()}…`;
}

export function searchItems(items, query, options = {}) {
  if (!Array.isArray(items) || !items.length) return [];
  const pool = typeof options.filter === 'function' ? items.filter(options.filter) : items;
  if (!pool.length) return [];

  const docs = pool.map(prepareItem).filter(Boolean);
  const plan = buildPlan(query, docs);
  if (!plan.raw || !plan.terms.length) return [];
  const latinQueryTerms = analyzeQuery(plan.raw).filter(isAsciiTerm);

  const limit = Number.isFinite(options.limit) ? Math.max(1, Math.floor(options.limit)) : DEFAULT_LIMIT;
  const minScore = Number.isFinite(options.minScore) ? options.minScore : MIN_SCORE;

  const ranked = [];
  for (const doc of docs) {
    const scored = scoreDocument(doc, plan);
    if (!scored || scored.score < minScore) continue;
    // If a query contains several Latin terms, a hit on less than half of them
    // is usually accidental (for example “bar” in “foo bar baz”).
    if (latinQueryTerms.length >= 2 && scored.matchedLatinCount / latinQueryTerms.length < 0.5) continue;
    ranked.push({
      item: doc.item,
      score: scored.score,
      coverage: scored.coverage,
      terms: scored.matchedTerms,
      snippet: buildSnippet(doc, scored.matchedTerms)
    });
  }

  ranked.sort((a, b) => b.score - a.score || String(a.item.title || '').localeCompare(String(b.item.title || '')));
  return ranked.slice(0, limit);
}

function normalizeHighlightTerms(queryOrTerms) {
  const values = Array.isArray(queryOrTerms) ? queryOrTerms : analyzeQuery(queryOrTerms);
  return [...new Set(values.map(normalizeText).filter(Boolean))].sort((a, b) => b.length - a.length);
}

function findHighlightRanges(text, terms) {
  const normalizedText = normalizeText(text);
  const ranges = [];
  for (const term of terms) {
    for (const start of locateOccurrences(normalizedText, term)) {
      ranges.push({ start, end: start + term.length });
    }
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

export function highlightText(text, queryOrTerms) {
  const raw = String(text == null ? '' : text);
  const terms = normalizeHighlightTerms(queryOrTerms);
  if (!terms.length) return escapeHtml(raw);

  const ranges = findHighlightRanges(raw, terms);
  if (!ranges.length) return escapeHtml(raw);

  let html = '';
  let cursor = 0;
  for (const range of ranges) {
    html += escapeHtml(raw.slice(cursor, range.start));
    html += `<mark class="search-hit">${escapeHtml(raw.slice(range.start, range.end))}</mark>`;
    cursor = range.end;
  }
  html += escapeHtml(raw.slice(cursor));
  return html;
}

export function highlightElement(root, queryOrTerms) {
  if (!root || typeof document === 'undefined') return 0;
  const terms = normalizeHighlightTerms(queryOrTerms);
  if (!terms.length) return 0;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      if (node.parentElement?.closest('script,style,textarea,button,mark')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  let count = 0;
  for (const node of nodes) {
    const text = node.nodeValue;
    const ranges = findHighlightRanges(text, terms);
    if (!ranges.length) continue;

    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const range of ranges) {
      if (range.start > cursor) fragment.appendChild(document.createTextNode(text.slice(cursor, range.start)));
      const mark = document.createElement('mark');
      mark.className = 'search-hit';
      mark.textContent = text.slice(range.start, range.end);
      fragment.appendChild(mark);
      cursor = range.end;
      count++;
    }
    if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
    node.parentNode.replaceChild(fragment, node);
  }
  return count;
}
