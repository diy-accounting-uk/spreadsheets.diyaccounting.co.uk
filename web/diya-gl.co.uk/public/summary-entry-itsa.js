// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/summary-entry-itsa.js
//
// The Income Tax quick entry: se.html?summary=itsa-quarterly&taxYear=2026-27&to=2026-07-05 (and
// bst.html and taxi.html), for a sole trader who has a quarter's totals and no spreadsheet.
// summary-entry.js has the three screens; this file is the kind of return it shows on them.
// It opens only when Submit's public file (submit-filings.js) names itsa-quarterly. Elsewhere the
// page is as it is with no summary= in its address.
//
// The update is a running total from 6 April, so the page has a column for each quarter up to the
// one that the address names. A quarter that the book already holds lines for shows what they come
// to, and lists them; an empty one asks for its figures. A row's total for a quarter is one line
// marked diya-gl:summary, dated the quarter's last day, with no VAT (taxCode NA, or OS for a bank
// line). "Add lines" splits a row into invoice lines, whose dates put them in their quarters.
// Under the turnover band the form has two rows, and the book says that its expenses go as one
// total (tax.selfEmployment.consolidatedExpenses). The full form has a row for each of HMRC's
// expense categories, and for a Self Employed book the part of each that is not allowable, which
// tax.selfEmployment holds as a proportion.

(function (global) {
  "use strict";

  var entryScreens = global.DiyaGlSummaryEntry;
  var parts = entryScreens.parts;
  var esc = parts.esc;

  var KIND_ID = "itsa-quarterly";
  var TAX_YEAR = /^(\d{4})-(\d{2})$/;
  var CURRENT_ACCOUNT = "current-account";
  // The first tax year whose turnover limit for one total of expenses is £90,000. It was £85,000.
  var FIRST_YEAR_AT_90000 = 2024;

  // ============================== the rows ==============================
  // id      the row, in the page's ids
  // field   the figure of the quarterly update it is, as deriveItsaQuarterlyUpdate names it
  // group   the total of the two-row form that it is part of
  // journal, account   where its line posts; a bank row has the code and side of its line, and a
  //         credit row is a credit note (a bad debt written off comes off sales)
  // The part of an expense that is not allowable is kept under the field's own name.

  function income(id, label, hint, field, post) {
    return Object.assign({ id: id, label: label, hint: hint, field: "periodIncome." + field, group: "income" }, post);
  }
  function expense(id, label, hint, field, post) {
    return Object.assign({ id: id, label: label, hint: hint, field: "periodExpenses." + field, group: "expenses" }, post);
  }
  function sale(account) {
    return { journal: "sales", account: account };
  }
  function purchase(account) {
    return { journal: "purchases", account: account };
  }
  function bank(code, side) {
    return { journal: "bank", account: CURRENT_ACCOUNT, bankCode: code, side: side };
  }

  var ROWS = {
    se: [
      income("sales", "Sales", "What customers were charged.", "turnover", sale("sales-product-a")),
      income("other-income", "Other business income", "Income of the business that is not a sale.", "other", bank("K", "D")),
      expense("materials", "Materials and stock", "Goods bought to sell or use up.", "costOfGoods", purchase("stock-and-materials")),
      expense("subcontractors", "Subcontractors", "Payments to subcontractors.", "paymentsToSubcontractors", purchase("subcontractors")),
      expense(
        "wages",
        "Wages",
        "Staff pay, employer's National Insurance and pensions.",
        "wagesAndStaffCosts",
        purchase("wages-and-salaries"),
      ),
      expense("premises", "Premises", "Rent, rates, power and insurance.", "premisesRunningCosts", purchase("premises-costs")),
      expense("repairs", "Repairs", "Repairs to property and equipment.", "maintenanceCosts", purchase("repairs-and-maintenance")),
      expense("admin", "Admin", "Phone, stationery and other office costs.", "adminCosts", purchase("general-admin")),
      expense("travel", "Motor and travel", "Vehicle costs, fares and hotels.", "carVanTravelExpenses", purchase("motor-expenses")),
      expense(
        "advertising",
        "Advertising and entertainment",
        "Entertaining is not allowable.",
        "advertisingCosts",
        purchase("advertising"),
      ),
      expense(
        "professional",
        "Professional fees",
        "Accountants, solicitors and other advisers.",
        "professionalFees",
        purchase("legal-and-professional"),
      ),
      expense("bad-debts", "Bad debts", "Money owed that will not be paid.", "irrecoverableDebts", {
        journal: "sales",
        account: "bad-debts-written-off",
        credit: true,
      }),
      expense("interest", "Bank and loan interest", "Interest paid.", "interestOnBankOtherLoans", bank("J", "C")),
      expense("bank-charges", "Bank charges", "Bank and card fees.", "financeCharges", bank("B", "C")),
      expense("other", "Other expenses", "Costs with no row of their own.", "otherExpenses", purchase("other-expenses")),
    ],
    bst: [
      income("sales", "Sales", "What customers were charged.", "turnover", sale("sales-product-a")),
      expense(
        "materials",
        "Materials and stock",
        "Goods bought to sell or use up, and direct costs.",
        "costOfGoods",
        purchase("stock-and-materials"),
      ),
      expense("wages", "Wages", "Staff pay, employer's National Insurance and pensions.", "wagesAndStaffCosts", purchase("employee-costs")),
      expense("premises", "Premises", "Rent, rates, power and insurance.", "premisesRunningCosts", purchase("premises-costs")),
      expense("repairs", "Repairs", "Repairs to property and equipment.", "maintenanceCosts", purchase("repairs-and-maintenance")),
      expense("admin", "Admin", "Phone, stationery and other office costs.", "adminCosts", purchase("general-admin")),
      expense("travel", "Motor and travel", "Vehicle costs, fares and hotels.", "carVanTravelExpenses", purchase("motor-expenses")),
      expense("advertising", "Advertising", "Adverts, a website and other promotion.", "advertisingCosts", purchase("advertising")),
      expense(
        "professional",
        "Professional fees",
        "Accountants, solicitors and other advisers.",
        "professionalFees",
        purchase("legal-and-professional"),
      ),
      expense("bad-debts", "Bad debts", "Money owed that will not be paid.", "irrecoverableDebts", purchase("bad-debts-expense")),
      expense("interest", "Bank interest and charges", "Interest and bank fees.", "interestOnBankOtherLoans", purchase("interest-payable")),
      expense("other", "Other expenses", "Costs with no row of their own.", "otherExpenses", purchase("other-expenses")),
    ],
    taxi: [
      income("sales", "Fares and other takings", "Everything passengers and customers paid.", "turnover", sale("fares")),
      expense("travel", "Vehicle and travel", "Fuel, hire, repairs, road tax and insurance.", "carVanTravelExpenses", purchase("fuel")),
      expense("wages", "Wages", "Staff pay, employer's National Insurance and pensions.", "wagesAndStaffCosts", purchase("employee-costs")),
      expense("premises", "Premises", "Rent, rates and power.", "premisesRunningCosts", purchase("premises-costs")),
      expense("admin", "Admin", "Phone, stationery and other office costs.", "adminCosts", purchase("general-admin")),
      expense("advertising", "Advertising", "Adverts, a website and other promotion.", "advertisingCosts", purchase("advertising")),
      expense(
        "professional",
        "Professional fees",
        "Accountants, solicitors and other advisers.",
        "professionalFees",
        purchase("legal-and-professional"),
      ),
      expense("interest", "Loan interest", "Interest paid.", "interestOnBankOtherLoans", purchase("interest-payable")),
      expense("bank-charges", "Bank charges", "Bank and card fees.", "financeCharges", purchase("bank-charges")),
      expense("other", "Other expenses", "Costs with no row of their own.", "otherExpenses", purchase("other-expenses")),
    ],
  };

  // A Basic Sole Trader book can be on the taxi chart, whose costs feed the Basic Sole Trader
  // figures. That chart has no account for materials or for bad debts.
  var TAXI_CHART_ACCOUNTS = { "sales-product-a": "fares", "motor-expenses": "fuel" };
  var NOT_ON_TAXI_CHART = ["materials", "bad-debts"];
  ROWS["bst-on-taxi"] = ROWS.bst
    .filter(function (row) {
      return NOT_ON_TAXI_CHART.indexOf(row.id) === -1;
    })
    .map(function (row) {
      return Object.assign({}, row, { account: TAXI_CHART_ACCOUNTS[row.account] || row.account });
    });

  // The rows a book takes: those of its product, on the chart that the book is on.
  function formOf(product, book) {
    return product === "bst" && parts.chartProductOf(product, book) === "taxi" ? "bst-on-taxi" : product;
  }

  function formOfEntry(entry) {
    return entry.model.base ? formOf(entry.product, entry.model.base.book) : entry.product;
  }

  // The two rows of the form for a turnover under the limit. Each posts where the row of the full
  // form it names does.
  var TOTAL_ROWS = [
    { id: "income", label: "Income", hint: "Everything the business earned, as one total.", group: "income", postsAs: "sales" },
    { id: "expenses", label: "Expenses", hint: "Every cost the business can claim, as one total.", group: "expenses", postsAs: "other" },
  ];

  // Figures that a book's own lines can bring and no row asks for.
  var OTHER_FIGURES = {
    "periodIncome.other": "Other business income",
    "periodExpenses.depreciation": "Depreciation",
    "periodExpenses.businessEntertainmentCosts": "Business entertainment",
    "periodExpenses.irrecoverableDebts": "Bad debts",
  };

  function rowsOf(product, band) {
    if (band === "full") return ROWS[product];
    return TOTAL_ROWS.map(function (row) {
      var posts = ROWS[product].filter(function (one) {
        return one.id === row.postsAs;
      })[0];
      return Object.assign({}, posts, row);
    });
  }

  function isExpense(row) {
    return row.group === "expenses";
  }

  // A Self Employed book alone asks for the part of an expense that is not allowable.
  function asksShares(entry) {
    return entry.kind.id === KIND_ID && entry.product === "se" && entry.model.band === "full";
  }

  function shareName(row) {
    return row.field.split(".")[1];
  }

  // ============================== the quarters ==============================

  var quartersOf = global.DiyaGlSubmitHandoff.taxYearQuarters;

  function startYearOf(taxYear) {
    var match = TAX_YEAR.exec(taxYear || "");
    if (!match) return null;
    var start = Number(match[1]);
    return String(start + 1).slice(-2) === match[2] ? start : null;
  }

  function yearWords(startYear) {
    return startYear + " to " + (startYear + 1) + " tax year";
  }

  // The quarters from 6 April up to the one the update is for.
  function columnsOf(period) {
    return quartersOf(startYearOf(period.taxYear)).filter(function (quarter) {
      return quarter.to <= period.to;
    });
  }

  // Which column a day falls in. A book's year can start a few days before 6 April and end a few
  // before 5 April, so the first column takes the days before it.
  function columnOfDay(columns, day) {
    for (var i = 0; i < columns.length; i++) if (day <= columns[i].to) return i;
    return -1;
  }

  // The day a quarter's totals are dated: its last, or the book's last when that comes first.
  function totalDay(quarter, book) {
    var yearEnd = book.documentInfo.periodCoveredEnd;
    return yearEnd < quarter.to ? yearEnd : quarter.to;
  }

  // The accounting years whose quarters are the tax year's: they end from 31 March to 5 April.
  function endsWithTaxYear(yearEnd, period) {
    var endYear = startYearOf(period.taxYear) + 1;
    return yearEnd >= endYear + "-03-31" && yearEnd <= endYear + "-04-05";
  }

  function parse(params) {
    var startYear = startYearOf(params.get("taxYear"));
    var to = params.get("to");
    if (startYear === null || !parts.isRealDate(to)) {
      return {
        error: "The link names no Income Tax quarter: it needs taxYear= and to=, such as taxYear=2026-27&to=2026-07-05.",
      };
    }
    return { taxYear: params.get("taxYear"), to: to };
  }

  /**
   * Why the page cannot work out an update, or null when it can.
   * @param {{taxYear: string, to: string}} period
   * @param {string[]} taxYears - the tax years HMRC's fields are known for, as 2026-27
   * @returns {null|{id: string, reason: string, quarters: Array|null}}
   */
  function refusalOf(period, taxYears) {
    var startYear = startYearOf(period.taxYear);
    if (taxYears.indexOf(period.taxYear) === -1) {
      var first = startYearOf(taxYears[0]);
      var last = startYearOf(taxYears[taxYears.length - 1]);
      return {
        id: "summary-no-tax-year",
        reason:
          "This page works out quarterly updates from the " +
          yearWords(first) +
          " to the " +
          yearWords(last) +
          ". Your update is for the " +
          yearWords(startYear) +
          ".",
        advice:
          startYear > last
            ? "Come back when the page has that year."
            : "File this update from the spreadsheet that holds your records for it.",
        quarters: null,
      };
    }
    var quarters = quartersOf(startYear);
    var known = quarters.some(function (quarter) {
      return quarter.to === period.to;
    });
    if (known) return null;
    return {
      id: "summary-not-a-quarter",
      reason:
        "This page works out quarters that end on 5 July, 5 October, 5 January and 5 April, and " +
        parts.longDate(period.to) +
        " is not one of them.",
      quarters: quarters,
      own: "If your quarterly update does end on " + parts.longDate(period.to),
    };
  }

  // ============================== the figures ==============================
  // A row's entry is { "0": text, "1": text, ... }, a total for each column, or { split: true,
  // items: [{ date, reference, amount }] } for a row of invoice lines.

  function blankEntries(product) {
    var entries = {};
    // Each row of the product, also one that the book's chart has no account for.
    ROWS[product === "bst-on-taxi" ? "bst" : product].concat(TOTAL_ROWS).forEach(function (row) {
      entries[row.id] = {};
    });
    return entries;
  }

  // An entry's total in pence for each column. A text that is not money gives NaN.
  function columnTotals(typed, columns) {
    if (!typed.split) {
      return columns.map(function (_, index) {
        return parts.pence(typed[index]);
      });
    }
    var totals = columns.map(function () {
      return 0;
    });
    typed.items.forEach(function (item) {
      var column = parts.isRealDate(item.date) ? columnOfDay(columns, item.date) : -1;
      if (column !== -1) totals[column] += parts.pence(item.amount);
    });
    return totals;
  }

  function isBlank(typed) {
    if (typed.split) return false;
    return Object.keys(typed).every(function (column) {
      return String(typed[column]).trim() === "";
    });
  }

  function itemsOf(typed, columns) {
    if (typed.split) return typed.items;
    return columns
      .map(function (quarter, index) {
        return { date: quarter.to, reference: "", amount: typed[index] || "" };
      })
      .filter(function (item) {
        return item.amount.trim() !== "";
      });
  }

  // Several rows' entries as one: a total for each column, or the lines of them all when one is split.
  function mergedEntry(all, columns) {
    var typed = all.filter(function (one) {
      return !isBlank(one);
    });
    if (typed.length === 0) return {};
    if (typed.length === 1) return copyOf(typed[0]);
    var anySplit = typed.some(function (one) {
      return one.split;
    });
    if (anySplit) {
      return {
        split: true,
        items: typed.reduce(function (items, one) {
          return items.concat(copyOf({ split: true, items: itemsOf(one, columns) }).items);
        }, []),
      };
    }
    var merged = {};
    columns.forEach(function (_, index) {
      var sum = 0;
      var unread = null;
      typed.forEach(function (one) {
        var amount = parts.pence(one[index]);
        if (isNaN(amount)) unread = one[index];
        else sum += amount;
      });
      merged[index] = unread === null ? parts.amountText(sum) : unread;
    });
    return merged;
  }

  function copyOf(typed) {
    return JSON.parse(JSON.stringify(typed));
  }

  function sameTotals(one, other, columns) {
    var totals = columnTotals(other, columns);
    return columnTotals(one, columns).every(function (total, index) {
      return total === totals[index];
    });
  }

  /**
   * Carries the figures to the other form of a kind. What was typed there before stays when it
   * comes to the same totals, so a look at the short form and back keeps the full form's rows.
   * @param {Object} entry
   * @param {string} band - "total" or "full"
   * @param {Array<{total: string, rows: string[], postsAs: string}>} groups - for each row of the
   *   short form, the rows of the full one that it is the total of, and the one that takes it back
   */
  function changeBand(entry, band, groups) {
    var columns = columnsOf(entry.period);
    var entries = entry.model.entries;
    groups.forEach(function (group) {
      var full = mergedEntry(
        group.rows.map(function (id) {
          return entries[id];
        }),
        columns,
      );
      if (sameTotals(full, entries[group.total], columns)) return;
      if (band === "total") {
        entries[group.total] = full;
        return;
      }
      group.rows.forEach(function (id) {
        entries[id] = id === group.postsAs ? copyOf(entries[group.total]) : {};
      });
    });
    entry.model.band = band;
  }

  function tradeGroups(product) {
    return TOTAL_ROWS.map(function (row) {
      return {
        total: row.id,
        postsAs: row.postsAs,
        rows: ROWS[product]
          .filter(function (one) {
            return one.group === row.group;
          })
          .map(function (one) {
            return one.id;
          }),
      };
    });
  }

  function lineOf(row, amount, date, detail) {
    var line = {
      sourceJournalID: row.journal,
      postingDate: date,
      accountMainID: row.account,
      documentType: row.journal === "bank" ? "bank-statement" : row.credit ? "credit-note" : "invoice",
      detailComment: detail,
      amount: parts.pounds(amount),
    };
    if (row.journal === "bank") {
      line.taxCode = "OS";
      line.debitCreditCode = row.side;
      line["diya-gl:bankCode"] = row.bankCode;
      line["diya-gl:bankAccountID"] = row.account;
    } else {
      // The figures are without VAT. A stated nil keeps a VAT registered book from taking VAT out of
      // the line, and NA keeps the line out of its VAT return.
      line.taxCode = "NA";
      line.taxAmount = 0;
    }
    if (row.propertyRef) line["diya-gl:propertyRef"] = row.propertyRef;
    return line;
  }

  /**
   * The lines a form's rows write, numbered after the lines the book already holds.
   * @returns {{lines: Array, errors: Array<string>}}
   */
  function linesFromRows(rows, entries, columns, book, existingLines) {
    var lines = [];
    var errors = [];
    var taken = {};
    (existingLines || []).forEach(function (line) {
      taken[line.entryNumber] = 1;
    });
    var next = 1;
    function add(line) {
      while (taken["IQ-" + String(next).padStart(4, "0")]) next++;
      var id = "IQ-" + String(next).padStart(4, "0");
      taken[id] = 1;
      lines.push(Object.assign({ entryNumber: id }, line));
    }
    var firstDay = book.documentInfo.periodCoveredStart;
    var lastDay = totalDay(columns[columns.length - 1], book);
    rows.forEach(function (row) {
      var typed = entries[row.id];
      var title = row.title || row.label;
      if (typed.split) {
        typed.items.forEach(function (item, index) {
          var where = title + ", line " + (index + 1);
          var amount = parts.pence(item.amount);
          if (isNaN(amount)) errors.push(where + ": enter amounts in pounds and pence, such as 1250.00.");
          else if (!parts.isRealDate(item.date) || item.date < firstDay || item.date > lastDay) {
            errors.push(where + ": enter a date from " + parts.longDate(firstDay) + " to " + parts.longDate(lastDay) + ".");
          } else if (amount !== 0) {
            var reference = String(item.reference || "").trim();
            var line = lineOf(row, amount, item.date, title + (reference ? " " + reference : ""));
            if (reference) line.documentReference = reference;
            add(line);
          }
        });
        return;
      }
      columns.forEach(function (quarter, index) {
        var amount = parts.pence(typed[index]);
        var name = title + ", " + parts.periodWords(quarter);
        if (isNaN(amount)) errors.push(name + ": enter amounts in pounds and pence, such as 1250.00.");
        else if (amount !== 0) add(Object.assign(lineOf(row, amount, totalDay(quarter, book), name), { "diya-gl:summary": true }));
      });
    });
    return { lines: lines, errors: errors };
  }

  // The row and the column of a total that this page wrote, or null for any other line. A total of
  // the VAT quick entry carries a VAT code, and NA is this page's own.
  function totalOf(line, product, columns, book) {
    if (line["diya-gl:summary"] !== true) return null;
    var column = -1;
    columns.forEach(function (quarter, index) {
      if (line.postingDate === totalDay(quarter, book)) column = index;
    });
    if (column === -1) return null;
    var row = ROWS[product].filter(function (one) {
      if (one.journal !== line.sourceJournalID || one.account !== line.accountMainID) return false;
      if (one.journal === "bank") return one.bankCode === line["diya-gl:bankCode"] && one.side === line.debitCreditCode;
      return line.taxCode === "NA" && !!one.credit === (line.documentType === "credit-note");
    })[0];
    return row ? { row: row, column: column } : null;
  }

  /**
   * A book's totals read back into the rows of the full form, and the book's other lines.
   * @returns {{entries: Object, others: Array}}
   */
  function totalsFromLines(lines, columns, product, book) {
    var sums = {};
    var others = [];
    lines.forEach(function (line) {
      var total = totalOf(line, product, columns, book);
      if (!total) {
        others.push(line);
        return;
      }
      var row = (sums[total.row.id] = sums[total.row.id] || {});
      row[total.column] = (row[total.column] || 0) + Math.round(Number(line.amount) * 100);
    });
    var entries = blankEntries(product);
    Object.keys(sums).forEach(function (id) {
      Object.keys(sums[id]).forEach(function (column) {
        entries[id][column] = parts.amountText(sums[id][column]);
      });
    });
    return { entries: entries, others: others };
  }

  // A percentage as typed: its hundredths of a percent, 0 for a blank, NaN for anything else.
  function shareOf(text) {
    var share = parts.pence(String(text || "").replace(/%/g, ""));
    return share > 10000 ? NaN : share;
  }

  function sharesOf(book, product) {
    var held = (book.tax && book.tax.selfEmployment) || {};
    var shares = {};
    ROWS[product].filter(isExpense).forEach(function (row) {
      var share = held[shareName(row)];
      shares[row.id] = share ? String(Math.round(share * 10000) / 100) : "";
    });
    return shares;
  }

  // The book with how its expenses go to HMRC, and the parts of them that are not allowable.
  function bookWithExpenses(book, product, band, shares) {
    var kept = Object.assign({}, book, { tax: Object.assign({}, book.tax) });
    var selfEmployment = Object.assign({}, kept.tax.selfEmployment);
    delete selfEmployment.consolidatedExpenses;
    if (band === "total") selfEmployment.consolidatedExpenses = true;
    if (product === "se") {
      ROWS.se.filter(isExpense).forEach(function (row) {
        // One total of the costs that can be claimed has no part that cannot.
        var share = band === "full" ? shareOf(shares[row.id]) : 0;
        if (share > 0) selfEmployment[shareName(row)] = share / 10000;
        else delete selfEmployment[shareName(row)];
      });
    }
    if (Object.keys(selfEmployment).length) kept.tax.selfEmployment = selfEmployment;
    else delete kept.tax.selfEmployment;
    if (!Object.keys(kept.tax).length) delete kept.tax;
    return kept;
  }

  function figureAt(period, path) {
    var at = path.split(".");
    var value = (period[at[0]] || {})[at[1]];
    return typeof value === "number" ? value : 0;
  }

  function sumOf(figures) {
    return Object.keys(figures || {}).reduce(function (sum, name) {
      return sum + figures[name];
    }, 0);
  }

  /**
   * What the lines the book already holds come to in each column, from the engine's four periods.
   * @param {Object} update - deriveItsaQuarterlyUpdate's answer with no periodEndDate
   * @param {Array<{to: string}>} columns
   * @returns {Array<Object|null>} a figure for each field path, or null for a column they do not reach
   */
  function heldFigures(update, columns) {
    var runs = update.shape === "cumulative-period-summary";
    // A quarter that the book cannot answer has no period.
    function periodTo(quarter) {
      return (
        update.periods.filter(function (period) {
          return period.periodDates.periodEndDate === quarter.to;
        })[0] || null
      );
    }
    return columns.map(function (quarter, index) {
      var period = periodTo(quarter);
      if (!period) return null;
      var before = (runs && index > 0 && periodTo(columns[index - 1])) || {};
      var held = {};
      var holds = false;
      ["periodIncome", "periodExpenses"].forEach(function (group) {
        Object.keys(period[group] || {}).forEach(function (name) {
          var path = group + "." + name;
          held[path] = Math.round((figureAt(period, path) - figureAt(before, path)) * 100) / 100;
          if (held[path] !== 0 && name !== "depreciation") holds = true;
        });
      });
      return holds ? held : null;
    });
  }

  // The row's figure in a column that the book's lines fill.
  function heldAmount(row, held) {
    if (!row.postsAs) return held[row.field] || 0;
    var group = row.group === "income" ? "periodIncome." : "periodExpenses.";
    return Object.keys(held).reduce(function (sum, path) {
      return path.indexOf(group) === 0 ? sum + held[path] : sum;
    }, 0);
  }

  // Of a book's bank lines, the update takes these codes alone.
  var BANK_CODES = ["K", "J", "B"];

  // The accounts of rents and property costs, which feed the property updates and no trade.
  var PROPERTY_ACCOUNT = /^(uk|foreign)-property-/;

  function feedsTheUpdate(line) {
    if (PROPERTY_ACCOUNT.test(line.accountMainID)) return false;
    if (line.sourceJournalID === "bank") return BANK_CODES.indexOf(line["diya-gl:bankCode"]) !== -1;
    return ["sales", "purchases", "payroll"].indexOf(line.sourceJournalID) !== -1;
  }

  function linesInColumn(lines, columns, index, feeds) {
    return lines
      .filter(function (line) {
        return feeds(line) && columnOfDay(columns, line.postingDate) === index;
      })
      .sort(function (a, b) {
        return a.postingDate < b.postingDate ? -1 : a.postingDate > b.postingDate ? 1 : 0;
      });
  }

  // ============================== the page ==============================

  function columnName(quarter) {
    return parts.shortDate(quarter.from) + " to " + parts.shortDate(quarter.to);
  }

  function pounds(value) {
    return "£" + parts.money(value);
  }

  function limitWords(period) {
    return startYearOf(period.taxYear) < FIRST_YEAR_AT_90000 ? "£85,000" : "£90,000";
  }

  function limitPence(period) {
    return Number(limitWords(period).replace(/[£,]/g, "")) * 100;
  }

  function renderBand(entry) {
    var limit = limitWords(entry.period);
    return (
      '<fieldset class="summary-place"><legend>Turnover for the whole year</legend>' +
      parts.radio("summary-band", "total", "Under " + limit, entry.model.band === "total") +
      parts.radio("summary-band", "full", limit + " or more, or expenses by category", entry.model.band === "full") +
      '<p class="summary-band-hint">Under ' +
      limit +
      ", HMRC takes your expenses as one total.</p></fieldset>"
    );
  }

  function shownAmount(name, amountHtml) {
    return '<p class="summary-held"><span class="summary-quarter-name">' + esc(name) + "</span> " + amountHtml + "</p>";
  }

  // A row can ask for the year's figure once, in one column.
  function showsColumn(row, index) {
    return row.onlyColumn === undefined || row.onlyColumn === index;
  }

  function renderCell(entry, row, typed, quarter, index) {
    var held = entry.kind.heldAt(entry, row, index);
    var name = columnName(quarter);
    var amount = held !== null ? shownAmount(name, pounds(held) + ' <span class="summary-held-note">from the book</span>') : "";
    if (typed.split) {
      return (
        '<div class="summary-quarter">' +
        amount +
        shownAmount(name, '<span id="summary-' + row.id + "-" + index + '-sum">' + esc(splitSum(typed, entry, index)) + "</span>") +
        "</div>"
      );
    }
    // A total this page wrote beside the book's own lines stays open to change.
    var open = held === null || entry.model.openTotals[row.id + "-" + index];
    return (
      '<div class="summary-quarter">' +
      amount +
      (open
        ? parts.amountField("summary-" + row.id + "-" + index, held !== null ? name + ", total to add" : name, typed[index] || "", {
            row: row.id,
            part: index,
          })
        : "") +
      "</div>"
    );
  }

  function splitSum(typed, entry, index) {
    var total = columnTotals(typed, columnsOf(entry.period))[index];
    return isNaN(total) ? "check each amount" : pounds(parts.pounds(total));
  }

  function renderShare(entry, row) {
    if (!asksShares(entry)) return "";
    if (!isExpense(row)) return "";
    var id = "summary-" + row.id + "-share";
    return (
      '<div class="summary-quarter summary-share"><div class="editable-field summary-amount"><label for="' +
      id +
      '">% not allowable</label><input type="text" inputmode="decimal" autocomplete="off" id="' +
      id +
      '" data-summary-share="' +
      row.id +
      '" value="' +
      esc(entry.model.shares[row.id]) +
      '" /></div></div>'
    );
  }

  function renderRow(entry, columns, row) {
    var typed = entry.model.entries[row.id];
    var takesTotals = columns.some(function (_, index) {
      return showsColumn(row, index) && entry.kind.heldAt(entry, row, index) === null;
    });
    return (
      '<div class="summary-row summary-quarter-row" role="group" aria-labelledby="summary-' +
      row.id +
      '-heading" data-summary-row="' +
      row.id +
      '"><div class="summary-row-top"><div><h3 id="summary-' +
      row.id +
      '-heading">' +
      esc(row.label) +
      '</h3><p class="summary-row-hint">' +
      esc(row.hint) +
      "</p></div>" +
      (takesTotals && !typed.split
        ? '<button type="button" class="btn btn-small" data-summary-split="' +
          row.id +
          '" aria-label="Add lines to ' +
          esc(row.title || row.label) +
          '">Add lines</button>'
        : "") +
      '</div><div class="summary-quarter-cells">' +
      columns
        .map(function (quarter, index) {
          return showsColumn(row, index) ? renderCell(entry, row, typed, quarter, index) : "";
        })
        .join("") +
      renderShare(entry, row) +
      "</div>" +
      (typed.split ? parts.splitTable(row, typed, entry.kind, splitTotal(typed)) : "") +
      "</div>"
    );
  }

  function splitTotal(typed) {
    var total = typed.items.reduce(function (sum, item) {
      return sum + parts.pence(item.amount);
    }, 0);
    return isNaN(total) ? "Lines total: check each amount" : "Lines total: " + pounds(parts.pounds(total));
  }

  // The lines behind a column that the book fills.
  function renderHeldLines(entry, columns) {
    return columns
      .map(function (quarter, index) {
        var lines = linesInColumn(entry.model.base.lines, columns, index, entry.kind.feeds);
        if (lines.length === 0) return "";
        return (
          '<details class="summary-held-lines"><summary>The book\'s lines for ' +
          esc(parts.periodWords(quarter)) +
          " (" +
          lines.length +
          ')</summary><table><thead><tr><th scope="col">Date</th><th scope="col">Line</th><th scope="col">Amount</th></tr></thead><tbody>' +
          lines
            .map(function (line) {
              return (
                "<tr><td>" +
                esc(parts.shortDate(line.postingDate)) +
                "</td><td>" +
                esc(line.detailComment || line.lineItemComment || accountName(entry.model.base.book, line)) +
                "</td><td>" +
                esc((line.documentType === "credit-note" ? "-" : "") + pounds(line.amount)) +
                "</td></tr>"
              );
            })
            .join("") +
          "</tbody></table></details>"
        );
      })
      .join("");
  }

  function accountName(book, line) {
    var journal = (book.accounts || {})[line.sourceJournalID] || {};
    return (journal[line.accountMainID] || {}).accountMainDescription || line.accountMainID;
  }

  function renderQuartersNote(columns) {
    return columns.length > 1
      ? '<p class="summary-quarters-note">The update counts from 6 April, so enter each quarter so far. Leave a quarter blank when it had nothing in it.</p>'
      : "";
  }

  function renderRowList(entry, columns, rows) {
    return (
      '<div class="summary-quarters-box"><div class="summary-rows summary-quarter-rows" style="--quarters: ' +
      columns.length +
      '"' +
      (asksShares(entry) ? " data-shares" : "") +
      ">" +
      rows
        .map(function (row) {
          return renderRow(entry, columns, row);
        })
        .join("") +
      "</div></div>"
    );
  }

  function renderReading() {
    return '<p class="summary-reading" role="status">Reading what the book holds…</p>';
  }

  function renderRows(entry) {
    if (!isPrepared(entry.model)) return renderReading();
    var columns = columnsOf(entry.period);
    return (
      renderBand(entry) +
      renderQuartersNote(columns) +
      renderRowList(entry, columns, rowsOf(formOfEntry(entry), entry.model.band)) +
      renderHeldLines(entry, columns)
    );
  }

  // One line of the panel. The last is the net figure, in the larger type.
  function answerLine(id, label, value, isNet) {
    return (
      '<div class="summary-box' +
      (isNet ? " summary-box-net" : "") +
      '" data-figure="' +
      id +
      '"><dt>' +
      esc(label) +
      '</dt><dd class="summary-box-amount">' +
      esc(pounds(value)) +
      "</dd></div>"
    );
  }

  function renderAnswer(entry) {
    var answer = entry.model.answer;
    if (!answer) return '<p class="summary-boxes-lede">' + esc(KIND.words.panelWaits) + "</p>";
    var list = [];
    function add(id, label, value, isNet) {
      list.push(answerLine(id, label, value, isNet));
    }
    var incomeTotal = sumOf(answer.periodIncome);
    var expensesTotal = sumOf(answer.periodExpenses);
    var notAllowable = sumOf(answer.periodDisallowableExpenses);
    if (entry.model.band === "total") {
      add("income", "Income", incomeTotal);
      add("expenses", "Expenses", expensesTotal);
    } else {
      var shown = {};
      ROWS[formOfEntry(entry)].forEach(function (row) {
        shown[row.field] = 1;
        var value = figureAt(answer, row.field);
        if (value !== 0 || row.id === "sales") add(row.id, row.label, value);
      });
      Object.keys(OTHER_FIGURES).forEach(function (path) {
        if (!shown[path] && figureAt(answer, path) !== 0) add(path.split(".")[1], OTHER_FIGURES[path], figureAt(answer, path));
      });
      add("expenses", "All expenses", expensesTotal);
      if (notAllowable !== 0) add("not-allowable", "Not allowable", notAllowable);
    }
    var profit = Math.round((incomeTotal - expensesTotal + notAllowable) * 100) / 100;
    add("profit", profit < 0 ? "Loss" : "Profit", Math.abs(profit), true);
    var dates = answer.periodDates;
    return (
      '<p class="summary-answer-period">' +
      esc(parts.periodWords({ from: dates.periodStartDate, to: dates.periodEndDate })) +
      '</p><dl class="summary-box-list">' +
      list.join("") +
      "</dl>"
    );
  }

  function isPrepared(model) {
    return model.preparedFor === model.base;
  }

  // Works out once for each book what its own lines come to. Resolves true when that changes the rows.
  function prepare(entry, loaded) {
    var model = entry.model;
    var base = model.base;
    if (model.preparedFor === base) return Promise.resolve(false);
    if (base.lines.length === 0) {
      model.preparedFor = base;
      model.held = [];
      return Promise.resolve(true);
    }
    // Its expenses by category, whichever form the book's update takes.
    var itemised = bookWithExpenses(base.book, entry.product, "full", model.shares);
    return loaded.engine.deriveItsaQuarterlyUpdate(itemised, base.lines, { resources: loaded.resources }).then(function (update) {
      if (model.base !== base) return false;
      model.preparedFor = base;
      var columns = columnsOf(entry.period);
      model.held = heldFigures(update, columns).map(function (held, index) {
        return linesInColumn(base.lines, columns, index, feedsTheUpdate).length ? held : null;
      });
      return true;
    });
  }

  function lines(entry) {
    var model = entry.model;
    var columns = columnsOf(entry.period);
    var rows = rowsOf(formOfEntry(entry), model.band);
    var built = linesFromRows(rows, model.entries, columns, model.base.book, model.base.lines);
    if (asksShares(entry)) {
      rows.filter(isExpense).forEach(function (row) {
        if (isNaN(shareOf(model.shares[row.id]))) {
          built.errors.push(row.label + ": enter the part that is not allowable as a percentage from 0 to 100.");
        }
      });
    }
    if (model.band === "total" && !built.errors.length) {
      var earned = columnTotals(model.entries.income, columns).reduce(function (sum, amount, index) {
        var held = model.held[index];
        return sum + amount + (held ? Math.round(heldAmount(rows[0], held) * 100) : 0);
      }, 0);
      if (earned >= limitPence(entry.period)) {
        var limit = limitWords(entry.period);
        built.errors.push("The income is " + limit + " or more, so HMRC takes expenses by category. Choose “" + limit + " or more”.");
      }
    }
    return built;
  }

  // Whether Submit's public file names a kind of filing.
  function isTaken(id) {
    return global.DiyaGlSubmitFilings.ask().then(function (answer) {
      return answer.kinds.indexOf(id) !== -1;
    });
  }

  function quarterLine(name, period) {
    var quarter = quartersOf(startYearOf(period.taxYear)).filter(function (one) {
      return one.to === period.to;
    })[0];
    return quarter
      ? name + " quarter " + parts.longDate(quarter.from) + " to " + parts.longDate(quarter.to)
      : name + " update to " + parts.longDate(period.to);
  }

  var KIND = {
    id: KIND_ID,
    title: "Income Tax quick entry",
    heading: "Your quarterly update from your totals",
    intro:
      "Enter each quarter's totals. Each total becomes a line in a DIYA-GL book: one business's sales, purchases and bank lines. This browser keeps the book once you save it.",
    words: {
      figures: "your totals for the year so far",
      chooseQuarter: "Choose the quarter you want to enter:",
      panel: "Your quarterly update",
      panelSaved: "The update the book gives for this quarter.",
      panelWaits: "Working out the figures…",
      panelStops: "The figures show once each entry is right. Save the book to see what to change.",
      filing: "quarterly update",
      join: "Enter totals instead",
      name: "Business name",
      records: "HMRC asks for a record of each sale and each purchase. Add a line for each invoice when you have them.",
    },
    structures: { se: "Sole trader (Self Employed)", bst: "Sole trader (Basic Sole Trader)", taxi: "Taxi driver (Taxi Driver)" },
    splitParts: [{ part: "amount", label: "Amount", spoken: "amount" }],
    takes: function (manifest) {
      return manifest.submitActivities.indexOf(KIND_ID) !== -1 && !!ROWS[manifest.id];
    },
    offered: function () {
      return isTaken(KIND_ID);
    },
    parse: parse,
    address: function (period) {
      return { taxYear: period.taxYear, to: period.to };
    },
    periodLine: function (period) {
      return quarterLine("Income Tax", period);
    },
    note: function (entry) {
      var entity = entry.model.base ? entry.model.base.book.entityInformation : {};
      return entity["diya-gl:vatRegistered"] === true
        ? '<p class="summary-flat-note">This business is VAT registered: enter each total without VAT.</p>'
        : "";
    },
    refusal: function (product, period, covered, noRatesMessage, host) {
      return host.loadEngine().then(function (loaded) {
        return refusalOf(period, loaded.engine.quarterlyUpdateTaxYears());
      });
    },
    spreadsheetLink: function () {
      return "";
    },
    otherPages: function (product) {
      return [
        { id: "bst", page: "bst.html", words: "Sales and costs alone? Use the Basic Sole Trader page." },
        { id: "se", page: "se.html", words: "Bank, VAT or payroll too? Use the Self Employed page." },
        { id: "taxi", page: "taxi.html", words: "A taxi driver? Use the Taxi Driver page." },
      ].filter(function (page) {
        return page.id !== product;
      });
    },
    yearEnd: function (product, period) {
      return startYearOf(period.taxYear) + 1 + "-04-05";
    },
    businessFields: function () {
      return "";
    },
    bindBusiness: function () {},
    businessProblems: function () {
      return [];
    },
    newBook: function (engine, business) {
      return engine.buildNewBook(business);
    },
    yearProblem: function (start, yearEnd, period) {
      if (endsWithTaxYear(yearEnd, period)) return null;
      var endYear = startYearOf(period.taxYear) + 1;
      return "The quarter is in the " + yearWords(endYear - 1) + ": enter a year end from 31 March to 5 April " + endYear + ".";
    },
    // Why a book cannot take the quarter's totals, or null when it can.
    bookProblem: function (book, period) {
      var info = book.documentInfo;
      if (endsWithTaxYear(info.periodCoveredEnd, period)) return null;
      return (
        book.entityInformation.organizationIdentifier +
        "'s book covers " +
        parts.longDate(info.periodCoveredStart) +
        " to " +
        parts.longDate(info.periodCoveredEnd) +
        ", which is not the " +
        yearWords(startYearOf(period.taxYear)) +
        "."
      );
    },
    blank: function (product) {
      return { entries: blankEntries(product), band: "total", shares: sharesOf({}, product), held: [], openTotals: {}, preparedFor: null };
    },
    // Fills the rows from the totals this page wrote, and gives the book's other lines.
    read: function (entry, bookLines) {
      var model = entry.model;
      var book = model.base.book;
      var columns = columnsOf(entry.period);
      var read = totalsFromLines(bookLines, columns, formOf(entry.product, book), book);
      var asOneTotal = !!(book.tax && book.tax.selfEmployment && book.tax.selfEmployment.consolidatedExpenses);
      model.entries = read.entries;
      model.openTotals = {};
      ROWS[formOfEntry(entry)].forEach(function (row) {
        Object.keys(read.entries[row.id]).forEach(function (column) {
          model.openTotals[row.id + "-" + column] = true;
          model.openTotals[(isExpense(row) ? "expenses" : "income") + "-" + column] = true;
        });
      });
      model.shares = sharesOf(book, entry.product);
      model.band = "full";
      if (asOneTotal || bookLines.length === 0) changeBand(entry, "total", tradeGroups(formOfEntry(entry)));
      return read.others;
    },
    prepare: prepare,
    renderRows: renderRows,
    lines: lines,
    holdsFigures: function (entry) {
      return entry.model.held.some(Boolean);
    },
    bookToKeep: function (entry) {
      return bookWithExpenses(entry.model.base.book, entry.product, entry.model.band, entry.model.shares);
    },
    derive: function (entry, loaded, book, bookLines) {
      return loaded.engine
        .deriveItsaQuarterlyUpdate(book, bookLines, { periodEndDate: entry.period.to, resources: loaded.resources })
        .then(function (update) {
          return update.periods[0];
        });
    },
    renderAnswer: renderAnswer,
    change: function (entry, target) {
      if (target.name !== "summary-band") return false;
      changeBand(entry, target.value, tradeGroups(formOfEntry(entry)));
      return true;
    },
    input: function (entry, target) {
      var row = target.getAttribute("data-summary-share");
      if (!row) return false;
      entry.model.shares[row] = target.value;
      return true;
    },
    splitTotal: splitTotal,
    feeds: feedsTheUpdate,
    heldAt: function (entry, row, index) {
      var held = entry.model.held[index];
      return held ? heldAmount(row, held) : null;
    },
    paintSplit: function (entry, rowId, root) {
      columnsOf(entry.period).forEach(function (_, index) {
        var sum = root.querySelector("#summary-" + rowId + "-" + index + "-sum");
        if (sum) sum.textContent = splitSum(entry.model.entries[rowId], entry, index);
      });
    },
    splitEntry: function (entry, rowId) {
      var book = entry.model.base.book;
      var columns = columnsOf(entry.period).map(function (quarter) {
        return { from: quarter.from, to: totalDay(quarter, book) };
      });
      var items = itemsOf(entry.model.entries[rowId], columns);
      return { split: true, items: items.length ? items : [KIND.newItem(entry)] };
    },
    newItem: function (entry) {
      var columns = columnsOf(entry.period);
      return { date: totalDay(columns[columns.length - 1], entry.model.base.book), reference: "", amount: "" };
    },
    joinEntry: function (entry, rowId) {
      var typed = {};
      columnTotals(entry.model.entries[rowId], columnsOf(entry.period)).forEach(function (total, index) {
        typed[index] = isNaN(total) ? "" : parts.amountText(total);
        if (typed[index]) entry.model.openTotals[rowId + "-" + index] = true;
      });
      return typed;
    },
    firstField: function (entry, rowId) {
      var first = 0;
      while (entry.model.held[first] && !entry.model.openTotals[rowId + "-" + first]) first++;
      return "summary-" + rowId + "-" + first;
    },
  };
  entryScreens.addKind(KIND);

  global.DiyaGlSummaryEntryItsa = {
    ROWS: ROWS,
    TOTAL_ROWS: TOTAL_ROWS,
    quartersOf: quartersOf,
    columnsOf: columnsOf,
    parse: parse,
    refusalOf: refusalOf,
    rowsOf: rowsOf,
    formOf: formOf,
    linesFromRows: linesFromRows,
    totalsFromLines: totalsFromLines,
    heldFigures: heldFigures,
    bookWithExpenses: bookWithExpenses,
    changeBand: changeBand,
    tradeGroups: tradeGroups,
    blankEntries: blankEntries,
    // What a kind of update with quarters, in a file of its own, is written with.
    KIND: KIND,
    form: {
      isTaken: isTaken,
      quarterLine: quarterLine,
      startYearOf: startYearOf,
      totalDay: totalDay,
      columnOfDay: columnOfDay,
      columnTotals: columnTotals,
      isBlank: isBlank,
      pounds: pounds,
      isPrepared: isPrepared,
      renderReading: renderReading,
      renderQuartersNote: renderQuartersNote,
      renderRowList: renderRowList,
      renderHeldLines: renderHeldLines,
      answerLine: answerLine,
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
