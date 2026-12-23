// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 * Knowledge Base Search Module
 *
 * Searches the entries of search-index.json: guide sections, course lessons and articles.
 * An entry scores on the share of the query's words that it holds, most for a word in its title.
 * A guide section named by the words ranks above everything else.
 * With no query, the featured articles show in priority order.
 */

const STOP_WORDS = new Set(
  "a an and are at be can do does for from how i in is it me my of on or our the to what when where which who why with you your".split(" "),
);

const FIELD_SCORE = { title: 6, keyword: 4, product: 3, text: 1 };
const NAMED_GUIDE_SCORE = 10;
const LEAST_SHARE = 0.5;
const LEAST_LIKENESS = 0.5;

// One form for a word and its plural: "balances" and "balance", "taxes" and "tax", "companies" and "company".
function singular(word) {
  if (word.length <= 3 || /(ss|us|is)$/.test(word)) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (/(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

function wordsOf(text) {
  return (
    text
      .toLowerCase()
      .replace(/['\u2019]/g, "")
      .match(/[a-z0-9]+/g) || []
  ).map(singular);
}

function bigrams(word) {
  const pairs = new Set();
  for (let i = 0; i < word.length - 1; i++) pairs.add(word.slice(i, i + 2));
  return pairs;
}

function likeness(first, second) {
  const a = bigrams(first);
  const b = bigrams(second);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const pair of a) if (b.has(pair)) shared++;
  return (2 * shared) / (a.size + b.size);
}

class KBSearch {
  /**
   * @param {Array} entries - the entries of search-index.json
   * @param {Object} options - Search options
   * @param {number} options.defaultCount - Number of articles to show when no search (default: 10)
   * @param {number} options.maxResults - Maximum results to return (default: 20)
   */
  constructor(entries, options = {}) {
    this.defaultCount = options.defaultCount || 10;
    this.maxResults = options.maxResults || 20;
    this.index = entries.map((entry) => this.indexEntry(entry));
    this.featured = entries.filter((entry) => entry.type === "article").sort((a, b) => a.priority - b.priority);
    this.titleWords = new Set(this.index.flatMap((item) => [...item.title, ...item.keyword]));
  }

  indexEntry(entry) {
    const titleWords = wordsOf(entry.title);
    // A guide section's anchor names it too, after its product: bst-start-closing-stock.
    const nameWords = entry.type === "guide" ? [...titleWords, ...wordsOf(entry.id.slice(entry.id.indexOf("-") + 1))] : titleWords;
    const text = wordsOf([entry.title, entry.description, entry.text || ""].join(" "));
    return {
      entry,
      titleWords,
      title: new Set(nameWords),
      keyword: new Set((entry.keywords || []).flatMap(wordsOf)),
      product: new Set(wordsOf(entry.product)),
      text: new Set(text),
      titlePhrase: ` ${titleWords.join(" ")} `,
      textPhrase: ` ${text.join(" ")} `,
    };
  }

  category(entry) {
    return entry.type === "article" ? entry.category : entry.type;
  }

  // The query's words as the index holds them. A word that nothing holds gives way to the most
  // similar title word, so a misspelling still finds its subject. The last word can be half typed.
  queryWords(query) {
    const all = wordsOf(query);
    const telling = all.filter((word) => !STOP_WORDS.has(word));
    const words = [...new Set(telling.length > 0 ? telling : all)];
    return words.map((word, position) => {
      const last = position === words.length - 1 && word.length > 1;
      const holds = (set) => set.has(word) || (last && [...set].some((one) => one.startsWith(word)));
      const found = this.index.filter((item) => holds(item.text) || holds(item.title) || holds(item.keyword) || holds(item.product)).length;
      if (found > 0) return { word, prefix: last, weight: Math.log(1 + this.index.length / found) };
      let nearest = null;
      let best = LEAST_LIKENESS;
      for (const one of this.titleWords) {
        const like = likeness(word, one);
        if (like >= best && like > 0) {
          best = like;
          nearest = one;
        }
      }
      const weight = Math.log(1 + this.index.length);
      return nearest ? { word: nearest, prefix: false, weight } : { word, prefix: false, weight };
    });
  }

  score(item, words, phrase) {
    const matches = (set, { word, prefix }) => set.has(word) || (prefix && [...set].some((one) => one.startsWith(word)));
    let held = 0;
    let points = 0;
    let total = 0;
    let inTitle = 0;
    let named = true;
    for (const one of words) {
      total += one.weight;
      const field = ["title", "keyword", "product", "text"].find((name) => matches(item[name], one));
      if (field === "title") inTitle++;
      if (field !== "title" && !matches(item.product, one)) named = false;
      if (!field) continue;
      held += one.weight;
      points += (one.weight * FIELD_SCORE[field]) / FIELD_SCORE.title;
    }
    if (held / total < LEAST_SHARE) return 0;
    let score = points / total;
    score += 0.3 * Math.min(1, inTitle / item.titleWords.length);
    if (item.titlePhrase.includes(phrase)) score += 0.5;
    else if (item.textPhrase.includes(phrase)) score += 0.2;
    if (item.entry.type === "guide" && named && inTitle > 0) score += NAMED_GUIDE_SCORE;
    return score;
  }

  /**
   * @param {string} query - Search query
   * @param {string} [categoryFilter] - an article category, "guide" or "course"
   * @returns {Array} Matching entries, most relevant first
   */
  search(query, categoryFilter) {
    const inCategory = (entry) => !categoryFilter || this.category(entry) === categoryFilter;
    if (!query.trim()) {
      const pool = categoryFilter ? this.index.map((item) => item.entry).filter(inCategory) : this.featured;
      const byPriority = pool.slice().sort((a, b) => (a.priority || 0) - (b.priority || 0));
      return byPriority.slice(0, this.defaultCount);
    }
    const words = this.queryWords(query);
    if (words.length === 0) return [];
    const phrase = ` ${words.map((one) => one.word).join(" ")} `;
    return this.index
      .filter((item) => inCategory(item.entry))
      .map((item) => ({ entry: item.entry, score: this.score(item, words, phrase) }))
      .filter((one) => one.score > 0)
      .sort((a, b) => b.score - a.score || (a.entry.priority || 0) - (b.entry.priority || 0))
      .slice(0, this.maxResults)
      .map((one) => one.entry);
  }

  /**
   * Get all unique categories with counts
   * @returns {Array} Array of {category, count} sorted by count desc
   */
  getCategories() {
    const counts = {};
    for (const { entry } of this.index) {
      const category = this.category(entry);
      counts[category] = (counts[category] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }
}

/**
 * Debounce helper for search input
 */
function debounce(fn, delay) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
}

// Export on window for browser use
if (typeof window !== "undefined") {
  window.KBSearch = KBSearch;
  window.debounce = debounce;
}
