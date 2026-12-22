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
// Every call is wrapped so a blocked, disabled or missing IndexedDB (private
// browsing, a locked-down browser policy, a corrupt store) degrades to
// no-autosave: every call resolves to a safe empty value instead of
// throwing, so the page works the same with or without a working store.
//
// A save tells the other tabs of this origin through a BroadcastChannel,
// with the book id and this tab's id, so a tab that holds the same book can
// offer to load the newer copy.

(function (global) {
  "use strict";

  var DB_NAME = "diya-books-autosave";
  var DB_VERSION = 2;
  var STORE_NAME = "books";
  var VERSION_1_STORE = "workingBook";
  var VERSION_1_KEY = "current";
  var CHANNEL_NAME = "diya-gl-books";
  var OPEN_TIMEOUT_MS = 2000;

  var dbPromise = null;
  var tabId = newBookId();
  var channel = null;
  try {
    channel = typeof global.BroadcastChannel === "function" ? new global.BroadcastChannel(CHANNEL_NAME) : null;
  } catch (e) {
    channel = null;
  }

  function newBookId() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") return global.crypto.randomUUID();
    return "book-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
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
    return withStore(
      "readwrite",
      function (store, tx, resolve) {
        store.put(record);
        tx.oncomplete = function () {
          if (channel) channel.postMessage({ bookId: record.bookId, savedAt: record.savedAt, tabId: tabId });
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

  /**
   * Read one book back. Resolves the record, or null -- never rejects.
   * @param {string} bookId
   */
  function loadBook(bookId) {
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
  // the year end and the time it was saved.
  function summaryOf(record) {
    var entity = (record.book && record.book.entityInformation) || {};
    var info = (record.book && record.book.documentInfo) || {};
    var source = record.source || {};
    return {
      bookId: record.bookId,
      name: entity.organizationIdentifier || source.label || "Untitled book",
      product: source.product || "",
      yearEnd: isoDay(info.periodCoveredEnd),
      savedAt: record.savedAt || "",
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
    listBooks: listBooks,
    deleteBook: deleteBook,
    saveAsOnlyBook: saveAsOnlyBook,
    onOtherTabChange: onOtherTabChange,
  };
})(window);
