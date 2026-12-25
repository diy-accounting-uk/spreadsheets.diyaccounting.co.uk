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

  /**
   * The words for each account that a book declares: its name, with the code in brackets where two
   * accounts have one name. An account with no name goes by its code.
   * @param {Object} tables - the book's accounts, a table for each journal, keyed by code
   * @returns {Object<string, string>} the words by code
   */
  function accountNames(tables) {
    var names = {};
    var codesOfName = {};
    Object.keys(tables || {}).forEach(function (table) {
      Object.keys(tables[table] || {}).forEach(function (code) {
        var name = String((tables[table][code] || {}).accountMainDescription || "").trim();
        names[code] = name;
        if (!codesOfName[name]) codesOfName[name] = {};
        codesOfName[name][code] = true;
      });
    });
    Object.keys(names).forEach(function (code) {
      var name = names[code];
      if (!name) names[code] = code;
      else if (Object.keys(codesOfName[name]).length > 1) names[code] = name + " (" + code + ")";
    });
    return names;
  }

  global.DiyaGlWords = { sentenceCase: sentenceCase, accountNames: accountNames };
})(typeof window !== "undefined" ? window : globalThis);
