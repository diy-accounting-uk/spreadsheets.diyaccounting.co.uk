// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/filing-link.js
//
// Reads a filing that arrives in the books page's URL fragment as
// "#filing=<base64url of UTF-8 JSON>", the way DIY Accounting Submit's receipt pages link back
// to the book a return or the accounts were filed from. No server or log receives the fragment.
// The JSON is { kind, period: { periodStart, periodEnd }, filedDate, reference, figures }:
//   kind      "vat", "accounts" or "ct600"
//   figures   numbers keyed by their name on the filing; a VAT filing's are box1 to box9
// The rules mirror submit-handoff.js: a length cap on the fragment, a length cap on text, and
// numbers only in the figures. A VAT filing's figures are compared with the boxes the book
// derives for the same period before the customer records it.

(function (global) {
  "use strict";

  var FRAGMENT_KEY = "filing";
  var KEPT_KEY = "diya-gl.filingLink";
  var MAX_ENCODED_LENGTH = 32768;
  var MAX_TEXT_LENGTH = 200;
  var KINDS = {
    vat: "VAT return",
    accounts: "annual accounts",
    ct600: "Company Tax Return",
  };
  var VAT_BOXES = ["box1", "box2", "box3", "box4", "box5", "box6", "box7", "box8", "box9"];

  function encodeBase64Url(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeBase64Url(data) {
    var base64 = data.replace(/-/g, "+").replace(/_/g, "/");
    var binary = atob(base64 + "===".slice((base64.length + 3) % 4));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }

  function isIsoDay(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var date = new Date(value + "T00:00:00Z");
    return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  // The filing in the fragment as recordFiling takes it, or a message naming what is wrong.
  function filingFrom(sent) {
    if (!sent || typeof sent !== "object" || Array.isArray(sent)) throw new Error("The filing link holds no filing.");
    if (!Object.prototype.hasOwnProperty.call(KINDS, sent.kind))
      throw new Error("The filing link names no kind of filing this page records.");
    var period = sent.period || {};
    if (!isIsoDay(period.periodStart) || !isIsoDay(period.periodEnd)) throw new Error("The filing link's period is not two dates.");
    if (!isIsoDay(sent.filedDate)) throw new Error("The filing link's filed date is not a date.");
    var filing = { kind: sent.kind, periodStart: period.periodStart, periodEnd: period.periodEnd, filedDate: sent.filedDate };
    if (sent.reference !== undefined && sent.reference !== null && sent.reference !== "") {
      if (typeof sent.reference !== "string") throw new Error("The filing link's reference is not text.");
      filing.reference = sent.reference.slice(0, MAX_TEXT_LENGTH);
    }
    if (sent.figures !== undefined) {
      if (!sent.figures || typeof sent.figures !== "object" || Array.isArray(sent.figures)) {
        throw new Error("The filing link's figures are not a list of figures.");
      }
      var figures = {};
      Object.keys(sent.figures).forEach(function (name) {
        var figure = sent.figures[name];
        if (typeof figure !== "number" || !isFinite(figure)) throw new Error("The filing link's figure " + name + " is not a number.");
        figures[name] = figure;
      });
      if (sent.kind === "vat") {
        var names = Object.keys(figures).sort().join(",");
        if (names !== VAT_BOXES.slice().sort().join(",")) throw new Error("A VAT filing link carries the nine boxes, box1 to box9.");
      }
      filing.figures = figures;
    }
    return filing;
  }

  /** The filing data in a location hash ("#filing=..."), or null when the hash names none. */
  function fragmentData(hash) {
    return new URLSearchParams(String(hash || "").replace(/^#/, "")).get(FRAGMENT_KEY);
  }

  // A sign-in under Submit's /accounting/ returns to the path and the query and drops the
  // fragment, so this tab keeps the filing's data, and the book the address names, until then.
  function keepFiling(hash, bookId) {
    var data = fragmentData(hash);
    if (data === null) return;
    try {
      global.sessionStorage.setItem(KEPT_KEY, JSON.stringify({ data: data, bookId: bookId }));
    } catch (e) {
      /* storage blocked: the filing lasts as long as the fragment does */
    }
  }

  /** The data of the filing kept for this book, or for any when its link named none; else null. */
  function keptFiling(bookId) {
    var kept = null;
    try {
      kept = JSON.parse(global.sessionStorage.getItem(KEPT_KEY));
    } catch (e) {
      return null;
    }
    return kept && (kept.bookId === null || kept.bookId === bookId) ? kept.data : null;
  }

  function forgetKeptFiling() {
    try {
      global.sessionStorage.removeItem(KEPT_KEY);
    } catch (e) {
      /* nothing was kept */
    }
  }

  /** The filing a fragment's data carries, checked; throws a message naming the problem. */
  function decodeFiling(data) {
    if (typeof data !== "string" || data.length === 0) throw new Error("The filing link is empty.");
    if (data.length > MAX_ENCODED_LENGTH) throw new Error("The filing link is too long to read.");
    var text;
    try {
      text = decodeBase64Url(data);
    } catch (e) {
      throw new Error("The filing link is not readable.");
    }
    var sent;
    try {
      sent = JSON.parse(text);
    } catch (e) {
      throw new Error("The filing link is not readable.");
    }
    return filingFrom(sent);
  }

  /** The fragment that carries a filing, "#filing=<base64url JSON>". */
  function encodeFiling(filing) {
    var sent = { kind: filing.kind, period: { periodStart: filing.periodStart, periodEnd: filing.periodEnd }, filedDate: filing.filedDate };
    if (filing.reference) sent.reference = String(filing.reference).slice(0, MAX_TEXT_LENGTH);
    if (filing.figures) sent.figures = filing.figures;
    filingFrom(sent);
    var encoded = encodeBase64Url(JSON.stringify(sent));
    if (encoded.length > MAX_ENCODED_LENGTH) throw new Error("The filing is too large to send in a link.");
    return "#" + FRAGMENT_KEY + "=" + encoded;
  }

  // Each box of a VAT filing that differs from the box the book derives for the same period,
  // or the reason the book derives none. resources is the loader the engine reads tax data
  // through; omitted under Node. A filing that is not a VAT return with its boxes compares
  // with nothing and answers null.
  async function differencesFromBook(engine, book, lines, filing, resources) {
    if (filing.kind !== "vat" || !filing.figures) return null;
    var derived;
    try {
      derived = await engine.deriveVatReturn(book, lines, { periodEnd: filing.periodEnd, resources: resources });
    } catch (e) {
      return { error: e && e.message ? e.message : String(e), differences: [] };
    }
    var differences = VAT_BOXES.filter(function (box) {
      return Math.abs(derived.boxes[box] - filing.figures[box]) >= 0.005;
    }).map(function (box) {
      return { box: box, label: engine.vatReturnBox(box).label, filed: filing.figures[box], derived: derived.boxes[box] };
    });
    return { error: null, differences: differences };
  }

  global.DiyaGlFilingLink = {
    FRAGMENT_KEY: FRAGMENT_KEY,
    KINDS: KINDS,
    VAT_BOXES: VAT_BOXES,
    MAX_ENCODED_LENGTH: MAX_ENCODED_LENGTH,
    fragmentData: fragmentData,
    keepFiling: keepFiling,
    keptFiling: keptFiling,
    forgetKeptFiling: forgetKeptFiling,
    decodeFiling: decodeFiling,
    encodeFiling: encodeFiling,
    differencesFromBook: differencesFromBook,
  };
})(typeof window !== "undefined" ? window : globalThis);
