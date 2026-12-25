// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// diya-gl/autosave.js
//
// The books kept in this browser: an IndexedDB store of records
// { bookId, book, lines, source, savedAt }, one per book, keyed by its book
// id. Nothing here ever leaves the browser -- no fetch, no network call --
// this is the client-side half of the no-upload promise, not an exception
// to it.
//
// Version 1 kept one record under the key "current" in the store
// "workingBook". The upgrade to version 2 gives that record a book id and
// moves it into "books", so a book saved before the upgrade is still listed.
//
// Version 3 has the stores of version 2. A page loaded before accounts had
// their long codes reads a book of today as nil. The higher version closes the
// store to a tab that still shows such a page, which then says that it saves
// nothing.
//
// Every call is wrapped so a blocked, disabled or missing IndexedDB (private
// browsing, a locked-down browser policy, a corrupt store) degrades to
// no-autosave: every call resolves to a safe empty value instead of
// throwing, so the page works the same with or without a working store.
//
// A record stays in the format that the page had when it was saved. loadBook,
// the one way a page reads a record's book and lines, gives them in the format
// of today, so no page meets an account by its old number.
//
// A save tells the other tabs of this origin through a BroadcastChannel,
// with the book id and this tab's id, so a tab that holds the same book can
// offer to load the newer copy.

(function (global) {
  "use strict";

  var DB_NAME = "diya-books-autosave";
  var DB_VERSION = 3;
  var STORE_NAME = "books";
  var VERSION_1_STORE = "workingBook";
  var VERSION_1_KEY = "current";
  // The format that this page writes, and what an account's old number looks like.
  var FORMAT_VERSION = "diya-gl/5";
  var ACCOUNT_NUMBER = /^\d+$/;
  var CHANNEL_NAME = "diya-gl-books";
  var OPEN_TIMEOUT_MS = 2000;
  // What is known of a book beside its record, by book id. A note holds no figure and no line.
  //   named      a link on DIY Accounting Submit, such as a receipt's, names the book by this id
  //   inAccount  the fingerprint of the content the person's account last took or gave
  //   accountVersion, accountSavedAt  the account's version with that content, and its time
  //   download   the last file made of the book here: { fingerprint, format, at }
  var NOTES_KEY = "diya-gl.bookNotes";

  var dbPromise = null;
  var tabId = newBookId();
  // The book whose record moves to a new id before the next save under its own.
  var keptAsideId = null;
  var afterKeptAside = null;
  var channel = null;
  try {
    channel = typeof global.BroadcastChannel === "function" ? new global.BroadcastChannel(CHANNEL_NAME) : null;
  } catch (e) {
    channel = null;
  }

  // A version 4 UUID, which is the one form of id that the account takes. An older browser has no randomUUID.
  function newBookId() {
    if (typeof global.crypto.randomUUID === "function") return global.crypto.randomUUID();
    var bytes = global.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = Array.prototype.map
      .call(bytes, function (byte) {
        return (byte + 0x100).toString(16).slice(1);
      })
      .join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  // Moves the version 1 record into the books store inside the upgrade's own
  // transaction, then drops the old store, so the upgrade either keeps the
  // book or changes nothing.
  function upgrade(request, oldVersion) {
    var db = request.result;
    var tx = request.transaction;
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "bookId" });
    if (oldVersion < 2 && db.objectStoreNames.contains(VERSION_1_STORE)) {
      var read = tx.objectStore(VERSION_1_STORE).get(VERSION_1_KEY);
      read.onsuccess = function () {
        var record = read.result;
        if (record && record.book && record.lines) {
          tx.objectStore(STORE_NAME).put(Object.assign({}, record, { bookId: newBookId() }));
        }
        db.deleteObjectStore(VERSION_1_STORE);
      };
    }
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (!global.indexedDB) {
        resolve(null);
        return;
      }
      var settled = false;
      function finish(db) {
        if (settled) return;
        settled = true;
        resolve(db);
      }
      var timer = global.setTimeout(function () {
        finish(null);
      }, OPEN_TIMEOUT_MS);
      try {
        var request = global.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = function (event) {
          try {
            upgrade(request, event.oldVersion || 0);
          } catch (e) {
            // A failed upgrade aborts its transaction; onerror below decides
            // the outcome.
          }
        };
        request.onsuccess = function () {
          global.clearTimeout(timer);
          var db = request.result;
          // Another tab that opens a later version asks this one to let go.
          db.onversionchange = function () {
            db.close();
            dbPromise = null;
          };
          finish(db);
        };
        request.onerror = function () {
          global.clearTimeout(timer);
          finish(null);
        };
        request.onblocked = function () {
          global.clearTimeout(timer);
          finish(null);
        };
      } catch (e) {
        global.clearTimeout(timer);
        finish(null);
      }
    });
    return dbPromise;
  }

  function withStore(mode, work, fallback) {
    return openDb()
      .then(function (db) {
        if (!db) return fallback;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(STORE_NAME, mode);
            work(tx.objectStore(STORE_NAME), tx, resolve);
          } catch (e) {
            resolve(fallback);
          }
        });
      })
      .catch(function () {
        return fallback;
      });
  }

  /**
   * Keep one book. Resolves true on a confirmed write, false when the store
   * is unavailable or the write failed -- never rejects.
   * @param {{bookId: string, book: object, lines: object[], source: object, savedAt: string}} record
   */
  function saveBook(record) {
    var keepsAside = keptAsideId === record.bookId;
    var whenAside = keepsAside ? afterKeptAside : null;
    if (keepsAside) replaceKeptCopy(record.bookId);
    var asideId = null;
    return withStore(
      "readwrite",
      function (store, tx, resolve) {
        if (keepsAside) {
          var read = store.get(record.bookId);
          read.onsuccess = function () {
            if (read.result) asideId = newBookId();
            if (asideId) store.put(Object.assign({}, read.result, { bookId: asideId }));
            store.put(record);
          };
        } else {
          store.put(record);
        }
        tx.oncomplete = function () {
          if (channel) channel.postMessage({ bookId: record.bookId, savedAt: record.savedAt, tabId: tabId });
          if (asideId) copyNote(record.bookId, asideId);
          if (whenAside) whenAside();
          resolve(true);
        };
        tx.onerror = function () {
          resolve(false);
        };
        tx.onabort = function () {
          resolve(false);
        };
      },
      false,
    );
  }

  function isInTodaysFormat(copy) {
    var info = (copy.book && copy.book.documentInfo) || {};
    if (info["diya-gl:formatVersion"] !== FORMAT_VERSION) return false;
    var accounts = copy.book.accounts || {};
    return !(
      Object.keys(accounts).some(function (table) {
        return Object.keys(accounts[table] || {}).some(isNumbered);
      }) ||
      copy.lines.some(function (line) {
        return isNumbered(line.accountMainID) || isNumbered(line["diya-gl:bankAccountID"]);
      })
    );
  }

  function isNumbered(account) {
    return ACCOUNT_NUMBER.test(account);
  }

  /**
   * A copy of a book in the format of today. The engine is loaded only for a copy in another form.
   * One that cannot be converted comes back as it is, with the reason as its unreadable.
   * @param {{book: object, lines: object[]}} copy
   */
  function inTodaysFormat(copy) {
    if (isInTodaysFormat(copy)) return Promise.resolve(copy);
    return import("./engine/diya-gl-engine.js")
      .then(function (engine) {
        return Object.assign({}, copy, engine.migrateToV5(copy.book, copy.lines));
      })
      .catch(function (error) {
        console.error("autosave.js: a kept book could not be converted:", error);
        return Object.assign({}, copy, {
          unreadable: "This page could not convert the book from its earlier format: " + error.message,
        });
      });
  }

  // A note names a content by its fingerprint. The same content in the format of today has another
  // one, so a note of the kept content follows it, and the page does not take it for a change.
  function noteConverted(bookId, kept, converted) {
    var held = readNotes()[bookId] || {};
    if (!held.inAccount && !held.download) return Promise.resolve();
    return Promise.all([fingerprintOf(kept), fingerprintOf(converted)])
      .then(function (fingerprints) {
        var noted = readNotes()[bookId] || {};
        var fact = {};
        if (noted.inAccount === fingerprints[0]) fact.inAccount = fingerprints[1];
        if (noted.download && noted.download.fingerprint === fingerprints[0]) {
          fact.download = Object.assign({}, noted.download, { fingerprint: fingerprints[1] });
        }
        if (Object.keys(fact).length) note(bookId, fact);
      })
      .catch(function (error) {
        console.warn("The note of a converted book could not be kept:", error);
      });
  }

  /**
   * Read one book back, in the format of today. Resolves the record, or null -- never rejects.
   * A record that cannot be converted has the reason as its unreadable.
   * @param {string} bookId
   */
  function loadBook(bookId) {
    return readRecord(bookId).then(function (record) {
      if (!record) return null;
      return inTodaysFormat(record).then(function (converted) {
        if (converted === record || converted.unreadable) return converted;
        return noteConverted(bookId, record, converted).then(function () {
          return converted;
        });
      });
    });
  }

  // The record as it was saved.
  function readRecord(bookId) {
    return withStore(
      "readonly",
      function (store, tx, resolve) {
        var request = store.get(bookId);
        request.onsuccess = function () {
          resolve(request.result === undefined ? null : request.result);
        };
        request.onerror = function () {
          resolve(null);
        };
      },
      null,
    );
  }

  function isoDay(value) {
    if (!value) return "";
    if (value instanceof Date) return isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  }

  // What the start page lists for a record: the business's name, the product,
  // the year end, the time it was saved, and what is noted of its other copies.
  function summaryOf(record) {
    var entity = (record.book && record.book.entityInformation) || {};
    var info = (record.book && record.book.documentInfo) || {};
    var source = record.source || {};
    var noted = noteOf(record.bookId);
    return {
      bookId: record.bookId,
      name: entity.organizationIdentifier || source.label || "Untitled book",
      product: source.product || "",
      yearEnd: isoDay(info.periodCoveredEnd),
      savedAt: record.savedAt || "",
      account: noted.account,
      download: noted.download,
    };
  }

  /**
   * Every book kept here, latest save first. Resolves an array of summaries,
   * empty when the store is unavailable -- never rejects.
   */
  function listBooks() {
    return withStore(
      "readonly",
      function (store, tx, resolve) {
        var request = store.getAll();
        request.onsuccess = function () {
          var books = (request.result || []).map(summaryOf);
          books.sort(function (a, b) {
            return a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0;
          });
          resolve(books);
        };
        request.onerror = function () {
          resolve([]);
        };
      },
      [],
    );
  }

  /**
   * Remove one book. Resolves true on a confirmed delete (or when there was
   * nothing to delete), false when the store is unavailable -- never rejects.
   * @param {string} bookId
   */
  function deleteBook(bookId) {
    return withStore(
      "readwrite",
      function (store, tx, resolve) {
        store.delete(bookId);
        tx.oncomplete = function () {
          if (channel) channel.postMessage({ bookId: bookId, deleted: true, tabId: tabId });
          resolve(true);
        };
        tx.onerror = function () {
          resolve(false);
        };
      },
      false,
    );
  }

  /**
   * The book kept under one id goes on under another, with its note: the id that the account knows
   * it by. A different book kept under that id moves to a new one with the note it had, so nothing
   * is lost. Resolves whether the book moved -- never rejects.
   * @param {string} fromId
   * @param {string} toId
   */
  function moveBook(fromId, toId) {
    return Promise.all([loadBook(fromId), loadBook(toId)]).then(function (books) {
      return moveRecord(fromId, toId, books[0], books[1]);
    });
  }

  // moving and there are the two books in one format, so that the same book in two is one content.
  function moveRecord(fromId, toId, moving, there) {
    var isSame = !!moving && !!there && !moving.unreadable && !there.unreadable && contentOf(moving) === contentOf(there);
    var asideId = null;
    return withStore(
      "readwrite",
      function (store, tx, resolve) {
        var isMoved = false;
        var read = store.get(fromId);
        read.onsuccess = function () {
          var record = read.result;
          if (!record) return;
          var target = store.get(toId);
          target.onsuccess = function () {
            var held = target.result;
            // A save since the two were read makes them two contents again.
            var isAsRead = held && isSame && held.savedAt === there.savedAt && record.savedAt === moving.savedAt;
            if (held && !isAsRead) {
              asideId = newBookId();
              store.put(Object.assign({}, held, { bookId: asideId }));
            }
            store.put(Object.assign({}, record, { bookId: toId }));
            store.delete(fromId);
            isMoved = true;
          };
        };
        tx.oncomplete = function () {
          if (asideId) copyNote(toId, asideId);
          if (isMoved) {
            copyNote(fromId, toId);
            forgetNote(fromId);
            if (channel) {
              channel.postMessage({ bookId: fromId, deleted: true, tabId: tabId });
              channel.postMessage({ bookId: toId, savedAt: read.result.savedAt, tabId: tabId });
            }
          }
          resolve(isMoved);
        };
        tx.onerror = tx.onabort = function () {
          resolve(false);
        };
      },
      false,
    );
  }

  /**
   * Save a book where one is kept: a book new to this store takes the place of the one other book
   * in it. A book already kept replaces nothing, and neither does a new one beside several, which
   * a browser holds from the time when each was kept. Resolves { saved, replaced }, replaced being
   * the record removed or null -- never rejects.
   * @param {object} record - as saveBook takes it
   */
  function saveAsOnlyBook(record) {
    return listBooks().then(function (books) {
      var isNew = !books.some(function (each) {
        return each.bookId === record.bookId;
      });
      return saveBook(record).then(function (saved) {
        if (!saved || !isNew || books.length !== 1) return { saved: saved, replaced: null };
        return loadBook(books[0].bookId).then(function (other) {
          if (!other) return { saved: true, replaced: null };
          return deleteBook(other.bookId).then(function (deleted) {
            return { saved: true, replaced: deleted ? other : null };
          });
        });
      });
    });
  }

  /**
   * The page shows another copy of this book than the one kept here. The first save of that copy
   * then moves the kept record to a new id, so both stay in this browser. replaceKeptCopy() takes
   * this back, once the page shows the kept copy itself.
   * @param {string} bookId
   * @param {function(): void} [whenAside] - called once the kept record has moved
   */
  function keepCopyAside(bookId, whenAside) {
    keptAsideId = bookId;
    afterKeptAside = whenAside || null;
  }

  function replaceKeptCopy(bookId) {
    if (keptAsideId !== bookId) return;
    keptAsideId = null;
    afterKeptAside = null;
  }

  function readNotes() {
    try {
      return JSON.parse(global.localStorage.getItem(NOTES_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function note(bookId, fact) {
    var notes = readNotes();
    notes[bookId] = Object.assign({}, notes[bookId], fact);
    writeNotes(notes);
  }

  // A copy of a book has its note under the copy's own id. A link names the book, not the copy.
  function copyNote(fromId, toId) {
    var notes = readNotes();
    var copied = Object.assign({}, notes[fromId]);
    delete copied.named;
    if (notes[toId] && notes[toId].named) copied.named = true;
    if (Object.keys(copied).length === 0) delete notes[toId];
    else notes[toId] = copied;
    writeNotes(notes);
  }

  function forgetNote(bookId) {
    var notes = readNotes();
    delete notes[bookId];
    writeNotes(notes);
  }

  function writeNotes(notes) {
    try {
      global.localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch (e) {
      /* storage blocked: the page asks where it would have known */
    }
  }

  /**
   * What this browser noted of a book's other copies. A part is null when it is not known: a book
   * saved before a part was noted, one saved in another browser, or a store that is blocked. Null
   * never says that the account has no copy, or that no file was made.
   * @param {string} bookId
   * @returns {{account: {fingerprint: string, version: number|null, savedAt: string|null}|null,
   *   download: {fingerprint: string, format: string, at: string}|null, clientId: string|null}}
   *   clientId names the practice's client whose account the book is in
   */
  function noteOf(bookId) {
    var held = readNotes()[bookId] || {};
    return {
      account: held.inAccount
        ? { fingerprint: held.inAccount, version: held.accountVersion || null, savedAt: held.accountSavedAt || null }
        : null,
      download: held.download || null,
      clientId: held.clientId || null,
    };
  }

  /** The practice's client that a book belongs to, or null for a book of the person's own. */
  function noteClient(bookId, clientId) {
    if (noteOf(bookId).clientId !== clientId) note(bookId, { clientId: clientId });
  }

  function noteNamedOnSubmit(bookId) {
    note(bookId, { named: true });
  }

  function isNamedOnSubmit(bookId) {
    return !!(readNotes()[bookId] || {}).named;
  }

  // A date is a Date in a book read from TOML and text in one read from JSON; a save writes the
  // stamps in documentInfo again. Neither is a change a person made.
  var MIDNIGHT = /^(\d{4}-\d{2}-\d{2})T00:00:00(\.000)?Z$/;
  var SAVE_STAMPS = [
    "diya-gl:formatVersion",
    "diya-gl:engineVersion",
    "diya-gl:taxDataHash",
    "diya-gl:templateHash",
    "diya-gl:templateScorecard",
    "diya-gl:reconciledCommit",
  ];

  function comparable(value) {
    if (value instanceof Date) return comparable(isNaN(value.getTime()) ? "" : new Date(value.getTime()).toISOString());
    if (typeof value === "string") return value.replace(MIDNIGHT, "$1");
    if (Array.isArray(value)) return value.map(comparable);
    if (!value || typeof value !== "object") return value;
    var sorted = {};
    Object.keys(value)
      .sort()
      .forEach(function (key) {
        if (SAVE_STAMPS.indexOf(key) === -1) sorted[key] = comparable(value[key]);
      });
    return sorted;
  }

  /**
   * One text for one content: two copies of a book with the same text hold the same records.
   * @param {{book: object, lines: object[]}} copy
   */
  function contentOf(copy) {
    var lines = copy.lines.map(function (line) {
      return JSON.stringify(comparable(line));
    });
    return JSON.stringify(comparable(copy.book)) + "\n" + lines.sort().join("\n");
  }

  function fingerprintOf(copy) {
    return global.crypto.subtle.digest("SHA-256", new TextEncoder().encode(contentOf(copy))).then(function (digest) {
      return Array.from(new Uint8Array(digest), function (byte) {
        return byte.toString(16).padStart(2, "0");
      }).join("");
    });
  }

  /**
   * The person's account holds this content of the book now.
   * @param {string} bookId
   * @param {{book: object, lines: object[]}} copy
   * @param {{version: number, savedAt: string}} [version] - the account's version with this content
   */
  function noteInAccount(bookId, copy, version) {
    var known = version || {};
    return fingerprintOf(copy).then(function (fingerprint) {
      note(bookId, { inAccount: fingerprint, accountVersion: known.version || null, accountSavedAt: known.savedAt || null });
    });
  }

  /**
   * A file of this content was made here. The note is of the last one. Never rejects: the file is
   * made whether or not it can be noted.
   * @param {string} bookId
   * @param {{book: object, lines: object[]}} copy
   * @param {string} format - "diya-gl-zip", "json" or "package"
   */
  function noteDownload(bookId, copy, format) {
    var at = new Date().toISOString();
    return Promise.resolve(copy)
      .then(fingerprintOf)
      .then(function (fingerprint) {
        note(bookId, { download: { fingerprint: fingerprint, format: format, at: at } });
      })
      .catch(function (error) {
        console.warn("The download could not be noted:", error);
      });
  }

  /**
   * Whether this browser's copy holds changes that the account does not: it differs from the
   * account's copy, and from the content the account last took or gave here.
   * @param {string} bookId
   * @param {{book: object, lines: object[]}} browserCopy
   * @param {{book: object, lines: object[]}} accountCopy
   */
  function hasUnsavedChanges(bookId, browserCopy, accountCopy) {
    if (contentOf(browserCopy) === contentOf(accountCopy)) return Promise.resolve(false);
    return fingerprintOf(browserCopy).then(function (fingerprint) {
      return (readNotes()[bookId] || {}).inAccount !== fingerprint;
    });
  }

  /**
   * Calls listener({bookId, savedAt, deleted}) when another tab saves or
   * deletes a book. A browser with no BroadcastChannel never calls it.
   * @param {function(object): void} listener
   */
  function onOtherTabChange(listener) {
    if (!channel) return;
    channel.addEventListener("message", function (event) {
      var message = event.data || {};
      if (message.tabId === tabId || !message.bookId) return;
      listener(message);
    });
  }

  global.DiyaGlAutosave = {
    newBookId: newBookId,
    saveBook: saveBook,
    loadBook: loadBook,
    inTodaysFormat: inTodaysFormat,
    listBooks: listBooks,
    deleteBook: deleteBook,
    moveBook: moveBook,
    saveAsOnlyBook: saveAsOnlyBook,
    keepCopyAside: keepCopyAside,
    replaceKeptCopy: replaceKeptCopy,
    noteNamedOnSubmit: noteNamedOnSubmit,
    isNamedOnSubmit: isNamedOnSubmit,
    noteInAccount: noteInAccount,
    noteClient: noteClient,
    noteDownload: noteDownload,
    noteOf: noteOf,
    fingerprintOf: fingerprintOf,
    hasUnsavedChanges: hasUnsavedChanges,
    onOtherTabChange: onOtherTabChange,
  };
})(window);
