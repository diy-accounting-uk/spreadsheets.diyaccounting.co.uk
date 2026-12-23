// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/summary-entry.js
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
// points to filing from a spreadsheet, one that does not end on a month end offers the
// quarters that end on the month ends next to it, and one that ends on a month end and is not
// three months offers the quarter that ends that day.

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
    se: { "uk-sales": "4000", "eu-sales": "4001", "uk-costs": "5000", "eu-costs": "5000" },
    ltd: { "uk-sales": "4000", "eu-sales": "4001", "uk-costs": "5000", "eu-costs": "5000" },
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

  /**
   * The quick entry the address asks for, or null when it asks for none.
   * @param {string} search - location.search
   * @returns {null|{kind: string, from: string, to: string}|{error: string}}
   */
  function parseParams(search) {
    var params = new URLSearchParams(search);
    var kind = params.get("summary");
    if (kind === null) return null;
    if (kind !== "vat") return { error: 'This page enters VAT quarter totals only (summary=vat), not "' + kind + '".' };
    var from = params.get("from");
    var to = params.get("to");
    if (!isRealDate(from) || !isRealDate(to) || from > to) {
      return { error: "The link names no VAT period: it needs from= and to= dates, such as from=2026-04-01&to=2026-06-30." };
    }
    return { kind: kind, from: from, to: to };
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

  // The day `months` month ends on from the month of a date: 0 is the end of its own month.
  function monthEndFrom(iso, months) {
    var parts = iso.split("-").map(Number);
    return new Date(Date.UTC(parts[0], parts[1] + months, 0)).toISOString().slice(0, 10);
  }

  // The three months that end on a month end.
  function quarterEnding(monthEnd) {
    return { from: monthEndFrom(monthEnd, -2).slice(0, 8) + "01", to: monthEnd };
  }

  /**
   * Why the site cannot work out a period, or null when it can.
   * @param {string} product - se or ltd
   * @param {{from: string, to: string}} period
   * @param {{first: number, last: number}|null} covered - the years the site holds rates for, or
   *   null when its list could not be read
   * @param {function(string, number, object): string} noRatesMessage - bundle-resources.js's own
   * @returns {null|{id: string, reason: string, quarters: Array|null, own?: string}} own opens the
   *   sentence for a person whose period is the one the address names
   */
  function periodRefusal(product, period, covered, noRatesMessage) {
    var first = covered && firstCoveredYear(product, covered.first);
    var lastDay = covered && lastCoveredDay(product, covered.last);
    if (covered && period.to < first.start) {
      return {
        id: "summary-too-early",
        reason: "This page covers VAT periods from " + first.words + ". Your period ends before that.",
        quarters: null,
      };
    }
    if (covered && period.to > lastDay) {
      var year = Number(period.to.slice(0, 4)) - (period.to.slice(5) < first.start.slice(5) ? 1 : 0);
      return { id: "summary-too-late", reason: noRatesMessage(product, year, covered), quarters: null };
    }
    if (period.to === monthEndFrom(period.to, 0)) {
      var quarter = quarterEnding(period.to);
      if (period.from === quarter.from) return null;
      return {
        id: "summary-not-three-months",
        reason:
          "This page works out VAT periods of three whole months, and " +
          longDate(period.from) +
          " to " +
          longDate(period.to) +
          " is not one.",
        quarters: [quarter],
        own: "If your VAT period does run from " + longDate(period.from) + " to " + longDate(period.to),
      };
    }
    return {
      id: "summary-not-month-end",
      reason: "This page works out VAT periods that end on the last day of a month, and " + longDate(period.to) + " is not one.",
      quarters: [monthEndFrom(period.to, -1), monthEndFrom(period.to, 0)]
        .filter(function (monthEnd) {
          return !covered || (monthEnd >= first.start && monthEnd <= lastDay);
        })
        .map(quarterEnding),
      own: "If your VAT period does end on " + longDate(period.to),
    };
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

  // ============================== the page ==============================

  /**
   * One quick entry on the page.
   * @param {{kind: string, from: string, to: string}} period
   * @param {Object} host - what the shell lends: manifest, savedBooks(), loadEngine(),
   *   loadSavedBook(bookId), keepBook(book, lines, label, bookId), download(format),
   *   fileWithSubmit(period), openBook(), saveStatus(), residentProPrice, bundlesUrl,
   *   downloadNote, the line under the downloads or "", and onSubmit, true under /accounting/
   * @param {{book: Object, lines: Array, bookId: string|null}} [opened] - a book the address
   *   carried, whose summary lines for the period fill the rows
   */
  function create(period, host, opened) {
    var product = host.manifest.id;
    var model = {
      screen: "business",
      base: null, // { book, lines, bookId, label } once screen 1 is answered
      entries: {},
      place: { trade: "gb", euCosts: "goods" },
      boxes: null,
      boxesError: null,
      engine: null,
      errors: [],
      saving: false,
      openedError: null, // why the book the address carried cannot take the period
      refusal: null, // once the period is known not to fit: { id, reason, quarters or null, own }
    };
    ROWS.forEach(function (row) {
      model.entries[row.id] = { net: "", vat: "" };
    });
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
            .coveredYearsOf(product)
            .catch(function (failure) {
              console.error("summary-entry.js: " + failure.message);
              return null;
            })
            .then(function (covered) {
              model.refusal = periodRefusal(product, period, covered, resources.noRatesMessage);
              if (model.refusal) rerender();
            });
        })
        .catch(function (failure) {
          console.error("summary-entry.js: " + failure.message);
        });
    }

    // Screen 2 for a book: the rows hold the period's summary lines, which saving replaces.
    // Returns why the book cannot take the period, or null.
    function openWithBook(book) {
      var problem = bookProblem(book.book);
      if (problem) return problem;
      var read = summaryFromLines(book.lines, period, product);
      model.base = { book: book.book, lines: read.others, bookId: book.bookId, label: book.book.entityInformation.organizationIdentifier };
      model.entries = read.entries;
      model.place = read.place;
      model.screen = "figures";
      refreshBoxes();
      return null;
    }

    // Why a book cannot take this period's totals, or null when it can.
    function bookProblem(book) {
      var info = book.documentInfo || {};
      var name = book.entityInformation.organizationIdentifier;
      if (book.entityInformation["diya-gl:vatRegistered"] !== true)
        return name + "'s book is not VAT registered, so it makes no VAT return.";
      if (period.to < info.periodCoveredStart || period.to > info.periodCoveredEnd) {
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
      }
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
      var entity = model.base ? model.base.book.entityInformation : {};
      var flat =
        entity["diya-gl:vatFlatRateScheme"] === true
          ? '<p class="summary-flat-note">Flat Rate Scheme at ' +
            esc(
              entity["diya-gl:vatFlatRatePercent"] === undefined
                ? "the percentage your records hold for each date"
                : entity["diya-gl:vatFlatRatePercent"] + "%",
            ) +
            ": box 1 is that percentage of your sales including VAT, and box 4 holds only equipment bought for £2,000 or more including VAT.</p>"
          : "";
      return (
        '<p class="summary-period">VAT period ' +
        esc(longDate(period.from)) +
        " to " +
        esc(longDate(period.to)) +
        "</p>" +
        "<p class=\"summary-intro\">Enter this quarter's totals. Each total becomes a line in a DIYA-GL book: one business's sales, purchases and bank lines. This browser keeps the book once you save it.</p>" +
        flat
      );
    }

    // ---------------- a period the site cannot work out ----------------

    function renderRefusal(refusal) {
      return (
        '<div class="summary-entry" id="' +
        refusal.id +
        '">' +
        '<h2 id="summary-heading" tabindex="-1">Your VAT return from your totals</h2>' +
        '<p class="summary-period">VAT period ' +
        esc(longDate(period.from)) +
        " to " +
        esc(longDate(period.to)) +
        "</p>" +
        '<div role="alert"><p>' +
        esc(refusal.reason) +
        "</p><p>" +
        (refusal.quarters
          ? "Choose the three months you want to enter:"
          : "File this period from the spreadsheet that holds your records for it.") +
        "</p></div>" +
        (refusal.quarters
          ? renderQuarters(refusal.quarters) +
            "<p>" +
            esc(refusal.own) +
            ", file it from the spreadsheet that holds your records for it.</p>"
          : "") +
        renderSpreadsheetLink() +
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
      period = { kind: period.kind, from: quarter.from, to: quarter.to };
      var params = new URLSearchParams(global.location.search);
      params.set("from", quarter.from);
      params.set("to", quarter.to);
      global.history.replaceState(global.history.state, "", global.location.pathname + "?" + params.toString() + global.location.hash);
      model.refusal = null;
      if (opened) model.openedError = openWithBook(opened);
      rerender("summary-heading");
    }

    function renderSpreadsheetLink() {
      var submitOrigin = global.DIYA_GL_CLOUD_CONFIG.submitOrigin;
      return (
        '<p><a href="' +
        esc(submitOrigin + "/vat-return-from-a-spreadsheet.html?utm_source=diya-gl&utm_medium=summary-entry&utm_campaign=" + product) +
        '">How to file a VAT return from a spreadsheet</a></p>'
      );
    }

    // ---------------- screen 1: the business ----------------

    function sameProductBooks() {
      return host.savedBooks().filter(function (saved) {
        return saved.product === product;
      });
    }

    function renderBusiness() {
      var offers = sameProductBooks();
      var structure = product === "se" ? "Sole trader (Self Employed)" : "Limited company";
      var other = product === "se" ? "ltd.html" : "se.html";
      var otherWords = product === "se" ? "A limited company? Use the Company page." : "A sole trader? Use the Self Employed page.";
      return (
        '<div class="summary-entry">' +
        '<h2 id="summary-heading" tabindex="-1">Your VAT return from your totals</h2>' +
        renderSaveLine() +
        heading() +
        (offers.length
          ? '<section class="summary-offers" aria-labelledby="summary-offers-heading">' +
            '<h3 id="summary-offers-heading">Add this quarter to a book in this browser</h3>' +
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
        '<div class="editable-field"><label for="summary-name">Business name</label>' +
        '<input type="text" id="summary-name" name="businessName" autocomplete="organization" /></div>' +
        '<div class="editable-field"><span class="summary-field-label">Kind of business</span>' +
        '<p class="summary-structure">' +
        esc(structure) +
        ' <a href="' +
        esc(other + "?summary=vat&from=" + period.from + "&to=" + period.to) +
        '">' +
        esc(otherWords) +
        "</a></p></div>" +
        '<div class="editable-field"><label for="summary-year-end">Year end</label>' +
        '<p class="field-hint" id="summary-year-end-hint">The last day of the business\'s accounting year.</p>' +
        '<input type="date" id="summary-year-end" name="yearEnd" aria-describedby="summary-year-end-hint" value="' +
        esc(defaultYearEnd(product, period.to)) +
        '" /></div>' +
        '<div class="editable-field editable-field-checkbox"><label for="summary-vat-registered">' +
        '<input type="checkbox" id="summary-vat-registered" name="vatRegistered" checked /> VAT registered</label></div>' +
        '<div class="editable-field editable-field-checkbox"><label for="summary-flat-rate">' +
        '<input type="checkbox" id="summary-flat-rate" name="vatFlatRateScheme" /> I use the Flat Rate Scheme</label></div>' +
        '<div class="editable-field" id="summary-flat-rate-percent-field" hidden><label for="summary-flat-rate-percent">Flat rate percentage</label>' +
        '<p class="field-hint" id="summary-flat-rate-percent-hint">Only for the Flat Rate Scheme: the percentage HMRC gave the business, such as 12.5. In the first year of VAT registration, take 1 off it.</p>' +
        '<input type="text" inputmode="decimal" autocomplete="off" id="summary-flat-rate-percent" name="vatFlatRatePercent" aria-describedby="summary-flat-rate-percent-hint" /></div>' +
        '<p id="summary-business-error" class="upload-error" role="alert"></p>' +
        '<div class="summary-actions"><button type="submit" class="btn btn-primary">Continue to the figures</button></div>' +
        "</form>" +
        "</div>"
      );
    }

    function startNewBook(form) {
      var name = form.querySelector("#summary-name").value.trim();
      var yearEnd = form.querySelector("#summary-year-end").value;
      var registered = form.querySelector("#summary-vat-registered").checked;
      var flatRate = form.querySelector("#summary-flat-rate").checked;
      var flatPercent = flatRatePercent(form.querySelector("#summary-flat-rate-percent").value);
      var problems = [];
      if (!name) problems.push("Enter the business name.");
      if (!isRealDate(yearEnd)) problems.push("Enter a real year-end date.");
      if (!registered) problems.push("A VAT return is for a VAT registered business: tick VAT registered.");
      if (flatRate && flatPercent === null) problems.push("Enter the flat rate percentage, such as 12.5, up to 16.5.");
      var error = form.querySelector("#summary-business-error");
      if (problems.length) {
        error.textContent = problems.join(" ");
        return;
      }
      error.textContent = "";
      host
        .loadEngine()
        .then(function (loaded) {
          var book = loaded.engine.buildNewBook({ product: product, businessName: name, yearEnd: yearEnd, vatRegistered: true });
          if (flatRate) {
            book.entityInformation["diya-gl:vatFlatRateScheme"] = true;
            book.entityInformation["diya-gl:vatFlatRatePercent"] = flatPercent;
          }
          var start = book.documentInfo.periodCoveredStart;
          if (period.to < start || period.to > yearEnd) {
            throw new Error(
              "The VAT period ends " + longDate(period.to) + ", outside a year from " + longDate(start) + " to " + longDate(yearEnd) + ".",
            );
          }
          model.base = { book: book, lines: [], bookId: null, label: name };
          model.screen = "figures";
          rerender("summary-heading");
          refreshBoxes();
        })
        .catch(function (failure) {
          error.textContent = failure && failure.message ? failure.message : String(failure);
        });
    }

    function addToSaved(bookId) {
      host.loadSavedBook(bookId).then(function (saved) {
        var error = root.querySelector("#summary-business-error");
        if (!saved) {
          error.textContent = "That book is no longer in this browser.";
          return;
        }
        var problem = openWithBook(saved);
        if (problem) {
          error.textContent = problem;
          return;
        }
        rerender("summary-heading");
      });
    }

    // ---------------- screen 2 and 3: the figures, then saved ----------------

    function renderFigures() {
      var saved = model.screen === "saved";
      var business = model.base.book.entityInformation.organizationIdentifier;
      return (
        '<div class="summary-entry summary-entry-figures">' +
        '<h2 id="summary-heading" tabindex="-1">' +
        (saved ? savedHeading(business) : esc(business) + ": this quarter's totals") +
        "</h2>" +
        renderSaveLine() +
        (saved ? "" : heading()) +
        '<div class="summary-columns">' +
        '<div class="summary-main">' +
        (saved ? renderSaved(business) : renderRows()) +
        "</div>" +
        renderBoxesPanel() +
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

    function renderPlace() {
      var place = model.place;
      return (
        '<fieldset class="summary-place"><legend>Where the business trades</legend>' +
        radio("summary-trade", "gb", "Great Britain (England, Scotland, Wales)", place.trade === "gb") +
        radio("summary-trade", "ni", "Northern Ireland, with goods to and from the EU", place.trade === "ni") +
        "</fieldset>"
      );
    }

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

    function renderRows() {
      return (
        '<form id="summary-figures" class="summary-figures" novalidate>' +
        renderPlace() +
        '<div class="summary-rows">' +
        ROWS.map(renderRow).join("") +
        "</div>" +
        '<p class="summary-records">HMRC asks for a record of each sale and each purchase. Add a line for each invoice when you have them.</p>' +
        (model.errors.length
          ? '<ul id="summary-errors" class="summary-errors" role="alert">' +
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

    function renderRow(row) {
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
      var totals = entry.split ? splitTotals(entry) : null;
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
        esc(rowHint(row)) +
        "</p>" +
        euCosts +
        (entry.split
          ? renderSplit(row, entry, totals)
          : '<div class="summary-amounts">' +
            amountField("summary-" + row.id + "-net", "Net total, without VAT", entry.net, row.id, "net") +
            amountField("summary-" + row.id + "-vat", vatLabel(row), entry.vat, row.id, "vat") +
            "</div>" +
            '<button type="button" class="btn btn-small" data-summary-split="' +
            row.id +
            '">Add lines</button>') +
        "</section>"
      );
    }

    function rowHint(row) {
      var gb = model.place.trade === "gb";
      if (row.id === "eu-sales") return gb ? row.hint + " Zero rated: box 6 only." : row.hint + " Goods dispatched: boxes 6 and 8.";
      if (row.id === "eu-costs") {
        if (!gb) return row.hint + " Goods acquired: the VAT in boxes 2 and 4, the value in boxes 7 and 9.";
        return model.place.euCosts === "goods"
          ? row.hint + " Import VAT postponed: the VAT in boxes 1 and 4, the value in box 7."
          : row.hint + " Reverse charge: the VAT in boxes 1 and 4, the value in boxes 6 and 7.";
      }
      return row.hint;
    }

    function vatLabel(row) {
      return row.id === "eu-costs" ? "VAT you account for" : "VAT total";
    }

    function amountField(id, label, value, rowId, part) {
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
        rowId +
        '" data-summary-part="' +
        part +
        '" value="' +
        esc(value) +
        '" /></span></div>'
      );
    }

    function renderSplit(row, entry, totals) {
      return (
        '<div class="summary-split">' +
        '<table class="summary-split-table"><caption class="visually-hidden">' +
        esc(row.label) +
        ", one line per invoice</caption>" +
        '<thead><tr><th scope="col">Date</th><th scope="col">Invoice</th><th scope="col">Net</th><th scope="col">VAT</th><th scope="col"><span class="visually-hidden">Remove</span></th></tr></thead><tbody>' +
        entry.items
          .map(function (item, index) {
            var base = "summary-" + row.id + "-" + index;
            var n = index + 1;
            return (
              "<tr>" +
              '<td data-label="Date"><input type="date" id="' +
              base +
              '-date" aria-label="Line ' +
              n +
              ' date" data-summary-item="' +
              row.id +
              '" data-summary-index="' +
              index +
              '" data-summary-part="date" value="' +
              esc(item.date) +
              '" /></td>' +
              '<td data-label="Invoice"><input type="text" autocomplete="off" id="' +
              base +
              '-reference" aria-label="Line ' +
              n +
              ' invoice number" data-summary-item="' +
              row.id +
              '" data-summary-index="' +
              index +
              '" data-summary-part="reference" value="' +
              esc(item.reference) +
              '" /></td>' +
              '<td data-label="Net"><input type="text" inputmode="decimal" autocomplete="off" id="' +
              base +
              '-net" aria-label="Line ' +
              n +
              ' net" data-summary-item="' +
              row.id +
              '" data-summary-index="' +
              index +
              '" data-summary-part="net" value="' +
              esc(item.net) +
              '" /></td>' +
              '<td data-label="VAT"><input type="text" inputmode="decimal" autocomplete="off" id="' +
              base +
              '-vat" aria-label="Line ' +
              n +
              ' VAT" data-summary-item="' +
              row.id +
              '" data-summary-index="' +
              index +
              '" data-summary-part="vat" value="' +
              esc(item.vat) +
              '" /></td>' +
              '<td><button type="button" class="btn btn-small" data-summary-remove="' +
              row.id +
              '" data-summary-index="' +
              index +
              '" aria-label="Remove line ' +
              n +
              " of " +
              esc(row.label) +
              '">Remove</button></td>' +
              "</tr>"
            );
          })
          .join("") +
        "</tbody></table>" +
        '<p class="summary-split-total" aria-live="polite" id="summary-' +
        row.id +
        '-total">' +
        (totals
          ? "Lines total: £" + money(pounds(totals.net)) + " net, £" + money(pounds(totals.vat)) + " VAT"
          : "Lines total: check each amount") +
        "</p>" +
        '<div class="summary-split-actions">' +
        '<button type="button" class="btn btn-small" data-summary-add-line="' +
        row.id +
        '">Add another line</button>' +
        '<button type="button" class="btn btn-small" data-summary-unsplit="' +
        row.id +
        '">Enter one total instead</button>' +
        "</div></div>"
      );
    }

    function renderBoxesPanel() {
      var boxes = model.boxes;
      return (
        '<aside class="summary-boxes" aria-labelledby="summary-boxes-heading">' +
        '<h3 id="summary-boxes-heading">Your VAT return</h3>' +
        '<p class="summary-boxes-lede">' +
        (model.screen === "saved" ? "The return the book gives for this period." : "Worked out from the figures as you type them.") +
        "</p>" +
        '<div id="summary-boxes-body" aria-live="polite">' +
        renderBoxesBody(boxes) +
        "</div></aside>"
      );
    }

    // Under the Flat Rate Scheme box 7 holds only capital goods and EU purchases (VAT Notice
    // 700/12 section 4.1). The quick entry has no capital goods row, so box 7 says where one goes.
    var FLAT_RATE_BOX7_NOTE =
      "On the Flat Rate Scheme, box 7 counts only EU purchases and capital goods: enter equipment bought for £2,000 or more including VAT as a line of the book.";

    function renderBoxesBody(boxes) {
      if (model.boxesError) return '<p class="summary-boxes-error">' + esc(model.boxesError) + "</p>";
      if (!model.engine) return '<p class="summary-boxes-lede">Working out the boxes…</p>';
      var entity = model.base ? model.base.book.entityInformation : {};
      var flatRate = entity["diya-gl:vatFlatRateScheme"] === true;
      return (
        '<dl class="summary-box-list">' +
        model.engine.VAT_RETURN_BOXES.map(function (b) {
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
            esc(model.engine.formatVatBox(b.box, boxes ? boxes[b.name] : 0)) +
            "</dd>" +
            (flatRate && b.box === 7 ? '<dd class="summary-box-note">' + esc(FLAT_RATE_BOX7_NOTE) + "</dd>" : "") +
            "</div>"
          );
        }).join("") +
        "</dl>"
      );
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
        "'s DIYA-GL book holds the VAT period " +
        esc(longDate(period.from)) +
        " to " +
        esc(longDate(period.to)) +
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
        // The percentage is asked for only once the business says it uses the scheme.
        var flatRate = business.querySelector("#summary-flat-rate");
        flatRate.addEventListener("change", function () {
          business.querySelector("#summary-flat-rate-percent-field").hidden = !flatRate.checked;
        });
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
          message.textContent = host.onSubmit ? "Working out the figures…" : "Working out the figures for Submit…";
          host.fileWithSubmit(period).then(
            function (opening) {
              if (opening && opening.sameTab) {
                message.textContent = host.onSubmit ? "Opening your VAT return…" : "Opening your VAT return on Submit…";
              } else {
                message.textContent = (host.onSubmit ? "The VAT return" : "Submit") + " opened in a new tab with these figures.";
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
        var totals = splitTotals(model.entries[itemRow]);
        if (total) {
          total.textContent = totals
            ? "Lines total: £" + money(pounds(totals.net)) + " net, £" + money(pounds(totals.vat)) + " VAT"
            : "Lines total: check each amount";
        }
      } else return;
      refreshBoxes();
    }

    function onChange(event) {
      var target = event.target;
      if (target.name === "summary-trade") {
        model.place.trade = target.value;
        rerender(target.id);
        refreshBoxes();
      } else if (target.id === "summary-eu-costs-kind") {
        model.place.euCosts = target.value;
        rerender(target.id);
        refreshBoxes();
      }
    }

    function onClick(event) {
      var button = event.target.closest ? event.target.closest("button") : null;
      if (!button) return;
      var split = button.getAttribute("data-summary-split");
      var add = button.getAttribute("data-summary-add-line");
      var remove = button.getAttribute("data-summary-remove");
      var unsplit = button.getAttribute("data-summary-unsplit");
      if (split) {
        var entry = model.entries[split];
        model.entries[split] = { split: true, items: [{ date: period.to, reference: "", net: entry.net, vat: entry.vat }] };
        rerender("summary-" + split + "-0-reference");
      } else if (add) {
        var items = model.entries[add].items;
        items.push({ date: period.to, reference: "", net: "", vat: "" });
        rerender("summary-" + add + "-" + (items.length - 1) + "-date");
      } else if (remove) {
        var list = model.entries[remove].items;
        list.splice(Number(button.getAttribute("data-summary-index")), 1);
        if (list.length === 0) model.entries[remove] = { net: "", vat: "" };
        rerender(list.length ? "summary-" + remove + "-" + (list.length - 1) + "-net" : "summary-" + remove + "-net");
      } else if (unsplit) {
        var totals = splitTotals(model.entries[unsplit]) || { net: 0, vat: 0 };
        model.entries[unsplit] = {
          net: totals.net ? money(pounds(totals.net)).replace(/,/g, "") : "",
          vat: totals.vat ? money(pounds(totals.vat)).replace(/,/g, "") : "",
        };
        rerender("summary-" + unsplit + "-net");
      } else return;
      refreshBoxes();
    }

    function currentLines() {
      return linesFromRows(model.entries, model.place, period, product, model.base.lines);
    }

    // The boxes from deriveVatReturn over the book as saving would write it. A later refresh
    // supersedes an earlier one still working.
    function refreshBoxes() {
      if (!model.base) return Promise.resolve();
      var mine = ++refresh;
      var built = currentLines();
      return periodChecked
        .then(function () {
          return model.refusal ? null : host.loadEngine();
        })
        .then(function (loaded) {
          if (!loaded) return null;
          model.engine = loaded.engine;
          if (built.errors.length) return null;
          return loaded.engine.deriveVatReturn(model.base.book, model.base.lines.concat(built.lines), {
            periodEnd: period.to,
            periodStart: period.from,
            resources: loaded.resources,
          });
        })
        .then(
          function (answer) {
            if (mine !== refresh) return;
            model.boxesError = built.errors.length ? "The boxes show once each amount is in pounds and pence." : null;
            model.boxes = answer ? answer.boxes : model.boxes;
            paintBoxes();
          },
          function (failure) {
            if (mine !== refresh) return;
            model.boxesError = failure && failure.message ? failure.message : String(failure);
            paintBoxes();
          },
        );
    }

    function paintBoxes() {
      var body = root && root.querySelector("#summary-boxes-body");
      if (body) body.innerHTML = renderBoxesBody(model.boxes);
      if (root) root.setAttribute("data-summary-boxes", model.boxesError ? "error" : model.boxes ? "ready" : "empty");
    }

    function save() {
      var built = currentLines();
      model.errors = built.errors.slice();
      if (!model.errors.length && built.lines.length === 0) model.errors.push("Enter at least one figure.");
      if (model.errors.length) {
        rerender();
        var list = root.querySelector("#summary-errors");
        if (list) list.focus();
        return;
      }
      model.saving = true;
      var lines = model.base.lines.concat(built.lines);
      rerender();
      host.keepBook(model.base.book, lines, model.base.label, model.base.bookId).then(onKept, function (failure) {
        model.saving = false;
        model.errors = [failure && failure.message ? failure.message : String(failure)];
        rerender();
      });
      function onKept(kept) {
        model.saving = false;
        model.base = { book: kept.book, lines: kept.lines, bookId: kept.bookId, label: model.base.label };
        model.entries = {};
        ROWS.forEach(function (row) {
          model.entries[row.id] = { net: "", vat: "" };
        });
        model.screen = "saved";
        rerender("summary-heading");
        // The boxes of the book as it is now kept: the period's lines are the base lines.
        refreshBoxes();
      }
    }

    return { render: render, period: period };
  }

  global.DiyaGlSummaryEntry = {
    ROWS: ROWS,
    parseParams: parseParams,
    defaultYearEnd: defaultYearEnd,
    linesFromRows: linesFromRows,
    summaryFromLines: summaryFromLines,
    periodRefusal: periodRefusal,
    create: create,
  };
})(typeof window !== "undefined" ? window : globalThis);
