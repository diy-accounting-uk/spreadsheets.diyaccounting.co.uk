// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/account-save.js
//
// Where the open book is, and the saves that its account copy makes by itself. With Resident Pro, a
// book that is in the account is saved there 60 seconds after its last change, and at once when the
// page is hidden. Each save names the account's version that this page's copy came from, so the
// account refuses one that would write over a version this page has not seen: "Two copies differ",
// and nothing is sent until the person chooses. This browser holds each change before any of this
// (autosave.js), so a save that fails loses nothing.
//
// The page's own state of the account's version decides, not the note in the browser's storage,
// which another tab with the same book also writes.
//
// create(host) keeps no reference to the page or the network, which the host is:
//   isSignedIn(), isOnline(), book() -> { bookId, accountId, copy: { book, lines } } or null
//   list() -> Promise { books, entitlement }, isResidentPro(entitlement)
//   accountCopy(accountId) -> Promise { book, lines }
//   put(accountId, etag, { automatic, isHiding }) -> Promise { status, metadata, message }, or it
//     rejects: reachFailure for no answer, isSignedOut for an ended session
//   savesItself() -> Promise of whether Submit takes an automatic save
//   notes: DiyaGlAutosave, show(), setTimeout, clearTimeout

(function (global) {
  "use strict";

  var SAVE_AFTER_MS = 60000;

  /**
   * where is one of
   *   "unknown"   no account to speak of: signed out, not under Submit, or no book of the person's
   *   "checking"  the account has not answered yet
   *   "browser"   only this browser has the book
   *   "ended"     the account has a copy with a deletion date: Resident Pro ended (deletesOn)
   *   "account"   the account has this content (savedAt)
   *   "waiting"   a change that the account takes within a minute
   *   "changed"   a change that the account takes when the person saves it
   *   "saving"
   *   "offline"   a change that the account takes when this browser is online
   *   "failed"    the last save did not reach the account, or was refused (message)
   *   "signedOut" the session ended, so the account takes nothing
   *   "newer"     the account has a later version, and this copy has no change of its own
   *   "differ"    both have changed since they last matched
   */
  function create(host) {
    var state = { where: "unknown" };
    var automatic = false;
    var etag = null;
    var timer = null;
    // Counts openings, so an answer about the book before does not speak for this one.
    var opening = 0;
    // Counts changes, so a save knows whether the book moved on while it ran.
    var changes = 0;
    var running = null;

    function set(where, more) {
      state = Object.assign({ where: where }, more);
      host.show();
    }

    function stopTimer() {
      if (timer !== null) host.clearTimeout(timer);
      timer = null;
    }

    function saveLater() {
      stopTimer();
      if (!automatic) return set("changed");
      if (!host.isOnline()) return set("offline");
      set("waiting");
      timer = host.setTimeout(function () {
        timer = null;
        save({ automatic: true });
      }, SAVE_AFTER_MS);
    }

    function settle(entry, saved) {
      etag = entry.latestETag;
      if (saved) set("account", { savedAt: entry.updatedAt });
      else saveLater();
    }

    /** A book is open in the page: finds out where it is. */
    function opened() {
      var mine = ++opening;
      stopTimer();
      etag = null;
      automatic = false;
      var open = host.book();
      if (!host.isSignedIn() || !open) {
        set("unknown");
        return Promise.resolve();
      }
      var then = changes;
      set("checking");
      return Promise.all([host.list(), host.savesItself()])
        .then(function (answers) {
          if (mine !== opening) return null;
          return compare(open, answers[0], answers[1], function () {
            return mine === opening;
          }).then(function () {
            // A change made while the account was asked.
            if (mine === opening && changes !== then && state.where === "account") saveLater();
          });
        })
        .catch(function (error) {
          if (mine !== opening) return;
          if (error && error.isSignedOut) set("signedOut");
          else if (!host.isOnline()) set("offline", { isUnchecked: true });
          else set("failed", { message: error && error.message, isUnchecked: true });
        });
    }

    function entryOf(listed, open) {
      return (listed.books || []).filter(function (book) {
        return book.bookId === open.accountId;
      })[0];
    }

    // The account has no copy, or keeps the one it has until a day and takes no other.
    function takesNoSave(entry) {
      if (entry && entry.expiresAt) set("ended", { deletesOn: entry.expiresAt });
      else set("browser");
    }

    function compare(open, listed, savesItself, isCurrent) {
      var entry = entryOf(listed, open);
      if (!entry || !host.isResidentPro(listed.entitlement)) {
        takesNoSave(entry);
        return Promise.resolve();
      }
      automatic = savesItself;
      var noted = host.notes.noteOf(open.accountId).account;
      return host.notes.fingerprintOf(open.copy).then(function (fingerprint) {
        if (!isCurrent()) return null;
        var isKnown = !!noted && noted.version !== null;
        var isSame = !!noted && noted.fingerprint === fingerprint;
        if (isKnown && noted.version === entry.latestVersion) return settle(entry, isSame);
        // An earlier note, or none, does not say what the account's latest version holds.
        return host
          .accountCopy(open.accountId)
          .then(host.notes.fingerprintOf)
          .then(function (accountFingerprint) {
            if (!isCurrent()) return null;
            if (accountFingerprint === fingerprint) {
              return host.notes
                .noteInAccount(open.accountId, open.copy, { version: entry.latestVersion, savedAt: entry.updatedAt })
                .then(function () {
                  if (isCurrent()) settle(entry, true);
                });
            }
            return set(isSame ? "newer" : "differ");
          });
      });
    }

    var TAKES_CHANGES = ["account", "waiting", "changed", "offline", "failed"];

    /** The open book has a change, which this browser keeps by itself. */
    function changed() {
      changes += 1;
      if (state.where === "newer") return set("differ");
      if (state.isUnchecked || TAKES_CHANGES.indexOf(state.where) === -1) return undefined;
      return saveLater();
    }

    /**
     * Sends the open book to the account. The one save that runs at a time finishes first.
     * @param {{automatic?: boolean, isHiding?: boolean}} how
     */
    function save(how) {
      if (running) {
        return running.then(function () {
          return state.where === "waiting" || state.where === "changed" ? save(how) : undefined;
        });
      }
      var mine = opening;
      var open = host.book();
      if (!open || !etag) return Promise.resolve();
      stopTimer();
      var then = changes;
      set("saving");
      running = host
        .put(open.accountId, etag, how)
        .then(function (answer) {
          if (mine !== opening) return null;
          if (answer.status === 412) return set("differ");
          if (answer.status >= 400) return set("failed", { message: answer.message });
          return took(answer.metadata, open.copy, then);
        })
        .catch(function (error) {
          if (mine !== opening) return;
          if (error && error.isSignedOut) set("signedOut");
          else if (!host.isOnline()) set("offline");
          else set("failed", { message: error && error.message });
        })
        .then(function () {
          running = null;
        });
      return running;
    }

    // The account holds this copy now. A change made since is next.
    function took(metadata, copy, atChange) {
      etag = metadata.latestETag;
      var open = host.book();
      var noting = host.notes.noteInAccount(open.accountId, copy, { version: metadata.latestVersion, savedAt: metadata.updatedAt });
      if (changes !== atChange) saveLater();
      else set("account", { savedAt: metadata.updatedAt });
      return noting;
    }

    /**
     * The person saved the book to the account, or opened the account's copy of it: the account and
     * the page hold the same from here on. A save shows that the account takes them. An opening does
     * not, so the account is asked.
     * @param {{latestETag: string, updatedAt: string}} metadata
     * @param {{isOpened?: boolean}} [how]
     */
    function matches(metadata, how) {
      opening += 1;
      stopTimer();
      etag = metadata.latestETag;
      var mine = opening;
      set("account", { savedAt: metadata.updatedAt });
      automatic = false;
      return Promise.all([host.savesItself(), how && how.isOpened ? host.list() : null])
        .then(function (answers) {
          if (mine !== opening) return;
          var listed = answers[1];
          if (listed && !host.isResidentPro(listed.entitlement)) {
            takesNoSave(entryOf(listed, host.book()));
            return;
          }
          automatic = answers[0];
          if (state.where === "changed") saveLater();
        })
        .catch(function () {
          // The account did not say. A change is then the person's to save.
        });
    }

    function hasUnsaved() {
      return !state.isUnchecked && (state.where === "waiting" || state.where === "offline" || state.where === "failed");
    }

    /** The page goes out of sight, and may not come back. */
    function hidden() {
      if (automatic && hasUnsaved() && host.isOnline()) return save({ automatic: true, isHiding: true });
      return Promise.resolve();
    }

    function online() {
      if (state.isUnchecked) return opened();
      if (automatic && hasUnsaved()) return save({ automatic: true });
      return Promise.resolve();
    }

    function offline() {
      if (state.where !== "waiting") return;
      stopTimer();
      set("offline");
    }

    /** The person asks again after a save that failed, or saves a change now. */
    function saveNow() {
      return state.isUnchecked ? opened() : save({ automatic: false });
    }

    return {
      opened: opened,
      changed: changed,
      matches: matches,
      differs: function () {
        stopTimer();
        set("differ");
      },
      hidden: hidden,
      online: online,
      offline: offline,
      saveNow: saveNow,
      status: function () {
        return state;
      },
    };
  }

  global.DiyaGlAccountSave = { create: create, SAVE_AFTER_MS: SAVE_AFTER_MS };
})(typeof window !== "undefined" ? window : globalThis);
