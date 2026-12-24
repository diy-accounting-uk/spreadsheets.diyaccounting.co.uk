// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/submit-filings.js
//
// What this page's Submit takes from a DIYA-GL book. Submit's environments differ, and one can be
// older than these pages, so the pages ask: Submit serves /diya-gl-filings.json,
//   { "formatVersion": 1, "kinds": ["vat", "ct600"], "accountSavesItself": true, "handoffMaxCharacters": 1000000 }
// where kinds are the filings its forms take from a link (submit-handoff.js ACTIVITIES) and
// accountSavesItself says that a book in the account can be saved there with no press of a button.
// handoffMaxCharacters is the most characters its forms take in a "#books=" link, and 32,768 when
// the file does not say.
// A name this page does not know is left out. With no file, no answer in time, or one that does
// not read, the page offers a VAT return alone, which every Submit takes.

(function (global) {
  "use strict";

  var FILE = "/diya-gl-filings.json";
  var FORMAT_VERSION = 1;
  var ANSWER_WITHIN_MS = 8000;
  var HANDOFF_MAX_CHARACTERS = 32768;
  var UNANSWERED = { kinds: ["vat"], accountSavesItself: false, handoffMaxCharacters: HANDOFF_MAX_CHARACTERS };

  var answer = UNANSWERED;
  var asked = null;
  var heard = "nothing yet";

  /**
   * The file as { kinds, accountSavesItself, handoffMaxCharacters }, or null when it does not read as one.
   * @param {object} file - the parsed JSON
   */
  function readFile(file) {
    if (!file || file.formatVersion !== FORMAT_VERSION || !Array.isArray(file.kinds)) return null;
    var known = Object.keys(global.DiyaGlSubmitHandoff.ACTIVITIES);
    var most = file.handoffMaxCharacters;
    return {
      kinds: known.filter(function (kind) {
        return file.kinds.indexOf(kind) !== -1;
      }),
      accountSavesItself: file.accountSavesItself === true,
      handoffMaxCharacters: typeof most === "number" && isFinite(most) && most > 0 ? most : HANDOFF_MAX_CHARACTERS,
    };
  }

  function fetchFile(origin) {
    var stop = new AbortController();
    var timer = global.setTimeout(function () {
      stop.abort();
    }, ANSWER_WITHIN_MS);
    return global
      .fetch(origin.replace(/\/$/, "") + FILE, { signal: stop.signal, credentials: "omit" })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(readFile)
      .catch(function () {
        return null;
      })
      .finally(function () {
        global.clearTimeout(timer);
      });
  }

  /**
   * Asks Submit, once for each page load, and resolves what taken() then gives. Never rejects. The
   * offline runner has no Submit to ask.
   */
  function ask() {
    if (!asked) {
      var config = global.DIYA_GL_CLOUD_CONFIG;
      asked = (config && config.submitOrigin ? fetchFile(config.submitOrigin) : Promise.resolve(null)).then(function (read) {
        if (read) answer = read;
        if (config && config.submitOrigin) heard = read ? "an answer" : "no answer";
        return answer;
      });
    }
    return asked;
  }

  /** What Submit takes, as far as this page knows now. */
  function taken() {
    return answer;
  }

  /** "nothing yet", "an answer", or "no answer" when Submit was asked and said nothing this page reads. */
  function heardFromSubmit() {
    return heard;
  }

  global.DiyaGlSubmitFilings = { ask: ask, taken: taken, heardFromSubmit: heardFromSubmit, readFile: readFile };
})(typeof window !== "undefined" ? window : globalThis);
