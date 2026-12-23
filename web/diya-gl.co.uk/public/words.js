// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/words.js
//
// The words of the DIYA-GL pages. The workbook prints its labels in title case, "Net Profit", and
// the pages print them in sentence case, "Net profit". Only the words on the page change: the
// report and its keys keep the workbook's own.

(function (global) {
  "use strict";

  // A tax, an allowance or a scheme keeps the capitals HMRC gives it.
  var PROPER_NAMES = [
    "Freeport and Investment Zones?(?: Structures and Buildings Allowance)?",
    "Structures and Buildings Allowance",
    "Annual Investment Allowance",
    "Employment Allowance",
    "Personal Allowance",
    "Income Tax",
    "Corporation Tax",
    "National Insurance",
    "Self Employed",
    "Self Assessment",
    "Flat Rate Scheme",
    "Companies House",
    "read from Admin",
    "Limited",
    "Class \\d[A-Z]?",
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  var WORD = new RegExp("\\b(?:" + PROPER_NAMES.join("|") + ")\\b|[A-Za-z][A-Za-z']*", "g");
  var PROPER_NAME = new RegExp("^(?:" + PROPER_NAMES.join("|") + ")$");
  var INITIALS = { Vat: "VAT", Paye: "PAYE" };

  var OWN_WORDS = {
    "Tax Reference per CT603 Notice": "Unique Taxpayer Reference (UTR)",
    "UTR": "Unique Taxpayer Reference (UTR)",
  };

  function wordInSentence(word) {
    if (PROPER_NAME.test(word)) return word;
    if (INITIALS[word]) return INITIALS[word];
    return /^[A-Z][a-z']/.test(word) ? word.toLowerCase() : word;
  }

  function sentenceCase(label) {
    var text = String(label);
    if (OWN_WORDS[text]) return OWN_WORDS[text];
    var words = text.replace(WORD, wordInSentence);
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  global.DiyaGlWords = { sentenceCase: sentenceCase };
})(typeof window !== "undefined" ? window : globalThis);
