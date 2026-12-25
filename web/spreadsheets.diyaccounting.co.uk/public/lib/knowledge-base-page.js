// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 * Knowledge Base Page Controller
 *
 * Loads the search index, handles search, accordion display of articles,
 * links to guide sections and lessons, and category filtering. The search
 * sits in the address (?find=), so a link can open one and Back returns to it.
 */

class KnowledgeBasePage {
  constructor() {
    this.kbSearch = null;
    this.openArticleId = null;
    this.loadedArticles = {}; // Cache: id -> markdown content

    this.searchInput = document.getElementById("kb-search");
    this.searchHint = document.getElementById("search-hint");
    this.articleList = document.getElementById("article-list");
    this.categoryFilter = document.getElementById("category-filter");

    this.init();
  }

  async init() {
    const asked = new URLSearchParams(window.location.search).get("find");
    if (asked && !this.searchInput.value) this.searchInput.value = asked;

    // A person can type before the index arrives, so the listener does not wait for it.
    this.searchInput.addEventListener(
      "input",
      window.debounce(
        function () {
          this.recordSearch();
          this.showResults();
        }.bind(this),
        150,
      ),
    );

    try {
      const response = await fetch("search-index.json");
      if (!response.ok) {
        throw new Error("Failed to load knowledge base: " + response.status);
      }
      this.kbSearch = new window.KBSearch(await response.json());

      // Populate category filter
      this.populateCategories();

      this.showResults();
    } catch (error) {
      console.error("Error loading knowledge base:", error);
      this.articleList.innerHTML = '<div class="no-results"><p>Unable to load knowledge base. Please refresh the page.</p></div>';
      return;
    }

    if (this.categoryFilter) this.categoryFilter.addEventListener("change", this.showResults.bind(this));
  }

  showResults() {
    if (!this.kbSearch) return;
    const query = this.searchInput.value;
    const category = this.categoryFilter ? this.categoryFilter.value : "";
    const results = this.kbSearch.search(query, category || undefined);
    this.openArticleId = null;
    this.render(results);
    this.updateHint(query, results.length);
  }

  recordSearch() {
    const address = new URL(window.location.href);
    const query = this.searchInput.value.trim();
    if (query) address.searchParams.set("find", query);
    else address.searchParams.delete("find");
    window.history.replaceState(null, "", address);
  }

  populateCategories() {
    if (!this.categoryFilter) return;
    const categories = this.kbSearch.getCategories();
    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      const option = document.createElement("option");
      option.value = cat.category;
      option.textContent = this.formatCategory(cat.category) + " (" + cat.count + ")";
      this.categoryFilter.appendChild(option);
    }
  }

  updateHint(query, count) {
    if (!this.searchHint) return;
    if (!query.trim()) {
      this.searchHint.textContent =
        this.categoryFilter && this.categoryFilter.value ? "Showing " + count + " in this category" : "Showing featured articles";
    } else if (count === 0) {
      this.searchHint.textContent = "No results. Try different words.";
    } else {
      this.searchHint.textContent = count + " result" + (count === 1 ? "" : "s");
    }
  }

  render(articles) {
    if (articles.length === 0) {
      this.articleList.innerHTML =
        '<div class="no-results">' +
        "<p>No guide, course or article matches your search.</p>" +
        '<p>Try different words, or <button class="link-button" id="clear-search">show the featured articles</button></p>' +
        "</div>";
      const clearBtn = document.getElementById("clear-search");
      if (clearBtn) {
        clearBtn.addEventListener(
          "click",
          function () {
            this.searchInput.value = "";
            if (this.categoryFilter) this.categoryFilter.value = "";
            this.recordSearch();
            this.showResults();
            this.searchInput.focus();
          }.bind(this),
        );
      }
      return;
    }

    let html = "";
    for (let i = 0; i < articles.length; i++) {
      const article = articles[i];
      if (article.type !== "article") {
        html += this.renderLink(article);
        continue;
      }
      html += '<div class="kb-item" data-id="' + this.escapeAttr(article.id) + '">';
      html +=
        '<button class="kb-question" aria-expanded="false">' +
        '<span class="kb-category-badge">' +
        this.formatCategory(article.category) +
        "</span>" +
        '<span class="kb-question-text">' +
        this.escapeHtml(article.title) +
        this.renderSource(article, "Article") +
        "</span>" +
        '<svg class="kb-chevron" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="M6 9l6 6 6-6"/>' +
        "</svg>" +
        "</button>";
      // Show short description; full content loaded on expand
      const desc = article.description
        ? "<p>" + this.escapeHtml(article.description) + "</p>"
        : '<p class="kb-loading">Loading article...</p>';
      html += '<div class="kb-answer" hidden data-loaded="false">' + desc + "</div>";
      html += "</div>";
    }

    this.articleList.innerHTML = html;

    // Accordion click handlers
    const buttons = this.articleList.querySelectorAll(".kb-question");
    for (let j = 0; j < buttons.length; j++) {
      buttons[j].addEventListener("click", this.toggleArticle.bind(this));
    }
  }

  // A guide section or a lesson opens on its own page.
  renderLink(entry) {
    const kind = entry.type === "guide" ? "Guide" : "Course";
    return (
      '<div class="kb-item">' +
      '<a class="kb-result" href="' +
      this.escapeAttr(entry.url) +
      '"><span class="kb-category-badge">' +
      kind +
      '</span><span class="kb-question-text">' +
      '<span class="kb-result-title">' +
      this.escapeHtml(entry.title) +
      "</span>" +
      this.renderSource(entry, kind) +
      (entry.description ? '<span class="kb-result-description">' + this.escapeHtml(entry.description) + "</span>" : "") +
      "</span></a></div>"
    );
  }

  // What the result is, for which product, and the chapter that holds it.
  renderSource(entry, kind) {
    const what = entry.product ? kind + " for " + entry.product : kind;
    return '<span class="kb-result-source">' + this.escapeHtml(entry.within ? what + ": " + entry.within : what) + "</span>";
  }

  // The links that the article's own page holds; its Markdown source does not carry them.
  renderGuideLinks(id) {
    const entry = this.kbSearch.featured.find((article) => article.id === id);
    if (!entry || entry.guides.length === 0) return "";
    const items = entry.guides.map(
      (guide) =>
        '<li><a href="' +
        this.escapeAttr(guide.url) +
        '">' +
        this.escapeHtml(guide.title) +
        "</a> (" +
        this.escapeHtml(guide.product) +
        " guide)</li>",
    );
    return '<section class="guide-links" aria-label="In the guide"><h3>In the guide</h3><ul>' + items.join("") + "</ul></section>";
  }

  toggleArticle(event) {
    const button = event.currentTarget;
    const item = button.closest(".kb-item");
    const id = item.dataset.id;
    const answer = item.querySelector(".kb-answer");
    const isOpen = button.getAttribute("aria-expanded") === "true";

    // Close previously open item
    if (this.openArticleId && this.openArticleId !== id) {
      const prev = this.articleList.querySelector('[data-id="' + this.openArticleId + '"]');
      if (prev) {
        prev.querySelector(".kb-question").setAttribute("aria-expanded", "false");
        prev.querySelector(".kb-answer").hidden = true;
      }
    }

    button.setAttribute("aria-expanded", !isOpen);
    answer.hidden = isOpen;
    this.openArticleId = isOpen ? null : id;

    // Lazy-load full article content on first expand
    if (!isOpen && answer.dataset.loaded === "false") {
      this.loadArticleContent(id, answer);
    }
  }

  loadArticleContent(id, answerEl) {
    // Check cache first
    if (this.loadedArticles[id]) {
      answerEl.innerHTML = this.loadedArticles[id].html
        ? this.loadedArticles[id].content
        : this.renderMarkdown(this.loadedArticles[id].content) + this.renderGuideLinks(id);
      answerEl.dataset.loaded = "true";
      return;
    }

    answerEl.innerHTML = '<p class="kb-loading">Loading article...</p>';
    const self = this;
    const encodedId = encodeURIComponent(id);

    // Try .md first, fall back to .html for articles without markdown source
    fetch("articles/" + encodedId + ".md")
      .then(function (response) {
        if (!response.ok) throw new Error("Not found");
        return response.text();
      })
      .then(function (markdown) {
        self.loadedArticles[id] = { content: markdown, html: false };
        answerEl.innerHTML = self.renderMarkdown(markdown) + self.renderGuideLinks(id);
        answerEl.dataset.loaded = "true";
      })
      .catch(function () {
        // Fall back to .html — extract content from <article class="kb-article">
        fetch("articles/" + encodedId + ".html")
          .then(function (response) {
            if (!response.ok) throw new Error("Not found");
            return response.text();
          })
          .then(function (htmlText) {
            const parser = new DOMParser();
            const doc = parser.parseFromString(htmlText, "text/html");
            const article = doc.querySelector(".kb-article");
            if (!article) throw new Error("No article element");
            // Remove the h2 title and category badge (already shown in the accordion header)
            const title = article.querySelector("h2");
            if (title) title.remove();
            const badge = article.querySelector(".kb-category-badge");
            if (badge) badge.remove();
            for (const link of article.querySelectorAll("a[href]")) link.setAttribute("href", self.articleLink(link.getAttribute("href")));
            for (const image of article.querySelectorAll("img[src]"))
              image.setAttribute("src", self.articleLink(image.getAttribute("src")));
            const content = article.innerHTML;
            self.loadedArticles[id] = { content: content, html: true };
            answerEl.innerHTML = content;
            answerEl.dataset.loaded = "true";
          })
          .catch(function () {
            answerEl.innerHTML = '<p>Unable to load article. <a href="articles/' + encodedId + '.html">View article</a></p>';
          });
      });
  }

  formatCategory(cat) {
    const labels = {
      "bookkeeping": "Bookkeeping",
      "sole-trader": "Sole Trader",
      "company-accounts": "Company Accounts",
      "company-formation": "Company Formation",
      "vat": "VAT",
      "expenses": "Expenses & Allowances",
      "payroll": "Payroll & PAYE",
      "taxi": "Taxi Driver",
      "financial-planning": "Financial Planning",
      "tax": "Tax",
      "general": "General",
      "guide": "Guides",
      "course": "Courses",
    };
    return labels[cat] || cat;
  }

  escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  escapeAttr(str) {
    return str.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // An article's links are relative to articles/, one folder below this page.
  articleLink(address) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return address;
    return address.startsWith("../") ? address.slice(3) : "articles/" + address;
  }

  renderMarkdown(text) {
    // An article's file starts with its licence, one comment to a line.
    const lines = text.split("\n").filter((line) => !line.startsWith("<!--"));
    const result = [];
    let inList = false;
    let listType = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Numbered list
      if (/^\d+\.\s+/.test(line.trim())) {
        if (!inList || listType !== "ol") {
          if (inList) result.push("</" + listType + ">");
          inList = true;
          listType = "ol";
          result.push("<ol>");
        }
        const content = line.trim().replace(/^\d+\.\s+/, "");
        result.push("<li>" + this.renderInline(content) + "</li>");
        continue;
      }

      // Unordered list
      if (line.trim().indexOf("- ") === 0) {
        if (!inList || listType !== "ul") {
          if (inList) result.push("</" + listType + ">");
          inList = true;
          listType = "ul";
          result.push("<ul>");
        }
        const ulContent = line.trim().substring(2);
        result.push("<li>" + this.renderInline(ulContent) + "</li>");
        continue;
      }

      // End list if current line is not a list item
      if (inList && line.trim() !== "") {
        result.push("</" + listType + ">");
        inList = false;
        listType = null;
      }

      // Empty line
      if (line.trim() === "") {
        if (inList) {
          result.push("</" + listType + ">");
          inList = false;
          listType = null;
        }
        continue;
      }

      // The article's title is the button above it, so its own headings start at h3
      const heading = line.trim().match(/^(#{2,4})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length + 1;
        result.push("<h" + level + ">" + this.renderInline(heading[2]) + "</h" + level + ">");
        continue;
      }

      // Regular paragraph
      if (!inList) {
        result.push("<p>" + this.renderInline(line.trim()) + "</p>");
      }
    }

    if (inList) {
      result.push("</" + listType + ">");
    }

    return result.join("\n");
  }

  // Code is kept as it is written; everything else can hold bold, italic, images and links.
  renderInline(text) {
    return text
      .replace(/</g, "&lt;")
      .split(/(`[^`]+`)/)
      .map((part) => (/^`[^`]+`$/.test(part) ? "<code>" + part.slice(1, -1) + "</code>" : this.renderEmphasisAndLinks(part)))
      .join("");
  }

  renderEmphasisAndLinks(text) {
    return text
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, address) => {
        return '<img src="' + this.escapeAttr(this.articleLink(address)) + '" alt="' + this.escapeAttr(alt) + '" loading="lazy" />';
      })
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, address) => {
        const link = this.articleLink(address);
        const elsewhere = link === address ? ' target="_blank" rel="noopener"' : "";
        return '<a href="' + this.escapeAttr(link) + '"' + elsewhere + ">" + label + "</a>";
      })
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  }
}

// Initialise on page load
if (document.getElementById("article-list")) {
  const kbPageInstance = new KnowledgeBasePage();
  window.kbPageInstance = kbPageInstance;
}
