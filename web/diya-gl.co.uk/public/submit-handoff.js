// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/submit-handoff.js
//
// Sends figures the loaded book derives to DIY Accounting Submit. The figures ride in the URL
// fragment of Submit's filing page as "#books=<base64url of UTF-8 JSON>", which no server or log
// receives; Submit's widgets/books-import.js and lib/auth-url-builder.js read it and validate it.
// The JSON is { kind, sourceFileName, packageVersion, period, figures, route? }, and a sample book's
// "diya-gl:sample" table under that key, which Submit reads to refuse the filing; the handoff
// object can also carry a notice for the reader and a VAT return's box 5, which stay on the page
// and never enter the fragment:
//   kind "vat"             period { periodStart, periodEnd }
//                          figures the seven VAT box ids
//   kind "itsa-quarterly"  period { taxYear, periodStartDate, periodEndDate }
//                          figures { periodIncome, periodExpenses, periodDisallowableExpenses }
//   kind "itsa-annual"     period { taxYear }, figures { allowances, adjustments }
//   kind "uk-property"     period as itsa-quarterly, from 6 April
//                          figures { income, expenses }, in the field names of HMRC's Property Business API
//   kind "foreign-property"  period as itsa-quarterly, from 6 April
//                          figures { entryKey, entries: [{ countryCode or propertyId, income, expenses }] }
//                          entryKey is "countryCode" up to 2025-26 and "propertyId" from 2026-27
//   kinds "micro-entity-accounts" and "ct600"  period { periodStart, periodEnd }, and no figures:
//                          Submit's form works them out from the book, and sends accounts that are
//                          too big for the micro-entity form on to the small company one
// A handoff can name the route the figures came by, which Submit records: "summary-entry" for
// a quick entry's quarter totals (summary-entry.js).
// The book travels with the figures in three more fields, each optional and each one Submit
// validates on its own:
//   bookId   the id the book is kept under in this browser (autosave.js newBookId),
//            ^[A-Za-z0-9_-]{8,64}$, sent whenever the book has one
//   product  "se", "ltd", "bst" or "taxi", sent whenever known
//   bookDeflated  base64url of deflate-raw of the UTF-8 JSON of the book as the DIYA-GL JSON
//            download writes it ({ format, version, product, book, lines }), sent only while the
//            whole fragment stays within the characters that Submit takes (submit-filings.js)
// Submit links back to "https://diya-gl.co.uk/<product>.html#book=<base64url of deflate-raw of
// UTF-8 JSON { bookId, product, book }>", which the page keeps under that bookId (shell.js).
// A VAT handoff carries a notice when the boxes follow the lines' tax codes and so differ from the
// workbook's VAT return the book's VAT view shows. When its quarter runs outside the book's year it
// carries notCovered, one entry for each run of days that the book does not cover:
//   { from, to, lines, confirmed: true, linesFromAnotherBook }
// lines is how many of the book's lines are for those days. confirmed says that the person was asked
// and that the figures hold everything the business sold and bought on them. linesFromAnotherBook is
// there when the rest came from another file, and counts the lines it added to the figures. A return
// with days that no one confirmed makes no link (vat-gaps.js asks). Beside notCovered goes
// hmrcExact, the return's four totals of whole pounds before they are rounded, under HMRC's names:
// Submit's form can add another file's figures for those days, and rounds the sum once.
// A manifest names the kinds its product offers in submitActivities, and the ones that each of its
// views offers in the view's files. Submit's own answer (submit-filings.js) says which it takes.
// A save on diya-gl.co.uk is a link to the same pages under Submit's /accounting/, which carries the
// book the way Submit's own link back does (accountingUrl, bookLinkFragment), and with
// "?download=package" or "?download=book" starts that download there.
// Submit's VAT form links back with "?return=vat&from=YYYY-MM-DD&to=YYYY-MM-DD": the page then
// offers to file that period again, in the same tab (returnFromParams).

(function (global) {
  "use strict";

  var FRAGMENT_PREFIX = "#books=";
  var SAMPLE_FIELD = "diya-gl:sample";
  // The most characters of a save link's "#book=" data. A longer book is downloaded instead. The
  // link opens the page that reads it, so its cap is not the one of the "#books=" links to
  // Submit's forms, which Submit states (submit-filings.js handoffMaxCharacters).
  var MAX_BOOK_LINK_LENGTH = 1000000;
  var MAX_TEXT_LENGTH = 200;

  var VAT_BOX_IDS = [
    "vatDueSales",
    "vatDueAcquisitions",
    "vatReclaimedCurrPeriod",
    "totalValueSalesExVAT",
    "totalValuePurchasesExVAT",
    "totalValueGoodsSuppliedExVAT",
    "totalAcquisitionsExVAT",
  ];

  var ROUTES = { summaryEntry: "summary-entry" };
  var BOOK_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
  var PRODUCTS = ["se", "ltd", "bst", "taxi"];

  var ACTIVITIES = {
    "vat": { label: "VAT return", path: "/hmrc/vat/submitVat.html" },
    "micro-entity-accounts": {
      label: "Company accounts",
      path: "/companies-house/fileMicroEntityAccounts.html",
      button: "File these accounts",
      fromBook: true,
    },
    "ct600": {
      label: "Company Tax Return",
      path: "/companies-house/fileCompanyTaxReturn.html",
      button: "File this Company Tax Return",
      fromBook: true,
    },
    "itsa-quarterly": {
      label: "Income Tax quarterly update",
      path: "/hmrc/itsa/selfEmploymentPeriod.html",
      button: "File an Income Tax quarterly update",
      onPreview: true,
    },
    "itsa-annual": {
      label: "Income Tax annual submission",
      path: "/hmrc/itsa/annualSubmission.html",
      button: "File the Income Tax annual submission",
      onPreview: true,
    },
    "uk-property": {
      label: "UK property quarterly update",
      path: "/hmrc/itsa/ukPropertyPeriod.html",
      button: "File a UK property update",
      onPreview: true,
      accountField: "diya-gl:ukPropertyField",
    },
    "foreign-property": {
      label: "foreign property quarterly update",
      path: "/hmrc/itsa/foreignPropertyPeriod.html",
      button: "File a foreign property update",
      onPreview: true,
      accountField: "diya-gl:foreignPropertyField",
    },
  };

  var ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function isRealDate(value) {
    if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
    var parts = value.split("-").map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
  }

  // The filing a link from Submit returns to: { kind: "vat", from, to }, or null when the address
  // carries no return=vat, or a return=vat without a real period.
  function returnFromParams(search) {
    var params = new URLSearchParams(search);
    if (params.get("return") !== "vat") return null;
    var from = params.get("from");
    var to = params.get("to");
    if (!isRealDate(from) || !isRealDate(to) || from > to) return null;
    return { kind: "vat", from: from, to: to };
  }

  // "1 July to 30 September 2026"; the first year shows only when the two years differ.
  function periodInWords(from, to) {
    var start = from.split("-").map(Number);
    var end = to.split("-").map(Number);
    var first = start[2] + " " + MONTHS[start[1] - 1] + (start[0] !== end[0] ? " " + start[0] : "");
    return first + " to " + end[2] + " " + MONTHS[end[1] - 1] + " " + end[0];
  }

  // "30 June 2025"
  function dateInWords(iso) {
    var parts = iso.split("-").map(Number);
    return parts[2] + " " + MONTHS[parts[1] - 1] + " " + parts[0];
  }

  function encodeBase64Url(text) {
    return bytesToBase64Url(new TextEncoder().encode(text));
  }

  function bytesToBase64Url(bytes) {
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // base64url of deflate-raw of the UTF-8 JSON of a value: the form a book takes in a link.
  async function deflateToBase64Url(value) {
    var stream = new Blob([new TextEncoder().encode(JSON.stringify(value))]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return bytesToBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
  }

  // The address under Submit's /accounting/ of a product's page, or with no product of the page
  // that lists the books. query is an object of parameters; fragment starts with "#", or is "".
  function accountingUrl(origin, product, query, fragment) {
    if (product && PRODUCTS.indexOf(product) === -1) throw new Error("Unknown product " + product);
    var search = new URLSearchParams(query || {}).toString();
    return (
      origin.replace(/\/$/, "") + "/accounting/" + (product ? product + ".html" : "") + (search ? "?" + search : "") + (fragment || "")
    );
  }

  // "#book=" and the book as { bookId, product, book }, or null when the book is over the link's
  // cap. book is the document the DIYA-GL JSON download writes.
  async function bookLinkFragment(carried) {
    var data = await deflateToBase64Url(carried);
    return data.length > MAX_BOOK_LINK_LENGTH ? null : "#book=" + data;
  }

  function numbersOnly(source, label) {
    var copy = {};
    Object.keys(source || {}).forEach(function (name) {
      var figure = source[name];
      if (typeof figure !== "number" || !isFinite(figure)) throw new Error(label + " " + name + " is not a number");
      copy[name] = figure;
    });
    return copy;
  }

  // The figures of a property update keep their shape: numbers in named groups, and a list of entries.
  function numbersWithin(source, label) {
    var copy = {};
    Object.keys(source || {}).forEach(function (name) {
      if (source[name] && typeof source[name] === "object") copy[name] = numbersWithin(source[name], label + " " + name);
      else Object.assign(copy, numbersOnly({ [name]: source[name] }, label));
    });
    return copy;
  }

  // The first year of the tax year that a day falls in.
  function taxYearStart(iso) {
    return Number(iso.slice(0, 4)) - (iso.slice(5) < "04-06" ? 1 : 0);
  }

  // HMRC's four quarters of a tax year, each with the days it runs from and to.
  function taxYearQuarters(start) {
    var next = start + 1;
    return [
      { from: start + "-04-06", to: start + "-07-05" },
      { from: start + "-07-06", to: start + "-10-05" },
      { from: start + "-10-06", to: next + "-01-05" },
      { from: next + "-01-06", to: next + "-04-05" },
    ];
  }

  function hasAccountsFor(kind, book) {
    var field = ACTIVITIES[kind].accountField;
    if (!field) return true;
    var accounts = (book && book.accounts) || {};
    return ["sales", "purchases"].some(function (table) {
      return Object.keys(accounts[table] || {}).some(function (id) {
        return accounts[table][id][field] !== undefined;
      });
    });
  }

  // The kinds this book can file: the ones the product's manifest names and Submit takes, VAT only
  // for a book that declares itself VAT registered, and a property update only for a book with the
  // accounts of that property.
  function activitiesFor(manifest, book, takenKinds) {
    var named = (manifest && manifest.submitActivities) || [];
    var vatRegistered = !!(book && book.entityInformation && book.entityInformation["diya-gl:vatRegistered"] === true);
    return named.filter(function (kind) {
      return takenKinds.indexOf(kind) !== -1 && (kind !== "vat" || vatRegistered) && hasAccountsFor(kind, book);
    });
  }

  // The period ends the book can answer, for the period choice. For VAT, vatQuarters are the
  // quarters the product's VAT view shows ({ quarter, periodEnd }); a product with none returns
  // null and the page asks for a date.
  async function periodChoices(engine, kind, book, lines, resources, vatQuarters) {
    if (kind === "vat") {
      if (!vatQuarters || vatQuarters.length === 0) return null;
      return vatQuarters.map(function (quarter) {
        return { value: quarter.periodEnd, label: "Quarter " + quarter.quarter + ", to " + dateInWords(quarter.periodEnd) };
      });
    }
    if (kind === "itsa-quarterly") {
      var quarterly = await engine.deriveItsaQuarterlyUpdate(book, lines, { resources: resources });
      return quarterly.periods.map(function (period) {
        return {
          value: period.periodDates.periodEndDate,
          label: periodInWords(period.periodDates.periodStartDate, period.periodDates.periodEndDate),
        };
      });
    }
    if (ACTIVITIES[kind].accountField) {
      var start = taxYearStart(isoDay(book.documentInfo.periodCoveredEnd));
      return taxYearQuarters(start).map(function (quarter) {
        return { value: quarter.to, label: periodInWords(start + "-04-06", quarter.to) };
      });
    }
    var annual = await engine.deriveItsaAnnualSubmission(book, lines, { resources: resources });
    return [{ value: annual.taxYear, label: "Tax year " + annual.taxYear }];
  }

  function isoDay(date) {
    return (typeof date === "string" ? date : date.toISOString()).slice(0, 10);
  }

  function vatFigures(vat) {
    var figures = {};
    VAT_BOX_IDS.forEach(function (id) {
      figures[id] = vat.hmrc[id];
    });
    return numbersOnly(figures, "the VAT figure");
  }

  // The days that the book does not cover, each confirmed when the return is made of the totals that
  // the person typed for its whole period in the quick entry, which hold those days.
  function daysNotCovered(vat, lines) {
    var totals = {};
    lines.forEach(function (line) {
      if (line["diya-gl:summary"] === true) totals[line.entryNumber] = true;
    });
    var behind = [].concat.apply([], Object.values(vat.lines));
    var isOfTotals =
      behind.length > 0 &&
      behind.every(function (line) {
        return totals[line.entryNumber];
      });
    if (!isOfTotals) return vat.notCovered;
    return vat.notCovered.map(function (days) {
      return Object.assign({}, days, { confirmed: true });
    });
  }

  function hasUnanswered(notCovered) {
    return notCovered.some(function (days) {
      return days.confirmed !== true;
    });
  }

  /**
   * A VAT handoff with the person's answer about the days that the book does not cover.
   * @param {object} built - as buildHandoff gives it
   * @param {{vat: object, notCovered: object[]}} answer - as vat-gaps.js gives it
   */
  function withAnswer(built, answer) {
    return Object.assign({}, built, {
      vat: answer.vat,
      figures: vatFigures(answer.vat),
      box5: answer.vat.boxes.box5,
      notCovered: answer.notCovered,
      hmrcExact: answer.vat.hmrcExact,
    });
  }

  // resources is the loader the engine reads tax data through; omitted under Node.
  // The handoff object for one kind and one period choice (VAT: the period end date; quarterly:
  // the period end date; annual: the tax year). vatPeriodStart is the first day of a VAT period, for
  // one that need not be the quarter to its end date.
  async function buildHandoff(engine, kind, book, lines, choice, source, resources, vatPeriodStart) {
    var head = { kind: kind, sourceFileName: source.sourceFileName, packageVersion: source.packageVersion };
    if (source.route) head.route = source.route;
    if (book && book[SAMPLE_FIELD]) head[SAMPLE_FIELD] = book[SAMPLE_FIELD];
    if (kind === "vat") {
      var vat = await engine.deriveVatReturn(book, lines, { periodStart: vatPeriodStart, periodEnd: choice, resources: resources });
      var built = Object.assign(head, {
        period: { periodStart: vat.periodStart, periodEnd: vat.periodEnd },
        figures: vatFigures(vat),
        box5: vat.boxes.box5,
        vat: vat,
      });
      if (vat.notCovered.length) {
        built.notCovered = daysNotCovered(vat, lines);
        built.hmrcExact = vat.hmrcExact;
      }
      if (vat.workbookDifference) built.notice = vat.workbookDifference;
      return built;
    }
    if (kind === "itsa-quarterly") {
      var derived = await engine.deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: choice, resources: resources });
      var period = derived.periods[0];
      return Object.assign(head, {
        period: {
          taxYear: derived.taxYear,
          periodStartDate: period.periodDates.periodStartDate,
          periodEndDate: period.periodDates.periodEndDate,
        },
        figures: {
          periodIncome: numbersOnly(period.periodIncome, "the income figure"),
          periodExpenses: numbersOnly(period.periodExpenses, "the expense figure"),
          periodDisallowableExpenses: numbersOnly(period.periodDisallowableExpenses, "the disallowable expense figure"),
        },
      });
    }
    if (ACTIVITIES[kind] && ACTIVITIES[kind].accountField) {
      var firstYear = taxYearStart(choice);
      var updated = { periodStartDate: firstYear + "-04-06", periodEndDate: choice };
      var property =
        kind === "uk-property"
          ? engine.deriveUkPropertyPeriod(book, lines, updated)
          : engine.deriveForeignPropertyPeriod(book, lines, updated);
      return Object.assign(head, {
        period: Object.assign({ taxYear: firstYear + "-" + String(firstYear + 1).slice(-2) }, updated),
        figures:
          kind === "uk-property"
            ? {
                income: numbersWithin(property.income, "the property income figure"),
                expenses: numbersWithin(property.expenses, "the property expense figure"),
              }
            : {
                entryKey: property.entryKey,
                entries: property.entries.map(function (entry) {
                  return {
                    [property.entryKey]: entry[property.entryKey],
                    income: numbersWithin(entry.income, "the foreign income figure"),
                    expenses: numbersWithin(entry.expenses, "the foreign expense figure"),
                  };
                }),
              },
      });
    }
    if (kind === "itsa-annual") {
      var annual = await engine.deriveItsaAnnualSubmission(book, lines, { taxYear: choice, resources: resources });
      var allowances = numbersOnly(annual.allowances, "the allowance");
      var adjustments = numbersOnly(annual.adjustments, "the adjustment");
      if (Object.keys(allowances).length === 0 && Object.keys(adjustments).length === 0) {
        throw new Error("The book carries no allowances and no adjustments for " + annual.taxYear + ", so there is nothing to send.");
      }
      return Object.assign(head, { period: { taxYear: annual.taxYear }, figures: { allowances: allowances, adjustments: adjustments } });
    }
    throw new Error("Unknown kind of filing " + kind);
  }

  // The link's fields for a kind whose form works out its own figures from the book.
  function bookHandoff(kind, book, period, source) {
    if (!ACTIVITIES[kind] || !ACTIVITIES[kind].fromBook) throw new Error("Submit's form for " + kind + " takes figures");
    var head = { kind: kind, sourceFileName: source.sourceFileName, packageVersion: source.packageVersion };
    if (book && book[SAMPLE_FIELD]) head[SAMPLE_FIELD] = book[SAMPLE_FIELD];
    return Object.assign(head, { period: { periodStart: period.start, periodEnd: period.end } });
  }

  // Whether a fragment of encodeFragment carries the book, and not its id alone.
  function carriesBook(fragment) {
    var base64 = fragment.slice(FRAGMENT_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
    return atob(base64).indexOf('"bookDeflated":') !== -1;
  }

  function encodeFragment(handoff) {
    var most = global.DiyaGlSubmitFilings.taken().handoffMaxCharacters;
    ["sourceFileName", "packageVersion"].forEach(function (name) {
      var text = handoff[name];
      if (typeof text !== "string" || text.length === 0) throw new Error("The handoff has no " + name);
    });
    handoff.sourceFileName = handoff.sourceFileName.slice(0, MAX_TEXT_LENGTH);
    handoff.packageVersion = handoff.packageVersion.slice(0, MAX_TEXT_LENGTH);
    var sent = {
      kind: handoff.kind,
      sourceFileName: handoff.sourceFileName,
      packageVersion: handoff.packageVersion,
      period: handoff.period,
    };
    if (handoff.figures) sent.figures = handoff.figures;
    else if (!ACTIVITIES[handoff.kind].fromBook) throw new Error("The handoff has no figures");
    if (handoff[SAMPLE_FIELD]) sent[SAMPLE_FIELD] = handoff[SAMPLE_FIELD];
    if (handoff.notCovered) {
      if (hasUnanswered(handoff.notCovered))
        throw new Error("First say what the business sold and bought on the days that this DIYA-GL book does not cover.");
      sent.notCovered = handoff.notCovered;
      sent.hmrcExact = numbersOnly(handoff.hmrcExact, "the exact VAT total");
    }
    if (handoff.route) {
      if (!Object.values(ROUTES).includes(handoff.route)) throw new Error("Unknown handoff route " + handoff.route);
      sent.route = handoff.route;
    }
    if (handoff.bookId !== undefined && handoff.bookId !== null) {
      if (!BOOK_ID_PATTERN.test(handoff.bookId)) throw new Error("The book id " + handoff.bookId + " is not one this page writes");
      sent.bookId = handoff.bookId;
    }
    if (handoff.product !== undefined) {
      if (PRODUCTS.indexOf(handoff.product) === -1) throw new Error("Unknown product " + handoff.product);
      sent.product = handoff.product;
    }
    // The book rides along while it fits; any figures, the id and the product always do.
    if (handoff.bookDeflated) {
      var withBook = encodeBase64Url(JSON.stringify(Object.assign({}, sent, { bookDeflated: handoff.bookDeflated })));
      if (withBook.length <= most) return FRAGMENT_PREFIX + withBook;
    }
    var encoded = encodeBase64Url(JSON.stringify(sent));
    if (encoded.length > most) throw new Error("The figures are too large to send in a link.");
    return FRAGMENT_PREFIX + encoded;
  }

  // The practice's client that an address names, or null.
  function clientIdFrom(params) {
    var clientId = params.get("clientId") || "";
    return BOOK_ID_PATTERN.test(clientId) ? clientId : null;
  }

  // tags names the placement that sent the reader: { medium, campaign }. The link carries
  // utm_source=diya-gl, so Submit's analytics can count the visits each placement sends.
  function submitUrl(origin, kind, fragment, tags) {
    var activity = ACTIVITIES[kind];
    if (!activity) throw new Error("Unknown kind of filing " + kind);
    var query = tags
      ? "?utm_source=diya-gl&utm_medium=" + encodeURIComponent(tags.medium) + "&utm_campaign=" + encodeURIComponent(tags.campaign)
      : "";
    return origin.replace(/\/$/, "") + activity.path + query + fragment;
  }

  global.DiyaGlSubmitHandoff = {
    ACTIVITIES: ACTIVITIES,
    ROUTES: ROUTES,
    deflateToBase64Url: deflateToBase64Url,
    BOOK_ID_PATTERN: BOOK_ID_PATTERN,
    clientIdFrom: clientIdFrom,
    PRODUCTS: PRODUCTS,
    SAMPLE_FIELD: SAMPLE_FIELD,
    VAT_BOX_IDS: VAT_BOX_IDS,
    MAX_BOOK_LINK_LENGTH: MAX_BOOK_LINK_LENGTH,
    accountingUrl: accountingUrl,
    bookLinkFragment: bookLinkFragment,
    activitiesFor: activitiesFor,
    periodChoices: periodChoices,
    daysNotCovered: daysNotCovered,
    hasUnanswered: hasUnanswered,
    withAnswer: withAnswer,
    buildHandoff: buildHandoff,
    bookHandoff: bookHandoff,
    carriesBook: carriesBook,
    encodeFragment: encodeFragment,
    submitUrl: submitUrl,
    returnFromParams: returnFromParams,
    periodInWords: periodInWords,
    taxYearQuarters: taxYearQuarters,
    dateInWords: dateInWords,
  };
})(typeof window !== "undefined" ? window : globalThis);
