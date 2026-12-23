// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// knowledge-base.js — Pure functions that build the knowledge base list (knowledge-base.toml)
// from the published article pages, the search index over the guides, the courses and the articles
// (search-index.json), and the "In the guide" links of an article. Each article page holds its question, description and
// category badge. The search keywords and the list order sit in app/data/knowledge-base-search.toml.
// Pages are read with the HTML parser that llms-txt.js uses, never with regular expressions.

import { parseHtml, metaContent } from "./llms-txt.js";

// The category badge text on an article page, and the category id the knowledge base page filters by.
const CATEGORY_BY_BADGE = new Map([
  ["Bookkeeping", "bookkeeping"],
  ["Sole Trader", "sole-trader"],
  ["Company Accounts", "company-accounts"],
  ["Company Formation", "company-formation"],
  ["VAT", "vat"],
  ["Expenses & Allowances", "expenses"],
  ["Payroll & PAYE", "payroll"],
  ["Taxi Driver", "taxi"],
  ["Financial Planning", "financial-planning"],
  ["Tax", "tax"],
  ["Tax Returns", "tax"],
  ["General", "general"],
]);

// The guide sections that cover an article's subject, by article id, in the order the article lists them.
export const GUIDE_SECTIONS_BY_ARTICLE = {
  "accounting-for-v-a-t-with-making-tax-digital": ["se-vat-filing", "ltd-filing-vat"],
  "accounting-period-over12-months": ["ltd-dates"],
  "accounts-audit": ["ltd-trial-balance", "ltd-closing-debtors-creditors"],
  "annual-investment-allowance": ["bst-fixed-assets", "se-capital-allowances", "ltd-capital-allowances"],
  "annual-return-dormant-company": ["ltd-filing-confirmation-statement"],
  "audit-exemptions-for-small-companies": ["ltd-filing-accounts"],
  "balance-sheet-financial-statement-of-assets-and-liabilities": ["ltd-financial-accounts", "ltd-opening-balance-sheet"],
  "basic-sole-trader-income-tax-calculation": ["bst-draft-tax-calculation"],
  "basic-sole-trader-last-year-figures-brought-forward": [
    "bst-year-end",
    "bst-opening-debtors-and-creditors",
    "bst-opening-fixed-assets",
    "bst-start-next-year",
  ],
  "bookkeeping-records-on-cash-or-accrual-accounting-basis": ["bst-cash-basis"],
  "business-expenses-reduce-tax-bills": ["bst-expense-guidance-notes", "se-tax-hints", "taxi-what-you-can-claim"],
  "c-i-s-deductions": ["se-sales-cis", "se-purchases-cis"],
  "c-i-svs-corporation-tax": ["ltd-sales", "ltd-purchases"],
  "c-t600-corporation-tax-return-software": ["ltd-ct600"],
  "capital-allowances": ["bst-fixed-assets", "se-capital-allowances", "ltd-capital-allowances", "taxi-fixed-assets"],
  "capital-tax-allowance-tax-rules-for-taxi-accounts": ["taxi-fixed-assets"],
  "cash-accounting-scheme": ["ltd-vat-cash-accounting"],
  "changing-spreadsheets": [
    "bst-protection-and-parameters",
    "se-protection-and-parameters",
    "ltd-protection-and-parameters",
    "taxi-formulas-rows-and-printing",
  ],
  "changes-to-the-packages-december-2026": ["se-vat-flat-rate", "ltd-vat-flat-rate"],
  "claiming-mileage-allowance-expenses": ["bst-mileage-allowances", "se-mileage-line", "taxi-mileage-or-actual-costs"],
  "company-accounts-v-a-t-inspection": ["se-vat-audit-trail", "ltd-filing-vat"],
  "company-tax-accounting-software-tax-return": ["ltd-ct600", "ltd-filing-company-tax-return"],
  "corporation-tax-non-allowable-expenses": ["ltd-corporation-tax"],
  "corporation-tax-refunds": ["ltd-bank-codes", "ltd-corporation-tax"],
  "cumulative-quarterly-updates-making-tax-digital-income-tax": [
    "bst-making-tax-digital",
    "se-making-tax-digital",
    "taxi-making-tax-digital",
  ],
  "d-i-y-accounting-cabsmart-taxi-driver-accounts": ["taxi-user-guide", "taxi-getting-started"],
  "directors-loansand-dividends": ["ltd-directors-loan", "ltd-dividends"],
  "directors-wages": ["ltd-payroll", "payslip-directors"],
  "disallowed-business-expenses": ["bst-expense-guidance-notes", "se-tax-hints"],
  "dividend-tax-credit-tax-rate-income-tax": ["ltd-dividends"],
  "double-entry-accounts": ["ltd-journals", "ltd-trial-balance"],
  "easy-taxi-driver-accounting": ["taxi-user-guide", "taxi-getting-started"],
  "example-making-tax-digital": ["se-vat-filing", "ltd-filing-vat"],
  "free-mtd-vat-bridging-software": ["se-vat-filing", "ltd-filing-vat"],
  "getting-started-with-company-limited-package": [
    "ltd-before-you-start",
    "ltd-company-setup",
    "ltd-opening-balance-sheet",
    "ltd-opening-debtors-creditors",
    "ltd-year-end",
    "ltd-filing",
  ],
  "how-do-i-record-depreciation-and-fixed-assets": [
    "bst-fixed-assets",
    "se-fixed-asset-additions",
    "ltd-fixed-asset-additions",
    "ltd-depreciation",
  ],
  "how-to-correct-company-accounts-after-you-have-filed-them": ["ltd-filing-accounts"],
  "income-tax-p-a-y-e-employers-payroll": ["payslip-user-guide", "payslip-pay-run-monthly"],
  "income-tax-rates-calculator-in-accounts-ledger": ["bst-draft-tax-calculation", "se-income-tax"],
  "inland-revenue-p-a-y-e-returns-national-insurance-scheme": ["payslip-pay-hmrc"],
  "introducing-cash": ["se-bank-code-letters", "ltd-directors-loan"],
  "introducing-share-capital": ["ltd-opening-balance-sheet", "ltd-statutory-registers"],
  "limited-company-directors-report": ["ltd-financial-accounts", "ltd-filing-accounts"],
  "limited-liability-company-formation-next-steps": ["ltd-company-setup", "ltd-statutory-registers"],
  "linked-workbooks-show-blank-or-wrong-figures": ["se-workbook-links", "ltd-linked-files"],
  "month-end-year-end": ["ltd-dates", "ltd-year-end", "ltd-filing"],
  "mtd-income-tax-self-assessment": ["bst-making-tax-digital", "se-making-tax-digital", "taxi-making-tax-digital"],
  "mtd-vat-penalties-and-deadlines": ["se-vat-filing", "ltd-filing-vat"],
  "mtd-vat-submission-guide": ["se-vat-filing", "ltd-filing-vat"],
  "new-employers-payroll-essentials": ["payslip-business-details", "payslip-add-employee", "payslip-pay-run-monthly"],
  "p-a-y-e-p45-reviewfor-new-employees": ["payslip-starters"],
  "p-a-y-e-questions-and-answers": ["payslip-starters", "payslip-pay-hmrc"],
  "pay-as-you-earn-wages-salaries-tax-scheme": ["payslip-pay-run-monthly", "payslip-pay-hmrc"],
  "pay-hmrc-vat-bank-details": ["se-vat-filing", "ltd-filing-vat"],
  "reference-dates-private-limited-companies": ["ltd-dates"],
  "review-small-business-p-a-y-epayrollsoftware": ["payslip-what-it-does"],
  "self-assessment-tax-return-profit-loss-account": ["bst-self-employment-tax-return-short", "se-self-assessment"],
  "self-employed-self-assessment-tax-return-accounting": ["se-self-assessment"],
  "self-employed-tax-return-form-capital-tax-allowances": ["bst-fixed-assets", "se-capital-allowances"],
  "self-employed-tax-returns": ["se-self-assessment"],
  "showing-loan-paymentsin-current-account": ["ltd-bank-codes"],
  "small-business-payroll-software-package": ["payslip-user-guide"],
  "small-business-tax-investigations": ["bst-to-comply-with-hmrc-criteria", "taxi-records-to-keep"],
  "sole-trader-accounts-income-and-expenditure-basic-tax": ["bst-sales-entry", "bst-purchases-entry", "bst-profit-and-loss-account"],
  "sole-trader-self-employed-tax-return": ["bst-self-employment-tax-return-short", "se-self-assessment"],
  "start-your-company-books-from-the-accounts-on-file-at-companies-house": ["ltd-opening-balance-sheet"],
  "subsistence-travel-expenses-tax-allowances-car-mileage-rates": [
    "bst-travel-and-subsistence-allowances",
    "ltd-expenses-claim-form",
    "taxi-meals",
  ],
  "taxi-drivers-miss-outon-capital-tax-allowances": ["taxi-fixed-assets"],
  "v-a-t-registration-schemes-thresholds": ["se-vat-changing-status", "ltd-vat-settings"],
  "v-a-tregisteredcompaniesclaiming-v-a-tregistration": ["se-vat-changing-status", "ltd-vat"],
  "vat-flat-rate-scheme-guide": ["se-vat-flat-rate", "ltd-vat-flat-rate"],
  "what-can-diy-accounting-submit-file-for-me": ["se-vat-filing", "ltd-filing"],
  "where-does-a-car-go-in-the-fixed-assets-workbook": [
    "bst-where-a-car-goes",
    "se-cars-vans",
    "ltd-fixed-asset-additions",
    "taxi-which-block",
  ],
  "workingout-costof-salefor-net-profit": ["bst-stock", "se-stock-control", "ltd-stock"],
  "written-down-book-value-and-tax-value": [
    "bst-opening-fixed-assets",
    "se-capital-allowances",
    "ltd-opening-fixed-assets",
    "ltd-capital-allowances",
  ],
  "year-end-accuracy-check-does-not-show-zero": ["ltd-trial-balance", "ltd-opening-balance-sheet"],
};

function squash(text) {
  return text.replace(/\s+/g, " ").trim();
}

function hasClass(element, name) {
  return (element.getAttribute("class") || "").split(/\s+/).includes(name);
}

function articleElement(document, id) {
  const articles = document.getElementsByTagName("article");
  for (let index = 0; index < articles.length; index += 1) {
    if (hasClass(articles[index], "kb-article")) return articles[index];
  }
  throw new Error(`knowledge-base.js: articles/${id}.html has no article.kb-article element`);
}

function firstWithin(element, tagName, className) {
  const found = element.getElementsByTagName(tagName);
  for (let index = 0; index < found.length; index += 1) {
    if (!className || hasClass(found[index], className)) return found[index];
  }
  return null;
}

// The question, description and category of one published article page.
export function articleFields(id, html) {
  const document = parseHtml(html);
  const article = articleElement(document, id);
  const heading = firstWithin(article, "h2");
  const badge = firstWithin(article, "span", "kb-category-badge");
  if (!heading) throw new Error(`knowledge-base.js: articles/${id}.html has no h2 question`);
  if (!badge) throw new Error(`knowledge-base.js: articles/${id}.html has no category badge`);
  const badgeText = squash(badge.textContent);
  const category = CATEGORY_BY_BADGE.get(badgeText);
  if (!category) throw new Error(`knowledge-base.js: articles/${id}.html has the unknown category badge "${badgeText}"`);
  const description = metaContent(document, "name", "description");
  if (!description) throw new Error(`knowledge-base.js: articles/${id}.html has no meta description`);
  return { question: squash(heading.textContent), description, category };
}

// articles: [{ id, html }]; searchEntries: [{ id, priority, keywords }].
// Returns the entries in list order. Every article has one search entry and every search entry has one article.
export function buildKnowledgeBase(articles, searchEntries) {
  const byId = new Map();
  for (const entry of searchEntries) {
    if (byId.has(entry.id)) throw new Error(`knowledge-base.js: knowledge-base-search.toml lists ${entry.id} twice`);
    byId.set(entry.id, entry);
  }
  const articleIds = new Set(articles.map((article) => article.id));
  for (const id of byId.keys()) {
    if (!articleIds.has(id)) throw new Error(`knowledge-base.js: knowledge-base-search.toml lists ${id}, which has no article page`);
  }
  const entries = articles.map(({ id, html }) => {
    const search = byId.get(id);
    if (!search) throw new Error(`knowledge-base.js: knowledge-base-search.toml has no entry for ${id}`);
    for (const keyword of search.keywords) {
      if (keyword.includes(",") || keyword.includes('"')) {
        throw new Error(`knowledge-base.js: keyword "${keyword}" of ${id} holds a comma or a quote the page parser cannot read`);
      }
    }
    return { id, ...articleFields(id, html), keywords: search.keywords, priority: search.priority };
  });
  entries.sort((first, second) => first.priority - second.priority || first.id.localeCompare(second.id));
  return entries;
}

function tomlString(text) {
  if (text.includes('"') || text.includes("\\")) {
    throw new Error(`knowledge-base.js: "${text}" holds a quote or backslash the page parser cannot read`);
  }
  return `"${text}"`;
}

export function renderKnowledgeBaseToml(entries) {
  const lines = [
    "# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0",
    "# Copyright (C) 2006-2026 DIY Accounting Limited",
    "",
    "# DIY Accounting Spreadsheets Knowledge Base - Index",
    "# Built from the published pages in articles/ by app/bin/build-knowledge-base.js",
    "# Full article content in articles/{id}.md and articles/{id}.html",
    "",
  ];
  for (const entry of entries) {
    lines.push(
      "[[article]]",
      `id = ${tomlString(entry.id)}`,
      `category = ${tomlString(entry.category)}`,
      `question = ${tomlString(entry.question)}`,
      `description = ${tomlString(entry.description)}`,
      `keywords = [${entry.keywords.map(tomlString).join(", ")}]`,
      `priority = ${entry.priority}`,
      "",
    );
  }
  return lines.join("\n");
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// The address of a section on this site, from the public address its sidecar holds.
const sitePath = (url) => {
  const { pathname, hash } = new URL(url);
  return `${pathname.slice(1)}${hash}`;
};

// A walk-through numbers its sections ("10. The Year End Stock Count"); a link away from it does not.
const unnumbered = (title) => title.replace(/^\d+\.\s+/, "");

// The titles of the sections directly under the one at the index.
function partsOf(sections, index) {
  const { level } = sections[index];
  const rest = sections.slice(index + 1);
  const end = rest.findIndex((section) => section.level <= level);
  return rest
    .slice(0, end === -1 ? rest.length : end)
    .filter((section) => section.level === level + 1)
    .map((section) => unnumbered(section.title));
}

// manuals: help-page.js readManuals(). Returns every guide section by anchor, with its product's name.
export function guideSections(manuals) {
  const sections = new Map();
  for (const { info, manual, gettingStarted } of manuals) {
    for (const sidecar of [manual, gettingStarted].filter(Boolean)) {
      let chapter = "";
      for (const [index, section] of sidecar.sections.entries()) {
        const title = unnumbered(section.title);
        if (section.level === 2) chapter = title;
        const guide = sidecar === gettingStarted ? "Getting Started" : "";
        const parent = section.level > 2 ? chapter : "";
        sections.set(section.anchor, {
          title,
          product: info.name,
          url: sitePath(section.url),
          within: [guide, parent].filter((part) => part && part !== title).join(", "),
          text: section.text,
          parts: section.text ? [] : partsOf(sidecar.sections, index),
        });
      }
    }
  }
  return sections;
}

// The guide sections an article links, as [{ title, product, url }].
export function articleGuideLinks(id, sections) {
  return (GUIDE_SECTIONS_BY_ARTICLE[id] || []).map((anchor) => {
    const section = sections.get(anchor);
    if (!section) throw new Error(`knowledge-base.js: article ${id} names the guide section ${anchor}, which no guide holds`);
    return { title: section.title, product: section.product, url: section.url };
  });
}

const GUIDE_LINKS_START = "<!-- guide-links:start -->";
const GUIDE_LINKS_END = "<!-- guide-links:end -->";

// Put the "In the guide" links at the foot of the article's text, or replace the links already there.
export function withGuideLinks(html, id, sections) {
  let page = html;
  const start = page.indexOf(GUIDE_LINKS_START);
  if (start !== -1) {
    const end = page.indexOf(GUIDE_LINKS_END, start);
    if (end === -1) throw new Error(`knowledge-base.js: articles/${id}.html has a guide links start marker and no end marker`);
    page = page.slice(0, page.lastIndexOf("\n", start)) + page.slice(end + GUIDE_LINKS_END.length);
  }
  const links = articleGuideLinks(id, sections);
  if (links.length === 0) return page;
  const foot = ['<p class="citation-check-date">', "<!-- submit-step:start -->", "</article>"].find((one) => page.includes(one));
  if (!foot) throw new Error(`knowledge-base.js: articles/${id}.html has no closing article tag`);
  const lineStart = page.lastIndexOf("\n", page.lastIndexOf(foot)) + 1;
  const block = [
    `        ${GUIDE_LINKS_START}`,
    '        <section class="guide-links" aria-label="In the guide">',
    "          <h3>In the guide</h3>",
    "          <ul>",
    ...links.map(
      (link) => `            <li><a href="../${link.url}">${escapeHtml(link.title)}</a> (${escapeHtml(link.product)} guide)</li>`,
    ),
    "          </ul>",
    "        </section>",
    `        ${GUIDE_LINKS_END}`,
    "",
  ].join("\n");
  return page.slice(0, lineStart) + block + page.slice(lineStart);
}

// Sections that name no task: a reader who searches is past the first and the site links the second.
const UNINDEXED_SECTIONS = new Set(["Contents", "Contact Information"]);
const EXCERPT_LENGTH = 160;

// The opening words of a section, up to its first table: the job when the section states one,
// without the caption of a picture or video above it.
function excerpt(text) {
  const prose = text
    .split(/ ?\| /)[0]
    .replace(/^(\||-|\d+\.)\s+/, "")
    .trim();
  const caption = prose.search(/\b(The job|Where): /);
  const start = caption > 0 && !/[.!?]\s/.test(prose.slice(0, caption)) ? caption : 0;
  const job = prose.slice(start).replace(/^The job: /, "");
  const next = job.search(/\s(- )?(Where|Do|The rule): /);
  const opening = (next === -1 ? job : job.slice(0, next)).replace(/([.:;]) - /g, "$1 ").trim();
  const sentence = opening.charAt(0).toUpperCase() + opening.slice(1);
  if (sentence.length <= EXCERPT_LENGTH) return sentence;
  return `${sentence.slice(0, sentence.lastIndexOf(" ", EXCERPT_LENGTH)).replace(/[,;:.]$/, "")}…`;
}

// A lesson's text repeats its title first, with the unit code in it.
const afterTitle = (lesson) => {
  const name = `${lesson.title.split(": ").pop()}. `;
  const at = lesson.text.indexOf(name);
  return at === -1 ? lesson.text : lesson.text.slice(at + name.length);
};

const productNames = (sections) => [...new Set(sections.map((section) => section.product))].join(", ");

// The one index that search reads. entries: buildKnowledgeBase(); manuals: help-page.js readManuals();
// course: the course sidecar; helpPages: help-page.js helpPageEntries(). A guide or course entry's address and an article's guide links are
// relative to the site root.
export function buildSearchIndex({ entries, manuals, course, helpPages }) {
  const sections = guideSections(manuals);
  const guides = [...sections]
    .filter(([, section]) => !UNINDEXED_SECTIONS.has(section.title))
    .map(([anchor, section]) => ({
      type: "guide",
      id: anchor,
      title: section.title,
      description: excerpt(section.text || section.parts.join(", ")),
      product: section.product,
      within: section.within,
      url: section.url,
      text: section.text,
    }));
  const lessons = course.sections.map((lesson) => ({
    type: "course",
    id: lesson.anchor,
    title: lesson.title,
    description: excerpt(afterTitle(lesson)),
    product: productNames(lesson.anchors.map((anchor) => sections.get(anchor)).filter(Boolean)),
    within: lesson.qualification,
    url: sitePath(lesson.url),
    text: lesson.text,
  }));
  const articles = entries.map((entry) => {
    const links = articleGuideLinks(entry.id, sections);
    return {
      type: "article",
      id: entry.id,
      title: entry.question,
      description: entry.description,
      product: productNames(links),
      url: `articles/${entry.id}.html`,
      category: entry.category,
      keywords: entry.keywords,
      priority: entry.priority,
      guides: links,
    };
  });
  return [...guides, ...helpPages.map((page) => ({ type: "guide", ...page })), ...lessons, ...articles];
}

const SUGGESTED_SEARCHES = ["opening balances", "VAT return", "next year"];

// The search field for a page one folder below the site root, with its suggested searches. The
// knowledge base page answers the search. The parameter is not "q": Google's tag sends the words of an
// address's q, s, search, query or keyword parameter to Google Analytics as a search term.
export function searchField() {
  const suggestions = SUGGESTED_SEARCHES.map(
    (words) => `<a href="../knowledge-base.html?find=${encodeURIComponent(words)}">${escapeHtml(words)}</a>`,
  );
  return `<form class="kb-search-container" role="search" action="../knowledge-base.html" method="get">
            <label for="help-search">Search the guides, the courses and the articles</label>
            <div class="kb-search-row">
              <input type="search" id="help-search" name="find" autocomplete="off" />
              <button type="submit" class="btn-download">Search</button>
            </div>
            <p class="search-suggestions">Suggested searches: ${suggestions.join(", ")}</p>
          </form>`;
}
