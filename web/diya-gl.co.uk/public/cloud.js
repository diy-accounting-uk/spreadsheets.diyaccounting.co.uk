// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// diya-gl/cloud.js
//
// "Save to my account" for the DIYA-GL pages under DIY Accounting Submit's
// /accounting/: a book stays a browser-only file until a reader chooses to put
// it in their account, held behind the four /api/v1/books routes. This
// script never merges with a conflicting account copy and never overwrites
// one without asking -- a clash always shows a card with the choice.
//
// The sign-in is Submit's own: its tokens in localStorage, renewed by its
// ensureSession(), its sign-in page, its sign-out in the header. On
// diya-gl.co.uk there is no account and no sign-in: isEnabled() is false.
//
// The account shows in one place: the "Where this book is kept" section of
// the Book tab and of the start page. shell.js renders an empty slot there
// and hands it to mountAccount(); this file fills it. Saving to an account
// needs Resident Pro: a signed-in reader without it sees the books the
// account already holds, with Open, and a link to Submit's bundles page.
//
// shell.js calls into the functions this file publishes on
// window.DiyaGlCloud; nothing here calls back into shell.js except
// through the narrow surface window.DiyaGlPage exposes (currentBook,
// loadFile, productId, isEdited, trackEvent, buildArtifact). This file
// imports nothing else and dispatches no custom events of its own.
(function () {
  "use strict";

  // The account shows only under Submit's /accounting/ (mode.js).
  function isEnabled() {
    return !!(window.DiyaGlMode && window.DiyaGlMode.embedded);
  }

  // ============================== storage ==============================
  // Every key this file writes carries this prefix.
  var STORAGE_PREFIX = "diya-gl.cloud.";

  function storageKey(name) {
    return STORAGE_PREFIX + name;
  }

  function readStorage(name) {
    try {
      return window.sessionStorage.getItem(storageKey(name));
    } catch (e) {
      return null;
    }
  }

  function writeStorage(name, value) {
    try {
      window.sessionStorage.setItem(storageKey(name), value);
    } catch (e) {
      /* private browsing or storage disabled: a later state check just fails closed */
    }
  }

  function removeStorage(name) {
    try {
      window.sessionStorage.removeItem(storageKey(name));
    } catch (e) {
      /* nothing to remove if storage never accepted the write */
    }
  }

  // ============================== events ==============================
  // diya-gl-events.js's builders and shell.js's own trackEvent both exist by
  // the time any of these fire -- the former loads before this script, the
  // latter is the last line of shell.js's own eval, which finishes before
  // DOMContentLoaded, which is what calls mount().
  function sendCloudEvent(event) {
    if (window.DiyaGlPage && typeof window.DiyaGlPage.trackEvent === "function") {
      window.DiyaGlPage.trackEvent(event.name, event.params);
    }
  }

  function sendCloudOpenEvent(source) {
    if (typeof window.buildCloudOpenEvent !== "function") return;
    sendCloudEvent(window.buildCloudOpenEvent(source));
  }

  // The tab's cloud link for the currently loaded book (C6): never written
  // into book.toml, so a save never changes the book's own bytes.
  function getLink() {
    var raw = readStorage("link");
    return raw ? JSON.parse(raw) : null;
  }

  // What the page has open: its own id for the book, or, for an unchanged example, which has none,
  // the product, name and period.
  function openBookKey() {
    var page = window.DiyaGlPage;
    if (page.bookId) return page.bookId;
    var book = page.currentBook().book;
    var info = book.documentInfo || {};
    return [page.productId(), bookTitle(book), isoDate(info.periodCoveredStart), isoDate(info.periodCoveredEnd)].join("|");
  }

  // pageBook is the openBookKey() of the book the link was made for.
  function setLink(link, pageBook) {
    writeStorage("link", JSON.stringify(Object.assign({ pageBook: pageBook }, link)));
  }

  // The link, unless it was made for another book this tab had open before: a save through that
  // one would write this book over the other's account copy.
  function linkForOpenBook() {
    var link = getLink();
    if (link && link.pageBook && link.pageBook !== openBookKey()) return null;
    return link;
  }

  function clearLink() {
    removeStorage("link");
  }

  // ============================== Submit's session and the API wrapper ==============================

  // Journey 3.3 step 4: a failed refresh, or a second 401, ends the local
  // session -- never a merge, never a silent retry beyond the one the
  // journey allows.
  function CloudSignedOutError() {
    this.message = "Your session ended. Sign in again.";
  }
  CloudSignedOutError.prototype = Object.create(Error.prototype);

  // Submit keeps its id token in localStorage under cognitoIdToken, and its ensureSession()
  // renews it there.
  function getSession() {
    var idToken = null;
    try {
      idToken = window.localStorage.getItem("cognitoIdToken");
    } catch (e) {
      /* storage unavailable: no one is signed in */
    }
    return idToken ? { idToken: idToken } : null;
  }

  // Resolves the live session, or null when Submit cannot give one. force renews the token even
  // when it has not expired, after a refusal.
  function liveSession(force) {
    return window.DiyaGlMode.ensureSession({ force: force }).then(function (accessToken) {
      return accessToken ? getSession() : null;
    });
  }

  // page-chrome.js's signInHref returns to this address, whose ?open= names the open book.
  function signIn() {
    window.location.assign(window.signInHref("/auth/login.html"));
  }

  function fetchWithToken(path, options, idToken) {
    var config = window.DIYA_GL_CLOUD_CONFIG;
    var headers = Object.assign({}, options.headers, { Authorization: "Bearer " + idToken });
    return fetch(config.apiBase + path, Object.assign({}, options, { headers: headers })).catch(function (error) {
      error.reachFailure = true;
      throw error;
    });
  }

  // Every books-API call goes through this: a live token first, then one
  // renewal and one retry on a 401. Any other status
  // (400/403/404/409/412/413/422/500) is returned as-is for the caller to
  // read the error body from -- only an auth failure ends the session.
  function apiFetch(path, options) {
    var opts = options || {};
    function send(force) {
      return liveSession(force).then(function (session) {
        if (!session) throw new CloudSignedOutError();
        return fetchWithToken(path, opts, session.idToken);
      });
    }
    return send(false).then(function (response) {
      if (response.status !== 401) return response;
      return send(true).then(function (retried) {
        if (retried.status === 401) throw new CloudSignedOutError();
        return retried;
      });
    });
  }

  function parseJsonBody(response) {
    return response.json().catch(function () {
      return {};
    });
  }

  function apiError(status, body) {
    var error = new Error((body && body.message) || "Request failed");
    error.status = status;
    error.code = body && body.code;
    return error;
  }

  // Section 5's error table, for whichever call hit it -- 409/412 (the
  // conflict journeys) and the sign-out path are handled by their own
  // callers before this is ever reached.
  function messageForApiError(error) {
    if (error.status === 400 && (error.code === "invalid-book-id" || error.code === "invalid-request")) {
      return "That book could not be saved: " + error.message + ".";
    }
    if (error.status === 403 && error.code === "book-limit-reached") {
      return "Your account holds 20 DIYA-GL books, the most it keeps. Delete one to save another.";
    }
    // Any other refusal carries its own words (records-need-resident-pro and
    // the like), and the reader sees those.
    if (error.status === 403 && error.message && error.message !== "Request failed") {
      return error.message;
    }
    if (error.status === 404) {
      return "That book is no longer in your account.";
    }
    if (error.status === 413) {
      return "This book is larger than the 2 MB an account holds. The download still works.";
    }
    if (error.status === 422) {
      return "The saved file was not a diya-gl package.";
    }
    return "Your account could not be reached. Your book is safe on this page -- try the download.";
  }

  // ============================== the account section ==============================

  var accountEl = null;
  var panelState = { status: "signed-out" };

  function esc(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  // shell.js renders the slot afresh on every render of the Book tab or the
  // start page and hands it here. opts.list is true on the Book tab: opening
  // it fetches the account's list for a signed-in reader whose list is not
  // yet shown. The start page fetches only when the reader asks.
  var LISTED = { list: 1, loading: 1, conflict: 1 };
  function mountAccount(el, opts) {
    if (!isEnabled() || !el) return;
    accountEl = el;
    accountEl.addEventListener("click", handlePanelClick);
    if (getSession() && !LISTED[panelState.status] && !panelState.confirm && panelState.status !== "failure") {
      if (opts && opts.list) {
        fetchBooksList();
        return;
      }
      panelState = { status: "idle" };
    }
    renderPanel();
  }

  function isMounted() {
    return !!(accountEl && accountEl.isConnected);
  }

  function periodLabel(book) {
    if (!book.periodCoveredStart || !book.periodCoveredEnd) return "period not set";
    var fmtDate = window.DiyaGlPage.helpers.fmtDate;
    return fmtDate(book.periodCoveredStart) + " to " + fmtDate(book.periodCoveredEnd);
  }

  function kb(bytes) {
    return Math.round((bytes || 0) / 1024) + " KB";
  }

  function expiryLabel(book) {
    if (book.retention === "resident") return "kept until you delete it";
    if (!book.expiresAt) return "";
    return "kept until " + new Date(book.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }

  function renderBookRow(book, canSave) {
    var versions = book.versions || [];
    var expanded = panelState.expandedBookId === book.bookId;
    var versionsHtml = "";
    if (expanded) {
      versionsHtml =
        '<div class="account-versions">' +
        versions
          .slice()
          .reverse()
          .map(function (v) {
            return (
              '<div class="account-row">' +
              "<span>version " +
              v.version +
              ", " +
              kb(v.size) +
              ", " +
              esc(new Date(v.createdAt).toLocaleString()) +
              "</span>" +
              '<button type="button" class="btn" data-action="open" data-book-id="' +
              esc(book.bookId) +
              '" data-version="' +
              v.version +
              '">Open</button>' +
              "</div>"
            );
          })
          .join("") +
        "</div>";
    }
    return (
      '<div class="account-row" data-book-id="' +
      esc(book.bookId) +
      '">' +
      "<div>" +
      "<strong>" +
      esc(book.title) +
      "</strong>" +
      '<div class="account-row-meta">' +
      esc(book.product) +
      ", " +
      esc(periodLabel(book)) +
      "<br>version " +
      book.latestVersion +
      ", saved " +
      esc(new Date(book.updatedAt).toLocaleString()) +
      "<br>" +
      kb(book.latestSize) +
      '<br><span class="account-row-expiry">' +
      esc(expiryLabel(book)) +
      "</span>" +
      (book.provenance && book.provenance.engineVersion ? "<br><small>" + esc(book.provenance.engineVersion) + "</small>" : "") +
      "</div>" +
      "</div>" +
      '<div class="account-row-actions">' +
      '<button type="button" class="btn" data-action="open" data-book-id="' +
      esc(book.bookId) +
      '">Open</button>' +
      '<button type="button" class="btn" data-action="toggle-versions" data-book-id="' +
      esc(book.bookId) +
      '">Versions</button>' +
      (canSave
        ? '<button type="button" class="btn" data-action="delete" data-book-id="' +
          esc(book.bookId) +
          '" data-title="' +
          esc(book.title) +
          '" data-versions-count="' +
          versions.length +
          '">Delete</button>'
        : "") +
      "</div>" +
      versionsHtml +
      "</div>"
    );
  }

  // Resident Pro, and only Resident Pro, saves: Submit's list reports it as
  // entitlement.reason "active-subscription". residentTier is true for every
  // caller while the tier is on, so it does not decide the save.
  function hasResidentPro(entitlement) {
    return !!(entitlement && entitlement.reason === "active-subscription");
  }

  function bundlesUrl() {
    var config = window.DIYA_GL_CLOUD_CONFIG || {};
    return (config.submitOrigin || "") + "/bundles.html";
  }

  function renderList(books, entitlement, notice) {
    var canSave = hasResidentPro(entitlement);
    var sorted = (books || []).slice().sort(function (a, b) {
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });
    var current = window.DiyaGlPage && window.DiyaGlPage.currentBook();
    var head = canSave
      ? '<p class="account-panel-head"><strong>In your account:</strong> kept until you delete it, on any device.</p>' +
        (current ? '<p><button type="button" class="btn btn-primary" data-action="save">Save to my account</button></p>' : "")
      : '<p class="account-panel-head">Saving a DIYA-GL book to your account needs Resident Pro, ' +
        esc((window.DIYA_GL_CLOUD_CONFIG || {}).residentProPrice) +
        ".</p>" +
        '<p><a class="btn" href="' +
        esc(bundlesUrl()) +
        '">Resident Pro on DIY Accounting Submit</a></p>';
    var rowsHtml = sorted.length
      ? sorted
          .map(function (book) {
            return renderBookRow(book, canSave);
          })
          .join("")
      : canSave
        ? '<p class="account-empty">No DIYA-GL books in your account yet.</p>'
        : "";
    return head + (notice ? '<p class="account-panel-head account-error" role="alert">' + esc(notice) + "</p>" : "") + rowsHtml;
  }

  function renderIdle() {
    return '<p><button type="button" class="btn" data-action="retry-list">Show the DIYA-GL books in my account</button></p>';
  }

  function renderSignedOut() {
    return (
      '<p class="account-panel-head">Resident Pro keeps it in your account.</p>' +
      '<button type="button" class="btn btn-primary" data-action="sign-in">Sign in</button>'
    );
  }
  function renderFailure(message) {
    return (
      '<p class="account-panel-head account-error">' +
      esc(message) +
      "</p>" +
      '<button type="button" class="btn btn-primary" data-action="sign-in">Sign in</button>'
    );
  }

  function renderError(message) {
    return (
      '<p class="account-panel-head account-error">' +
      esc(message) +
      "</p>" +
      '<button type="button" class="btn" data-action="retry-list">Retry</button>'
    );
  }

  function renderConfirm(confirm) {
    if (confirm.kind === "open") {
      return (
        '<p class="account-panel-head">Opening replaces the book on this page. Your unsaved changes are not in your account yet.</p>' +
        '<div class="account-row-actions">' +
        '<button type="button" class="btn btn-primary" data-action="confirm-open" data-book-id="' +
        esc(confirm.bookId) +
        '" data-version="' +
        esc(confirm.version || "") +
        '">Open</button>' +
        '<button type="button" class="btn" data-action="cancel-confirm">Cancel</button>' +
        "</div>"
      );
    }
    if (confirm.kind === "early-delete") {
      return (
        '<p class="account-panel-head account-early-delete">' +
        esc(confirm.message) +
        "</p>" +
        '<p class="account-panel-head">' +
        esc(confirm.title) +
        " is kept until " +
        '<span class="account-keep-until">' +
        esc(keepUntilDate(confirm.keepUntil)) +
        "</span>.</p>" +
        '<div class="account-row-actions">' +
        '<button type="button" class="btn btn-primary" data-action="confirm-early-delete" data-book-id="' +
        esc(confirm.bookId) +
        '">Delete anyway</button>' +
        '<button type="button" class="btn" data-action="cancel-confirm">Keep the book</button>' +
        "</div>"
      );
    }
    return (
      '<p class="account-panel-head">Delete ' +
      esc(confirm.title) +
      " and all " +
      confirm.versionsCount +
      " versions from your account? This cannot be undone.</p>" +
      '<div class="account-row-actions">' +
      '<button type="button" class="btn btn-primary" data-action="confirm-delete" data-book-id="' +
      esc(confirm.bookId) +
      '">Delete</button>' +
      '<button type="button" class="btn" data-action="cancel-confirm">Cancel</button>' +
      "</div>"
    );
  }

  // Journey 3.6: a 412 (etag-mismatch) shows both timestamps and three
  // choices; a 409 (write-conflict) shows the shorter "try again" card.
  function renderConflict(state) {
    if (state.conflictKind === "write-conflict") {
      return (
        '<div class="account-conflict">' +
        '<p class="account-panel-head">Another save landed at the same moment. Try again.</p>' +
        '<button type="button" class="btn btn-primary" data-action="retry-save">Try again</button>' +
        "</div>"
      );
    }
    var accountBook = state.accountBook;
    var accountLine = accountBook
      ? "In your account — version " + accountBook.latestVersion + ", saved " + esc(new Date(accountBook.updatedAt).toLocaleString())
      : "In your account — a version this page could not read back";
    return (
      '<div class="account-conflict">' +
      '<p class="account-panel-head">This book changed somewhere else.</p>' +
      '<div class="account-row"><span>On this page — edited ' +
      esc(new Date(state.pending.editedAt).toLocaleString()) +
      ", not in your account</span></div>" +
      '<div class="account-row"><span>' +
      accountLine +
      "</span></div>" +
      '<div class="account-row-actions">' +
      '<button type="button" class="btn btn-primary" data-action="conflict-new-book">Save as a new book</button>' +
      '<button type="button" class="btn" data-action="conflict-open-account">Open the account&#39;s copy</button>' +
      '<button type="button" class="btn" data-action="conflict-cancel">Cancel</button>' +
      "</div>" +
      "</div>"
    );
  }

  function setPanelContent(html) {
    accountEl.innerHTML = html;
  }

  function renderPanel() {
    if (!isMounted()) return;
    if (panelState.status === "failure") {
      setPanelContent(renderFailure(panelState.message));
      return;
    }
    if (panelState.status === "signed-out") {
      setPanelContent(renderSignedOut());
      return;
    }
    if (panelState.confirm) {
      setPanelContent(renderConfirm(panelState.confirm));
      return;
    }
    if (panelState.status === "conflict") {
      setPanelContent(renderConflict(panelState));
      return;
    }
    if (panelState.status === "idle") {
      setPanelContent(renderIdle());
      return;
    }
    if (panelState.status === "loading") {
      setPanelContent('<p class="account-panel-head">Loading your DIYA-GL books…</p>');
      return;
    }
    if (panelState.status === "error") {
      setPanelContent(renderError(panelState.message));
      return;
    }
    if (panelState.status === "list") {
      setPanelContent(renderList(panelState.books, panelState.entitlement, panelState.notice));
      return;
    }
    setPanelContent(renderSignedOut());
  }

  // Journey 3.3 step 4: the signed-out panel carries the session-ended
  // wording, not the plain sign-in prompt -- reusing "failure"'s render
  // (a message plus a Sign in button) is exactly that shape.
  function handlePanelError(error) {
    if (error instanceof CloudSignedOutError) {
      panelState = { status: "failure", message: error.message };
      renderPanel();
      return;
    }
    if (error && (error.status || error.reachFailure)) {
      panelState = { status: "error", message: messageForApiError(error) };
    } else {
      console.error("diya-gl: the account section failed locally", error);
      panelState = { status: "error", message: "The book list could not be shown (" + ((error && error.name) || "Error") + ")." };
    }
    renderPanel();
  }

  function fetchAllBooks() {
    return apiFetch("/books", { method: "GET" }).then(function (response) {
      return parseJsonBody(response).then(function (body) {
        if (!response.ok) throw apiError(response.status, body);
        return { books: body.books || [], entitlement: body.entitlement };
      });
    });
  }

  function fetchBooksList(notice) {
    panelState = { status: "loading" };
    renderPanel();
    return fetchAllBooks()
      .then(function (result) {
        panelState = { status: "list", books: result.books, entitlement: result.entitlement, notice: notice || null };
        renderPanel();
      })
      .catch(function (error) {
        handlePanelError(error);
      });
  }

  function findBookInPanel(bookId) {
    return (panelState.books || []).find(function (candidate) {
      return candidate.bookId === bookId;
    });
  }

  function bytesFromBase64(base64) {
    var binary = window.atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function bytesToBase64(bytes) {
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return window.btoa(binary);
  }

  function performOpen(bookId, version) {
    var listed = panelState.previous || panelState;
    panelState = { status: "loading" };
    renderPanel();
    apiFetch("/books/" + encodeURIComponent(bookId) + "/versions/" + encodeURIComponent(version || "latest"), { method: "GET" })
      .then(function (response) {
        return parseJsonBody(response).then(function (body) {
          if (!response.ok) throw apiError(response.status, body);
          var bytes = bytesFromBase64(body.zipBase64);
          var file = new File([bytes], (body.metadata.title || "book") + ".zip", { type: "application/zip" });
          return window.DiyaGlPage.loadFile(file).then(function (snapshot) {
            if (snapshot) {
              setLink(
                { bookId: body.metadata.bookId, latestETag: body.metadata.latestETag, latestVersion: body.metadata.latestVersion },
                openBookKey(),
              );
              sendCloudOpenEvent(version ? "revision" : "latest");
            }
            panelState = { status: "list", books: listed.books, entitlement: listed.entitlement };
            renderPanel();
          });
        });
      })
      .catch(function (error) {
        handlePanelError(error);
      });
  }

  // The latest version of the account's book with this id, opened in the page and kept in this
  // browser under the same id; resolves false when no one is signed in or the account does not
  // give it back (not found, or no Resident Pro).
  function openBookById(bookId) {
    if (!isEnabled() || !getSession()) return Promise.resolve(false);
    return apiFetch("/books/" + encodeURIComponent(bookId) + "/versions/latest", { method: "GET" })
      .then(function (response) {
        return parseJsonBody(response).then(function (body) {
          if (!response.ok) return false;
          var bytes = bytesFromBase64(body.zipBase64);
          var file = new File([bytes], (body.metadata.title || "book") + ".zip", { type: "application/zip" });
          return window.DiyaGlPage.loadFile(file, { bookId: bookId }).then(function (snapshot) {
            if (!snapshot) return false;
            setLink(
              { bookId: body.metadata.bookId, latestETag: body.metadata.latestETag, latestVersion: body.metadata.latestVersion },
              openBookKey(),
            );
            sendCloudOpenEvent("latest");
            return true;
          });
        });
      })
      .catch(function () {
        return false;
      });
  }

  function requestOpen(bookId, version) {
    if (window.DiyaGlPage && window.DiyaGlPage.isEdited()) {
      var before = panelState;
      panelState = {
        status: before.status,
        books: before.books,
        confirm: { kind: "open", bookId: bookId, version: version },
        previous: before,
      };
      renderPanel();
      return;
    }
    performOpen(bookId, version);
  }

  // Submit refuses to delete a book the law still asks the business to keep: a 409 with the code
  // early-delete, the date it is kept until and the words to show. The reader then chooses to
  // delete it anyway, which repeats the DELETE with confirm=early, or to keep it.
  function earlyDeleteRefusal(status, body) {
    var detail = body && body.error && typeof body.error === "object" ? body.error : body;
    if (status !== 409 || !detail || detail.code !== "early-delete") return null;
    return { message: (body && body.message) || "", keepUntil: detail.keepUntil || "" };
  }

  function keepUntilDate(value) {
    return new Date(value + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }

  function performDelete(bookId, confirmEarly) {
    var book = findBookInPanel(bookId);
    var listed = panelState.previous || { status: panelState.status, books: panelState.books };
    var title = panelState.confirm ? panelState.confirm.title : (book && book.title) || "";
    panelState = { status: "loading" };
    renderPanel();
    apiFetch("/books/" + encodeURIComponent(bookId) + (confirmEarly ? "?confirm=early" : ""), { method: "DELETE" })
      .then(function (response) {
        return parseJsonBody(response).then(function (body) {
          var refusal = earlyDeleteRefusal(response.status, body);
          if (refusal && !confirmEarly) {
            panelState = {
              status: listed.status,
              books: listed.books,
              confirm: { kind: "early-delete", bookId: bookId, title: title, message: refusal.message, keepUntil: refusal.keepUntil },
              previous: listed,
            };
            renderPanel();
            return null;
          }
          if (!response.ok) throw apiError(response.status, body);
          // The tab's link names this book's bookId and latestETag, which now point at nothing: a
          // later save would send an If-Match the API answers with 412. A refused or kept book
          // keeps its link.
          var link = getLink();
          if (link && link.bookId === bookId) clearLink();
          return fetchBooksList();
        });
      })
      .catch(function (error) {
        handlePanelError(error);
      });
  }

  function requestDelete(bookId, title, versionsCount) {
    var before = panelState;
    panelState = {
      status: before.status,
      books: before.books,
      confirm: { kind: "delete", bookId: bookId, title: title, versionsCount: versionsCount },
      previous: before,
    };
    renderPanel();
  }

  // ============================== save, conflict and entitlement ==============================

  var toastTimer = null;

  // shell.js's own showToast is not part of window.DiyaGlPage's
  // surface, so this writes the same shared #toast element directly --
  // the plain-message half of shell.js's own behaviour (no action button).
  function showToastMessage(message) {
    var toastEl = document.getElementById("toast");
    if (!toastEl) return;
    toastEl.textContent = message;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.textContent = "";
    }, 4000);
  }

  function sendSaveEvent(product, outcome) {
    if (typeof window.buildCloudSaveEvent !== "function") return;
    sendCloudEvent(window.buildCloudSaveEvent(product, outcome));
  }

  function sendConflictEvent(resolution) {
    if (typeof window.buildCloudConflictEvent !== "function") return;
    sendCloudEvent(window.buildCloudConflictEvent(resolution));
  }

  function bookTitle(book) {
    return (book.entityInformation && book.entityInformation.organizationIdentifier) || "";
  }

  // A TOML date literal (documentInfo.periodCoveredStart/End as every
  // book.toml -- example fixtures included -- writes them, unquoted) parses
  // to a Date, not a string; JSON.stringify() then widens it to a full ISO
  // datetime on the wire. Both sides of a period comparison go through this
  // first, or a freshly loaded book's own Date never equals the date-only
  // string a previous save of it already sent the server.
  function isoDate(value) {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  }

  // Section 5's provenance shape: the five diya-gl:* stamps off
  // documentInfo, each sent as null when the book carries none.
  function bookProvenance(book) {
    var info = (book && book.documentInfo) || {};
    return {
      formatVersion: info["diya-gl:formatVersion"] || null,
      engineVersion: info["diya-gl:engineVersion"] || null,
      taxDataHash: info["diya-gl:taxDataHash"] || null,
      templateHash: info["diya-gl:templateHash"] || null,
      reconciledCommit: info["diya-gl:reconciledCommit"] || null,
    };
  }

  // Same product, same title, same two dates: a save with no link of its
  // own (a fresh tab, a book reopened from an example) lands on this copy
  // rather than minting a new one every time it's re-saved.
  // The account API's book id: a UUID v4 (Submit's s3DiyaGlRepository.js).
  var UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  // Where the first save to the account goes from a tab with no account link: a near duplicate
  // in the account, else the book's own id when it is a UUID v4 -- the id the book arrived with, or
  // the one this page handed to DIY Accounting Submit, so a VAT receipt's ?open=<bookId> link
  // finds the account copy -- else a new id.
  function accountTargetFor(books, duplicate, ownBookId, newBookId) {
    if (duplicate) return { bookId: duplicate.bookId, ifMatch: duplicate.latestETag, isNew: false };
    if (UUID_V4.test(ownBookId || "")) {
      var held = (books || []).find(function (candidate) {
        return candidate.bookId === ownBookId;
      });
      return held ? { bookId: ownBookId, ifMatch: held.latestETag, isNew: false } : { bookId: ownBookId, ifMatch: null, isNew: true };
    }
    return { bookId: newBookId, ifMatch: null, isNew: true };
  }

  function findNearDuplicate(books, book, product) {
    var title = bookTitle(book);
    var info = book.documentInfo || {};
    var periodStart = isoDate(info.periodCoveredStart);
    var periodEnd = isoDate(info.periodCoveredEnd);
    return (books || []).find(function (candidate) {
      return (
        candidate.product === product &&
        candidate.title === title &&
        isoDate(candidate.periodCoveredStart) === periodStart &&
        isoDate(candidate.periodCoveredEnd) === periodEnd
      );
    });
  }

  function performPut(bookId, ifMatch, artifact, book, product) {
    var info = book.documentInfo || {};
    var payload = {
      title: bookTitle(book),
      product: product,
      periodCoveredStart: isoDate(info.periodCoveredStart),
      periodCoveredEnd: isoDate(info.periodCoveredEnd),
      provenance: bookProvenance(book),
      zipBase64: bytesToBase64(artifact.bytes),
    };
    var headers = { "Content-Type": "application/json" };
    if (ifMatch) headers["If-Match"] = '"' + ifMatch + '"';
    return apiFetch("/books/" + encodeURIComponent(bookId), {
      method: "PUT",
      headers: headers,
      body: JSON.stringify(payload),
    });
  }

  // Journey 3.6: a 412 means the account's copy moved on -- nothing is ever
  // merged or overwritten. The account's own current version is read back
  // with a fresh list call so the card's second timestamp is not stale.
  function handleConflict(bookId, artifact, book, product, editedAt) {
    sendConflictEvent("shown");
    return fetchAllBooks()
      .then(function (result) {
        var accountBook = result.books.find(function (candidate) {
          return candidate.bookId === bookId;
        });
        panelState = {
          status: "conflict",
          conflictKind: "etag-mismatch",
          accountBook: accountBook,
          pending: { bookId: bookId, artifact: artifact, book: book, product: product, editedAt: editedAt },
        };
        renderPanel();
      })
      .catch(function () {
        panelState = {
          status: "conflict",
          conflictKind: "etag-mismatch",
          accountBook: null,
          pending: { bookId: bookId, artifact: artifact, book: book, product: product, editedAt: editedAt },
        };
        renderPanel();
      });
  }

  function handleWriteConflict(bookId, ifMatch, artifact, book, product, editedAt) {
    panelState = {
      status: "conflict",
      conflictKind: "write-conflict",
      pending: { bookId: bookId, ifMatch: ifMatch, artifact: artifact, book: book, product: product, editedAt: editedAt },
    };
    renderPanel();
  }

  // Journey 3.5 steps 5-7: the one call every save path (a fresh id, an
  // existing link, a duplicate's id, or a conflict's retry) ends at.
  function submitPut(bookId, ifMatch, artifact, book, product, isNew, editedAt) {
    var pageBook = openBookKey();
    return performPut(bookId, ifMatch, artifact, book, product).then(function (response) {
      return parseJsonBody(response).then(function (body) {
        if (response.status === 412) {
          return handleConflict(bookId, artifact, book, product, editedAt);
        }
        if (response.status === 409 && body.code === "write-conflict") {
          handleWriteConflict(bookId, ifMatch, artifact, book, product, editedAt);
          return;
        }
        if (!response.ok) {
          sendSaveEvent(product, "failed");
          var refusal = messageForApiError(apiError(response.status, body));
          showToastMessage(refusal);
          return fetchBooksList(refusal);
        }
        // The account holds the book from here on: whatever the page does
        // next must never turn a stored save into the reach-failure message.
        var metadata = body && body.metadata;
        showToastMessage(
          metadata && metadata.latestVersion
            ? "Saved to your account as version " + metadata.latestVersion + "."
            : "Saved to your account.",
        );
        try {
          if (metadata) setLink({ bookId: bookId, latestETag: metadata.latestETag, latestVersion: metadata.latestVersion }, pageBook);
          sendSaveEvent(product, isNew ? "created" : "updated");
          fetchBooksList();
        } catch (afterSaveError) {
          console.error("diya-gl: the save landed; a step after it failed", afterSaveError);
        }
      });
    });
  }

  // Journey 3.5: the kept section's "Save to my account" button.
  function saveCurrentBook() {
    var current = window.DiyaGlPage && window.DiyaGlPage.currentBook();
    if (!current) return;
    // Journey 3.1 step 4: signed out, this opens the plain sign-in prompt
    // rather than discovering the missing session deep inside the PUT call,
    // which would show the "session ended" wording instead.
    if (!getSession()) {
      panelState = { status: "signed-out" };
      renderPanel();
      return;
    }
    var product = window.DiyaGlPage.productId();
    var editedAt = new Date().toISOString();
    window.DiyaGlPage.buildArtifact("diya-gl-zip")
      .then(function (artifact) {
        var link = linkForOpenBook();
        if (link) {
          return submitPut(link.bookId, link.latestETag, artifact, current.book, product, false, editedAt);
        }
        return fetchAllBooks().then(function (result) {
          var duplicate = findNearDuplicate(result.books, current.book, product);
          var target = accountTargetFor(result.books, duplicate, window.DiyaGlPage.bookId, window.crypto.randomUUID());
          return submitPut(target.bookId, target.ifMatch, artifact, current.book, product, target.isNew, editedAt);
        });
      })
      .catch(function (error) {
        if (error instanceof CloudSignedOutError) {
          handlePanelError(error);
        } else {
          showToastMessage(messageForApiError(error && error.status ? error : { status: 0 }));
        }
        sendSaveEvent(product, "failed");
      });
  }

  function toggleVersions(bookId) {
    panelState.expandedBookId = panelState.expandedBookId === bookId ? null : bookId;
    renderPanel();
  }

  function handlePanelClick(event) {
    var target = event.target.closest ? event.target.closest("[data-action]") : null;
    if (!target) return;
    var action = target.getAttribute("data-action");
    var bookId = target.getAttribute("data-book-id");
    if (action === "sign-in") {
      signIn();
    } else if (action === "save") {
      saveCurrentBook();
    } else if (action === "retry-list") {
      fetchBooksList();
    } else if (action === "open") {
      requestOpen(bookId, target.getAttribute("data-version") || null);
    } else if (action === "toggle-versions") {
      toggleVersions(bookId);
    } else if (action === "delete") {
      requestDelete(bookId, target.getAttribute("data-title"), Number(target.getAttribute("data-versions-count")));
    } else if (action === "confirm-open") {
      performOpen(bookId, target.getAttribute("data-version") || null);
    } else if (action === "confirm-delete") {
      performDelete(bookId, false);
    } else if (action === "confirm-early-delete") {
      performDelete(bookId, true);
    } else if (action === "cancel-confirm") {
      panelState = panelState.previous || { status: panelState.status, books: panelState.books };
      renderPanel();
    } else if (action === "conflict-new-book") {
      var conflictPending = panelState.pending;
      sendConflictEvent("new-book");
      submitPut(
        window.crypto.randomUUID(),
        null,
        conflictPending.artifact,
        conflictPending.book,
        conflictPending.product,
        true,
        conflictPending.editedAt,
      );
    } else if (action === "conflict-open-account") {
      sendConflictEvent("reloaded");
      requestOpen(panelState.pending.bookId, null);
    } else if (action === "conflict-cancel") {
      sendConflictEvent("cancelled");
      fetchBooksList();
    } else if (action === "retry-save") {
      var retryPending = panelState.pending;
      submitPut(
        retryPending.bookId,
        retryPending.ifMatch,
        retryPending.artifact,
        retryPending.book,
        retryPending.product,
        false,
        retryPending.editedAt,
      );
    }
  }

  window.DiyaGlCloud = {
    isEnabled: isEnabled,
    mountAccount: mountAccount,
    saveCurrentBook: saveCurrentBook,
    openBookById: openBookById,
  };
})();
