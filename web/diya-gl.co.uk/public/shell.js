// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// diya-gl/shell.js
//
// The DIYA-GL page shell: state, the empty state, the file picker and drop
// zone, deep links, autosave, undo, the toast, the drift walker and the four
// shared views (Summary, Checks, Book and the month-in-a-year table). Which views a page carries, how its month rows
// group and what its snapshot holds come from the product manifest
// (books/products/<id>.js) the page names in body[data-product]; the shell
// mounts that manifest and can mount another when a file sniffs as a
// different product. Every figure it renders comes from the snapshot data.js
// computes (window.DIYA_GL_SNAPSHOT); every change it makes goes out
// through edits.js, which reaches the engine's own edit functions. This
// file imports no engine module of its own.

(function () {
  "use strict";

  var SNAPSHOT = null;
  var active = null;

  // The same GA4 sender every other page on the site uses. gtag comes from
  // lib/analytics.js, which the DIYA-GL pages load beside consent-banner.js
  // like the rest of the site; an ad blocker or a load before gtag has
  // finished registering can still leave it undefined, so this stays a
  // silent no-op rather than a thrown error either way.
  function trackEvent(eventName, params) {
    if (typeof gtag === "function") gtag("event", eventName, params);
  }

  // diya-gl-events.js publishes these builders on window; each call is
  // guarded so a book still loads, saves and prompts even if that script
  // has not run for some reason.
  function sendBookLoadedEvent(product, rawSourceKind) {
    if (typeof window.buildBookLoadedEvent !== "function") return;
    var event = window.buildBookLoadedEvent(product, rawSourceKind);
    trackEvent(event.name, event.params);
  }

  function sendBookSavedEvent(product, format) {
    if (typeof window.buildBookSavedEvent !== "function") return;
    var event = window.buildBookSavedEvent(product, format);
    trackEvent(event.name, event.params);
  }

  function sendDonationPromptEvent(prompt, action) {
    if (typeof window.buildDonationPromptEvent !== "function") return;
    var event = window.buildDonationPromptEvent(prompt, action);
    trackEvent(event.name, event.params);
  }

  var state = {
    loaded: false,
    view: "year",
    openMonth: null,
    newBookFormOpen: false,
    // What the new-book form holds while the kind of business changes: values by field name.
    newBookDraft: {},
    companyBookStart: null,
    // The kind of business chosen on the start page: a product id, or null where the page asks.
    // It gives the new-book form its fields and the examples their list.
    startKind: null,
    // Set while a link opens a book: that book adds no step to the history.
    openingFromLink: false,
    // Set when the next book shown was opened from the start page, which keeps a step of its own.
    startPageStep: false,
    startOfflineOpen: false,
    // The books kept in this browser, latest first, as autosave.js's listBooks gives them.
    savedBooks: [],
    // The id the live book is kept under in this browser; null until its first save.
    bookId: null,
    // Names the open book in each step of the history, whatever its address says.
    loadKey: null,
    // The query of the address the open book was last drawn at.
    drawnSearch: null,
    // Set when an opened saved book was already changed before this
    // session picked it up; isEdited() adds what this session has done.
    editedAtLoad: false,
    // The live book: D as the page currently holds it. Every edit replaces
    // state.lines with the array edits.js returned and recomputes the
    // whole book from it -- there is no incremental update.
    book: null,
    lines: null,
    context: null,
    bookChecks: [],
    openHelper: null,
    // What is chosen for each purchase in the check on bought assets, by entry number, until it is saved.
    assetAnswers: {},
    committing: false,
    // Changes made while another is being worked out, in the order they were made.
    waitingEdits: [],
    focusEntry: null,
    focusField: null,
    // The journal whose add row takes the focus once the line just added is drawn.
    focusAddJournal: null,
    heldFocus: null,
    // Where the focus goes when a phone's sheet closes because its line has moved.
    focusAfterSheet: null,
    // One bag per view id, created on first use and emptied on every load.
    views: {},
    // The format of this session's first download: the donation line shows
    // under that button on the Book tab from then on.
    donationAfter: null,
    // The lines that the last spreadsheet package does not hold: { bookId, html }.
    workbookLeftOut: null,
    // When the autosave last wrote the live book to this browser.
    autosavedAt: null,
    // True from the start of a save to this browser until its answer, and after one that failed.
    autosaving: false,
    autosaveFailed: false,
    // Set when the open book was read from a workbook, until the reader closes the note about it.
    fromWorkbook: false,
    autosaveDone: null, // the last autosave, resolved once the browser has answered
    // The download being made, { format, startedAt }, which its button shows until it ends.
    makingDownload: null,
    // The quick entry (summary-entry.js) the address opened, until the reader opens the book.
    summaryEntry: null,
    // The address's ?summary= link when it could not be read: the start page says why.
    summaryEntryError: null,
    // The { bookId, product } of an ?open= link that this browser and the account did not hold:
    // the start page says so.
    openMissing: null,
    // The VAT return that a link opened on a page of its own (filing-view.js): { from, to, source, kept,
    // hasOtherCopy, fromAssistant, campaign, clientId, chatBoxes }, and once it is worked out, ready.
    filing: null,
    // Gives the filing that the next book to load opens at, for a link to the filing view.
    arrivingFiling: null,
    // What a link opened when this page kept its book before a sign-in, for the page after it.
    keptArrival: null,
    // The { kind, filing } of a filing link that opened no book: a panel says why.
    linkFailure: null,
    // The VAT return on Submit the address came from (?return=vat&from=&to=): the book shows a
    // band that files that period again in this tab.
    returnTo: null,
  };

  // Embedded in Submit, or anonymous on diya-gl.co.uk (mode.js). The offline runner carries no
  // cloud-config.js: it has no Submit to link to, so it keeps its own downloads and its books.
  var mode = window.DiyaGlMode;

  function savesToSubmit() {
    return !mode.embedded && !!window.DIYA_GL_CLOUD_CONFIG;
  }

  var DOWNLOAD_ON_SUBMIT = "DIY Accounting Submit makes the download, after you sign in.";

  // A person under /accounting/ is on Submit already, so a filing opens one of its forms.
  var FILING_WORDS = mode.embedded
    ? {
        heading: "File from this book",
        figures:
          "The figures are worked out in this browser. They go to the form inside it, with your entries when they fit, and nothing is sent to a server until you send the return.",
        open: "Open the form in a new tab",
        openChecked: "Open the form with these figures in a new tab",
        check: " Check the figures, then open the form.",
        opening: "Opening your VAT return…",
        needs: "To file, you need ",
      }
    : {
        heading: "Send to Submit",
        figures:
          "The figures are worked out in this browser. They go to Submit's form inside it, with your entries when they fit, and nothing is sent to a server until you send the return.",
        open: "Open Submit in a new tab",
        openChecked: "Open Submit with these figures in a new tab",
        check: " Check the figures, then open Submit.",
        opening: "Opening your VAT return on Submit…",
        needs: "To file, you sign in to Submit and need ",
      };

  var loadedSourceName = null; // the file the book was last opened from, named to Submit in a handoff
  var els = {};

  document.addEventListener("DOMContentLoaded", init);
  document.addEventListener("click", onFilingClick);

  // ============================== boot and mount ==============================

  function init() {
    els.app = document.getElementById("app");
    els.topbarTitle = document.getElementById("app-title");
    els.sheetTabs = document.getElementById("sheet-tabs");
    els.viewRoot = document.getElementById("view-root");
    els.appBody = document.querySelector(".app-body");
    els.toast = document.getElementById("toast");
    els.undoBtn = document.getElementById("undo-btn");
    els.redoBtn = document.getElementById("redo-btn");
    els.fileMenu = document.getElementById("file-menu");
    els.fileMenuBtn = document.getElementById("file-menu-btn");
    els.saveStatus = document.getElementById("save-status");

    bindGlobalControls();
    window.DiyaGlAutosave.onOtherTabChange(onOtherTabChange);
    window.addEventListener("popstate", onHistoryStep);
    // Back from Submit can show the page as it was left, with its File buttons off.
    window.addEventListener("pageshow", function (event) {
      if (event.persisted && state.filing) render();
    });

    var productId = document.body.dataset.product;
    var manifest = window.DiyaGlProducts && window.DiyaGlProducts[productId];
    if (!manifest)
      throw new Error("body[data-product] names " + JSON.stringify(productId) + ", and no products/" + productId + ".js is loaded.");
    mount(manifest).then(function () {
      if (document.body.hasAttribute("data-ask-kind")) {
        state.startKind = null;
        render();
      }
      var deepLink = parseDeepLinkParams();
      state.returnTo = deepLink.returnTo;
      if (mode.embedded) bootEmbedded(deepLink);
      else checkForSavedBook().then(bootLink.bind(null, deepLink));
    });
  }

  // A link carrying ?example=... loads that book on its own -- it never
  // writes the autosave record, so whatever a reader had saved stays
  // untouched and is still offered the next time they arrive without a
  // link. The saved-book check runs first on every arrival; a link
  // arrival shows no offer, and a plain arrival shows it on the start
  // page.
  function bootLink(deepLink) {
    var namesBook = deepLink.open !== null || deepLink.book !== null || deepLink.bookUrl || deepLink.example;
    if (deepLink.filing && (!namesBook || deepLink.filing.isCut)) {
      showLinkFailure("damaged", deepLink);
      return;
    }
    state.openingFromLink = !deepLink.summary && !!(namesBook || (deepLink.company && deepLink.company.yearEnd));
    if (deepLink.summary) {
      window.DiyaGlSummaryEntry.whenOffered(deepLink.summary, function (offered) {
        if (state.loaded) return;
        if (offered) bootSummaryEntry(deepLink.summary, deepLink.book, deepLink.open);
        else bootLink(Object.assign({}, deepLink, { summary: null }));
      });
    } else if (deepLink.open !== null) {
      bootFromOpenLink(deepLink);
    } else if (deepLink.book !== null) {
      bootFromBookFragment(deepLink);
    } else if (deepLink.bookUrl) {
      bootFromBookUrl(deepLink);
    } else if (deepLink.company) {
      bootFromCompanyLink(deepLink);
    } else if (deepLink.newBook) {
      bootNewBookLink(deepLink.newBook);
    } else if (deepLink.example) {
      bootFromDeepLink(deepLink);
    } else if (!state.loaded) {
      renderSavedBooksInPlace();
    }
  }

  // Under Submit's /accounting/ the pages need its sign-in, which returns to the path and the
  // query and drops the fragment. So a book in the fragment is kept in this browser first and the
  // address names it as ?open=<bookId>; then Submit's scripts load, and draw the sign-in panel for
  // a person who is signed out. The rest of the address waits for the sign-in.
  function bootEmbedded(deepLink) {
    if (window.DiyaGlFilingLink) window.DiyaGlFilingLink.keepFiling(window.location.hash, deepLink.open);
    var arrival = deepLink.book === null ? Promise.resolve() : keepArrivingBook(deepLink);
    return arrival.then(function () {
      var link = parseDeepLinkParams();
      return mode
        .loadSubmitScripts()
        .then(checkForSavedBook)
        .then(function () {
          // A person who picked a file or an example while the scripts loaded has their book.
          if (state.loaded) return;
          if (mode.isSignedIn()) bootLink(link);
          else renderSavedBooksInPlace();
        });
    });
  }

  // Keeps the #book= of the address in this browser and names it in the address. A link that does
  // not read, or a browser that keeps nothing, leaves the address as it is for bootLink.
  function keepArrivingBook(deepLink) {
    return readBookFragment(deepLink.book)
      .then(function (arrived) {
        return keepArrivedBook(arrived).then(function (arrival) {
          if (!arrival.kept) return;
          state.keptArrival = { bookId: arrived.bookId, source: sourceOfLink(deepLink), hasOtherCopy: arrival.hasOtherCopy };
          clearBookFragmentFromUrl();
          setQuery({ open: arrived.bookId });
        });
      })
      .catch(function (error) {
        console.warn("The book in the link was not kept:", error);
      });
  }

  // Keeps a book that a link brought, under its id, for diya-gl.co.uk and for /accounting/. A
  // different copy under that id first moves to a new one, so it stays in the list of this browser.
  // Resolves { kept, hasOtherCopy, savedAt, replaced }: replaced is the site's one other book, whose
  // place this one took.
  function keepArrivedBook(arrived) {
    var store = window.DiyaGlAutosave;
    var record = {
      bookId: arrived.bookId,
      book: arrived.book,
      lines: arrived.lines,
      source: { kind: "link", label: arrived.book.entityInformation.organizationIdentifier, product: arrived.product },
      savedAt: new Date().toISOString(),
    };
    return store
      .loadBook(arrived.bookId)
      .then(function (held) {
        return !!held && store.hasUnsavedChanges(arrived.bookId, held, arrived);
      })
      .then(function (differs) {
        if (differs) store.keepCopyAside(arrived.bookId);
        var saving = savesToSubmit()
          ? store.saveAsOnlyBook(record)
          : store.saveBook(record).then(function (saved) {
              return { saved: saved, replaced: null };
            });
        return saving.then(function (result) {
          if (result.saved && arrived.isNamed) store.noteNamedOnSubmit(arrived.bookId);
          return { kept: result.saved, hasOtherCopy: result.saved && differs, savedAt: record.savedAt, replaced: result.replaced };
        });
      });
  }

  // A link from an assistant says so in its campaign tags. A saved book comes by its address.
  function sourceOfLink(deepLink) {
    if (deepLink.bookUrl) return "account";
    return isFromAssistant() ? "chat" : "link";
  }

  function isFromAssistant() {
    return new URLSearchParams(window.location.search).get("utm_medium") === "mcp";
  }

  // The { bookId, isNamed, product, book, lines } of a #book= link, under the id it names
  // (isNamed) or a new one.
  function readBookFragment(data) {
    return decodeBookFragment(data).then(function (document) {
      var sniffing = document.book
        ? window.DiyaGlLoader.sniff(new File([JSON.stringify(document.book)], "book.json", { type: "application/json" }))
        : window.DiyaGlLoader.sniffBookText("Shared link", document.toml, document.lines);
      return sniffing.then(function (sniffed) {
        return {
          bookId: bookIdOf(document) || window.DiyaGlAutosave.newBookId(),
          isNamed: bookIdOf(document) !== null,
          product: sniffed.productId,
          book: sniffed.book,
          lines: sniffed.lines,
        };
      });
    });
  }

  // The id a book link names, or null for none, or for one this page does not write.
  function bookIdOf(document) {
    var pattern = window.DiyaGlSubmitHandoff.BOOK_ID_PATTERN;
    return typeof document.bookId === "string" && pattern.test(document.bookId) ? document.bookId : null;
  }

  // Sets the parameters given in the address's query, and removes the ones given as null.
  function setQuery(changes) {
    var params = new URLSearchParams(window.location.search);
    Object.keys(changes).forEach(function (key) {
      if (changes[key] === null) params.delete(key);
      else params.set(key, changes[key]);
    });
    var query = params.toString();
    var next = window.location.pathname + (query ? "?" + query : "") + window.location.hash;
    if (next !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, "", next);
      state.drawnSearch = window.location.search;
    }
  }

  var SHARED_VIEWS = { summary: 1, checks: 1, year: 1, book: 1 };

  // The tabs about the book itself, ahead of the product's own views on
  // every page. Book holds everything about the book as a file: where it is
  // kept, the downloads, Submit, opening another and the offline runners.
  var BOOK_VIEWS = [
    { id: "summary", label: "Summary", shared: "summary" },
    { id: "checks", label: "Checks", shared: "checks" },
    { id: "book", label: "Filing and downloads", shared: "book" },
  ];

  function allViews() {
    return BOOK_VIEWS.concat(active.views);
  }

  function validateManifest(manifest) {
    if (!manifest || !Array.isArray(manifest.views) || manifest.views.length === 0) {
      throw new Error("A product manifest needs a views list.");
    }
    manifest.views.forEach(function (view) {
      if (view.shared && SHARED_VIEWS[view.shared]) return;
      if (typeof view.render === "function") return;
      throw new Error('View "' + view.id + '" of manifest "' + manifest.id + '" has neither a shared renderer nor a render() of its own.');
    });
  }

  // Makes the manifest the page's own: its views on the tab strip, its
  // examples and new-book form in the empty state. Rejects, leaving the
  // current manifest in place, when a view has nothing to render it.
  function mount(manifest) {
    try {
      validateManifest(manifest);
    } catch (error) {
      return Promise.reject(error);
    }
    active = manifest;
    state.startKind = manifest.id;
    showStylesheetOf(manifest);
    render();
    return Promise.resolve(manifest);
  }

  // One product's style sheet at a time: each styles the same class names its own way. The sheet
  // in use stays until the new one has loaded.
  function showStylesheetOf(manifest) {
    var links = Array.prototype.filter.call(document.querySelectorAll('link[rel="stylesheet"]'), function (link) {
      return /^(bst|se|taxi|ltd)\.css$/.test(link.getAttribute("href"));
    });
    var own = links.find(function (link) {
      return link.getAttribute("href") === manifest.stylesheet;
    });
    if (!own) return;
    own.disabled = false;
    function showOwnAlone() {
      if (active !== manifest) return;
      links.forEach(function (link) {
        link.disabled = link !== own;
      });
    }
    if (own.sheet) showOwnAlone();
    else own.addEventListener("load", showOwnAlone);
  }

  // The scripts each manifest's views call, in load order. A product's own page lists them.
  var MANIFEST_SCRIPTS = {
    bst: ["products/bst-forms.js"],
    se: ["products/se-forms.js"],
    taxi: ["products/taxi-views.js", "products/taxi-takings.js", "products/taxi-forms.js"],
    ltd: ["products/ltd-ledger.js", "products/ltd-forms.js", "filing-link.js", "lib/company-register.js", "company-book.js"],
  };

  function loadScript(src) {
    if (document.querySelector('script[src="' + src + '"]')) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
      script.addEventListener("load", function () {
        resolve();
      });
      script.addEventListener("error", function () {
        script.remove();
        reject(new Error(src + " did not load."));
      });
      document.head.appendChild(script);
    });
  }

  // The manifest for a product id: the one already on the page, else the
  // script products/<id>.js, the scripts its views call and its stylesheet
  // <id>.css appended to the document. This is how a kind of business chosen
  // on another page's start page, a workbook of another product dropped here
  // and a saved book of another product mount that product's views.
  function loadManifest(id) {
    if (window.DiyaGlProducts && window.DiyaGlProducts[id]) return Promise.resolve(window.DiyaGlProducts[id]);
    var src = "products/" + id + ".js";
    return loadScript(src).then(function () {
      var manifest = window.DiyaGlProducts && window.DiyaGlProducts[id];
      if (!manifest) throw new Error(src + " did not define DiyaGlProducts." + id);
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = manifest.stylesheet || id + ".css";
      document.head.appendChild(link);
      return (MANIFEST_SCRIPTS[id] || [])
        .reduce(function (loading, sibling) {
          return loading.then(function () {
            return loadScript(sibling);
          });
        }, Promise.resolve())
        .then(function () {
          return manifest;
        });
    });
  }

  function ensureManifest(id) {
    return loadManifest(id).then(function (manifest) {
      return manifest === active ? manifest : mount(manifest);
    });
  }

  // The saved-book check runs after the first render so the picker appears
  // immediately; the list of saved books joins it once the check resolves
  // and the caller renders. A blocked or missing IndexedDB resolves to an
  // empty list (autosave.js's own degrade contract), so this never blocks
  // or errors the empty state.
  function checkForSavedBook() {
    return window.DiyaGlAutosave.listBooks().then(function (books) {
      state.savedBooks = books;
    });
  }

  // ============================== view state ==============================

  function viewState(id, init) {
    if (!state.views[id]) state.views[id] = typeof init === "function" ? init() : Object.assign({}, init);
    return state.views[id];
  }

  function yearState() {
    return viewState("year", function () {
      return { entriesOpen: true, allCategories: loadAllCategoriesPreference(), addDraft: {}, journal: null, sort: {}, search: "" };
    });
  }

  // ============================== deep links ==============================
  // ?example=<id> loads the named example the moment the page boots, using
  // the same loader the example buttons use. &view=<data-view id> and
  // &month=YYYY-MM land on a view or an open month once it has loaded.
  // #book=<data> carries a whole book in the fragment (see
  // app/lib/diya-gl-link.js for the format) and loads it through the same
  // path an uploaded file takes, never writing the autosave record; the
  // fragment leaves the address bar once the load has finished.
  // ?book=<url> fetches a book from an allow-listed host (link-hosts.js) and
  // loads it the same way, then drops book from the query string.
  // ?company=<number> opens the Ltd page's "New book from a company" for that company, and
  // &yearEnd=YYYY-MM-DD builds the book for that period straight away.
  // ?new=1&yearEnd=YYYY-MM-DD opens the new book form for the year that ends then.
  // &clientId=<id> beside ?open= under /accounting/ names the practice's client whose book it is.
  // ?download=package or ?download=book beside ?open= starts that download of the book.
  // Unknown view/month values are ignored; an unknown example shows the
  // start page with a message naming the ids the manifest knows.
  // step is the history step this address belongs to, which a reload keeps.

  function parseDeepLinkParams() {
    var params = new URLSearchParams(window.location.search);
    return {
      step: window.history.state && window.history.state.loadKey ? window.history.state : null,
      book: bookFragmentData(),
      bookUrl: params.get("book"),
      example: params.get("example") || null,
      view: params.get("view") || null,
      month: params.get("month") || null,
      download: params.get("download"),
      company: active && active.newBookFromCompany ? companyFromLinkParams(params) : null,
      newBook: params.get("new") === "1" ? { yearEnd: parseRealDate(params.get("yearEnd") || "") } : null,
      open: params.get("open"),
      clientId: window.DiyaGlSubmitHandoff.clientIdFrom(params),
      product: params.get("product"),
      summary: active && window.DiyaGlSummaryEntry ? window.DiyaGlSummaryEntry.parseParams(window.location.search, active) : null,
      returnTo: window.DiyaGlSubmitHandoff.returnFromParams(window.location.search),
      filing: filingFromLinkParams(params),
    };
  }

  // ?view=file-vat&to=YYYY-MM-DD opens the VAT return for the quarter that ends then on a page of its
  // own. &from=YYYY-MM-DD opens the period from that day instead, such as the first one of a business
  // that registered inside a quarter. The fragment can name the book of a ?book= address (bookId), the practice's client it
  // belongs to (clientId), and the nine boxes that the chat showed (boxes). A page with no Submit to
  // file with, such as the offline runner, has no such view.
  function filingFromLinkParams(params) {
    var to = parseRealDate(params.get("to") || "");
    var from = parseRealDate(params.get("from") || "");
    if (!window.DiyaGlFilingView || !window.DIYA_GL_CLOUD_CONFIG) return null;
    if (params.get("view") !== window.DiyaGlFilingView.VIEW || !to || (params.has("from") && !from)) return null;
    var fragment = fragmentParams();
    var campaign = params.get("utm_source") || "";
    var chatBoxes = fragment.has("boxes") ? readBoxes(fragment.get("boxes")) : null;
    return {
      from: from,
      to: to,
      fromAssistant: isFromAssistant(),
      campaign: /^[A-Za-z0-9_-]{1,40}$/.test(campaign) ? campaign : null,
      clientId: window.DiyaGlSubmitHandoff.clientIdFrom(fragment),
      chatBoxes: chatBoxes,
      // The link names the chat's figures and they do not read, so the page could not compare them.
      isCut: fragment.has("boxes") && !chatBoxes,
    };
  }

  // The query that opens the filing view on a filing's period.
  function filingQuery(filing) {
    return Object.assign({ view: window.DiyaGlFilingView.VIEW }, filing.from && { from: filing.from }, { to: filing.to });
  }

  // "5610.00,0.00,…": the boxes 1 to 9 in order, with their signs. Null for anything else.
  function readBoxes(text) {
    var figures = text.split(",");
    var isWhole =
      figures.length === 9 &&
      figures.every(function (figure) {
        return /^-?\d+\.\d\d$/.test(figure);
      });
    return isWhole ? figures.map(Number) : null;
  }

  var BOOK_FRAGMENT_KEY = "book";
  var FILING_FRAGMENT_KEYS = [BOOK_FRAGMENT_KEY, "bookId", "clientId", "boxes"];
  var MAX_BOOK_FRAGMENT_BYTES = 25 * 1024 * 1024;

  function fragmentParams() {
    return new URLSearchParams(window.location.hash.replace(/^#/, ""));
  }

  function bookFragmentData() {
    return fragmentParams().get(BOOK_FRAGMENT_KEY);
  }

  function clearBookFragmentFromUrl() {
    clearFragmentKeys([BOOK_FRAGMENT_KEY]);
  }

  function clearFragmentKeys(keys) {
    var params = fragmentParams();
    var held = keys.filter(function (key) {
      return params.has(key);
    });
    if (!held.length) return;
    held.forEach(function (key) {
      params.delete(key);
    });
    var rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + (rest ? "#" + rest : ""));
  }

  // base64url of deflate-raw of UTF-8 JSON: Submit's { bookId, product,
  // book } or a share link's { toml, lines }, the reverse of
  // encodeBookFragment. Each way it can fail throws a message naming the
  // problem, which the empty state shows.
  async function decodeBookFragment(data) {
    if (typeof DecompressionStream !== "function") {
      throw linkError("browser", "This browser cannot open a book link: it has no DecompressionStream.");
    }
    if (data === "" || !/^[A-Za-z0-9_-]+$/.test(data)) {
      throw new Error("The book link is damaged: its data is not base64url text.");
    }
    var padded = data.replace(/-/g, "+").replace(/_/g, "/");
    while (padded.length % 4) padded += "=";
    var compressed = Uint8Array.from(atob(padded), function (ch) {
      return ch.charCodeAt(0);
    });
    var text;
    try {
      var reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      var chunks = [];
      var size = 0;
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        size += step.value.byteLength;
        if (size > MAX_BOOK_FRAGMENT_BYTES) {
          await reader.cancel();
          throw new Error("The book link expands to more than 25 MB, more than this page reads.");
        }
        chunks.push(step.value);
      }
      text = await new Blob(chunks).text();
    } catch (error) {
      if (/25 MB/.test(error.message)) throw error;
      throw new Error("The book link is damaged: its data does not decompress.");
    }
    var document;
    try {
      document = JSON.parse(text);
    } catch (error) {
      throw new Error("The book link is damaged: its data is not JSON.");
    }
    var carriesText = document && typeof document.toml === "string" && typeof document.lines === "string";
    var carriesBook = document && document.book && typeof document.book === "object";
    if (!carriesText && !carriesBook) {
      throw new Error("The book link is damaged: it carries no book.toml and lines.jsonl text, and no book.");
    }
    return document;
  }

  // An error of a link that opened no book. failure names the panel a filing link shows for it.
  function linkError(failure, message) {
    var error = new Error(message);
    error.linkFailure = failure;
    return error;
  }

  // The ?download= values and the format each one saves.
  var DOWNLOAD_PACKAGE = "package";
  var LINK_DOWNLOADS = { package: "package", book: "diya-gl-zip" };

  function clearDownloadFromQuery() {
    setQuery({ download: null });
  }

  // A link from Submit carries { bookId, product, book }: the book is kept in this browser under
  // its bookId, replacing a record with that id, or under a new id when the link names none (or
  // one this page does not write). A shared link carries { toml, lines } and keeps nothing until
  // the book is changed.
  function bootFromBookFragment(deepLink) {
    var arrival = { source: sourceOfLink(deepLink) };
    expectFiling(deepLink, arrival);
    decodeBookFragment(deepLink.book)
      .then(
        function (document) {
          if (!document.book) {
            return {
              sniffing: window.DiyaGlLoader.sniffBookText("Shared link", document.toml, document.lines),
              loadWith: loadSniffed,
              opts: { skipAutosave: true },
            };
          }
          var file = new File([JSON.stringify(document.book)], "book.json", { type: "application/json" });
          var bookId = bookIdOf(document) || window.DiyaGlAutosave.newBookId();
          return {
            sniffing: window.DiyaGlLoader.sniff(file),
            loadWith: loadSniffedAndKeep(bookId, bookIdOf(document) !== null, arrival),
            opts: { bookId: bookId, skipAutosave: true },
          };
        },
        function (error) {
          return { sniffing: Promise.reject(error), loadWith: loadSniffed, opts: { skipAutosave: true } };
        },
      )
      .then(function (reading) {
        return loadThrough(
          "Opening the book from the link…",
          reading.sniffing,
          reading.loadWith,
          Object.assign({ onLinkFailure: linkFailureOf(deepLink) }, reading.opts),
        );
      })
      .then(function (snapshot) {
        // A panel in place of the book leaves the address, for the person who copies it.
        if (!snapshot && state.linkFailure) return;
        if (!snapshot || !deepLink.filing || arrival.kept) clearFragmentKeys(deepLink.filing ? FILING_FRAGMENT_KEYS : [BOOK_FRAGMENT_KEY]);
        if (snapshot) {
          showArrivedBook(deepLink, snapshot, arrival);
          if (deepLink.download === DOWNLOAD_PACKAGE) runSave(currentBookAndLines(), "package");
        }
        clearDownloadFromQuery();
      });
  }

  // A link to the filing view opens its book there. arrival says how the book came, once it is
  // here. A reload keeps what the step holds of the first arrival.
  function expectFiling(deepLink, arrival) {
    if (!deepLink.filing) return;
    state.arrivingFiling = function () {
      if (deepLink.step && deepLink.step.filing) return deepLink.step.filing;
      return Object.assign({}, deepLink.filing, {
        source: arrival.source,
        kept: !!arrival.kept,
        hasOtherCopy: !!arrival.hasOtherCopy,
      });
    };
  }

  function loadSniffed(sniffed, manifest) {
    return window.DiyaGlLoader.loadSniffed(sniffed, manifest);
  }

  // Loads a link's book and keeps it, with what keepArrivedBook answers added to arrival.
  function loadSniffedAndKeep(bookId, isNamed, arrival) {
    return function (sniffed, manifest) {
      return loadSniffed(sniffed, manifest).then(function (snapshot) {
        return keepArrivedBook({
          bookId: bookId,
          isNamed: isNamed,
          product: manifest.id,
          book: snapshot.book,
          lines: snapshot.lines,
        }).then(function (kept) {
          Object.assign(arrival, kept);
          return snapshot;
        });
      });
    };
  }

  // The page of a book that a link brought, once it is open.
  function showArrivedBook(deepLink, snapshot, arrival) {
    sendBookLoadedEvent(snapshot.source.product, "link");
    if ("kept" in arrival) {
      state.autosavedAt = arrival.kept ? arrival.savedAt : null;
      state.autosaveFailed = !arrival.kept;
      if (arrival.kept) requestStoragePersistence();
    }
    if (!deepLink.filing) showToast("Loaded " + snapshot.businessDetails.organizationIdentifier + " (from a link)");
    applyDeepLinkViewAndMonth(deepLink, snapshot);
    if (arrival.replaced) offerReplacedBook(arrival.replaced);
  }

  // ?open=<bookId>: the book kept in this browser under that id. Under Submit's /accounting/ the
  // browser's copy is also the one Submit's pages keep, and the account's copy (cloud.js) goes
  // before it: with no question, or as the person picks when the browser's copy has changes that
  // the account does not hold. When none holds the book the start page says so. The address goes
  // on naming the open book, so a reload or a sign-in returns to it.
  function bootFromOpenLink(deepLink) {
    var bookId = deepLink.open;
    var pattern = window.DiyaGlSubmitHandoff.BOOK_ID_PATTERN;
    var valid = pattern.test(bookId);
    var arrival = { source: "browser", kept: true, hasOtherCopy: false };
    if (state.keptArrival && state.keptArrival.bookId === bookId) Object.assign(arrival, state.keptArrival);
    expectFiling(deepLink, arrival);
    return (valid ? browserCopyOf(bookId) : Promise.resolve(null))
      .then(function (browserCopy) {
        if (!valid || !mode.embedded) return browserCopy && browserCopy.open();
        return window.DiyaGlCloud.openBookById(bookId, browserCopy, deepLink.clientId).then(function (opened) {
          if (opened === "account") {
            arrival.source = "account-now";
            return SNAPSHOT;
          }
          if (opened === "browser") return browserCopy && browserCopy.open();
          return undefined;
        });
      })
      .then(function (snapshot) {
        // The person left the question about two copies by Back, which shows its own page.
        if (snapshot === undefined) return;
        if (snapshot) {
          applyDeepLinkViewAndMonth(deepLink, snapshot);
          if (LINK_DOWNLOADS[deepLink.download]) runSave(currentBookAndLines(), LINK_DOWNLOADS[deepLink.download]);
          clearDownloadFromQuery();
          return;
        }
        state.openingFromLink = false;
        state.arrivingFiling = null;
        if (!mode.embedded) setQuery({ open: null, product: null });
        state.openMissing = {
          bookId: bookId,
          product: deepLink.product,
          filing: (deepLink.step && deepLink.step.filing) || deepLink.filing,
        };
        render();
        var notice = document.getElementById("open-missing-heading");
        if (notice) notice.focus();
      });
  }

  // What this browser holds under a book id, { book, lines, savedAt, open }: this page's own
  // record, else under Submit's /accounting/ the one a filing form or a receipt keeps, else null.
  function browserCopyOf(bookId) {
    return window.DiyaGlAutosave.loadBook(bookId).then(function (saved) {
      if (saved) {
        return {
          book: saved.book,
          lines: saved.lines,
          savedAt: saved.savedAt,
          open: function () {
            return openSavedBook(bookId);
          },
        };
      }
      return mode.embedded ? submitStoreCopyOf(bookId) : null;
    });
  }

  // A book a filing form or a receipt keeps, read through Submit's own module. It stays in
  // Submit's store; the page keeps its own copy, under the same id, once the book is changed.
  function submitStoreCopyOf(bookId) {
    return import("/lib/book-store.js")
      .then(function (store) {
        return store.readBook(bookId);
      })
      .then(
        function (kept) {
          if (!kept || !kept.book) return null;
          window.DiyaGlAutosave.noteNamedOnSubmit(bookId);
          return window.DiyaGlAutosave.inTodaysFormat(kept.book).then(function (copy) {
            return {
              book: copy.book,
              lines: copy.lines,
              savedAt: kept.receivedAt,
              open: function () {
                return openFromSubmitStore(bookId, kept);
              },
            };
          });
        },
        function (error) {
          console.warn("Submit's books in this browser could not be read:", error);
          return null;
        },
      );
  }

  function openFromSubmitStore(bookId, kept) {
    var file = new File([JSON.stringify(kept.book)], "book.json", { type: "application/json" });
    return loadFromAnySource(file, { bookId: bookId, skipAutosave: true }).then(function (snapshot) {
      if (!snapshot) return null;
      state.autosavedAt = kept.receivedAt;
      renderSaveStatus();
      loadedSourceName = null;
      showToast("Opened " + snapshot.businessDetails.organizationIdentifier + ".");
      return snapshot;
    });
  }

  // The same book under Submit's /accounting/, which also looks in Submit's own store and in the
  // person's account.
  function accountingBookUrl(missing) {
    var handoff = window.DiyaGlSubmitHandoff;
    var product = handoff.PRODUCTS.indexOf(missing.product) !== -1 ? missing.product : active.id;
    var query = { open: missing.bookId };
    if (missing.filing) Object.assign(query, filingQuery(missing.filing));
    if (missing.filing && missing.filing.clientId) query.clientId = missing.filing.clientId;
    return handoff.accountingUrl(window.DIYA_GL_CLOUD_CONFIG.submitOrigin, product, query);
  }

  function renderOpenMissing() {
    var missing = state.openMissing;
    if (!missing) return "";
    var config = window.DIYA_GL_CLOUD_CONFIG;
    var elsewhere = "";
    if (mode.embedded) {
      elsewhere =
        '<p><a class="btn" id="open-missing-accounting" href="' +
        esc(window.DiyaGlSubmitHandoff.accountingUrl(config.submitOrigin)) +
        '">See all your DIYA-GL books</a></p>';
    } else if (window.DiyaGlSubmitHandoff.BOOK_ID_PATTERN.test(missing.bookId)) {
      elsewhere =
        '<p><a class="btn" id="open-missing-submit" href="' +
        esc(accountingBookUrl(missing)) +
        '">Look for it on DIY Accounting Submit</a></p>';
    }
    return (
      '<section class="open-missing" aria-labelledby="open-missing-heading">' +
      '<h3 id="open-missing-heading" tabindex="-1">This DIYA-GL book is not saved in this browser' +
      (mode.embedded ? " or in your account" : "") +
      "</h3>" +
      "<p>It was kept in another browser, or this browser has deleted it. A browser can delete a book saved only in it: " +
      "Safari does after 7 days with no visit to this site, and any browser does when you clear its site data.</p>" +
      elsewhere +
      "<p>If you downloaded the book, open the file.</p>" +
      '<p><button type="button" class="btn btn-primary" id="open-missing-file">Open a DIYA-GL book file</button></p>' +
      "<p>Resident Pro keeps a DIYA-GL book in your account until you delete it, " +
      esc(config.residentProPrice) +
      ".</p>" +
      '<p><a class="btn" id="open-missing-resident-pro" href="' +
      esc(config.submitOrigin + "/bundles.html") +
      '">Resident Pro on DIY Accounting Submit</a></p>' +
      "</section>"
    );
  }

  function clearBookUrlFromQuery() {
    var params = new URLSearchParams(window.location.search);
    if (!params.has("book")) return;
    params.delete("book");
    var rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
  }

  // A diya-gl zip, a diya-gl JSON file or { toml, lines } JSON. The sniffer
  // reads content, so the file name only has to say which of the two shapes
  // the bytes are.
  async function fetchBookFromUrl(checked) {
    var response;
    try {
      response = await fetch(checked.url, { credentials: "omit" });
    } catch (error) {
      throw linkError(
        "unavailable",
        "The book link could not be fetched (" + error.message + "). The link may have expired or the host refused this page.",
      );
    }
    if (!response.ok) {
      throw linkError(
        response.status >= 500 || response.status === 429 ? "unavailable" : "stopped",
        "The book link returned " + response.status + ". The link may have expired.",
      );
    }
    var bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_BOOK_FRAGMENT_BYTES) {
      throw new Error("The book at the link is larger than 25 MB, more than this page reads.");
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      return window.DiyaGlLoader.sniff(new File([bytes], "book.zip"));
    }
    var document;
    try {
      document = JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      document = null;
    }
    if (document && typeof document.toml === "string" && typeof document.lines === "string") {
      return window.DiyaGlLoader.sniffBookText("Shared link", document.toml, document.lines);
    }
    return window.DiyaGlLoader.sniff(new File([bytes], "book.json"));
  }

  function clearNewBookFromQuery() {
    setQuery({ new: null, company: null, yearEnd: null });
  }

  // The form, with the year end filled in: a new book needs its business's name.
  function bootNewBookLink(newBook) {
    clearNewBookFromQuery();
    state.newBookFormOpen = true;
    state.newBookDraft = { yearEnd: newBook.yearEnd || "" };
    render();
    focusNewBook();
  }

  function bootFromCompanyLink(deepLink) {
    clearNewBookFromQuery();
    state.newBookFormOpen = true;
    state.startKind = active.id;
    state.companyBookStart = deepLink.company;
    render();
  }

  function bootFromBookUrl(deepLink) {
    var checked = window.DiyaGlLinkHosts.checkBookUrl(deepLink.bookUrl);
    if (!checked.ok) {
      if (deepLink.filing && !isWebAddress(deepLink.bookUrl)) {
        showLinkFailure("damaged", deepLink);
        return;
      }
      state.openingFromLink = false;
      clearBookUrlFromQuery();
      showEmptyStateMessage(checked.message, true);
      return;
    }
    var arrival = { source: sourceOfLink(deepLink) };
    expectFiling(deepLink, arrival);
    // Only an address that comes with the book's own id keeps the book.
    var bookId = bookIdOf({ bookId: fragmentParams().get("bookId") });
    loadThrough(
      "Opening the book from the link…",
      fetchBookFromUrl(checked),
      bookId ? loadSniffedAndKeep(bookId, true, arrival) : loadSniffed,
      {
        bookId: bookId,
        skipAutosave: true,
        onLinkFailure: linkFailureOf(deepLink),
      },
    ).then(function (snapshot) {
      if (!snapshot && state.linkFailure) return;
      if (!snapshot || !deepLink.filing || arrival.kept) {
        clearBookUrlFromQuery();
        clearFragmentKeys(FILING_FRAGMENT_KEYS);
      }
      if (snapshot) showArrivedBook(deepLink, snapshot, arrival);
    });
  }

  function isWebAddress(text) {
    try {
      return !!new URL(text);
    } catch (error) {
      return false;
    }
  }

  // For a link to the filing view, what loadThrough calls when the link opens no book: a panel says
  // why. An error that is not the link's own keeps the start page's message.
  function linkFailureOf(deepLink) {
    if (!deepLink.filing) return null;
    return function (error) {
      if (!error || !error.linkFailure) return false;
      showLinkFailure(error.linkFailure, deepLink);
      return true;
    };
  }

  function showLinkFailure(kind, deepLink) {
    state.openingFromLink = false;
    state.linkFailure = {
      kind: kind,
      filing: deepLink.filing,
      bookId: deepLink.open || bookIdOf({ bookId: fragmentParams().get("bookId") }),
    };
    render();
    document.getElementById("link-failure-heading").focus();
  }

  function renderLinkFailure() {
    var failure = state.linkFailure;
    var view = window.DiyaGlFilingView;
    var origin = window.DIYA_GL_CLOUD_CONFIG.submitOrigin;
    var inAccount = failure.bookId
      ? accountingBookUrl({ bookId: failure.bookId, product: active.id, filing: failure.filing })
      : window.DiyaGlSubmitHandoff.accountingUrl(origin);
    els.viewRoot.innerHTML = view.renderFailure(failure.kind, inAccount, esc);
    view.bindFailure(els.viewRoot, {
      retry: function () {
        window.location.reload();
      },
      copyAddress: function () {
        return copyText(window.location.href);
      },
      openFile: function (file) {
        openFileForFiling(file, failure.filing);
      },
    });
  }

  // A file opened in place of a filing link's book shows the same period.
  function openFileForFiling(file, filing) {
    state.linkFailure = null;
    render();
    state.arrivingFiling = function () {
      return Object.assign({}, filing, { source: "file", kept: true, hasOtherCopy: false, chatBoxes: null });
    };
    loadFromAnySource(file).then(function (snapshot) {
      if (!snapshot) return;
      clearFragmentKeys(FILING_FRAGMENT_KEYS);
      openFiling();
      state.autosaveDone.then(function () {
        if (!state.filing || !state.autosaveFailed) return;
        state.filing.kept = false;
        render();
      });
    });
  }

  function copyText(text) {
    var copying = navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error("no clipboard"));
    return copying.then(
      function () {
        return true;
      },
      function (error) {
        console.warn("The link could not be copied:", error);
        return false;
      },
    );
  }

  function examplesOf(productId) {
    return (window.DiyaGlExamples && window.DiyaGlExamples[productId]) || [];
  }

  function getExamples() {
    return examplesOf(active.id);
  }

  // The product an example id belongs to, the page's own first, or null.
  function productOfExample(key) {
    var products = [active.id].concat(Object.keys(window.DiyaGlExamples || {}));
    return (
      products.filter(function (id) {
        return examplesOf(id).some(function (example) {
          return example.key === key;
        });
      })[0] || null
    );
  }

  function exampleName(key, productId) {
    return examplesOf(productId).filter(function (example) {
      return example.key === key;
    })[0].name;
  }

  function bootFromDeepLink(deepLink) {
    var productId = productOfExample(deepLink.example);
    if (!productId) {
      state.openingFromLink = false;
      showEmptyStateMessage('There is no example named "' + deepLink.example + '". Choose one from the list below.', true);
      return;
    }
    loadExample(deepLink.example, productId, { skipAutosave: true }).then(function (snapshot) {
      if (snapshot) applyDeepLinkViewAndMonth(deepLink, snapshot);
    });
  }

  // Applied once the book has loaded: a valid view id lands on that view,
  // a valid month key opens that month (with its entries) in the year view
  // applyLoadedSnapshot already put the reader on by default. Neither
  // overrides the other -- a reader can ask for both. A reload comes back to
  // the step it left, so a month that was closed stays closed.
  function applyDeepLinkViewAndMonth(deepLink, snapshot) {
    var step = deepLink.step;
    state.loadKey = step ? step.loadKey : window.DiyaGlAutosave.newBookId();
    if (state.filing) {
      openFiling();
      return;
    }
    if (deepLink.view && viewById(deepLink.view)) state.view = deepLink.view;
    var monthKnown = snapshot.months.some(function (m) {
      return m.key === deepLink.month;
    });
    if (monthKnown || step) {
      state.openMonth = monthKnown ? deepLink.month : null;
      yearState().entriesOpen = step ? step.entriesOpen : true;
    }
    render();
    scrollViewToTop();
  }

  function showsUnchangedExample() {
    return !!SNAPSHOT.source && SNAPSHOT.source.kind === "example" && !isEdited();
  }

  // The query that opens what the page shows. An unchanged example is named by
  // its example id and a book of the reader's own by its book id. A book from
  // a shared link has no id until it is changed, so its address stays as it is.
  function searchForOpenBook() {
    if (state.filing) return searchForFiling(state.filing);
    var params = new URLSearchParams(window.location.search);
    if (window.DiyaGlFilingView && params.get("view") === window.DiyaGlFilingView.VIEW) {
      params.delete("from");
      params.delete("to");
    }
    if (showsUnchangedExample()) {
      params = new URLSearchParams();
      params.set("example", SNAPSHOT.source.label);
    } else if (state.bookId) {
      params.delete("example");
      params.delete("product");
      params.set("open", state.bookId);
      if (clientOfOpenBook()) params.set("clientId", clientOfOpenBook());
      else params.delete("clientId");
    } else {
      return window.location.search;
    }
    params.set("view", state.view);
    if (state.openMonth) params.set("month", state.openMonth);
    else params.delete("month");
    return "?" + params.toString();
  }

  // A book that this browser does not keep has the link itself for its address, which opens it again.
  function searchForFiling(filing) {
    if (!filing.kept) return window.location.search;
    var query = Object.assign({ open: state.bookId }, filingQuery(filing));
    if (clientOfOpenBook()) query.clientId = clientOfOpenBook();
    return "?" + new URLSearchParams(query).toString();
  }

  function clientOfOpenBook() {
    return accountCopies() ? window.DiyaGlCloud.clientOf(state.bookId) : null;
  }

  // Keeps the address current with the open book, the view and the open month,
  // so the address bar is a link the reader can copy and a reload comes back
  // to. A change of view or open month adds a step to the history, and so does
  // a book opened from the start page; anything else changes the step the
  // reader is on.
  function syncDeepLinkUrl() {
    var search = searchForOpenBook();
    var address = window.location.pathname + search + window.location.hash;
    var shown = window.history.state;
    var step = { loadKey: state.loadKey, view: state.view, month: state.openMonth, entriesOpen: yearState().entriesOpen };
    if (state.filing) {
      var { ready, workingOn, ...filing } = state.filing;
      Object.assign(step, { view: window.DiyaGlFilingView.VIEW, month: null, filing: filing });
    }
    var sameBook = !!shown && shown.loadKey === step.loadKey;
    if (state.startPageStep) {
      state.startPageStep = false;
      markStartPageStep();
      window.history.pushState(step, "", address);
    } else if (sameBook && (shown.view !== step.view || shown.month !== step.month)) window.history.pushState(step, "", address);
    else if (!sameBook || shown.entriesOpen !== step.entriesOpen || search !== window.location.search)
      window.history.replaceState(step, "", address);
    state.drawnSearch = window.location.search;
  }

  // The start page's own step, told apart from one that a link to a place in the page adds.
  function markStartPageStep() {
    window.history.replaceState({ startPage: true }, "", window.location.href);
  }

  // Back and Forward. A step of the open book shows its view and month again. A step of another
  // book opens it the way its address does on arrival, and a step with no book is the start page.
  function onHistoryStep() {
    if (state.summaryEntry) return;
    var link = parseDeepLinkParams();
    var step = link.step;
    var isStartPage = !!window.history.state && !!window.history.state.startPage;
    if (state.loaded && !step && !isStartPage && window.location.search === state.drawnSearch) {
      // A link to a place in this page adds a step of its own, at the same view.
      syncDeepLinkUrl();
      return;
    }
    document.querySelectorAll("#submit-handoff, #record-filing").forEach(function (dialog) {
      dialog.remove();
    });
    if (state.loaded) {
      yearState().sheet = null;
      yearState().paste = null;
    }
    if (state.loaded && !isStartPage && isStepOfOpenBook(link)) {
      state.filing = (step && step.filing) || null;
      if (state.filing) {
        render();
        scrollViewToTop();
        return;
      }
      state.view = viewById(link.view) ? link.view : "year";
      state.openMonth = link.month;
      if (step) {
        state.view = step.view;
        state.openMonth = step.month;
        yearState().entriesOpen = step.entriesOpen;
      }
      render();
      return;
    }
    if (!isStartPage && (link.open !== null || link.example)) window.location.reload();
    else if (state.loaded) closeCurrentBook();
  }

  function isStepOfOpenBook(link) {
    if (link.step && link.step.loadKey === state.loadKey) return true;
    if (link.open !== null) return link.open === state.bookId;
    return !!link.example && showsUnchangedExample() && link.example === SNAPSHOT.source.label;
  }

  // ============================== the quick entry ==============================
  // ?summary=vat&from=&to=, or ?summary=itsa-quarterly&taxYear=&to= (uk-property and foreign-property
  // too), opens summary-entry.js's three screens in place of the start page.
  // The shell lends it the ways in and out that every other route uses: the loader, the
  // autosave, the downloads and the handoff to Submit.

  // bookData is the address's #book= (Submit's link back from its VAT form), or null: the quick
  // entry opens on that book's totals for the period, and saving keeps it under its own id.
  // openId names a book kept in this browser in the same way.
  function bootSummaryEntry(summary, bookData, openId) {
    if (summary.error) {
      state.summaryEntryError = summary.error;
      render();
      showEmptyStateMessage(summary.error, true);
      return;
    }
    var reading = null;
    if (bookData !== null) reading = readBookFragment(bookData);
    else if (openId !== null) reading = window.DiyaGlAutosave.loadBook(openId);
    if (!reading) {
      state.summaryEntry = window.DiyaGlSummaryEntry.create(summary, summaryEntryHost());
      render();
      return;
    }
    reading.then(openedForSummary).then(
      function (opened) {
        clearBookFragmentFromUrl();
        state.summaryEntry = window.DiyaGlSummaryEntry.create(summary, summaryEntryHost(), opened);
        render();
      },
      function (error) {
        clearBookFragmentFromUrl();
        state.summaryEntry = window.DiyaGlSummaryEntry.create(summary, summaryEntryHost());
        render();
        var shown = document.getElementById("summary-business-error");
        if (shown) shown.textContent = error && error.message ? error.message : String(error);
      },
    );
  }

  // The { book, lines, bookId } the quick entry takes, read without loading it as the live book.
  function openedForSummary(kept) {
    if (!kept) throw new Error("This browser no longer holds the DIYA-GL book to take the totals.");
    return window.DiyaGlLoader.productIdOfBook(kept.book).then(function (productId) {
      if (productId !== active.id) {
        throw new Error("The book link carries a " + productId + " book, and this page enters " + active.id + " totals.");
      }
      return window.DiyaGlLoader.loadFromBookAndLines(kept.book, kept.lines, "Shared link", "link", active).then(function (snapshot) {
        return { book: snapshot.book, lines: snapshot.lines, bookId: kept.bookId };
      });
    });
  }

  function renderSummaryEntry() {
    document.body.classList.remove("is-loaded");
    els.topbarTitle.textContent = state.summaryEntry.title;
    els.sheetTabs.innerHTML = "";
    els.sheetTabs.classList.add("hidden");
    renderUndoControls();
    renderFileMenu();
    renderSaveStatus();
    window.DiyaGlFrame.showFormWidth(els.viewRoot, null);
    state.summaryEntry.render(els.viewRoot);
  }

  var summaryEnginePromise = null;
  function summaryEngine() {
    if (!summaryEnginePromise) {
      summaryEnginePromise = Promise.all([import("./engine/diya-gl-engine.js"), import("./bundle-resources.js")]).then(function (modules) {
        return { engine: modules[0], resources: modules[1].browserResourceLoader() };
      });
    }
    return summaryEnginePromise;
  }

  function summaryEntryHost() {
    var config = window.DIYA_GL_CLOUD_CONFIG || {};
    return {
      manifest: active,
      residentProPrice: config.residentProPrice,
      bundlesUrl: (config.submitOrigin || "https://submit.diyaccounting.co.uk") + "/bundles.html",
      savedBooks: function () {
        return state.savedBooks;
      },
      loadEngine: summaryEngine,
      loadSavedBook: function (bookId) {
        return window.DiyaGlAutosave.loadBook(bookId);
      },
      // Loads the book as the live book, which keeps it in this browser under bookId, or a new
      // id for a new book. Resolves once the browser has answered, whether or not it kept the book.
      keepBook: function (book, lines, label, bookId) {
        return window.DiyaGlLoader.loadFromBookAndLines(book, lines, label, "summary", active)
          .then(function (snapshot) {
            var checked = snapshot.linesValidation;
            if (checked && !checked.valid) throw new Error("The lines are not a valid DIYA-GL book: " + checked.errors.join("; "));
            return snapshot;
          })
          .then(function (snapshot) {
            loadedSourceName = null;
            applyLoadedSnapshot(snapshot, { bookId: bookId });
            sendBookLoadedEvent(active.id, "summary");
            return state.autosaveDone;
          })
          .then(function () {
            return { book: state.book, lines: state.lines, bookId: state.bookId };
          });
      },
      saveStatus: saveStatusNow,
      downloadNote: savesToSubmit() ? DOWNLOAD_ON_SUBMIT : "",
      onSubmit: mode.embedded,
      download: function (format) {
        download(currentBookAndLines(), format);
      },
      fileWithSubmit: function (period) {
        var handoff = window.DiyaGlSubmitHandoff;
        var current = currentBookAndLines();
        return summaryEngine()
          .then(function (loaded) {
            return handoff.buildHandoff(
              loaded.engine,
              period.kind,
              current.book,
              current.lines,
              period.to,
              {
                sourceFileName: current.book.entityInformation.organizationIdentifier + " DIYA-GL book",
                packageVersion: loaded.engine.PROVENANCE_DATA.engineVersion,
                route: handoff.ROUTES.summaryEntry,
              },
              loaded.resources,
              period.from,
            );
          })
          .then(askAboutDays.bind(null, current))
          .then(function (answered) {
            return answered && withBookFields(answered);
          })
          .then(function (built) {
            if (!built) return null;
            var url = handoff.submitUrl(config.submitOrigin, period.kind, handoff.encodeFragment(built), {
              medium: "summary-entry",
              campaign: active.id,
            });
            // The person came from Submit's form for this period in this tab, so it goes back there.
            var returning = state.returnTo && state.returnTo.kind === period.kind && state.returnTo.to === period.to;
            if (returning) window.location.assign(url);
            else window.open(url, "_blank", "noopener");
            return { sameTab: !!returning };
          });
      },
      openBook: function () {
        state.summaryEntry = null;
        clearSummaryFromQuery();
        render();
        scrollViewToTop();
      },
    };
  }

  // A book the quick entry wrote holds quarter totals, not a year's records.
  function renderSummaryBookBand() {
    var holdsTotals = (state.lines || []).some(function (line) {
      return line["diya-gl:summary"] === true;
    });
    if (!holdsTotals) return "";
    return (
      '<p class="summary-book-band">This DIYA-GL book holds only the figures for your returns. ' +
      "Add your bank lines and opening balances before you use it for your year's accounts.</p>"
    );
  }

  // A return=vat link keeps its period, which the book's return band names.
  function clearSummaryFromQuery() {
    var params = new URLSearchParams(window.location.search);
    (params.get("return") === "vat" ? ["summary"] : ["summary", "taxYear", "from", "to"]).forEach(function (key) {
      params.delete(key);
    });
    var rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
  }

  // A book opened from Submit's VAT form (?return=vat&from=&to=): a band at the top whose button
  // files that period from the book as it is now, in this tab, the way "File with DIY Accounting
  // Submit" sends the figures.
  function renderReturnBand() {
    var returnTo = state.returnTo;
    if (!returnTo) return "";
    if (isSample())
      return '<section class="return-band" aria-label="VAT return"><p class="return-band-lede">' + SAMPLE_NOT_FILED + "</p></section>";
    return (
      '<section class="return-band" aria-labelledby="return-band-button">' +
      '<button type="button" class="btn btn-primary" id="return-band-button">Back to your VAT return for ' +
      esc(window.DiyaGlSubmitHandoff.periodInWords(returnTo.from, returnTo.to)) +
      "</button>" +
      '<p class="return-band-lede">Submit gets the figures from this book as it is now.</p>' +
      '<p id="return-band-message" role="status"></p>' +
      "</section>"
    );
  }

  var returnNoticeShown = false;

  function bindReturnBand() {
    var button = document.getElementById("return-band-button");
    if (!button) return;
    button.addEventListener("click", function () {
      var handoff = window.DiyaGlSubmitHandoff;
      var config = window.DIYA_GL_CLOUD_CONFIG || {};
      var current = currentBookAndLines();
      var message = document.getElementById("return-band-message");
      button.disabled = true;
      message.textContent = "Working out the figures for Submit…";
      summaryEngine()
        .then(function (loaded) {
          return handoff.buildHandoff(
            loaded.engine,
            "vat",
            current.book,
            current.lines,
            state.returnTo.to,
            {
              sourceFileName: loadedSourceName || current.book.entityInformation.organizationIdentifier + " DIYA-GL book",
              packageVersion: loaded.engine.PROVENANCE_DATA.engineVersion,
            },
            loaded.resources,
            state.returnTo.from,
          );
        })
        .then(askAboutDays.bind(null, current))
        .then(function (built) {
          if (!built) {
            message.textContent = "";
            button.disabled = false;
            return;
          }
          if (built.notice && !returnNoticeShown) {
            returnNoticeShown = true;
            message.textContent = built.notice + " Check the figures, then press the button again.";
            button.disabled = false;
            return;
          }
          return withBookFields(built).then(function (travelling) {
            message.textContent = FILING_WORDS.opening;
            window.location.assign(
              handoff.submitUrl(config.submitOrigin, "vat", handoff.encodeFragment(travelling), {
                medium: "return-band",
                campaign: active.id,
              }),
            );
          });
        })
        .catch(function (error) {
          message.textContent = error && error.message ? error.message : String(error);
          button.disabled = false;
        });
    });
  }

  // ============================== formatting ==============================

  // signDisplay "negative" prints a figure that is nil, or rounds to it, with no minus sign.
  var moneyFmt = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: 2,
    signDisplay: "negative",
  });
  var moneyWholeFmt = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
    signDisplay: "negative",
  });

  /* The reconciliation compares a money figure pre-rounded at a working
     precision to absorb float noise and then rounded half up to the penny
     (canonical-report-value.js's canonicalForUnit, reexported off the engine
     bundle), not the raw double Intl.NumberFormat would otherwise round on
     its own: the two can disagree by a penny on a value sitting right on
     the rounding boundary. */
  function fmtMoney(n) {
    return moneyFmt.format(Number(SNAPSHOT.context.engine.canonicalForUnit(String(n), "money")));
  }
  function fmtWhole(n) {
    return moneyWholeFmt.format(Math.round(n));
  }
  // Whether the workbook rounds a cell to whole pounds, by the manifest's list.
  function roundsToWholePounds(sheet, cell) {
    var rule = active.wholePounds;
    return !!rule && rule.sheet === sheet && rule.cells.indexOf(cell) !== -1;
  }
  // A figure in the unit its cell holds: no pence where the workbook rounds it
  // away. A cell typed over with pence still shows them.
  function fmtCell(sheet, cell, n) {
    return roundsToWholePounds(sheet, cell) && Number.isInteger(n) ? fmtWhole(n) : fmtMoney(n);
  }
  // The Summary's figures come with no cell. Where the workbook rounds the
  // year's figures, one in whole pounds prints with no pence.
  function fmtSummaryMoney(n) {
    return active.wholePounds && Number.isInteger(n) ? fmtWhole(n) : fmtMoney(n);
  }
  function wholePoundsNote(words) {
    if (!active.wholePounds) return "";
    return '<p class="entries-note rounding-note">' + esc(words || active.wholePounds.note) + "</p>";
  }
  /* Inside a form-amount-box the pound sign is the box's own prefix cell,
     so the figure renders bare. */
  function fmtBoxMoney(n) {
    return fmtMoney(n).replace(/^-?£/, function (m) {
      return m.charAt(0) === "-" ? "-" : "";
    });
  }
  function fmtBoxWhole(n) {
    return fmtWhole(n).replace(/^-?£/, function (m) {
      return m.charAt(0) === "-" ? "-" : "";
    });
  }
  function fmtRate(n) {
    return (n * 100).toFixed(n * 100 === Math.round(n * 100) ? 0 : 1).replace(/^-(?=0(\.0)?$)/, "") + "%";
  }
  function fmtPence(n) {
    return Math.round(n * 100) + "p";
  }
  function fmtPercent(n) {
    return n.toLocaleString("en-GB", { maximumFractionDigits: 4 }) + "%";
  }
  function fmtLength(n, one, many) {
    return n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
  }
  // One side of an engine check, in the unit the check compares. A cell of
  // wording shows its words.
  var CHECK_FORMATS = {
    money: fmtMoney,
    date: fmtDate,
    days: function (n) {
      return fmtLength(n, "day", "days");
    },
    months: function (n) {
      return fmtLength(n, "month", "months");
    },
    miles: function (n) {
      return fmtLength(n, "mile", "miles");
    },
    rate: function (n) {
      return fmtPercent(n * 100);
    },
    percent: fmtPercent,
    pence: function (n) {
      return fmtPence(n) + " a mile";
    },
    weekly: function (n) {
      return fmtMoney(n) + " a week";
    },
    number: String,
  };
  function fmtCheckValue(value, unit) {
    if (typeof value === "number") return CHECK_FORMATS[unit](value);
    return value === null || value === undefined || String(value).trim() === "" ? "blank" : String(value);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ============================== report-key attributes ==============================
  // Every figure a view renders carries the S2 key(s) report-serializer.js
  // gives the same value: a cell key for the workbook cell CELL_MAP names
  // and, where CELL_MAP prints the row on a report section, the matching
  // section key. Both name the same value, so a figure the page shows once
  // carries both. A figure CELL_MAP does not name carries neither --
  // app/data/render-unrepresentable/<product>.json says why.
  var R_KEY_SEP = " || ";
  function rk() {
    var keys = [];
    for (var i = 0; i < arguments.length; i++) {
      if (arguments[i]) keys.push(arguments[i]);
    }
    return keys.length ? ' data-r-key="' + esc(keys.join(R_KEY_SEP)) + '"' : "";
  }
  function cellKey(sheet, cell) {
    return "cell/" + sheet + "!" + cell;
  }
  function sectionKey(section, row) {
    return "section/" + section + "/" + row;
  }
  // The pairing every CELL_MAP row makes: its own cell key and the section
  // key report-serializer.js gives the report row that reprints it.
  function rk2(sheet, cell, section, row) {
    return rk(cellKey(sheet, cell), sectionKey(section, row));
  }

  // The same pairing derived from CELL_MAP itself: the cell key in the form
  // the serializer writes (with the hub file's name when the product spans
  // several workbooks) and the section key from the row's section and label
  // slugs, numbered the way the serializer numbers a label repeated inside
  // one section. A cell CELL_MAP does not name gives no key at all.
  function rkFor(sheet, cell) {
    var productMod = SNAPSHOT.context.productMod;
    var slug = SNAPSHOT.context.engine.slug;
    var rows = productMod.CELL_MAP;
    var row = null;
    var seen = 0;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][0] === sheet && rows[i][1] === cell) {
        row = rows[i];
        break;
      }
    }
    if (!row) return "";
    var rowSlug = slug(row[2]);
    for (var j = 0; j <= i; j++) {
      if (rows[j][4] === row[4] && slug(rows[j][2]) === rowSlug) seen++;
    }
    var cellRef = active.hub && sheet.indexOf("!") === -1 ? active.hub + "!" + sheet : sheet;
    return rk(cellKey(cellRef, cell), sectionKey(slug(row[4]), rowSlug + (seen > 1 ? "#" + seen : "")));
  }

  // The CELL_MAP rows of one section joined to the snapshot's results, so a
  // view can print a section the derivations did not copy.
  function sectionRows(section, filter) {
    var results = SNAPSHOT.results;
    var rows = [];
    SNAPSHOT.context.productMod.CELL_MAP.forEach(function (row) {
      if (row[4] !== section) return;
      var joined = {
        sheet: row[0],
        cell: row[1],
        label: window.DiyaGlWords.sentenceCase(String(row[2]).replace(/\*\*/g, "")),
        path: row[3],
        value: results[row[0]] ? results[row[0]][row[1]] : undefined,
        indent: row[5],
        unit: row[6],
      };
      if (!filter || filter(joined)) rows.push(joined);
    });
    return rows;
  }

  // The signature element: a calculated value in ink, the workbook's as-read
  // value struck through in pencil beneath it, signed drift in the margin.
  // Once the book has been edited the same mark says "recalculated" -- the
  // difference is then the edit's own effect, not a reconciliation finding.
  // A hub cache saved before the leaf it quotes changed says so instead, and
  // names the leaf.
  function pencilCorrection(computed, asRead, opts) {
    opts = opts || {};
    var rKeyAttr = opts.rKeyAttr || "";
    var format = opts.format || fmtMoney;
    var drift = Math.round((computed - asRead) * 100) / 100;
    if (Math.abs(drift) < 0.005) {
      return '<span class="mono num"' + rKeyAttr + ">" + esc(format(computed)) + "</span>";
    }
    var sign = drift > 0 ? "+" : "−";
    var driftAbs = Math.abs(drift).toFixed(2);
    return (
      '<span class="pencil-correction' +
      (opts.inMargin ? " in-margin" : "") +
      (opts.recalculated ? " is-recalculated" : "") +
      (opts.state === "stale" ? " is-stale" : "") +
      '">' +
      '<span class="computed-value"' +
      rKeyAttr +
      ">" +
      esc(format(computed)) +
      "</span>" +
      '<span class="as-read">' +
      esc(format(asRead)) +
      "</span>" +
      '<span class="drift-amount">' +
      sign +
      driftAbs +
      "</span>" +
      (opts.state === "stale"
        ? '<span class="drift-tag is-stale" title="' + esc(opts.leaf || "") + '">the hub was saved before this leaf changed</span>'
        : opts.recalculated
          ? '<span class="drift-tag">recalculated</span>'
          : "") +
      "</span>"
    );
  }

  // Every figure whose own cell disagrees with the workbook carries the
  // mark, on whatever view renders it -- the page walks its own rendered
  // keys rather than each render function knowing which cells might drift.
  // In a form the mark goes to the row's right margin, so a box never shows
  // two numbers; everywhere else the figure itself becomes the correction,
  // keeping its report key on the computed half.
  function applyDriftMarks(root) {
    var byId = {};
    var found = false;
    (SNAPSHOT.drift || []).forEach(function (entry) {
      if (Math.abs(entry.computed - entry.asRead) >= 0.005) {
        byId[entry.id] = entry;
        found = true;
      }
    });
    if (!found) return;

    Array.prototype.forEach.call(root.querySelectorAll("[data-r-key]"), function (el) {
      if (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA") return;
      if (el.closest(".pencil-correction")) return;
      var entry = null;
      el.getAttribute("data-r-key")
        .split(R_KEY_SEP)
        .forEach(function (key) {
          if (key.indexOf("cell/") === 0 && byId[key.slice(5)]) entry = byId[key.slice(5)];
        });
      if (!entry) return;

      var formRow = el.classList.contains("form-amount-box") ? el.closest(".form-row") : null;
      if (formRow) {
        var margin = formRow.querySelector(".form-row-margin");
        if (!margin) {
          margin = document.createElement("span");
          margin.className = "form-row-margin";
          formRow.appendChild(margin);
        }
        if (!margin.querySelector(".pencil-correction")) {
          margin.innerHTML = correctionFor(entry, { inMargin: true });
        }
        return;
      }

      var rKeyAttr = ' data-r-key="' + esc(el.getAttribute("data-r-key")) + '"';
      el.removeAttribute("data-r-key");
      el.innerHTML = correctionFor(entry, { rKeyAttr: rKeyAttr });
    });
  }

  function correctionFor(driftEntry, opts) {
    opts = opts || {};
    return pencilCorrection(driftEntry.computed, driftEntry.asRead, {
      inMargin: opts.inMargin,
      recalculated: driftEntry.recalculated,
      state: driftEntry.state,
      leaf: driftEntry.leaf,
      rKeyAttr: opts.rKeyAttr,
      format: fmtCell.bind(null, driftEntry.sheet, driftEntry.cell),
    });
  }

  // ============================== rendering ==============================

  function render() {
    if (state.summaryEntry) {
      renderSummaryEntry();
      return;
    }
    document.body.classList.toggle("is-loaded", state.loaded);
    document.body.classList.toggle("is-filing-view", !!(state.loaded ? state.filing : state.linkFailure));
    // Ahead of the tabs, whose links are built from the address.
    if (state.loaded) syncDeepLinkUrl();
    renderTopbarTitle();
    renderSheetTabs();
    renderUndoControls();
    renderFileMenu();
    renderSaveStatus();
    renderHelpLinks();
    window.DiyaGlFrame.showFormWidth(els.viewRoot, state.loaded ? (viewById(state.view) || viewById("year")).id : null);
    if (!state.loaded && state.linkFailure) {
      renderLinkFailure();
      return;
    }
    if (!state.loaded) {
      els.viewRoot.innerHTML = renderEmptyState();
      bindEmptyState();
      mountAccount();
      return;
    }
    if (state.filing) {
      renderFiling();
      return;
    }

    var view = viewById(state.view) || viewById("year");
    // A change on a form redraws the view under the person who made it.
    var heldId = els.viewRoot.contains(document.activeElement) ? document.activeElement.id : "";
    els.viewRoot.innerHTML =
      renderReturnBand() +
      renderSummaryBookBand() +
      renderWorkbookNote() +
      renderView(view) +
      renderViewSheets(view) +
      renderLineSheet(view) +
      renderPastePreview(view);
    bindReturnBand();
    bindWorkbookNote();
    applyDriftMarks(els.viewRoot);
    if (window.DiyaGlSubmitHandoff) mountFilingSlots(view);
    window.DiyaGlFigureLines.enhance(els.viewRoot, view.id, SNAPSHOT, helpers);
    focusScrollingCards(els.viewRoot);
    bindViewInteractions(view);
    if (view.shared === "summary") mountHeadlinesStrip();
    restoreEditFocus();
    var held = heldId && document.activeElement === document.body ? document.getElementById(heldId) : null;
    if (held) held.focus({ preventScroll: true });
  }

  // A card whose table is wider than itself scrolls sideways; a keyboard
  // reader scrolls it only once it takes focus, so it becomes a named region
  // in the tab order. A card that fits stays out of it. While more columns
  // follow, the card's right edge carries a shade drawn under its text, and
  // the first such card a reader meets says so in words until they scroll one.
  var SCROLL_HINT_KEY = "diya-gl-scroll-hint-seen";

  // The year table keeps its own sideways scroll and column controls.
  var SCROLLING_BOXES = '.panel-card, [class*="-scroll"]:not(.year-table-scroll)';

  function focusScrollingCards(root) {
    var hintShown = !!root.querySelector(".scroll-hint") || scrollHintSeen();
    root.querySelectorAll(SCROLLING_BOXES).forEach(function (card) {
      if (card.scrollWidth <= card.clientWidth + 1) {
        if (card.hasAttribute("data-scroll-region")) leaveTabOrder(card);
        return;
      }
      if (!card.hasAttribute("role")) {
        card.setAttribute("data-scroll-region", "");
        var heading = card.querySelector("h3") || (card.closest(".panel-card") || card).querySelector("h3");
        card.setAttribute("tabindex", "0");
        card.setAttribute("role", "region");
        card.setAttribute("aria-label", heading ? heading.textContent : "Table");
      }
      if (!card.hasAttribute("data-scroll-edge")) {
        card.setAttribute("data-scroll-edge", "");
        card.addEventListener("scroll", onScrollingCardScroll);
      }
      updateCardEdge(card);
      if (!hintShown) {
        hintShown = true;
        var hint = document.createElement("p");
        hint.className = "scroll-hint";
        hint.textContent = "Scroll for more \u2192";
        card.insertBefore(hint, card.firstChild);
      }
    });
  }

  // A card that got the width its table needs is a plain card again.
  function leaveTabOrder(card) {
    ["data-scroll-region", "tabindex", "role", "aria-label"].forEach(function (name) {
      card.removeAttribute(name);
    });
    card.classList.remove("more-right");
    var hint = card.querySelector(".scroll-hint");
    if (hint) hint.remove();
  }

  function updateCardEdge(card) {
    card.classList.toggle("more-right", card.scrollLeft + card.clientWidth < card.scrollWidth - 1);
  }

  function onScrollingCardScroll(event) {
    updateCardEdge(event.currentTarget);
    if (event.currentTarget.scrollLeft < 1) return;
    rememberScrollHintSeen();
    document.querySelectorAll(".scroll-hint").forEach(function (hint) {
      hint.remove();
    });
  }

  function scrollHintSeen() {
    try {
      return window.localStorage.getItem(SCROLL_HINT_KEY) === "true";
    } catch (e) {
      return false;
    }
  }

  function rememberScrollHintSeen() {
    try {
      window.localStorage.setItem(SCROLL_HINT_KEY, "true");
    } catch (e) {
      /* storage disabled: the hint shows again on the next page load */
    }
  }

  function viewById(id) {
    return allViews().filter(function (v) {
      return v.id === id;
    })[0];
  }

  // The workbook sheets a view reads, in one line under it.
  function renderViewSheets(view) {
    var sheets = typeof view.sheets === "function" ? view.sheets(SNAPSHOT.context.productMod) : view.sheets;
    if (!sheets) return "";
    return '<p class="view-sheets">Workbook sheets: ' + esc(sheets) + "</p>";
  }

  // A commit re-renders the whole grid, so the row the reader was working in
  // gets its caret back rather than the page losing focus to the body.
  // state.focusField names which of the row's edit controls to return to;
  // it defaults to the amount input. A manifest may name controls of its own
  // in focusFieldAttr.
  var FOCUS_FIELD_ATTR = {
    "amount": "data-amount-entry",
    "name": "data-name-entry",
    "reference": "data-reference-entry",
    "date": "data-date-entry",
    "account": "data-account-entry",
    "vat-code": "data-vat-code-entry",
    "vat-net": "data-vat-net-entry",
    "vat-vat": "data-vat-vat-entry",
    "vat-gross": "data-vat-gross-entry",
  };
  function restoreEditFocus() {
    if (state.focusAddJournal) {
      var next = els.viewRoot.querySelector('[data-add-journal="' + state.focusAddJournal + '"] [data-add-field="date"]');
      state.focusAddJournal = null;
      if (next) next.focus();
      return;
    }
    if (state.heldFocus) {
      var held = state.heldFocus;
      state.heldFocus = null;
      var control = els.viewRoot.querySelector(held.selector);
      if (control) {
        state.focusEntry = null;
        state.focusField = null;
        focusHeldControl(control, held);
        return;
      }
    }
    if (!state.focusEntry) return;
    var attr =
      (active.focusFieldAttr && active.focusFieldAttr[state.focusField]) || FOCUS_FIELD_ATTR[state.focusField] || FOCUS_FIELD_ATTR.amount;
    var input = els.viewRoot.querySelector("[" + attr + '="' + state.focusEntry + '"]') || firstControlOfLine(state.focusEntry);
    state.focusEntry = null;
    state.focusField = null;
    if (input) input.focus();
  }

  // The box the focus is in, by the attribute that names its line, with any typing in it. A change
  // is worked out after the focus has moved on, and drawing it replaces every box.
  function heldFocusInView() {
    var control = document.activeElement;
    if (!control || !els.viewRoot.contains(control)) return null;
    var row = control.closest("[data-add-journal]");
    var selector = null;
    if (row && control.hasAttribute("data-add-field")) {
      selector =
        '[data-add-journal="' +
        row.getAttribute("data-add-journal") +
        '"] [data-add-field="' +
        control.getAttribute("data-add-field") +
        '"]';
    }
    Array.prototype.forEach.call(control.attributes, function (attribute) {
      if (/^data-.*-entry$/.test(attribute.name)) selector = "[" + attribute.name + '="' + CSS.escape(attribute.value) + '"]';
    });
    if (!selector) return null;
    var isTextBox = control.tagName === "INPUT" && control.type === "text";
    var held = { selector: selector, typed: null, selection: isTextBox ? [control.selectionStart, control.selectionEnd] : null };
    if (isTextBox && control.hasAttribute("data-stored") && control.getAttribute("data-dirty") === "true") {
      held.typed = control.value;
      // A box taken off the page reports what is typed in it, so half a name would be saved.
      control.value = control.getAttribute("data-stored");
      control.setAttribute("data-dirty", "false");
    }
    return held;
  }

  function focusHeldControl(control, held) {
    control.focus();
    if (held.typed !== null) control.value = held.typed;
    if (held.selection) control.setSelectionRange(held.selection[0], held.selection[1]);
    if (held.typed === null) return;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    // The browser reports a change only for typing it saw in this box, so typing carried over
    // from the box before it is reported here.
    control.addEventListener(
      "blur",
      function () {
        if (control.getAttribute("data-dirty") === "true") control.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { once: true },
    );
  }

  function renderKeepingFocus() {
    state.heldFocus = heldFocusInView();
    render();
    state.heldFocus = null;
  }

  function renderUndoControls() {
    var depth = window.DiyaGlEdits.undo.depth();
    var label = window.DiyaGlEdits.undo.topLabel();
    els.undoBtn.classList.toggle("hidden", !state.loaded || depth === 0);
    if (depth > 0) els.undoBtn.title = "Undo: " + label;
    var redo = window.DiyaGlEdits.redo;
    var hadFocus = document.activeElement;
    els.redoBtn.classList.toggle("hidden", !state.loaded || redo.depth() === 0);
    if (redo.depth() > 0) els.redoBtn.title = "Redo: " + redo.topLabel();
    // The last undo hides the button that made it, and the last redo hides its own.
    if (hadFocus === els.undoBtn && depth === 0 && redo.depth() > 0) els.redoBtn.focus();
    if (hadFocus === els.redoBtn && redo.depth() === 0 && depth > 0) els.undoBtn.focus();
  }

  // ============================== the header ==============================

  // The File menu. New, Open, Download and Use it offline each open the page's own section for it,
  // which is on the start page, and in the Filing and downloads view of an open book.
  function renderFileMenu() {
    els.fileMenuBtn.parentNode.classList.toggle("hidden", !!state.summaryEntry);
    var items = [
      { id: "new", label: "New" },
      { id: "open", label: "Open" },
    ];
    if (state.loaded) {
      window.DiyaGlStatementAndJournal.offered(active).forEach(function (one) {
        if (one.id === "statement") items.push(one);
      });
      if (accountCopies()) items.push({ id: "account", label: "Save to my account" });
      items.push({ id: "download", label: "Download a copy" });
    }
    items.push({ id: "offline", label: "Use it offline" });
    els.fileMenu.innerHTML =
      items
        .map(function (item) {
          return '<button type="button" class="menu-item" data-file-action="' + item.id + '">' + esc(item.label) + "</button>";
        })
        .join("") +
      (mode.embedded
        ? '<a class="menu-item" href="' +
          esc(window.DiyaGlSubmitHandoff.accountingUrl(window.DIYA_GL_CLOUD_CONFIG.submitOrigin)) +
          '">Your DIYA-GL books</a>'
        : "");
  }

  function runFileAction(action) {
    if (action === "statement") {
      openEntryWindow(action);
      return;
    }
    if (action === "account") {
      window.DiyaGlCloud.act("save");
      return;
    }
    if (action === "new") {
      state.newBookDraft = newBookDraft();
      state.newBookFormOpen = true;
    }
    if (action === "offline") state.startOfflineOpen = true;
    if (state.loaded) state.view = "book";
    render();
    if (action === "new") {
      focusNewBook();
      return;
    }
    var target = {
      open: document.getElementById("start-open-heading"),
      download: document.getElementById("book-downloads-heading"),
      offline: document.querySelector("#start-offline > summary"),
    }[action];
    target.focus();
    target.scrollIntoView({ block: "center" });
  }

  // Whether the page has the person's account beside it, which is under Submit alone.
  function accountCopies() {
    return !!window.DiyaGlCloud && window.DiyaGlCloud.isEnabled();
  }

  function saveStatusNow() {
    return window.DiyaGlFrame.saveStatus(
      {
        savedAt: state.autosavedAt,
        saving: state.autosaving,
        saveFailed: state.autosaveFailed,
        example: state.loaded && isUnsavedExample(),
        unsavedEntry: !!state.summaryEntry && !state.loaded,
        account: accountCopies() && state.loaded ? window.DiyaGlCloud.accountStatus() : null,
      },
      new Date(),
    );
  }

  // More characters than this take a row of their own in a phone's header.
  var LONG_STATUS = 34;

  // The save status wherever the page shows it: the header, which is the one a screen reader is
  // told of, the quick entry's own line, and Filing and downloads.
  function renderSaveStatus() {
    var kept = document.getElementById("book-kept");
    if (kept) kept.innerHTML = bookKeptHtml();
    if (!state.loaded && !state.summaryEntry) {
      els.saveStatus.replaceChildren();
      els.saveStatus.removeAttribute("data-shown");
      els.saveStatus.classList.remove("is-long");
      return;
    }
    var status = saveStatusNow();
    var html = window.DiyaGlFrame.saveStatusHtml(status);
    var line = document.getElementById("summary-save-line");
    if (line) line.innerHTML = html;
    if (status.offersDownload) html = '<button type="button" class="save-status-btn">' + html + "</button>";
    if (status.action) {
      html +=
        ' <button type="button" class="save-status-btn save-status-action" data-account-action="' +
        status.action.id +
        '">' +
        esc(status.action.label) +
        "</button>";
    }
    // Written only when it changes, so a screen reader hears each status once.
    if (els.saveStatus.getAttribute("data-shown") === html) return;
    var hadFocus = els.saveStatus.contains(document.activeElement);
    els.saveStatus.setAttribute("data-shown", html);
    els.saveStatus.classList.toggle("is-long", !!status.action || status.text.length > LONG_STATUS);
    els.saveStatus.innerHTML = html;
    // A press on the status's button takes the button away while the work runs. The focus waits on
    // the status, and goes to the button that the outcome brings.
    if (hadFocus) {
      els.saveStatus.setAttribute("tabindex", "-1");
      (els.saveStatus.querySelector("button") || els.saveStatus).focus();
    }
  }

  // The section of Filing and downloads that says what an account needs, and lists its books.
  function showAccount() {
    state.view = "book";
    render();
    var heading = document.getElementById("start-kept-heading");
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "center" });
  }

  function goToDownloads() {
    if (state.summaryEntry) document.querySelector("[data-summary-download]").focus();
    else runFileAction("download");
  }

  // The manual of the product on screen. Where the page still asks for the kind, the list of manuals.
  function renderHelpLinks() {
    var product = state.loaded || state.startKind ? active.id : null;
    Array.prototype.forEach.call(document.querySelectorAll("[data-help-link]"), function (link) {
      link.href = window.DiyaGlFrame.helpUrl(product);
    });
  }

  function renderWorkbookNote() {
    if (!state.fromWorkbook) return "";
    return (
      '<p class="workbook-note" id="workbook-note"><span>Changes stay in this book; download a copy to get a workbook.</span> ' +
      '<button type="button" class="btn" id="workbook-note-close">Close this note</button></p>'
    );
  }

  function bindWorkbookNote() {
    var close = document.getElementById("workbook-note-close");
    if (!close) return;
    close.addEventListener("click", function () {
      state.fromWorkbook = false;
      document.getElementById("workbook-note").remove();
      els.appBody.focus();
    });
  }

  // The year at a glance, on the Summary tab: mounted fresh into the view on
  // every render (render() has just replaced the whole subtree, so there is
  // never a stale mount to refresh instead). It is fed R itself, the report
  // the snapshot already carries, reduced through the product's own headline
  // declaration.
  function mountHeadlinesStrip() {
    var mountEl = document.getElementById("headlines-strip-mount");
    if (!mountEl) return;
    window.DiyaGlHeadlines.mountHeadlines(mountEl, {
      snapshot: SNAPSHOT,
      report: SNAPSHOT.report,
      headlinesFromReport: function (report) {
        return window.DiyaGlLoader.headlinesFor(report, SNAPSHOT.context);
      },
      formatMoney: fmtSummaryMoney,
      openFirstMonth: openFirstMonth,
    });
    window.DiyaGlFigureLines.bindLegends(mountEl, SNAPSHOT, helpers);
  }

  // The Summary button of a book with no entries: the first month opens with its entries grid, and
  // the month's own row or card takes the focus that the button had.
  function openFirstMonth() {
    var key = SNAPSHOT.months[0].key;
    state.view = "year";
    state.openMonth = key;
    yearState().entriesOpen = true;
    render();
    scrollViewToTop();
    var month = showsCards()
      ? els.viewRoot.querySelector('[data-month-card="' + key + '"] > .month-card-head')
      : els.viewRoot.querySelector('.year-row[data-month="' + key + '"]');
    if (month) month.focus();
  }

  // The header names the business only: the tab strip says which view is
  // open, and a view name beside the business ran into it for a screen
  // reader.
  function renderTopbarTitle() {
    if (state.loaded ? state.filing : state.linkFailure) {
      els.topbarTitle.textContent = "VAT return";
      return;
    }
    if (!state.loaded) {
      els.topbarTitle.textContent = "Open a DIYA-GL book";
      return;
    }
    // "BrickWork Pro Ltd, Year": the comma is text, so the heading reads as
    // one phrase to a screen reader as well as on the page.
    var view = viewById(state.view) || viewById("year");
    els.topbarTitle.innerHTML =
      '<span class="title-business">' +
      esc(SNAPSHOT.businessDetails.organizationIdentifier) +
      '</span><span class="title-view">, ' +
      esc(view.label) +
      "</span>";
  }

  // Each tab is a link to its own ?view= address, so a view can be opened in
  // a new tab or copied. A plain click switches the view in the page, which
  // keeps an uploaded book open.
  function renderSheetTabs() {
    if (!state.loaded) {
      els.sheetTabs.innerHTML = "";
      els.sheetTabs.classList.add("hidden");
      return;
    }
    els.sheetTabs.classList.remove("hidden");
    var hadFocus = els.sheetTabs.contains(document.activeElement);
    els.sheetTabs.innerHTML = window.DiyaGlFrame.groupViews(allViews()).map(tabGroup).join("");
    Array.prototype.forEach.call(els.sheetTabs.querySelectorAll(".tab-group-btn"), function (button) {
      window.DiyaGlFrame.bindMenu(button, document.getElementById(button.getAttribute("aria-controls")));
    });
    Array.prototype.forEach.call(els.sheetTabs.querySelectorAll(".tab-btn"), function (link) {
      link.addEventListener("click", function (e) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        state.view = link.getAttribute("data-view");
        render();
        scrollViewToTop();
      });
    });
    Array.prototype.forEach.call(els.sheetTabs.querySelectorAll("[data-entry-window]"), function (button) {
      button.addEventListener("click", function () {
        openEntryWindow(button.getAttribute("data-entry-window"));
      });
    });
    if (hadFocus) els.sheetTabs.querySelector(".is-current").focus();
  }

  // Summary and Checks are links of their own; each other group is a button that opens its views.
  function tabGroup(group) {
    if (group.link) return tabLink(group.views[0]);
    var isCurrent = group.views.some(function (view) {
      return view.id === state.view;
    });
    return (
      '<div class="menu tab-group"><button type="button" class="menu-btn tab-group-btn' +
      (isCurrent ? " is-current" : "") +
      '" aria-expanded="false" aria-controls="tab-group-' +
      group.id +
      '">' +
      esc(group.label) +
      '</button><div class="menu-panel" id="tab-group-' +
      group.id +
      '" hidden>' +
      group.views.map(tabLink).join("") +
      (group.id === "records" ? entryWindowItems() : "") +
      "</div></div>"
    );
  }

  // The dialogs that add lines from a statement or as a journal, under the views of Records.
  function entryWindowItems() {
    return window.DiyaGlStatementAndJournal.offered(active)
      .map(function (one) {
        return '<button type="button" class="menu-item" data-entry-window="' + one.id + '">' + esc(one.label) + "</button>";
      })
      .join("");
  }

  function openEntryWindow(id) {
    window.DiyaGlStatementAndJournal.open(id, {
      book: function () {
        return state.book;
      },
      lines: function () {
        return state.lines;
      },
      period: function () {
        return SNAPSHOT.period;
      },
      isExample: isSample,
      engine: function () {
        return filingEngine().then(function (loaded) {
          return loaded.engine;
        });
      },
      // The accounts of one of the book's tables, in the chart's order, each with its words.
      accountsOf: function (table) {
        return Object.keys(state.book.accounts[table] || {})
          .sort(SNAPSHOT.context.engine.accountOrderOf(state.book))
          .map(function (code) {
            return { code: code, name: accountName(code) };
          });
      },
      bankCodes: function (account, direction) {
        return active.months.journals.reduce(function (codes, journal) {
          return codes.length || !journal.add || journal.add.kind !== "bank" ? codes : journal.add.codes(SNAPSHOT, account, direction);
        }, []);
      },
      parseDate: function (text) {
        return parseEntryDate(text, SNAPSHOT.period);
      },
      parseAmount: parseAmount,
      fmtDate: fmtDate,
      fmtMoney: fmtMoney,
      periodInWords: window.DiyaGlSubmitHandoff.periodInWords,
      dateInWords: window.DiyaGlSubmitHandoff.dateInWords,
      monthInWords: function (month) {
        return window.DiyaGlSubmitHandoff.dateInWords(month + "-01").replace(/^1 /, "");
      },
      commit: commitBookAndLines,
      returnFocus: function () {
        if (document.activeElement && document.activeElement !== document.body) return;
        els.sheetTabs.querySelector('[aria-controls="tab-group-records"]').focus();
      },
    });
  }

  function tabLink(view) {
    var label = view.id === "checks" ? checksTabLabel() : view.label;
    var params = new URLSearchParams(window.location.search);
    params.set("view", view.id);
    return (
      '<a class="tab-btn' +
      (view.id === state.view ? " is-current" : "") +
      '" href="?' +
      esc(params.toString()) +
      '" data-view="' +
      view.id +
      '"' +
      (view.id === state.view ? ' aria-current="page"' : "") +
      ">" +
      esc(label) +
      "</a>"
    );
  }

  // The Checks tab says how many checks need attention, in its visible
  // text, which is also its accessible name.
  function checksTabLabel() {
    var count = checkCounts().attention;
    return count ? "Checks (" + count + ")" : "Checks";
  }

  // A new book, or a new view, starts at its own top. The view is its own
  // scroller on a phone, and it keeps whatever position the last thing the
  // reader clicked left it at.
  function scrollViewToTop() {
    if (els.appBody) els.appBody.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  function renderView(view) {
    if (view.shared === "summary") return renderSummary();
    if (view.shared === "checks") return renderChecksView();
    if (view.shared === "year") return renderYear();
    if (view.shared === "book") return renderBookView();
    return view.render(SNAPSHOT, state, helpers);
  }

  function bindViewInteractions(view) {
    if (view.shared === "year") {
      bindYearView();
      return;
    }
    if (view.shared === "checks") {
      bindCheckHelpers();
      return;
    }
    if (view.shared === "book") {
      bindBookView();
      return;
    }
    if (view.shared === "summary") return;
    bindWaysIn(els.viewRoot);
    if (view.bind) view.bind(els.viewRoot, state, helpers);
  }

  // The buttons of a way-in note (entry-forms.js): each opens the form a
  // figure of this view is typed in and puts the caret there.
  function bindWaysIn(root) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-way-journal]"), function (button) {
      button.addEventListener("click", function () {
        var journal = button.getAttribute("data-way-journal");
        var account = button.getAttribute("data-way-account");
        var year = yearState();
        year.journal = journal;
        year.entriesOpen = true;
        if (account) year.addDraft[journal] = Object.assign({}, year.addDraft[journal], { account: account });
        if (!state.openMonth) state.openMonth = SNAPSHOT.months[0].key;
        state.view = "year";
        state.focusAddJournal = journal;
        render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-way-open]"), function (button) {
      button.addEventListener("click", function () {
        var company = button.getAttribute("data-way-open") === "company";
        state.view = "book";
        if (company) {
          state.newBookFormOpen = true;
          state.startKind = active.id;
        }
        render();
        if (company) focusNewBook();
        else document.getElementById("start-open-heading").focus();
      });
    });
  }

  // ============================== empty state ==============================

  var DROP_HINT_RESTING = "or drop one here — .xlsx, .zip, .json, .xhtml, .html or .xml";

  // The manifest's example books, loadable without a file: each by its business
  // and what its records hold. Its key is for the address alone.
  function exampleButton(example, productId, kindTitle) {
    return (
      '<button type="button" class="btn example-btn" data-example="' +
      esc(example.key) +
      '" data-example-product="' +
      esc(productId) +
      '"><span class="example-name">' +
      esc((kindTitle ? kindTitle + ": " : "") + example.name) +
      '</span><span class="example-note">' +
      esc(example.note) +
      "</span></button>"
    );
  }

  // The kinds of business, in the order the start page asks. Each is one product.
  var BUSINESS_KINDS = [
    { id: "bst", title: "Sole trader", holds: "Basic Sole Trader: sales and costs" },
    { id: "se", title: "Sole trader with bank and VAT", holds: "Self Employed: sales, purchases, bank, VAT and payroll" },
    { id: "taxi", title: "Taxi driver", holds: "Taxi Driver: fares, miles and vehicle costs" },
    { id: "ltd", title: "Limited company", holds: "Limited Company: accounts, VAT, payroll and Corporation Tax" },
  ];

  // An offline runner carries one product, and no cloud-config.js, so it asks for no kind.
  function offersEveryKind() {
    return !!window.DIYA_GL_CLOUD_CONFIG;
  }

  // The manifest of the kind chosen, or null while the page asks. chooseKind loads it first.
  function startManifest() {
    if (state.startKind === active.id) return active;
    return (state.startKind && window.DiyaGlProducts[state.startKind]) || null;
  }

  function chooseKind(id) {
    return loadManifest(id).then(
      function () {
        state.newBookDraft = newBookDraft();
        state.startKind = id;
        render();
      },
      function (error) {
        showEmptyStateMessage(error.message, true);
      },
    );
  }

  // Without a kind chosen the list holds one example of each.
  function startExamples() {
    if (state.startKind === null) {
      return BUSINESS_KINDS.map(function (kind) {
        return { productId: kind.id, kindTitle: kind.title, example: examplesOf(kind.id)[0] };
      });
    }
    return examplesOf(state.startKind).map(function (example) {
      return { productId: state.startKind, example: example };
    });
  }

  function renderStartExamples(level) {
    var tag = "h" + level;
    return (
      '<section class="start-choice start-examples" aria-labelledby="start-examples-heading">' +
      "<" +
      tag +
      ' id="start-examples-heading">Look at an example</' +
      tag +
      ">" +
      (offersEveryKind()
        ? '<div class="product-switch" role="group" aria-label="Kind of business for the examples">' +
          BUSINESS_KINDS.map(function (kind) {
            return (
              '<button type="button" class="btn product-switch-btn" data-start-product="' +
              kind.id +
              '" aria-pressed="' +
              (kind.id === state.startKind ? "true" : "false") +
              '">' +
              esc(kind.title) +
              "</button>"
            );
          }).join("") +
          "</div>"
        : "") +
      '<div class="example-list">' +
      startExamples()
        .map(function (shown) {
          return exampleButton(shown.example, shown.productId, shown.kindTitle);
        })
        .join("") +
      "</div>" +
      "</section>"
    );
  }

  // "Where this book is kept". Under Submit's /accounting/: this browser, and cloud.js's account
  // rows in #book-account. On diya-gl.co.uk: this browser, one book, and the link that saves it
  // on Submit. The Book tab adds the time of the last autosave.
  function renderStartKept(withAutosave) {
    var cloud = window.DiyaGlCloud;
    return (
      '<section class="start-kept" aria-labelledby="start-kept-heading">' +
      '<h3 id="start-kept-heading">' +
      (withAutosave ? "Where this book is kept" : "Where your book is kept") +
      "</h3>" +
      (withAutosave ? '<div id="book-kept">' + bookKeptHtml() + "</div>" : "<p>" + keptInBrowserHtml() + "</p>") +
      (withAutosave && savesToSubmit() ? renderSaveToSubmit() : "") +
      (cloud && cloud.isEnabled() ? '<div id="book-account" class="book-account"></div>' : "") +
      "</section>"
    );
  }

  function bookKeptHtml() {
    var status = saveStatusNow();
    var words = keptInBrowserHtml();
    if (isUnsavedExample()) words = "Once you change this example, this browser keeps your copy.";
    else if (status.notSaved) words = "This browser did not keep the book. Download it before you close this page.";
    else if (status.inAccount) words = "<strong>In your account:</strong> kept until you delete it, and this browser has a copy.";
    return '<p id="book-autosaved-at">' + window.DiyaGlFrame.saveStatusHtml(status) + "</p><p>" + words + "</p>";
  }

  function keptInBrowserHtml() {
    if (mode.embedded) {
      return "<strong>Saved in this browser:</strong> kept until you clear its site data. Download the book, or save it to your account, to keep it for good.";
    }
    if (savesToSubmit()) {
      return "<strong>Saved in this browser, no account:</strong> this site keeps one DIYA-GL book, until you clear its site data. To keep it for good, download it or save it to your account on DIY Accounting Submit.";
    }
    return "<strong>Saved in this browser, no account:</strong> kept in this browser until you clear its site data; download the file to keep it for good.";
  }

  function renderSaveToSubmit() {
    return (
      '<div class="save-to-submit">' +
      '<button type="button" class="btn btn-primary" id="save-to-submit">Save on DIY Accounting Submit</button>' +
      "<p>Submit opens this book after you sign in. There you can file from it and download it, and Resident Pro, " +
      esc(window.DIYA_GL_CLOUD_CONFIG.residentProPrice) +
      ", keeps it in your account.</p>" +
      "</div>"
    );
  }

  function mountAccount() {
    var slot = document.getElementById("book-account");
    if (slot && window.DiyaGlCloud) window.DiyaGlCloud.mountAccount(slot, { list: state.loaded });
  }

  var RUNNER_FILES = [
    { product: "bst", title: "Basic Sole Trader" },
    { product: "se", title: "Self Employed" },
    { product: "taxi", title: "Taxi Driver" },
    { product: "ltd", title: "Limited Company" },
  ];

  function renderStartOffline() {
    return (
      '<details class="start-offline" id="start-offline"' +
      (state.startOfflineOpen ? " open" : "") +
      ">" +
      '<summary>Use it offline (one file for each kind of business<span class="runner-version"></span>)</summary>' +
      "<p>Each file holds these pages for one kind of business. Save it, then open it with no network.</p>" +
      '<ul class="runner-list">' +
      RUNNER_FILES.map(function (runner) {
        return (
          '<li><a href="runners/diya-gl-' +
          runner.product +
          '.html" data-product="' +
          runner.product +
          '" download>' +
          esc(runner.title) +
          '<span class="runner-meta"></span></a></li>'
        );
      }).join("") +
      "</ul>" +
      "</details>"
    );
  }

  function renderEmptyState() {
    return (
      '<div class="empty-state">' +
      '<div class="start-top">' +
      '<p class="start-lede">Keep the records of a small UK business in your browser. DIYA-GL works out the accounts and the tax' +
      (mode.embedded ? "." : ", and nothing is uploaded.") +
      "</p>" +
      renderOpenMissing() +
      (mode.embedded
        ? '<p class="all-books"><a href="' +
          esc(window.DiyaGlSubmitHandoff.accountingUrl(window.DIYA_GL_CLOUD_CONFIG.submitOrigin)) +
          '">See all your DIYA-GL books</a></p>'
        : "") +
      '<div id="saved-books-slot">' +
      renderSavedBooks() +
      "</div>" +
      "</div>" +
      renderStartChoices(2) +
      '<div class="start-more">' +
      renderStartKept(false) +
      renderStartOffline() +
      "</div>" +
      "</div>"
    );
  }

  // The three ways to a book: a file, a new book, an example. level: their headings' level, 2 on
  // the start page and 4 inside the Book tab's "Open another book".
  function renderStartChoices(level) {
    return (
      '<p id="empty-state-message" class="view-lede" aria-live="polite"></p>' +
      '<div class="start-choices">' +
      renderStartOpen(level) +
      renderStartNew(level) +
      renderStartExamples(level) +
      "</div>"
    );
  }

  function renderStartOpen(level) {
    return (
      '<section class="start-choice start-open" aria-labelledby="start-open-heading">' +
      "<h" +
      level +
      ' id="start-open-heading" tabindex="-1">Open a file</h' +
      level +
      ">" +
      '<input type="file" id="file-picker" accept=".xlsx,.zip,.json,.xhtml,.html,.xml" class="sr-only" />' +
      '<label class="file-picker-label" for="file-picker">Choose a file</label>' +
      '<p class="drop-hint" id="drop-hint">' +
      DROP_HINT_RESTING +
      "</p>" +
      "</section>"
    );
  }

  // The kind of business first, then that kind's own fields. A company's first field is the
  // look-up at Companies House, which fills in the rest.
  function renderStartNew(level) {
    var manifest = state.newBookFormOpen ? startManifest() : null;
    return (
      '<section class="start-choice start-new" aria-labelledby="start-new-heading">' +
      "<h" +
      level +
      ' id="start-new-heading">New book</h' +
      level +
      ">" +
      "<p>One DIYA-GL book holds one business's records for a year.</p>" +
      '<button type="button" class="btn" id="new-book-btn" aria-expanded="' +
      (state.newBookFormOpen ? "true" : "false") +
      '">Start a new book</button>' +
      (state.newBookFormOpen && offersEveryKind() ? renderKindChoice() : "") +
      (manifest ? renderCompanyLookUp(manifest) + renderNewBookForm(manifest) : "") +
      "</section>"
    );
  }

  function renderKindChoice() {
    return (
      '<fieldset class="kind-choice"><legend>What kind of business is it?</legend>' +
      BUSINESS_KINDS.map(function (kind) {
        return (
          '<label class="kind-option"><input type="radio" name="business-kind" value="' +
          kind.id +
          '"' +
          (kind.id === state.startKind ? " checked" : "") +
          ' /><span class="kind-title">' +
          esc(kind.title) +
          '</span><span class="kind-holds">' +
          esc(kind.holds) +
          "</span></label>"
        );
      }).join("") +
      "</fieldset>"
    );
  }

  function looksUpCompanies(manifest) {
    return !!manifest.newBookFromCompany && offersEveryKind();
  }

  function renderCompanyLookUp(manifest) {
    if (!looksUpCompanies(manifest)) return "";
    return '<div id="company-book" class="company-book"></div><p class="new-book-or">Or type the details:</p>';
  }

  // The manifest's own short form -- a business name and a year end for a
  // sole trader -- that builds an empty but valid book and loads it into the
  // same state path an upload or example uses.
  // The form's fields. One that names a kind of filing shows when Submit takes that kind.
  function newBookFields(manifest) {
    var taken = window.DiyaGlSubmitFilings.taken().kinds;
    return manifest.newBook.fields.filter(function (field) {
      return !field.kind || taken.indexOf(field.kind) !== -1;
    });
  }

  // Submit's answer can come after the form is drawn: the fields it brings join the end.
  function askForNewBookFields(form, manifest) {
    var shown = newBookFields(manifest);
    if (shown.length === manifest.newBook.fields.length) return;
    window.DiyaGlSubmitFilings.ask().then(function () {
      if (!form.isConnected) return;
      var added = newBookFields(manifest).filter(function (field) {
        return !document.getElementById(field.id);
      });
      document.getElementById("new-book-error").insertAdjacentHTML("beforebegin", added.map(renderNewBookField).join(""));
    });
  }

  function renderNewBookForm(manifest) {
    return (
      '<form id="new-book-form" class="new-book-form" novalidate>' +
      newBookFields(manifest).map(renderNewBookField).join("") +
      '<p id="new-book-error" class="upload-error hidden" role="alert"></p>' +
      '<div class="new-book-form-actions">' +
      '<button type="submit" class="btn btn-primary">Create book</button>' +
      '<button type="button" class="btn" id="new-book-cancel">Cancel</button>' +
      "</div>" +
      "</form>"
    );
  }

  // What the form holds now, by field name, for the next kind's form.
  function newBookDraft() {
    var manifest = startManifest();
    var draft = Object.assign({}, state.newBookDraft);
    if (!manifest) return draft;
    newBookFields(manifest).forEach(function (field) {
      var input = document.getElementById(field.id);
      if (input) draft[field.name] = field.type === "checkbox" ? input.checked : input.value;
    });
    return draft;
  }

  // The first thing to answer: the kind, else the company look-up, else the kind's first field.
  function focusNewBook() {
    var manifest = startManifest();
    var first = !manifest
      ? document.querySelector('[name="business-kind"]')
      : document.getElementById(looksUpCompanies(manifest) ? "company-book-query" : manifest.newBook.fields[0].id);
    if (first) first.focus();
  }

  function lastDayOfMonth(iso) {
    return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);
  }

  // A package that runs in whole months has no place for a year that ends inside one, so the
  // form says so beside the box and offers the end of that month.
  function bindWholeMonths(field) {
    var input = document.getElementById(field.id);
    var advice = document.getElementById(field.id + "-advice");
    function show() {
      var yearEnd = parseRealDate(input.value);
      var monthEnd = yearEnd && lastDayOfMonth(yearEnd);
      advice.replaceChildren();
      if (!yearEnd || yearEnd === monthEnd) return;
      var words = document.createElement("span");
      words.textContent = field.wholeMonths + " A year that ends on " + fmtDate(yearEnd) + " does not fit it.";
      var use = document.createElement("button");
      use.type = "button";
      use.className = "btn";
      use.textContent = "Use " + fmtDate(monthEnd);
      use.addEventListener("click", function () {
        input.value = monthEnd;
        show();
        input.focus();
      });
      advice.append(words, use);
    }
    input.addEventListener("input", show);
    show();
  }

  function renderNewBookField(field) {
    if (field.type === "checkbox") {
      return (
        '<div class="editable-field editable-field-checkbox"><label for="' +
        esc(field.id) +
        '"><input type="checkbox" id="' +
        esc(field.id) +
        '" name="' +
        esc(field.name) +
        '"' +
        (state.newBookDraft[field.name] ? " checked" : "") +
        " /> " +
        esc(field.label) +
        "</label></div>"
      );
    }
    return (
      '<div class="editable-field">' +
      '<label for="' +
      esc(field.id) +
      '">' +
      esc(field.label) +
      "</label>" +
      '<input type="' +
      esc(field.type) +
      '" id="' +
      esc(field.id) +
      '" name="' +
      esc(field.name) +
      '"' +
      (field.type === "text" ? ' autocomplete="off"' : "") +
      (field.wholeMonths ? ' aria-describedby="' + esc(field.id) + '-advice"' : "") +
      ' value="' +
      esc(state.newBookDraft[field.name] || "") +
      '" />' +
      (field.wholeMonths ? '<div class="new-book-advice" id="' + esc(field.id) + '-advice" role="status"></div>' : "") +
      "</div>"
    );
  }

  // What this browser keeps, offered alongside the fresh options -- none loads without the reader
  // choosing it. diya-gl.co.uk keeps one book, shown by itself; a list, latest first, is for the
  // pages that keep several, and for a browser that held several before the site kept one.
  function renderSavedBooks() {
    if (state.savedBooks.length === 0) return "";
    if (savesToSubmit() && state.savedBooks.length === 1) {
      return (
        '<section class="saved-books" aria-labelledby="saved-books-heading">' +
        '<h2 id="saved-books-heading">Your book in this browser</h2>' +
        renderSavedBook(state.savedBooks[0], "div") +
        "</section>"
      );
    }
    return (
      '<section class="saved-books" aria-labelledby="saved-books-heading">' +
      '<h2 id="saved-books-heading">Your books in this browser</h2>' +
      '<ul class="saved-books-list">' +
      state.savedBooks
        .map(function (saved) {
          return renderSavedBook(saved, "li");
        })
        .join("") +
      "</ul>" +
      "</section>"
    );
  }

  function renderSavedBook(saved, tag) {
    var when = formatSavedAt(saved.savedAt);
    var details = [
      productTitle(saved.product),
      saved.yearEnd ? "year end " + fmtDate(saved.yearEnd) : "",
      when ? "saved " + when : "",
    ].filter(Boolean);
    return (
      "<" +
      tag +
      ' class="saved-book" data-book-id="' +
      esc(saved.bookId) +
      '">' +
      '<div class="saved-book-text"><strong class="saved-book-name">' +
      esc(saved.name) +
      "</strong>" +
      '<span class="saved-book-details">' +
      esc(details.join(", ")) +
      "</span></div>" +
      '<div class="saved-book-actions">' +
      '<button type="button" class="btn btn-primary" data-open-book="' +
      esc(saved.bookId) +
      '" aria-label="Open ' +
      esc(saved.name) +
      '">Open</button>' +
      '<button type="button" class="btn" data-delete-book="' +
      esc(saved.bookId) +
      '" aria-label="Delete ' +
      esc(saved.name) +
      '">Delete</button>' +
      "</div></" +
      tag +
      ">"
    );
  }

  function productTitle(productId) {
    var known = RUNNER_FILES.filter(function (file) {
      return file.product === productId;
    })[0];
    return known ? known.title : "";
  }

  // Redraws the list of saved books on the start page without redrawing the
  // rest of it, so a form being filled in keeps its text and a refused file its message.
  function renderSavedBooksInPlace() {
    var slot = document.getElementById("saved-books-slot");
    if (!slot) return;
    slot.innerHTML = renderSavedBooks();
    bindSavedBooks();
  }

  // Another tab saved or deleted a book. The start page lists the change; a
  // tab that holds the same book offers to load the copy just saved.
  function onOtherTabChange(message) {
    if (state.loaded) {
      if (message.deleted || message.bookId !== state.bookId) return;
      var bookId = state.bookId;
      showToast("This book changed in another tab", {
        label: "Load it",
        onClick: function () {
          openSavedBook(bookId);
        },
      });
      return;
    }
    checkForSavedBook().then(function () {
      if (!state.loaded) renderSavedBooksInPlace();
    });
  }

  function bindSavedBooks() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-open-book]"), function (btn) {
      btn.addEventListener("click", function () {
        openSavedBook(btn.getAttribute("data-open-book"));
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-delete-book]"), function (btn) {
      btn.addEventListener("click", function () {
        deleteSavedBook(btn.getAttribute("data-delete-book"));
      });
    });
  }

  function formatSavedAt(iso) {
    if (!iso) return "";
    try {
      var date = new Date(iso);
      if (isNaN(date.getTime())) return "";
      return date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return "";
    }
  }

  // A real calendar date, not just a string an <input type="date"> happened
  // to accept -- rejects "2026-02-30" the way a real year end never would.
  function parseRealDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (month < 1 || month > 12) return null;
    var date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return match[0];
  }

  // A quick, name-only shortcut for the one format every reader recognises
  // by its extension alone: the legacy .xls this pipeline has no reader
  // for regardless of what the bytes turn out to be. Everything else is
  // sniffed by content in the loader, never by name. Shared by the picker
  // and the drop zone, so a .xls-named file gets the same message through
  // either door.
  var LEGACY_XLS_MESSAGE = "That's the older .xls format. Open it in Excel or LibreOffice, save as .xlsx, and try again.";

  function isLegacyXlsName(name) {
    return /\.xls$/i.test(name);
  }

  function bindEmptyState() {
    var picker = document.getElementById("file-picker");
    var openMissingFile = document.getElementById("open-missing-file");
    if (openMissingFile) {
      openMissingFile.addEventListener("click", function () {
        picker.click();
      });
    }
    var missedFiling = state.openMissing && state.openMissing.filing;
    picker.addEventListener("change", function () {
      var file = picker.files && picker.files[0];
      if (!file) return;
      if (isLegacyXlsName(file.name)) {
        showEmptyStateMessage(LEGACY_XLS_MESSAGE, false);
        picker.value = "";
        return;
      }
      if (missedFiling) openFileForFiling(file, missedFiling);
      else loadFromAnySource(file);
    });

    var companyBookRoot = document.getElementById("company-book");
    if (companyBookRoot) {
      var start = state.companyBookStart;
      state.companyBookStart = null;
      window.DiyaGlCompanyBook.mount(companyBookRoot, { openBook: loadFromRegister, start: start });
    }

    document.getElementById("new-book-btn").addEventListener("click", function () {
      state.newBookDraft = newBookDraft();
      state.newBookFormOpen = !state.newBookFormOpen;
      render();
      if (state.newBookFormOpen) focusNewBook();
      else document.getElementById("new-book-btn").focus();
    });
    Array.prototype.forEach.call(document.querySelectorAll('[name="business-kind"]'), function (radio) {
      radio.addEventListener("change", function () {
        chooseKind(radio.value).then(function () {
          var chosen = document.querySelector('[name="business-kind"]:checked');
          if (chosen) chosen.focus();
        });
      });
    });

    var newBookForm = document.getElementById("new-book-form");
    if (newBookForm) {
      startManifest()
        .newBook.fields.filter(function (field) {
          return field.wholeMonths;
        })
        .forEach(bindWholeMonths);
      askForNewBookFields(newBookForm, startManifest());
      newBookForm.addEventListener("submit", function (e) {
        e.preventDefault();
        handleCreateNewBook();
      });
      document.getElementById("new-book-cancel").addEventListener("click", function () {
        state.newBookFormOpen = false;
        state.newBookDraft = {};
        render();
        document.getElementById("new-book-btn").focus();
      });
    }

    bindSavedBooks();
    bindStartPage();

    Array.prototype.forEach.call(document.querySelectorAll("[data-example]"), function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled) return;
        loadExample(btn.getAttribute("data-example"), btn.getAttribute("data-example-product"));
      });
    });
  }

  function bindStartPage() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-start-product]"), function (btn) {
      btn.addEventListener("click", function () {
        chooseKind(btn.getAttribute("data-start-product")).then(function () {
          var pressed = document.querySelector('.product-switch-btn[aria-pressed="true"]');
          if (pressed) pressed.focus();
        });
      });
    });

    var offline = document.getElementById("start-offline");
    offline.addEventListener("toggle", function () {
      state.startOfflineOpen = offline.open;
      if (offline.open) fillRunnerManifest(offline);
    });
    if (offline.open) fillRunnerManifest(offline);
    Array.prototype.forEach.call(offline.querySelectorAll("a[data-product]"), function (link) {
      link.addEventListener("click", function () {
        var event = window.buildRunnerDownloadEvent(link.dataset.product);
        if (typeof gtag === "function") gtag("event", event.name, event.params);
      });
    });
  }

  function fillRunnerManifest(offline) {
    runnerManifest().then(function (manifest) {
      if (manifest) showRunnerManifest(offline, manifest);
    });
  }

  // The runners' sizes and engine version, from the manifest
  // scripts/build-runner.mjs writes beside the files it describes. It is
  // built only into target/, so a local server finds no manifest: the fetch
  // fails and the list stays plain links. Fetched once per page, when the
  // disclosure first opens.
  var runnerManifestPromise = null;
  function runnerManifest() {
    if (!runnerManifestPromise) {
      runnerManifestPromise = fetch("runners/runners.json")
        .then(function (response) {
          return response.ok ? response.json() : null;
        })
        .catch(function () {
          return null;
        });
    }
    return runnerManifestPromise;
  }

  function showRunnerManifest(offline, manifest) {
    var version = manifest.length ? manifest[0]["diya-gl:engineVersion"] : null;
    var versionEl = offline.querySelector(".runner-version");
    if (version && versionEl) versionEl.textContent = ", version " + version;
    manifest.forEach(function (entry) {
      var meta = offline.querySelector('a[data-product="' + entry.product + '"] .runner-meta');
      if (meta) meta.textContent = " (" + (entry.bytes / (1024 * 1024)).toFixed(1) + " MB)";
    });
  }

  // The form's values by field name, each field's own required message
  // applied and a date field held to a real calendar date.
  function handleCreateNewBook() {
    var manifest = startManifest();
    var errorEl = document.getElementById("new-book-error");
    var values = {};
    var errors = [];
    newBookFields(manifest).forEach(function (field) {
      var input = document.getElementById(field.id);
      if (field.type === "checkbox") {
        values[field.name] = !!input.checked;
        return;
      }
      var value = input.value.trim();
      if (field.type === "date") {
        value = parseRealDate(value);
        if (!value) errors.push(field.required);
      } else if (field.required && !value) {
        errors.push(field.required);
      }
      values[field.name] = value;
    });

    if (errors.length > 0) {
      errorEl.textContent = errors.join(" ");
      errorEl.classList.remove("hidden");
      return;
    }
    errorEl.classList.add("hidden");
    errorEl.textContent = "";

    state.newBookDraft = newBookDraft();
    var label = manifest.newBook.label(values);
    loadThrough("Creating a new book for " + label + "…", Promise.resolve({ productId: manifest.id }), function () {
      return window.DiyaGlLoader.createNewBook(values, manifest);
    }).then(function (snapshot) {
      if (!snapshot) return showNewBookFailure();
      sendBookLoadedEvent(manifest.id, "new");
      showToast("Started a new book for " + label + ".");
    });
  }

  // Why the book was not created, beside the form's own fields: on a phone the page's own message
  // is off the top of the screen.
  function showNewBookFailure() {
    var errorEl = document.getElementById("new-book-error");
    if (!errorEl) return;
    errorEl.textContent = document.getElementById("empty-state-message").textContent;
    errorEl.classList.remove("hidden");
    showEmptyStateMessage("", false);
  }

  // Opens one book kept in this browser: read back by its id, loaded through
  // the loader every book takes, and kept under the same id from then on.
  function openSavedBook(bookId) {
    return window.DiyaGlAutosave.loadBook(bookId).then(function (saved) {
      if (!saved) {
        showToast("That book is no longer in this browser.");
        return checkForSavedBook().then(render);
      }
      var entity = saved.book.entityInformation || {};
      var label = entity.organizationIdentifier || (saved.source && saved.source.label) || "your book";
      return loadThrough(
        "Opening " + label + "…",
        window.DiyaGlLoader.productIdOfBook(saved.book).then(idOnly),
        function (sniffed, manifest) {
          return window.DiyaGlLoader.loadFromBookAndLines(saved.book, saved.lines, label, saved.source && saved.source.kind, manifest);
        },
        { editedAtLoad: !!(saved.source && saved.source.edited), bookId: saved.bookId, skipAutosave: true },
      ).then(function (snapshot) {
        if (snapshot) {
          window.DiyaGlAutosave.replaceKeptCopy(bookId);
          state.autosavedAt = saved.savedAt;
          renderSaveStatus();
          showToast("Opened " + snapshot.businessDetails.organizationIdentifier + ".");
        }
        return snapshot;
      });
    });
  }

  function idOnly(productId) {
    return { productId: productId };
  }

  // Deletes one book from this browser. The record stays in memory until the
  // next toast replaces this one, so Undo puts it back as it was.
  function deleteSavedBook(bookId) {
    return window.DiyaGlAutosave.loadBook(bookId).then(function (record) {
      return window.DiyaGlAutosave.deleteBook(bookId).then(function () {
        return checkForSavedBook().then(function () {
          render();
          if (!record) return;
          var name = (record.book && record.book.entityInformation && record.book.entityInformation.organizationIdentifier) || "the book";
          showToast("Deleted " + name + ".", {
            label: "Undo",
            onClick: function () {
              window.DiyaGlAutosave.saveBook(record)
                .then(checkForSavedBook)
                .then(function () {
                  if (!state.loaded) render();
                  showToast("Put " + name + " back.");
                });
            },
          });
        });
      });
    });
  }

  function showEmptyStateMessage(text, isError) {
    var msg = document.getElementById("empty-state-message");
    if (!msg) return;
    msg.textContent = text;
    msg.classList.toggle("upload-error", !!isError);
  }

  function setPickerBusy(busy) {
    Array.prototype.forEach.call(
      document.querySelectorAll(".empty-state button, .empty-state input, .book-open button, .book-open input"),
      function (el) {
        el.disabled = busy;
      },
    );
  }

  // ============================== loading ==============================
  // Every way in reaches the page through this one path: a sniff names the
  // product, the product's manifest is mounted if it is not the page's own,
  // the loader builds the snapshot with that manifest, and the page shows
  // it. The picker, the drop zone, the example buttons, the deep link, the
  // new-book form and the continue offer all arrive here. Resolves to the
  // snapshot, or to null once the error has been shown.
  function loadThrough(busyMessage, sniffing, loadWith, opts) {
    setPickerBusy(true);
    showEmptyStateMessage(busyMessage, false);
    return sniffing
      .catch(function (error) {
        if (!error.linkFailure) error.linkFailure = "damaged";
        throw error;
      })
      .then(function (sniffed) {
        return ensureManifest(sniffed.productId).then(function (manifest) {
          setPickerBusy(true);
          showEmptyStateMessage(busyMessage, false);
          return loadWith(sniffed, manifest);
        });
      })
      .then(function (snapshot) {
        loadedSourceName = null;
        applyLoadedSnapshot(snapshot, opts);
        return snapshot;
      })
      .catch(function (error) {
        state.arrivingFiling = null;
        if (opts && opts.onLinkFailure && opts.onLinkFailure(error)) return null;
        state.openingFromLink = false;
        setPickerBusy(false);
        showEmptyStateMessage(error && error.message ? error.message : String(error), true);
        return null;
      });
  }

  function loadExample(exampleKey, productId, opts) {
    return loadThrough(
      "Loading " + exampleName(exampleKey, productId) + "…",
      Promise.resolve({ productId: productId }),
      function (sniffed, mounted) {
        return window.DiyaGlLoader.loadExample(exampleKey, mounted);
      },
      opts,
    ).then(function (snapshot) {
      if (snapshot) {
        sendBookLoadedEvent(productId, "example");
        showToast("Loaded " + snapshot.businessDetails.organizationIdentifier + " (example)");
      }
      return snapshot;
    });
  }

  // The picker's change handler and the drop zone's drop handler both call
  // this. Format and product are sniffed by content inside the loader,
  // never by the name this File carries.
  // opts.bookId keeps the book under that id in this browser (an account book opened by its id).
  function loadFromAnySource(file, opts) {
    var loadedProductId = null;
    var loadedSourceKind = null;
    var loadedDifferences = [];
    return loadThrough(
      "Reading " + file.name + "…",
      window.DiyaGlLoader.sniff(file),
      function (sniffed, manifest) {
        loadedProductId = manifest.id;
        loadedSourceKind = sniffed.kind;
        loadedDifferences = sniffed.differences || [];
        return window.DiyaGlLoader.loadSniffed(sniffed, manifest);
      },
      opts,
    ).then(function (snapshot) {
      if (snapshot) {
        sendBookLoadedEvent(loadedProductId, loadedSourceKind);
        loadedSourceName = file.name;
        if (loadedDifferences.length === 0) {
          showToast("Loaded " + file.name);
        } else {
          showToast(
            "Loaded " +
              file.name +
              ". The book and the file differ in " +
              loadedDifferences.length +
              (loadedDifferences.length === 1 ? " place: " : " places: ") +
              loadedDifferences.join(" "),
            { label: "Dismiss", onClick: function () {} },
          );
        }
      }
      return snapshot;
    });
  }

  // The book built from the register: what sniffRegisterBook returns goes through the same
  // loader as a file read by sniff(), so autosave, the title and the views behave the same. Its
  // differences are the notice an iXBRL file's differences get.
  function loadFromRegister(sniffed) {
    var loadedDifferences = sniffed.differences || [];
    return loadThrough("Opening the book for " + sniffed.name + "…", Promise.resolve(sniffed), function (found, manifest) {
      return window.DiyaGlLoader.loadSniffed(found, manifest);
    }).then(function (snapshot) {
      if (snapshot) {
        sendBookLoadedEvent(snapshot.source.product, sniffed.kind);
        if (loadedDifferences.length === 0) {
          showToast("Opened a book for " + sniffed.name + " from Companies House.");
        } else {
          showToast(
            "Opened a book for " +
              sniffed.name +
              " from Companies House. Check " +
              loadedDifferences.length +
              (loadedDifferences.length === 1 ? " thing: " : " things: ") +
              loadedDifferences.join(" "),
            { label: "Dismiss", onClick: function () {} },
          );
        }
      }
      return snapshot;
    });
  }

  // ============================== drop zone ==============================
  // The empty-state card doubles as a drop target while no book is loaded;
  // the whole document listens so a drop still lands correctly when the
  // pointer is not exactly over the card. dragDepth counts nested
  // dragenter/dragleave pairs (every element under the pointer fires its
  // own), so the highlight only clears once the pointer has actually left
  // the page. A drop while a book is loaded is refused -- the toast's own
  // control is New, which clears the page back to the empty state without
  // touching the autosave record.

  var dragDepth = 0;

  function bindDropZone() {
    document.addEventListener("dragenter", function (e) {
      e.preventDefault();
      dragDepth++;
      if (!state.loaded) setDropHighlight(true);
    });
    document.addEventListener("dragover", function (e) {
      e.preventDefault();
    });
    document.addEventListener("dragleave", function () {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDropHighlight(false);
    });
    document.addEventListener("drop", function (e) {
      e.preventDefault();
      dragDepth = 0;
      setDropHighlight(false);
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      if (state.loaded) {
        showToast("Close this book first", { label: "Close this book", onClick: startNewBook });
        return;
      }
      if (isLegacyXlsName(file.name)) {
        showEmptyStateMessage(LEGACY_XLS_MESSAGE, false);
        return;
      }
      loadFromAnySource(file);
    });
  }

  function setDropHighlight(on) {
    var card = document.querySelector(".empty-state");
    if (card) card.classList.toggle("is-drag-over", on);
    var hint = document.getElementById("drop-hint");
    if (hint) {
      hint.textContent = on
        ? "Drop a workbook (.xlsx), a package zip, a diya-gl zip, a diya-gl JSON file or an accounts document (.xhtml, .html, .xml)"
        : DROP_HINT_RESTING;
    }
  }

  // Whether the live book still matches the source it names. The undo stack
  // holds this session's changes, so an undo back to an empty stack is back
  // to the source; editedAtLoad carries the answer across a continue, where
  // the stack starts empty however changed the book already is.
  function isEdited() {
    return state.editedAtLoad || window.DiyaGlEdits.undo.depth() > 0;
  }

  // An example that this browser keeps no copy of: it is written only once it is changed.
  function isUnsavedExample() {
    return !state.autosavedAt && !!SNAPSHOT.source && SNAPSHOT.source.kind === "example" && !isEdited();
  }

  // The record autosave keeps and the continue offer restores: the live
  // book and lines, where they came from and whether they still match it,
  // and which product's manifest they belong to.
  function workingBookRecord() {
    return {
      bookId: state.bookId,
      book: state.book,
      lines: state.lines,
      source: Object.assign({}, SNAPSHOT.source || { kind: "unknown", label: SNAPSHOT.scenario }, {
        product: active.id,
        edited: isEdited(),
      }),
      savedAt: new Date().toISOString(),
    };
  }

  // Clears the loaded book back to the empty page. A book that has been saved
  // is in the list this screen shows; an example that was never changed was
  // never saved.
  function closeCurrentBook() {
    state.loaded = false;
    state.filing = null;
    state.bookId = null;
    state.autosavedAt = null;
    state.autosaveFailed = false;
    state.fromWorkbook = false;
    state.book = null;
    state.lines = null;
    state.context = null;
    state.bookChecks = [];
    state.view = "year";
    state.openHelper = null;
    window.DiyaGlEdits.undo.clear();
    window.DiyaGlEdits.redo.clear();
    state.waitingEdits = [];
    render();
    checkForSavedBook().then(function () {
      if (!state.loaded) renderSavedBooksInPlace();
    });
  }

  // "New": back to the screen that offers a file, a fresh book, the books
  // kept in this browser and the examples.
  function startNewBook() {
    markStartPageStep();
    setQuery({ example: null, open: null, clientId: null, product: null, view: null, month: null });
    closeCurrentBook();
    document.getElementById("start-open-heading").focus();
  }

  function applySnapshot(snapshot, opts) {
    opts = opts || {};
    SNAPSHOT = snapshot;
    window.DIYA_GL_SNAPSHOT = snapshot;
    state.book = snapshot.book;
    state.lines = snapshot.lines;
    state.context = snapshot.context;
    state.bookChecks = window.DiyaGlEdits.bookChecks(snapshot);
    // A deep link never writes the autosave record -- whatever a reader had
    // saved before following the link stays exactly as it was.
    if (!opts.skipAutosave) autosaveCurrentBook();
    if (accountCopies()) window.DiyaGlCloud.bookChanged();
  }

  // The edit trail is reset before the snapshot lands, because the autosave
  // applySnapshot writes records whether the book is edited.
  function applyLoadedSnapshot(snapshot, opts) {
    state.openMissing = null;
    state.linkFailure = null;
    state.filing = state.arrivingFiling ? state.arrivingFiling() : null;
    state.arrivingFiling = null;
    state.startPageStep = !state.loaded && !state.openingFromLink && !state.summaryEntry;
    state.openingFromLink = false;
    state.newBookFormOpen = false;
    state.newBookDraft = {};
    state.assetAnswers = {};
    var sameBook = !!(state.bookId && opts && opts.bookId === state.bookId);
    if (!sameBook) state.loadKey = window.DiyaGlAutosave.newBookId();
    window.DiyaGlEdits.undo.clear();
    window.DiyaGlEdits.redo.clear();
    state.waitingEdits = [];
    state.editedAtLoad = !!(opts && opts.editedAtLoad);
    state.bookId = (opts && opts.bookId) || null;
    state.autosavedAt = null;
    state.autosaving = false;
    state.autosaveFailed = false;
    // Only the book data.js builds from a spreadsheet's cells arrives with no source.
    state.fromWorkbook = !snapshot.source;
    applySnapshot(snapshot, opts);
    if (accountCopies()) window.DiyaGlCloud.bookOpened();
    state.loaded = true;
    state.view = "year";
    state.openMonth = snapshot.months[0].key;
    state.openHelper = null;
    state.views = {};
    setPickerBusy(false);
    render();
    scrollViewToTop();
    // After the caller's own "Loaded" toast, so a refusal of the link is the message left showing.
    window.setTimeout(offerFilingFromLink, 0);
  }

  // Called at the one place state.book/state.lines change: applySnapshot,
  // which every book load and every committed edit goes through. Silent by
  // design but for the header's save status: a blocked or missing store degrades
  // to no-autosave (autosave.js's own contract) and the page carries on.
  function autosaveCurrentBook() {
    if (!state.book || !state.lines) return;
    // An example is kept only once it is changed: opening one writes nothing.
    if (!state.bookId && SNAPSHOT.source && SNAPSHOT.source.kind === "example" && !isEdited()) return;
    if (!state.bookId) state.bookId = window.DiyaGlAutosave.newBookId();
    var record = workingBookRecord();
    state.autosaving = true;
    var store = window.DiyaGlAutosave;
    var saving = savesToSubmit()
      ? store.saveAsOnlyBook(record)
      : store.saveBook(record).then(function (saved) {
          return { saved: saved, replaced: null };
        });
    state.autosaveDone = saving.then(function (result) {
      if (state.bookId === record.bookId) {
        state.autosaving = false;
        state.autosaveFailed = !result.saved;
        if (result.saved) state.autosavedAt = record.savedAt;
        renderSaveStatus();
      }
      if (!result.saved) return;
      requestStoragePersistence();
      if (result.replaced) offerReplacedBook(result.replaced);
    });
  }

  // The open book goes on under another id: in this browser, in the address, and in every link and
  // filing made from here on. What this browser kept under the old id stays there, unless cloud.js
  // moved it first.
  function continueAsBook(bookId) {
    state.bookId = bookId;
    autosaveCurrentBook();
    syncDeepLinkUrl();
  }

  // diya-gl.co.uk keeps one book. The book that was replaced stays in memory until the next
  // toast, so the reader can go back to it.
  function offerReplacedBook(replaced) {
    var name = (replaced.book.entityInformation && replaced.book.entityInformation.organizationIdentifier) || "your other book";
    showToast("This site keeps one book, and this one took the place of " + name + ".", {
      label: "Go back to " + name,
      onClick: function () {
        window.DiyaGlAutosave.saveAsOnlyBook(replaced).then(function () {
          return openSavedBook(replaced.bookId);
        });
      },
    });
  }

  // Asks the browser not to evict the autosave store under storage pressure,
  // once per page and only once the store has actually held something --
  // Chromium and Firefox both key this on the origin already having done
  // something worth keeping. The guard covers a browser with no Storage
  // Manager at all; the result decides nothing either way.
  var storagePersistenceRequested = false;

  function requestStoragePersistence() {
    if (storagePersistenceRequested) return;
    storagePersistenceRequested = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  }

  // ============================== the edit path ==============================
  // One route for every change: the state being replaced goes on the undo
  // stack, the edit function returns the new lines, the change is recorded
  // in the book's history, the whole book is recomputed from them
  // (calculator and checks both), and the page re-renders. A helper's whole
  // plan is one call, so it is one undo step and one history event.

  // A message with each entry number in it replaced by the reference or the detail that the grid
  // shows for that line: the grid does not show the number.
  function namingLines(message, lines) {
    return message.replace(/\b[A-Z]+-\d{4,}\b/g, function (number) {
      var line = lines.find(function (candidate) {
        return candidate.entryNumber === number;
      });
      if (!line) return number;
      var detail = line.detailComment ? "“" + line.detailComment + "”" : "the line of " + fmtDate(line.postingDate);
      return line.sourceJournalID === "payroll" ? detail : line.documentReference || detail;
    });
  }

  // A change made while another is being worked out waits for it: the edit
  // reads state.lines when it runs, so it builds on the change before it.
  function commit(edit, undoLabel, toastMessage, toastAction, reason) {
    if (state.committing) {
      return new Promise(function (resolve) {
        state.waitingEdits.push(function () {
          resolve(commit(edit, undoLabel, toastMessage, toastAction, reason));
        });
      });
    }
    state.committing = true;
    var previousBook = state.book;
    var previousLines = state.lines;
    return keyPressDone()
      .then(edit)
      .then(function (newLines) {
        return window.DiyaGlEdits.record(
          { book: previousBook, lines: previousLines },
          { book: previousBook, lines: newLines },
          undoLabel,
          reason,
        );
      })
      .then(function (recorded) {
        return window.DiyaGlLoader.recalculate(recorded.book, recorded.lines, state.context);
      })
      .then(function (snapshot) {
        window.DiyaGlEdits.undo.push(previousBook, previousLines, namingLines(undoLabel, previousLines));
        window.DiyaGlEdits.redo.clear();
        applySnapshot(snapshot);
        settleCommit();
        if (toastMessage) showToast(namingLines(toastMessage, previousLines), toastAction);
      })
      .catch(function (error) {
        settleCommit();
        console.error("That edit did not apply:", error);
        showToast(refusalText(error), lockedEntryReversal(error) || readRefusal(error));
      });
  }

  // A box reports its change before the key that left it moves the focus. Drawing the change at
  // once would take away the box that the key is moving to.
  function keyPressDone() {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, 0);
    });
  }

  // Draws the change just worked out, then starts the next one waiting.
  function settleCommit() {
    state.committing = false;
    renderKeepingFocus();
    var next = state.waitingEdits.shift();
    if (next) next();
  }

  // The engine's refusal names its own functions; the page says what to do.
  function refusalText(error) {
    var message = String((error && error.message) || error || "");
    if (/is reversed by /.test(message)) return "This entry is reversed. Add the corrected entry as a new one.";
    if (/is the reversal of /.test(message)) return "This entry reverses another. Add the corrected entry as a new one.";
    if (/opening bank balance line/.test(message)) return "This is the account's opening balance, so its direction and code stay.";
    if (error && error.name === "LockedPeriodError") return "This entry is in a period a filing has closed, so it stays as filed.";
    if (error && error.inPlainWords) return "Your records are unchanged, because the book would not open again. " + error.inPlainWords;
    return "That edit did not apply, so your records are unchanged.";
  }

  // A refusal that says what to do first stays until it is read.
  function readRefusal(error) {
    return error && error.inPlainWords ? { label: "OK", onClick: function () {} } : null;
  }

  // A line a filing locks is corrected by reversing it in a period still
  // open, so the toast of a refused edit on one offers that reversal.
  function lockedEntryReversal(error) {
    if (!error || error.name !== "LockedPeriodError" || !error.openDay) return null;
    var entryNumber = error.entryNumber;
    var openDay = error.openDay;
    return {
      label: "Reverse it on " + openDay,
      onClick: function () {
        commit(
          function () {
            return window.DiyaGlEdits.reverseEntry(state.book, state.lines, entryNumber, openDay);
          },
          "reverse " + entryNumber + " on " + openDay,
          "Reversed " + entryNumber + " on " + openDay + ". Enter the replacement in that period.",
          null,
          window.DiyaGlEdits.lockedReversalReason,
        );
      },
    };
  }

  // The seam for lines that arrive from somewhere other than this page's own
  // grid -- an agent session's edit through the MCP tools, a book built by
  // another surface. It lands on the same commit path, so it recalculates,
  // re-renders and undoes exactly like a hand edit.
  function setLines(lines, label) {
    return commit(
      function () {
        return lines;
      },
      label || "replace the book's lines",
      null,
    );
  }

  // A change to the book itself -- a business detail, the accounting
  // period, a helper that adds to the book rather than the lines. The tax
  // year the book declares is resolved afresh, so the rates the checks use
  // follow the book. One undo step.
  function commitBook(nextBook, undoLabel, toastMessage) {
    if (state.committing) {
      var changedFrom = state.book;
      return new Promise(function (resolve) {
        state.waitingEdits.push(function () {
          resolve(commitBook(changeOnto(changedFrom, nextBook, state.book), undoLabel, toastMessage));
        });
      });
    }
    state.committing = true;
    var previousBook = state.book;
    var previousLines = state.lines;
    return window.DiyaGlEdits.record({ book: previousBook, lines: previousLines }, { book: nextBook, lines: previousLines }, undoLabel)
      .then(function (recorded) {
        return window.DiyaGlLoader.recalculateWithBook(recorded.book, recorded.lines, state.context);
      })
      .then(function (snapshot) {
        window.DiyaGlEdits.undo.push(previousBook, previousLines, namingLines(undoLabel, previousLines));
        window.DiyaGlEdits.redo.clear();
        applySnapshot(snapshot);
        settleCommit();
        if (toastMessage) showToast(toastMessage);
      })
      .catch(function (error) {
        settleCommit();
        showToast("That change did not apply: " + (error && error.message ? error.message : error));
      });
  }

  // A change to the book and its lines together, such as a payslip that adds
  // its employee: edit resolves to { book, lines }. One undo step. It waits
  // its turn as commit does, so edit reads state.book and state.lines.
  function commitBookAndLines(edit, undoLabel, toastMessage) {
    if (state.committing) {
      return new Promise(function (resolve) {
        state.waitingEdits.push(function () {
          resolve(commitBookAndLines(edit, undoLabel, toastMessage));
        });
      });
    }
    state.committing = true;
    var previousBook = state.book;
    var previousLines = state.lines;
    return keyPressDone()
      .then(edit)
      .then(function (next) {
        return window.DiyaGlEdits.record({ book: previousBook, lines: previousLines }, next, undoLabel);
      })
      .then(function (recorded) {
        return window.DiyaGlLoader.recalculateWithBook(recorded.book, recorded.lines, state.context);
      })
      .then(function (snapshot) {
        window.DiyaGlEdits.undo.push(previousBook, previousLines, namingLines(undoLabel, previousLines));
        window.DiyaGlEdits.redo.clear();
        applySnapshot(snapshot);
        settleCommit();
        showToast(namingLines(toastMessage, previousLines));
      })
      .catch(function (error) {
        settleCommit();
        console.error("That edit did not apply:", error);
        showToast(refusalText(error), readRefusal(error));
      });
  }

  // What a change made to one state of the book makes of a later one: each detail that the change
  // touched takes its new value, and the rest stay as the later state has them. A list that both
  // added to keeps what each added.
  function changeOnto(before, after, current) {
    if (JSON.stringify(before) === JSON.stringify(after)) return current;
    function isTable(value) {
      return Object.prototype.toString.call(value) === "[object Object]";
    }
    if (before === undefined && Array.isArray(after)) before = [];
    if (Array.isArray(before) && Array.isArray(after) && Array.isArray(current)) {
      if (Math.min(after.length, current.length) < before.length) return after;
      return current
        .map(function (value, index) {
          return index < before.length ? changeOnto(before[index], after[index], value) : value;
        })
        .concat(after.slice(before.length));
    }
    if (!isTable(before) || !isTable(after) || !isTable(current)) return after;
    var changed = Object.assign({}, current);
    Object.keys(Object.assign({}, before, after)).forEach(function (key) {
      var value = changeOnto(before[key], after[key], current[key]);
      if (value === undefined) delete changed[key];
      else changed[key] = value;
    });
    return changed;
  }

  // Returns the recalculation promise, the same as commit and commitBook,
  // so a caller reaching this through window.DiyaGlPage.undo() (the topbar
  // button and Ctrl+Z fire it and walk away) can await the DOM actually
  // reflecting the undo rather than just the call having been made.
  function undoLastEdit() {
    return step(window.DiyaGlEdits.undo, window.DiyaGlEdits.redo, "Undid: ", "undo");
  }

  function redoLastUndo() {
    return step(window.DiyaGlEdits.redo, window.DiyaGlEdits.undo, "Redid: ", "redo");
  }

  // One step along the two stacks: takes the state on top of one, and leaves
  // the state it replaces on the other.
  function step(from, onto, done, word) {
    if (state.committing) return Promise.resolve();
    var previous = from.pop();
    if (!previous) {
      showToast("Nothing to " + word + ".");
      return Promise.resolve();
    }
    var left = { book: state.book, lines: state.lines };
    state.committing = true;
    // The step puts back the lines and the book as they were, and the history
    // keeps every event so far plus this one: the restore is recorded on top
    // of the current history, not the earlier one.
    // recalculateWithBook, not recalculate: a step over a year-end change has to
    // put back the tax year the restored book declares, not keep the one the
    // change brought in.
    return window.DiyaGlEdits.record({ book: state.book, lines: state.lines }, { book: previous.book, lines: previous.lines }, "restore")
      .then(function (recorded) {
        return window.DiyaGlLoader.recalculateWithBook(recorded.book, recorded.lines, state.context, word === "redo" || from.depth() > 0);
      })
      .then(function (snapshot) {
        onto.push(left.book, left.lines, previous.label);
        applySnapshot(snapshot);
        settleCommit();
        showToast(done + previous.label + ".");
      })
      .catch(function (error) {
        from.push(previous.book, previous.lines, previous.label);
        settleCommit();
        showToast("Could not " + word + ": " + (error && error.message ? error.message : error));
      });
  }

  // A copy of the live book with one dotted path set: "entityInformation.
  // organizationTown", "documentInfo.periodCoveredEnd".
  function bookWithField(book, path, value) {
    var next = JSON.parse(JSON.stringify(book));
    var segments = path.split(".");
    for (var s = 0; s < segments.length; s++) {
      if (segments[s] === "__proto__" || segments[s] === "constructor" || segments[s] === "prototype") {
        throw new Error("A book field path never names " + segments[s] + ": " + path);
      }
    }
    var target = next;
    for (var i = 0; i < segments.length - 1; i++) {
      if (!target[segments[i]]) target[segments[i]] = {};
      target = target[segments[i]];
    }
    var lastSegment = segments[segments.length - 1];
    if (lastSegment === "__proto__" || lastSegment === "constructor" || lastSegment === "prototype") {
      throw new Error("A book field path never names " + lastSegment + ": " + path);
    }
    target[lastSegment] = value;
    return next;
  }

  // The path a book field lives at: data-book-path when the view names one,
  // else documentInfo for the fields the manifest lists there and
  // entityInformation for everything else.
  function bookPathOf(input) {
    var explicit = input.getAttribute("data-book-path");
    if (explicit) return explicit;
    var field = input.getAttribute("data-book-field");
    var documentInfoFields = (active.bookFields && active.bookFields.documentInfo) || [];
    return (documentInfoFields.indexOf(field) === -1 ? "entityInformation." : "documentInfo.") + field;
  }

  // Every [data-book-field] input under root commits through commitBook on
  // change: a date field held to a real date, any other field to a value.
  function bindBookFields(root) {
    bindFlatRateFields(root);
    Array.prototype.forEach.call(root.querySelectorAll("[data-book-field]"), function (input) {
      var isDate = input.hasAttribute("data-date-field");
      var committed = isDate ? input.getAttribute("data-stored") : input.value;
      if (isDate) showStoredFormWhileEditing(input, fmtDate);
      input.addEventListener("change", function () {
        var value = input.value.trim();
        if (isDate) {
          value = parseEntryDate(value);
          if (!value) {
            input.value = committed;
            showToast("That is not a real date. The book is unchanged.");
            return;
          }
        }
        if (value === committed) return;
        if (!value) {
          input.value = committed;
          showToast("This detail cannot be empty. The book is unchanged.");
          return;
        }
        var label = input.labels.length ? input.labels[0].textContent : input.getAttribute("data-book-field");
        var edge = input.getAttribute("data-period-edge");
        if (edge) {
          var periodFrom = input.hasAttribute("data-whole-months")
            ? window.DiyaGlEntryForms.wholeMonthPeriod
            : window.DiyaGlEntryForms.accountingPeriod;
          var period = periodFrom(SNAPSHOT.period, edge, value, fmtDate);
          if (period.problem) {
            input.value = fmtDate(committed);
            input.setAttribute("data-stored", committed);
            showToast(period.problem);
            return;
          }
          var dated = bookWithField(state.book, "documentInfo.periodCoveredStart", period.start);
          commitBook(
            bookWithField(dated, "documentInfo.periodCoveredEnd", period.end),
            "change " + label,
            "Changed " + label + ". The year runs from " + fmtDate(period.start) + " to " + fmtDate(period.end) + ".",
          );
          return;
        }
        commitBook(bookWithField(state.book, bookPathOf(input), value), "change " + label, "Changed " + label + ".");
      });
    });
  }

  // ============================== summary ==============================

  // The year at a glance: the headline totals, the charts and the months
  // through the year. A product whose module declares no headlines says so.
  function renderSummary() {
    if (!SNAPSHOT.context.productMod.HEADLINES) return "<h2>Summary</h2><p>This book has no summary figures.</p>";
    var rounding = active.wholePounds ? wholePoundsNote(active.wholePounds.summaryNote) : "";
    return "<h2>Summary</h2>" + rounding + '<div id="headlines-strip-mount"></div>';
  }

  // ============================== year table + drill ==============================

  function renderYear() {
    return (
      "<h2>Months and entries</h2>" +
      (active.wholePounds ? wholePoundsNote(active.wholePounds.yearNote) : "") +
      renderYearSummarySticky() +
      renderLineSearch() +
      renderYearTableScroll() +
      renderMonthCards()
    );
  }

  function renderYearSummarySticky() {
    var a = SNAPSHOT.annual;
    return (
      '<div class="year-summary-sticky" id="year-summary-sticky">' +
      active.yearTable.sticky
        .map(function (pair) {
          return (
            '<div class="ys-row"><span>' +
            esc(pair[0]) +
            '</span><span class="ys-value">' +
            fmtYear({ key: pair[1] }, a[pair[1]]) +
            "</span></div>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  // The full set of category columns fits no desktop landscape width
  // without an overflow, so the table shows the manifest's default columns
  // and folds the rest behind an "All categories" toggle. The columns the
  // manifest keeps hidden always are component cells whose sum a visible
  // composite column already carries. Every hidden column is still in the
  // DOM -- CSS hides it, the markup never drops it -- so its r-key stays
  // where the render-coverage and equivalence sweeps expect it, and a
  // composite column (no single cell holds its sum) is appended after every
  // category column rather than spliced among them, so none of their
  // positions move.
  function yearTableColumns() {
    var defaults = active.yearTable.defaultColumns;
    var alwaysHidden = active.yearTable.alwaysHidden;
    var cols = SNAPSHOT.categories.map(function (c) {
      var visibility = alwaysHidden.indexOf(c.key) !== -1 ? "always" : defaults.indexOf(c.key) !== -1 ? "default" : "toggle";
      return { key: c.key, label: c.label, computed: c.computed, visibility: visibility, sheet: c.sheet, cell: c.cell };
    });
    active.yearTable.composite.forEach(function (composite) {
      cols.push({ key: composite.key, label: composite.label, computed: true, visibility: "default", from: composite.from });
    });
    return cols;
  }

  function yearColClass(c) {
    var classes = [];
    if (c.computed) classes.push("col-computed");
    if (c.visibility === "always") classes.push("col-hidden-always");
    if (c.visibility === "toggle") classes.push("col-toggle");
    return classes.join(" ");
  }

  function yearColValue(c, row) {
    if (!c.from) return row[c.key];
    return c.from.reduce(function (sum, key) {
      return sum + row[key];
    }, 0);
  }

  // A year figure for one column, in the unit its cell holds. A composite is in
  // whole pounds when every cell it adds up is.
  function fmtYear(c, value) {
    var whole = (c.from || [c.key]).every(function (key) {
      var category = SNAPSHOT.categories.filter(function (each) {
        return each.key === key;
      })[0];
      return !!category && roundsToWholePounds(category.sheet, category.cell);
    });
    return whole && Number.isInteger(value) ? fmtWhole(value) : fmtMoney(value);
  }

  // The month row's cell for one column, keyed when the sheet carries a cell
  // for it: the manifest says which.
  function monthlyRk(monthLabel, categoryKey) {
    var pair = active.yearTable.monthlyCell(monthLabel, SNAPSHOT.context.productMod, categoryKey);
    return pair ? rkFor(pair[0], pair[1]) : "";
  }

  function allCategoriesVisible() {
    return !!yearState().allCategories;
  }

  function loadAllCategoriesPreference() {
    try {
      return window.localStorage.getItem("diya-books-all-categories") === "true";
    } catch (e) {
      return false;
    }
  }

  function saveAllCategoriesPreference(value) {
    try {
      window.localStorage.setItem("diya-books-all-categories", value ? "true" : "false");
    } catch (e) {
      /* private browsing or storage disabled: the toggle just won't persist */
    }
  }

  function renderYearTableScroll() {
    var cats = yearTableColumns();
    var basis = bookIsVatRegistered() ? '<span class="col-basis">, net</span>' : "";
    var head =
      "<tr><th>Month</th>" +
      cats
        .map(function (c) {
          return '<th class="' + yearColClass(c) + '">' + esc(c.label) + basis + "</th>";
        })
        .join("") +
      "</tr>";

    var rows = SNAPSHOT.months
      .map(function (m) {
        var row = SNAPSHOT.monthly[m.key];
        var isOpen = state.openMonth === m.key;
        var cells = cats
          .map(function (c) {
            return '<td class="' + yearColClass(c) + '"' + monthlyRk(m.label, c.key) + ">" + fmtMoney(yearColValue(c, row)) + "</td>";
          })
          .join("");
        var mainRow =
          '<tr class="year-row' +
          (isOpen ? " is-open" : "") +
          '" data-month="' +
          m.key +
          '" tabindex="0" role="button" aria-expanded="' +
          (isOpen ? "true" : "false") +
          '"><td class="month-cell"><span class="disclosure" aria-hidden="true">▸</span> ' +
          esc(m.label) +
          "</td>" +
          cells +
          "</tr>";
        // A narrow app shows the month cards instead of this table and
        // opens the detail inside the card, so only one copy of the
        // entries grid is ever in the document.
        var detailRow =
          isOpen && !showsCards()
            ? '<tr class="month-detail-row"><td colspan="' + (cats.length + 1) + '">' + renderMonthDetail(m.key) + "</td></tr>"
            : "";
        return mainRow + detailRow;
      })
      .join("");

    var a = SNAPSHOT.annual;
    var totals =
      "<tr><th>Year total</th>" +
      cats
        .map(function (c) {
          var attr = c.from ? "" : rkFor(c.sheet, c.cell);
          return '<td class="' + yearColClass(c) + '"' + attr + ">" + fmtYear(c, yearColValue(c, a)) + "</td>";
        })
        .join("") +
      "</tr>";

    return (
      '<div class="year-table-controls"><label class="all-categories-toggle">' +
      '<input type="checkbox" id="all-categories-toggle"' +
      (allCategoriesVisible() ? " checked" : "") +
      " /> All categories</label></div>" +
      '<div class="year-table-scroll' +
      (allCategoriesVisible() ? " show-all-categories" : "") +
      '"><table class="year-table"><thead>' +
      head +
      "</thead><tbody>" +
      rows +
      renderOutsideYearRow(cats) +
      renderYearAdjustmentsRow(cats) +
      '</tbody><tfoot class="year-totals">' +
      totals +
      "</tfoot></table></div>"
    );
  }

  // The lines no month row holds because their date is outside the year. Where
  // the year's figures count them, their row carries the amounts; elsewhere it
  // says the total leaves them out. A VAT-registered book may hold the months
  // beside its year for its VAT returns, so there the check says which are wrong.
  function outsideYearCount() {
    if (SNAPSHOT.outsideYear.counted) return SNAPSHOT.outsideYear.count;
    var check = bookCheckById("book-dates-in-period");
    return check && check.result !== "pass" ? check.offenders.length : 0;
  }

  function outsideYearWords() {
    var count = outsideYearCount();
    var one = count === 1;
    var total = SNAPSHOT.outsideYear.counted ? (one ? "counts it" : "counts them") : one ? "leaves it out" : "leaves them out";
    return count + (one ? " entry" : " entries") + ". The Year total " + total + ".";
  }

  function outsideYearLinkHtml() {
    return '<button type="button" class="outside-year-link" data-show-check="book-dates-in-period">See the check</button>';
  }

  function renderOutsideYearRow(cats) {
    var outside = SNAPSHOT.outsideYear;
    if (!outsideYearCount()) return "";
    return (
      '<tr class="year-adjustments outside-year"><th>Dated outside the year<span class="outside-year-words">' +
      esc(outsideYearWords()) +
      "</span>" +
      outsideYearLinkHtml() +
      "</th>" +
      cats
        .map(function (c) {
          return (
            '<td class="' +
            yearColClass(c) +
            '">' +
            (outside.counted
              ? fmtMoney(yearColValue(c, outside.row))
              : '<span aria-hidden="true">–</span><span class="visually-hidden">Not counted</span>') +
            "</td>"
          );
        })
        .join("") +
      "</tr>"
    );
  }

  function renderOutsideYearCard(card) {
    var outside = SNAPSHOT.outsideYear;
    if (!outsideYearCount()) return "";
    return (
      '<div class="month-card year-adjustments-card outside-year"><div class="month-card-head"><span class="month-name">Dated outside the year</span>' +
      (outside.counted ? '<span class="mono">' + fmtMoney(outside.row[card.headline]) + "</span>" : "") +
      '</div><p class="outside-year-words">' +
      esc(outsideYearWords()) +
      "</p>" +
      outsideYearLinkHtml() +
      "</div>"
    );
  }

  // What the Year total takes from outside the months: the row it counts, or nil.
  function countedOutsideYear() {
    var outside = SNAPSHOT.outsideYear;
    if (outside.counted) return outside.row;
    var nil = {};
    Object.keys(outside.row).forEach(function (key) {
      nil[key] = 0;
    });
    return nil;
  }

  function bindOutsideYear() {
    els.viewRoot.querySelectorAll("[data-show-check]").forEach(function (button) {
      button.addEventListener("click", function () {
        var id = button.getAttribute("data-show-check");
        state.view = "checks";
        render();
        scrollViewToTop();
        var row = els.viewRoot.querySelector('[data-book-check="' + id + '"]');
        if (!row) return;
        row.setAttribute("tabindex", "-1");
        row.focus();
        row.scrollIntoView({ block: "center" });
      });
    });
  }

  // What the workbook adds for the year alone, after the last month: the
  // Year total less the sum of the months, column by column. Each non-zero
  // figure names its source from the manifest's yearTable.adjustments.
  function yearAdjustment(c) {
    // A bookkeeping column, with no workbook cell for its year, has nothing to add.
    if (!c.from && !c.cell) return 0;
    var months = SNAPSHOT.months.reduce(
      function (sum, m) {
        return sum + yearColValue(c, SNAPSHOT.monthly[m.key]);
      },
      yearColValue(c, countedOutsideYear()),
    );
    var difference = Math.round((yearColValue(c, SNAPSHOT.annual) - months) * 100) / 100;
    return Math.abs(difference) < 0.005 ? 0 : difference;
  }

  function yearAdjustmentSources(key) {
    return (active.yearTable.adjustments || [])
      .filter(function (adjustment) {
        return adjustment.column === key;
      })
      .map(function (adjustment) {
        return adjustment.source;
      });
  }

  function yearAdjustmentHtml(key, amount) {
    if (!amount) return '<span aria-hidden="true">–</span><span class="visually-hidden">No adjustment</span>';
    var sources = yearAdjustmentSources(key).join("; ");
    return (
      '<span data-adjustment-source="' +
      esc(sources) +
      '" title="' +
      esc(sources) +
      '">' +
      fmtMoney(amount) +
      '</span><span class="visually-hidden">: ' +
      esc(sources) +
      "</span>"
    );
  }

  function renderYearAdjustmentsRow(cats) {
    return (
      '<tr class="year-adjustments"><th>Year-end adjustments</th>' +
      cats
        .map(function (c) {
          return (
            '<td class="' +
            yearColClass(c) +
            '" data-adjustment="' +
            esc(c.key) +
            '">' +
            yearAdjustmentHtml(c.key, yearAdjustment(c)) +
            "</td>"
          );
        })
        .join("") +
      "</tr>"
    );
  }

  // The journals whose lines the shared grid shows; a manifest leaves one
  // out to render its lines through its own month detail instead.
  function gridJournals() {
    return active.months.journals.filter(function (journal) {
      return journal.entriesGrid !== false;
    });
  }

  // A manifest's own journal entry, for its optional add descriptor.
  function journalById(id) {
    var journals = active.months.journals;
    for (var i = 0; i < journals.length; i++) {
      if (journals[i].id === id) return journals[i];
    }
    return null;
  }

  function bookIsVatRegistered() {
    var entity = (state.book && state.book.entityInformation) || {};
    return entity["diya-gl:vatRegistered"] === true;
  }

  // A VAT-registered book's month: its sales and its purchases as net, VAT and gross, summed from
  // the month's lines as the VAT return reads them. A credit note and a reversal count against.
  function monthVatFiguresHtml(monthKey) {
    if (!bookIsVatRegistered()) return "";
    var entries = SNAPSHOT.entries[monthKey] || {};
    function line(journal, label) {
      var sum = { net: 0, vat: 0, gross: 0 };
      (entries[journal] || []).forEach(function (r) {
        var figures = window.DiyaGlLineVat.figuresOf(r);
        var sign = r.reverses || r.creditNote ? -1 : 1;
        sum.net += sign * figures.net;
        sum.vat += sign * figures.vat;
        sum.gross += sign * figures.gross;
      });
      return (
        '<p class="month-vat-line" data-month-vat="' +
        journal +
        '"><span class="month-vat-label">' +
        esc(label) +
        '</span> <span class="mono" data-month-vat-figure="net">' +
        fmtMoney(sum.net) +
        '</span> net, <span class="mono" data-month-vat-figure="vat">' +
        fmtMoney(sum.vat) +
        '</span> VAT, <span class="mono" data-month-vat-figure="gross">' +
        fmtMoney(sum.gross) +
        "</span> gross</p>"
      );
    }
    return '<div class="month-vat-figures">' + line("sales", "Sales") + line("purchases", "Purchases") + "</div>";
  }

  function renderMonthDetail(monthKey) {
    var row = SNAPSHOT.monthly[monthKey];
    var monthMeta = SNAPSHOT.months.filter(function (m) {
      return m.key === monthKey;
    })[0];
    var summary =
      '<div class="month-summary-grid">' +
      active.yearTable.summary
        .map(function (item) {
          return (
            '<div class="month-summary-item"><span class="caps-label">' +
            esc(item[0]) +
            '</span><span class="value"' +
            (item[2] ? monthlyRk(monthMeta.label, item[1]) : "") +
            ">" +
            fmtMoney(row[item[1]]) +
            "</span></div>"
          );
        })
        .join("") +
      "</div>";

    // A manifest that carries figures the summary grid has no bucket for --
    // cells no category column reads, no row derives -- lists them here
    // instead: one line a group the book holds a figure of, each figure with
    // its r-key attribute.
    var stripRows = active.yearTable.monthCardRows
      ? active.yearTable.monthCardRows(SNAPSHOT, SNAPSHOT.months.indexOf(monthMeta), helpers)
      : null;
    var stripHtml =
      stripRows && stripRows.length
        ? '<div class="month-card-strip">' +
          stripRows
            .map(function (r) {
              return (
                '<p class="month-card-line"><span class="figure-label">' +
                esc(r.label) +
                ":</span> " +
                r.figures
                  .map(function (figure) {
                    return (
                      esc(figure.before) +
                      '<span class="figure-value"' +
                      (figure.rkAttr || "") +
                      ">" +
                      figure.value +
                      "</span>" +
                      esc(figure.after)
                    );
                  })
                  .join("") +
                "</p>"
              );
            })
            .join("") +
          "</div>"
        : "";

    var detailHtml = active.yearTable.monthDetail ? active.yearTable.monthDetail(monthKey, state, helpers) : "";

    // The month's name heads its detail, with the entries toggle beside it.
    var entries = SNAPSHOT.entries[monthKey];
    var toggleHtml = "";
    var entriesHtml = "";
    if (entries) {
      var open = yearState().entriesOpen;
      var lineCount = gridJournals().reduce(function (sum, journal) {
        return sum + entries[journal.id].length;
      }, 0);
      toggleHtml =
        '<button type="button" class="btn entries-toggle" id="entries-toggle" aria-expanded="' +
        (open ? "true" : "false") +
        '">' +
        (open
          ? "Hide entries"
          : "Show entries — " +
            window.DiyaGlPasteLines.linesWord(lineCount) +
            (gridJournals().length === 1 ? " in " + esc(gridJournals()[0].label) : "")) +
        "</button>";
      entriesHtml = open ? renderEntriesTables(entries, monthKey) : "";
    } else {
      entriesHtml = '<p class="entries-note">' + esc(monthMeta.label) + " carries no entries in this book.</p>";
    }
    var headHtml = '<div class="month-detail-head"><h3 class="month-detail-name">' + esc(monthMeta.label) + "</h3>" + toggleHtml + "</div>";

    return (
      '<div class="month-detail">' + headHtml + summary + monthVatFiguresHtml(monthKey) + stripHtml + detailHtml + entriesHtml + "</div>"
    );
  }

  // The entries grid: the month's own posted lines, editable in place. An
  // amount commits through changeLineAmount, the row's delete through
  // removeLine, and the row under the rule adds one through the journal's
  // add edit. Every commit recomputes the whole book. With more than two
  // journals a switch above the grid shows one journal at a time.
  function renderEntriesTables(entries, monthKey) {
    var journals = gridJournals();
    var onPhone = showsCards();
    // A phone's own list: a line is its date, its name and its amount, and a press opens the rest.
    function lineList(journal) {
      return (
        '<section class="line-list" data-line-list="' +
        esc(journal.id) +
        '"><h3 class="line-list-head">' +
        esc(journal.label) +
        "</h3>" +
        (entries[journal.id].length
          ? "<ul>" +
            entries[journal.id]
              .map(function (r, index) {
                return "<li>" + linePress(r, journal.id, index) + "</li>";
              })
              .join("") +
            "</ul>"
          : '<p class="entries-note">No lines in this month.</p>') +
        "</section>"
      );
    }
    function table(journal) {
      return (
        '<table class="entries-table' +
        (entryColumns(journal.id).length > 6 ? " is-wide" : "") +
        '" role="table" data-journal="' +
        esc(journal.id) +
        '"><caption>' +
        esc(journal.label) +
        '</caption><thead role="rowgroup"><tr role="row">' +
        entryColumns(journal.id)
          .map(function (column) {
            return entryHeadCell(journal.id, column);
          })
          .join("") +
        '<th class="entry-col-actions" role="columnheader" data-col="actions"><span class="sr-only">Add or remove</span></th></tr></thead><tbody role="rowgroup">' +
        sortedEntries(entries[journal.id], journal.id)
          .map(function (r) {
            return entryRow(r, journal.id);
          })
          .join("") +
        "</tbody>" +
        addEntryRow(journal.id, monthKey) +
        "</table>"
      );
    }
    var switchHtml = "";
    var shown = journals;
    if (journals.length > 2) {
      var chosen = yearState().journal || journals[0].id;
      shown = journals.filter(function (journal) {
        return journal.id === chosen;
      });
      switchHtml =
        '<div class="journal-switch" role="group" aria-label="Journal">' +
        journals
          .map(function (journal) {
            return (
              '<button type="button" class="journal-switch-btn" data-journal-switch="' +
              esc(journal.id) +
              '" aria-pressed="' +
              (journal.id === chosen ? "true" : "false") +
              '">' +
              esc(journal.label) +
              "</button>"
            );
          })
          .join("") +
        "</div>";
    }
    return (
      switchHtml +
      '<div class="entries-columns">' +
      shown.map(onPhone ? lineList : table).join("") +
      "</div>" +
      '<p class="entries-note">' +
      (onPhone
        ? "Press a line to change it or remove it."
        : "Change an amount or remove a line and the whole book recalculates. Ctrl+Z (⌘Z) undoes the last change.") +
      "</p>"
    );
  }

  // ============================== sorting a month's lines ==============================

  // What a sorted column orders by. The other columns do not sort.
  var SORTS = {
    date: function (r) {
      return r.date;
    },
    detail: function (r) {
      return r.label.toLowerCase();
    },
    employee: function (r) {
      return r.label.toLowerCase();
    },
    amount: function (r) {
      return r.reverses ? -r.amount : r.amount;
    },
    gross: function (r) {
      return r.reverses ? -r.amount : r.amount;
    },
  };

  function sortOf(journal) {
    return yearState().sort[journal] || { column: "date", descending: false };
  }

  function entryHeadCell(journal, column) {
    var className = "entry-col-" + column.id + (column.figure ? " entry-figure-head" : "");
    var place = '" role="columnheader" data-col="' + column.id + '"';
    if (!SORTS[column.id]) return '<th class="' + className + place + ">" + esc(column.head) + "</th>";
    var sort = sortOf(journal);
    var order = sort.column !== column.id ? "" : ' aria-sort="' + (sort.descending ? "descending" : "ascending") + '"';
    return (
      '<th class="' +
      className +
      place +
      order +
      '><button type="button" class="entry-sort" data-sort-lines="' +
      column.id +
      '" data-sort-journal="' +
      esc(journal) +
      '">' +
      esc(column.head) +
      "</button></th>"
    );
  }

  // The lines in the chosen order; lines that tie keep the order of their dates.
  function sortedEntries(entries, journal) {
    var sort = sortOf(journal);
    var valueOf = SORTS[sort.column];
    var way = sort.descending ? -1 : 1;
    return entries.slice().sort(function (a, b) {
      var left = valueOf(a);
      var right = valueOf(b);
      if (typeof left === "string") return way * left.localeCompare(right, "en-GB");
      return way * (left - right);
    });
  }

  function bindSorting() {
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-sort-lines]"), function (head) {
      head.addEventListener("click", function () {
        var journal = head.getAttribute("data-sort-journal");
        var column = head.getAttribute("data-sort-lines");
        var was = sortOf(journal);
        yearState().sort[journal] = { column: column, descending: was.column === column && !was.descending };
        render();
        els.viewRoot.querySelector('[data-sort-journal="' + journal + '"][data-sort-lines="' + column + '"]').focus();
      });
    });
  }

  // ============================== finding a line of the year ==============================

  var MOST_FOUND = 50;

  function renderLineSearch() {
    return (
      '<div class="line-search" role="search"><label for="line-search">Find a line</label>' +
      '<input type="search" id="line-search" autocomplete="off" placeholder="Name, reference, account or amount" value="' +
      esc(yearState().search) +
      '" /><div id="line-found">' +
      foundLinesHtml() +
      '</div><p class="sr-only" id="line-found-said" role="status"></p></div>'
    );
  }

  // Each line of the year with its month and its journal. key names it to a phone's sheet.
  function linesOfYear() {
    var all = [];
    SNAPSHOT.months.forEach(function (month) {
      active.months.journals.forEach(function (journal) {
        ((SNAPSHOT.entries[month.key] || {})[journal.id] || []).forEach(function (r, index) {
          all.push({ r: r, monthKey: month.key, journal: journal, key: lineKey(r, index) });
        });
      });
    });
    return all;
  }

  // Every word typed is in the line's name, reference or account, starts one of its amounts, or is
  // its account's number in an earlier format.
  function matchesSearch(line, words, accountsAsked) {
    var r = line.r;
    var text = [r.label, r.detail, r.account, accountName(r.account)].join(" ").toLowerCase();
    var amounts = [Math.abs(r.amount).toFixed(2)];
    if (vatLineColumns(line.journal.id)) amounts.push(Math.abs(window.DiyaGlLineVat.figuresOf(r).net).toFixed(2));
    return words.every(function (word, index) {
      var figure = word.replace(/[£,]/g, "");
      return (
        text.indexOf(word) !== -1 ||
        accountsAsked[index] === r.account ||
        (/^\d+(\.\d*)?$/.test(figure) &&
          amounts.some(function (amount) {
            return amount.indexOf(figure) === 0;
          }))
      );
    });
  }

  function foundLinesHtml() {
    var words = yearState().search.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return "";
    var accountsAsked = words.map(accountWords);
    var found = linesOfYear().filter(function (line) {
      return matchesSearch(line, words, accountsAsked);
    });
    var said = found.length === 0 ? "No line of the year matches." : window.DiyaGlPasteLines.linesWord(found.length) + " found.";
    if (found.length > MOST_FOUND) said += " The first " + MOST_FOUND + " are here; type more to narrow them.";
    return (
      '<p class="line-found-count">' +
      said +
      "</p>" +
      (found.length ? '<ul class="line-found">' : "") +
      found
        .slice(0, MOST_FOUND)
        .map(function (line) {
          var r = line.r;
          var account = accountName(r.account);
          return (
            '<li><button type="button" class="line-press is-found" data-found-line="' +
            esc(line.key) +
            '" data-found-month="' +
            esc(line.monthKey) +
            '" data-found-journal="' +
            esc(line.journal.id) +
            '"><span class="line-press-date">' +
            esc(fmtDate(r.date)) +
            '</span><span class="line-press-name">' +
            esc(r.label || account) +
            '<span class="line-found-more">' +
            esc([line.journal.label, account === line.journal.label ? "" : account, r.detail].filter(Boolean).join(", ")) +
            '</span></span><span class="line-press-amount">' +
            fmtMoney(r.reverses ? -r.amount : r.amount) +
            "</span></button></li>"
          );
        })
        .join("") +
      (found.length ? "</ul>" : "")
    );
  }

  // Takes the reader to a line where it is kept: a search's answer, a figure's line and a check's
  // line all come here. The line's journal shows, a search closes, and a phone opens the line in
  // its sheet. key names the line as lineKey does; field is the box that takes the focus, and a
  // line with no such box gives its first one, or its row.
  function openLine(monthKey, journalId, key, field) {
    var year = yearState();
    var isInGrid = gridJournals().some(function (one) {
      return one.id === journalId;
    });
    state.view = "year";
    state.openMonth = monthKey;
    year.entriesOpen = true;
    year.search = "";
    year.sheet = null;
    if (isInGrid) year.journal = journalId;
    if (isInGrid && showsCards()) {
      year.sheet = { monthKey: monthKey, journal: journalId, key: key };
      state.focusAfterSheet = ".line-sheet";
    }
    if (field || !year.sheet) {
      state.focusEntry = key;
      state.focusField = field;
    }
    render();
  }

  function bindLineSearch() {
    var box = document.getElementById("line-search");
    var found = document.getElementById("line-found");
    var typing = null;
    function bindFound() {
      Array.prototype.forEach.call(found.querySelectorAll("[data-found-line]"), function (press) {
        press.addEventListener("click", function () {
          var journal = press.getAttribute("data-found-journal");
          var field = showsCards() ? null : "name";
          // A fare stands on its own card, which has no name box.
          if (journalById(journal).entriesGrid === false) field = "amount";
          openLine(press.getAttribute("data-found-month"), journal, press.getAttribute("data-found-line"), field);
        });
      });
    }
    bindFound();
    box.addEventListener("input", function () {
      yearState().search = box.value;
      found.innerHTML = foundLinesHtml();
      bindFound();
      window.clearTimeout(typing);
      typing = window.setTimeout(function () {
        if (!box.isConnected) return;
        var count = found.querySelector(".line-found-count");
        document.getElementById("line-found-said").textContent = count ? count.textContent : "";
      }, 500);
    });
  }

  // ============================== pasting rows ==============================

  // How the add row's journal reads a pasted cell: the same rules as its boxes. A column the rows
  // leave out takes the choice that stands in the add row.
  function pasteReaders(journal) {
    var descriptor = (journalById(journal) || {}).add || {};
    var draft = yearState().addDraft[journal] || {};
    var takesVat = vatLineColumns(journal);

    function options(column, values) {
      if (column.id === "account") {
        return ((SNAPSHOT.chart && SNAPSHOT.chart[journal]) || []).map(function (account) {
          return { value: account.code, label: accountName(account.code) };
        });
      }
      if (column.id === "vatCode") return window.DiyaGlEdits.vatChoices;
      return column.field ? ownOptions(journal, column.field, values.account, values.direction) : null;
    }

    return {
      options: options,
      date: function (text) {
        // Numbers and Excel give a date its time of day when the cell holds one.
        var day = text.replace(/[ T]\d{1,2}:\d{2}(:\d{2})?$/, "");
        if (day === "") return { problem: "There is no date." };
        var date = parseEntryDate(day, SNAPSHOT.period);
        if (!date) return { problem: "“" + text + "” is not a date." };
        var problem = dateProblem(day, date);
        return problem ? { problem: problem.text } : { value: date };
      },
      figure: function (text) {
        var problem = amountProblem(text);
        return problem ? { problem: problem } : { value: parseAmount(text) };
      },
      standing: function (column, values) {
        var choices = options(column, values);
        var stands = choices.filter(function (choice) {
          return choice.value === draft[column.id] || (column.id === "employee" && choice.label === draft.employee);
        })[0];
        if (stands) return stands.value;
        // Nobody's pay goes to the first employee on the list.
        if (column.id === "employee") return null;
        return choices.length ? choices[0].value : null;
      },
      accountWords: accountWords,
      vatWords: function (text) {
        var rate = /^(\d+)(\.0+)?\s*%?$/.exec(text);
        var choice =
          rate &&
          window.DiyaGlEdits.vatChoices.filter(function (one) {
            return Math.round(one.taxRate * 100) === Number(rate[1]);
          })[0];
        return choice ? choice.value : text;
      },
      // The whole row, once each cell reads: its figures together, and its period.
      finish: function (values) {
        var figures = values;
        if (takesVat) {
          figures = window.DiyaGlLineVat.complete(values, values.vatCode, window.DiyaGlLineVat.rateOf(values.vatCode));
          if (figures.problem) return figures;
        }
        var amount = takesVat ? figures.gross : values.amount;
        if (amount === 0) return { problem: "The amount is nil." };
        var lock = SNAPSHOT.context.engine.lockingFiling(state.book, { sourceJournalID: journal, postingDate: values.date });
        if (lock) return { problem: fmtDate(values.date) + (lock.kind === "close" ? " is in a closed period." : " is in a filed period.") };
        var shown = Object.assign({}, values, takesVat ? { net: figures.net, vat: figures.vat, gross: figures.gross } : {});
        var entry = Object.assign({}, shown, { kind: descriptor.kind, journal: journal, amount: amount, payRun: {} });
        if (takesVat && figures.stated) entry.taxAmount = figures.vat;
        return { values: shown, entry: entry };
      },
    };
  }

  function pastedPlan(paste) {
    return window.DiyaGlPasteLines.plan(paste.text, entryColumns(paste.journal), pasteReaders(paste.journal));
  }

  function renderPastePreview(view) {
    var paste = yearState().paste;
    if (!paste || view.id !== "year") return "";
    var readers = pasteReaders(paste.journal);
    function print(column, value, values) {
      if (column.id === "date") return fmtDate(value);
      if (column.figure) return fmtMoney(value || 0);
      var options = readers.options(column, values);
      if (!options) return value;
      return options.filter(function (option) {
        return option.value === value;
      })[0].label;
    }
    return window.DiyaGlPasteLines.previewHtml(
      pastedPlan(paste),
      entryColumns(paste.journal),
      journalById(paste.journal).label,
      print,
      esc,
    );
  }

  function bindPastePreview() {
    var year = yearState();
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll(".entry-add-row"), function (row) {
      row.addEventListener("paste", function (event) {
        var text = event.clipboardData ? event.clipboardData.getData("text/plain") : "";
        if (!window.DiyaGlPasteLines.isRows(text)) return;
        event.preventDefault();
        year.paste = { journal: row.getAttribute("data-add-journal"), monthKey: row.getAttribute("data-add-month"), text: text };
        render();
        els.viewRoot.querySelector(".paste-preview").focus();
      });
    });
    var preview = els.viewRoot.querySelector(".paste-preview");
    if (!preview) return;
    var paste = year.paste;

    function close() {
      year.paste = null;
      state.focusAddJournal = paste.journal;
      render();
    }
    preview.querySelector("[data-paste-cancel]").addEventListener("click", close);
    var addButton = preview.querySelector("[data-paste-add]");
    if (addButton) {
      addButton.addEventListener("click", function () {
        var entries = pastedPlan(paste)
          .rows.map(function (row) {
            return row.entry;
          })
          .filter(Boolean);
        var elsewhere = entries.filter(function (entry) {
          return (active.months.keyOf ? active.months.keyOf({ postingDate: entry.date }) : entry.date.slice(0, 7)) !== paste.monthKey;
        }).length;
        var added = window.DiyaGlPasteLines.linesWord(entries.length) + " to " + journalById(paste.journal).label;
        close();
        state.focusAddJournal = paste.journal;
        commit(
          function () {
            return window.DiyaGlEdits.addEntries(state.book, state.lines, entries);
          },
          "add " + added,
          "Added " + added + (elsewhere ? ", " + elsewhere + " of them in other months." : "."),
        );
      });
    }
    preview.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      keepTabInside(preview, event);
    });
  }

  // What names a line of the open month to its sheet: its number, or its place where it shares one.
  function lineKey(r, index) {
    return r.addressable ? r.entryNumber : "at-" + index;
  }

  function linePress(r, journal, index) {
    return (
      '<button type="button" class="line-press" data-open-line="' +
      esc(lineKey(r, index)) +
      '" data-line-journal="' +
      esc(journal) +
      '"><span class="line-press-date">' +
      esc(fmtDate(r.date).replace(/ \d{4}$/, "")) +
      '</span><span class="line-press-name">' +
      esc(r.label || accountName(r.account)) +
      entryStandingMark(r) +
      (r.posted ? "" : ' <span class="entry-flag">no account</span>') +
      '</span><span class="line-press-amount">' +
      fmtMoney(r.reverses ? -r.amount : r.amount) +
      "</span></button>"
    );
  }

  // The open line or the empty line on a phone, over the page, with the Add button that opens the
  // empty one. The sheet holds the boxes that the grid holds on a wide screen, one to a row.
  function renderLineSheet(view) {
    var year = yearState();
    var entries = view.id === "year" && showsCards() && year.entriesOpen && state.openMonth && SNAPSHOT.entries[state.openMonth];
    if (!entries) {
      year.sheet = null;
      return "";
    }
    var addButton = '<button type="button" class="btn btn-primary line-add" data-open-add>Add a line</button>';
    var sheet = year.sheet;
    if (!sheet || sheet.monthKey !== state.openMonth) {
      year.sheet = null;
      return addButton;
    }
    var body;
    if (sheet.key === null) {
      body =
        '<label class="line-sheet-journal"><span>Goes in</span><select data-sheet-journal>' +
        optionsHtml(
          gridJournals().map(function (journal) {
            return { value: journal.id, label: journal.label };
          }),
          sheet.journal,
        ) +
        "</select></label>" +
        sheetTable(sheet.journal, addEntryRow(sheet.journal, sheet.monthKey, true));
    } else {
      var r = entries[sheet.journal].filter(function (entry, index) {
        return lineKey(entry, index) === sheet.key;
      })[0];
      // A new date can take the line to another month.
      if (!r) {
        year.sheet = null;
        state.focusAfterSheet = "[data-open-add]";
        return addButton;
      }
      body = sheetTable(sheet.journal, stackedEntry(r, sheet.journal));
    }
    return (
      addButton +
      '<div class="line-sheet" role="dialog" aria-modal="true" aria-labelledby="line-sheet-title" tabindex="-1"><div class="line-sheet-head">' +
      '<h3 id="line-sheet-title">' +
      esc(sheet.key === null ? "Add a line" : journalById(sheet.journal).label + " line") +
      '</h3><button type="button" class="btn" data-close-sheet>Done</button></div>' +
      body +
      "</div>"
    );
  }

  function sheetTable(journal, rows) {
    return '<table class="entries-table" data-journal="' + esc(journal) + '">' + rows + "</table>";
  }

  function sheetRemoveCell(r) {
    return (
      '<td colspan="2" class="entry-actions"><button type="button" class="btn line-remove" data-delete-entry="' +
      esc(r.entryNumber) +
      '">Remove this line</button></td>'
    );
  }

  // A choice whose words its box cuts shows them whole underneath. The box itself still says
  // them all to a screen reader.
  function showCutChoices(panel) {
    Array.prototype.forEach.call(panel.querySelectorAll(".entries-table select"), function (select) {
      var cell = select.closest("td");
      var whole = cell.querySelector(".line-sheet-whole");
      if (whole) whole.remove();
      var chosen = select.options[select.selectedIndex];
      if (!chosen) return;
      var style = getComputedStyle(select);
      var pen = document.createElement("canvas").getContext("2d");
      pen.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
      var room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - SELECT_ARROW_WIDTH;
      if (pen.measureText(chosen.text).width <= room) return;
      whole = document.createElement("div");
      whole.className = "line-sheet-whole";
      whole.setAttribute("aria-hidden", "true");
      whole.textContent = chosen.text;
      select.after(whole);
    });
  }

  // The arrow that a browser draws inside a select, in pixels.
  var SELECT_ARROW_WIDTH = 24;

  function stackedEntry(r, journal) {
    return (
      '<tbody data-entry="' +
      esc(r.entryNumber) +
      '">' +
      entryColumns(journal)
        .map(function (column) {
          return '<tr><th scope="row">' + esc(column.head) + "</th>" + entryCell(r, journal, column) + "</tr>";
        })
        .join("") +
      (isOpenToEdits(r) && isPayrollJournal(journal) ? payslipChangeRow(r, 2) : "") +
      (r.reverses || r.reversedBy ? "" : "<tr>" + (r.addressable ? sheetRemoveCell(r) : "<th></th>" + entryActionsCell(r)) + "</tr>") +
      "</tbody>"
    );
  }

  // Tab goes round a dialog's own controls.
  function keepTabInside(dialog, event) {
    if (event.key !== "Tab") return;
    var stops = Array.prototype.filter.call(dialog.querySelectorAll('button, input, select, summary, [tabindex="0"]'), function (control) {
      return control.getClientRects().length > 0;
    });
    var last = stops[stops.length - 1];
    if (event.shiftKey && (event.target === stops[0] || event.target === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault();
      stops[0].focus();
    }
  }

  function bindLineSheet() {
    var year = yearState();
    function open(sheet, focusOn) {
      year.sheet = sheet;
      render();
      var target = els.viewRoot.querySelector(focusOn);
      if (target) target.focus();
    }
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-open-line]"), function (press) {
      press.addEventListener("click", function () {
        open(
          { monthKey: state.openMonth, journal: press.getAttribute("data-line-journal"), key: press.getAttribute("data-open-line") },
          ".line-sheet",
        );
      });
    });
    var addButton = els.viewRoot.querySelector("[data-open-add]");
    if (addButton) {
      addButton.addEventListener("click", function () {
        open(
          { monthKey: state.openMonth, journal: year.journal || gridJournals()[0].id, key: null },
          '.line-sheet [data-add-field="date"]',
        );
      });
    }
    if (state.focusAfterSheet) {
      var after = els.viewRoot.querySelector(state.focusAfterSheet);
      state.focusAfterSheet = null;
      if (after) after.focus();
    }
    var panel = els.viewRoot.querySelector(".line-sheet");
    if (!panel) return;

    function close() {
      open(null, year.sheet.key === null ? "[data-open-add]" : '[data-open-line="' + CSS.escape(year.sheet.key) + '"]');
    }
    showCutChoices(panel);
    panel.addEventListener("change", function () {
      showCutChoices(panel);
    });
    panel.querySelector("[data-close-sheet]").addEventListener("click", close);
    var journalBox = panel.querySelector("[data-sheet-journal]");
    if (journalBox) {
      journalBox.addEventListener("change", function () {
        year.journal = journalBox.value;
        open({ monthKey: state.openMonth, journal: journalBox.value, key: null }, "[data-sheet-journal]");
      });
    }
    // Ahead of the boxes' own Escape, which takes back what is typed in one.
    panel.addEventListener(
      "keydown",
      function (event) {
        if (event.key === "Escape") {
          if (event.target.getAttribute("data-dirty") === "true" || event.target.closest(".entry-delete-ask")) return;
          event.preventDefault();
          close();
          return;
        }
        keepTabInside(panel, event);
      },
      true,
    );
  }

  // The columns of one journal's grid, in order: its heading, its saved lines and its add row all
  // read this list. A figure column stands at the right. A column with a field is one of the
  // journal's own, which its manifest names.
  function entryColumns(journal) {
    var descriptor = (journalById(journal) || {}).add || {};
    var fields = descriptor.fields || [];
    function own(isFigure) {
      return fields
        .filter(function (field) {
          return (field.type === "number") === isFigure;
        })
        .map(function (field) {
          return { id: field.id, head: field.label, field: field, figure: isFigure };
        });
    }
    var date = { id: "date", head: "Date" };
    var account = { id: "account", head: "Account" };
    var reference = { id: "documentReference", head: "Reference" };
    var detail = { id: "detail", head: "Detail" };
    if (descriptor.kind === "payroll") {
      return [date, account].concat(own(false), [{ id: "amount", head: "Gross pay", figure: true }], own(true));
    }
    var amount = { id: "amount", head: "Amount", figure: true };
    if (descriptor.kind === "bank") return [date, account].concat(own(false), [reference, detail, amount]);
    var figures = vatLineColumns(journal)
      ? [
          { id: "vatCode", head: "VAT code" },
          { id: "net", head: "Net", figure: true },
          { id: "vat", head: "VAT", figure: true },
          { id: "gross", head: "Gross", figure: true },
        ]
      : [amount];
    return [date, account, reference, detail].concat(own(false), figures);
  }

  // The words for an account: the name that the book gives it, as words.js has it, and the code
  // of an account that the book does not declare.
  var namedBook = null;
  var accountNames = {};
  function accountName(code) {
    if (namedBook !== SNAPSHOT.book) {
      namedBook = SNAPSHOT.book;
      accountNames = window.DiyaGlWords.accountNames(namedBook.accounts);
    }
    return accountNames[code] || String(code);
  }

  // The long code of an account that a person names by its number in an earlier format, alone or
  // before its name as in "4000 — Sales". Any other words stay as they are.
  function accountWords(text) {
    var number = /^\s*(\d+)\s*(?:[—–-]\s.*)?$/.exec(text);
    if (!number) return text;
    var book = SNAPSHOT.book;
    var chart = { documentInfo: book.documentInfo, entityInformation: book.entityInformation, accounts: book.accounts };
    var account = SNAPSHOT.context.engine.migrateToV5(chart, [{ accountMainID: number[1] }]).lines[0].accountMainID;
    return account === number[1] ? text : account;
  }

  // A line that can be changed shows one control, the select, whose options are the accounts'
  // names. A line the edit functions cannot name on its own (see entryAmountCell), and either
  // line of a reversal pair, shows the name as text, with no picker.
  function entryAccountCell(r, journal) {
    var display =
      '<span class="entry-account-name">' +
      esc(accountName(r.account)) +
      "</span>" +
      (r.posted
        ? ""
        : ' <span class="entry-flag" title="This account is outside the book\'s chart, so the amount reaches no total">no account</span>');
    if (!isOpenToEdits(r)) return "<td>" + display + "</td>";

    var accounts = (SNAPSHOT.chart && SNAPSHOT.chart[journal]) || [];
    var inChart = accounts.some(function (a) {
      return a.code === String(r.account);
    });
    // An entry already posted outside the chart (an import, not this page's
    // own add row -- that only ever offers chart codes) keeps its own value
    // as the select's first option, so opening the picker never silently
    // reassigns it to whichever account sorts first.
    var options =
      (inChart ? "" : '<option value="' + esc(r.account) + '" selected>' + esc(accountName(r.account)) + " — outside chart</option>") +
      accounts
        .map(function (account) {
          return (
            '<option value="' +
            esc(account.code) +
            '"' +
            (inChart && String(r.account) === account.code ? " selected" : "") +
            ">" +
            esc(accountName(account.code)) +
            "</option>"
          );
        })
        .join("");
    var outsideChart = r.posted
      ? ""
      : '<span class="entry-flag" title="This account is outside the book\'s chart, so the amount reaches no total">no account</span> ';
    return (
      "<td>" +
      outsideChart +
      '<select class="entry-account-select" data-account-entry="' +
      esc(r.entryNumber) +
      '" data-account-journal="' +
      esc(journal) +
      '" aria-label="Account for entry ' +
      esc(r.entryNumber) +
      '">' +
      options +
      "</select></td>"
    );
  }

  // The posting date, editable the same way as the account: a real date
  // input rather than a picker of period-legal choices, because a date
  // outside the accounting period is exactly what book-dates-in-period has
  // to be able to catch when a reader types one in.
  // The box shows the date as "5 Apr 2026" and takes the stored form,
  // 2026-04-05, only while it is being edited (bindEntriesGrid).
  function entryDateCell(r) {
    if (!isOpenToEdits(r)) return "<td>" + esc(fmtDate(r.date)) + "</td>";
    return (
      '<td><input type="text" class="entry-date-input" data-date-entry="' +
      esc(r.entryNumber) +
      '" data-stored="' +
      esc(r.date) +
      '" aria-label="Date for entry ' +
      esc(r.entryNumber) +
      '" value="' +
      esc(fmtDate(r.date)) +
      '" /></td>'
    );
  }

  var SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  var EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
  var MS_PER_DAY = 86400000;

  // Every date the page prints, as "5 Apr 2026": from a stored ISO date, an
  // ISO timestamp, a Date or a workbook's day serial. Anything else prints as
  // it came.
  function fmtDate(value) {
    if (value === undefined || value === null || value === "") return "";
    var iso;
    if (typeof value === "number" && isFinite(value)) iso = new Date(EXCEL_EPOCH_MS + Math.round(value) * MS_PER_DAY).toISOString();
    else if (value instanceof Date && !isNaN(value.getTime())) iso = value.toISOString();
    else iso = String(value);
    var real = parseRealDate(iso.slice(0, 10));
    if (!real) return String(value);
    return Number(real.slice(8, 10)) + " " + SHORT_MONTHS[Number(real.slice(5, 7)) - 1] + " " + real.slice(0, 4);
  }

  // A date as a person types it: 2026-04-05, 5 Apr 2026, 05/04/2026, 5-4-26 or 5.4.26. period is the
  // { start, end } a date with no year falls in; without one, a date with no year is not read.
  function parseEntryDate(text, period) {
    var value = String(text || "").trim();
    if (parseRealDate(value)) return value;
    var named = /^(\d{1,2})[\s-]*([A-Za-z]{3})[A-Za-z]*(?:[\s-]+(\d{4}|\d{2}))?$/.exec(value);
    var numeric = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/.exec(value);
    var read = named || numeric;
    if (!read) return null;
    var month = named
      ? SHORT_MONTHS.indexOf(named[2].charAt(0).toUpperCase() + named[2].slice(1, 3).toLowerCase()) + 1
      : Number(numeric[2]);
    if (month < 1) return null;
    var monthAndDay = "-" + String(month).padStart(2, "0") + "-" + read[1].padStart(2, "0");
    if (read[3]) return parseRealDate((read[3].length === 2 ? "20" : "") + read[3] + monthAndDay);
    return period ? sameDayInPeriod(monthAndDay, period) || parseRealDate(period.start.slice(0, 4) + monthAndDay) : null;
  }

  // "-04-13" in the year that puts it inside the period, or null when no year does.
  function sameDayInPeriod(monthAndDay, period) {
    for (var year = Number(period.start.slice(0, 4)); year <= Number(period.end.slice(0, 4)); year++) {
      var date = parseRealDate(year + monthAndDay);
      if (date && date >= period.start && date <= period.end) return date;
    }
    return null;
  }

  // A sale or purchase in a VAT-registered book shows and takes its VAT code, net, VAT and gross.
  // A bank, cash or payroll line, and every line of a book that is not VAT registered, keeps one amount.
  function vatLineColumns(journal) {
    if (journal !== "sales" && journal !== "purchases") return false;
    var descriptor = (journalById(journal) || {}).add;
    if (descriptor && descriptor.kind) return false;
    var entity = (state.book && state.book.entityInformation) || {};
    return entity["diya-gl:vatRegistered"] === true;
  }

  function entryRow(r, journal) {
    var isPair = r.reverses || r.reversedBy;
    return (
      '<tr role="row" class="entry-row' +
      (r.posted ? "" : " is-unposted") +
      (isPair ? " is-reversal-pair" : "") +
      '" data-entry="' +
      esc(r.entryNumber) +
      '">' +
      entryColumns(journal)
        .map(function (column) {
          return inColumn(entryCell(r, journal, column), column.id);
        })
        .join("") +
      inColumn(entryActionsCell(r), "actions") +
      "</tr>" +
      (isOpenToEdits(r) && isPayrollJournal(journal) ? payslipChangeRow(r, entryColumns(journal).length + 1) : "")
    );
  }

  // A cell of the entries table with its role and its column, which the narrow layout places it by.
  function inColumn(cell, columnId) {
    return cell.replace("<td", '<td role="cell" data-col="' + columnId + '"');
  }

  // A line takes a change where it stands unless it shares its number with another, a reversal
  // pairs it with another line, or a filing or a period close holds it.
  function isOpenToEdits(r) {
    return r.addressable && !r.reverses && !r.reversedBy && !r.lockedBy;
  }

  function entryCell(r, journal, column) {
    if (column.id === "date") return entryDateCell(r);
    if (column.id === "account") return entryAccountCell(r, journal);
    if (column.id === "documentReference") return entryWordsCell(r, "reference", "entry-reference", r.detail, "Reference");
    if (column.id === "detail") return entryWordsCell(r, "name", "entry-detail", r.label, "Detail");
    if (column.id === "vatCode") return entryVatCodeCell(r);
    if (column.id === "amount") return entryAmountCell(r);
    if (column.field) return entryOwnCell(r, journal, column);
    return entryVatFigureCell(r, column);
  }

  // A line's words, in a box where the line takes a change.
  function entryWordsCell(r, box, className, text, label) {
    var mark = box === "name" ? entryStandingMark(r) : "";
    if (!isOpenToEdits(r)) return entryTextCell(className, text, mark);
    return (
      '<td><input type="text" class="entry-words-input ' +
      className +
      '" autocomplete="off" data-' +
      box +
      '-entry="' +
      esc(r.entryNumber) +
      '" data-stored="' +
      esc(text) +
      '" title="' +
      esc(text) +
      '" aria-label="' +
      esc(label + " for entry " + r.entryNumber) +
      '" value="' +
      esc(text) +
      '" />' +
      mark +
      "</td>"
    );
  }

  function entryTextCell(className, text, mark) {
    return '<td><span class="' + className + '" title="' + esc(text) + '">' + esc(text) + "</span>" + (mark || "") + "</td>";
  }

  // A column the journal's manifest names: the line's own value, in the words its add row uses.
  function entryOwnCell(r, journal, column) {
    var value = r.own[column.id];
    if (column.figure) return '<td class="entry-amount">' + fmtMoney(Number(value) || 0) + "</td>";
    if (column.id === "employee") return entryTextCell("entry-detail", r.label, entryStandingMark(r));
    var fixed = (column.id === "code" || column.id === "direction") && isOpeningBankBalance(r);
    if (fixed && column.id === "code") return entryTextCell("entry-own", "Opening balance (" + value + ")");
    var options = withStoredOption(ownOptions(journal, column.field, r.account, r.own.direction), value || "");
    if (fixed || !isOpenToEdits(r)) {
      var chosen = options.filter(function (option) {
        return option.value === (value || "");
      })[0];
      return entryTextCell("entry-own", chosen.label);
    }
    return (
      '<td><select class="entry-own-select" data-' +
      (column.id === "paymentMethod" ? "payment" : column.id) +
      '-entry="' +
      esc(r.entryNumber) +
      '" aria-label="' +
      esc(column.head + " for entry " + r.entryNumber) +
      '">' +
      optionsHtml(options, value || "") +
      "</select></td>"
    );
  }

  // A company's bank account opens with a line on the year's first day under a transfer's code, and
  // the workbook reads that line as the balance brought forward. Its direction and code stay.
  function isOpeningBankBalance(r) {
    if (active.id !== "ltd" || r.own.code !== "BC") return false;
    var line = lineByNumber(r.entryNumber);
    return !!line && SNAPSHOT.context.engine.isLtdBookOpeningBankLine(state.book, line);
  }

  // The choices of a column the journal's manifest names. A bank code depends on the line's
  // account and direction.
  function ownOptions(journal, field, account, direction) {
    if (field.options) return field.options;
    var descriptor = (journalById(journal) || {}).add || {};
    return (descriptor.codes && descriptor.codes(SNAPSHOT, account, direction)) || [];
  }

  // A line from a file can hold a value its journal's list does not offer, such as a payment by
  // debit card. It stays the line's own value and reads as words.
  function withStoredOption(options, value) {
    var isOffered = options.some(function (option) {
      return option.value === value;
    });
    if (isOffered) return options;
    var words = /^[a-z-]+$/.test(value) ? value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, " ") : value;
    return [{ value: value, label: words }].concat(options);
  }

  function entryVatEditable(r, figures) {
    return isOpenToEdits(r) && !figures.reverseCharge;
  }

  function entryVatFigureCell(r, column) {
    var figures = window.DiyaGlLineVat.figuresOf(r);
    var value = figures[column.id];
    if (!entryVatEditable(r, figures)) {
      return '<td class="entry-amount" data-vat-figure="' + column.id + '">' + fmtMoney((r.reverses ? -1 : 1) * value) + "</td>";
    }
    return (
      '<td class="entry-amount"><input class="entry-amount-input entry-vat-control" inputmode="decimal" data-vat-box="' +
      column.id +
      '" data-vat-' +
      column.id +
      '-entry="' +
      esc(r.entryNumber) +
      '" data-stored="' +
      value.toFixed(2) +
      '" aria-label="' +
      esc(column.head + " for entry " + r.entryNumber) +
      '" value="' +
      esc(fmtMoney(value)) +
      '" /></td>'
    );
  }

  function entryVatCodeCell(r) {
    var figures = window.DiyaGlLineVat.figuresOf(r);
    var choices = window.DiyaGlEdits.vatChoices;
    var known = choices.some(function (choice) {
      return choice.value === figures.code;
    });
    if (!entryVatEditable(r, figures) || !known) {
      return '<td data-vat-figure="code">' + esc(figures.reverseCharge ? "Reverse charge" : figures.code) + "</td>";
    }
    return (
      '<td><select class="entry-vat-select entry-vat-control" data-vat-box="code" data-vat-code-entry="' +
      esc(r.entryNumber) +
      '" aria-label="VAT code for entry ' +
      esc(r.entryNumber) +
      '">' +
      optionsHtml(choices, figures.code) +
      "</select></td>"
    );
  }

  function optionsHtml(options, chosen) {
    return options
      .map(function (option) {
        return (
          '<option value="' +
          esc(option.value) +
          '"' +
          (String(option.value) === String(chosen) ? " selected" : "") +
          ">" +
          esc(option.label) +
          "</option>"
        );
      })
      .join("");
  }

  // What a line's standing is, under its name, where that stops a change to it.
  function entryStandingMark(r) {
    if (r.lockedBy && !r.reverses && !r.reversedBy) {
      return (
        '<span class="entry-reversal-mark" data-locked-mark="' +
        esc(r.entryNumber) +
        '">' +
        (r.lockedBy === "close" ? "In a closed period" : "In a filed period") +
        "</span>"
      );
    }
    if (!r.reverses && !r.reversedBy) return "";
    var mark = r.reverses ? "Reverses " + r.reverses : "Reversed by " + r.reversedBy;
    return '<span class="entry-reversal-mark" data-reversal-mark="' + esc(r.entryNumber) + '">' + esc(mark) + "</span>";
  }

  function isPayrollJournal(journal) {
    var descriptor = (journalById(journal) || {}).add;
    return !!(descriptor && descriptor.kind === "payroll");
  }

  // A line the edit functions cannot name on its own -- no entry number, or
  // one it shares with another line -- shows its figure and no controls,
  // rather than offering an edit that would move two lines at once. A line
  // and the line that reverses it net to nothing only as they stand, so
  // neither takes an edit. The reversal shows its amount signed.
  function entryAmountCell(r) {
    if (!isOpenToEdits(r)) {
      return '<td class="entry-amount">' + fmtMoney(r.reverses ? -r.amount : r.amount) + "</td>";
    }
    return (
      '<td class="entry-amount">' +
      '<input class="entry-amount-input" inputmode="decimal" data-amount-entry="' +
      esc(r.entryNumber) +
      '" data-stored="' +
      r.amount.toFixed(2) +
      '" aria-label="Amount for entry ' +
      esc(r.entryNumber) +
      '" value="' +
      esc(fmtMoney(r.amount)) +
      '" /></td>'
    );
  }

  function entryActionsCell(r) {
    if (r.reverses || r.reversedBy) return '<td class="entry-actions"></td>';
    if (!r.addressable) {
      return '<td class="entry-actions"><span class="entry-flag" title="This line shares its entry number with another, so it cannot be changed on its own">shared no.</span></td>';
    }
    return (
      '<td class="entry-actions"><button type="button" class="entry-delete" data-delete-entry="' +
      esc(r.entryNumber) +
      '" title="Remove this entry" aria-label="Remove entry ' +
      esc(r.entryNumber) +
      '">&times;</button></td>'
    );
  }

  // The pay-run fields in their groups, each control named by attr and
  // holding values[field.id] where it has one. The add row and a payslip's
  // change form both render through this.
  function payRunGroupsHtml(values, attr) {
    return (
      '<div class="entry-add-payrun-groups">' +
      window.DiyaGlEdits.payRunFields
        .map(function (group) {
          return (
            '<fieldset class="entry-add-payrun-group"><legend>' +
            esc(group.group) +
            "</legend>" +
            group.fields
              .map(function (field) {
                return payRunFieldHtml(field, values[field.id], attr);
              })
              .join("") +
            "</fieldset>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function payRunFieldHtml(field, current, attr) {
    var value = current === undefined || current === null ? "" : String(current);
    var control;
    if (field.type === "select") {
      control =
        "<select " +
        attr +
        '="' +
        field.id +
        '">' +
        field.options
          .map(function (opt) {
            return '<option value="' + esc(opt.value) + '"' + (value === opt.value ? " selected" : "") + ">" + esc(opt.label) + "</option>";
          })
          .join("") +
        "</select>";
    } else {
      var inputMode = field.type === "money" ? "decimal" : field.type === "whole" ? "numeric" : "text";
      control =
        "<input " +
        attr +
        '="' +
        field.id +
        '" inputmode="' +
        inputMode +
        '"' +
        (field.type === "money" ? ' placeholder="0.00"' : "") +
        (field.type === "letter" ? ' maxlength="1"' : "") +
        ' value="' +
        esc(value) +
        '" />';
    }
    return '<label class="entry-add-payrun-field"><span>' + esc(field.label) + "</span>" + control + "</label>";
  }

  // The pay-run figures a form holds, read through rawOf(fieldId), each one
  // left blank listed in blanks, or the first one that will not read as its
  // kind as a problem ending in outcome.
  function readPayRunFields(rawOf, outcome) {
    var values = {};
    var blanks = [];
    var problem = null;
    var problemField = null;
    window.DiyaGlEdits.payRunFields.forEach(function (group) {
      group.fields.forEach(function (field) {
        var raw = rawOf(field.id).trim();
        if (problem) return;
        problemField = field.id;
        if (raw === "") {
          blanks.push(field.id);
          return;
        }
        if (field.type === "money") {
          var amount = parseAmount(raw);
          if (amount === null || amount < 0) problem = field.label + " is not an amount of nil or more. " + outcome;
          else values[field.id] = amount;
        } else if (field.type === "whole") {
          var whole = /^\d+$/.test(raw) ? Number(raw) : NaN;
          if (!(whole >= field.min) || (field.max !== undefined && whole > field.max)) {
            problem =
              field.label +
              " is a whole number from " +
              field.min +
              (field.max !== undefined ? " to " + field.max : " up") +
              ". " +
              outcome;
          } else values[field.id] = whole;
        } else if (field.type === "letter") {
          var letter = raw.toUpperCase();
          if (!/^[A-Z]$/.test(letter)) problem = field.label + " is one letter. " + outcome;
          else values[field.id] = letter;
        } else {
          values[field.id] = raw;
        }
      });
    });
    return { values: values, blanks: blanks, problem: problem, problemField: problem ? problemField : null };
  }

  // A payslip's own figures, changed in place under its row: gross pay, tax
  // and NI, and every pay-run field the add row offers, each holding what
  // the line carries now. Net pay is not a field; it derives again from the
  // rest.
  var PAYSLIP_FIGURES = [
    { id: "grossPay", label: "Gross pay" },
    { id: "incomeTax", label: "Income tax" },
    { id: "employeeNI", label: "Employee NI" },
    { id: "employerNI", label: "Employer NI" },
  ];

  function payslipLine(entryNumber) {
    var lines = state.lines || [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].entryNumber === entryNumber) return lines[i];
    }
    return null;
  }

  function payslipValues(line) {
    var values = {};
    Object.keys(line).forEach(function (key) {
      if (key.indexOf("diya-gl:") === 0) values[key.slice(8)] = line[key];
    });
    window.DiyaGlEdits.payRunFields.forEach(function (group) {
      group.fields.forEach(function (field) {
        if (field.type === "money" && typeof values[field.id] === "number") values[field.id] = values[field.id].toFixed(2);
      });
    });
    PAYSLIP_FIGURES.forEach(function (figure) {
      values[figure.id] = (Number(values[figure.id]) || 0).toFixed(2);
    });
    return values;
  }

  function payslipChangeRow(r, columnCount) {
    var line = payslipLine(r.entryNumber);
    if (!line || line.sourceJournalID !== "payroll") return "";
    var values = payslipValues(line);
    var figures = PAYSLIP_FIGURES.map(function (figure) {
      return payRunFieldHtml({ id: figure.id, label: figure.label, type: "money" }, values[figure.id], "data-payslip-field");
    }).join("");
    var employees = (state.book && state.book.employees) || [];
    var currentEmployee = line["diya-gl:employeeID"];
    var holdsCurrent = employees.some(function (e) {
      return e.employeeID === currentEmployee;
    });
    var employeeSelect =
      '<label class="entry-add-payrun-field"><span>Employee</span><select data-payslip-field="employeeID">' +
      (holdsCurrent ? "" : '<option value="" selected></option>') +
      employees
        .map(function (e) {
          return (
            '<option value="' +
            esc(e.employeeID) +
            '"' +
            (e.employeeID === currentEmployee ? " selected" : "") +
            ">" +
            esc(e.name) +
            "</option>"
          );
        })
        .join("") +
      "</select></label>";
    return (
      '<tr role="row" class="entry-payslip-row" data-payslip-entry="' +
      esc(r.entryNumber) +
      '"><td role="cell" colspan="' +
      columnCount +
      '"><details class="entry-add-payrun entry-payslip"><summary>Change payslip ' +
      esc(r.entryNumber) +
      "</summary>" +
      '<div class="entry-add-payrun-groups"><fieldset class="entry-add-payrun-group"><legend>Pay</legend>' +
      employeeSelect +
      figures +
      '<p class="entry-payslip-net">Net pay ' +
      fmtMoney(Number(line["diya-gl:netPay"]) || 0) +
      "</p></fieldset></div>" +
      payRunGroupsHtml(values, "data-payslip-field") +
      '<button type="button" class="entry-add-btn" data-payslip-save="' +
      esc(r.entryNumber) +
      '">Save payslip</button></details></td></tr>'
    );
  }

  // The questions on a bought asset, when the account of a purchase is the one for fixed assets.
  function assetAsksOf(journal, account) {
    var asks = (journalById(journal) || {}).asset;
    var isAsset = !!asks && account === SNAPSHOT.context.engine.accountOfLongCode(active.id, "fixed-asset-purchases");
    return isAsset ? asks : null;
  }

  function withBoughtAsset(book, lines, entryNumber, asks, answer) {
    var vatIn = SNAPSHOT.context.engine.vatInSheetOf(book, active.id);
    return window.DiyaGlEntryForms.withBoughtAsset(book, lines, entryNumber, asks, answer, vatIn);
  }

  // stacked gives each box a row of its own, with its heading beside it.
  function addEntryRow(journal, monthKey, stacked) {
    var draft = yearState().addDraft[journal] || {};
    var descriptor = (journalById(journal) || {}).add || null;
    var columns = entryColumns(journal);
    var accounts = (SNAPSHOT.chart && SNAPSHOT.chart[journal]) || [];
    // The next line keeps the last date. Another month starts on its own first day.
    var date = (draft.monthKey === monthKey && draft.date) || firstDayInPeriod(monthKey);

    function attributes(column) {
      return (
        ' data-add-field="' +
        column.id +
        '" aria-label="' +
        esc((ADD_BOX_WORDS[column.id] || column.head) + " for the new " + journal + " entry") +
        '"'
      );
    }

    function select(column, options, chosen, className) {
      return (
        '<select class="' +
        (className || "entry-add-" + column.id) +
        '"' +
        attributes(column) +
        ">" +
        optionsHtml(options, chosen) +
        "</select>"
      );
    }

    function textBox(column, className, value, more) {
      return '<input type="text" class="' + className + '"' + attributes(column) + (more || "") + ' value="' + esc(value) + '" />';
    }

    // A field's own static options where it names them (the direction's
    // Receipt/Payment), otherwise the descriptor's own codes -- the code
    // letter and the employee picker both come off the snapshot this way.
    function optionsFor(field) {
      if (field.options) return field.options;
      if (!descriptor.codes) return [];
      return descriptor.codes(SNAPSHOT, draft.account || (accounts[0] && accounts[0].code), draft.direction || "D") || [];
    }

    // A box the person left alone in a VAT line holds the figure the page worked out.
    var filled = String(draft.vatFilled || "").split(",");
    function figureBox(column) {
      var value = draft[column.id];
      var isFilled = filled.indexOf(column.id) >= 0;
      return textBox(
        column,
        "entry-add-figure" + (column.id === "amount" ? " entry-add-amount" : ""),
        value === undefined || value === null ? "" : value,
        ' inputmode="decimal" placeholder="0.00"' + (isFilled ? ' data-filled="true"' : ""),
      );
    }

    function box(column) {
      if (column.id === "date") return textBox(column, "entry-add-date", fmtDate(date), ' data-stored="' + esc(date) + '"');
      if (column.id === "account") {
        var options = accounts.map(function (account) {
          return { value: account.code, label: accountName(account.code) };
        });
        return select(column, options, draft.account);
      }
      if (column.id === "vatCode") return select(column, window.DiyaGlEdits.vatChoices, draft.vatCode || "S", "entry-add-vat");
      if (column.figure) return figureBox(column);
      if (column.field && column.field.type === "employee") {
        return window.DiyaGlEntryForms.employeeBox(attributes(column), draft[column.id], optionsFor(column.field));
      }
      if (column.field) return select(column, optionsFor(column.field), draft[column.id]);
      return textBox(
        column,
        "entry-add-" + (column.id === "detail" ? "detail" : "reference"),
        draft[column.id] || "",
        ' autocomplete="off"',
      );
    }

    // A payslip's further pay-run figures, folded away under the row so the
    // figures most payslips need stay in line with the others. It opens
    // already when the draft holds one of them.
    function payRunRow() {
      if (!descriptor || descriptor.kind !== "payroll") return "";
      var anyDrafted = window.DiyaGlEdits.payRunFields.some(function (group) {
        return group.fields.some(function (field) {
          return draft[field.id] !== undefined && draft[field.id] !== "";
        });
      });
      return (
        '<tr role="row"><td role="cell" colspan="' +
        (stacked ? 2 : columns.length + 1) +
        '"><details class="entry-add-payrun"' +
        (anyDrafted ? " open" : "") +
        "><summary>More pay-run figures</summary>" +
        payRunGroupsHtml(draft, "data-add-field") +
        "</details></td></tr>"
      );
    }

    function assetRow() {
      var asks = (journalById(journal) || {}).asset;
      if (!asks) return "";
      return (
        '<tr role="row" data-asset-row' +
        (assetAsksOf(journal, draft.account || (accounts[0] && accounts[0].code)) ? "" : " hidden") +
        '><td role="cell" colspan="' +
        (stacked ? 2 : columns.length + 1) +
        '">' +
        window.DiyaGlEntryForms.assetQuestions(asks, draft, "entry-add-") +
        "</td></tr>"
      );
    }

    var addButton =
      '<button type="button" class="' +
      (stacked ? "btn btn-primary" : "entry-add-btn") +
      '" data-add-entry="' +
      esc(journal) +
      '" title="Add this ' +
      esc(journal) +
      ' entry">Add</button>';
    if (stacked) {
      return (
        '<tbody class="entry-add-row" data-add-journal="' +
        esc(journal) +
        '" data-add-month="' +
        esc(monthKey) +
        '">' +
        columns
          .map(function (column) {
            return (
              '<tr><th scope="row">' +
              esc(column.head) +
              "</th><td" +
              (column.figure ? ' class="entry-amount"' : "") +
              ">" +
              box(column) +
              "</td></tr>"
            );
          })
          .join("") +
        payRunRow() +
        assetRow() +
        '<tr><td colspan="2">' +
        addButton +
        "</td></tr></tbody>"
      );
    }

    return (
      '<tfoot class="entry-add-row" data-add-journal="' +
      esc(journal) +
      '" data-add-month="' +
      esc(monthKey) +
      '" role="rowgroup"><tr role="row">' +
      columns
        .map(function (column) {
          return inColumn("<td" + (column.figure ? ' class="entry-amount"' : "") + ">" + box(column) + "</td>", column.id);
        })
        .join("") +
      inColumn('<td class="entry-actions">' + addButton + "</td>", "actions") +
      "</tr>" +
      payRunRow() +
      assetRow() +
      "</tfoot>"
    );
  }

  // An add box's name where its column's heading alone is not one.
  var ADD_BOX_WORDS = { documentReference: "Invoice or receipt reference" };

  // The month's first day that is inside the book's year.
  function firstDayInPeriod(monthKey) {
    var first = monthKey + "-01";
    return first < SNAPSHOT.period.start ? SNAPSHOT.period.start : first;
  }

  // The phone's own year table: a card a month, opening in place to the
  // month's summary and its entries -- the same grid, the same commit
  // route, no navigation away from the list.
  function renderMonthCards() {
    var portrait = showsCards();
    var card = active.yearTable.card;
    var basis = bookIsVatRegistered() ? '<span class="col-basis">, net</span>' : "";
    return (
      '<div class="month-cards">' +
      SNAPSHOT.months
        .map(function (m) {
          var row = SNAPSHOT.monthly[m.key];
          var isOpen = portrait && state.openMonth === m.key;
          return (
            '<div class="month-card' +
            (isOpen ? " is-open" : "") +
            '" data-month-card="' +
            m.key +
            '">' +
            '<button type="button" class="month-card-head" aria-expanded="' +
            (isOpen ? "true" : "false") +
            '"><span class="month-name">' +
            esc(m.label) +
            '</span><span class="mono">' +
            fmtMoney(row[card.headline]) +
            "</span></button>" +
            '<div class="month-card-figures">' +
            card.figures
              .map(function (figure) {
                return (
                  '<span class="figure-label">' +
                  esc(figure[0]) +
                  basis +
                  '</span><span class="figure-value"' +
                  (figure[2] ? monthlyRk(m.label, figure[1]) : "") +
                  ">" +
                  fmtMoney(row[figure[1]]) +
                  "</span>"
                );
              })
              .join("") +
            "</div>" +
            (isOpen ? renderMonthDetail(m.key) : "") +
            "</div>"
          );
        })
        .join("") +
      renderOutsideYearCard(card) +
      renderAdjustmentsCard(card) +
      "</div>"
    );
  }

  // The month cards' own year-end adjustments, for the card's figures.
  function renderAdjustmentsCard(card) {
    var columns = yearTableColumns();
    function columnOf(key) {
      return (
        columns.filter(function (c) {
          return c.key === key;
        })[0] || { key: key }
      );
    }
    return (
      '<div class="month-card year-adjustments-card"><div class="month-card-head"><span class="month-name">Year-end adjustments</span>' +
      '<span class="mono" data-adjustment="' +
      esc(card.headline) +
      '">' +
      yearAdjustmentHtml(card.headline, yearAdjustment(columnOf(card.headline))) +
      '</span></div><div class="month-card-figures">' +
      card.figures
        .map(function (figure) {
          return (
            '<span class="figure-label">' +
            esc(figure[0]) +
            '</span><span class="figure-value" data-adjustment="' +
            esc(figure[1]) +
            '">' +
            yearAdjustmentHtml(figure[1], yearAdjustment(columnOf(figure[1]))) +
            "</span>"
          );
        })
        .join("") +
      "</div></div>"
    );
  }

  // Whether the year is month cards and not one table. The width is the app's own, which under
  // Submit is less than the window's, and diya-gl.css draws the line at the same place. The app
  // has no width while Submit's signed-out panel stands in its place.
  var CARDS_UNDER = 720;

  function showsCards() {
    var width = els.app.getBoundingClientRect().width || document.documentElement.clientWidth;
    return width < CARDS_UNDER;
  }

  // What stands outside the app has no width of the app to read, so the page carries a mark.
  function markCards() {
    var asCards = showsCards();
    document.documentElement.classList.toggle("shows-cards", asCards);
    return asCards;
  }

  function bindYearView() {
    var year = yearState();
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll(".year-row"), function (tr) {
      function toggle() {
        var key = tr.getAttribute("data-month");
        if (state.openMonth === key) {
          state.openMonth = null;
        } else {
          state.openMonth = key;
          year.entriesOpen = false;
        }
        render();
      }
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });
    });
    var entriesToggle = document.getElementById("entries-toggle");
    if (entriesToggle) {
      entriesToggle.addEventListener("click", function () {
        year.entriesOpen = !year.entriesOpen;
        render();
      });
    }
    var allCategoriesToggle = document.getElementById("all-categories-toggle");
    if (allCategoriesToggle) {
      allCategoriesToggle.addEventListener("change", function () {
        year.allCategories = allCategoriesToggle.checked;
        saveAllCategoriesPreference(year.allCategories);
        render();
      });
    }
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-month-card] > .month-card-head"), function (head) {
      head.addEventListener("click", function () {
        var key = head.closest(".month-card").getAttribute("data-month-card");
        state.openMonth = state.openMonth === key ? null : key;
        year.entriesOpen = true;
        state.view = "year";
        render();
      });
    });
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-journal-switch]"), function (btn) {
      btn.addEventListener("click", function () {
        year.journal = btn.getAttribute("data-journal-switch");
        render();
      });
    });
    bindOutsideYear();
    bindEntriesGrid();
    bindLineSheet();
    bindLineSearch();
    bindSorting();
    bindPastePreview();
    if (active.yearTable.bindMonthDetail) active.yearTable.bindMonthDetail(els.viewRoot, state, helpers);
  }

  // ============================== the entries grid ==============================

  function parseAmount(raw) {
    var cleaned = String(raw).replace(/[£,\s]/g, "");
    if (cleaned === "" || !/^-?\d*(\.\d*)?$/.test(cleaned)) return null;
    var value = Number(cleaned);
    return isFinite(value) ? value : null;
  }

  function hasPartOfAPenny(amount) {
    return Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6;
  }

  // An entry's box shows its figure the way the page prints it; while the
  // reader edits it, it holds the stored form, selected so that typing
  // replaces it, and on leaving it shows the printed form again unless the
  // reader left a change in it.
  // editable gives the form to edit where that is not the stored one.
  function showStoredFormWhileEditing(input, printed, editable) {
    input.addEventListener("focus", function () {
      if (input.getAttribute("data-dirty") === "true") return;
      var stored = input.getAttribute("data-stored");
      input.value = editable ? editable(stored) : stored;
      input.select();
    });
    input.addEventListener("blur", function () {
      if (input.getAttribute("data-dirty") !== "true") input.value = printed(input.getAttribute("data-stored"));
    });
  }

  // A problem stands under the box it is about, and describes the box to a screen reader. offer
  // is a { label, value } the person can take in one press; taken runs once its value is in.
  function showBoxProblem(box, id, text, offer, taken) {
    clearBoxProblem(box);
    var message = document.createElement("div");
    message.className = "entry-add-problem";
    message.id = id;
    message.append(text);
    if (offer) {
      var take = document.createElement("button");
      take.type = "button";
      take.className = "entry-add-btn";
      take.textContent = offer.label;
      take.addEventListener("click", function () {
        box.focus();
        box.value = offer.value;
        box.dispatchEvent(new Event("input", { bubbles: true }));
        if (taken) taken();
      });
      message.append(" ", take);
    }
    box.setAttribute("aria-invalid", "true");
    box.setAttribute("aria-describedby", message.id);
    (box.closest("label") || box).after(message);
  }

  // On a narrow screen the table scrolls to the box, which can leave the start of its message out
  // of view.
  function focusWithProblem(box) {
    box.focus();
    document.getElementById(box.getAttribute("aria-describedby")).scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function clearBoxProblem(box) {
    var message = document.getElementById(box.getAttribute("aria-describedby") || "");
    if (message) message.remove();
    box.removeAttribute("aria-invalid");
    box.removeAttribute("aria-describedby");
  }

  // What stops a typed date going on a line, as { text, offer }, or null.
  function dateProblem(typed, example) {
    var date = parseEntryDate(typed, SNAPSHOT.period);
    var period = SNAPSHOT.period;
    if (!date) {
      var said = typed === "" ? "This line needs a date. " : "“" + typed + "” is not a date. ";
      return { text: said + "Type it as " + fmtDate(example) + "." };
    }
    if (date >= period.start && date <= period.end) return null;
    var inPeriod = sameDayInPeriod(date.slice(4), period);
    return {
      text: fmtDate(date) + " is outside this book's year, " + fmtDate(period.start) + " to " + fmtDate(period.end) + ".",
      offer: inPeriod ? { label: "Use " + fmtDate(inPeriod), value: fmtDate(inPeriod) } : null,
    };
  }

  // What stops a typed figure going on a line, or null.
  function amountProblem(typed) {
    if (typed === "") return "This line needs an amount.";
    var amount = parseAmount(typed);
    if (amount === null) return "“" + typed + "” is not an amount.";
    return hasPartOfAPenny(amount) ? typed + " has part of a penny. Round it to the penny." : null;
  }

  // Leaves a refused value in a saved line's box, with what is wrong under it; the line keeps
  // what it had, and Escape brings that back to the box.
  function refuseInBox(input, text, offer) {
    input.setAttribute("data-dirty", "true");
    showBoxProblem(input, "entry-problem-" + input.closest("[data-entry]").getAttribute("data-entry"), text, offer, function () {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  // Enter saves a box by leaving it, and stays on one whose value was refused.
  function saveBox(input) {
    input.blur();
    if (input.isConnected && input.hasAttribute("aria-invalid")) focusWithProblem(input);
  }

  // A stored date as a person in the UK types it: 2025-04-13 as 13/04/2025.
  function dateAsTyped(stored) {
    return stored.split("-").reverse().join("/");
  }

  function lineByNumber(entryNumber) {
    return (state.lines || []).filter(function (line) {
      return line.entryNumber === entryNumber;
    })[0];
  }

  // The words of a saved line: its name and its reference.
  function bindWordsBox(input, box, called, change) {
    var entryNumber = input.getAttribute("data-" + box + "-entry");
    var committed = input.getAttribute("data-stored");
    function putBack() {
      input.value = committed;
      input.setAttribute("data-dirty", "false");
    }
    input.addEventListener("input", function () {
      input.setAttribute("data-dirty", input.value === committed ? "false" : "true");
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") putBack();
    });
    input.addEventListener("change", function () {
      var words = input.value.trim();
      if (words === committed) {
        putBack();
        return;
      }
      input.setAttribute("data-dirty", "false");
      state.focusEntry = entryNumber;
      state.focusField = box;
      var said = words === "" ? "Cleared " + entryNumber + "'s " + called : "Changed " + entryNumber + "'s " + called + " to " + words;
      commit(
        function () {
          return change(state.book, state.lines, entryNumber, words);
        },
        said.charAt(0).toLowerCase() + said.slice(1),
        said + ".",
      );
    });
  }

  // A bank line's direction and code. A code belongs to one direction, so a new direction that
  // does not have the line's code waits for the person to choose one, and leaving the two boxes
  // before that puts the line back.
  function bindBankCode(directionBox) {
    var entryNumber = directionBox.getAttribute("data-direction-entry");
    var row = directionBox.closest("[data-entry]");
    var journal = row.closest("[data-journal]").getAttribute("data-journal");
    var codeBox = row.querySelector("[data-code-entry]");
    var line = lineByNumber(entryNumber);
    var storedDirection = line.debitCreditCode;
    var storedCode = line["diya-gl:bankCode"] || "";
    var codeField = journalById(journal).add.fields.filter(function (field) {
      return field.id === "code";
    })[0];

    function codesFor(direction) {
      return ownOptions(journal, codeField, String(line.accountMainID), direction);
    }

    function clearAsk() {
      var ask = row.querySelector(".entry-add-problem");
      if (ask) ask.remove();
      codeBox.removeAttribute("aria-invalid");
      codeBox.removeAttribute("aria-describedby");
    }

    function putBack() {
      clearAsk();
      directionBox.value = storedDirection;
      codeBox.innerHTML = optionsHtml(withStoredOption(codesFor(storedDirection), storedCode), storedCode);
    }

    function save() {
      var direction = directionBox.value;
      var code = codeBox.value;
      if (code === "" || (direction === storedDirection && code === storedCode)) return;
      clearAsk();
      var codeWords = codeBox.options[codeBox.selectedIndex].text;
      var said =
        direction === storedDirection
          ? "'s code to " + codeWords
          : " to a " + directionBox.options[directionBox.selectedIndex].text.toLowerCase() + ", " + codeWords;
      commit(
        function () {
          return window.DiyaGlEdits.changeBankCode(state.book, state.lines, entryNumber, direction, code);
        },
        "change " + entryNumber + said,
        "Changed " + entryNumber + said + ".",
      );
    }

    directionBox.addEventListener("change", function () {
      if (directionBox.value === storedDirection) {
        putBack();
        return;
      }
      var codes = codesFor(directionBox.value);
      var keepsCode = codes.some(function (code) {
        return code.value === storedCode;
      });
      codeBox.innerHTML = optionsHtml(
        keepsCode ? codes : [{ value: "", label: "Choose a code" }].concat(codes),
        keepsCode ? storedCode : "",
      );
      if (keepsCode) {
        save();
        return;
      }
      var ask = document.createElement("div");
      ask.className = "entry-add-problem";
      ask.id = "entry-code-ask-" + entryNumber;
      ask.textContent =
        "Choose the code for this " +
        directionBox.options[directionBox.selectedIndex].text.toLowerCase() +
        ". The line changes when you do.";
      codeBox.after(ask);
      codeBox.setAttribute("aria-invalid", "true");
      codeBox.setAttribute("aria-describedby", ask.id);
      codeBox.focus();
    });
    codeBox.addEventListener("change", save);
    row.addEventListener("focusout", function (event) {
      if (event.relatedTarget === directionBox || event.relatedTarget === codeBox) return;
      if (codeBox.hasAttribute("aria-invalid") && document.hasFocus()) putBack();
    });
  }

  function bindEntriesGrid() {
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-name-entry]"), function (input) {
      bindWordsBox(input, "name", "detail", window.DiyaGlEdits.changeDetail);
    });
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-reference-entry]"), function (input) {
      bindWordsBox(input, "reference", "reference", window.DiyaGlEdits.changeReference);
    });
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-direction-entry]"), bindBankCode);
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-payment-entry]"), function (select) {
      var entryNumber = select.getAttribute("data-payment-entry");
      select.addEventListener("change", function () {
        var method = select.value;
        var words = method === "" ? "not paid yet" : "paid by " + select.options[select.selectedIndex].text.toLowerCase();
        commit(
          function () {
            return window.DiyaGlEdits.changePayment(state.book, state.lines, entryNumber, method);
          },
          "mark " + entryNumber + " " + words,
          "Marked " + entryNumber + " " + words + ".",
        );
      });
    });

    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-amount-entry]"), function (input) {
      var entryNumber = input.getAttribute("data-amount-entry");
      var committed = input.getAttribute("data-stored");
      showStoredFormWhileEditing(input, function (stored) {
        return fmtMoney(Number(stored));
      });
      input.addEventListener("input", function () {
        input.setAttribute("data-dirty", input.value === committed ? "false" : "true");
        clearBoxProblem(input);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          saveBox(input);
        }
        if (e.key === "Escape") {
          input.value = committed;
          input.setAttribute("data-dirty", "false");
          clearBoxProblem(input);
        }
      });
      input.addEventListener("change", function () {
        var amount = parseAmount(input.value);
        if (amount !== null && Math.abs(amount - Number(committed)) < 1e-9) {
          input.value = committed;
          input.setAttribute("data-dirty", "false");
          return;
        }
        var problem = amountProblem(input.value.trim());
        if (problem) {
          refuseInBox(input, problem);
          return;
        }
        input.setAttribute("data-dirty", "false");
        state.focusEntry = entryNumber;
        state.focusField = "amount";
        commit(
          function () {
            return window.DiyaGlEdits.changeAmount(state.book, state.lines, entryNumber, amount);
          },
          "change " + entryNumber + " to " + fmtMoney(amount),
          "Changed " + entryNumber + " to " + fmtMoney(amount) + ".",
        );
      });
    });

    var VAT_BOX_WORDS = { code: "VAT code", net: "net", vat: "VAT", gross: "gross" };
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll(".entry-vat-control"), function (control) {
      var box = control.getAttribute("data-vat-box");
      var entryNumber = control.getAttribute("data-vat-" + box + "-entry");
      var isCode = box === "code";
      var committed = isCode ? control.value : control.getAttribute("data-stored");
      function putBack() {
        control.value = isCode ? committed : fmtMoney(Number(committed));
        control.setAttribute("data-dirty", "false");
      }
      if (!isCode) {
        showStoredFormWhileEditing(control, function (stored) {
          return fmtMoney(Number(stored));
        });
        control.addEventListener("input", function () {
          control.setAttribute("data-dirty", control.value === committed ? "false" : "true");
          clearBoxProblem(control);
        });
        control.addEventListener("keydown", function (e) {
          if (e.key === "Enter") {
            e.preventDefault();
            saveBox(control);
          }
          if (e.key === "Escape") {
            control.value = committed;
            control.setAttribute("data-dirty", "false");
            clearBoxProblem(control);
          }
        });
      }
      control.addEventListener("change", function () {
        var line = lineByNumber(entryNumber);
        if (!line) return;
        var value;
        var newRate;
        if (isCode) {
          value = control.value;
          newRate = window.DiyaGlEdits.vatChoices.filter(function (choice) {
            return choice.value === value;
          })[0].taxRate;
        } else {
          value = parseAmount(control.value);
          if (value !== null && Math.abs(value - Number(committed)) < 1e-9) {
            putBack();
            return;
          }
          var problem = amountProblem(control.value.trim());
          if (problem) {
            refuseInBox(control, problem);
            return;
          }
        }
        var next = window.DiyaGlLineVat.changed(line, box, value, newRate);
        if (next.problem) {
          putBack();
          showToast(next.problem + " The line is unchanged.");
          return;
        }
        control.setAttribute("data-dirty", "false");
        state.focusEntry = entryNumber;
        state.focusField = "vat-" + box;
        var shown = isCode ? control.options[control.selectedIndex].text : fmtMoney(value);
        commit(
          function () {
            var current = window.DiyaGlLineVat.changed(lineByNumber(entryNumber), box, value, newRate);
            if (current.problem) throw new Error(current.problem);
            return window.DiyaGlEdits.changeVat(state.book, state.lines, entryNumber, current);
          },
          "change " + entryNumber + "'s " + VAT_BOX_WORDS[box] + " to " + shown,
          "Changed " + entryNumber + "'s " + VAT_BOX_WORDS[box] + " to " + shown + ".",
        );
      });
    });

    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-date-entry]"), function (input) {
      var entryNumber = input.getAttribute("data-date-entry");
      var committed = input.getAttribute("data-stored");
      showStoredFormWhileEditing(input, fmtDate, dateAsTyped);
      input.addEventListener("input", function () {
        input.setAttribute("data-dirty", input.value === dateAsTyped(committed) ? "false" : "true");
        clearBoxProblem(input);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          saveBox(input);
        }
        if (e.key === "Escape") {
          input.value = dateAsTyped(committed);
          input.setAttribute("data-dirty", "false");
          clearBoxProblem(input);
        }
      });
      input.addEventListener("change", function () {
        var newDate = parseEntryDate(input.value, SNAPSHOT.period);
        if (newDate === committed) {
          input.setAttribute("data-dirty", "false");
          return;
        }
        var isCommittedInPeriod = committed >= SNAPSHOT.period.start && committed <= SNAPSHOT.period.end;
        var problem = dateProblem(input.value.trim(), isCommittedInPeriod ? committed : SNAPSHOT.period.start);
        if (problem) {
          refuseInBox(input, problem.text, problem.offer);
          return;
        }
        input.setAttribute("data-dirty", "false");
        state.focusEntry = entryNumber;
        state.focusField = "date";
        commit(
          function () {
            return window.DiyaGlEdits.changeDate(state.book, state.lines, entryNumber, newDate);
          },
          "change " + entryNumber + "'s date to " + fmtDate(newDate),
          "Changed " + entryNumber + "'s date to " + fmtDate(newDate) + ".",
        );
      });
    });

    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-account-entry]"), function (select) {
      var entryNumber = select.getAttribute("data-account-entry");
      var journal = journalById(select.getAttribute("data-account-journal"));
      var isBank = !!(journal && journal.add && journal.add.kind === "bank");
      var committed = select.value;
      select.addEventListener("change", function () {
        var newAccount = select.value;
        if (newAccount === committed) return;
        state.focusEntry = entryNumber;
        state.focusField = "account";
        commit(
          function () {
            // A bank or cash row's account is the bank account itself, so
            // accountMainID and diya-gl:bankAccountID have to move together
            // -- changeAccount alone would leave the second behind.
            if (isBank) {
              return import("./engine/diya-gl-engine.js").then(function (engine) {
                return engine.changeLineBankAccount(state.book, state.lines, { entryNumber: entryNumber, newBankAccountID: newAccount });
              });
            }
            return window.DiyaGlEdits.changeAccount(state.book, state.lines, entryNumber, newAccount);
          },
          "change " + entryNumber + "'s account to " + newAccount,
          "Changed " + entryNumber + "'s account to " + newAccount + ".",
        );
      });
    });

    // Removing a line asks why: the × opens a reason field in the row, and
    // Enter or Remove commits it. A posted line is reversed and stays, so the
    // book keeps the record; the reason goes in its history.
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-delete-entry]"), function (btn) {
      btn.addEventListener("click", function () {
        var entryNumber = btn.getAttribute("data-delete-entry");
        var cell = btn.closest(".entry-actions");
        cell.innerHTML =
          '<span class="entry-delete-ask"><input class="entry-delete-reason" data-delete-reason="' +
          esc(entryNumber) +
          '" aria-label="Why remove entry ' +
          esc(entryNumber) +
          '" placeholder="Why remove it?" />' +
          '<button type="button" class="entry-delete-confirm" data-delete-confirm="' +
          esc(entryNumber) +
          '">Remove</button>' +
          '<button type="button" class="entry-delete-cancel" data-delete-cancel="' +
          esc(entryNumber) +
          '">Cancel</button></span>';
        var input = cell.querySelector("[data-delete-reason]");
        function cancelRemove() {
          render();
          var again = els.viewRoot.querySelector('[data-delete-entry="' + CSS.escape(entryNumber) + '"]');
          if (again) again.focus();
        }
        function confirmRemove() {
          var reason = input.value.trim();
          if (reason === "") {
            showToast("Say why " + entryNumber + " is being removed. The line is unchanged.");
            input.focus();
            return;
          }
          commit(
            function () {
              return window.DiyaGlEdits.deleteEntry(state.book, state.lines, entryNumber, reason);
            },
            "remove " + entryNumber,
            "Removed " + entryNumber + ".",
            { label: "Undo", onClick: undoLastEdit },
            reason,
          );
        }
        cell.querySelector("[data-delete-confirm]").addEventListener("click", confirmRemove);
        cell.querySelector("[data-delete-cancel]").addEventListener("click", cancelRemove);
        cell.addEventListener("keydown", function (event) {
          if (event.key === "Enter" && event.target === input) confirmRemove();
          if (event.key === "Escape") cancelRemove();
        });
        input.focus();
      });
    });

    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-payslip-save]"), function (btn) {
      btn.addEventListener("click", function () {
        var entryNumber = btn.getAttribute("data-payslip-save");
        var form = btn.closest(".entry-payslip");
        var line = payslipLine(entryNumber);
        if (!line) return;
        function rawOf(id) {
          var field = form.querySelector('[data-payslip-field="' + id + '"]');
          return field ? field.value : "";
        }
        var figures = {};
        for (var i = 0; i < PAYSLIP_FIGURES.length; i++) {
          var figure = PAYSLIP_FIGURES[i];
          var raw = rawOf(figure.id).trim();
          var amount = raw === "" && figure.id !== "grossPay" ? 0 : parseAmount(raw);
          if (amount === null || amount < 0) {
            showToast(figure.label + " is not an amount of nil or more. The line is unchanged.");
            return;
          }
          if (amount !== line["diya-gl:" + figure.id]) figures[figure.id] = amount;
        }
        var chosenEmployee = rawOf("employeeID");
        if (chosenEmployee !== "" && chosenEmployee !== line["diya-gl:employeeID"]) figures.employeeID = chosenEmployee;
        var payRun = readPayRunFields(rawOf, "The line is unchanged.");
        if (payRun.problem) {
          showToast(payRun.problem);
          return;
        }
        Object.keys(payRun.values).forEach(function (id) {
          if (payRun.values[id] !== line["diya-gl:" + id]) figures[id] = payRun.values[id];
        });
        payRun.blanks.forEach(function (id) {
          if (line["diya-gl:" + id] !== undefined) figures[id] = null;
        });
        if (!Object.keys(figures).length) {
          showToast("Nothing on payslip " + entryNumber + " has changed.");
          return;
        }
        state.focusEntry = entryNumber;
        commit(
          function () {
            return window.DiyaGlEdits.changePayslip(state.book, state.lines, entryNumber, figures);
          },
          "change payslip " + entryNumber,
          "Changed payslip " + entryNumber + ".",
        );
      });
    });

    var addDraft = yearState().addDraft;
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll(".entry-add-row"), function (row) {
      var journal = row.getAttribute("data-add-journal");
      var descriptor = (journalById(journal) || {}).add || null;
      var extraFields = (descriptor && descriptor.fields) || [];
      // A field whose options the descriptor computes rather than states
      // outright -- the code letter, the employee -- needs those options
      // rebuilt whenever the account or the direction changes underneath it.
      var dynamicFields = extraFields.filter(function (field) {
        return field.type !== "number" && field.type !== "employee" && !field.options;
      });

      // The date box holds its date in data-stored; a typed date that does
      // not parse leaves the box dirty and reads as no date.
      function addFieldValue(field) {
        if (!field.hasAttribute("data-stored")) return field.value;
        return field.getAttribute("data-dirty") === "true" ? "" : field.getAttribute("data-stored");
      }

      function fieldValue(name) {
        var field = row.querySelector('[data-add-field="' + name + '"]');
        return field ? addFieldValue(field) : "";
      }

      // Every control the descriptor rendered, read back by the name it
      // was rendered under -- the draft store generalises with the fields.
      function readDraft() {
        var values = {};
        Array.prototype.forEach.call(row.querySelectorAll("[data-add-field]"), function (field) {
          values[field.getAttribute("data-add-field")] = addFieldValue(field);
        });
        values.monthKey = row.getAttribute("data-add-month");
        return values;
      }

      function refreshDynamicOptions() {
        if (!descriptor || !descriptor.codes || !dynamicFields.length) return;
        var codes = descriptor.codes(SNAPSHOT, fieldValue("account"), fieldValue("direction")) || [];
        dynamicFields.forEach(function (field) {
          var select = row.querySelector('[data-add-field="' + field.id + '"]');
          if (!select) return;
          var current = select.value;
          select.innerHTML = codes
            .map(function (item) {
              var opt = item && typeof item === "object" ? item : { value: item, label: item };
              return (
                '<option value="' +
                esc(opt.value) +
                '"' +
                (String(opt.value) === current ? " selected" : "") +
                ">" +
                esc(opt.label) +
                "</option>"
              );
            })
            .join("");
        });
      }

      var addDate = row.querySelector('[data-add-field="date"]');
      if (addDate) {
        addDate.addEventListener("input", function () {
          var typed = parseEntryDate(addDate.value, SNAPSHOT.period);
          if (typed) addDate.setAttribute("data-stored", typed);
          addDate.setAttribute("data-dirty", typed ? "false" : "true");
        });
        showStoredFormWhileEditing(addDate, fmtDate, dateAsTyped);
      }

      var assetRow = row.querySelector("[data-asset-row]");
      if (assetRow) window.DiyaGlEntryForms.bindAssetQuestions(assetRow, journalById(journal).asset, SNAPSHOT);

      var vatBoxes = ["net", "vat", "gross"];
      var takesVat = !!row.querySelector('[data-add-field="gross"]');

      function vatRateOf(code) {
        var choice = window.DiyaGlEdits.vatChoices.filter(function (one) {
          return one.value === code;
        })[0];
        return choice ? choice.taxRate : 0;
      }

      // The figures the person typed, as numbers; a box the page filled, or left blank, is null.
      function typedVatFigures() {
        var typed = {};
        var unreadable = false;
        vatBoxes.forEach(function (box) {
          var input = row.querySelector('[data-add-field="' + box + '"]');
          if (input.getAttribute("data-filled") === "true" || input.value.trim() === "") {
            typed[box] = null;
            return;
          }
          typed[box] = parseAmount(input.value);
          if (typed[box] === null) unreadable = true;
        });
        return unreadable ? null : typed;
      }

      function addRowVatFigures() {
        var typed = typedVatFigures();
        if (!typed) return { problem: "That is not an amount." };
        var code = fieldValue("vatCode") || "S";
        return window.DiyaGlLineVat.complete(typed, code, vatRateOf(code));
      }

      // The page fills the boxes the person did not type from the ones they did, and empties them
      // again when what is typed no longer gives a figure.
      function fillVatBoxes() {
        var typed = typedVatFigures();
        var code = fieldValue("vatCode") || "S";
        var figures = typed ? window.DiyaGlLineVat.complete(typed, code, vatRateOf(code)) : { problem: "unreadable" };
        vatBoxes.forEach(function (box) {
          var input = row.querySelector('[data-add-field="' + box + '"]');
          if (typed && typed[box] !== null) return;
          if (!typed && input.getAttribute("data-filled") !== "true") return;
          if (figures.problem) {
            if (input.getAttribute("data-filled") === "true") input.value = "";
            input.removeAttribute("data-filled");
            return;
          }
          input.value = figures[box].toFixed(2);
          input.setAttribute("data-filled", "true");
        });
      }

      function filledVatBoxes() {
        return vatBoxes
          .filter(function (box) {
            return row.querySelector('[data-add-field="' + box + '"]').getAttribute("data-filled") === "true";
          })
          .join(",");
      }

      Array.prototype.forEach.call(row.querySelectorAll("[data-add-field]"), function (field) {
        field.addEventListener("input", function () {
          var name = field.getAttribute("data-add-field");
          if (name === "account" || name === "direction") refreshDynamicOptions();
          if (name === "account" && assetRow) assetRow.hidden = !assetAsksOf(journal, field.value);
          if (takesVat && vatBoxes.indexOf(name) >= 0) field.removeAttribute("data-filled");
          if (takesVat && (vatBoxes.indexOf(name) >= 0 || name === "vatCode")) fillVatBoxes();
          addDraft[journal] = readDraft();
          field.setAttribute("data-typed", "true");
          clearBoxProblem(field);
          if (takesVat) addDraft[journal].vatFilled = filledVatBoxes();
        });
      });

      function boxOf(name) {
        return row.querySelector('[data-add-field="' + name + '"]');
      }

      function showProblem(name, text, offer) {
        showBoxProblem(boxOf(name), "entry-add-problem-" + journal + "-" + name, text, offer);
      }

      function typedIn(name) {
        return boxOf(name).value.trim();
      }

      // The date the line takes, or null once the box says what is wrong with it.
      function readDate() {
        var typed = typedIn("date");
        var problem = dateProblem(typed, firstDayInPeriod(row.getAttribute("data-add-month")));
        if (!problem) return parseEntryDate(typed, SNAPSHOT.period);
        showProblem("date", problem.text, problem.offer);
        return null;
      }

      function figureProblem(column, typed) {
        if (typed === "") return column.id === "amount" ? "This line needs an amount." : null;
        var isNil = column.id === "amount" && parseAmount(typed) === 0;
        return amountProblem(typed) || (isNil ? "This line needs an amount other than nil." : null);
      }

      // Each figure of the row by its box's name, or null once a box says what is wrong.
      function readFigures() {
        var figures = {};
        var wrong = false;
        entryColumns(journal).forEach(function (column) {
          if (!column.figure) return;
          var typed = typedIn(column.id);
          var problem = figureProblem(column, typed);
          if (problem) {
            wrong = true;
            showProblem(column.id, problem);
          }
          figures[column.id] = parseAmount(typed) || 0;
        });
        if (wrong) return null;
        if (!takesVat) return figures;
        var vatFigures = addRowVatFigures();
        if (!vatFigures.problem && vatFigures.gross === 0) vatFigures = { problem: "This line needs an amount other than nil." };
        if (vatFigures.problem) {
          showProblem(/ carries no VAT\./.test(vatFigures.problem) ? "vat" : "gross", vatFigures.problem);
          return null;
        }
        return vatFigures;
      }

      var isAdding = false;
      function addLine() {
        if (isAdding) return;
        Array.prototype.forEach.call(row.querySelectorAll("[aria-invalid]"), clearBoxProblem);
        var date = readDate();
        var account = fieldValue("account");
        if (!account) showProblem("account", "This book's chart has no " + journal + " account.");
        dynamicFields.forEach(function (field) {
          if (!fieldValue(field.id)) showProblem(field.id, "This book has no " + field.label.toLowerCase() + " to choose.");
        });
        var figures = readFigures();
        var payRun = descriptor && descriptor.kind === "payroll" ? readPayRunFields(fieldValue, "") : {};
        if (payRun.problem) showProblem(payRun.problemField, payRun.problem.trim());
        var staffed = null;
        var employeeName, payslip;
        if (descriptor && descriptor.kind === "payroll") {
          employeeName = typedIn("employee");
          payslip = {
            account: account,
            date: date || SNAPSHOT.period.start,
            grossPay: figures ? figures.amount : 0,
            taxCode: (payRun.values || {}).taxCode,
            niCategory: (payRun.values || {}).niCategory,
          };
          staffed = window.DiyaGlEntryForms.bookWithEmployee(state.book, employeeName, payslip);
          if (staffed.problem) showProblem("employee", staffed.problem);
        }
        var assetAsks = assetAsksOf(journal, account);
        var asset = assetAsks ? window.DiyaGlEntryForms.assetAnswer(assetRow, assetAsks) : null;
        if (asset && asset.problem) showProblem(asset.field, asset.problem);
        var wrong = row.querySelector("[aria-invalid]");
        if (wrong) {
          focusWithProblem(wrong);
          return;
        }
        var amount = takesVat ? figures.gross : figures.amount;
        var entry = Object.assign(readDraft(), takesVat ? {} : figures, {
          payRun: payRun.values,
          kind: descriptor ? descriptor.kind : undefined,
          journal: journal,
          date: date,
          account: account,
          amount: amount,
        });
        if (takesVat && figures.stated) entry.taxAmount = figures.vat;
        isAdding = true;
        state.focusAddJournal = journal;
        if (staffed) {
          commitBookAndLines(
            function () {
              // The changes that this one waited for can have added an employee.
              var paid = window.DiyaGlEntryForms.bookWithEmployee(state.book, employeeName, payslip);
              if (paid.problem) throw new Error(paid.problem);
              entry.employee = paid.employeeID;
              return window.DiyaGlEdits.addPayslip(paid.book, state.lines, entry).then(function (next) {
                addDraft[journal] = { date: date, monthKey: entry.monthKey };
                return next;
              });
            },
            "add a " + journal + " entry of " + fmtMoney(amount),
            "Added a " + journal + " entry of " + fmtMoney(amount) + (staffed.added ? ", and " + staffed.added + " as an employee." : "."),
          );
          return;
        }
        var undoLabel = "add a " + journal + " entry of " + fmtMoney(amount);
        var added =
          "Added a " +
          journal +
          " entry of " +
          fmtMoney(amount) +
          (date.slice(0, 7) === row.getAttribute("data-add-month") ? "." : ", dated " + fmtDate(date) + ".");
        function addToBook() {
          return window.DiyaGlEdits.addEntry(state.book, state.lines, entry).then(function (lines) {
            addDraft[journal] = { date: date, monthKey: entry.monthKey };
            return lines;
          });
        }
        if (asset) {
          commitBookAndLines(
            function () {
              return addToBook().then(function (lines) {
                return withBoughtAsset(state.book, lines, lines[lines.length - 1].entryNumber, assetAsks, asset);
              });
            },
            undoLabel,
            added,
          );
          return;
        }
        commit(addToBook, undoLabel, added);
      }

      row.querySelector("[data-add-entry]").addEventListener("click", addLine);
      row.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" || !event.target.hasAttribute("data-add-field")) return;
        event.preventDefault();
        addLine();
      });
    });
  }

  // ============================== form and panel builders ==============================
  // The HMRC form idiom a product's tax-form views render through, and the
  // panel pieces the other views share, so every product's views carry the
  // same classes and the layouts, the axe gate and the drift walker apply
  // to all of them.

  var form = {
    render: function (name, microcopy, sectionsHtml) {
      return (
        '<div class="form-render">' +
        '<div class="form-masthead"><div class="form-name">' +
        esc(name) +
        '</div><div class="form-microcopy">' +
        esc(microcopy) +
        "</div></div>" +
        sectionsHtml +
        "</div>"
      );
    },
    flatRateRefusal: flatRateRefusal,
    // The "File this VAT return" action at the top and the bottom of a VAT quarter, or nothing for
    // a quarter with no end date.
    fileVatReturn: function (periodEnd, place) {
      return periodEnd ? filingSlot("vat", place, periodEnd) : "";
    },
    section: function (heading, rowsHtml) {
      return '<div class="form-section"><h3>' + esc(heading) + "</h3>" + rowsHtml + "</div>";
    },
    // amount arrives formatted (fmtBoxMoney or fmtBoxWhole); wholePounds
    // adds the form's own note beside the box. words, for a line that holds
    // a sentence and no figure, prints it under the label in place of the box.
    row: function (opts) {
      if (opts.words) {
        return (
          '<div class="form-row">' +
          (opts.box ? '<span class="box-chip">' + esc(opts.box) + "</span>" : "") +
          '<span class="form-row-label">' +
          esc(opts.label) +
          ' <span class="form-row-words"' +
          (opts.rKeyAttr || "") +
          ">" +
          esc(opts.words) +
          "</span></span></div>"
        );
      }
      var box = '<span class="form-amount-box"' + (opts.rKeyAttr || "") + ">" + opts.amount + "</span>";
      return (
        '<div class="form-row' +
        (opts.total ? " total-row" : "") +
        '">' +
        (opts.box ? '<span class="box-chip">' + esc(opts.box) + "</span>" : "") +
        '<span class="form-row-label">' +
        esc(opts.label) +
        "</span>" +
        (opts.wholePounds ? '<span class="form-amount-wrap">' + box + '<span class="whole-pounds-note">whole pounds</span></span>' : box) +
        "</div>"
      );
    },
    // A tax band: the label, its ceiling where the band has one, the rate in
    // pencil, and the tax it charged in the box.
    rateRow: function (opts) {
      return (
        '<div class="form-row"><span class="form-row-label">' +
        esc(opts.label) +
        (opts.ceiling ? " to <span" + (opts.ceilingRKeyAttr || "") + ">" + opts.ceiling + "</span>" : "") +
        '<span class="form-rate-pencil"' +
        (opts.rateRKeyAttr || "") +
        ">" +
        opts.rate +
        '</span></span><span class="form-amount-box"' +
        (opts.rKeyAttr || "") +
        ">" +
        opts.amount +
        "</span></div>"
      );
    },
  };

  // A book field the shell commits: [data-book-field] names the field,
  // opts.path a dotted path when it lives somewhere other than the
  // manifest's bookFields say.
  // A date field prints its date as 5 Apr 2026 and takes the stored form
  // while it is edited (bindBookFields).
  function field(label, bookField, value, opts) {
    opts = opts || {};
    if (value === undefined || value === null) value = "";
    if (value instanceof Date) value = value.toISOString().slice(0, 10);
    var id = "book-field-" + bookField;
    var isDate = opts.type === "date";
    return (
      '<div class="editable-field"><label for="' +
      id +
      '">' +
      esc(label) +
      "</label>" +
      (opts.hint ? '<span class="field-hint" id="' + id + '-hint">' + esc(opts.hint) + "</span>" : "") +
      '<input id="' +
      id +
      '" type="' +
      (isDate ? "text" : opts.type || "text") +
      '" data-book-field="' +
      bookField +
      '"' +
      (isDate ? ' data-date-field data-stored="' + esc(value) + '"' : "") +
      (opts.path ? ' data-book-path="' + esc(opts.path) + '"' : "") +
      (opts.periodEdge ? ' data-period-edge="' + opts.periodEdge + '"' : "") +
      (opts.wholeMonths ? " data-whole-months" : "") +
      (opts.hint ? ' aria-describedby="' + id + '-hint"' : "") +
      (opts.rKeyAttr || "") +
      ' value="' +
      esc(isDate ? fmtDate(value) : value) +
      '" /></div>'
    );
  }

  // The VAT Flat Rate Scheme a VAT registered book declares: whether the
  // business uses it, and its flat rate percentage (VAT Notice 733).
  var FLAT_RATE_MAX_PERCENT = 16.5;

  function flatRateSchemeOf(book) {
    return SNAPSHOT.context.engine.flatRateSchemeOf(book);
  }

  // The one percentage of the year, also the one that a business off the scheme typed or kept.
  // Undefined when the book states none, or one for each part of the year.
  function flatRatePercentOf(book) {
    var entity = book.entityInformation;
    var scheme = flatRateSchemeOf(book);
    if (!scheme) return entity["diya-gl:vatFlatRatePercent"];
    if (!scheme.stated || (entity["diya-gl:vatFlatRatePeriods"] || []).length) return undefined;
    return scheme.percentOn(book.documentInfo.periodCoveredStart);
  }

  // The percentage of a book that does not say whether the business is on the scheme.
  function unsaidFlatRatePercentOf(book) {
    if (!SNAPSHOT.context.engine.leavesSchemeUnsaid(book)) return undefined;
    var typed = flatRatePercentOf(book);
    if (typed !== undefined) return typed;
    var joined = flatRateSchemeOf({ tax: { vat: Object.assign({}, book.tax.vat, { flatRateScheme: true }) } });
    return joined.stated ? joined.percentOn(book.documentInfo.periodCoveredStart) : undefined;
  }

  function flatRateFields(book) {
    var entity = book && book.entityInformation;
    if (!entity || entity["diya-gl:vatRegistered"] !== true) return "";
    var on = flatRateSchemeOf(book) !== null;
    var rate = flatRatePercentOf(book);
    return (
      '<fieldset class="flat-rate-fields"><legend>VAT Flat Rate Scheme</legend>' +
      '<div class="editable-field editable-field-checkbox"><label for="book-flat-rate-on">' +
      '<input type="checkbox" id="book-flat-rate-on" data-flat-rate-on' +
      (on ? " checked" : "") +
      " /> The business uses the Flat Rate Scheme</label></div>" +
      '<div class="editable-field"><label for="book-flat-rate-percent">Flat rate percentage</label>' +
      '<span class="field-hint" id="book-flat-rate-percent-hint">The percentage HMRC gave the business, such as 12.5. In the first year of VAT registration, take 1 off it.</span>' +
      '<input id="book-flat-rate-percent" type="text" inputmode="decimal" autocomplete="off" data-flat-rate-percent aria-describedby="book-flat-rate-percent-hint" value="' +
      esc(typeof rate === "number" ? String(rate) : "") +
      '" /></div>' +
      flatRatePeriodsNote(entity["diya-gl:vatFlatRatePeriods"]) +
      flatRateUnsaidNote(book) +
      "</fieldset>"
    );
  }

  // A percentage that changes during the year, as a workbook's month tabs hold it.
  function flatRatePeriodsNote(periods) {
    if (!periods || !periods.length) return "";
    var words = periods.map(function (period) {
      return (period.percent > 0 ? period.percent + "%" : "not on the scheme") + " from " + fmtDate(period.from);
    });
    return (
      '<p class="field-hint" id="book-flat-rate-periods">Your records hold ' +
      esc(words.join(", ")) +
      ". A change here applies to the whole year.</p>"
    );
  }

  // A tick says that the business is on the scheme. The button says that it is not.
  function flatRateUnsaidNote(book) {
    if (!SNAPSHOT.context.engine.leavesSchemeUnsaid(book)) return "";
    var percent = unsaidFlatRatePercentOf(book);
    return (
      '<div id="book-flat-rate-unsaid"><p class="field-hint">Your records give a flat rate percentage' +
      (percent === undefined ? "" : " of " + percent + "%") +
      " and do not say whether the business uses the scheme. Tick the box if it does.</p>" +
      '<button type="button" class="btn" data-flat-rate-off>It does not use the scheme</button></div>'
    );
  }

  // on is undefined for a percentage typed before the person says whether the business is on the scheme.
  function bookWithFlatRate(book, on, rate) {
    var next = JSON.parse(JSON.stringify(book));
    if (on !== undefined) next.entityInformation["diya-gl:vatFlatRateScheme"] = on;
    delete next.entityInformation["diya-gl:vatFlatRatePeriods"];
    if (typeof rate === "number") next.entityInformation["diya-gl:vatFlatRatePercent"] = rate;
    else delete next.entityInformation["diya-gl:vatFlatRatePercent"];
    return next;
  }

  // A flat rate percentage as typed, as a number, or null when it is not one HMRC sets.
  function parseFlatRatePercent(text) {
    var trimmed = String(text).replace(/%/g, "").trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
    var rate = Number(trimmed);
    return rate > 0 && rate <= FLAT_RATE_MAX_PERCENT ? rate : null;
  }

  function bindFlatRateFields(root) {
    var on = root.querySelector("[data-flat-rate-on]");
    var percent = root.querySelector("[data-flat-rate-percent]");
    if (!on || !percent) return;
    var stored = flatRatePercentOf(state.book);
    on.addEventListener("change", function () {
      var kept = typeof stored === "number" ? stored : unsaidFlatRatePercentOf(state.book);
      var rate = kept === undefined ? parseFlatRatePercent(percent.value) : kept;
      commitBook(
        bookWithFlatRate(state.book, on.checked, rate),
        on.checked ? "join the Flat Rate Scheme" : "leave the Flat Rate Scheme",
        on.checked ? "The business uses the Flat Rate Scheme." : "The business no longer uses the Flat Rate Scheme.",
      );
    });
    var off = root.querySelector("[data-flat-rate-off]");
    if (off) {
      off.addEventListener("click", function () {
        commitBook(
          bookWithFlatRate(state.book, false, stored),
          "say that the business is not on the Flat Rate Scheme",
          "The business does not use the Flat Rate Scheme.",
        );
      });
    }
    percent.addEventListener("change", function () {
      var text = percent.value.trim();
      var rate = text === "" ? undefined : parseFlatRatePercent(text);
      if (rate === null) {
        percent.value = typeof stored === "number" ? String(stored) : "";
        showToast("A flat rate is a percentage up to " + FLAT_RATE_MAX_PERCENT + ", such as 12.5. The book is unchanged.");
        return;
      }
      if (rate === stored) return;
      commitBook(
        bookWithFlatRate(state.book, off ? undefined : flatRateSchemeOf(state.book) !== null, rate),
        "change the flat rate percentage",
        rate === undefined ? "Cleared the flat rate percentage." : "Changed the flat rate percentage to " + rate + "%.",
      );
    });
  }

  var BASIS_OF_ACCOUNTING_TEXT = { cash: "Cash basis", accrual: "Accruals basis" };

  function basisOfAccountingText(basis) {
    return BASIS_OF_ACCOUNTING_TEXT[basis] || basis;
  }

  // No figure reads the basis: an invoice counts from its own date, paid or not.
  function basisOfAccountingHint(basis) {
    if (basis !== "cash") return "";
    return "The figures count every invoice from its date, including one marked “Not paid yet”.";
  }

  // A detail the page shows and does not change: words under their label, with no box to type in.
  function readOnlyField(label, value, opts) {
    opts = opts || {};
    var text = value === undefined || value === null || value === "" ? "Not given" : value;
    return (
      '<dl class="read-only-field"><dt>' +
      esc(label) +
      "</dt><dd" +
      (opts.rKeyAttr || "") +
      ">" +
      esc(text) +
      "</dd>" +
      (opts.hint ? '<dd class="field-hint">' + esc(opts.hint) + "</dd>" : "") +
      "</dl>"
    );
  }

  // A kv-table from [{ label, value | text, rKeyAttr, total, ref }]: value is
  // a money figure, text an already-formatted string, ref the workbook cell
  // ("Admin!P6") printed small beside the label.
  function kvRows(rows) {
    return (
      '<table class="kv-table">' +
      rows
        .map(function (row) {
          return (
            '<tr class="' +
            (row.total ? "total" : "") +
            '"><td>' +
            esc(row.label) +
            (row.ref ? ' <span class="cell-ref">' + esc(row.ref) + "</span>" : "") +
            "</td><td" +
            (row.rKeyAttr || "") +
            ">" +
            (row.text !== undefined ? row.text : row.cell ? fmtCell(row.sheet, row.cell, row.value) : fmtMoney(row.value)) +
            "</td></tr>"
          );
        })
        .join("") +
      "</table>"
    );
  }

  // ============================== checks: counts, drift, helpers ==============================

  function differingCells() {
    return SNAPSHOT.drift.filter(function (d) {
      return Math.abs(d.computed - d.asRead) >= 0.005;
    });
  }

  function checkCounts() {
    var all = SNAPSHOT.checks.concat(state.bookChecks);
    var pass = all.filter(isPassing).length;
    return { pass: pass, attention: all.length - pass, differing: differingCells().length };
  }

  function countText(n) {
    return n.toLocaleString("en-GB");
  }

  function renderDriftSummary() {
    var counts = checkCounts();
    return (
      '<p class="drift-summary">' +
      '<span class="drift-summary-item pass"><span class="count">' +
      countText(counts.pass) +
      "</span> " +
      (counts.pass === 1 ? "check passes." : "checks pass.") +
      '</span> <span class="drift-summary-item warn"><span class="count">' +
      countText(counts.attention) +
      "</span> " +
      (counts.attention === 1 ? "needs attention." : "need attention.") +
      "</span>" +
      workbookFiguresSummary(counts.differing) +
      "</p>"
    );
  }

  // How the figures compare with the workbook they were read from. A book that came from no
  // workbook has nothing to compare.
  function workbookFiguresSummary(differing) {
    if (SNAPSHOT.source) return "";
    var words = SNAPSHOT.edited
      ? (differing === 1 ? "figure has" : "figures have") + " changed since the workbook was read."
      : (differing === 1 ? "figure differs" : "figures differ") + " from the workbook.";
    return ' <span class="drift-summary-item"><span class="count">' + countText(differing) + "</span> " + words + "</span>";
  }

  // The cells whose value the engine works out differently from the one the
  // workbook was saved with: the core test of reading a spreadsheet.
  function renderDriftTable() {
    var cells = differingCells();
    if (!cells.length) return "";
    return (
      '<table class="drift-table"><caption>' +
      (SNAPSHOT.edited ? "Figures that changed since the workbook was read" : "Figures that differ from the workbook") +
      '</caption><thead><tr><th scope="col">Sheet and cell</th><th scope="col">Workbook</th><th scope="col">This page</th></tr></thead><tbody>' +
      cells
        .map(function (d) {
          return (
            "<tr><td>" +
            esc((d.file ? d.file + " " : "") + d.sheet + "!" + d.cell) +
            (d.label ? '<br/><span class="drift-cell-label">' + esc(d.label) + "</span>" : "") +
            '</td><td class="num">' +
            fmtCell(d.sheet, d.cell, d.asRead) +
            '</td><td class="num">' +
            fmtCell(d.sheet, d.cell, d.computed) +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table>"
    );
  }

  function checkMarker(result) {
    return result === "pass" ? "✓" : result === "warn" ? "⚠" : "!";
  }

  // A wall of green rows is not reassurance. Everything that passes folds
  // into one line the reader can open; what needs attention stays open.
  function passingDisclosure(count, rowsHtml, subject) {
    return (
      '<li class="checks-passing"><details><summary>' +
      countText(count) +
      (count === 1 ? " check" : " checks") +
      " of " +
      subject +
      (count === 1 ? " passes" : " pass") +
      '</summary><ul class="checks-passing-list">' +
      rowsHtml +
      "</ul></details></li>"
    );
  }

  // The engine's own checks: checkCompliance, the ones the reconciliation
  // runs. Both sides of each are derived from the same lines, so they follow
  // an edit rather than catching one -- what they catch is the calculator
  // and the book disagreeing.
  function engineCheckRow(c) {
    return (
      '<li class="check-item ' +
      c.result +
      '"' +
      rk("check/" + c.label) +
      '><span class="check-marker" aria-hidden="true">' +
      checkMarker(c.result) +
      '</span><span class="check-body">' +
      (c.result === "warn" ? '<span class="check-tier">Warning</span>' : "") +
      '<span class="check-label">' +
      esc(withPrintedDates(c.label)) +
      '</span><br/><span class="check-figures">' +
      (c.result === "pass"
        ? "matches"
        : esc("expected " + fmtCheckValue(c.expected, c.unit) + " · actual " + fmtCheckValue(c.actual, c.unit))) +
      "</span></span></li>"
    );
  }

  function isPassing(c) {
    return c.result === "pass";
  }
  function notPassing(c) {
    return c.result !== "pass";
  }

  // The book checks and warnings: the ones over D itself, where an entry can
  // be wrong while every total still adds up. A failing check carries its
  // fix-it; a warning is advisory and says so in a word, never in colour
  // alone.
  function bookCheckRow(c) {
    var isWarning = c.tier === "warning";
    var figures = isWarning ? "" : c.result === "pass" ? "every line" : c.actual + (c.actual === 1 ? " line" : " lines");
    return (
      '<li class="check-item ' +
      c.result +
      (isWarning ? " is-warning" : "") +
      '" data-book-check="' +
      esc(c.id) +
      '"><span class="check-marker" aria-hidden="true">' +
      checkMarker(c.result) +
      '</span><span class="check-body">' +
      (c.result === "warn" ? '<span class="check-tier">Warning</span>' : "") +
      '<span class="check-label">' +
      esc(withPrintedDates(c.label)) +
      "</span>" +
      (figures ? '<br/><span class="check-figures">' + figures + "</span>" : "") +
      (c.result === "pass" ? "" : renderBookCheckDetail(c)) +
      "</span></li>"
    );
  }

  // The Checks tab: the counts, every check that needs attention with its
  // helper, the cells that differ, then the passing checks folded away.
  function renderChecksView() {
    var openBook = state.bookChecks.filter(notPassing);
    var openEngine = SNAPSHOT.checks.filter(notPassing);
    var passingBook = state.bookChecks.filter(isPassing);
    var passingEngine = SNAPSHOT.checks.filter(isPassing);
    var attention = openBook.length || openEngine.length;
    return (
      '<section class="checks-view" id="checks">' +
      '<h2 tabindex="-1">Checks</h2>' +
      renderDriftSummary() +
      (attention ? "<h3>Needs attention</h3>" : "") +
      (openBook.length ? '<ul class="book-checks-list">' + openBook.map(bookCheckRow).join("") + "</ul>" : "") +
      (openEngine.length ? '<ul class="checks-list">' + openEngine.map(engineCheckRow).join("") + "</ul>" : "") +
      renderDriftTable() +
      (passingBook.length
        ? '<ul class="book-checks-list">' +
          passingDisclosure(passingBook.length, passingBook.map(bookCheckRow).join(""), "your records") +
          "</ul>"
        : "") +
      (passingEngine.length
        ? '<ul class="checks-list">' +
          passingDisclosure(passingEngine.length, passingEngine.map(engineCheckRow).join(""), "the figures") +
          "</ul>"
        : "") +
      "</section>"
    );
  }

  // A helper's preview: the lines it would change, or the entries it would
  // add to the book, depending on its kind.
  function previewFor(check, helper) {
    if (helper.kind === "book") {
      return SNAPSHOT.context.engine.previewBookHelper({ book: SNAPSHOT.book, lines: SNAPSHOT.lines }, check.id);
    }
    return window.DiyaGlEdits.previewHelper(SNAPSHOT, helper.id);
  }

  // A focus helper does not change the book; it takes the reader to each
  // offending entry's own row so they can.
  function renderFocusHelper(check) {
    return check.offenders
      .map(function (o) {
        return (
          '<button type="button" class="btn" data-helper-focus="' +
          esc(check.id) +
          '" data-focus-entry="' +
          esc(o.entryNumber) +
          '">Go to ' +
          esc(fmtDate(o.postingDate)) +
          "</button>"
        );
      })
      .join("");
  }

  // An asset helper asks what each asset in the check is, and puts it on the register.
  function renderAssetHelper(check) {
    return check.offenders
      .slice(0, OFFENDERS_SHOWN)
      .map(function (o) {
        var asks = assetAsksOf("purchases", o.accountMainID);
        var words = fmtDate(o.postingDate) + ", " + (o.detail || accountName(o.accountMainID)) + ", " + fmtMoney(o.amount);
        return (
          '<form class="entry-add-row" data-asset-entry="' +
          esc(o.entryNumber) +
          '" aria-label="' +
          esc(words) +
          '" novalidate><p><strong>' +
          esc(words) +
          "</strong></p>" +
          window.DiyaGlEntryForms.assetQuestions(asks, state.assetAnswers[o.entryNumber] || {}, "asset-" + o.entryNumber + "-") +
          '<button type="submit" class="btn">Save this answer</button></form>'
        );
      })
      .join("");
  }

  // Saving an answer takes its form off the page. The next purchase takes the focus, or the page's
  // heading when none is left.
  function focusNextAsset() {
    if (document.activeElement !== document.body) return;
    var next = document.querySelector('#checks [data-asset-entry] [data-add-field="assetKind"]') || document.querySelector("#checks h2");
    if (next) next.focus();
  }

  function bindAssetHelper(root) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-asset-entry]"), function (form) {
      var entryNumber = form.getAttribute("data-asset-entry");
      var asks = assetAsksOf("purchases", lineByNumber(entryNumber).accountMainID);
      window.DiyaGlEntryForms.bindAssetQuestions(form, asks, SNAPSHOT);
      Array.prototype.forEach.call(form.querySelectorAll("[data-add-field]"), function (box) {
        box.addEventListener("input", function () {
          clearBoxProblem(box);
          var answers = (state.assetAnswers[entryNumber] = state.assetAnswers[entryNumber] || {});
          answers[box.getAttribute("data-add-field")] = box.value;
        });
      });
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var answer = window.DiyaGlEntryForms.assetAnswer(form, asks);
        if (answer.problem) {
          var box = form.querySelector('[data-add-field="' + answer.field + '"]');
          showBoxProblem(box, "asset-problem-" + entryNumber, answer.problem);
          focusWithProblem(box);
          return;
        }
        commitBookAndLines(
          function () {
            return withBoughtAsset(state.book, state.lines, entryNumber, asks, answer);
          },
          "say what " + entryNumber + " bought",
          "Saved what " + entryNumber + " bought.",
        ).then(focusNextAsset);
      });
    });
  }

  // One offender's line in a check's detail. A check's offenders take one of
  // fourteen shapes: an employee missing identity fields ({ name, missing }), a
  // tax month's PAYE paid short ({ taxMonth, dueDay, due, paidByDueDay }), a
  // ledger line (entryNumber, postingDate, accountMainID, amount; a schedule
  // row with no date or account leaves those two blank), an employee's
  // missing month ({ name, month }), an overdrawn month ({ month, closing }),
  // a band crossing ({ month, milesToDate }), a bare month ({ month }), a
  // control account off zero ({ account, role, balance }), a history event
  // out of sequence ({ seq, op, problem }), or one of a partnership's: a part
  // of the period ({ start, end, partners, profitShares }), a partner
  // ({ partnerID, name }), an LLP's designated members ({ designatedMembers,
  // needed }), its basis ({ basisOfAccounting }) or a tax year ({ taxYear }).
  function offenderText(o) {
    if (o.missing !== undefined) return o.name + " · no " + o.missing.join(", ");
    if (o.taxMonth !== undefined) {
      return "Tax month " + o.taxMonth + " · " + fmtMoney(o.paidByDueDay) + " of " + fmtMoney(o.due) + " paid by " + o.dueDay;
    }
    if (o.entryNumber !== undefined) {
      return [o.entryNumber, fmtDate(o.postingDate), o.accountMainID === "" ? "" : accountName(o.accountMainID), fmtMoney(o.amount)]
        .filter(function (part) {
          return part !== "";
        })
        .join(" · ");
    }
    if (o.role !== undefined) return accountName(o.account) + " · " + o.role + " · " + fmtMoney(o.balance);
    if (o.listing !== undefined) return "Listed " + fmtMoney(o.listing) + " · ledger " + fmtMoney(o.ledger);
    if (o.seq !== undefined) return "Event " + o.seq + " · " + o.op + " · " + o.problem;
    if (o.partners !== undefined) {
      return (
        fmtDate(o.start) + " to " + fmtDate(o.end) + " · " + (o.partners.join(", ") || "no partners") + " · shares total " + o.profitShares
      );
    }
    if (o.designatedMembers !== undefined) {
      return "Designated members " + (o.designatedMembers.join(", ") || "none") + " · " + o.needed + " needed";
    }
    if (o.basisOfAccounting !== undefined) return "Basis of accounting · " + basisOfAccountingText(o.basisOfAccounting);
    if (o.partnerID !== undefined) return o.name + " · " + o.partnerID;
    if (o.taxYear !== undefined) return "Tax year " + o.taxYear;
    if (o.name !== undefined) return o.name + " · " + o.month;
    if (o.closing !== undefined) return o.month + " · closes at " + fmtMoney(o.closing);
    if (o.milesToDate !== undefined) return o.month + " · " + o.milesToDate + " miles to date";
    if (o.month !== undefined) return o.month;
    throw new Error("A check offender has no known shape: " + JSON.stringify(o));
  }

  // A change with no previous value (an addition) shows what it becomes; a
  // change with nothing after it (a removal) shows what it was.
  function changeText(change) {
    var was = change.was === undefined || change.was === null ? "" : printedChangeValue(String(change.was));
    var becomes = change.becomes === undefined || change.becomes === null ? "" : printedChangeValue(String(change.becomes));
    if (was === "") return esc(becomes);
    if (becomes === "") return esc(was);
    return esc(was) + " → " + esc(becomes);
  }

  // A helper's preview prints a date the way the page prints dates; any other
  // value prints as the book holds it, so a sub-penny amount stays visible.
  // A check's words name dates in the stored form; the page prints them.
  function withPrintedDates(text) {
    return String(text).replace(/\b\d{4}-\d{2}-\d{2}\b/g, function (iso) {
      return parseRealDate(iso) ? fmtDate(iso) : iso;
    });
  }

  function printedChangeValue(value) {
    return parseRealDate(value) ? fmtDate(value) : value;
  }

  // The entries that a check lists, before it counts the others.
  var OFFENDERS_SHOWN = 5;

  function renderBookCheckDetail(check) {
    var offenders = !check.offenders.length
      ? ""
      : '<ul class="check-offenders">' +
        check.offenders
          .slice(0, OFFENDERS_SHOWN)
          .map(function (o) {
            return "<li>" + offenderHtml(check, o) + "</li>";
          })
          .join("") +
        (check.offenders.length > OFFENDERS_SHOWN ? "<li>and " + (check.offenders.length - OFFENDERS_SHOWN) + " more</li>" : "") +
        "</ul>";
    return (
      '<p class="check-consequence">' +
      esc(withPrintedDates(check.consequence)) +
      "</p>" +
      offenders +
      check.helpers
        .map(function (helper) {
          return renderHelper(check, helper);
        })
        .join("")
    );
  }

  // One change of a helper's preview. A helper that is right for some of the entries has a box on
  // each, clear until the person ticks it.
  function helperChangeHtml(helper, change) {
    var words = esc(change.entryNumber) + " — " + esc(change.what) + " " + changeText(change);
    if (!helper.isChosenByEntry) return "<li>" + words + "</li>";
    return (
      '<li><label class="helper-choice"><input type="checkbox" data-helper-entry="' +
      esc(change.entryNumber) +
      '" /> <span>' +
      words +
      "</span></label></li>"
    );
  }

  function renderHelper(check, helper) {
    var open = state.openHelper === helper.id;
    var preview = open ? previewFor(check, helper) : null;
    var controls;
    if (helper.kind === "asset") {
      controls = renderAssetHelper(check);
    } else if (helper.kind === "focus") {
      controls = '<div class="helper-actions">' + renderFocusHelper(check) + "</div>";
    } else if (open && preview) {
      controls =
        '<p class="helper-summary">' +
        esc(helper.isChosenByEntry ? "Tick each entry to change. Nothing else in the book moves." : preview.summary) +
        '</p><ul class="helper-changes">' +
        preview.changes
          .map(function (change) {
            return helperChangeHtml(helper, change);
          })
          .join("") +
        '</ul><div class="helper-actions">' +
        '<button type="button" class="btn btn-primary" data-helper-apply="' +
        esc(helper.id) +
        '"' +
        (helper.isChosenByEntry ? " disabled" : "") +
        ">Apply</button>" +
        '<button type="button" class="btn" data-helper-cancel="' +
        esc(helper.id) +
        '">Cancel</button></div>';
    } else {
      controls = '<button type="button" class="btn" data-helper-preview="' + esc(helper.id) + '">' + esc(helper.actionLabel) + "</button>";
    }
    return '<div class="check-helper"><p><strong>' + esc(withPrintedDates(helper.title)) + "</strong></p>" + controls + "</div>";
  }

  function bookCheckById(checkId) {
    return state.bookChecks.filter(function (c) {
      return c.id === checkId;
    })[0];
  }

  // Applies a helper's plan as one undo step: a lines helper through the edit
  // path, a book helper through commitBook. entryNumbers are the ones the
  // person ticked, for a helper with a box on each entry.
  function applyHelper(helperId, entryNumbers) {
    var checkId = helperId.split("/")[0];
    var check = bookCheckById(checkId);
    var helper = check
      ? check.helpers.filter(function (one) {
          return one.id === helperId;
        })[0]
      : null;
    var snapshotAtPreview = SNAPSHOT;
    state.openHelper = null;
    var undoLabel = helper ? helper.title.toLowerCase() : checkId;
    var toastMessage = helper ? helper.title + " — applied." : "Applied.";
    if (helper && helper.kind === "book") {
      var nextBook = snapshotAtPreview.context.engine.applyBookHelper(
        { book: snapshotAtPreview.book, lines: snapshotAtPreview.lines },
        checkId,
      );
      commitBook(nextBook, undoLabel, toastMessage);
      return;
    }
    commit(
      function () {
        return window.DiyaGlEdits.applyHelper(snapshotAtPreview, helperId, entryNumbers);
      },
      undoLabel,
      toastMessage,
    );
  }

  // The box a check on a line reads, by the names restoreEditFocus takes.
  var FIELD_AT_FAULT = {
    "book-dates-in-period": "date",
    "book-accounts-in-chart": "account",
    "book-ltd-vat-code-not-applied": "vat-code",
  };

  // An offending line that the year view holds is a button to its row.
  function offenderHtml(check, offender) {
    var text = esc(offenderText(offender));
    if (offender.entryNumber === undefined || !lineHome(offender.entryNumber)) return text;
    return (
      '<button type="button" class="line-link" data-offender-entry="' +
      esc(offender.entryNumber) +
      '" data-offender-field="' +
      esc((check.helper && check.helper.field) || FIELD_AT_FAULT[check.id] || "amount") +
      '">' +
      text +
      "</button>"
    );
  }

  // The month and the journal that hold a line, with its key, or null for a line the year view has
  // no row for (an opening balance, a VAT period outside the year).
  function lineHome(entryNumber) {
    var line = linesOfYear().filter(function (one) {
      return String(one.r.entryNumber) === String(entryNumber);
    })[0];
    return line ? { month: line.monthKey, journal: line.journal.id, key: line.key } : null;
  }

  function goToLine(entryNumber, field) {
    var home = lineHome(entryNumber);
    if (home) openLine(home.month, home.journal, home.key, field || null);
  }

  function goToView(viewId) {
    state.view = viewId;
    render();
    scrollViewToTop();
    var heading = els.viewRoot.querySelector("h2");
    if (!heading) return;
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }

  function viewLabel(viewId) {
    var view = viewById(viewId);
    return view ? view.label : null;
  }

  // A row that lacks the control asked for gives its first one, or itself.
  function firstControlOfLine(entryNumber) {
    var own = '="' + CSS.escape(entryNumber) + '"]';
    var row = els.viewRoot.querySelector("[data-entry" + own);
    if (!row) return els.viewRoot.querySelector("[data-miles-entry" + own + ", [data-detail-entry" + own);
    var control = row.querySelector("[data-amount-entry], [data-vat-gross-entry], input, select, button");
    if (control) return control;
    row.setAttribute("tabindex", "-1");
    return row;
  }

  // Takes the reader to one offending entry: its month opens in the year
  // view and the helper's field gets the caret.
  function focusOffender(checkId, entryNumber) {
    var check = bookCheckById(checkId);
    var offender = check.offenders.filter(function (o) {
      return String(o.entryNumber) === entryNumber;
    })[0];
    if (!offender) return;
    if (lineHome(offender.entryNumber)) {
      goToLine(offender.entryNumber, check.helper.field);
      return;
    }
    state.openMonth = active.months.keyOf ? active.months.keyOf(offender) : offender.postingDate.slice(0, 7);
    state.focusEntry = offender.entryNumber;
    state.focusField = check.helper.field;
    state.view = "year";
    yearState().entriesOpen = true;
    render();
  }

  function bindCheckHelpers() {
    var root = els.viewRoot;
    bindAssetHelper(root);
    Array.prototype.forEach.call(root.querySelectorAll("[data-helper-preview]"), function (control) {
      control.addEventListener("click", function () {
        state.openHelper = control.getAttribute("data-helper-preview");
        render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-helper-cancel]"), function (control) {
      control.addEventListener("click", function () {
        state.openHelper = null;
        render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-helper-apply]"), function (control) {
      control.addEventListener("click", function () {
        var boxes = root.querySelectorAll("[data-helper-entry]");
        var ticked = Array.prototype.filter.call(boxes, function (box) {
          return box.checked;
        });
        applyHelper(
          control.getAttribute("data-helper-apply"),
          boxes.length
            ? ticked.map(function (box) {
                return box.getAttribute("data-helper-entry");
              })
            : undefined,
        );
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-helper-entry]"), function (box) {
      box.addEventListener("change", function () {
        root.querySelector("[data-helper-apply]").disabled = !root.querySelector("[data-helper-entry]:checked");
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-offender-entry]"), function (control) {
      control.addEventListener("click", function () {
        goToLine(control.getAttribute("data-offender-entry"), control.getAttribute("data-offender-field"));
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-helper-focus]"), function (control) {
      control.addEventListener("click", function () {
        focusOffender(control.getAttribute("data-helper-focus"), control.getAttribute("data-focus-entry"));
      });
    });
  }

  // ============================== global controls ==============================

  function bindGlobalControls() {
    els.undoBtn.addEventListener("click", undoLastEdit);
    els.redoBtn.addEventListener("click", redoLastUndo);
    window.DiyaGlFrame.bindMenu(els.fileMenuBtn, els.fileMenu);
    els.saveStatus.addEventListener("click", function (e) {
      var action = e.target.closest("[data-account-action]");
      if (action) window.DiyaGlCloud.act(action.getAttribute("data-account-action"));
      else if (e.target.closest(".save-status-btn")) goToDownloads();
    });
    els.fileMenu.addEventListener("click", function (e) {
      var item = e.target.closest("[data-file-action]");
      if (item) runFileAction(item.getAttribute("data-file-action"));
    });

    // Ctrl+Z / Cmd+Z undoes the book and Ctrl+Y / Shift+Cmd+Z redoes it, except while a field holds typing the
    // reader has not committed yet -- there the browser's own undo is what
    // they meant.
    document.addEventListener("keydown", function (e) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      var key = e.key.toLowerCase();
      var isRedo = (key === "z" && e.shiftKey) || (key === "y" && e.ctrlKey && !e.shiftKey);
      if (!isRedo && !(key === "z" && !e.shiftKey)) return;
      var activeEl = document.activeElement;
      if (activeEl && activeEl.getAttribute && activeEl.getAttribute("data-dirty") === "true") return;
      if (activeEl && (activeEl.tagName === "TEXTAREA" || activeEl.getAttribute("data-typed") === "true")) return;
      if (!state.loaded) return;
      e.preventDefault();
      if (isRedo) redoLastUndo();
      else undoLastEdit();
    });

    // Only an open book's views have a layout of cards, so a new width redraws the page only when a
    // book is open and the width crosses that line. A redraw empties a form being filled in, and a
    // phone's on-screen keyboard resizes the window as it opens.
    var drawnAsCards = markCards();
    new ResizeObserver(function () {
      var asCards = markCards();
      if (asCards === drawnAsCards) return;
      drawnAsCards = asCards;
      if (state.loaded) render();
    }).observe(els.app);

    // A form view draws its cards after its layout arrives, so a card can
    // start to scroll after render() has returned.
    var cardCheckPending = false;
    function checkCards() {
      if (cardCheckPending || !state.loaded) return;
      cardCheckPending = true;
      window.requestAnimationFrame(function () {
        cardCheckPending = false;
        focusScrollingCards(els.viewRoot);
      });
    }
    new MutationObserver(checkCards).observe(els.viewRoot, { childList: true, subtree: true });
    new ResizeObserver(checkCards).observe(els.viewRoot);

    bindDropZone();
  }

  // The live book and lines, as every edit has left them. Save writes what
  // the page is showing, not what was loaded.
  function currentBookAndLines() {
    if (state.book && state.lines) return { book: state.book, lines: state.lines };
    return null;
  }

  // ============================== the Book tab ==============================

  var DOWNLOADS = [
    { format: "diya-gl-zip", label: "DIYA-GL book (.zip)" },
    { format: "json", label: "JSON (.json)" },
    { format: "package", label: "Spreadsheet package (.zip)" },
  ];

  // The downloads a link to Submit's /accounting/ can start, by its ?download= value.
  function downloadsOffered() {
    if (!savesToSubmit()) return DOWNLOADS;
    return DOWNLOADS.filter(function (each) {
      return linkDownloadOf(each.format) !== null;
    });
  }

  function linkDownloadOf(format) {
    var named = Object.keys(LINK_DOWNLOADS).filter(function (value) {
      return LINK_DOWNLOADS[value] === format;
    });
    return named.length ? named[0] : null;
  }

  // A download is made here under Submit's /accounting/ and in the offline runner. On
  // diya-gl.co.uk it is a save: Submit makes it once the person has signed in.
  function download(current, format) {
    if (!savesToSubmit()) {
      runSave(current, format);
      return;
    }
    saveToSubmit({ download: linkDownloadOf(format) }).then(function (opened) {
      if (opened) offerDonationAfter(format);
    });
  }

  // Opens this book under Submit's /accounting/, carried whole in the link's fragment, which
  // reaches no server. A book over the link's cap is downloaded instead. Resolves true when the
  // link opened.
  function saveToSubmit(query) {
    var handoff = window.DiyaGlSubmitHandoff;
    var origin = window.DIYA_GL_CLOUD_CONFIG.submitOrigin;
    return bookDocument()
      .then(function (document) {
        var carried = { product: active.id, book: document };
        if (state.bookId) carried.bookId = state.bookId;
        return handoff.bookLinkFragment(carried);
      })
      .then(function (fragment) {
        if (fragment === null) {
          runSave(currentBookAndLines(), "diya-gl-zip", {
            message: "This book is too big for a link, so it is downloaded. Open the file under Accounting on DIY Accounting Submit.",
            label: "Open Accounting",
            onClick: function () {
              window.open(handoff.accountingUrl(origin), "_blank", "noopener");
            },
          });
          return false;
        }
        window.open(handoff.accountingUrl(origin, active.id, query, fragment), "_blank", "noopener");
        return true;
      })
      .catch(function (error) {
        showToast("Could not open the book on Submit: " + (error && error.message ? error.message : error));
        return false;
      });
  }

  // ============================== the filing view ==============================
  // One VAT return on a page of its own (filing-view.js), which a link opens. The File button opens
  // Submit's form in this tab, so Back returns to the figures.

  function openFiling() {
    // The "Opened ..." message says what the page itself shows.
    els.toast.classList.remove("is-visible");
    render();
    scrollViewToTop();
    // Asked now, so that a press of File knows how long a link Submit takes.
    window.DiyaGlSubmitFilings.ask();
  }

  function closeFiling() {
    var ready = state.filing.ready;
    var month = ready && ready.vat ? ready.vat.periodStart.slice(0, 7) : null;
    state.filing = null;
    state.view = "year";
    var isInYear = SNAPSHOT.months.some(function (one) {
      return one.key === month;
    });
    state.openMonth = isInYear ? month : SNAPSHOT.months[0].key;
    yearState().entriesOpen = true;
    render();
    scrollViewToTop();
    els.appBody.focus({ preventScroll: true });
  }

  function renderFiling() {
    var filing = state.filing;
    var view = window.DiyaGlFilingView;
    var head = { esc: esc, business: SNAPSHOT.businessDetails.organizationIdentifier, period: "" };
    if (!filing.ready || filing.ready.lines !== state.lines) {
      els.viewRoot.innerHTML = view.renderBusy(head);
      if (filing.workingOn !== state.lines) workOutFiling(filing);
      return;
    }
    if (filing.ready.reason) {
      els.viewRoot.innerHTML = view.renderNoReturn(Object.assign(head, { reason: filing.ready.reason }));
      view.bindOpenBook(els.viewRoot, { openBook: closeFiling });
      return;
    }
    var model = Object.assign(head, filingModel(filing));
    els.viewRoot.innerHTML = view.render(model);
    function answer(given) {
      filing.ready.answer = given;
      filing.ready.openLines = {};
      filing.ready.asking = {};
      render();
      var next = els.viewRoot.querySelector(given ? "#filing-view-said" : ".vat-gap-question");
      next.focus();
      next.scrollIntoView({ block: "nearest" });
    }
    view.bind(els.viewRoot, model, {
      file: fileFromFilingView,
      ask: function (parent) {
        window.DiyaGlVatGaps.mount(
          parent,
          Object.assign(questionAbout(currentBookAndLines(), filing.ready.vat), {
            id: "filing-view-gap",
            kept: filing.ready.asking,
            answered: answer,
          }),
        );
      },
      askAgain: function () {
        answer(null);
      },
      openBook: closeFiling,
      download: function () {
        runSave(currentBookAndLines(), "diya-gl-zip");
      },
      copyLink: function () {
        return copyText(filing.ready.link);
      },
      addNeeds: function (parent) {
        var config = window.DIYA_GL_CLOUD_CONFIG;
        var price = SNAPSHOT.context.engine.SUBMIT_PRICE;
        window.DiyaGlFilingDialog.submitNeeds(parent, FILING_WORDS.needs, "vat", price, config.submitOrigin);
      },
    });
  }

  function filingModel(filing) {
    var handoff = window.DiyaGlSubmitHandoff;
    var engine = SNAPSHOT.context.engine;
    var ownVat = filing.ready.vat;
    var answer = filing.ready.answer;
    var vat = answer ? answer.vat : ownVat;
    // The chat's figures are of the book as it came: a person who changed a line here expects others.
    var chatBoxes = isEdited() ? null : filing.chatBoxes;
    var differences = engine.VAT_RETURN_BOXES.map(function (box) {
      return { box: box, chat: chatBoxes && chatBoxes[box.box - 1], here: ownVat.boxes[box.name] };
    }).filter(function (one) {
      return chatBoxes && Math.round(one.chat * 100) !== Math.round(one.here * 100);
    });
    return {
      period: handoff.periodInWords(vat.periodStart, vat.periodEnd),
      boxes: vat.boxes,
      // A line that adds nothing to a box, such as a wage in box 4, is not behind its figure.
      lines: Object.fromEntries(
        Object.entries(vat.lines).map(function (entry) {
          return [
            entry[0],
            entry[1].filter(function (line) {
              return line.contributes !== 0;
            }),
          ];
        }),
      ),
      openLines: filing.ready.openLines,
      boxList: engine.VAT_RETURN_BOXES,
      source: filing.source,
      kept: filing.kept,
      hasOtherCopy: filing.hasOtherCopy,
      fromAssistant: filing.fromAssistant,
      isSample: isSample(),
      differences: differences,
      asks: !answer && handoff.hasUnanswered(handoff.daysNotCovered(ownVat, state.lines)),
      said: answer ? answer.said : "",
      leftOut: window.DiyaGlVatGaps.leftOutHtml(vat, { date: fmtDate, money: fmtMoney }),
      refusal: flatRateRefusal(state.book),
      canCopyLink: filing.ready.link !== null,
      formatBox: engine.formatVatBox,
      formatMoney: fmtMoney,
      formatDate: fmtDate,
    };
  }

  // The return for the period, and a link that carries the whole open book, or null for a book that
  // is too long for one.
  function workOutFiling(filing) {
    var current = currentBookAndLines();
    filing.workingOn = current.lines;
    function show(ready) {
      if (state.filing !== filing || state.lines !== current.lines) return;
      filing.ready = Object.assign({ lines: current.lines }, ready);
      render();
    }
    filingEngine()
      .then(function (loaded) {
        return loaded.engine.deriveVatReturn(current.book, current.lines, {
          periodStart: filing.from,
          periodEnd: filing.to,
          resources: loaded.resources,
        });
      })
      .then(function (vat) {
        return linkWithWholeBook(filing, vat).then(function (link) {
          show({ vat: vat, link: link, openLines: {}, asking: {} });
        });
      })
      .catch(function (error) {
        show({ reason: error && error.message ? error.message : String(error) });
      });
  }

  function linkWithWholeBook(filing, vat) {
    return bookDocument()
      .then(function (document) {
        return window.DiyaGlSubmitHandoff.bookLinkFragment({ bookId: state.bookId || undefined, product: active.id, book: document });
      })
      .then(
        function (fragment) {
          if (fragment === null) return null;
          var query = new URLSearchParams(filingQuery(filing));
          return (
            new URL(active.id + ".html", window.location.href).href.split(/[?#]/)[0] +
            "?" +
            query.toString() +
            fragment +
            "&boxes=" +
            SNAPSHOT.context.engine.VAT_RETURN_BOXES.map(function (box) {
              return vat.boxes[box.name].toFixed(2);
            }).join(",")
          );
        },
        function (error) {
          console.warn("The link with the book could not be made:", error);
          return null;
        },
      );
  }

  function fileFromFilingView() {
    var handoff = window.DiyaGlSubmitHandoff;
    var filing = state.filing;
    var current = currentBookAndLines();
    return Promise.all([filingEngine(), window.DiyaGlSubmitFilings.ask()])
      .then(function (answers) {
        var loaded = answers[0];
        return handoff.buildHandoff(
          loaded.engine,
          "vat",
          current.book,
          current.lines,
          filing.to,
          {
            sourceFileName: current.book.entityInformation.organizationIdentifier + " DIYA-GL book",
            packageVersion: loaded.engine.PROVENANCE_DATA.engineVersion,
          },
          loaded.resources,
          filing.from,
        );
      })
      .then(function (built) {
        return withBookFields(filing.ready.answer ? handoff.withAnswer(built, filing.ready.answer) : built);
      })
      .then(function (travelling) {
        window.location.assign(
          handoff.submitUrl(window.DIYA_GL_CLOUD_CONFIG.submitOrigin, "vat", handoff.encodeFragment(travelling), {
            medium: "filing-view",
            campaign: filing.campaign || active.id,
          }),
        );
      });
  }

  // ============================== the days that a book does not cover ==============================
  // vat-gaps.js asks what the business sold and bought on them, wherever a return goes to Submit.

  function questionAbout(current, vat) {
    return { vat: vat, own: current, loadEngine: filingEngine, readFile: readOtherBook, format: { date: fmtDate, money: fmtMoney } };
  }

  // The book and lines of a file, with the open book left as it is.
  function readOtherBook(file) {
    return window.DiyaGlLoader.sniff(file).then(function (sniffed) {
      if (sniffed.book) return sniffed;
      if (sniffed.productId !== active.id) {
        throw new Error("That spreadsheet is a " + productTitle(sniffed.productId) + " package. Choose a " + active.title + " one.");
      }
      return window.DiyaGlLoader.loadSniffed(sniffed, active);
    });
  }

  // Resolves the handoff with the answer in it, as it was when there is nothing to ask, or null when
  // the person leaves the question.
  function askAboutDays(current, built) {
    if (!built.notCovered || !window.DiyaGlSubmitHandoff.hasUnanswered(built.notCovered)) return Promise.resolve(built);
    return window.DiyaGlVatGaps.askInDialog(Object.assign(questionAbout(current, built.vat), { id: "vat-gap-dialog-ask" })).then(
      function (answer) {
        return answer && window.DiyaGlSubmitHandoff.withAnswer(built, answer);
      },
    );
  }

  // The returns of the VAT quarters on the view, by period end, for the words beside their boxes.
  // Worked out after the view is drawn, and again when a line changes.
  function vatOfQuarter(periodEnd) {
    var known = state.quarterReturns;
    return known && known.lines === state.lines && known.book === state.book ? known.byEnd[periodEnd] : undefined;
  }

  function lacksDays(vat) {
    var handoff = window.DiyaGlSubmitHandoff;
    return !!vat && handoff.hasUnanswered(handoff.daysNotCovered(vat, state.lines));
  }

  function workOutQuarters() {
    var ends = Array.from(els.viewRoot.querySelectorAll('[data-filing-slot="vat"][data-filing-period-end]'), function (slot) {
      return slot.getAttribute("data-filing-period-end");
    }).filter(function (end, at, all) {
      return all.indexOf(end) === at && vatOfQuarter(end) === undefined;
    });
    if (!ends.length) return;
    var current = currentBookAndLines();
    filingEngine()
      .then(function (loaded) {
        return Promise.all(
          ends.map(function (end) {
            return loaded.engine
              .deriveVatReturn(current.book, current.lines, { periodEnd: end, resources: loaded.resources })
              .catch(function (error) {
                console.warn("The VAT return to " + end + " could not be worked out:", error);
                return null;
              });
          }),
        );
      })
      .then(function (returns) {
        if (state.lines !== current.lines || state.book !== current.book) return;
        var known = state.quarterReturns;
        var isSame = known && known.lines === current.lines && known.book === current.book;
        var byEnd = isSame ? known.byEnd : {};
        ends.forEach(function (end, at) {
          byEnd[end] = returns[at];
        });
        state.quarterReturns = { book: current.book, lines: current.lines, byEnd: byEnd };
        redrawFilingSlots();
      });
  }

  // ============================== the filing buttons ==============================
  // A view that shows a return has its File button at the top and at the bottom, for each kind of
  // filing that the view's manifest names in files. Submit's answer (submit-filings.js) says which
  // it takes, and can come after the view is drawn, so each button stands in a slot of its own that
  // is drawn again without the view.

  var PREVIEW_ONLY = "DIY Accounting Submit files this kind of return on its preview site only, so there is no button here.";

  // Submit was asked and gave no answer, so the page knows neither that it takes the filing nor that
  // it does not.
  function noAnswerHtml() {
    return (
      "<p>DIY Accounting Submit did not say whether it takes this filing now, so there is no button here. Reload this page later, or " +
      '<a href="' +
      esc(window.DIYA_GL_CLOUD_CONFIG.submitOrigin.replace(/\/$/, "") + "/") +
      '" target="_blank" rel="noopener">see what Submit files now (opens in a new tab)</a>.</p>'
    );
  }

  // A form that works out its own figures opens at the press, with no dialog before it.
  function newTabWords(kind) {
    return window.DiyaGlSubmitHandoff.ACTIVITIES[kind].fromBook ? " (opens in a new tab)" : "";
  }

  function filingSlot(kind, place, periodEnd) {
    return (
      '<div class="form-file-action" data-filing-slot="' +
      esc(kind) +
      '" data-filing-place="' +
      place +
      '"' +
      (periodEnd ? ' data-filing-period-end="' + esc(periodEnd) + '"' : "") +
      ">" +
      filingSlotHtml(kind, place, periodEnd) +
      "</div>"
    );
  }

  // The words that stand in place of a button stand once, at the top.
  function filingSlotHtml(kind, place, periodEnd) {
    var vat = kind === "vat" ? vatOfQuarter(periodEnd) : null;
    var controls = filingControlsHtml(kind, place, periodEnd);
    if (!vat) return controls;
    if (place !== "top") return window.DiyaGlVatGaps.leftOutHtml(vat, { date: fmtDate, money: fmtMoney }) + controls;
    if (!lacksDays(vat)) return controls;
    return '<div class="vat-gap-note" id="' + gapNoteId(periodEnd) + '">' + esc(window.DiyaGlVatGaps.statement(vat)) + "</div>" + controls;
  }

  function gapNoteId(periodEnd) {
    return "vat-gap-" + periodEnd;
  }

  function filingControlsHtml(kind, place, periodEnd) {
    var handoff = window.DiyaGlSubmitHandoff;
    if (!handoff) return "";
    var isTop = place === "top";
    if (isSample()) return isTop ? "<p>" + SAMPLE_NOT_FILED + "</p>" : "";
    var isTaken = window.DiyaGlSubmitFilings.taken().kinds.indexOf(kind) !== -1;
    if (kind === "vat") return vatFilingHtml(periodEnd, isTaken, !isTop);
    if (isTaken) {
      return (
        '<button type="button" class="btn btn-primary" data-file-kind="' +
        kind +
        '">' +
        esc(handoff.ACTIVITIES[kind].button) +
        newTabWords(kind) +
        "</button>"
      );
    }
    var heard = window.DiyaGlSubmitFilings.heardFromSubmit();
    if (!isTop || heard === "nothing yet") return "";
    if (heard === "no answer") return noAnswerHtml();
    return handoff.ACTIVITIES[kind].onPreview ? "<p>" + PREVIEW_ONLY + "</p>" : "";
  }

  // The link is a plain tagged one to Submit's VAT return page; onFilingClick opens the filing
  // dialog with the quarter's period end when the book can file VAT.
  function vatFilingHtml(periodEnd, isTaken, marksFiled) {
    var config = window.DIYA_GL_CLOUD_CONFIG || {};
    var href = window.DiyaGlSubmitHandoff.submitUrl(config.submitOrigin || "https://submit.diyaccounting.co.uk", "vat", "", {
      medium: "book-vat",
      campaign: active ? active.id : "book",
    });
    var vat = vatOfQuarter(periodEnd);
    var describedBy = lacksDays(vat) ? ' aria-describedby="' + gapNoteId(periodEnd) + '"' : "";
    return (
      (isTaken
        ? '<a class="btn btn-primary"' +
          describedBy +
          ' href="' +
          esc(href) +
          '" data-submit-vat-period-end="' +
          esc(periodEnd) +
          '" target="_blank" rel="noopener">File this VAT return</a>'
        : "") +
      (marksFiled && canRecordFilings()
        ? ' <button type="button" class="btn" data-mark-filed-period-end="' + esc(periodEnd) + '">Mark as filed</button>'
        : "")
    );
  }

  // The words for a kind that Submit files on preview only are the same for each such kind, so a
  // view that names two says them once.
  function mountFilingSlots(view) {
    var kinds = view.files || [];
    if (kinds.length) {
      var heading = els.viewRoot.querySelector("h2");
      var top = kinds.map(function (kind) {
        return filingSlot(kind, "top");
      });
      var bottom = kinds.map(function (kind) {
        return filingSlot(kind, "bottom");
      });
      if (heading) heading.insertAdjacentHTML("afterend", '<div class="view-filing">' + top.join("") + "</div>");
      var sheets = els.viewRoot.querySelector(".view-sheets");
      var end = '<div class="view-filing">' + bottom.join("") + "</div>";
      if (sheets) sheets.insertAdjacentHTML("beforebegin", end);
      else els.viewRoot.insertAdjacentHTML("beforeend", end);
    }
    askSubmitWhatItTakes();
    workOutQuarters();
  }

  // Submit can answer while the person is on a control that is drawn again: the focus goes to the
  // control with the same words. draw answers the element that holds the new controls.
  function redrawKeepingFocus(element, draw) {
    var words = element.contains(document.activeElement) ? document.activeElement.textContent : null;
    var drawn = draw();
    if (words === null) return;
    Array.prototype.some.call(drawn.querySelectorAll("a, button"), function (control) {
      if (control.textContent !== words) return false;
      control.focus();
      return true;
    });
  }

  function redrawFilingSlots() {
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-filing-slot]"), function (slot) {
      redrawKeepingFocus(slot, function () {
        slot.innerHTML = filingSlotHtml(
          slot.getAttribute("data-filing-slot"),
          slot.getAttribute("data-filing-place"),
          slot.getAttribute("data-filing-period-end"),
        );
        return slot;
      });
    });
  }

  // Asked where a view first has a place for the answer. A sample is filed nowhere.
  function askSubmitWhatItTakes() {
    if (isSample() || !els.viewRoot.querySelector("[data-filing-slot], .book-view")) return;
    var before = window.DiyaGlSubmitFilings.heardFromSubmit();
    window.DiyaGlSubmitFilings.ask().then(function () {
      if (window.DiyaGlSubmitFilings.heardFromSubmit() === before) return;
      redrawFilingSlots();
      var place = document.getElementById("book-submit-place");
      if (!place) return;
      redrawKeepingFocus(place, function () {
        place.outerHTML = renderSubmitSection();
        bindSubmitSection();
        return document.getElementById("book-submit-place");
      });
    });
  }

  // Opens Submit's form for a filing that the form works out from the book itself. A book that is
  // too long for the form's link is found by its id where Submit's pages are: in this browser under
  // /accounting/. From diya-gl.co.uk it goes there first, to the same view.
  function fileFromBook(kind, medium) {
    var handoff = window.DiyaGlSubmitHandoff;
    var origin = window.DIYA_GL_CLOUD_CONFIG.submitOrigin;
    var current = currentBookAndLines();
    return filingEngine()
      .then(function (loaded) {
        return withBookFields(
          handoff.bookHandoff(kind, current.book, SNAPSHOT.period, {
            sourceFileName: loadedSourceName || (active && active.title ? active.title + " book" : "DIYA-GL book"),
            packageVersion: loaded.engine.PROVENANCE_DATA.engineVersion,
          }),
        );
      })
      .then(function (travelling) {
        var fragment = handoff.encodeFragment(travelling);
        if (!handoff.carriesBook(fragment) && savesToSubmit()) {
          showToast("This book is too long for a link to the form. It opens on DIY Accounting Submit, where the same button files it.");
          return saveToSubmit({ view: viewThatFiles(kind) });
        }
        window.open(handoff.submitUrl(origin, kind, fragment, { medium: medium, campaign: active.id }), "_blank", "noopener");
        return true;
      })
      .catch(function (error) {
        showToast("Could not open the form: " + (error && error.message ? error.message : error));
      });
  }

  function viewThatFiles(kind) {
    var open = viewById(state.view);
    if (open && (open.files || []).indexOf(kind) !== -1) return open.id;
    return active.views.filter(function (view) {
      return (view.files || []).indexOf(kind) !== -1;
    })[0].id;
  }

  function startFiling(kind, medium) {
    if (window.DiyaGlSubmitHandoff.ACTIVITIES[kind].fromBook) fileFromBook(kind, medium);
    else openSubmitDialog(currentBookAndLines(), { kind: kind, medium: medium });
  }

  function kindsToFile(book) {
    var handoff = window.DiyaGlSubmitHandoff;
    return handoff && book ? handoff.activitiesFor(active, book, window.DiyaGlSubmitFilings.taken().kinds) : [];
  }

  // The filings of the open book, or an empty place for Submit's answer to fill.
  function renderSubmitSection() {
    var kinds = kindsToFile(state.book);
    var sample = isSample();
    var section =
      kinds.length || canRecordFilings()
        ? '<section class="book-submit" aria-labelledby="book-submit-heading">' +
          '<h3 id="book-submit-heading">' +
          FILING_WORDS.heading +
          "</h3>" +
          (sample && kinds.length ? "<p>" + SAMPLE_NOT_FILED + "</p>" : "") +
          (sample ? [] : kinds)
            .map(function (kind) {
              return (
                '<p><button type="button" class="btn" data-submit-kind="' +
                esc(kind) +
                '">File with DIY Accounting Submit: ' +
                esc(window.DiyaGlSubmitHandoff.ACTIVITIES[kind].label) +
                newTabWords(kind) +
                "</button></p>"
              );
            })
            .join("") +
          (canRecordFilings() ? '<p><button type="button" class="btn" id="book-record-filing">Mark as filed</button></p>' : "") +
          "</section>"
        : "";
    return '<div id="book-submit-place">' + section + "</div>";
  }

  function bindSubmitSection() {
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-submit-kind]"), function (button) {
      button.addEventListener("click", function () {
        startFiling(button.getAttribute("data-submit-kind"), "book-tab");
      });
    });
    var recordFiling = document.getElementById("book-record-filing");
    if (recordFiling) {
      recordFiling.addEventListener("click", function () {
        openRecordFilingDialog(null);
      });
    }
  }

  function renderBookView() {
    return (
      '<div class="book-view">' +
      "<h2>Filing and downloads</h2>" +
      renderStartKept(true) +
      '<section class="book-downloads" aria-labelledby="book-downloads-heading">' +
      '<h3 id="book-downloads-heading" tabindex="-1">Download</h3>' +
      (savesToSubmit() ? '<p class="book-downloads-lede">' + DOWNLOAD_ON_SUBMIT + "</p>" : "") +
      '<ul class="book-download-list">' +
      downloadsOffered()
        .map(function (download) {
          return (
            '<li><button type="button" class="btn" data-download="' +
            download.format +
            '">' +
            esc(download.label) +
            "</button>" +
            (state.donationAfter === download.format ? renderDonationLine() : "") +
            "</li>"
          );
        })
        .join("") +
      "</ul>" +
      "</section>" +
      renderSubmitSection() +
      '<section class="book-open" aria-labelledby="book-open-heading">' +
      '<h3 id="book-open-heading">Open another book</h3>' +
      renderStartChoices(4) +
      "</section>" +
      renderStartOffline() +
      "</div>"
    );
  }

  function bindBookView() {
    var current = currentBookAndLines();
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-download]"), function (button) {
      button.addEventListener("click", function () {
        var format = button.getAttribute("data-download");
        if (state.makingDownload && state.makingDownload.format === format) return;
        download(current, format);
      });
    });
    showDownloadProgress();
    showLeftOut();
    var saveButton = document.getElementById("save-to-submit");
    if (saveButton) {
      saveButton.addEventListener("click", function () {
        saveToSubmit({});
      });
    }
    bindSubmitSection();
    bindDonationLine();
    bindEmptyState();
    mountAccount();
  }

  // The book travels with the figures (submit-handoff.js): the id it is kept under in this
  // browser, the product, and the book as the JSON download writes it, deflated, which
  // encodeFragment leaves out when the link would grow past its cap.
  function withBookFields(built) {
    return bookDocument().then(function (document) {
      return window.DiyaGlSubmitHandoff.deflateToBase64Url(document).then(function (bookDeflated) {
        var travelling = Object.assign({}, built, { product: active.id, bookDeflated: bookDeflated });
        if (state.bookId) {
          travelling.bookId = state.bookId;
          window.DiyaGlAutosave.noteNamedOnSubmit(state.bookId);
        }
        return travelling;
      });
    });
  }

  // The live book as the JSON download writes it: { format, version, product, book, lines }.
  function bookDocument() {
    return buildSaveArtifactFor(currentBookAndLines(), "json").then(function (saved) {
      return JSON.parse(new TextDecoder().decode(saved.artifact.bytes));
    });
  }

  // A sample's figures are nobody's return, so the page offers no filing of it, and Submit refuses one.
  function isSample() {
    return (!!SNAPSHOT.source && SNAPSHOT.source.kind === "example") || !!state.book[window.DiyaGlSubmitHandoff.SAMPLE_FIELD];
  }

  var SAMPLE_NOT_FILED = "This is a sample, so it cannot be filed.";

  // A return at the standard rate would be wrong for a business on the Flat Rate Scheme, so a book
  // that states no percentage, or that gives one and does not say whether the business is on the
  // scheme, has no VAT return: the words that stand in its place, or null.
  function flatRateRefusal(book) {
    var scheme = flatRateSchemeOf(book);
    var isUnsaid = SNAPSHOT.context.engine.leavesSchemeUnsaid(book);
    if (!isUnsaid && (!scheme || scheme.stated)) return null;
    var details = active.views.filter(function (view) {
      return view.id === "business-details";
    })[0];
    var business = active.id === "ltd" ? "company" : "business";
    if (isUnsaid) {
      return (
        "Your records give a flat rate percentage and do not say whether this " +
        business +
        " uses the VAT Flat Rate Scheme. Say whether it does in " +
        details.label +
        " for its VAT returns."
      );
    }
    return (
      "This " +
      business +
      " uses the VAT Flat Rate Scheme, and its flat rate percentage is missing or is not one that HMRC sets. Enter the percentage in " +
      details.label +
      " for its VAT returns."
    );
  }

  // "File with DIY Accounting Submit": derives the figures from the live book here in the
  // browser, shows the period and what a VAT return comes to, and opens Submit's filing page with
  // the figures in the URL fragment. The book itself is never sent.
  // preset { kind, periodEnd, medium } names the filing. A VAT quarter's own button gives its
  // periodEnd, and the dialog then asks for no period; medium names the placement in the link's
  // utm_medium.
  function openSubmitDialog(current, preset) {
    var ui = window.DiyaGlFilingDialog;
    var handoff = window.DiyaGlSubmitHandoff;
    var kind = preset.kind;
    var config = window.DIYA_GL_CLOUD_CONFIG || {};
    var dialog = ui.open("submit-handoff", "File your " + handoff.ACTIVITIES[kind].label);
    var ANOTHER_PERIOD_END = "another";

    var periodSelect = null;
    var periodDate = null;
    if (!preset.periodEnd) {
      periodSelect = ui.field(dialog.box, kind === "itsa-annual" ? "Tax year" : "Period", "submit-handoff-period", "select");
      if (kind === "vat") {
        periodDate = ui.field(dialog.box, "Period end, such as 30 June 2025", "submit-handoff-period-date", "text");
        periodDate.parentNode.hidden = true;
      }
    }
    var summary = ui.add(dialog.box, "dl", "", { "id": "submit-handoff-summary", "class": "filing-summary", "aria-live": "polite" });
    var gapPlace = ui.add(dialog.box, "div", "", { id: "submit-handoff-gap" });
    var leftOutPlace = ui.add(dialog.box, "div", "");
    var message = ui.add(dialog.box, "p", "", { id: "submit-handoff-message", class: "filing-dialog-message", role: "status" });
    ui.add(dialog.box, "p", FILING_WORDS.figures);
    ui.submitNeeds(dialog.box, FILING_WORDS.needs, kind, SNAPSHOT.context.engine.SUBMIT_PRICE, config.submitOrigin);
    var pressed = ui.buttons(
      dialog.box,
      { id: "submit-handoff-cancel", text: "Cancel" },
      { id: "submit-handoff-go", text: FILING_WORDS.open },
    );
    var go = pressed.act;
    pressed.dismiss.addEventListener("click", dialog.close);

    var engineLoad = filingEngine();
    var built = null;
    // Each choice supersedes the one before; only the latest fills the summary.
    var choiceCount = 0;

    function fail(error) {
      message.textContent = error && error.message ? error.message : String(error);
    }

    function showFigures(ready, engine) {
      // An Income Tax choice states its whole period, and a VAT one its end alone.
      if (kind === "vat") {
        ui.add(summary, "dt", "Period");
        ui.add(summary, "dd", handoff.periodInWords(ready.period.periodStart, ready.period.periodEnd));
        var words = engine.vatReturnBox("box5");
        var term = ui.add(summary, "dt", "", { class: "filing-summary-box" });
        ui.add(term, "span", String(words.box), { class: "box-chip" });
        term.append(" " + words.label);
        ui.add(summary, "dd", engine.formatVatBox("box5", ready.box5));
      }
      if (kind === "vat") leftOutPlace.innerHTML = window.DiyaGlVatGaps.leftOutHtml(ready.vat, { date: fmtDate, money: fmtMoney });
      message.textContent = ready.notice ? ready.notice + FILING_WORDS.check : "";
      go.textContent = ready.notice ? FILING_WORDS.openChecked : FILING_WORDS.open;
    }

    function showReady(ready, engine) {
      built = ready;
      showFigures(ready, engine);
      go.disabled = false;
    }

    // The figures wait for the answer, and the button to Submit with them.
    function askAboutGap(ready, engine) {
      window.DiyaGlVatGaps.mount(
        gapPlace,
        Object.assign(questionAbout(current, ready.vat), {
          id: "submit-handoff-ask",
          answered: function (answer) {
            gapPlace.replaceChildren();
            ui.add(gapPlace, "p", answer.said, { id: "submit-handoff-said" });
            ui.add(gapPlace, "button", "Change that answer", { type: "button", class: "btn" }).addEventListener("click", function () {
              clearFigures();
              askAboutGap(ready, engine);
              gapPlace.querySelector(".vat-gap-question").focus();
            });
            showReady(handoff.withAnswer(ready, answer), engine);
            go.setAttribute("aria-describedby", "submit-handoff-said");
            go.focus();
          },
        }),
      );
    }

    function clearFigures() {
      built = null;
      go.disabled = true;
      go.textContent = FILING_WORDS.open;
      go.removeAttribute("aria-describedby");
      summary.replaceChildren();
      gapPlace.replaceChildren();
      leftOutPlace.replaceChildren();
      message.textContent = "";
    }

    function choose(choice) {
      var mine = ++choiceCount;
      clearFigures();
      if (!choice) return;
      engineLoad
        .then(function (loaded) {
          return handoff
            .buildHandoff(
              loaded.engine,
              kind,
              current.book,
              current.lines,
              choice,
              {
                sourceFileName: loadedSourceName || (active && active.title ? active.title + " book" : "DIYA-GL book"),
                packageVersion: loaded.engine.PROVENANCE_DATA.engineVersion,
              },
              loaded.resources,
            )
            .then(function (ready) {
              if (mine !== choiceCount) return;
              if (ready.notCovered && handoff.hasUnanswered(ready.notCovered)) askAboutGap(ready, loaded.engine);
              else showReady(ready, loaded.engine);
            });
        })
        .catch(function (error) {
          if (mine === choiceCount) fail(error);
        });
    }

    function choosePeriod() {
      var another = periodSelect.value === ANOTHER_PERIOD_END;
      if (periodDate) periodDate.parentNode.hidden = !another;
      choose(another ? parseEntryDate(periodDate.value, SNAPSHOT.period) : periodSelect.value);
    }

    go.addEventListener("click", function () {
      go.disabled = true;
      withBookFields(built)
        .then(function (travelling) {
          var url = handoff.submitUrl(config.submitOrigin, kind, handoff.encodeFragment(travelling), {
            medium: preset.medium,
            campaign: active.id,
          });
          window.open(url, "_blank", "noopener");
          dialog.close();
        })
        .catch(fail);
    });

    var refusal = kind === "vat" ? flatRateRefusal(current.book) : null;
    if (refusal) {
      message.textContent = refusal;
      go.remove();
      if (periodSelect) periodSelect.parentNode.remove();
      if (periodDate) periodDate.parentNode.remove();
      pressed.dismiss.focus();
      return;
    }
    if (preset.periodEnd) {
      go.disabled = true;
      pressed.dismiss.focus();
      choose(preset.periodEnd);
      return;
    }
    go.disabled = true;
    periodSelect.addEventListener("change", choosePeriod);
    if (periodDate) periodDate.addEventListener("input", choosePeriod);
    periodSelect.focus();
    engineLoad
      .then(function (loaded) {
        var quarters = kind === "vat" && active.vatQuarterEnds ? active.vatQuarterEnds(SNAPSHOT) : Promise.resolve(null);
        return quarters.then(function (vatQuarters) {
          return handoff.periodChoices(loaded.engine, kind, current.book, current.lines, loaded.resources, vatQuarters);
        });
      })
      .then(function (choices) {
        (choices || []).forEach(function (choice) {
          ui.add(periodSelect, "option", choice.label, { value: choice.value });
        });
        // A VAT return can be for a period end the book's quarters do not list.
        if (kind === "vat") ui.add(periodSelect, "option", "Another period end", { value: ANOTHER_PERIOD_END });
        choosePeriod();
      })
      .catch(fail);
  }

  // ============================== recording a filing ==============================
  // A filing reaches the book two ways: Submit's receipt page links back with the filing in
  // "#filing=..." (filing-link.js), and "Mark as filed" records one from its form. Both show the
  // filing and record it through the engine's recordFiling only when the customer confirms; a
  // VAT filing first shows each box that differs from the boxes the book derives.

  var filingLinkOffered = false;

  function canRecordFilings() {
    return !!(active && active.id === "ltd" && window.DiyaGlFilingLink);
  }

  function clearFilingFragmentFromUrl() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (!params.has(window.DiyaGlFilingLink.FRAGMENT_KEY)) return;
    params.delete(window.DiyaGlFilingLink.FRAGMENT_KEY);
    var rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + (rest ? "#" + rest : ""));
  }

  // Once a book is open: a filing in the link is shown for the customer to record or decline.
  function offerFilingFromLink() {
    if (filingLinkOffered || !canRecordFilings() || !currentBookAndLines()) return;
    var data = window.DiyaGlFilingLink.fragmentData(window.location.hash);
    if (data === null) data = window.DiyaGlFilingLink.keptFiling(state.bookId);
    if (data === null) return;
    filingLinkOffered = true;
    clearFilingFragmentFromUrl();
    window.DiyaGlFilingLink.forgetKeptFiling();
    var filing;
    try {
      filing = window.DiyaGlFilingLink.decodeFiling(data);
    } catch (error) {
      showToast((error && error.message ? error.message : String(error)) + " Nothing was recorded.");
      return;
    }
    openRecordFilingDialog(filing);
  }

  function filingEngine() {
    return Promise.all([import("./engine/diya-gl-engine.js"), import("./bundle-resources.js")]).then(function (modules) {
      return { engine: modules[0], resources: modules[1].browserResourceLoader() };
    });
  }

  // fromLink is the filing a link carried, shown for the customer to accept or decline; without
  // it the dialog marks a return as filed, and starts with the figures of the quarter that ends
  // on periodEnd, or of the first quarter not marked yet.
  function openRecordFilingDialog(fromLink, periodEnd) {
    var opener = periodEnd ? '[data-mark-filed-period-end="' + periodEnd + '"]' : fromLink ? null : "#book-record-filing";

    // A recorded filing draws the view again, and a dialog from a link had no control that opened
    // it. The focus then goes to the button as it is drawn now, or to the menu of the open view.
    function returnFocus() {
      if (document.activeElement && document.activeElement !== document.body) return;
      var control = (opener && els.viewRoot.querySelector(opener)) || els.sheetTabs.querySelector(".is-current");
      if (control) control.focus();
    }

    var ui = window.DiyaGlFilingDialog;
    var link = window.DiyaGlFilingLink;
    var handoff = window.DiyaGlSubmitHandoff;
    var vatBoxes = SNAPSHOT.context.engine;
    var dialog = ui.open("record-filing", fromLink ? "Record this filing in your records" : "Mark as filed", returnFocus);
    var box = dialog.box;
    ui.add(
      box,
      "p",
      "Recording a filing in your DIYA-GL book locks the entries it covers, so the figures filed stay the figures your records hold. A correction is then a reversal dated in a period still open.",
    );

    function addBoxLabel(parent, name) {
      var words = vatBoxes.vatReturnBox(name);
      ui.add(parent, "span", String(words.box), { class: "box-chip" });
      parent.append(" " + words.label);
    }

    var fields = {};
    function field(label, name, type) {
      fields[name] = ui.field(box, label, "record-filing-" + name, type);
      return fields[name];
    }

    var ANOTHER_PERIOD = "another";
    var boxInputs = {};
    var quarterCount = 0;

    // The boxes the records give for the quarter chosen, to check against the return as filed.
    function fillQuarter() {
      var chosen = fields.quarter.value;
      var mine = ++quarterCount;
      message.textContent = "";
      link.VAT_BOXES.forEach(function (name) {
        boxInputs[name].value = "";
      });
      fields["period-start"].value = "";
      fields["period-end"].value = "";
      if (!chosen || chosen === ANOTHER_PERIOD) return;
      filingEngine()
        .then(function (loaded) {
          return loaded.engine.deriveVatReturn(state.book, state.lines, { periodEnd: chosen, resources: loaded.resources });
        })
        .then(function (vat) {
          if (mine !== quarterCount) return;
          message.textContent = lacksDays(vat) ? window.DiyaGlVatGaps.statement(vat) : "";
          fields["period-start"].value = handoff.dateInWords(vat.periodStart);
          fields["period-end"].value = handoff.dateInWords(vat.periodEnd);
          link.VAT_BOXES.forEach(function (name) {
            boxInputs[name].value = vat.boxes[name].toFixed(vatBoxes.vatReturnBox(name).wholePounds ? 0 : 2);
          });
        })
        .catch(function (error) {
          if (mine === quarterCount) message.textContent = flatRateRefusal(state.book) || error.message;
        });
    }

    // A VAT return has a quarter and nine boxes; the accounts and the Company Tax Return run for
    // the book's own period.
    function showKind() {
      var isVat = fields.kind.value === "vat";
      fields.quarter.parentNode.hidden = !isVat;
      link.VAT_BOXES.forEach(function (name) {
        boxInputs[name].parentNode.hidden = !isVat;
      });
      if (isVat) {
        fillQuarter();
        return;
      }
      quarterCount += 1;
      message.textContent = "";
      fields["period-start"].value = handoff.dateInWords(SNAPSHOT.period.start);
      fields["period-end"].value = handoff.dateInWords(SNAPSHOT.period.end);
    }

    function offerQuarters() {
      var marked = SNAPSHOT.context.engine.filingsOf(state.book).filter(function (filing) {
        return filing.kind === "vat";
      });
      return active.vatQuarterEnds(SNAPSHOT).then(function (quarters) {
        quarters.forEach(function (quarter) {
          ui.add(fields.quarter, "option", "Quarter " + quarter.quarter + ", to " + handoff.dateInWords(quarter.periodEnd), {
            value: quarter.periodEnd,
          });
        });
        ui.add(fields.quarter, "option", "Another period", { value: ANOTHER_PERIOD });
        var open = quarters.filter(function (quarter) {
          return !marked.some(function (filing) {
            return filing.periodEnd === quarter.periodEnd;
          });
        })[0];
        fields.quarter.value = periodEnd || (open ? open.periodEnd : ANOTHER_PERIOD);
        if (fields.kind.value === "vat") fillQuarter();
      });
    }

    if (fromLink) {
      var summary = ui.add(box, "dl", "", { id: "record-filing-summary", class: "filing-summary" });
      var shown = [
        ["Filing", link.KINDS[fromLink.kind]],
        ["Period", handoff.periodInWords(fromLink.periodStart, fromLink.periodEnd)],
        ["Filed", handoff.dateInWords(fromLink.filedDate)],
      ];
      if (fromLink.reference) shown.push(["Reference", fromLink.reference]);
      Object.keys(fromLink.figures || {}).forEach(function (name) {
        if (fromLink.kind !== "vat") shown.push([name, fmtMoney(fromLink.figures[name])]);
      });
      shown.forEach(function (pair) {
        ui.add(summary, "dt", pair[0]);
        ui.add(summary, "dd", pair[1]);
      });
      if (fromLink.kind === "vat" && fromLink.figures) {
        link.VAT_BOXES.forEach(function (name) {
          addBoxLabel(ui.add(summary, "dt", "", { class: "filing-summary-box" }), name);
          ui.add(summary, "dd", vatBoxes.formatVatBox(name, fromLink.figures[name]));
        });
      }
    } else {
      var filesVat = state.book.entityInformation["diya-gl:vatRegistered"] === true;
      field("Filing", "kind", "select");
      Object.keys(link.KINDS).forEach(function (value) {
        if (value !== "vat" || filesVat) ui.add(fields.kind, "option", link.KINDS[value], { value: value });
      });
      field("VAT period", "quarter", "select");
      field("Period start", "period-start", "text");
      field("Period end", "period-end", "text");
      field("Filed on, such as 1 August 2025", "filed-date", "text");
      field("Reference (optional)", "reference", "text");
      link.VAT_BOXES.forEach(function (name) {
        var input = field("", name, "decimal");
        addBoxLabel(input.previousSibling, name);
        input.previousSibling.className = "filing-box-label";
        boxInputs[name] = input;
      });
    }

    var differences = ui.add(box, "div", "", { id: "record-filing-differences", role: "status" });
    var message = ui.add(box, "p", "", { id: "record-filing-message", class: "filing-dialog-message", role: "alert" });
    var pressed = ui.buttons(
      box,
      { id: "record-filing-decline", text: fromLink ? "Not now" : "Cancel" },
      { id: "record-filing-accept", text: fromLink ? "Record it" : "Mark as filed" },
    );
    var accept = pressed.act;
    pressed.dismiss.addEventListener("click", function () {
      dialog.close();
      if (fromLink) showToast("Nothing was recorded. The filing stays out of your records.");
    });

    function dateTyped(name, label) {
      var typed = fields[name].value.trim();
      var date = parseEntryDate(typed, SNAPSHOT.period);
      if (date) return date;
      fields[name].focus();
      throw new Error((typed ? "\u201c" + typed + "\u201d is not a date. " : "") + "Type the " + label + " as 30 June 2025.");
    }

    function filingFromForm() {
      var filing = {
        kind: fields.kind.value,
        periodStart: dateTyped("period-start", "period start"),
        periodEnd: dateTyped("period-end", "period end"),
        filedDate: dateTyped("filed-date", "date it was filed"),
      };
      if (filing.periodEnd < filing.periodStart) throw new Error("The period ends before it starts.");
      if (filing.filedDate < filing.periodEnd) throw new Error("A return is filed after its period ends.");
      var reference = fields.reference.value.trim();
      if (reference) filing.reference = reference;
      if (filing.kind === "vat") {
        filing.figures = {};
        link.VAT_BOXES.forEach(function (name) {
          filing.figures[name] = parseAmount(boxInputs[name].value);
        });
        var missing = link.VAT_BOXES.filter(function (name) {
          return filing.figures[name] === null;
        });
        if (missing.length > 0) {
          boxInputs[missing[0]].focus();
          throw new Error("Enter all nine boxes of the VAT return.");
        }
      }
      return filing;
    }

    function showDifferences(filing) {
      differences.textContent = "";
      return filingEngine()
        .then(function (loaded) {
          return link.differencesFromBook(loaded.engine, state.book, state.lines, filing, loaded.resources);
        })
        .then(function (compared) {
          if (!compared) return;
          if (compared.error) {
            ui.add(differences, "p", "Your records give no VAT return for this period: " + compared.error);
            return;
          }
          if (compared.differences.length === 0) {
            ui.add(differences, "p", "Each box matches the VAT return your records give for this period.");
            return;
          }
          ui.add(differences, "p", "These boxes differ from the VAT return your records give for this period:");
          var list = ui.add(differences, "ul", "", { id: "record-filing-difference-list" });
          compared.differences.forEach(function (difference) {
            var item = ui.add(list, "li", "", { "data-box": difference.box });
            addBoxLabel(item, difference.box);
            item.append(
              ": filed " +
                vatBoxes.formatVatBox(difference.box, difference.filed) +
                ", your records give " +
                vatBoxes.formatVatBox(difference.box, difference.derived),
            );
          });
        });
    }

    accept.addEventListener("click", function () {
      message.textContent = "";
      var filing;
      try {
        filing = fromLink || filingFromForm();
      } catch (error) {
        message.textContent = error.message;
        return;
      }
      accept.disabled = true;
      filingEngine()
        .then(function (loaded) {
          var recorded = loaded.engine.recordFiling(state.book, state.lines, filing);
          dialog.close();
          var period = handoff.periodInWords(filing.periodStart, filing.periodEnd);
          return commitBook(
            recorded,
            "record the " + link.KINDS[filing.kind] + " for " + period,
            "Recorded the " + link.KINDS[filing.kind] + " for " + period + " in your records.",
          ).then(returnFocus);
        })
        .catch(function (error) {
          message.textContent = error && error.message ? error.message : String(error);
          accept.disabled = false;
        });
    });

    if (fromLink) {
      showDifferences(fromLink);
      accept.focus();
      return;
    }
    fields.kind.addEventListener("change", showKind);
    fields.quarter.addEventListener("change", fillQuarter);
    showKind();
    fields[periodEnd ? "filed-date" : "kind"].focus();
    offerQuarters().catch(function (error) {
      message.textContent = error.message;
    });
  }

  // The filing buttons of a view. For a "File this VAT return" link a book that can file VAT opens
  // the filing dialog with that quarter's period end; any other book follows the link to Submit.
  function onFilingClick(event) {
    var file = event.target.closest ? event.target.closest("[data-file-kind]") : null;
    if (file) startFiling(file.getAttribute("data-file-kind"), "book-" + state.view);
    var mark = event.target.closest ? event.target.closest("[data-mark-filed-period-end]") : null;
    if (mark) openRecordFilingDialog(null, mark.getAttribute("data-mark-filed-period-end"));
    var link = event.target.closest ? event.target.closest("[data-submit-vat-period-end]") : null;
    if (!link) return;
    var current = currentBookAndLines();
    if (!current || kindsToFile(current.book).indexOf("vat") === -1) return;
    event.preventDefault();
    openSubmitDialog(current, { kind: "vat", periodEnd: link.getAttribute("data-submit-vat-period-end"), medium: "book-vat" });
  }

  function saveFormatLabel(format) {
    if (format === "diya-gl-zip") return "the diya-gl zip";
    if (format === "json") return "the diya-gl JSON";
    if (format === "package") return "the spreadsheet package";
    return "the download";
  }

  // save.js wraps writeDiyaGlZip/writeBookJson -- the same functions
  // export.js writes through -- behind the engine bundle, then turns the
  // bytes into a download. Dynamic import keeps this a plain script: no
  // engine code loads until a save is actually asked for. Both formats need
  // R, already sitting on the live snapshot.
  // The diya-gl zip's fourth file: the same book checks and warnings
  // export.js's --file mode writes as bookchecks.json and the MCP report
  // tool returns alongside R, run over this page's own live book and lines
  // with the tax data the load already resolved (SNAPSHOT.context.taxData --
  // the same field edits.js's own bookChecks() reads for the Checks
  // tab). Round-tripped through bookChecksJson's own sort and stringify, so
  // the bytes writeDiyaGlZip's JSON.stringify produces for bookchecks.json
  // match a CLI export's byte for byte.
  function buildBookChecksForZip(engine, book, lines) {
    var taxData = (SNAPSHOT.context && SNAPSHOT.context.taxData) || null;
    // results: the calculated accounts, the same field edits.js's own
    // bookChecks() passes so a product warning that reads R (Ltd's
    // dividend-within-distributable-profits) sees the live book's own
    // figures rather than always reporting "not known without the
    // calculated accounts".
    var checkResults = engine.runBookChecks({ book: book, lines: lines, taxData: taxData, results: SNAPSHOT.results }).results;
    return JSON.parse(engine.bookChecksJson(checkResults));
  }

  // The artifact alone, with no download side effect -- window.DiyaGlPage's
  // buildArtifact() calls this so cloud.js can put the same bytes a download
  // would write into a PUT body instead.
  function buildSaveArtifactFor(current, format) {
    return Promise.all([import("./save.js"), format === "diya-gl-zip" ? import("./engine/diya-gl-engine.js") : Promise.resolve(null)]).then(
      function (modules) {
        var saveModule = modules[0];
        var engine = modules[1];
        var extras;
        if (format === "diya-gl-zip") {
          extras = { report: SNAPSHOT.report, bookchecks: buildBookChecksForZip(engine, current.book, current.lines) };
        } else if (format === "json") {
          extras = { report: SNAPSHOT.report };
        }
        return saveModule.buildSaveArtifact(current.book, current.lines, format, extras).then(function (artifact) {
          return { saveModule: saveModule, artifact: artifact };
        });
      },
    );
  }

  // The button of the download being made says so, counts the seconds and takes no press until it
  // ends. It keeps the focus, so it is marked off and not disabled.
  var downloadClock = null;

  function showDownloadProgress() {
    var making = state.makingDownload;
    Array.prototype.forEach.call(els.viewRoot.querySelectorAll("[data-download]"), function (button) {
      var format = button.getAttribute("data-download");
      if (!making || making.format !== format) {
        button.removeAttribute("aria-disabled");
        button.textContent = DOWNLOADS.filter(function (each) {
          return each.format === format;
        })[0].label;
        return;
      }
      button.setAttribute("aria-disabled", "true");
      var clock = document.createElement("span");
      clock.className = "download-clock";
      clock.setAttribute("aria-hidden", "true");
      clock.textContent = " " + Math.round((Date.now() - making.startedAt) / 1000) + "s";
      button.replaceChildren("Making " + saveFormatLabel(format) + "\u2026", clock);
    });
  }

  function setMakingDownload(format) {
    window.clearInterval(downloadClock);
    state.makingDownload = format ? { format: format, startedAt: Date.now() } : null;
    if (format) downloadClock = window.setInterval(showDownloadProgress, 1000);
    showDownloadProgress();
  }

  // The lines that the spreadsheet package last made of this book does not hold, under its button
  // on the Book tab or in a quick entry.
  function showLeftOut() {
    var shown = document.getElementById("workbook-left-out");
    if (shown) shown.remove();
    var button = document.querySelector('[data-download="package"], [data-summary-download="package"]');
    var left = state.workbookLeftOut;
    if (!button || !left || !left.html || left.bookId !== state.bookId) return null;
    var place = document.createElement("div");
    place.id = "workbook-left-out";
    place.tabIndex = -1;
    place.innerHTML = left.html;
    button.insertAdjacentElement("afterend", place);
    return place;
  }

  function noteLeftOut(built, current, bookId) {
    var lines = built.artifact.leftOut;
    var html = lines ? built.saveModule.leftOutHtml(lines, current.book, { date: fmtDate, money: fmtMoney }) : "";
    state.workbookLeftOut = { bookId: bookId, html: html };
    showLeftOut();
    if (!lines) return null;
    return {
      message: "Saved " + built.artifact.filename + ". " + built.saveModule.leftOutInWords(lines),
      label: lines.length === 1 ? "See it" : "See them",
      onClick: function () {
        goToDownloads();
        var place = showLeftOut();
        if (place) place.focus();
      },
    };
  }

  // notice { message, label, onClick } takes the place of the "Saved ..." toast.
  function runSave(current, format, notice) {
    var bookId = state.bookId;
    showToast("Generating " + saveFormatLabel(format) + "...");
    setMakingDownload(format);
    buildSaveArtifactFor(current, format)
      .then(function (built) {
        built.saveModule.downloadArtifact(built.artifact);
        if (bookId) window.DiyaGlAutosave.noteDownload(bookId, current, format);
        setMakingDownload(null);
        sendBookSavedEvent(active.id, format);
        if (format === "package") notice = noteLeftOut(built, current, bookId) || notice;
        if (notice) showToast(notice.message, notice);
        else showToast("Saved " + built.artifact.filename + ".");
        offerDonationAfter(format);
      })
      .catch(function (error) {
        setMakingDownload(null);
        showToast("Could not generate the download: " + (error && error.message ? error.message : error));
      });
  }

  var toastTimer = null;
  // A plain message auto-dismisses after four seconds, as always. One
  // carrying an action (the drop-onto-a-loaded-book refusal) stays until
  // the reader clicks it, or the next showToast call replaces it.
  // The toast can land on the box the reader is in, which then moves to the middle of the screen.
  function keepFocusClearOfToast() {
    var box = document.activeElement;
    if (!box || !els.viewRoot.contains(box)) return;
    var at = box.getBoundingClientRect();
    var toast = els.toast.getBoundingClientRect();
    var isCovered = at.bottom > toast.top && at.top < toast.bottom && at.right > toast.left && at.left < toast.right;
    if (isCovered) box.scrollIntoView({ block: "center" });
  }

  function showToast(message, action) {
    els.toast.innerHTML = "";
    var text = document.createElement("span");
    text.textContent = message;
    els.toast.appendChild(text);
    if (action) {
      var actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "toast-action-btn";
      actionBtn.textContent = action.label;
      // #toast is pointer-events:none so a plain message never blocks a
      // click on the page underneath it; this button opts back in so the
      // one toast that carries a control stays clickable.
      actionBtn.style.cssText =
        "margin-left:0.75rem;border:1px solid currentColor;background:none;color:inherit;" +
        "padding:0.2rem 0.6rem;border-radius:var(--radius);cursor:pointer;font:inherit;pointer-events:auto;";
      actionBtn.addEventListener("click", function () {
        window.clearTimeout(toastTimer);
        els.toast.classList.remove("is-visible");
        action.onClick();
      });
      els.toast.appendChild(actionBtn);
    }
    els.toast.classList.add("is-visible");
    keepFocusClearOfToast();
    window.clearTimeout(toastTimer);
    if (!action) {
      toastTimer = window.setTimeout(function () {
        els.toast.classList.remove("is-visible");
      }, 5000);
    }
  }

  // ============================== the donation line ==============================

  // One line, after the first download of a session, under the button that
  // was pressed. Nothing asks on arrival, nor under Submit's /accounting/. The link comes from
  // donate-config.js, generated per environment by
  // scripts/build-donate-page.mjs from the donate-links.toml donate.html's
  // own £12 button reads, so ci never carries a live Payment Link.
  if (!window.DIYA_GL_DONATE_LINK) {
    throw new Error("shell.js: window.DIYA_GL_DONATE_LINK is not set -- run node scripts/build-donate-page.mjs before serving this page.");
  }
  var DONATE_STRIPE_LINK = window.DIYA_GL_DONATE_LINK;
  var DONATE_PAGE_LINK = "https://spreadsheets.diyaccounting.co.uk/donate.html";

  function offerDonationAfter(format) {
    if (state.donationAfter || mode.embedded) return;
    state.donationAfter = format;
    sendDonationPromptEvent("save", "shown");
    if (state.loaded && state.view === "book") render();
  }

  function renderDonationLine() {
    return (
      '<p class="donation-line" id="donation-line">If DIYA-GL saves you time, please consider a donation. ' +
      '<a class="btn btn-primary" id="donation-line-donate" href="' +
      esc(DONATE_STRIPE_LINK) +
      '" target="_blank" rel="noopener">Donate £12</a> ' +
      '<a class="donation-line-other" href="' +
      esc(DONATE_PAGE_LINK) +
      '" target="_blank" rel="noopener">Other ways to give</a></p>'
    );
  }

  function bindDonationLine() {
    var donate = document.getElementById("donation-line-donate");
    if (donate) {
      donate.addEventListener("click", function () {
        sendDonationPromptEvent("save", "followed");
      });
    }
  }
  // ============================== the public surface ==============================

  // What a manifest's views render and bind through. One frozen object,
  // built once, so a snapshot derivation and a render share one rkFor.
  var helpers = Object.freeze({
    rk: rk,
    rk2: rk2,
    rkFor: rkFor,
    cellKey: cellKey,
    sectionKey: sectionKey,
    fmtMoney: fmtMoney,
    fmtCell: fmtCell,
    wholePoundsNote: wholePoundsNote,
    fmtDate: fmtDate,
    showStoredFormWhileEditing: showStoredFormWhileEditing,
    fmtWhole: fmtWhole,
    fmtBoxMoney: fmtBoxMoney,
    fmtBoxWhole: fmtBoxWhole,
    fmtRate: fmtRate,
    fmtPence: fmtPence,
    esc: esc,
    commit: commit,
    commitBook: commitBook,
    setLines: setLines,
    showToast: showToast,
    render: render,
    viewState: viewState,
    showsCards: showsCards,
    form: form,
    field: field,
    readOnlyField: readOnlyField,
    basisOfAccountingText: basisOfAccountingText,
    basisOfAccountingHint: basisOfAccountingHint,
    flatRateFields: flatRateFields,
    kvRows: kvRows,
    lineHome: lineHome,
    goToLine: goToLine,
    goToView: goToView,
    viewLabel: viewLabel,
    sectionRows: sectionRows,
    bindBookFields: bindBookFields,
    looksUpCompanies: function () {
      return looksUpCompanies(active);
    },
  });

  // cloud.js's own narrow window into the page: the same artifact bytes a
  // download would write, with no download side effect; the live book and
  // lines; loading a file the same way the picker and drop zone do; which
  // product is mounted; whether this session has changed the book; and the
  // one guarded sender every other GA4 event on this page already goes
  // through.
  function buildArtifact(format) {
    var current = currentBookAndLines();
    if (!current)
      return Promise.reject(
        new Error("Save generates the workbook client-side once a workbook's book and lines are loaded into the page."),
      );
    return buildSaveArtifactFor(current, format).then(function (built) {
      return built.artifact;
    });
  }

  function productId() {
    return active ? active.id : null;
  }

  // What the page answers to from outside itself. setLines is the way a
  // caller that is not the entries grid changes the book; undo is the same
  // stack the topbar button and Ctrl+Z pop; mount and loadManifest are how
  // another product's views reach this page.
  window.DiyaGlPage = {
    setLines: setLines,
    undo: undoLastEdit,
    redo: redoLastUndo,
    mount: mount,
    loadManifest: loadManifest,
    helpers: helpers,
    buildArtifact: buildArtifact,
    currentBook: currentBookAndLines,
    loadFile: loadFromAnySource,
    productId: productId,
    isEdited: isEdited,
    trackEvent: trackEvent,
    formatSavedAt: formatSavedAt,
    deleteSavedBook: deleteSavedBook,
    openSavedBook: openSavedBook,
    continueAsBook: continueAsBook,
    renderSaveStatus: renderSaveStatus,
    showAccount: showAccount,
    productTitle: productTitle,
    get manifest() {
      return active;
    },
    get bookId() {
      return state.bookId;
    },
  };
})();
