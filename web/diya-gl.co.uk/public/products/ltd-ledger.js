// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// books/products/ltd-ledger.js
//
// The Limited Company view renderers: Bank, Ledgers, P&L, Stock, Fixed
// assets, Business details and Admin. Loaded after products/ltd.js, which
// carries the constants and snapshot builders these functions read off
// global.DiyaGlLtdShared -- the manifest wires each render/bind pair into
// VIEWS itself. The Year and Home views are the shell's own shared
// renderers (see ltd.js's yearTable and months declarations); nothing here
// duplicates them.

(function (global) {
  "use strict";

  var S = global.DiyaGlLtdShared;

  function num(value) {
    return S.num(value);
  }

  function cellValue(results, sheet, cell) {
    return S.cellValue(results, sheet, cell);
  }

  function cellRk(snap, helpers, sheet, cell) {
    return S.cellRk(snap, helpers, sheet, cell);
  }

  function unitOf(productMod, sheet, cell) {
    return S.unitOf(productMod, sheet, cell);
  }

  function labelFor(productMod, sheet, cell, fallback) {
    return S.labelFor(productMod, sheet, cell, fallback);
  }

  function formatByUnit(value, unit, helpers) {
    return S.formatByUnit(value, unit, helpers);
  }

  // A fixed asset's own class enum, translated to the Schedule block's label
  // through S.SCHEDULE_ASSET_CLASSES -- the same key
  // diya-gl-loader.js's ASSET_CLASS_TO_CATEGORY maps a class onto for the
  // calculator, kept here rather than reached for across the bundle
  // boundary.
  var ASSET_CLASS_KEY_BY_ENUM = {
    landBuildings: "land",
    plantMachinery: "plant",
    fixturesFittings: "fixtures",
    computerTechnology: "computer",
    motorVehicles: "motor",
  };

  function assetClassLabel(rawClass) {
    var key = ASSET_CLASS_KEY_BY_ENUM[rawClass];
    var found = null;
    S.SCHEDULE_ASSET_CLASSES.forEach(function (klass) {
      if (klass.key === key) found = klass;
    });
    return (found && found.label) || rawClass || "";
  }

  // ============================== the bank book ==============================

  function bankViewState(snap, helpers) {
    return helpers.viewState("bank", { account: snap.bank.accounts[0].id, settlement: null });
  }

  function accountById(snap, id) {
    return snap.bank.accounts.filter(function (account) {
      return account.id === id;
    })[0];
  }

  function monthLabelOf(snap, monthKey) {
    for (var i = 0; i < snap.months.length; i++) {
      if (snap.months[i].key === monthKey) return snap.months[i].label;
    }
    return monthKey;
  }

  function renderBank(snap, state, helpers) {
    var view = bankViewState(snap, helpers);
    var account = accountById(snap, view.account) || snap.bank.accounts[0];
    var switchHtml =
      '<div class="account-switch" role="group" aria-label="Bank account">' +
      snap.bank.accounts
        .map(function (candidate) {
          return (
            '<button type="button" class="account-switch-btn" data-account="' +
            helpers.esc(candidate.id) +
            '" aria-pressed="' +
            (candidate.id === account.id ? "true" : "false") +
            '">' +
            helpers.esc(candidate.label) +
            "</button>"
          );
        })
        .join("") +
      "</div>";
    return "<h2>Bank</h2>" + switchHtml + renderBalances(snap, helpers, account) + renderSettlements(snap, helpers, view);
  }

  // The month tabs' own opening and closing balances. Only the last month's
  // closing carries two extra keys: the Trial Balance's own echo of that
  // account and the workbook's own last-tab A2, both of which the plan
  // asks to be verified against each other.
  function renderBalances(snap, helpers, account) {
    var months = account.months;
    var rows = months
      .map(function (month, index) {
        var closingRk = "";
        if (index === months.length - 1) {
          var trialBalanceCell = S.TRIAL_BALANCE_BANK_ECHO_CELLS[account.file];
          var echoRk = trialBalanceCell ? cellRk(snap, helpers, S.TRIAL_BALANCE_SHEET, trialBalanceCell) : "";
          var tabRk = cellRk(snap, helpers, account.file + "!" + monthLabelOf(snap, month.month), "A2");
          closingRk = echoRk || tabRk;
        }
        return (
          "<tr><th>" +
          helpers.esc(monthLabelOf(snap, month.month)) +
          '</th><td class="num">' +
          helpers.fmtMoney(month.opening) +
          '</td><td class="num">' +
          helpers.fmtMoney(month.receipts) +
          '</td><td class="num">' +
          helpers.fmtMoney(month.payments) +
          '</td><td class="num"' +
          closingRk +
          ">" +
          helpers.fmtMoney(month.closing) +
          "</td></tr>"
        );
      })
      .join("");
    return (
      '<div class="panel-card"><h3>' +
      helpers.esc(account.label + " balances, month by month") +
      "</h3>" +
      '<table class="register-table"><thead><tr><th>Month</th><th>Opening</th><th>Receipts</th><th>Payments</th><th>Closing</th></tr></thead><tbody>' +
      rows +
      "</tbody></table></div>"
    );
  }

  var SETTLEMENTS_SHOWN = 8;

  // What each kind of suggestion says about the bank line or invoice behind
  // it: the money that carries more than was owed, and the invoice with
  // money still to come or go.
  var SETTLEMENT_WORDS = {
    "sale-from-receipt": { party: " from ", over: true },
    "purchase-from-payment": { party: " to ", over: true },
    "receipt-for-sale": { party: " to " },
    "payment-for-purchase": { party: " from " },
  };

  function settlementSentence(settlement, helpers) {
    var words = SETTLEMENT_WORDS[settlement.kind];
    var change = settlement.changes[0];
    var party = change.counterparty ? words.party + change.counterparty : "";
    var on = " on " + helpers.fmtDate(change.postingDate);
    var part = change.amount < change.of ? helpers.fmtMoney(change.amount) + " of the " : "";
    var whole = helpers.fmtMoney(change.of);
    if (words.over) return part + whole + party + on + (part ? " is more than was owed" : " has no invoice");
    return part + whole + " invoice" + party + on + " is unpaid";
  }

  function settlementAdded(change, helpers) {
    return (
      "Added a " + change.what + " of " + helpers.fmtMoney(change.amount) + (change.counterparty ? " for " + change.counterparty : "") + "."
    );
  }

  function settlementList(settlements, helpers, view) {
    var shown = settlements.slice(0, SETTLEMENTS_SHOWN);
    var items = shown
      .map(function (settlement) {
        var open = view.settlement === settlement.id;
        var change = settlement.changes[0];
        var sentence = settlementSentence(settlement, helpers);
        var controls = open
          ? '<ul class="helper-changes"><li>' +
            helpers.esc(change.what) +
            " " +
            helpers.esc(change.becomes) +
            " — " +
            helpers.fmtMoney(change.amount) +
            " on " +
            helpers.esc(helpers.fmtDate(change.postingDate)) +
            "</li></ul>" +
            '<div class="settlement-actions">' +
            '<button type="button" class="btn btn-primary" data-settlement-apply="' +
            helpers.esc(settlement.id) +
            '">' +
            helpers.esc(settlement.actionLabel) +
            "</button>" +
            '<button type="button" class="btn" data-settlement-cancel="' +
            helpers.esc(settlement.id) +
            '">Cancel</button></div>'
          : '<button type="button" class="btn" data-settlement-preview="' +
            helpers.esc(settlement.id) +
            '" aria-label="' +
            helpers.esc("Preview: " + settlement.title + ", " + sentence) +
            '">Preview</button>';
        return (
          '<li class="settlement"><p><strong>' +
          helpers.esc(settlement.title) +
          "</strong> — " +
          helpers.esc(sentence) +
          "</p>" +
          controls +
          "</li>"
        );
      })
      .join("");
    return (
      '<ul class="settlement-list">' +
      items +
      "</ul>" +
      (settlements.length > shown.length ? '<p class="entries-note">and ' + (settlements.length - shown.length) + " more</p>" : "")
    );
  }

  // Two cards: the money in or out that is more than the invoices and
  // opening balances it could pay, and the invoices no money has paid yet.
  // Applying a suggestion adds its entry as a single undoable step.
  function renderSettlements(snap, helpers, view) {
    var over = [];
    var unpaid = [];
    snap.bank.settlements.forEach(function (settlement) {
      (SETTLEMENT_WORDS[settlement.kind].over ? over : unpaid).push(settlement);
    });
    return (
      '<div class="panel-card"><h3>Payments to match</h3>' +
      (over.length
        ? '<p class="view-lede">' +
          (over.length === 1 ? "1 receipt or payment is" : over.length + " receipts and payments are") +
          " more than your invoices and opening balances account for.</p>" +
          settlementList(over, helpers, view)
        : '<p class="entries-note">Your invoices and opening balances account for every receipt and payment.</p>') +
      "</div>" +
      '<div class="panel-card"><h3>Invoices still unpaid</h3>' +
      (unpaid.length
        ? '<p class="view-lede">' +
          (unpaid.length === 1 ? "1 invoice has" : unpaid.length + " invoices have") +
          " money still to come in or go out.</p>" +
          settlementList(unpaid, helpers, view)
        : '<p class="entries-note">Every invoice in your records is paid.</p>') +
      "</div>"
    );
  }

  function bindBank(root, state, helpers) {
    var view = bankViewState(S.liveSnapshot(), helpers);
    Array.prototype.forEach.call(root.querySelectorAll("[data-account]"), function (button) {
      button.addEventListener("click", function () {
        view.account = button.getAttribute("data-account");
        view.settlement = null;
        helpers.render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-settlement-preview]"), function (button) {
      button.addEventListener("click", function () {
        view.settlement = button.getAttribute("data-settlement-preview");
        helpers.render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-settlement-cancel]"), function (button) {
      button.addEventListener("click", function () {
        view.settlement = null;
        helpers.render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-settlement-apply]"), function (button) {
      button.addEventListener("click", function () {
        var id = button.getAttribute("data-settlement-apply");
        var snap = S.liveSnapshot();
        var engine = snap.context.engine;
        var book = snap.book;
        var lines = snap.lines;
        var change = snap.bank.settlements.filter(function (settlement) {
          return settlement.id === id;
        })[0].changes[0];
        view.settlement = null;
        helpers.commit(
          function () {
            return engine.applySettlement({ book: book, lines: lines }, id);
          },
          "add a " + change.what + " of " + helpers.fmtMoney(change.amount),
          settlementAdded(change, helpers),
        );
      });
    });
  }

  // ============================== trial balance ==============================

  // A quarter's stagger is the month it ends on, counted from January, modulo 3.
  var STAGGER_NAMES = ["January, April, July and October", "February, May, August and November", "March, June, September and December"];

  // The stagger of the company's own VAT quarters, or null when its book does not name them. HMRC's
  // group 1 ends in March, group 2 in April and group 3 in May.
  function ownStagger(book) {
    var group = (book.documentInfo || {})["diya-gl:vatStaggerGroup"];
    if (group) return (group + 1) % 3;
    var firstEnd = book.tax && book.tax.vat && book.tax.vat.firstPeriodEnd;
    return firstEnd ? new Date(firstEnd).getUTCMonth() % 3 : null;
  }

  function trialBalanceViewState(helpers) {
    return helpers.viewState("trial-balance", { period: "year", account: null, focus: null });
  }

  // The picker's value names a period the way the engine does: "year",
  // "month:YYYY-MM" or "vatQuarter:YYYY-MM" (the last month of the quarter).
  function trialBalanceSelection(view) {
    var parts = view.period.split(":");
    return { period: parts[0], month: parts[1], account: view.account };
  }

  function trialBalancePicker(report, view, helpers, book) {
    function option(value, label) {
      return (
        '<option value="' + helpers.esc(value) + '"' + (value === view.period ? " selected" : "") + ">" + helpers.esc(label) + "</option>"
      );
    }
    var months = report.periods.months
      .map(function (month) {
        return option("month:" + month.id, month.label);
      })
      .join("");
    var own = ownStagger(book);
    var quarters = [0, 1, 2]
      .sort(function (a, b) {
        return (b === own) - (a === own);
      })
      .map(function (stagger) {
        var inStagger = report.periods.vatQuarters.filter(function (quarter) {
          return quarter.stagger === stagger;
        });
        if (!inStagger.length) return "";
        return (
          '<optgroup label="VAT quarters ending ' +
          helpers.esc(STAGGER_NAMES[stagger]) +
          '">' +
          inStagger
            .map(function (quarter) {
              return option("vatQuarter:" + quarter.id, quarter.label);
            })
            .join("") +
          "</optgroup>"
        );
      })
      .join("");
    return (
      '<div class="trial-balance-picker"><label for="trial-balance-period">Period</label>' +
      '<select id="trial-balance-period">' +
      option("year", report.periods.year.label) +
      '<optgroup label="Months">' +
      months +
      "</optgroup>" +
      quarters +
      "</select></div>"
    );
  }

  function trialBalanceSide(helpers, amount) {
    return amount ? helpers.fmtMoney(amount) : "";
  }

  // Where a line comes from, in the page's words: "fixedAssets register" reads "Fixed assets register".
  function sourceWords(source) {
    var words = source.replace(/([a-z])([A-Z])(?=[a-z])/g, function (_, before, capital) {
      return before + " " + capital.toLowerCase();
    });
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  // An account's lines, in a row of their own directly under the account.
  // They end with their own total and the account's balance, on the side
  // the trial balance shows it.
  function trialBalanceAccountLinesRow(report, helpers, names) {
    var detail = report.accountLines;
    var rows = detail.rows.length
      ? detail.rows
          .map(function (row) {
            return (
              "<tr><td>" +
              helpers.esc(helpers.fmtDate(row.postingDate)) +
              "</td><td>" +
              helpers.esc(sourceWords(row.source)) +
              "</td><td>" +
              helpers.esc(row.description) +
              '</td><td class="num">' +
              trialBalanceSide(helpers, row.debit) +
              '</td><td class="num">' +
              trialBalanceSide(helpers, row.credit) +
              "</td></tr>"
            );
          })
          .join("")
      : '<tr><td colspan="5">Nothing posts to this account in this period.</td></tr>';
    var net = detail.totals.debit - detail.totals.credit;
    return (
      '<tr class="lines-panel-row" role="row"><td colspan="3" role="cell">' +
      global.DiyaGlFigureLines.panelHtml(helpers, {
        id: "trial-balance-lines",
        heading: "Lines for " + (names[detail.account] || detail.name || detail.account) + ", " + report.label,
        columns: [
          { label: "Date" },
          { label: "Source" },
          { label: "Description" },
          { label: "Debit", num: true },
          { label: "Credit", num: true },
        ],
        bodyHtml: rows,
        footHtml:
          '<tr class="total"><th colspan="3">Total</th><td class="num">' +
          helpers.fmtMoney(detail.totals.debit) +
          '</td><td class="num">' +
          helpers.fmtMoney(detail.totals.credit) +
          '</td></tr><tr class="total" id="trial-balance-lines-balance"><th colspan="3">Balance</th><td class="num">' +
          (net > 0 ? helpers.fmtMoney(net) : "") +
          '</td><td class="num">' +
          (net < 0 ? helpers.fmtMoney(-net) : "") +
          "</td></tr>",
        closeAttr: "data-trial-balance-close",
        closeLabel: "Close the lines for " + (names[detail.account] || detail.name || detail.account),
      }) +
      "</td></tr>"
    );
  }

  // An account's name, with its code under it. An account with no name shows its code alone.
  function accountWords(row, helpers) {
    return (
      '<span class="trial-balance-words"><span class="trial-balance-name">' +
      helpers.esc(row.name || row.account) +
      "</span>" +
      (row.name ? '<span class="trial-balance-code">' + helpers.esc(row.account) + "</span>" : "") +
      "</span>"
    );
  }

  function renderTrialBalance(snap, state, helpers) {
    var view = trialBalanceViewState(helpers);
    var report = snap.context.engine.trialBalanceReport(snap.book, snap.lines, snap.context.taxData, trialBalanceSelection(view));
    var names = global.DiyaGlWords.accountNames(snap.book.accounts);
    var rows = report.accounts
      .map(function (row) {
        var open = view.account === row.account;
        return (
          '<tr class="trial-balance-account" role="row"><th scope="row" role="rowheader"><button type="button" class="trial-balance-account-btn" data-trial-balance-account="' +
          helpers.esc(row.account) +
          '" aria-expanded="' +
          (open ? "true" : "false") +
          (open ? '" aria-controls="trial-balance-lines' : "") +
          '">' +
          accountWords(row, helpers) +
          '<span class="trial-balance-chevron" aria-hidden="true"></span></button></th><td class="num" role="cell">' +
          trialBalanceSide(helpers, row.debit) +
          '</td><td class="num" role="cell">' +
          trialBalanceSide(helpers, row.credit) +
          "</td></tr>" +
          (open && report.accountLines ? trialBalanceAccountLinesRow(report, helpers, names) : "")
        );
      })
      .join("");
    var balanced = Math.abs(report.totals.debit - report.totals.credit) < 0.005;
    var apart = report.apart.length
      ? '<div class="entries-note" id="trial-balance-apart"><p>' +
        report.apart.length +
        (report.apart.length === 1
          ? " line posts to no account and is left out of the totals:"
          : " lines post to no account and are left out of the totals:") +
        "</p><ul>" +
        report.apart
          .map(function (entry) {
            return "<li>" + helpers.esc(entry.entryNumber + " (" + entry.reason + ")") + "</li>";
          })
          .join("") +
        "</ul></div>"
      : "";
    return (
      "<h2>Trial balance</h2>" +
      '<p class="view-lede">Every account\'s balance from the lines and registers in your records, ' +
      helpers.esc(report.label) +
      ".</p>" +
      trialBalancePicker(report, view, helpers, snap.book) +
      '<div class="panel-card"><div class="trial-balance-scroll"><table class="register-table" id="trial-balance-table" role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader">Account</th><th role="columnheader">Debit</th><th role="columnheader">Credit</th></tr></thead><tbody role="rowgroup">' +
      rows +
      '</tbody><tfoot role="rowgroup"><tr class="total" role="row"><th role="rowheader">Total</th><td class="num" role="cell" id="trial-balance-total-debit">' +
      helpers.fmtMoney(report.totals.debit) +
      '</td><td class="num" role="cell" id="trial-balance-total-credit">' +
      helpers.fmtMoney(report.totals.credit) +
      "</td></tr></tfoot></table></div>" +
      '<p class="entries-note" id="trial-balance-status">' +
      (balanced
        ? "Debits equal credits."
        : "Debits and credits differ by " + helpers.fmtMoney(Math.abs(report.totals.debit - report.totals.credit)) + ".") +
      "</p>" +
      apart +
      "</div>"
    );
  }

  // A press re-renders the view, so the bind step puts focus where the press
  // left it: view.focus names the lines heading or the account button.
  function restoreTrialBalanceFocus(root, view) {
    var focus = view.focus;
    view.focus = null;
    if (!focus) return;
    if (focus.target === "lines") {
      var panel = root.querySelector("#trial-balance-lines");
      if (panel) global.DiyaGlFigureLines.focusPanel(panel);
      return;
    }
    var button = root.querySelector('[data-trial-balance-account="' + focus.account + '"]');
    if (button) button.focus();
  }

  function bindTrialBalance(root, state, helpers) {
    var view = trialBalanceViewState(helpers);
    function closeLines() {
      var account = view.account;
      view.account = null;
      view.focus = { target: "account", account: account };
      helpers.render();
    }
    var picker = root.querySelector("#trial-balance-period");
    if (picker) {
      picker.addEventListener("change", function () {
        view.period = picker.value;
        view.account = null;
        helpers.render();
      });
    }
    Array.prototype.forEach.call(root.querySelectorAll("[data-trial-balance-account]"), function (button) {
      var account = button.getAttribute("data-trial-balance-account");
      button.addEventListener("click", function () {
        if (view.account === account) {
          closeLines();
          return;
        }
        view.account = account;
        view.focus = { target: "lines" };
        helpers.render();
      });
      if (view.account === account) {
        button.addEventListener("keydown", function (event) {
          if (event.key === "Escape") closeLines();
        });
      }
    });
    var lines = root.querySelector("#trial-balance-lines");
    if (lines) {
      lines.addEventListener("keydown", function (event) {
        if (event.key === "Escape") closeLines();
      });
    }
    var close = root.querySelector("[data-trial-balance-close]");
    if (close) close.addEventListener("click", closeLines);
    restoreTrialBalanceFocus(root, view);
  }

  // ============================== ledgers ==============================

  // Every CELL_MAP row of one report section, as a label/value/key panel --
  // the Debtors and creditors view's own copy of the same small builder ltd-forms.js uses
  // for Directors' Report and Fixed Asset Note. The Trial Balance carries
  // several opening and closing balances (bank, creditors, share capital,
  // stock, HMRC) that the debtors/creditors panels below do not name; this
  // is where the rest of them render, both directions covered at once.
  // extraCells: [sheet, cell, label] rows the cell map does not carry for
  // the section, shown after its own, in the cell's own sign.
  function sectionCardFromCellMap(snap, helpers, sectionName, title, extraCells) {
    var productMod = snap.context.productMod;
    var rows = productMod.CELL_MAP.filter(function (entry) {
      return entry[4] === sectionName;
    })
      .concat(extraCells || [])
      .map(function (entry) {
        return {
          label: labelFor(productMod, entry[0], entry[1], entry[2] || entry[0] + "!" + entry[1]),
          text: formatByUnit(cellValue(snap.results, entry[0], entry[1]), unitOf(productMod, entry[0], entry[1]), helpers),
          rKeyAttr: cellRk(snap, helpers, entry[0], entry[1]),
        };
      });
    return '<div class="panel-card"><h3>' + helpers.esc(title) + "</h3>" + helpers.kvRows(rows) + "</div>";
  }

  function renderLedgers(snap, state, helpers) {
    function total(rows) {
      return rows.reduce(function (sum, entry) {
        return sum + num(entry.amount);
      }, 0);
    }
    // The listing's own total and the trial balance cell named for it are
    // the same figure for the debtors listings and the opening creditors
    // one -- the balance is nothing more than what was outstanding at that
    // moment. The trial balance holds a creditor as a credit, a negative
    // figure, so a creditors listing is compared with that figure negated.
    // The closing creditors listing can still land elsewhere: the trial
    // balance nets a year of invoices, payments, CIS withholding and the hire
    // purchase agreements moved off the row, none of which the listing
    // carries. A figure keyed to the cell shows the cell's own value, so only
    // a debtors listing, which shares the cell's sign, carries the key: on
    // its total where the two agree, on the trial balance row where they do
    // not. The trial balance card below shows every cell with its key.
    function side(title, ledger, trialBalanceCell, listingSign) {
      var listingTotal = total(ledger.rows);
      var trialBalanceValue = listingSign * cellValue(snap.results, S.TRIAL_BALANCE_SHEET, trialBalanceCell);
      var differencePence = Math.round(trialBalanceValue * 100) - Math.round(listingTotal * 100);
      var listingIsTrialBalanceFigure = differencePence === 0;
      var trialBalanceKey = listingSign === 1 ? cellRk(snap, helpers, S.TRIAL_BALANCE_SHEET, trialBalanceCell) : "";
      var body = ledger.rows.length
        ? ledger.rows
            .map(function (entry) {
              return (
                "<tr><td>" +
                helpers.esc(entry.counterparty || "") +
                "</td><td>" +
                helpers.esc(entry.invoice || "") +
                '</td><td class="num">' +
                helpers.fmtMoney(num(entry.amount)) +
                "</td></tr>"
              );
            })
            .join("")
        : '<tr><td colspan="3">This book records none.</td></tr>';
      var totalRow =
        '<tr class="total"><th colspan="2">Total</th><td class="num"' +
        (listingIsTrialBalanceFigure ? trialBalanceKey : "") +
        ">" +
        helpers.fmtMoney(listingTotal) +
        "</td></tr>";
      var trialBalanceRow = listingIsTrialBalanceFigure
        ? ""
        : '<tr class="total"><th colspan="2">Per trial balance, differs by ' +
          helpers.fmtMoney(Math.abs(differencePence) / 100) +
          '</th><td class="num"' +
          trialBalanceKey +
          ">" +
          helpers.fmtMoney(trialBalanceValue) +
          "</td></tr>";
      return (
        '<div class="panel-card"><h3>' +
        title +
        '</h3><table class="register-table"><thead><tr><th>Contact</th><th class="text">Invoice</th><th>Amount</th></tr></thead><tbody>' +
        body +
        "</tbody><tfoot>" +
        totalRow +
        trialBalanceRow +
        "</tfoot></table></div>"
      );
    }
    var ledgers = snap.ledgers;
    var tb = S.LEDGER_TRIAL_BALANCE_CELLS;
    return (
      "<h2>Debtors and creditors</h2>" +
      '<p class="view-lede">Who owed the business and who it owed, at the start of the year and at the end.</p>' +
      '<div class="panel-grid">' +
      side("Debtors brought forward", ledgers.debtors.opening, tb.debtors.opening, 1) +
      side("Debtors carried forward", ledgers.debtors.closing, tb.debtors.closing, 1) +
      side("Creditors brought forward", ledgers.creditors.opening, tb.creditors.opening, -1) +
      side("Creditors carried forward", ledgers.creditors.closing, tb.creditors.closing, -1) +
      "</div>" +
      sectionCardFromCellMap(
        snap,
        helpers,
        "Trial Balance",
        "Trial balance, brought and carried forward",
        trialBalanceCellsOffTheMap(snap.context.productMod),
      )
    );
  }

  // The ledger cells the Trial Balance section of the cell map leaves out, so
  // each shows on this view with its key in its own sign.
  function trialBalanceCellsOffTheMap(productMod) {
    var tb = S.LEDGER_TRIAL_BALANCE_CELLS;
    var labels = {};
    labels[tb.debtors.opening] = "Opening: Trade Debtors";
    labels[tb.debtors.closing] = "Final: Trade Debtors";
    labels[tb.creditors.opening] = "Opening: Trade Creditors";
    labels[tb.creditors.closing] = "Final: Trade Creditors";
    return Object.keys(labels)
      .filter(function (cell) {
        return !productMod.CELL_MAP.some(function (entry) {
          return entry[0] === S.TRIAL_BALANCE_SHEET && entry[1] === cell && entry[4] === "Trial Balance";
        });
      })
      .map(function (cell) {
        return [S.TRIAL_BALANCE_SHEET, cell, labels[cell]];
      });
  }

  // ============================== profit and loss ==============================

  var MONTH_COLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];

  function rowNumber(cell) {
    return cell.replace(/^[A-Z]+/, "");
  }

  function renderProfitLoss(snap, state, helpers) {
    var view = helpers.viewState("profit-loss", { monthsOpen: false });
    var productMod = snap.context.productMod;
    var rows = snap.categories.filter(function (row) {
      return row.cell;
    });
    var statement =
      '<div class="panel-card panel-form-width">' +
      helpers.kvRows(
        rows.map(function (row) {
          return {
            label: row.label,
            value: cellValue(snap.results, row.sheet, row.cell),
            rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell),
            total: !!row.computed,
          };
        }),
      ) +
      "</div>";
    return (
      "<h2>P&amp;L</h2>" +
      statement +
      '<button type="button" class="btn" id="pl-months-toggle" aria-expanded="' +
      (view.monthsOpen ? "true" : "false") +
      '">' +
      (view.monthsOpen ? "Hide the months" : "Show the months") +
      "</button>" +
      (view.monthsOpen ? renderProfitLossMonths(snap, helpers, productMod, rows) : "")
    );
  }

  function renderProfitLossMonths(snap, helpers, productMod, rows) {
    var months = snap.months;
    var head =
      "<tr><th>Row</th>" +
      months
        .map(function (month) {
          return "<th>" + helpers.esc(month.label) + "</th>";
        })
        .join("") +
      "</tr>";
    var body = rows
      .map(function (row) {
        var cells = months
          .map(function (month, index) {
            var col = MONTH_COLS[index];
            var cell = col + rowNumber(row.cell);
            var value = snap.results[S.PL_SHEET] && snap.results[S.PL_SHEET][cell];
            if (value === undefined) return '<td class="num">—</td>';
            return '<td class="num"' + cellRk(snap, helpers, S.PL_SHEET, cell) + ">" + helpers.fmtMoney(value) + "</td>";
          })
          .join("");
        return "<tr><th>" + helpers.esc(row.label) + "</th>" + cells + "</tr>";
      })
      .join("");
    return (
      '<div class="ltd-months-scroll"><table class="register-table ltd-months-table"><thead>' +
      head +
      "</thead><tbody>" +
      body +
      "</tbody></table></div>"
    );
  }

  function bindProfitLoss(root, state, helpers) {
    var toggle = root.querySelector("#pl-months-toggle");
    if (!toggle) return;
    toggle.addEventListener("click", function () {
      var view = helpers.viewState("profit-loss", { monthsOpen: false });
      view.monthsOpen = !view.monthsOpen;
      helpers.render();
    });
  }

  // ============================== stock ==============================

  function renderStock(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var opening = cellValue(snap.results, S.STOCK_SHEET, S.STOCK_CELLS.opening);
    var calculated = cellValue(snap.results, S.STOCK_SHEET, S.STOCK_CELLS.calculated);
    var counted = cellValue(snap.results, S.STOCK_SHEET, S.STOCK_CELLS.counted);
    var adjustment = cellValue(snap.results, S.STOCK_SHEET, S.STOCK_CELLS.adjustment);
    var materialsPercent = snap.stock.materialsPercent;
    return (
      "<h2>Stock</h2>" +
      '<p class="view-lede">The year\'s stock movement, the calculated figure the materials percentage below drives, and the physical count against it.</p>' +
      '<div class="panel-card panel-form-width">' +
      '<div class="editable-field"><label for="ltd-materials-percent">' +
      helpers.esc(labelFor(productMod, S.STOCK_SHEET, S.STOCK_CELLS.materialsPercent, "Materials percentage")) +
      '</label><input id="ltd-materials-percent" type="text" inputmode="decimal" data-stock-field="materialsPercent" value="' +
      (materialsPercent === null ? "" : helpers.esc(percentText(materialsPercent))) +
      '"' +
      cellRk(snap, helpers, S.STOCK_SHEET, S.STOCK_CELLS.materialsPercent) +
      " /></div>" +
      helpers.readOnlyField(labelFor(productMod, S.STOCK_SHEET, S.STOCK_CELLS.opening, "Opening stock"), helpers.fmtMoney(opening), {
        rKeyAttr: cellRk(snap, helpers, S.STOCK_SHEET, S.STOCK_CELLS.opening),
      }) +
      helpers.readOnlyField(
        labelFor(productMod, S.STOCK_SHEET, S.STOCK_CELLS.calculated, "Closing stock (calculated)"),
        helpers.fmtMoney(calculated),
        { rKeyAttr: cellRk(snap, helpers, S.STOCK_SHEET, S.STOCK_CELLS.calculated) },
      ) +
      '<div class="editable-field"><label for="ltd-stock-count">' +
      helpers.esc(labelFor(productMod, S.STOCK_SHEET, S.STOCK_CELLS.counted, "Closing stock (physical count)")) +
      '</label><span class="field-hint" id="ltd-stock-count-hint">Count the stock on the last day of the year, and type what it cost. Until then, and when you empty the box, it holds the calculated figure.</span>' +
      '<input id="ltd-stock-count" type="text" inputmode="decimal" autocomplete="off" aria-describedby="ltd-stock-count-hint" data-stock-field="closingValue" data-stored="' +
      counted.toFixed(2) +
      '" value="' +
      helpers.esc(helpers.fmtMoney(counted)) +
      '"' +
      cellRk(snap, helpers, S.STOCK_SHEET, S.STOCK_CELLS.counted) +
      " /></div>" +
      helpers.readOnlyField(
        labelFor(productMod, S.STOCK_SHEET, S.STOCK_CELLS.adjustment, "Stock loss adjustment"),
        helpers.fmtMoney(adjustment),
        { rKeyAttr: cellRk(snap, helpers, S.STOCK_SHEET, S.STOCK_CELLS.adjustment) },
      ) +
      "</div>" +
      global.DiyaGlEntryForms.wayIn(
        "Stock you buy goes in Purchases, under Materials / Stock. The opening stock comes from the opening balance sheet, under Business details.",
        [
          {
            label: "Add a stock purchase",
            journal: "purchases",
            account: snap.context.engine.accountOfLongCode("ltd", "stock-and-materials"),
          },
        ],
      )
    );
  }

  function percentText(fraction) {
    return Number((fraction * 100).toPrecision(12)) + "%";
  }

  function snapshotMaterialsPercent() {
    return S.liveSnapshot().stock.materialsPercent;
  }

  // The count at the year end. The workbook's Stock sheet takes it beside the calculated figure, and
  // its trial balance posts the difference, so the book needs no journal of its own for it.
  function bindStockCount(input, helpers) {
    var committed = input.getAttribute("data-stored");
    helpers.showStoredFormWhileEditing(input, function (stored) {
      return helpers.fmtMoney(Number(stored));
    });
    input.addEventListener("input", function () {
      input.setAttribute("data-dirty", input.value === committed ? "false" : "true");
    });
    input.addEventListener("change", function () {
      var typed = String(input.value).replace(/[£,\s]/g, "");
      var value = Number(typed);
      input.setAttribute("data-dirty", "false");
      if (!isFinite(value) || value < 0) {
        input.value = committed;
        helpers.showToast("That is not an amount of stock. Your records are unchanged.");
        return;
      }
      if (typed !== "" && Math.abs(value - Number(committed)) < 1e-9) return;
      var next = JSON.parse(JSON.stringify(S.liveSnapshot().book));
      next.stock = Object.assign({}, next.stock);
      if (typed === "") delete next.stock.closingValue;
      else next.stock.closingValue = value;
      helpers.commitBook(
        next,
        typed === "" ? "take out the closing stock count" : "change the closing stock count",
        typed === "" ? "The closing stock is the calculated figure again." : "Changed the closing stock count.",
      );
    });
  }

  function bindStock(root, state, helpers) {
    var count = root.querySelector('[data-stock-field="closingValue"]');
    if (count) bindStockCount(count, helpers);
    var input = root.querySelector('[data-stock-field="materialsPercent"]');
    if (!input) return;
    var committed = input.value;
    input.addEventListener("change", function () {
      var typed = String(input.value).replace(/[%\s]/g, "");
      var percent = Number(typed);
      if (typed === "" || !isFinite(percent)) {
        input.value = committed;
        helpers.showToast("That is not a percentage, such as 3%. The book is unchanged.");
        return;
      }
      // The book keeps the workbook's own fraction: 3% is 0.03.
      var value = Number((percent / 100).toPrecision(12));
      if (value === snapshotMaterialsPercent()) {
        input.value = committed;
        return;
      }
      var next = JSON.parse(JSON.stringify(S.liveSnapshot().book));
      if (!next.stock) next.stock = {};
      next.stock.materialsPercent = value;
      helpers.commitBook(next, "change the materials percentage", "Changed the materials percentage.");
    });
  }

  // ============================== fixed assets ==============================

  function renderFixedAssets(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var assets = snap.fixedAssets;

    var broughtForward = assets.broughtForward.length
      ? assets.broughtForward
          .map(function (asset) {
            return (
              "<tr><td>" +
              helpers.esc(asset.description) +
              "</td><td>" +
              helpers.esc(assetClassLabel(asset.assetClass)) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.cost) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.accumulatedDepreciation) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.writtenDownValue) +
              "</td></tr>"
            );
          })
          .join("")
      : '<tr><td colspan="5">No assets came into the year.</td></tr>';

    var additions = assets.additions.length
      ? assets.additions
          .map(function (asset) {
            return (
              "<tr><td>" +
              helpers.esc(helpers.fmtDate(asset.postingDate)) +
              "</td><td>" +
              helpers.esc(asset.description) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.cost) +
              "</td></tr>"
            );
          })
          .join("")
      : '<tr><td colspan="3">No assets bought during the year.</td></tr>';

    // Row 1's own grand totals beyond SCHEDULE_TOTAL_CELLS: written down
    // value carried forward on the existing-assets side (G), accumulated
    // depreciation carried forward on the current-year side (J), and the
    // disposals columns (V sale proceeds, W cost, X depreciation).
    var EXTRA_SCHEDULE_TOTAL_CELLS = ["G1", "J1", "V1", "W1", "X1"];

    var scheduleRows = S.SCHEDULE_TOTAL_CELLS.concat(EXTRA_SCHEDULE_TOTAL_CELLS).map(function (cell) {
      return {
        label: labelFor(productMod, S.SCHEDULE_SHEET, cell, S.SCHEDULE_SHEET + "!" + cell),
        value: cellValue(snap.results, S.SCHEDULE_SHEET, cell),
        rKeyAttr: cellRk(snap, helpers, S.SCHEDULE_SHEET, cell),
      };
    });

    // The depreciation rate sits on each class's own label row, a few rows
    // above its existingTotalRow; the schedule carries no row of its own
    // that names both, so the pairing is made here.
    var SCHEDULE_CLASS_RATE_ROW = { land: 7, plant: 13, fixtures: 24, computer: 32, motor: 43 };
    // Assets of the same class bought during the year total on a second
    // block further down the schedule, at these rows.
    var SCHEDULE_CLASS_NEW_TOTAL_ROW = { land: 64, plant: 75, fixtures: 83, computer: 94, motor: 108 };

    function scheduleFigureCell(cell, unit) {
      return (
        '<td class="num"' +
        cellRk(snap, helpers, S.SCHEDULE_SHEET, cell) +
        ">" +
        formatByUnit(cellValue(snap.results, S.SCHEDULE_SHEET, cell), unit || "money", helpers) +
        "</td>"
      );
    }

    var classRows = S.SCHEDULE_ASSET_CLASSES.map(function (klass) {
      var row = klass.existingTotalRow;
      return (
        "<tr><th>" +
        helpers.esc(klass.label) +
        "</th>" +
        scheduleFigureCell("E" + row) +
        scheduleFigureCell("F" + row) +
        scheduleFigureCell("H" + SCHEDULE_CLASS_RATE_ROW[klass.key], "rate") +
        scheduleFigureCell("I" + row) +
        scheduleFigureCell("W" + row) +
        scheduleFigureCell("X" + row) +
        "</tr>"
      );
    }).join("");

    var newClassRows = S.SCHEDULE_ASSET_CLASSES.map(function (klass) {
      var row = SCHEDULE_CLASS_NEW_TOTAL_ROW[klass.key];
      return (
        "<tr><th>" +
        helpers.esc(klass.label) +
        "</th>" +
        scheduleFigureCell("E" + row) +
        scheduleFigureCell("F" + row) +
        scheduleFigureCell("I" + row) +
        scheduleFigureCell("W" + row) +
        scheduleFigureCell("X" + row) +
        "</tr>"
      );
    }).join("");

    var agreements = assets.agreements.length
      ? assets.agreements
          .map(function (agreement) {
            function figure(field) {
              if (!agreement.row) return '<td class="num">—</td>';
              var cell = S.HP_COLUMNS[field] + agreement.row;
              return (
                '<td class="num"' +
                cellRk(snap, helpers, S.HP_SHEET, cell) +
                ">" +
                helpers.fmtMoney(cellValue(snap.results, S.HP_SHEET, cell)) +
                "</td>"
              );
            }
            return (
              "<tr><td>" +
              helpers.esc(agreement.agreementID || "") +
              "</td><td>" +
              helpers.esc(agreement.financeCompany || "") +
              '</td><td class="num">' +
              helpers.fmtMoney(agreement.amountFinanced) +
              '</td><td class="num">' +
              helpers.esc(String(agreement.termMonths || "")) +
              "</td>" +
              figure("monthlyPayment") +
              figure("capital") +
              figure("interest") +
              "</tr>"
            );
          })
          .join("")
      : '<tr><td colspan="7">This book carries no hire purchase agreements.</td></tr>';

    return (
      "<h2>Fixed assets</h2>" +
      '<div class="panel-card"><h3>Brought into the year</h3><div class="ltd-months-scroll">' +
      '<table class="register-table"><thead><tr><th>Asset</th><th class="text">Class</th><th>Cost</th><th>Depreciation</th><th>Written down</th></tr></thead><tbody>' +
      broughtForward +
      "</tbody></table></div>" +
      global.DiyaGlEntryForms.wayIn(
        "An asset the company owned when the year began goes on the Schedule sheet of Fixedassets.xlsx. Type it there, then open the workbooks here.",
        [{ label: "Open your workbooks", open: "file" }],
      ) +
      "</div>" +
      '<div class="panel-card"><h3>Bought during the year</h3>' +
      '<table class="register-table"><thead><tr><th>Date</th><th class="text">Asset</th><th>Cost</th></tr></thead><tbody>' +
      additions +
      "</tbody></table>" +
      global.DiyaGlEntryForms.wayIn("An asset you buy goes in Purchases, and shows here.", [
        {
          label: "Add an asset you bought",
          journal: "purchases",
          account: snap.context.engine.accountOfLongCode("ltd", "fixed-asset-purchases"),
        },
      ]) +
      "</div>" +
      '<div class="panel-card"><h3>The schedule\'s own totals</h3>' +
      helpers.kvRows(scheduleRows) +
      "</div>" +
      '<div class="panel-card"><h3>Class totals, existing assets</h3><div class="ltd-months-scroll">' +
      '<table class="register-table"><thead><tr><th>Class</th><th>Cost</th><th>Depreciation</th><th>Rate</th><th>Charge this year</th><th>Disposals: cost</th><th>Disposals: depreciation</th></tr></thead><tbody>' +
      classRows +
      "</tbody></table></div></div>" +
      '<div class="panel-card"><h3>Class totals, assets bought this year</h3><div class="ltd-months-scroll">' +
      '<table class="register-table"><thead><tr><th>Class</th><th>Cost</th><th>Depreciation</th><th>Charge this year</th><th>Disposals: cost</th><th>Disposals: depreciation</th></tr></thead><tbody>' +
      newClassRows +
      "</tbody></table></div></div>" +
      '<div class="panel-card"><h3>Hire purchase</h3><div class="ltd-months-scroll">' +
      '<table class="register-table"><thead><tr><th>Agreement</th><th class="text">Finance company</th><th>Financed</th><th>Months</th><th>Monthly</th><th>Capital</th><th>Interest</th></tr></thead><tbody>' +
      agreements +
      '</tbody><tfoot><tr class="total"><th colspan="2">Long-term creditor</th><td class="num"' +
      cellRk(snap, helpers, S.HP_SHEET, S.HP_TOTAL_CELL) +
      ">" +
      helpers.fmtMoney(cellValue(snap.results, S.HP_SHEET, S.HP_TOTAL_CELL)) +
      '</td><td colspan="4"></td></tr></tfoot></table></div></div>'
    );
  }

  // ============================== business details ==============================

  var FIRST_DIRECTOR_CELL = "E5";

  function periodAndVatFields(book, helpers) {
    var info = book.documentInfo || {};
    var entity = book.entityInformation || {};
    return (
      helpers.field("Period start", "periodCoveredStart", info.periodCoveredStart, {
        type: "date",
        periodEdge: "start",
        wholeMonths: true,
      }) +
      helpers.field("Year end", "periodCoveredEnd", info.periodCoveredEnd, {
        type: "date",
        periodEdge: "end",
        wholeMonths: true,
        hint: "The last day of a month. Changing this loads that year's tax rates and runs every check again.",
      }) +
      helpers.readOnlyField("VAT registered", entity["diya-gl:vatRegistered"] === true ? "Yes" : "No")
    );
  }

  // Where an opening balance sheet comes from, for a company that has none here yet or a wrong one.
  function openingBalanceWaysIn(helpers) {
    var text =
      "A new company starts from nil. For a company that traded last year, type last year's closing figures on the OpenAccounts sheet of this year's workbook, then open the workbooks here.";
    var ways = [{ label: "Open your workbooks", open: "file" }];
    if (helpers.looksUpCompanies()) {
      text += " Or look the company up at Companies House, which starts a new book from its last filed accounts.";
      ways.push({ label: "Look up the company", open: "company" });
    }
    return global.DiyaGlEntryForms.wayIn(text, ways);
  }

  function renderBusinessDetails(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var entity = snap.book.entityInformation || {};
    var director = (snap.book.employees || []).filter(function (employee) {
      return employee.isDirector;
    })[0];

    var entityRows = helpers
      .sectionRows(S.BUSINESS_DETAILS_SECTION)
      .map(function (row) {
        var mapping = S.ENTITY_FIELD_BY_CELL[row.cell];
        if (row.cell === FIRST_DIRECTOR_CELL) {
          // The writer takes the first director's name from the book's own
          // director list, not from entityInformation, so it renders
          // read-only here.
          return helpers.readOnlyField(row.label, (director && director.name) || "", {
            rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell),
          });
        }
        if (!mapping) {
          // A figure the workbook works out, such as franked investment income.
          return helpers.readOnlyField(
            row.label,
            formatByUnit(cellValue(snap.results, row.sheet, row.cell), unitOf(productMod, row.sheet, row.cell), helpers),
            { rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell) },
          );
        }
        var value = mapping.path ? entity[mapping.path.slice(S.ENTITY_PATH_PREFIX.length)] : entity[mapping.field];
        return helpers.field(row.label, mapping.field, value || "", {
          rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell),
          path: mapping.path,
        });
      })
      .join("");

    // Read-only throughout: the opening balance sheet is calculated from the
    // book's own opening journal lines (the "OB-001" lines
    // buildOpeningBalance() reads, diya-gl-loader.js), not from a
    // book.openingBalances field a form could write straight back to -- a
    // book's openingBalances only exists as extractBook()'s own read-back of
    // the same cells, with no path from there into the calculator. Editing
    // an opening balance is a lines edit, not a book-field edit.
    var openingRows = helpers
      .sectionRows(S.OPENING_BALANCE_SECTION)
      .map(function (row) {
        var value = cellValue(snap.results, row.sheet, row.cell);
        var text = formatByUnit(value, unitOf(productMod, row.sheet, row.cell), helpers);
        return helpers.readOnlyField(row.label, text, { rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell) });
      })
      .join("");

    return (
      "<h2>Business details</h2>" +
      '<div class="panel-card panel-form-width">' +
      entityRows +
      periodAndVatFields(snap.book, helpers) +
      helpers.flatRateFields(snap.book) +
      "</div>" +
      "<h3>Opening balance sheet</h3>" +
      '<p class="view-lede">What the company owned and owed when the year began. Net book value, cash and bank, and tax and social security each total several accounts.</p>' +
      openingBalanceWaysIn(helpers) +
      '<div class="panel-card panel-form-width">' +
      openingRows +
      "</div>"
    );
  }

  function bindBusinessDetails(root, state, helpers) {
    helpers.bindBookFields(root);
  }

  // ============================== admin ==============================

  // Every cell in this list already declares unit "rate" (RATE_CELLS.Admin,
  // app/products/ltd.js), which the shared formatByUnit reads as a fraction
  // and multiplies by 100 -- correct for P9 (marginal relief) and G15-G19
  // (depreciation), both genuine fractions. P6/P7/R6/R7 (corporation tax
  // rates), M19 (VAT rate) and G5-G8 (capital allowances) hold a whole
  // percent instead -- the calculator's own Math.round(rate * 100), the
  // same fact ltd-forms.js's own "percent" format documents against the
  // same cells -- so the shared formatter doubles them (P6's 19 becomes
  // "1900%"). Formatted here the way ltd-forms.js already does, rather than
  // widening the shared "rate" unit's own meaning for every other view.
  var ADMIN_WHOLE_PERCENT_CELLS = ["P6", "P7", "R6", "R7", "M19", "G5", "G6", "G7", "G8"];

  // O16/O17 hold the mileage rate in pounds per mile (0.45 = 45p), not a
  // rate at all -- fmtRate would print "45%".
  var ADMIN_PENCE_PER_MILE_CELLS = ["O16", "O17"];

  function adminCellText(value, cell, helpers) {
    if (ADMIN_WHOLE_PERCENT_CELLS.indexOf(cell) !== -1) {
      return typeof value === "number" ? String(Math.round(value * 100) / 100) + "%" : helpers.esc(String(value));
    }
    if (ADMIN_PENCE_PER_MILE_CELLS.indexOf(cell) !== -1) {
      return typeof value === "number" ? helpers.fmtPence(value) : helpers.esc(String(value));
    }
    return null;
  }

  // The name the Admin sheet's own label cells give a cell
  // (app/products/ltd/admin-cell-names.js); a corporation tax row adds the
  // financial year its row charges.
  function adminCellName(snap, cell) {
    var named = snap.context.productMod.ADMIN_CELL_NAMES[cell];
    if (!named) return null;
    if (!named.yearCell) return named.name;
    var year = cellValue(snap.results, S.ADMIN_SECTION, named.yearCell);
    return typeof year === "number" ? named.name + ", financial year " + year : named.name;
  }

  function renderAdmin(snap, state, helpers) {
    var productMod = snap.context.productMod;
    function row(cell, label) {
      var value = cellValue(snap.results, S.ADMIN_SECTION, cell);
      var ref = S.ADMIN_SECTION + "!" + cell;
      return {
        label: label || adminCellName(snap, cell) || labelFor(productMod, S.ADMIN_SECTION, cell, ref),
        ref: ref,
        text: adminCellText(value, cell, helpers) || formatByUnit(value, unitOf(productMod, S.ADMIN_SECTION, cell), helpers),
        rKeyAttr: cellRk(snap, helpers, S.ADMIN_SECTION, cell),
      };
    }
    var rateRows = S.ADMIN_RATE_CELLS.map(function (cell) {
      return row(cell);
    });
    // The count that divides both marginal relief limits, read alongside the
    // rates it divides rather than folded into ADMIN_RATE_CELLS -- it is a
    // count, not a rate, and adminCellText's ADMIN_COUNT_CELLS branch
    // formats it as one.
    var associatedCompaniesRow = row("P14", "Number of associated companies");
    var capitalAllowanceRows = S.ADMIN_CAPITAL_ALLOWANCE_CELLS.map(function (cell) {
      return row(cell);
    });
    var depreciationRows = S.ADMIN_DEPRECIATION_CELLS.map(function (cell) {
      return row(cell);
    });
    var mileageRows = S.ADMIN_MILEAGE_CELLS.map(function (cell) {
      return row(cell);
    });
    var vatRow = row(S.ADMIN_VAT_RATE_CELL);

    var straddles = cellValue(snap.results, "CorporationTax", "A34") > 0;
    var financialYearRows = S.ADMIN_FINANCIAL_YEAR_ROWS.filter(function (fyRow, index) {
      return index === 0 || straddles;
    })
      .map(function (fyRow) {
        return (
          "<tr><td" +
          cellRk(snap, helpers, S.ADMIN_SECTION, fyRow.year) +
          ">" +
          helpers.esc(String(cellValue(snap.results, S.ADMIN_SECTION, fyRow.year))) +
          "</td><td" +
          cellRk(snap, helpers, S.ADMIN_SECTION, fyRow.start) +
          ">" +
          formatByUnit(cellValue(snap.results, S.ADMIN_SECTION, fyRow.start), "date", helpers) +
          "</td><td" +
          cellRk(snap, helpers, S.ADMIN_SECTION, fyRow.end) +
          ">" +
          formatByUnit(cellValue(snap.results, S.ADMIN_SECTION, fyRow.end), "date", helpers) +
          "</td></tr>"
        );
      })
      .join("");

    return (
      "<h2>Admin</h2>" +
      '<p class="view-lede rate-provenance">The tax year\'s rates and thresholds as the package was generated with them, read-only.</p>' +
      '<div class="panel-card"><h3>Corporation tax and capital allowance rates</h3>' +
      helpers.kvRows(rateRows.concat([associatedCompaniesRow]).concat(capitalAllowanceRows)) +
      "</div>" +
      '<div class="panel-card"><h3>Depreciation rates</h3>' +
      helpers.kvRows(depreciationRows) +
      "</div>" +
      '<div class="panel-card"><h3>Mileage and VAT</h3>' +
      helpers.kvRows(mileageRows.concat([vatRow])) +
      "</div>" +
      '<div class="panel-card"><h3>Financial years in the period</h3>' +
      '<table class="register-table"><thead><tr><th>Year</th><th class="text">Start</th><th class="text">End</th></tr></thead><tbody>' +
      financialYearRows +
      "</tbody></table></div>"
    );
  }

  global.DiyaGlLtdLedger = {
    renderBank: renderBank,
    bindBank: bindBank,
    renderLedgers: renderLedgers,
    renderTrialBalance: renderTrialBalance,
    bindTrialBalance: bindTrialBalance,
    renderProfitLoss: renderProfitLoss,
    bindProfitLoss: bindProfitLoss,
    renderStock: renderStock,
    bindStock: bindStock,
    renderFixedAssets: renderFixedAssets,
    renderBusinessDetails: renderBusinessDetails,
    bindBusinessDetails: bindBusinessDetails,
    renderAdmin: renderAdmin,
  };
})(typeof window !== "undefined" ? window : globalThis);
