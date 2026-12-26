// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/summary-entry.js
//
// The quick entry's screens, which each kind of return shares, and the VAT kind. A kind is an object
// with its address, its rows, its figures and its words (VAT_KIND below); summary-entry-itsa.js adds
// the Income Tax one with addKind.
//
// The VAT quick entry: se.html?summary=vat&from=YYYY-MM-DD&to=YYYY-MM-DD (and ltd.html), for a
// person who has a quarter's totals and no spreadsheet. Three screens:
//   1. the business: a new DIYA-GL book (name, year end, VAT registered), or one already kept
//      in this browser to add the quarter to;
//   2. the figures: four rows (UK sales, EU sales, UK costs, EU costs), each a net total and a
//      VAT total, or the invoice lines "Add lines" splits it into; the nine boxes beside them,
//      worked out by the engine's deriveVatReturn from the lines the rows write;
//   3. saved: the book kept in this browser, filed with Submit, or downloaded.
// A row's total is one line marked diya-gl:summary, dated the period's last day, with its VAT
// in taxAmount. The EU rows follow where the business trades: in Great Britain EU sales are
// zero rated (box 6), EU goods bought come in under postponed VAT accounting (boxes 1, 4, 7) and
// EU services under the reverse charge (boxes 1, 4, 6, 7); a Northern Ireland business moving
// goods dispatches to the EU (boxes 6, 8) and acquires from it (boxes 2, 4, 7, 9).
// The shell owns loading, saving, downloads and the handoff; it passes them in as host.
// A book that comes with the address (#book=, from Submit's VAT form) opens on screen 2 with each
// row's total read back from the period's summary lines; saving puts the new totals in their
// place in the same book.
// A period the site cannot work out gets a page that says why, in place of the screens: one that
// ends before the first tax year the site holds data for or after the last names the years and
// points to filing from a spreadsheet, and one that does not end on a month end offers the
// quarters that end on the month ends next to it. A first VAT period is not three months: which
// periods a return can be worked out for, and which a book can answer, the engine says.

(function (global) {
  "use strict";

  var ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

  var ROWS = [
    { id: "uk-sales", label: "All UK sales", journal: "sales", hint: "Sales to customers in the UK." },
    { id: "eu-sales", label: "All EU sales", journal: "sales", hint: "Sales to customers in EU member states." },
    { id: "uk-costs", label: "All UK costs", journal: "purchases", hint: "Purchases and expenses from UK suppliers." },
    { id: "eu-costs", label: "All EU costs", journal: "purchases", hint: "Purchases from suppliers in EU member states." },
  ];

  // The account each row posts to, by product: sales on Sales Product A and B, costs on the
  // product's purchases account (scenario-extractor.js's code maps carry both products).
  var ACCOUNTS = {
    se: {
      "uk-sales": "sales-product-a",
      "eu-sales": "sales-product-b",
      "uk-costs": "stock-and-materials",
      "eu-costs": "stock-and-materials",
    },
    ltd: {
      "uk-sales": "sales-product-a",
      "eu-sales": "sales-product-b",
      "uk-costs": "stock-and-materials",
      "eu-costs": "stock-and-materials",
    },
  };

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function isRealDate(value) {
    if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
    var parts = value.split("-").map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
  }

  function longDate(iso) {
    var parts = iso.split("-").map(Number);
    return parts[2] + " " + MONTHS[parts[1] - 1] + " " + parts[0];
  }

  function shortDate(iso) {
    var parts = iso.split("-").map(Number);
    return parts[2] + " " + MONTHS[parts[1] - 1];
  }

  // The kinds of quick entry, by the name the address gives in summary=.
  var KINDS = {};

  function addKind(kind) {
    KINDS[kind.id] = kind;
  }

  /**
   * The quick entry the address asks for, or null when it asks for none or this page has none.
   * @param {string} search - location.search
   * @param {Object} manifest - the page's product
   * @returns {null|{kind: string, from: string, to: string}|{kind: string, error: string}}
   */
  function parseParams(search, manifest) {
    var params = new URLSearchParams(search);
    var id = params.get("summary");
    if (id === null) return null;
    var kind = KINDS[id];
    if (kind && kind.takes(manifest)) return Object.assign({ kind: id }, kind.parse(params));
    return manifest.vatQuickEntry ? { kind: id, error: 'This page enters VAT quarter totals only (summary=vat), not "' + id + '".' } : null;
  }

  /**
   * Calls back with whether the quick entry can open: at once, or when Submit has said what it
   * takes for a kind that its public file has to name.
   */
  function whenOffered(summary, then) {
    var kind = KINDS[summary.kind];
    if (!kind || !kind.offered) then(true);
    else kind.offered().then(then);
  }

  function parseVatPeriod(params) {
    var from = params.get("from");
    var to = params.get("to");
    if (!isRealDate(from) || !isRealDate(to) || from > to) {
      return { error: "The link names no VAT period: it needs from= and to= dates, such as from=2026-04-01&to=2026-06-30." };
    }
    return { from: from, to: to };
  }

  /**
   * The year end a new book for the period takes by default: the 5 April (a sole trader) or
   * the 31 March (a company) on or after the period's last day.
   * @param {string} product - se or ltd
   * @param {string} periodEnd - YYYY-MM-DD
   * @returns {string}
   */
  function defaultYearEnd(product, periodEnd) {
    var year = Number(periodEnd.slice(0, 4));
    var monthDay = product === "se" ? "04-05" : "03-31";
    return periodEnd.slice(5) <= monthDay ? year + "-" + monthDay : year + 1 + "-" + monthDay;
  }

  // The first year the site covers: its first day, and its name in words. A tax year turns on
  // 6 April and a company's financial year on 1 April (tax-year.js in app/lib).
  function firstCoveredYear(product, year) {
    return product === "ltd"
      ? { start: year + "-04-01", words: "the financial year that starts on 1 April " + year }
      : { start: year + "-04-06", words: "the " + year + " to " + (year + 1) + " tax year, which starts on 6 April " + year };
  }

  // The last day the site covers: the day before the year after the last one starts.
  function lastCoveredDay(product, year) {
    return year + 1 + (product === "ltd" ? "-03-31" : "-04-05");
  }

  // Why the site has no rates for a period, or null when it has them or its list could not be read.
  function yearRefusal(product, period, covered, noRatesMessage) {
    if (!covered) return null;
    var first = firstCoveredYear(product, covered.first);
    if (period.to < first.start) {
      return {
        id: "summary-too-early",
        reason: "This page covers VAT periods from " + first.words + ". Your period ends before that.",
        quarters: null,
      };
    }
    if (period.to > lastCoveredDay(product, covered.last)) {
      var year = Number(period.to.slice(0, 4)) - (period.to.slice(5) < first.start.slice(5) ? 1 : 0);
      return { id: "summary-too-late", reason: noRatesMessage(product, year, covered), quarters: null };
    }
    return null;
  }

  /**
   * Why the site cannot work out a period, or null when it can. Whether the book chosen can answer
   * it is bookPeriodProblem's.
   * @param {string} product - se or ltd
   * @param {{from: string, to: string}} period
   * @param {{first: number, last: number}|null} covered - the years the site holds rates for, or
   *   null when its list could not be read
   * @param {function(string, number, object): string} noRatesMessage - bundle-resources.js's own
   * @param {Object} engine - for vatPeriodFault
   * @returns {null|{id: string, reason: string, quarters: Array|null, own?: string}} own opens the
   *   sentence for a person whose period is the one the address names
   */
  function periodRefusal(product, period, covered, noRatesMessage, engine) {
    var outsideYears = yearRefusal(product, period, covered, noRatesMessage);
    if (outsideYears) return outsideYears;
    var fault = engine.vatPeriodFault({ start: period.from, end: period.to });
    if (!fault) return null;
    return {
      id: "summary-" + fault.id,
      reason: fault.message,
      quarters: fault.quarters
        .filter(function (quarter) {
          return !yearRefusal(product, { to: quarter.end }, covered, noRatesMessage);
        })
        .map(function (quarter) {
          return { from: quarter.start, to: quarter.end };
        }),
      own: "If your VAT period does end on " + longDate(period.to),
    };
  }

  // Why a book cannot answer a VAT period that ends in it, in the engine's words, or null.
  function bookPeriodProblem(engine, book, period) {
    var fault = engine.vatPeriodFault({ start: period.from, end: period.to }, book);
    return fault && fault.message;
  }

  // A money field's text as pence, or NaN for text that is not an amount of money.
  function pence(text) {
    var trimmed = String(text === undefined || text === null ? "" : text)
      .replace(/[£,\s]/g, "")
      .trim();
    if (trimmed === "") return 0;
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return NaN;
    return Math.round(Number(trimmed) * 100);
  }

  // A flat rate percentage as typed, or null when it is not one HMRC sets (VAT Notice 733
  // paragraph 4.4: 16.5% is the highest, for a limited cost trader).
  function flatRatePercent(text) {
    var trimmed = String(text || "")
      .replace(/%/g, "")
      .trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
    var rate = Number(trimmed);
    return rate > 0 && rate <= 16.5 ? rate : null;
  }

  function pounds(p) {
    return Math.round(p) / 100;
  }

  function money(value) {
    return value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "negative" });
  }

  /**
   * The lines one row writes, from its net and VAT in pence.
   * @param {Object} row - one of ROWS
   * @param {{net: number, vat: number, date: string, reference?: string, detail: string, summary: boolean}} figure
   * @param {{trade: string, euCosts: string}} place - trade "gb" or "ni"; euCosts "goods" or "services"
   * @returns {Object|null} the line, without its entryNumber; null for a row with no figures
   */
  function lineOf(row, figure, place, product) {
    if (figure.net === 0 && figure.vat === 0) return null;
    var line = {
      sourceJournalID: row.journal,
      postingDate: figure.date,
      accountMainID: ACCOUNTS[product][row.id],
      documentType: "invoice",
      detailComment: figure.detail,
    };
    if (figure.reference) line.documentReference = figure.reference;
    if (row.id === "eu-costs") {
      line.amount = pounds(figure.net);
      line.taxCode = "RC";
      line.taxAmount = pounds(figure.vat);
      if (place.trade === "ni") line["diya-gl:vatTreatment"] = "eu-acquisition";
      else if (place.euCosts === "goods") line["diya-gl:vatTreatment"] = "postponed-import";
    } else if (figure.vat === 0) {
      line.amount = pounds(figure.net);
      line.taxCode = "Z";
      if (row.id === "eu-sales" && place.trade === "ni") line["diya-gl:vatTreatment"] = "eu-dispatch";
    } else {
      line.amount = pounds(figure.net + figure.vat);
      line.taxCode = "S";
      line.taxAmount = pounds(figure.vat);
    }
    if (figure.summary) line["diya-gl:summary"] = true;
    return line;
  }

  function periodWords(period) {
    return shortDate(period.from) + " to " + longDate(period.to);
  }

  /**
   * The lines the four rows write, numbered after the lines the book already holds.
   * entries holds each row's state: { net, vat } text for a total, or { split: true, items:
   * [{ date, reference, net, vat }] } for a row split into invoice lines.
   * @returns {{lines: Array, errors: Array<string>}}
   */
  function linesFromRows(entries, place, period, product, existingLines) {
    var lines = [];
    var errors = [];
    var taken = {};
    (existingLines || []).forEach(function (line) {
      taken[line.entryNumber] = 1;
    });
    var next = 1;
    function entryNumber() {
      while (taken["VQ-" + String(next).padStart(4, "0")]) next++;
      var id = "VQ-" + String(next).padStart(4, "0");
      taken[id] = 1;
      return id;
    }
    ROWS.forEach(function (row) {
      var entry = entries[row.id] || {};
      var figures = [];
      if (entry.split) {
        (entry.items || []).forEach(function (item, index) {
          var where = row.label + ", line " + (index + 1);
          var net = pence(item.net);
          var vat = pence(item.vat);
          if (isNaN(net) || isNaN(vat)) errors.push(where + ": enter amounts in pounds and pence, such as 1250.00.");
          else if (!isRealDate(item.date) || item.date < period.from || item.date > period.to) {
            errors.push(where + ": enter a date from " + longDate(period.from) + " to " + longDate(period.to) + ".");
          } else {
            figures.push({
              net: net,
              vat: vat,
              date: item.date,
              reference: String(item.reference || "").trim(),
              detail: row.label.replace(/^All /, "") + (item.reference ? " " + String(item.reference).trim() : ""),
              summary: false,
            });
          }
        });
      } else {
        var net = pence(entry.net);
        var vat = pence(entry.vat);
        if (isNaN(net) || isNaN(vat)) errors.push(row.label + ": enter amounts in pounds and pence, such as 1250.00.");
        else figures.push({ net: net, vat: vat, date: period.to, detail: row.label + ", " + periodWords(period), summary: true });
      }
      figures.forEach(function (figure) {
        var line = lineOf(row, figure, place, product);
        if (line) lines.push(Object.assign({ entryNumber: entryNumber() }, line));
      });
    });
    return { lines: lines, errors: errors };
  }

  function amountText(p) {
    return p ? (p / 100).toFixed(2) : "";
  }

  /**
   * A book's summary lines for the period read back into the four rows: the text of each row's
   * net and VAT, where the business trades, and the book's other lines.
   * @param {Array} lines - the book's lines
   * @param {{from: string, to: string}} period
   * @param {string} product - se or ltd
   * @returns {{entries: Object, place: {trade: string, euCosts: string}, others: Array, found: number}}
   */
  function summaryFromLines(lines, period, product) {
    var sums = {};
    ROWS.forEach(function (row) {
      sums[row.id] = { net: 0, vat: 0 };
    });
    var place = { trade: "gb", euCosts: "goods" };
    var others = [];
    var found = 0;
    (lines || []).forEach(function (line) {
      var inPeriod = line.postingDate >= period.from && line.postingDate <= period.to;
      var row = line["diya-gl:summary"] === true && inPeriod ? rowOfLine(line, product) : null;
      if (!row) {
        others.push(line);
        return;
      }
      found++;
      var amount = Math.round(Number(line.amount) * 100);
      var tax = Math.round(Number(line.taxAmount || 0) * 100);
      var treatment = line["diya-gl:vatTreatment"];
      if (treatment === "eu-acquisition" || treatment === "eu-dispatch") place.trade = "ni";
      if (row.id === "eu-costs") {
        if (treatment !== "postponed-import" && treatment !== "eu-acquisition") place.euCosts = "services";
        sums[row.id].net += amount;
      } else {
        sums[row.id].net += line.taxCode === "S" ? amount - tax : amount;
      }
      sums[row.id].vat += tax;
    });
    var entries = {};
    ROWS.forEach(function (row) {
      entries[row.id] = { net: amountText(sums[row.id].net), vat: amountText(sums[row.id].vat) };
    });
    return { entries: entries, place: place, others: others, found: found };
  }

  // The row a summary line came from: its journal and account, and for costs its tax code.
  function rowOfLine(line, product) {
    var accounts = ACCOUNTS[product];
    var matches = ROWS.filter(function (row) {
      if (row.journal !== line.sourceJournalID || accounts[row.id] !== line.accountMainID) return false;
      if (row.journal !== "purchases") return true;
      return (line.taxCode === "RC") === (row.id === "eu-costs");
    });
    return matches.length ? matches[0] : null;
  }

  // The sum of a split row's lines, or null while one is not an amount.
  function splitTotals(entry) {
    var net = 0;
    var vat = 0;
    var ok = true;
    (entry.items || []).forEach(function (item) {
      var n = pence(item.net);
      var v = pence(item.vat);
      if (isNaN(n) || isNaN(v)) ok = false;
      else {
        net += n;
        vat += v;
      }
    });
    return ok ? { net: net, vat: vat } : null;
  }

  // ============================== the book's chart ==============================

  // The accounts that one of the two charts of a Basic Sole Trader book has and the other has not.
  var TAXI_ACCOUNTS = ["fares", "other-business-income", "fuel", "car-hire", "road-tax-and-insurance", "bank-charges"];
  var SOLE_TRADER_ACCOUNTS = [
    "sales-product-a",
    "sales-product-b",
    "stock-and-materials",
    "direct-costs",
    "directors-wages",
    "light-and-heat",
    "distribution-and-transport",
    "equipment-hire",
    "consumable-materials",
    "travel-and-hotels",
    "motor-expenses",
    "insurance",
    "leasing-charges",
    "bad-debts-expense",
    "goodwill-written-off",
  ];

  // The product whose chart the book is on: its own, or the Taxi Driver's for a Basic Sole Trader
  // book that declares accounts of that chart alone.
  function chartProductOf(product, book) {
    if (product !== "bst") return product;
    var accounts = book.accounts || {};
    var declared = Object.keys(accounts.sales || {}).concat(Object.keys(accounts.purchases || {}));
    function has(some) {
      return declared.some(function (account) {
        return some.indexOf(account) !== -1;
      });
    }
    return has(TAXI_ACCOUNTS) && !has(SOLE_TRADER_ACCOUNTS) ? "taxi" : product;
  }

  /**
   * The book with each account that the lines post to and it does not declare, as a new book on its
   * chart declares it. A file whose lines name an undeclared account is refused.
   * @param {Object} engine
   * @param {string} product
   * @param {Object} book
   * @param {Array} lines
   */
  function withAccountsDeclared(engine, product, book, lines) {
    var missing = [];
    lines.forEach(function (line) {
      [
        [line.sourceJournalID, line.sourceJournalID === "bank" ? null : line.accountMainID],
        ["bank", line["diya-gl:bankAccountID"]],
      ].forEach(function (named) {
        if (named[1] && !((book.accounts || {})[named[0]] || {})[named[1]]) missing.push(named);
      });
    });
    if (missing.length === 0) return book;
    var standard = engine.buildNewBook({
      product: chartProductOf(product, book),
      businessName: "Chart",
      yearEnd: book.documentInfo.periodCoveredEnd,
    }).accounts;
    var accounts = Object.assign({}, book.accounts);
    missing.forEach(function (named) {
      var account = (standard[named[0]] || {})[named[1]];
      if (!account) return;
      accounts[named[0]] = Object.assign({}, accounts[named[0]]);
      accounts[named[0]][named[1]] = account;
    });
    return engine.withAccountsInKeyOrder(Object.assign({}, book, { accounts: accounts }));
  }

  // ============================== the page ==============================

  function radio(name, value, label, checked) {
    var id = name + "-" + value;
    return (
      '<label class="summary-radio" for="' +
      id +
      '"><input type="radio" id="' +
      id +
      '" name="' +
      name +
      '" value="' +
      value +
      '"' +
      (checked ? " checked" : "") +
      " /> " +
      esc(label) +
      "</label>"
    );
  }

  // An amount of money in pounds, with its label. input names the row and the part that typing changes.
  function amountField(id, label, value, input) {
    return (
      '<div class="editable-field summary-amount"><label for="' +
      id +
      '">' +
      esc(label) +
      "</label>" +
      '<span class="summary-money"><span class="summary-pound" aria-hidden="true">£</span>' +
      '<input type="text" inputmode="decimal" autocomplete="off" id="' +
      id +
      '" data-summary-input="' +
      input.row +
      '" data-summary-part="' +
      input.part +
      '" value="' +
      esc(value) +
      '" /></span></div>'
    );
  }

  /**
   * A row split into invoice lines: a date, an invoice number and the kind's amounts for each.
   * @param {{id: string, label: string}} row
   * @param {{items: Array}} entry
   * @param {Object} kind - its splitParts are the amounts, and words.join the way back to totals
   * @param {string} totals - the lines' total in words
   */
  function splitTable(row, entry, kind, totals) {
    var parts = [
      { part: "date", label: "Date", spoken: "date", input: 'type="date"' },
      { part: "reference", label: "Invoice", spoken: "invoice number", input: 'type="text" autocomplete="off"' },
    ].concat(
      kind.splitParts.map(function (amount) {
        return Object.assign({ input: 'type="text" inputmode="decimal" autocomplete="off"' }, amount);
      }),
    );
    function cell(item, index, part) {
      return (
        '<td data-label="' +
        part.label +
        '"><input ' +
        part.input +
        ' id="summary-' +
        row.id +
        "-" +
        index +
        "-" +
        part.part +
        '" aria-label="Line ' +
        (index + 1) +
        " " +
        part.spoken +
        '" data-summary-item="' +
        row.id +
        '" data-summary-index="' +
        index +
        '" data-summary-part="' +
        part.part +
        '" value="' +
        esc(item[part.part]) +
        '" /></td>'
      );
    }
    return (
      '<div class="summary-split">' +
      '<table class="summary-split-table"><caption class="visually-hidden">' +
      esc(row.label) +
      ", one line per invoice</caption><thead><tr>" +
      parts
        .map(function (part) {
          return '<th scope="col">' + part.label + "</th>";
        })
        .join("") +
      '<th scope="col"><span class="visually-hidden">Remove</span></th></tr></thead><tbody>' +
      entry.items
        .map(function (item, index) {
          return (
            "<tr>" +
            parts
              .map(function (part) {
                return cell(item, index, part);
              })
              .join("") +
            '<td><button type="button" class="btn btn-small" data-summary-remove="' +
            row.id +
            '" data-summary-index="' +
            index +
            '" aria-label="Remove line ' +
            (index + 1) +
            " of " +
            esc(row.label) +
            '">Remove</button></td></tr>'
          );
        })
        .join("") +
      "</tbody></table>" +
      '<p class="summary-split-total" aria-live="polite" id="summary-' +
      row.id +
      '-total">' +
      esc(totals) +
      "</p>" +
      '<div class="summary-split-actions">' +
      '<button type="button" class="btn btn-small" data-summary-add-line="' +
      row.id +
      '">Add another line</button>' +
      '<button type="button" class="btn btn-small" data-summary-unsplit="' +
      row.id +
      '">' +
      esc(kind.words.join) +
      "</button>" +
      "</div></div>"
    );
  }

  /**
   * One quick entry on the page.
   * @param {{kind: string, from: string, to: string}} summary - as parseParams gives it
   * @param {Object} host - what the shell lends: manifest, savedBooks(), loadEngine(),
   *   loadSavedBook(bookId), keepBook(book, lines, label, bookId), download(format),
   *   fileWithSubmit(period), openBook(), saveStatus(), residentProPrice, bundlesUrl,
   *   downloadNote, the line under the downloads or "", and onSubmit, true under /accounting/
   * @param {{book: Object, lines: Array, bookId: string|null}} [opened] - a book the address
   *   carried, whose summary lines for the period fill the rows
   */
  function create(summary, host, opened) {
    var kind = KINDS[summary.kind];
    var product = host.manifest.id;
    // What a kind reads and changes. Its own state is in the model beside the shared fields.
    var entry = {
      kind: kind,
      product: product,
      period: summary,
      model: Object.assign(
        {
          screen: "business",
          base: null, // { book, lines, bookId, label } once screen 1 is answered
          entries: {}, // each row's typed text, in the kind's own shape
          answer: null, // the figures of the return, in the kind's own shape
          answerError: null,
          engine: null,
          errors: [],
          saving: false,
          openedError: null, // why the book the address carried cannot take the period
          refusal: null, // once the period is known not to fit: { id, reason, advice, quarters or null, own }
        },
        kind.blank(product),
      ),
    };
    var model = entry.model;
    var root = null;
    var refresh = 0;
    var periodChecked = checkPeriod();
    if (opened) model.openedError = openWithBook(opened);

    // Resolves once the site's list of tax years has answered. A list that cannot be read stops
    // only the check of the years: the engine then says what it could not load.
    function checkPeriod() {
      return import("./bundle-resources.js")
        .then(function (resources) {
          return resources
            .coveredYearsOf(product === "ltd" ? "ltd" : "se")
            .catch(function (failure) {
              console.error("summary-entry.js: " + failure.message);
              return null;
            })
            .then(function (covered) {
              return kind.refusal(product, entry.period, covered, resources.noRatesMessage, host);
            })
            .then(function (refusal) {
              model.refusal = refusal;
              if (refusal) rerender();
              else return checkOpenedBook();
            });
        })
        .catch(function (failure) {
          console.error("summary-entry.js: " + failure.message);
        });
    }

    // Resolves why a book cannot answer the period, or null.
    function periodProblemOf(book) {
      if (!kind.periodProblem) return Promise.resolve(null);
      return host.loadEngine().then(function (loaded) {
        model.engine = loaded.engine;
        return kind.periodProblem(loaded.engine, book, entry.period);
      });
    }

    // The book the address carried opens at once, and goes back to screen 1 when it cannot answer the period.
    function checkOpenedBook() {
      if (!opened || !model.base) return null;
      return periodProblemOf(opened.book).then(function (problem) {
        if (!problem) return;
        model.base = null;
        model.screen = "business";
        model.openedError = problem;
        rerender();
      });
    }

    // Screen 2 for a book: the rows hold the period's summary lines, which saving replaces.
    // Returns why the book cannot take the period, or null.
    function openWithBook(book) {
      var problem = kind.bookProblem(book.book, entry.period);
      if (problem) return problem;
      model.base = { book: book.book, lines: [], bookId: book.bookId, label: book.book.entityInformation.organizationIdentifier };
      model.base.lines = kind.read(entry, book.lines);
      model.screen = "figures";
      refreshAnswer();
      return null;
    }

    function render(into) {
      root = into;
      if (model.refusal) {
        root.innerHTML = renderRefusal(model.refusal);
        bindQuarters(model.refusal.quarters || []);
        return;
      }
      if (model.screen === "business") root.innerHTML = renderBusiness();
      else root.innerHTML = renderFigures();
      bind();
      if (model.openedError) {
        root.querySelector("#summary-business-error").textContent = model.openedError;
        model.openedError = null;
      }
    }

    function rerender(focusId) {
      if (!root) return;
      render(root);
      if (focusId) {
        var target = document.getElementById(focusId);
        if (target) target.focus();
      }
    }

    function heading() {
      return (
        '<p class="summary-period">' +
        esc(kind.periodLine(entry.period)) +
        '</p><p class="summary-intro">' +
        esc(inPeriodWords(kind.intro)) +
        '</p><div id="summary-note">' +
        kind.note(entry) +
        "</div>"
      );
    }

    // ---------------- a period the site cannot work out ----------------

    function renderRefusal(refusal) {
      return (
        '<div class="summary-entry" id="' +
        refusal.id +
        '"><h2 id="summary-heading" tabindex="-1">' +
        esc(kind.heading) +
        '</h2><p class="summary-period">' +
        esc(kind.periodLine(entry.period)) +
        '</p><div role="alert"><p>' +
        esc(refusal.reason) +
        "</p><p>" +
        esc(
          refusal.quarters
            ? kind.words.chooseQuarter
            : refusal.advice || "File this period from the spreadsheet that holds your records for it.",
        ) +
        "</p></div>" +
        (refusal.quarters
          ? renderQuarters(refusal.quarters) +
            "<p>" +
            esc(refusal.own) +
            ", file it from the spreadsheet that holds your records for it.</p>"
          : "") +
        kind.spreadsheetLink(product) +
        "</div>"
      );
    }

    function renderQuarters(quarters) {
      return (
        '<ul class="summary-quarters">' +
        quarters
          .map(function (quarter, index) {
            return '<li><button type="button" class="btn" data-quarter="' + index + '">' + esc(periodWords(quarter)) + "</button></li>";
          })
          .join("") +
        "</ul>"
      );
    }

    function bindQuarters(quarters) {
      Array.prototype.forEach.call(root.querySelectorAll("[data-quarter]"), function (button) {
        button.addEventListener("click", function () {
          useQuarter(quarters[Number(button.getAttribute("data-quarter"))]);
        });
      });
    }

    // Goes on with a quarter in place of the period the address named: in the address too, so a
    // reload keeps it, and with the book the address carried.
    function useQuarter(quarter) {
      entry.period = Object.assign({}, entry.period, quarter);
      var params = new URLSearchParams(global.location.search);
      var address = kind.address(entry.period);
      Object.keys(address).forEach(function (name) {
        params.set(name, address[name]);
      });
      global.history.replaceState(global.history.state, "", global.location.pathname + "?" + params.toString() + global.location.hash);
      model.refusal = null;
      if (opened) model.openedError = openWithBook(opened);
      rerender("summary-heading");
    }

    // ---------------- screen 1: the business ----------------

    function sameProductBooks() {
      return host.savedBooks().filter(function (saved) {
        return saved.product === product;
      });
    }

    // A first VAT period can be longer or shorter than the quarter that the words name.
    function inPeriodWords(words) {
      return kind.isQuarter && !kind.isQuarter(entry.period) ? words.replace("this quarter", "this VAT period") : words;
    }

    function renderOtherPage(other) {
      var query = new URLSearchParams(Object.assign({ summary: kind.id }, kind.address(entry.period)));
      return ' <a href="' + esc(other.page + "?" + query.toString()) + '">' + esc(other.words) + "</a>";
    }

    function renderBusiness() {
      var offers = sameProductBooks();
      return (
        '<div class="summary-entry">' +
        '<h2 id="summary-heading" tabindex="-1">' +
        esc(kind.heading) +
        "</h2>" +
        renderSaveLine() +
        heading() +
        (offers.length
          ? '<section class="summary-offers" aria-labelledby="summary-offers-heading">' +
            '<h3 id="summary-offers-heading">' +
            esc(inPeriodWords("Add this quarter to a book in this browser")) +
            "</h3>" +
            '<ul class="summary-offers-list">' +
            offers
              .map(function (saved) {
                return (
                  '<li><button type="button" class="btn" data-summary-add-to="' +
                  esc(saved.bookId) +
                  '">Add to \u2018' +
                  esc(saved.name) +
                  "\u2019</button>" +
                  (saved.yearEnd ? ' <span class="summary-offer-meta">year end ' + esc(longDate(saved.yearEnd)) + "</span>" : "") +
                  "</li>"
                );
              })
              .join("") +
            "</ul></section>"
          : "") +
        '<form id="summary-business" class="summary-business" novalidate>' +
        "<h3>" +
        (offers.length ? "Or start a new DIYA-GL book" : "Start a DIYA-GL book") +
        "</h3>" +
        '<div class="editable-field"><label for="summary-name">' +
        esc(kind.words.name) +
        "</label>" +
        '<input type="text" id="summary-name" name="businessName" autocomplete="organization" /></div>' +
        '<div class="editable-field"><span class="summary-field-label">Kind of business</span>' +
        '<p class="summary-structure">' +
        esc(kind.structures[product]) +
        kind.otherPages(product).map(renderOtherPage).join("") +
        "</p></div>" +
        '<div class="editable-field"><label for="summary-year-end">Year end</label>' +
        '<p class="field-hint" id="summary-year-end-hint">The last day of the business\'s accounting year.</p>' +
        '<input type="date" id="summary-year-end" name="yearEnd" aria-describedby="summary-year-end-hint" value="' +
        esc(kind.yearEnd(product, entry.period)) +
        '" /></div>' +
        kind.businessFields() +
        '<p id="summary-business-error" class="upload-error" role="alert"></p>' +
        '<div class="summary-actions"><button type="submit" class="btn btn-primary">Continue to the figures</button></div>' +
        "</form>" +
        "</div>"
      );
    }

    function startNewBook(form) {
      var name = form.querySelector("#summary-name").value.trim();
      var yearEnd = form.querySelector("#summary-year-end").value;
      var problems = [];
      if (!name) problems.push("Enter the business name.");
      if (!isRealDate(yearEnd)) problems.push("Enter a real year-end date.");
      problems = problems.concat(kind.businessProblems(form));
      var error = form.querySelector("#summary-business-error");
      if (problems.length) {
        error.textContent = problems.join(" ");
        return;
      }
      error.textContent = "";
      host
        .loadEngine()
        .then(function (loaded) {
          var book = kind.newBook(loaded.engine, { product: product, businessName: name, yearEnd: yearEnd }, form);
          model.engine = loaded.engine;
          var problem =
            kind.yearProblem(book.documentInfo.periodCoveredStart, yearEnd, entry.period) ||
            (kind.periodProblem && kind.periodProblem(loaded.engine, book, entry.period));
          if (problem) throw new Error(problem);
          model.base = { book: book, lines: [], bookId: null, label: name };
          model.screen = "figures";
          rerender("summary-heading");
          refreshAnswer();
        })
        .catch(function (failure) {
          error.textContent = failure && failure.message ? failure.message : String(failure);
        });
    }

    function addToSaved(bookId) {
      function say(problem) {
        var error = root.querySelector("#summary-business-error");
        error.textContent = problem;
        // The books' buttons are above the form, so on a phone its problem can be below the window.
        error.scrollIntoView({ block: "nearest" });
      }
      host
        .loadSavedBook(bookId)
        .then(function (saved) {
          if (!saved) return say("That book is no longer in this browser.");
          if (saved.unreadable) return say(saved.unreadable);
          return periodProblemOf(saved.book).then(function (periodProblem) {
            var problem = periodProblem || openWithBook(saved);
            if (problem) say(problem);
            else rerender("summary-heading");
          });
        })
        .catch(function (failure) {
          say(failure && failure.message ? failure.message : String(failure));
        });
    }

    // ---------------- screen 2 and 3: the figures, then saved ----------------

    function renderFigures() {
      var saved = model.screen === "saved";
      var business = model.base.book.entityInformation.organizationIdentifier;
      return (
        '<div class="summary-entry summary-entry-figures">' +
        '<h2 id="summary-heading" tabindex="-1">' +
        (saved ? savedHeading(business) : esc(business) + ": " + esc(inPeriodWords(kind.words.figures))) +
        "</h2>" +
        renderSaveLine() +
        (saved ? "" : heading()) +
        '<div class="summary-columns">' +
        '<div class="summary-main">' +
        (saved ? renderSaved(business) : renderForm()) +
        "</div>" +
        renderPanel() +
        "</div>" +
        "</div>"
      );
    }

    // The words the header has, on each screen.
    function renderSaveLine() {
      return '<p class="summary-saved-status" id="summary-save-line">' + global.DiyaGlFrame.saveStatusHtml(host.saveStatus()) + "</p>";
    }

    function savedHeading(business) {
      return host.saveStatus().saved ? "Saved in this browser" : esc(business) + ": this browser did not keep the book";
    }

    function renderForm() {
      return (
        '<form id="summary-figures" class="summary-figures" novalidate>' +
        kind.renderRows(entry) +
        '<p class="summary-records">' +
        esc(kind.words.records) +
        "</p>" +
        (model.errors.length
          ? '<ul id="summary-errors" class="summary-errors" role="alert" tabindex="-1">' +
            model.errors
              .map(function (e) {
                return "<li>" + esc(e) + "</li>";
              })
              .join("") +
            "</ul>"
          : '<div id="summary-errors" role="alert"></div>') +
        '<div class="summary-actions">' +
        '<button type="submit" class="btn btn-primary" id="summary-save"' +
        (model.saving ? " disabled" : "") +
        ">Save the book</button>" +
        '<button type="button" class="btn" id="summary-back">Back</button>' +
        "</div>" +
        "</form>"
      );
    }

    function renderPanel() {
      return (
        '<aside class="summary-boxes" aria-labelledby="summary-boxes-heading">' +
        '<h3 id="summary-boxes-heading">' +
        esc(kind.words.panel) +
        "</h3>" +
        '<p class="summary-boxes-lede">' +
        esc(model.screen === "saved" ? kind.words.panelSaved : "Worked out from the figures as you type them.") +
        "</p>" +
        '<div id="summary-boxes-body" aria-live="polite">' +
        renderPanelBody() +
        "</div></aside>"
      );
    }

    function renderPanelBody() {
      if (model.answerError) return '<p class="summary-boxes-error">' + esc(model.answerError) + "</p>";
      if (!model.engine) return '<p class="summary-boxes-lede">' + esc(kind.words.panelWaits) + "</p>";
      return kind.renderAnswer(entry);
    }

    function renderSaved(business) {
      var kept = host.saveStatus().saved;
      var file =
        '<button type="button" class="btn' + (kept ? " btn-primary" : "") + '" id="summary-file">File with DIY Accounting Submit</button>';
      var bookDownload =
        '<button type="button" class="btn' +
        (kept ? "" : " btn-primary") +
        '" data-summary-download="diya-gl-zip">Download your DIYA-GL book (.zip)</button>';
      return (
        (kept ? "" : "<p>Download the book before you close this page.</p>") +
        "<p>" +
        esc(business) +
        "'s DIYA-GL book holds the " +
        esc((kind.periodInSentence || kind.periodLine)(entry.period)) +
        ".</p>" +
        '<div class="summary-saved-actions">' +
        (kept ? file + bookDownload : bookDownload + file) +
        '<button type="button" class="btn" data-summary-download="package">Download as a spreadsheet package (.zip)</button>' +
        "</div>" +
        (host.downloadNote ? '<p class="summary-download-note">' + esc(host.downloadNote) + "</p>" : "") +
        '<p id="summary-file-message" role="status"></p>' +
        '<p><button type="button" class="btn" id="summary-open-book">Open the book</button></p>' +
        '<aside class="summary-pro">Keep this DIYA-GL book in your account with Resident Pro, ' +
        esc(host.residentProPrice) +
        '. <a href="' +
        esc(host.bundlesUrl) +
        '">Resident Pro on DIY Accounting Submit</a></aside>'
      );
    }

    // ---------------- events ----------------

    function bind() {
      var business = root.querySelector("#summary-business");
      if (business) {
        business.addEventListener("submit", function (event) {
          event.preventDefault();
          startNewBook(business);
        });
        kind.bindBusiness(business);
      }
      root.querySelectorAll("[data-summary-add-to]").forEach(function (button) {
        button.addEventListener("click", function () {
          addToSaved(button.getAttribute("data-summary-add-to"));
        });
      });
      var figures = root.querySelector("#summary-figures");
      if (figures) {
        figures.addEventListener("submit", function (event) {
          event.preventDefault();
          save();
        });
        figures.addEventListener("input", onInput);
        figures.addEventListener("change", onChange);
        figures.addEventListener("click", onClick);
      }
      var back = root.querySelector("#summary-back");
      if (back) {
        back.addEventListener("click", function () {
          model.screen = "business";
          model.base = null;
          rerender("summary-heading");
        });
      }
      var file = root.querySelector("#summary-file");
      if (file) {
        file.addEventListener("click", function () {
          var message = root.querySelector("#summary-file-message");
          var filing = kind.words.filing;
          message.textContent = host.onSubmit ? "Working out the figures…" : "Working out the figures for Submit…";
          host.fileWithSubmit(entry.period).then(
            function (opening) {
              if (!opening) {
                message.textContent = "";
              } else if (opening.sameTab) {
                message.textContent = "Opening your " + filing + (host.onSubmit ? "…" : " on Submit…");
              } else {
                message.textContent = (host.onSubmit ? "The " + filing : "Submit") + " opened in a new tab with these figures.";
              }
            },
            function (failure) {
              message.textContent = failure && failure.message ? failure.message : String(failure);
            },
          );
        });
      }
      root.querySelectorAll("[data-summary-download]").forEach(function (button) {
        button.addEventListener("click", function () {
          host.download(button.getAttribute("data-summary-download"));
        });
      });
      var open = root.querySelector("#summary-open-book");
      if (open) open.addEventListener("click", host.openBook);
    }

    function onInput(event) {
      var target = event.target;
      var rowId = target.getAttribute("data-summary-input");
      var itemRow = target.getAttribute("data-summary-item");
      var part = target.getAttribute("data-summary-part");
      if (rowId) model.entries[rowId][part] = target.value;
      else if (itemRow) {
        model.entries[itemRow].items[Number(target.getAttribute("data-summary-index"))][part] = target.value;
        var total = root.querySelector("#summary-" + itemRow + "-total");
        if (total) total.textContent = kind.splitTotal(model.entries[itemRow]);
        if (kind.paintSplit) kind.paintSplit(entry, itemRow, root);
      } else if (!kind.input || !kind.input(entry, target)) return;
      refreshAnswer();
    }

    function onChange(event) {
      if (!kind.change(entry, event.target)) return;
      rerender(event.target.id);
      refreshAnswer();
    }

    function onClick(event) {
      var button = event.target.closest ? event.target.closest("button") : null;
      if (!button) return;
      var split = button.getAttribute("data-summary-split");
      var add = button.getAttribute("data-summary-add-line");
      var remove = button.getAttribute("data-summary-remove");
      var unsplit = button.getAttribute("data-summary-unsplit");
      var amount = kind.splitParts[0].part;
      if (kind.press && kind.press(entry, button)) {
        rerender(kind.focusAfterPress(entry, button));
      } else if (split) {
        model.entries[split] = kind.splitEntry(entry, split);
        rerender("summary-" + split + "-0-reference");
      } else if (add) {
        var items = model.entries[add].items;
        items.push(kind.newItem(entry));
        rerender("summary-" + add + "-" + (items.length - 1) + "-date");
      } else if (remove) {
        var list = model.entries[remove].items;
        list.splice(Number(button.getAttribute("data-summary-index")), 1);
        if (list.length === 0) model.entries[remove] = kind.joinEntry(entry, remove);
        rerender(list.length ? "summary-" + remove + "-" + (list.length - 1) + "-" + amount : kind.firstField(entry, remove));
      } else if (unsplit) {
        model.entries[unsplit] = kind.joinEntry(entry, unsplit);
        rerender(kind.firstField(entry, unsplit));
      } else return;
      refreshAnswer();
    }

    // The figures over the book as saving would write it. A later refresh supersedes an earlier one
    // still working. A kind that shows what the book already holds reads it first (prepare).
    function refreshAnswer() {
      if (!model.base) return Promise.resolve();
      var mine = ++refresh;
      return periodChecked
        .then(function () {
          return model.refusal ? null : host.loadEngine();
        })
        .then(function (loaded) {
          if (!loaded || !model.base) return null;
          model.engine = loaded.engine;
          if (!kind.prepare) return loaded;
          return kind.prepare(entry, loaded).then(function (changed) {
            if (changed && model.screen === "figures") rerender(document.activeElement && document.activeElement.id);
            return loaded;
          });
        })
        .then(function (loaded) {
          if (!loaded || !model.base || mine !== refresh) return null;
          var built = kind.lines(entry);
          model.answerError = built.errors.length ? kind.words.panelStops : null;
          if (built.errors.length) return null;
          return kind.derive(entry, loaded, bookFor(loaded, built.lines), model.base.lines.concat(built.lines));
        })
        .then(
          function (answer) {
            if (mine !== refresh) return;
            model.answer = answer || model.answer;
            paintPanel();
          },
          function (failure) {
            if (mine !== refresh) return;
            model.answerError = failure && failure.message ? failure.message : String(failure);
            paintPanel();
          },
        );
    }

    function paintPanel() {
      var body = root && root.querySelector("#summary-boxes-body");
      if (body) body.innerHTML = renderPanelBody();
      var note = root && root.querySelector("#summary-note");
      if (note) note.innerHTML = kind.note(entry);
      if (root) root.setAttribute("data-summary-boxes", model.answerError ? "error" : model.answer ? "ready" : "empty");
    }

    function bookFor(loaded, written) {
      return withAccountsDeclared(loaded.engine, product, kind.bookToKeep(entry), written);
    }

    function save() {
      var built = kind.lines(entry);
      model.errors = built.errors.slice();
      if (!model.errors.length && built.lines.length === 0 && !(kind.holdsFigures && kind.holdsFigures(entry))) {
        model.errors.push("Enter at least one figure.");
      }
      if (model.errors.length) {
        rerender();
        var list = root.querySelector("#summary-errors");
        if (list) list.focus();
        return;
      }
      model.saving = true;
      var lines = model.base.lines.concat(built.lines);
      rerender();
      host
        .loadEngine()
        .then(function (loaded) {
          return host.keepBook(bookFor(loaded, built.lines), lines, model.base.label, model.base.bookId);
        })
        .then(onKept, function (failure) {
          model.saving = false;
          model.errors = [failure && failure.message ? failure.message : String(failure)];
          rerender();
        });
      function onKept(kept) {
        model.saving = false;
        model.base = { book: kept.book, lines: kept.lines, bookId: kept.bookId, label: model.base.label };
        model.entries = kind.blank(product).entries;
        model.screen = "saved";
        rerender("summary-heading");
        // The figures of the book as it is now kept: the period's lines are the base lines.
        refreshAnswer();
      }
    }

    return { title: kind.title, render: render };
  }

  // ============================== the VAT kind ==============================

  function vatBlankEntries() {
    var entries = {};
    ROWS.forEach(function (row) {
      entries[row.id] = { net: "", vat: "" };
    });
    return entries;
  }

  function renderPlace(place) {
    return (
      '<fieldset class="summary-place"><legend>Where the business trades</legend>' +
      radio("summary-trade", "gb", "Great Britain (England, Scotland, Wales)", place.trade === "gb") +
      radio("summary-trade", "ni", "Northern Ireland, with goods to and from the EU", place.trade === "ni") +
      "</fieldset>"
    );
  }

  function renderVatRow(model, row) {
    var entry = model.entries[row.id];
    var euCosts =
      row.id === "eu-costs" && model.place.trade === "gb"
        ? '<div class="editable-field summary-eu-kind"><label for="summary-eu-costs-kind">What the EU costs are</label>' +
          '<select id="summary-eu-costs-kind">' +
          '<option value="goods"' +
          (model.place.euCosts === "goods" ? " selected" : "") +
          ">Goods, import VAT postponed</option>" +
          '<option value="services"' +
          (model.place.euCosts === "services" ? " selected" : "") +
          ">Services, reverse charge</option>" +
          "</select></div>"
        : "";
    return (
      '<section class="summary-row" aria-labelledby="summary-' +
      row.id +
      '-heading" data-summary-row="' +
      row.id +
      '">' +
      '<h3 id="summary-' +
      row.id +
      '-heading">' +
      esc(row.label) +
      "</h3>" +
      '<p class="summary-row-hint">' +
      esc(rowHint(model.place, row)) +
      "</p>" +
      euCosts +
      (entry.split
        ? splitTable(row, entry, VAT_KIND, vatSplitTotal(entry))
        : '<div class="summary-amounts">' +
          amountField("summary-" + row.id + "-net", "Net total, without VAT", entry.net, { row: row.id, part: "net" }) +
          amountField("summary-" + row.id + "-vat", vatLabel(row), entry.vat, { row: row.id, part: "vat" }) +
          "</div>" +
          '<button type="button" class="btn btn-small" data-summary-split="' +
          row.id +
          '">Add lines</button>') +
      "</section>"
    );
  }

  // The book's own sales and purchases of the period, which the boxes count and no row shows.
  function renderBookLines(entry) {
    var lines = entry.model.base.lines.filter(function (line) {
      return (
        (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") &&
        line.postingDate >= entry.period.from &&
        line.postingDate <= entry.period.to
      );
    });
    if (lines.length === 0) return "";
    var one = lines.length === 1;
    return (
      '<div class="summary-book-lines"><p id="summary-book-lines-note">' +
      (one ? "The book holds another line" : "The book holds " + lines.length + " other lines") +
      " for this period. The boxes count " +
      (one ? "it" : "them") +
      " too, so enter only what the book does not hold yet.</p>" +
      '<details class="summary-held-lines"><summary>The book\'s lines for ' +
      esc(periodWords(entry.period)) +
      " (" +
      lines.length +
      ')</summary><table><thead><tr><th scope="col">Date</th><th scope="col">Line</th><th scope="col">Amount</th></tr></thead><tbody>' +
      lines
        .map(function (line) {
          var account = ((entry.model.base.book.accounts || {})[line.sourceJournalID] || {})[line.accountMainID] || {};
          return (
            "<tr><td>" +
            esc(shortDate(line.postingDate)) +
            "</td><td>" +
            esc(line.detailComment || line.lineItemComment || account.accountMainDescription || line.accountMainID) +
            "</td><td>" +
            esc((line.documentType === "credit-note" ? "-£" : "£") + money(line.amount)) +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table></details></div>"
    );
  }

  function rowHint(place, row) {
    var gb = place.trade === "gb";
    if (row.id === "eu-sales") return gb ? row.hint + " Zero rated: box 6 only." : row.hint + " Goods dispatched: boxes 6 and 8.";
    if (row.id === "eu-costs") {
      if (!gb) return row.hint + " Goods acquired: the VAT in boxes 2 and 4, the value in boxes 7 and 9.";
      return place.euCosts === "goods"
        ? row.hint + " Import VAT postponed: the VAT in boxes 1 and 4, the value in box 7."
        : row.hint + " Reverse charge: the VAT in boxes 1 and 4, the value in boxes 6 and 7.";
    }
    return row.hint;
  }

  function vatLabel(row) {
    return row.id === "eu-costs" ? "VAT you account for" : "VAT total";
  }

  function vatSplitTotal(entry) {
    var totals = splitTotals(entry);
    return totals
      ? "Lines total: £" + money(pounds(totals.net)) + " net, £" + money(pounds(totals.vat)) + " VAT"
      : "Lines total: check each amount";
  }

  // Under the Flat Rate Scheme box 7 holds only capital goods and EU purchases (VAT Notice
  // 700/12 section 4.1). The quick entry has no capital goods row, so box 7 says where one goes.
  var FLAT_RATE_BOX7_NOTE =
    "On the Flat Rate Scheme, box 7 counts only EU purchases and capital goods: enter equipment bought for £2,000 or more including VAT as a line of the book.";

  // The Flat Rate Scheme of the book in the period, with its percentage, or null for the
  // percentage when it changes in the period or the book states none. Null off the scheme.
  function schemeInPeriod(entry) {
    var model = entry.model;
    var scheme = model.base && model.engine ? model.engine.flatRateSchemeOf(model.base.book) : null;
    if (!scheme) return null;
    var first = scheme.percentOn(entry.period.from);
    var last = scheme.percentOn(entry.period.to);
    if (scheme.stated && first === 0 && last === 0) return null;
    return { percent: scheme.stated && first === last ? first : null };
  }

  var VAT_KIND = {
    id: "vat",
    title: "VAT quick entry",
    heading: "Your VAT return from your totals",
    intro:
      "Enter this quarter's totals. Each total becomes a line in a DIYA-GL book: one business's sales, purchases and bank lines. This browser keeps the book once you save it.",
    words: {
      figures: "this quarter's totals",
      chooseQuarter: "Choose the three months you want to enter:",
      panel: "Your VAT return",
      panelSaved: "The return the book gives for this period.",
      panelWaits: "Working out the boxes…",
      panelStops: "The boxes show once each amount is in pounds and pence.",
      filing: "VAT return",
      join: "Enter one total instead",
      name: "Business name",
      records: "HMRC asks for a record of each sale and each purchase. Add a line for each invoice when you have them.",
    },
    structures: { se: "Sole trader (Self Employed)", ltd: "Limited company" },
    splitParts: [
      { part: "net", label: "Net", spoken: "net" },
      { part: "vat", label: "VAT", spoken: "VAT" },
    ],
    takes: function (manifest) {
      return manifest.vatQuickEntry === true;
    },
    parse: parseVatPeriod,
    // Every period here ends on the last day of a month.
    isQuarter: function (period) {
      var from = period.from.split("-").map(Number);
      var to = period.to.split("-").map(Number);
      return from[2] === 1 && to[0] * 12 + to[1] - (from[0] * 12 + from[1]) === 2;
    },
    address: function (period) {
      return { from: period.from, to: period.to };
    },
    periodLine: function (period) {
      return "VAT period " + longDate(period.from) + " to " + longDate(period.to);
    },
    note: function (entry) {
      var scheme = schemeInPeriod(entry);
      if (!scheme) return "";
      var percent = scheme.percent;
      return (
        '<p class="summary-flat-note">Flat Rate Scheme at ' +
        esc(percent === null ? "the percentage your records hold for each date" : percent + "%") +
        ": box 1 is that percentage of your sales including VAT, and box 4 holds only equipment bought for £2,000 or more including VAT.</p>"
      );
    },
    refusal: function (product, period, covered, noRatesMessage, host) {
      return (
        yearRefusal(product, period, covered, noRatesMessage) ||
        host.loadEngine().then(function (loaded) {
          return periodRefusal(product, period, covered, noRatesMessage, loaded.engine);
        })
      );
    },
    periodProblem: bookPeriodProblem,
    spreadsheetLink: function (product) {
      return (
        '<p><a href="' +
        esc(
          global.DIYA_GL_CLOUD_CONFIG.submitOrigin +
            "/vat-return-from-a-spreadsheet.html?utm_source=diya-gl&utm_medium=summary-entry&utm_campaign=" +
            product,
        ) +
        '">How to file a VAT return from a spreadsheet</a></p>'
      );
    },
    otherPages: function (product) {
      return product === "se"
        ? [{ page: "ltd.html", words: "A limited company? Use the Company page." }]
        : [{ page: "se.html", words: "A sole trader? Use the Self Employed page." }];
    },
    yearEnd: function (product, period) {
      return defaultYearEnd(product, period.to);
    },
    businessFields: function () {
      return (
        '<div class="editable-field editable-field-checkbox"><label for="summary-vat-registered">' +
        '<input type="checkbox" id="summary-vat-registered" name="vatRegistered" checked /> VAT registered</label></div>' +
        '<div class="editable-field editable-field-checkbox"><label for="summary-flat-rate">' +
        '<input type="checkbox" id="summary-flat-rate" name="vatFlatRateScheme" /> I use the Flat Rate Scheme</label></div>' +
        '<div class="editable-field" id="summary-flat-rate-percent-field" hidden><label for="summary-flat-rate-percent">Flat rate percentage</label>' +
        '<p class="field-hint" id="summary-flat-rate-percent-hint">Only for the Flat Rate Scheme: the percentage HMRC gave the business, such as 12.5. In the first year of VAT registration, take 1 off it.</p>' +
        '<input type="text" inputmode="decimal" autocomplete="off" id="summary-flat-rate-percent" name="vatFlatRatePercent" aria-describedby="summary-flat-rate-percent-hint" /></div>'
      );
    },
    // The percentage is asked for only once the business says it uses the scheme.
    bindBusiness: function (form) {
      var flatRate = form.querySelector("#summary-flat-rate");
      flatRate.addEventListener("change", function () {
        form.querySelector("#summary-flat-rate-percent-field").hidden = !flatRate.checked;
      });
    },
    businessProblems: function (form) {
      var problems = [];
      if (!form.querySelector("#summary-vat-registered").checked) {
        problems.push("A VAT return is for a VAT registered business: tick VAT registered.");
      }
      if (
        form.querySelector("#summary-flat-rate").checked &&
        flatRatePercent(form.querySelector("#summary-flat-rate-percent").value) === null
      ) {
        problems.push("Enter the flat rate percentage, such as 12.5, up to 16.5.");
      }
      return problems;
    },
    newBook: function (engine, business, form) {
      var book = engine.buildNewBook(Object.assign({ vatRegistered: true }, business));
      if (form.querySelector("#summary-flat-rate").checked) {
        book.entityInformation["diya-gl:vatFlatRateScheme"] = true;
        book.entityInformation["diya-gl:vatFlatRatePercent"] = flatRatePercent(form.querySelector("#summary-flat-rate-percent").value);
      }
      return book;
    },
    yearProblem: function (start, yearEnd, period) {
      if (period.to >= start && period.to <= yearEnd) return null;
      return "The VAT period ends " + longDate(period.to) + ", outside a year from " + longDate(start) + " to " + longDate(yearEnd) + ".";
    },
    // Why a book cannot take this period's totals, or null when it can.
    bookProblem: function (book, period) {
      var info = book.documentInfo || {};
      var name = book.entityInformation.organizationIdentifier;
      if (book.entityInformation["diya-gl:vatRegistered"] !== true) {
        return name + "'s book is not VAT registered, so it makes no VAT return.";
      }
      if (period.to >= info.periodCoveredStart && period.to <= info.periodCoveredEnd) return null;
      return (
        name +
        "'s book covers " +
        longDate(info.periodCoveredStart) +
        " to " +
        longDate(info.periodCoveredEnd) +
        ", which does not hold the VAT period ending " +
        longDate(period.to) +
        "."
      );
    },
    blank: function () {
      return { entries: vatBlankEntries(), place: { trade: "gb", euCosts: "goods" } };
    },
    // Fills the rows from the period's summary lines, and gives the book's other lines.
    read: function (entry, lines) {
      var read = summaryFromLines(lines, entry.period, entry.product);
      entry.model.entries = read.entries;
      entry.model.place = read.place;
      return read.others;
    },
    renderRows: function (entry) {
      return (
        renderPlace(entry.model.place) +
        '<div class="summary-rows">' +
        ROWS.map(function (row) {
          return renderVatRow(entry.model, row);
        }).join("") +
        "</div>" +
        renderBookLines(entry)
      );
    },
    lines: function (entry) {
      return linesFromRows(entry.model.entries, entry.model.place, entry.period, entry.product, entry.model.base.lines);
    },
    bookToKeep: function (entry) {
      return entry.model.base.book;
    },
    derive: function (entry, loaded, book, lines) {
      return loaded.engine
        .deriveVatReturn(book, lines, { periodEnd: entry.period.to, periodStart: entry.period.from, resources: loaded.resources })
        .then(function (answer) {
          return answer.boxes;
        });
    },
    renderAnswer: function (entry) {
      var engine = entry.model.engine;
      var boxes = entry.model.answer;
      var flatRate = schemeInPeriod(entry) !== null;
      return (
        '<dl class="summary-box-list">' +
        engine.VAT_RETURN_BOXES.map(function (b) {
          return (
            '<div class="summary-box' +
            (b.box === 5 ? " summary-box-net" : "") +
            '" data-box="' +
            b.box +
            '"><dt><span class="box-chip">' +
            b.box +
            "</span> " +
            esc(b.label) +
            '</dt><dd class="summary-box-amount">' +
            esc(engine.formatVatBox(b.box, boxes ? boxes[b.name] : 0)) +
            "</dd>" +
            (flatRate && b.box === 7 ? '<dd class="summary-box-note">' + esc(FLAT_RATE_BOX7_NOTE) + "</dd>" : "") +
            "</div>"
          );
        }).join("") +
        "</dl>"
      );
    },
    change: function (entry, target) {
      if (target.name === "summary-trade") entry.model.place.trade = target.value;
      else if (target.id === "summary-eu-costs-kind") entry.model.place.euCosts = target.value;
      else return false;
      return true;
    },
    splitTotal: vatSplitTotal,
    splitEntry: function (entry, rowId) {
      var typed = entry.model.entries[rowId];
      return { split: true, items: [{ date: entry.period.to, reference: "", net: typed.net, vat: typed.vat }] };
    },
    newItem: function (entry) {
      return { date: entry.period.to, reference: "", net: "", vat: "" };
    },
    joinEntry: function (entry, rowId) {
      var totals = splitTotals(entry.model.entries[rowId]) || { net: 0, vat: 0 };
      return { net: amountText(totals.net), vat: amountText(totals.vat) };
    },
    firstField: function (entry, rowId) {
      return "summary-" + rowId + "-net";
    },
  };
  addKind(VAT_KIND);

  global.DiyaGlSummaryEntry = {
    ROWS: ROWS,
    addKind: addKind,
    parseParams: parseParams,
    whenOffered: whenOffered,
    defaultYearEnd: defaultYearEnd,
    linesFromRows: linesFromRows,
    summaryFromLines: summaryFromLines,
    periodRefusal: periodRefusal,
    create: create,
    // What a kind in a file of its own is written with.
    parts: {
      esc: esc,
      isRealDate: isRealDate,
      longDate: longDate,
      shortDate: shortDate,
      chartProductOf: chartProductOf,
      withAccountsDeclared: withAccountsDeclared,
      periodWords: periodWords,
      pence: pence,
      pounds: pounds,
      money: money,
      amountText: amountText,
      radio: radio,
      amountField: amountField,
      splitTable: splitTable,
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
