// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// books/products/se.js
//
// The Self Employed view manifest: what the shared shell (shell.js) mounts
// for a Self Employed book. Plain data plus functions, loaded as a classic
// script before the engine, so every function that needs the engine or the
// product module receives it in its ctx argument.
//
// Self Employed is a nine-workbook package, so a figure's report key names
// the file as well as the sheet: the hub's own sheets under
// "Financialaccounts.xlsx", every leaf sheet under its own file name. The
// labels, units and cells all come from the product module (app/products/
// se.js) through engine.productModule("se") -- CELL_MAP for the rows the
// report prints as sections, cellLabels() for every other cell the
// calculator produces. The tables kept here name snapshot keys, the sheet's
// own month columns and the code letters its analysis columns carry, none
// of which any cell holds.

(function (global) {
  "use strict";
  global.DiyaGlProducts = global.DiyaGlProducts || {};

  var PRODUCT_ID = "se";
  var SCHEMA_NAME = "SelfEmployed";
  // The workbook every hub sheet belongs to; the same name link-caches.js
  // exports as HUB_FILE and report-serializer.js prefixes a hub cell key with.
  var HUB_FILE = "Financialaccounts.xlsx";

  var PL_SHEET = "Profit & Loss Account";
  var PL_SECTION = "Profit & Loss Account";
  var STOCK_SHEET = "StockControl";
  var WAGES_SHEET = "Wagesinterface";
  var BUSINESS_DETAILS_SHEET = "Business Details";
  var BUSINESS_DETAILS_SECTION = "Business Details";
  // Business Details!O50, box 24's own "goods and services for own use"
  // figure -- app/products/se.js's GOODS_FOR_OWN_USE_CELL, restated here
  // because this page names its own cells rather than importing that module.
  var GOODS_FOR_OWN_USE_CELL = "O50";
  var QUARTERLY_SECTION = "Quarterly Summary";
  var FORECAST_SECTION = "Profit Forecast";
  var ADMIN_SECTION = "Admin (Generator Injected)";

  var SCHEDULE_SHEET = "Fixedassets.xlsx!Schedule";
  var HP_SHEET = "Fixedassets.xlsx!HPfinance";
  var PAYE_SCHEDULE_SHEET = "Payslips.xlsx!Payment";
  var OPENING_DEBTORS_SHEET = "Sales.xlsx!OpeningDebtors";
  var CLOSING_DEBTORS_SHEET = "Sales.xlsx!ClosingDebtors";
  var OPENING_CREDITORS_SHEET = "Purchases.xlsx!OpeningCreditors";
  var CLOSING_CREDITORS_SHEET = "Purchases.xlsx!ClosingCreditors";
  var LEDGER_TOTAL_CELL = "G1";

  // Snapshot key per annual profit and loss cell, in the sheet's own row
  // order. Labels, sections and cells come from CELL_MAP; this table names
  // the key a month row and the annual row carry, and which rows the
  // statement rules off as totals.
  var PL_KEYS = {
    B5: { key: "salesProductA" },
    B6: { key: "salesProductB" },
    B7: { key: "salesProductC" },
    B8: { key: "otherIncome" },
    B9: { key: "sales", total: true },
    B11: { key: "grants" },
    B14: { key: "materials" },
    B15: { key: "subcontractors" },
    B16: { key: "otherDirectCosts" },
    B17: { key: "costOfSales", total: true },
    B19: { key: "grossProfit", total: true },
    B21: { key: "wages" },
    B22: { key: "premises" },
    B23: { key: "repairs" },
    B24: { key: "generalAdmin" },
    B25: { key: "motorExpenses" },
    B26: { key: "travel" },
    B27: { key: "advertising" },
    B28: { key: "legalProfessional" },
    B29: { key: "badDebts" },
    B30: { key: "bankInterest" },
    B31: { key: "hpInterest" },
    B32: { key: "otherExpenses" },
    B33: { key: "lossOnDisposal" },
    B34: { key: "depreciation" },
    B35: { key: "totalExpenses", total: true },
    B37: { key: "operatingProfit", total: true },
    B39: { key: "netProfit", total: true },
  };

  // B39 is B37 plus B38, the interest the bank book received. The sheet
  // prints that row and both engines read it, but CELL_MAP does not name
  // it, so the column takes the sheet's own A38 caption and carries no
  // section key of its own.
  var INTEREST_RECEIVED = { after: "B37", cell: "B38", key: "interestReceived", label: "Interest received" };

  // One month-row key that is not a column of the year table: the month's
  // own posted line total, the gross of every line that reached a total
  // somewhere. The columns themselves are the statement's own figures, so
  // this is the only bucket the lines fill.
  var POSTED_TOTAL_KEY = "postedTotal";
  var HIDDEN_KEYS = [{ key: POSTED_TOTAL_KEY, label: "Posted line total" }];

  var DERIVED = {
    sales: 1,
    costOfSales: 1,
    grossProfit: 1,
    totalExpenses: 1,
    operatingProfit: 1,
    netProfit: 1,
  };

  // The purchase code letter a fixed asset buy carries; the register lists
  // those lines as the year's additions.
  var FIXED_ASSET_PURCHASE_CODE = "fa";

  // What a bought asset is, for the rows and columns of the Schedule sheet.
  var BOUGHT_ASSET_ASKS = {
    kinds: ["car", "van", "equipment"],
    isClassed: true,
    canTakeVatBack: true,
    asksPrivateUse: true,
    hasSpecialRate: true,
    zeroEmissionPlace: "Box 52.1 of the SE Full sheet is for that claim, and your records do not work it out.",
    mainRate: function (snapshot) {
      return snapshot.context.taxData.capital_allowances.writing_down_allowance;
    },
  };

  // The two bank workbooks and the journal each one's entries appear under.
  var BANK_ACCOUNTS = [
    { longCode: "current-account", file: "Bank.xlsx", journal: "bank", label: "Bank" },
    { longCode: "cash-account", file: "Cash.xlsx", journal: "cash", label: "Cash" },
  ];

  // The profit and loss account's own month columns, Apr through Mar, which
  // is the only year a Self Employed package covers.
  var MONTH_COLUMNS = {
    Apr: "C",
    May: "D",
    Jun: "E",
    Jul: "F",
    Aug: "G",
    Sep: "H",
    Oct: "I",
    Nov: "J",
    Dec: "K",
    Jan: "L",
    Feb: "M",
    Mar: "N",
  };

  // Wagesinterface and the PAYE remittance schedule both keep one row per
  // tax month, Apr at row 4 through Mar at row 15.
  var PAYROLL_FIRST_ROW = 4;
  var WAGES_COLUMNS = { grossPay: "C", incomeTax: "D", employeeNI: "E", employerNI: "H", pensionEmployer: "J" };
  var PAYE_SCHEDULE_COLUMNS = { monthEnd: "B", dueDate: "C", nationalInsurance: "D", incomeTax: "E", total: "I" };
  // The schedule's first two columns are the tax month end and the day the
  // payment falls due, both dates the payroll calendar hands over as Excel
  // serials; the rest of the row is money.
  var PAYE_SCHEDULE_DATE_FIELDS = { monthEnd: 1, dueDate: 1 };

  // The stock sheet's own count cells, which the book's opening and closing
  // stock values are written into.
  var STOCK_CELLS = { opening: "AB6", closing: "AB30" };

  // The schedule's totals row, in the order a fixed asset note reads: cost
  // first, then the depreciation that takes it to net book value, then the
  // capital allowances the return claims, then the year's disposals. AC1 and
  // AC4 are the special rate pool's own WDA total and rate, printed beside
  // the main pool's R1 the way the schedule itself pairs the two columns;
  // AE1, AF1 and AG1 are the single asset pools' allowances by rate and
  // their written-down value, the rows the small pools test leaves out; AH1
  // and AI1 are the pooled written-down value by rate pool, single asset
  // pool rows left out, which the small pools test now runs per pool. K120
  // and K121 are the Structures and Buildings Allowance block's own totals
  // (SA103F boxes 53 and 53.1), below the register on the same sheet.
  var SCHEDULE_CELLS = [
    "E57",
    "E110",
    "W1",
    "E1",
    "F1",
    "G1",
    "I1",
    "J1",
    "K1",
    "Q1",
    "R1",
    "AC1",
    "AC4",
    "AE1",
    "AF1",
    "AG1",
    "K120",
    "K121",
    "AH1",
    "AI1",
    "S1",
    "V1",
    "X1",
    "Y1",
    "Z1",
  ];
  // FIXED_ASSET_CELL_LABELS (app/products/se.js) has no entry for these two
  // -- they are the special rate pool's own cells, added after that map was
  // written -- so the page names them itself rather than falling back to
  // the bare sheet!cell reference every other schedule row's fallback would
  // otherwise never need.
  var SCHEDULE_CELL_LABEL_OVERRIDES = {
    AC1: "Total special rate writing down allowance claimed",
    AC4: "Special rate writing down allowance rate",
  };
  // The schedule against the journals: what the register lists, what the
  // sales and purchase journals carry, and the difference between them.
  var FA_RECONCILIATION_SHEET = "Fixedassets.xlsx!FAreconciliation";
  var FA_RECONCILIATION_CELLS = ["E11", "E13", "E15", "K11", "K13", "K15"];
  // One hire purchase agreement a row, at the two rows the writer fills.
  var HP_ROWS = [8, 10];
  var HP_COLUMNS = { monthlyPayment: "I", capital: "J", interest: "K" };
  var HP_TOTAL_CELL = "E2";

  // The four Admin cells whose unit misdescribes how they print: the
  // mileage rates are pence a mile, not a percentage.
  var ADMIN_PENCE_CELLS = { G21: 1, G22: 1 };

  var ENTITY_PATH_PREFIX = "entityInformation.";

  // ============================== product module readers ==============================

  function plainLabel(label) {
    return global.DiyaGlWords.sentenceCase(String(label).replace(/\*\*/g, ""));
  }

  function rowNumber(cell) {
    return cell.replace(/^[A-Z]+/, "");
  }

  function num(value) {
    return typeof value === "number" ? value : 0;
  }

  // The results key for a hub sheet is the bare sheet name; the report key
  // names the hub file it sits in. A leaf sheet already carries its file.
  function qualified(sheet) {
    return sheet.indexOf("!") === -1 ? HUB_FILE + "!" + sheet : sheet;
  }

  // The snapshot the shell is currently showing. A bind() runs after the
  // render that produced it, and every commit replaces this global before
  // re-rendering, so a listener reads the live book here rather than closing
  // over the one its own render saw.
  function liveSnapshot() {
    return global.DIYA_GL_SNAPSHOT;
  }

  var labelCache = new WeakMap();

  // Every cell either engine reads, with the label and unit the product
  // module gives it -- CELL_MAP's own rows and the leaf cells beside them.
  function labelsOf(productMod) {
    var found = labelCache.get(productMod);
    if (!found) {
      found = productMod.cellLabels();
      labelCache.set(productMod, found);
    }
    return found;
  }

  function labelFor(productMod, sheet, cell, fallbackLabel) {
    var entry = labelsOf(productMod)[sheet + "!" + cell];
    var label = entry && entry.diyLabel ? plainLabel(entry.diyLabel) : "";
    return label || fallbackLabel;
  }

  function unitOf(productMod, sheet, cell) {
    if (sheet === "Admin" && ADMIN_PENCE_CELLS[cell]) return "pence";
    var entry = labelsOf(productMod)[sheet + "!" + cell];
    return (entry && entry.unit) || "money";
  }

  function sectionRowsOf(productMod, section) {
    return productMod.CELL_MAP.filter(function (row) {
      return row[4] === section;
    });
  }

  // The year table's columns and the month rows' buckets: the statement's
  // own rows as CELL_MAP names them, the interest row the sheet prints
  // beside them, and the one bucket no column shows.
  function categories(productMod) {
    var out = [];
    sectionRowsOf(productMod, PL_SECTION).forEach(function (row) {
      var meta = PL_KEYS[row[1]];
      if (!meta) return;
      out.push({
        key: meta.key,
        label: plainLabel(row[2]),
        sheet: row[0],
        cell: row[1],
        computed: !!DERIVED[meta.key],
      });
      if (row[1] === INTEREST_RECEIVED.after) {
        out.push({
          key: INTEREST_RECEIVED.key,
          label: INTEREST_RECEIVED.label,
          sheet: PL_SHEET,
          cell: INTEREST_RECEIVED.cell,
          computed: false,
        });
      }
    });
    HIDDEN_KEYS.forEach(function (bucket) {
      out.push({ key: bucket.key, label: bucket.label, sheet: null, cell: null, computed: false });
    });
    return out;
  }

  var cellByKeyCache = new WeakMap();

  function cellByKey(productMod) {
    var found = cellByKeyCache.get(productMod);
    if (!found) {
      found = {};
      categories(productMod).forEach(function (category) {
        if (category.cell) found[category.key] = category.cell;
      });
      cellByKeyCache.set(productMod, found);
    }
    return found;
  }

  // A category's cell on one month's column, the way the statement lays the
  // year out: the same row, the month's own column.
  function monthlyCell(monthLabel, productMod, categoryKey) {
    var column = MONTH_COLUMNS[monthLabel];
    var annualCell = cellByKey(productMod)[categoryKey];
    if (!column || !annualCell) return null;
    return [PL_SHEET, column + rowNumber(annualCell)];
  }

  // ============================== classifying a line ==============================

  var scenarioCache = new WeakMap();

  // The scenario the engine builds from this book and these lines, with its
  // own expected table merged in, which is the shape both the code letters
  // and the unscoped cells below are read from.
  function scenarioOf(ctx) {
    var found = scenarioCache.get(ctx);
    if (found) return found;
    var scenario = ctx.engine.diyaGlToScenario(ctx.book, ctx.lines, PRODUCT_ID);
    var merged = Object.assign({}, scenario, scenario.expected);
    scenarioCache.set(ctx, merged);
    return merged;
  }

  var codeMapCache = new WeakMap();

  // The code letter each account posts under, read back off the scenario the
  // engine itself builds from these lines rather than restated here. An
  // account the scenario never carries is one the engine's own filter drops,
  // so a line posted to it reaches no total.
  function codeMaps(ctx) {
    var found = codeMapCache.get(ctx);
    if (found) return found;
    var scenario = scenarioOf(ctx);
    var maps = { sales: {}, purchases: {} };
    ["sales", "purchases"].forEach(function (journal) {
      var byMonth = scenario[journal] || {};
      Object.keys(byMonth).forEach(function (month) {
        byMonth[month].forEach(function (transaction) {
          if (transaction.account !== undefined) maps[journal][String(transaction.account)] = transaction.code;
        });
      });
    });
    codeMapCache.set(ctx, maps);
    return maps;
  }

  function bankAccountOf(line, engine) {
    var id = String(line["diya-gl:bankAccountID"]);
    for (var i = 0; i < BANK_ACCOUNTS.length; i++) {
      if (engine.accountOfLongCode(PRODUCT_ID, BANK_ACCOUNTS[i].longCode) === id) return BANK_ACCOUNTS[i];
    }
    return null;
  }

  // Which journal a line belongs to, and whether it reaches a total at all.
  // The month rows' own figures are the statement's own month columns (see
  // derive below), so the key here says only "this line is posted": a sales
  // or purchase line whose account the engine's filter drops reaches
  // nothing, and everything else lands in the month's posted-line total.
  function classify(line, book, ctx) {
    var account = String(line.accountMainID);
    if (line.sourceJournalID === "sales" || line.sourceJournalID === "purchases") {
      var journal = line.sourceJournalID;
      var posted = codeMaps(ctx)[journal][account] !== undefined;
      return { journal: journal, key: posted ? POSTED_TOTAL_KEY : null };
    }
    if (line.sourceJournalID === "bank") {
      var bankAccount = bankAccountOf(line, ctx.engine);
      if (!bankAccount) return { journal: null, key: null };
      return { journal: bankAccount.journal, key: POSTED_TOTAL_KEY };
    }
    if (line.sourceJournalID === "payroll") {
      return { journal: "payroll", key: POSTED_TOTAL_KEY };
    }
    return { journal: null, key: null };
  }

  var linkCellsCache = new WeakMap();

  // Every cell the calculator produces, the hub's sheets under their bare
  // names, unscoped by the report's own read list. The statement's month
  // columns are in here and not in the results the report carries, so the
  // year table's month rows come from this rather than from a second sum
  // over the lines: VAT netting, the mileage claim, the payroll addback and
  // the year-end stock movement are all already in them.
  function linkCells(ctx) {
    var found = linkCellsCache.get(ctx);
    if (found) return found;
    var cells = ctx.engine.calculateLinkCells(ctx.book, ctx.lines, PRODUCT_ID, ctx.taxData, scenarioOf(ctx));
    linkCellsCache.set(ctx, cells);
    return cells;
  }

  function monthColumnOf(ctx, monthKey) {
    for (var i = 0; i < ctx.months.length; i++) {
      if (ctx.months[i].key === monthKey) return MONTH_COLUMNS[ctx.months[i].label];
    }
    return null;
  }

  // The statement's own figure for one category in one month.
  function derive(row, monthKey, ctx) {
    var column = monthColumnOf(ctx, monthKey);
    var statement = linkCells(ctx)[PL_SHEET] || {};
    categories(ctx.productMod).forEach(function (category) {
      if (!category.cell) return;
      row[category.key] = column ? num(statement[column + rowNumber(category.cell)]) : 0;
    });
    // The headline strip's monthly chart reads a direct-costs column; this
    // statement folds direct costs into cost of sales.
    row.directCosts = 0;
    return row;
  }

  // ============================== the snapshot's product half ==============================

  function cellValue(results, sheet, cell) {
    return num(results[sheet] && results[sheet][cell]);
  }

  function buildAnnual(ctx) {
    var annual = {};
    categories(ctx.productMod).forEach(function (category) {
      annual[category.key] = category.cell ? cellValue(ctx.results, category.sheet, category.cell) : 0;
    });
    annual.capex = cellValue(ctx.results, SCHEDULE_SHEET, "E110");
    annual.directCosts = 0;
    return annual;
  }

  function buildStock(ctx) {
    var stock = ctx.book.stock || {};
    return {
      opening: num(stock.openingValue),
      closing: num(stock.closingValue),
      openingCell: STOCK_CELLS.opening,
      closingCell: STOCK_CELLS.closing,
    };
  }

  function ledgerSide(entries, timing) {
    return (entries || []).filter(function (entry) {
      return entry.timing === timing;
    });
  }

  function buildLedgers(ctx) {
    return {
      debtors: {
        opening: { sheet: OPENING_DEBTORS_SHEET, rows: ledgerSide(ctx.book.debtors, "opening") },
        closing: { sheet: CLOSING_DEBTORS_SHEET, rows: ledgerSide(ctx.book.debtors, "closing") },
      },
      creditors: {
        opening: { sheet: OPENING_CREDITORS_SHEET, rows: ledgerSide(ctx.book.creditors, "opening") },
        closing: { sheet: CLOSING_CREDITORS_SHEET, rows: ledgerSide(ctx.book.creditors, "closing") },
      },
    };
  }

  // The register: the assets the book brought into the year, then the ones
  // the purchase journal bought during it.
  function buildFixedAssets(ctx) {
    var broughtForward = window.DiyaGlEntryForms.assetsHeldAtStart(ctx.book, ctx.lines).map(function (asset) {
      return {
        description: asset.description || asset.assetID || "Fixed asset",
        cost: num(asset.cost),
        accumulatedDepreciation: num(asset.accumulatedDepreciation),
        writtenDownValue: num(asset.cost) - num(asset.accumulatedDepreciation),
        pool: asset.capitalAllowancePool === "special" ? "special" : "main",
      };
    });
    // A bought asset costs the business what it paid less the VAT it takes back, which on the
    // Flat Rate Scheme is none for an asset under £2,000.
    var vatIn = ctx.engine.vatInSheetOf(ctx.book, PRODUCT_ID);
    var additions = ctx.lines
      .filter(function (line) {
        return line.sourceJournalID === "purchases" && codeMaps(ctx).purchases[String(line.accountMainID)] === FIXED_ASSET_PURCHASE_CODE;
      })
      .map(function (line) {
        return {
          description: line.detailComment || "Fixed asset",
          cost: line.amount - Math.abs(vatIn(line)),
          postingDate: line.postingDate,
        };
      });
    var agreements = (ctx.book.hpAgreements || []).map(function (agreement, index) {
      return {
        agreementID: agreement.agreementID,
        financeCompany: agreement.financeCompany,
        amountFinanced: num(agreement.amountFinanced),
        termMonths: agreement.termMonths,
        row: HP_ROWS[index] || null,
      };
    });
    return { broughtForward: broughtForward, additions: additions, agreements: agreements };
  }

  function buildBank(ctx) {
    var accounts = BANK_ACCOUNTS.map(function (account) {
      var id = ctx.engine.accountOfLongCode(PRODUCT_ID, account.longCode);
      return {
        id: id,
        file: account.file,
        label: account.label,
        months: ctx.engine.bankBalancesByMonth(ctx.lines, id, {
          start: ctx.book.documentInfo.periodCoveredStart,
          end: ctx.book.documentInfo.periodCoveredEnd,
        }),
        analysis: analysisByCode(ctx, id, account.file),
      };
    });
    return { accounts: accounts, settlements: ctx.engine.settlementSuggestions({ book: ctx.book, lines: ctx.lines }) };
  }

  // One workbook's own analysis columns, month by month: the code letters
  // its month tabs carry as headings, with the month's total under each.
  function analysisByCode(ctx, id, file) {
    var layout = ctx.productMod.BANK_LAYOUTS[file];
    var receiptCodes = Array.from(layout.receiptCodes);
    var paymentCodes = Array.from(layout.paymentCodes);
    var byMonth = {};
    ctx.lines.forEach(function (line) {
      if (line.sourceJournalID !== "bank") return;
      if (String(line["diya-gl:bankAccountID"]) !== id) return;
      var monthKey = line.postingDate.slice(0, 7);
      if (!byMonth[monthKey]) byMonth[monthKey] = { receipts: {}, payments: {} };
      var side = line.debitCreditCode === "D" ? "receipts" : "payments";
      var code = line["diya-gl:bankCode"];
      byMonth[monthKey][side][code] = num(byMonth[monthKey][side][code]) + line.amount;
    });
    return { receiptCodes: receiptCodes, paymentCodes: paymentCodes, byMonth: byMonth };
  }

  function buildPayroll(ctx) {
    var employees = (ctx.book.employees || []).map(function (employee) {
      return { employeeID: employee.employeeID, name: employee.name, role: employee.role };
    });
    var rows = ctx.lines
      .filter(function (line) {
        return line.sourceJournalID === "payroll";
      })
      .map(function (line) {
        return {
          monthKey: line.postingDate.slice(0, 7),
          postingDate: line.postingDate,
          employee: line.detailComment || line["diya-gl:employeeID"] || "",
          grossPay: num(line["diya-gl:grossPay"]),
          incomeTax: num(line["diya-gl:incomeTax"]),
          employeeNI: num(line["diya-gl:employeeNI"]),
          employerNI: num(line["diya-gl:employerNI"]),
          netPay: num(line["diya-gl:netPay"]),
        };
      })
      .sort(function (a, b) {
        if (a.postingDate !== b.postingDate) return a.postingDate < b.postingDate ? -1 : 1;
        return a.employee < b.employee ? -1 : a.employee > b.employee ? 1 : 0;
      });
    return { employees: employees, rows: rows };
  }

  // The second bank account for cash lines, the two wage codes (directors'
  // and employees') for payroll lines: neither journal keeps an [accounts]
  // table of its own in book.toml, so the shared loader's chart -- one entry
  // a journal id, straight off the book's own tables -- leaves the entries
  // grid's account picker with nothing to offer on either one. Each takes
  // its own slice of an account another journal already declares.
  var CASH_ACCOUNTS = BANK_ACCOUNTS.filter(function (account) {
    return account.journal === "cash";
  }).map(function (account) {
    return account.longCode;
  });
  var PAYROLL_ACCOUNTS = ["directors-wages", "wages-and-salaries"];

  function chartSection(accounts, keys) {
    var section = accounts || {};
    return keys
      .filter(function (code) {
        return section[code];
      })
      .map(function (code) {
        var account = section[code];
        return { code: code, description: account.accountMainDescription || code };
      });
  }

  function journalChart(ctx) {
    var accounts = ctx.book.accounts || {};
    function codesOf(longCodes) {
      return longCodes.map(function (longCode) {
        return ctx.engine.accountOfLongCode(PRODUCT_ID, longCode);
      });
    }
    function inOrder(section) {
      return Object.keys(section || {}).sort(ctx.engine.accountOrderOf(ctx.book));
    }
    return {
      sales: chartSection(accounts.sales, inOrder(accounts.sales)),
      purchases: chartSection(accounts.purchases, inOrder(accounts.purchases)),
      bank: chartSection(accounts.bank, inOrder(accounts.bank)),
      cash: chartSection(accounts.bank, codesOf(CASH_ACCOUNTS)),
      payroll: chartSection(accounts.purchases, codesOf(PAYROLL_ACCOUNTS)),
    };
  }

  // The add row's dynamic choices: a bank or cash entry's code letter comes
  // off the account's own analysis columns (the snapshot chart T33 already
  // builds, sourced from BANK_LAYOUTS in app/products/se.js), filtered to
  // the side the entry's direction posts to.
  var DIRECTION_ANALYSIS_SIDE = { D: "receiptCodes", C: "paymentCodes" };
  // Each code's name, in the words of Bank.xlsx's and Cash.xlsx's row 3
  // column headings. A code reads differently by workbook and direction:
  // DL is capital introduced on a receipt and drawings on a payment.
  var BANK_CODE_NAMES = {
    "Bank.xlsx": {
      D: {
        BC: "Cash paid into bank",
        DR: "Amount received debtors",
        CR: "Amount received creditors",
        K: "Bank interest received",
        RV: "HMRC refunded",
        DL: "Capital introduced",
        X: "Bank contra items",
      },
      C: {
        BC: "Cash withdrawn from bank",
        CR: "Amount paid creditors",
        DR: "Amount paid debtors",
        W: "Net wages paid",
        B: "HP interest, leasing and bank charges",
        J: "Bank loan and overdraft interest",
        RP: "HMRC payments",
        DL: "Drawings",
        X: "Bank contra items",
      },
    },
    "Cash.xlsx": {
      D: {
        BB: "Amount drawn from bank",
        DR: "Amount received debtors",
        CR: "Amount received creditors",
        DL: "Capital introduced",
      },
      C: {
        BB: "Cash paid into bank",
        CR: "Amount paid creditors",
        DR: "Amount paid debtors",
        W: "Net wages paid",
        J: "Hire purchase interest and leasing",
        RP: "HMRC payments",
        DL: "Drawings",
      },
    },
  };

  function bankAddCodes(snapshot, account, direction) {
    var found = ((snapshot.bank || {}).accounts || []).filter(function (a) {
      return a.id === String(account);
    })[0];
    if (!found) return [];
    var side = DIRECTION_ANALYSIS_SIDE[direction] ? direction : "D";
    var names = BANK_CODE_NAMES[found.file][side];
    return found.analysis[DIRECTION_ANALYSIS_SIDE[side]].map(function (code) {
      return { value: code, label: names[code] + " (" + code + ")" };
    });
  }

  // A payroll entry's employee comes off the book's own employee register.
  function payrollAddCodes(snapshot) {
    return ((snapshot.payroll || {}).employees || []).map(function (employee) {
      return { value: employee.employeeID, label: employee.name };
    });
  }

  var BANK_ADD_FIELDS = [
    {
      id: "direction",
      label: "Direction",
      type: "select",
      options: [
        { value: "D", label: "Receipt" },
        { value: "C", label: "Payment" },
      ],
    },
    { id: "code", label: "Code", type: "select" },
  ];

  var PAYROLL_ADD_FIELDS = [
    { id: "employee", label: "Employee", type: "employee" },
    { id: "incomeTax", label: "Income Tax", type: "number" },
    { id: "employeeNI", label: "Employee NI", type: "number" },
    { id: "employerNI", label: "Employer NI", type: "number" },
  ];

  function snapshot(ctx) {
    return {
      annual: buildAnnual(ctx),
      stock: buildStock(ctx),
      ledgers: buildLedgers(ctx),
      fixedAssets: buildFixedAssets(ctx),
      bank: buildBank(ctx),
      payroll: buildPayroll(ctx),
      chart: journalChart(ctx),
    };
  }

  // ============================== report keys ==============================

  // The report keys one calculated cell carries: the section key CELL_MAP
  // gives a row the report prints, and the cell key the serializer writes
  // for every cell in the results. A cell the calculator produced no value
  // for carries neither -- R has no entry for it to join on.
  function cellRk(snap, helpers, sheet, cell) {
    var sheetResults = snap.results[sheet];
    if (!sheetResults) return "";
    var value = sheetResults[cell];
    // A sheet blank arrives as a space, which R drops the same as an absent
    // cell, so it earns no key either.
    if (value === undefined || value === null || String(value).trim() === "") return "";
    return helpers.rkFor(sheet, cell) || helpers.rk(helpers.cellKey(qualified(sheet), cell));
  }

  // ============================== formatting ==============================

  function formatByUnit(value, unit, helpers) {
    if (value === undefined || value === null || String(value).trim() === "") return "—";
    if (unit === "text") return helpers.esc(String(value));
    if (typeof value !== "number") return helpers.esc(String(value));
    if (unit === "rate") return helpers.fmtRate(value);
    if (unit === "pence") return helpers.fmtPence(value);
    if (unit === "count") return value.toLocaleString("en-GB", { signDisplay: "negative" });
    if (unit === "date") return helpers.esc(helpers.fmtDate(value));
    return helpers.fmtMoney(value);
  }

  // A section of CELL_MAP rows as a kv-table, each figure in the unit the
  // product module gives its cell.
  function sectionTable(snap, helpers, section, markTotals, showRefs) {
    var productMod = snap.context.productMod;
    var rows = helpers.sectionRows(section).map(function (row) {
      return {
        label: row.label,
        ref: showRefs ? row.sheet + "!" + row.cell : "",
        text: formatByUnit(row.value, unitOf(productMod, row.sheet, row.cell), helpers),
        rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell),
        total: !!markTotals && row.indent === 0,
      };
    });
    return helpers.kvRows(rows);
  }

  // A table wider than the view scrolls inside its own box rather than
  // pushing the page sideways. The box is a keyboard stop that carries the
  // table's name, so a reader tabbing through can scroll it with the arrow
  // keys and hears what it holds.
  function scrollBox(helpers, label, html) {
    return '<div class="se-table-scroll" role="region" aria-label="' + helpers.esc(label) + '" tabindex="0">' + html + "</div>";
  }

  // ============================== the views ==============================

  // The Profit & Loss Account's own entertainment memo row (verified against
  // the template: A49 = "Business entertainment (memo)"). Wholly
  // disallowable, so VitalTax row 44 echoes it rather than taking a
  // percentage of its own -- see PLAN_SE_TEMPLATE_GAPS.md section 3.2.
  var ENTERTAINMENT_MEMO_CELL = "B49";
  var ENTERTAINMENT_MEMO_LABEL = "Business entertainment (memo)";

  // The disallowable percentage per expense category (VitalTax column I,
  // DISALLOWABLE_PERCENT_CELLS in app/products/se.js) and the SA103F box
  // each one's share is added back through (SE Full, boxes 32 to 45 --
  // app/data/hmrc/form-layouts/se.json). Box 39 combines advertising with
  // business entertainment, which is wholly disallowable and carries no
  // percentage of its own; box 44 (depreciation) carries no percentage
  // either -- the sheet reads the whole depreciation charge automatically.
  var DISALLOWABLE_BOXES = [
    { box: 32, field: "costOfGoods", label: "Cost of goods bought for resale or goods used", cell: "O66" },
    { box: 33, field: "paymentsToSubcontractors", label: "Construction industry, payments to subcontractors", cell: "O70" },
    { box: 34, field: "wagesAndStaffCosts", label: "Wages, salaries and other staff costs", cell: "O74" },
    { box: 35, field: "carVanTravelExpenses", label: "Car, van and travel expenses", cell: "O78" },
    { box: 36, field: "premisesRunningCosts", label: "Rent, rates, power and insurance costs", cell: "O82" },
    { box: 37, field: "maintenanceCosts", label: "Repairs and maintenance of property and equipment", cell: "O86" },
    { box: 38, field: "adminCosts", label: "Phone, fax, stationery and other office costs", cell: "O90" },
    { box: 39, field: "advertisingCosts", label: "Advertising and business entertainment costs", cell: "O94" },
    { box: 40, field: "interestOnBankOtherLoans", label: "Interest on bank and other loans", cell: "O98" },
    { box: 41, field: "financeCharges", label: "Bank, credit card and other financial charges", cell: "O102" },
    { box: 42, field: "irrecoverableDebts", label: "Irrecoverable debts written off", cell: "O106" },
    { box: 43, field: "professionalFees", label: "Accountancy, legal and other professional fees", cell: "O110" },
    { box: 44, field: null, label: "Depreciation and loss or profit on sale of assets", cell: "O114" },
    { box: 45, field: "otherExpenses", label: "Other business expenses", cell: "O118" },
  ];

  // A figure cell for the category table: raw, not cellValue()'s
  // zero-defaulted read, and no cell at all for box 44 (depreciation, which
  // carries no percentage of its own) rather than a manufactured dash cell
  // with an r-key nothing backs.
  function memoCell(snap, helpers, productMod, sheet, cell) {
    if (!cell) return '<td class="num">—</td>';
    var raw = snap.results[sheet] && snap.results[sheet][cell];
    var text = formatByUnit(raw, unitOf(productMod, sheet, cell), helpers);
    return '<td class="num"' + cellRk(snap, helpers, sheet, cell) + ">" + text + "</td>";
  }

  // One row per disallowable category, its own percentage beside its own
  // add-back, rather than the two lists a reader would otherwise have to
  // match by label. Business entertainment (box 39's other half) and the two
  // totals are not per-category figures, so they sit below in the
  // statement's own kv-table idiom instead.
  function renderDisallowableMemo(snap, helpers, productMod) {
    var percentCells = productMod.DISALLOWABLE_PERCENT_CELLS;
    var head = "<tr><th>Category</th><th>Disallowable %</th><th>Added back</th></tr>";
    var body = DISALLOWABLE_BOXES.map(function (row) {
      var percentCell = row.field ? percentCells[row.field] : null;
      return (
        "<tr><th>" +
        helpers.esc(row.label + " (box " + row.box + ")") +
        "</th>" +
        memoCell(snap, helpers, productMod, "VitalTax", percentCell) +
        memoCell(snap, helpers, productMod, "SE Full", row.cell) +
        "</tr>"
      );
    }).join("");
    var categoryTable = scrollBox(
      helpers,
      "Disallowable expenses by category",
      '<table class="register-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table>",
    );
    var kvRow = function (sheet, cell, label, total) {
      var raw = snap.results[sheet] && snap.results[sheet][cell];
      return {
        label: label,
        text: formatByUnit(raw, unitOf(productMod, sheet, cell), helpers),
        rKeyAttr: cellRk(snap, helpers, sheet, cell),
        total: !!total,
      };
    };
    var summaryRows = [
      kvRow(PL_SHEET, ENTERTAINMENT_MEMO_CELL, ENTERTAINMENT_MEMO_LABEL),
      kvRow("SE Full", "O122", "Total disallowable expenses (box 46)", true),
      kvRow("SE Full", "O174", "Net business profit for tax purposes (box 64)", true),
    ];
    return (
      "<h3>Disallowable expenses (memo)</h3>" +
      '<p class="view-lede">The trader\'s own percentage of each expense category that is private use or otherwise disallowable, and what each category adds back to the accounting profit above.</p>' +
      categoryTable +
      '<div class="panel-card panel-form-width">' +
      helpers.kvRows(summaryRows) +
      "</div>"
    );
  }

  // The statement's own rows, in the order the sheet prints them: the year
  // table's columns are the same list, so the two views never disagree about
  // which rows the account has.
  function statementRows(productMod) {
    return categories(productMod).filter(function (category) {
      return category.cell;
    });
  }

  function renderProfitLoss(snap, state, helpers) {
    var view = helpers.viewState("profit-loss", { monthsOpen: false });
    var productMod = snap.context.productMod;
    var rows = statementRows(productMod);
    var statement =
      '<div class="panel-card panel-form-width">' +
      helpers.kvRows(
        rows.map(function (row) {
          return {
            label: row.label,
            value: cellValue(snap.results, row.sheet, row.cell),
            rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell),
            total: !!(PL_KEYS[row.cell] || {}).total,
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
      (view.monthsOpen ? renderProfitLossMonths(snap, helpers, productMod, rows) : "") +
      renderDisallowableMemo(snap, helpers, productMod)
    );
  }

  // The statement's own month columns, C through N, for the rows that carry
  // them, plus the entertainment memo row (row 49), which sits outside the
  // statement's own rows because it is not part of it. The rows the read
  // scope only totals for the year -- cost of sales, the expense total and
  // the profit lines -- have no month cell to print.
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
    var allRows = rows.concat([{ label: ENTERTAINMENT_MEMO_LABEL, sheet: PL_SHEET, cell: ENTERTAINMENT_MEMO_CELL }]);
    var body = allRows
      .map(function (row) {
        var cells = months
          .map(function (month) {
            var pair = row.key
              ? monthlyCell(month.label, productMod, row.key)
              : (function () {
                  var column = MONTH_COLUMNS[month.label];
                  return column ? [row.sheet, column + rowNumber(row.cell)] : null;
                })();
            if (!pair) return '<td class="num">—</td>';
            var value = snap.results[pair[0]] && snap.results[pair[0]][pair[1]];
            if (value === undefined) return '<td class="num">—</td>';
            return '<td class="num"' + cellRk(snap, helpers, pair[0], pair[1]) + ">" + helpers.fmtMoney(value) + "</td>";
          })
          .join("");
        return "<tr><th>" + helpers.esc(row.label) + "</th>" + cells + "</tr>";
      })
      .join("");
    return scrollBox(
      helpers,
      "Profit and loss by month",
      '<table class="register-table se-months-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table>",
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

  function renderQuarterly(snap, state, helpers) {
    return (
      "<h2>Quarterly</h2>" +
      '<p class="view-lede">The three product sales lines and the two direct cost lines only, quarter by quarter, as the VitalTax sheet prints them.</p>' +
      '<div class="panel-card panel-form-width">' +
      sectionTable(snap, helpers, QUARTERLY_SECTION, true) +
      "</div>"
    );
  }

  function renderForecast(snap, state, helpers) {
    return (
      "<h2>Forecast</h2>" +
      '<p class="view-lede">The projected year the sheet builds from the months that have traded so far.</p>' +
      '<div class="panel-card panel-form-width">' +
      sectionTable(snap, helpers, FORECAST_SECTION, true) +
      "</div>"
    );
  }

  function renderAdmin(snap, state, helpers) {
    return (
      "<h2>Admin</h2>" +
      '<p class="view-lede rate-provenance">The tax year\'s rates and thresholds as the package was generated with them, read-only.</p>' +
      '<div class="panel-card">' +
      sectionTable(snap, helpers, ADMIN_SECTION, false, true) +
      "</div>"
    );
  }

  function renderStock(snap, state, helpers) {
    var stock = snap.stock;
    var forms = window.DiyaGlEntryForms;
    return (
      "<h2>Stock</h2>" +
      '<p class="view-lede">The stock the year opened and closed with. Changing either recalculates the whole book: the movement lands in the last month\'s purchases row.</p>' +
      '<div class="panel-card panel-form-width">' +
      forms.stockField(
        helpers,
        "se-stock-opening",
        labelFor(snap.context.productMod, STOCK_SHEET, stock.openingCell, "Opening stock"),
        "openingValue",
        stock.opening,
        cellRk(snap, helpers, STOCK_SHEET, stock.openingCell),
      ) +
      forms.stockField(
        helpers,
        "se-stock-closing",
        labelFor(snap.context.productMod, STOCK_SHEET, stock.closingCell, "Closing stock"),
        "closingValue",
        stock.closing,
        cellRk(snap, helpers, STOCK_SHEET, stock.closingCell),
      ) +
      helpers.readOnlyField("Stock movement (cost of sales adjustment)", helpers.fmtMoney(stock.opening - stock.closing)) +
      "</div>" +
      forms.wayIn("Count the stock at the start and the end of the year, and type what it cost. Stock you buy goes in Purchases.", [
        {
          label: "Add a stock purchase",
          journal: "purchases",
          account: snap.context.engine.accountOfLongCode(PRODUCT_ID, "stock-and-materials"),
        },
      ])
    );
  }

  function bindStock(root, state, helpers) {
    window.DiyaGlEntryForms.bindStockFields(
      root,
      function () {
        return liveSnapshot().book;
      },
      helpers,
    );
  }

  function renderLedgers(snap, state, helpers) {
    function side(title, ledger) {
      var total = ledger.rows.reduce(function (sum, entry) {
        return sum + num(entry.amount);
      }, 0);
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
      return (
        '<div class="panel-card"><h3>' +
        title +
        '</h3><table class="register-table"><thead><tr><th>Contact</th><th class="text">Invoice</th><th>Amount</th></tr></thead><tbody>' +
        body +
        '</tbody><tfoot><tr class="total"><th colspan="2">Total</th><td class="num"' +
        cellRk(snap, helpers, ledger.sheet, LEDGER_TOTAL_CELL) +
        ">" +
        helpers.fmtMoney(total) +
        "</td></tr></tfoot></table></div>"
      );
    }
    var ledgers = snap.ledgers;
    return (
      "<h2>Debtors and creditors</h2>" +
      '<p class="view-lede">Who owed the business and who it owed, at the start of the year and at the end.</p>' +
      '<div class="panel-grid">' +
      side("Debtors brought forward", ledgers.debtors.opening) +
      side("Debtors carried forward", ledgers.debtors.closing) +
      side("Creditors brought forward", ledgers.creditors.opening) +
      side("Creditors carried forward", ledgers.creditors.closing) +
      "</div>"
    );
  }

  function renderFixedAssets(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var assets = snap.fixedAssets;

    // The schedule's own special rate, read once for every asset row: column
    // AB marks an asset "S" for the special rate pool (higher-emission cars
    // among them), AC2 pairs it with this rate rather than the main pool's.
    var specialRateWDA = cellValue(snap.results, SCHEDULE_SHEET, "AC4");
    var broughtForward = assets.broughtForward.length
      ? assets.broughtForward
          .map(function (asset) {
            var isSpecial = asset.pool === "special";
            return (
              "<tr><td>" +
              helpers.esc(asset.description) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.cost) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.accumulatedDepreciation) +
              '</td><td class="num">' +
              helpers.fmtMoney(asset.writtenDownValue) +
              '</td><td class="num">' +
              (isSpecial ? "S" : "") +
              '</td><td class="num">' +
              (isSpecial ? helpers.fmtRate(specialRateWDA) : "—") +
              "</td></tr>"
            );
          })
          .join("")
      : '<tr><td colspan="6">No assets came into the year.</td></tr>';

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

    var scheduleRows = SCHEDULE_CELLS.map(function (cell) {
      var label = labelFor(productMod, SCHEDULE_SHEET, cell, SCHEDULE_CELL_LABEL_OVERRIDES[cell] || SCHEDULE_SHEET + "!" + cell);
      var rKeyAttr = cellRk(snap, helpers, SCHEDULE_SHEET, cell);
      // AC4 is a rate (the special rate pool's 6%), not a money figure --
      // every other row on this table is money, so this one alone carries
      // its own formatted text.
      if (cell === "AC4") {
        return { label: label, text: helpers.fmtRate(cellValue(snap.results, SCHEDULE_SHEET, cell)), rKeyAttr: rKeyAttr };
      }
      return { label: label, value: cellValue(snap.results, SCHEDULE_SHEET, cell), rKeyAttr: rKeyAttr };
    });

    var reconciliationRows = FA_RECONCILIATION_CELLS.map(function (cell) {
      return {
        label: labelFor(productMod, FA_RECONCILIATION_SHEET, cell, FA_RECONCILIATION_SHEET + "!" + cell),
        value: cellValue(snap.results, FA_RECONCILIATION_SHEET, cell),
        rKeyAttr: cellRk(snap, helpers, FA_RECONCILIATION_SHEET, cell),
      };
    });

    var agreements = assets.agreements.length
      ? assets.agreements
          .map(function (agreement) {
            function figure(field) {
              if (!agreement.row) return '<td class="num">—</td>';
              var cell = HP_COLUMNS[field] + agreement.row;
              return (
                '<td class="num"' +
                cellRk(snap, helpers, HP_SHEET, cell) +
                ">" +
                helpers.fmtMoney(cellValue(snap.results, HP_SHEET, cell)) +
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
      '<div class="panel-card"><h3>Brought into the year</h3>' +
      scrollBox(
        helpers,
        "Assets brought into the year",
        '<table class="register-table"><thead><tr><th>Asset</th><th>Cost</th><th>Depreciation</th><th>Written down</th><th>Pool</th><th>Special rate WDA</th></tr></thead><tbody>' +
          broughtForward +
          "</tbody></table>",
      ) +
      window.DiyaGlEntryForms.wayIn(
        "An asset you owned when the year began goes on the Schedule sheet of Fixedassets.xlsx. Type it there, then open the workbooks here.",
        [{ label: "Open your workbooks", open: "file" }],
      ) +
      "</div>" +
      '<div class="panel-card"><h3>Bought during the year</h3>' +
      '<table class="register-table"><thead><tr><th>Date</th><th class="text">Asset</th><th>Cost</th></tr></thead><tbody>' +
      additions +
      "</tbody></table>" +
      window.DiyaGlEntryForms.wayIn("An asset you buy goes in Purchases, and shows here.", [
        {
          label: "Add an asset you bought",
          journal: "purchases",
          account: snap.context.engine.accountOfLongCode(PRODUCT_ID, "fixed-asset-purchases"),
        },
      ]) +
      "</div>" +
      '<div class="panel-card"><h3>The schedule\'s own totals</h3>' +
      helpers.kvRows(scheduleRows) +
      "</div>" +
      '<div class="panel-card"><h3>The schedule against the journals</h3>' +
      helpers.kvRows(reconciliationRows) +
      "</div>" +
      '<div class="panel-card"><h3>Hire purchase</h3>' +
      scrollBox(
        helpers,
        "Hire purchase agreements",
        '<table class="register-table"><thead><tr><th>Agreement</th><th class="text">Finance company</th><th>Financed</th><th>Months</th><th>Monthly</th><th>Capital</th><th>Interest</th></tr></thead><tbody>' +
          agreements +
          '</tbody><tfoot><tr class="total"><th colspan="2">Long-term creditor</th><td class="num"' +
          cellRk(snap, helpers, HP_SHEET, HP_TOTAL_CELL) +
          ">" +
          helpers.fmtMoney(cellValue(snap.results, HP_SHEET, HP_TOTAL_CELL)) +
          '</td><td colspan="4"></td></tr></tfoot></table>',
      ) +
      "</div>"
    );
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
    return (
      "<h2>Bank</h2>" +
      switchHtml +
      renderBalances(snap, helpers, account) +
      renderAnalysis(snap, helpers, account) +
      renderSettlements(snap, helpers, view)
    );
  }

  function monthLabelOf(snap, monthKey) {
    for (var i = 0; i < snap.months.length; i++) {
      if (snap.months[i].key === monthKey) return snap.months[i].label;
    }
    // A year to 5 April ends in a second April.
    return new Date(monthKey + "-01").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  }

  // The month tabs' own opening and closing balances. Each month's opening is
  // A1 on its own tab and its closing A2, so every cell the read scope takes
  // off a bank workbook carries its key.
  function renderBalances(snap, helpers, account) {
    var months = account.months;
    var rows = months
      .map(function (month) {
        var tab = account.file + "!" + monthLabelOf(snap, month.month);
        return (
          "<tr><th>" +
          helpers.esc(monthLabelOf(snap, month.month)) +
          '</th><td class="num"' +
          cellRk(snap, helpers, tab, "A1") +
          ">" +
          helpers.fmtMoney(month.opening) +
          '</td><td class="num">' +
          helpers.fmtMoney(month.receipts) +
          '</td><td class="num">' +
          helpers.fmtMoney(month.payments) +
          '</td><td class="num"' +
          cellRk(snap, helpers, tab, "A2") +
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
      scrollBox(
        helpers,
        account.label + " balances",
        '<table class="register-table"><thead><tr><th>Month</th><th>Opening</th><th>Receipts</th><th>Payments</th><th>Closing</th></tr></thead><tbody>' +
          rows +
          "</tbody></table>",
      ) +
      "</div>"
    );
  }

  // The workbook's own analysis columns: one column per code its
  // month tabs carry as a heading, receipts and payments apart.
  function renderAnalysis(snap, helpers, account) {
    function table(title, codes, side) {
      var names = BANK_CODE_NAMES[account.file][side === "receipts" ? "D" : "C"];
      var head =
        "<tr><th>Month</th>" +
        codes
          .map(function (code) {
            var name = names[code];
            return "<th>" + helpers.esc(name ? name + " (" + code + ")" : code) + "</th>";
          })
          .join("") +
        "</tr>";
      var body = snap.months
        .map(function (month) {
          var byCode = (account.analysis.byMonth[month.key] || {})[side] || {};
          return (
            "<tr><th>" +
            helpers.esc(month.label) +
            "</th>" +
            codes
              .map(function (code) {
                return '<td class="num">' + helpers.fmtMoney(num(byCode[code])) + "</td>";
              })
              .join("") +
            "</tr>"
          );
        })
        .join("");
      return (
        '<div class="panel-card"><h3>' +
        title +
        "</h3>" +
        scrollBox(helpers, title, '<table class="register-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table>") +
        "</div>"
      );
    }
    return (
      '<div class="panel-grid bank-codes">' +
      table("Receipts by code", account.analysis.receiptCodes, "receipts") +
      table("Payments by code", account.analysis.paymentCodes, "payments") +
      "</div>"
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
          '<li class="settlement"><p class="settlement-title">' +
          helpers.esc(settlement.title) +
          '</p><p class="settlement-meta">' +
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
    var view = bankViewState(liveSnapshot(), helpers);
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
        var snap = liveSnapshot();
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

  // ============================== payroll ==============================

  function renderPayroll(snap, state, helpers) {
    var rows = snap.payroll.rows;
    var body = rows.length
      ? rows
          .map(function (row) {
            return (
              "<tr><td>" +
              helpers.esc(monthLabelOf(snap, row.monthKey)) +
              "</td><td>" +
              helpers.esc(row.employee) +
              '</td><td class="num">' +
              helpers.fmtMoney(row.grossPay) +
              '</td><td class="num">' +
              helpers.fmtMoney(row.incomeTax) +
              '</td><td class="num">' +
              helpers.fmtMoney(row.employeeNI) +
              '</td><td class="num">' +
              helpers.fmtMoney(row.employerNI) +
              '</td><td class="num">' +
              helpers.fmtMoney(row.netPay) +
              "</td></tr>"
            );
          })
          .join("")
      : '<tr><td colspan="7">No payslips yet.</td></tr>';

    return (
      "<h2>Payroll</h2>" +
      window.DiyaGlEntryForms.wayIn("Each payslip goes in the Payroll entries of its month. A new name on a payslip adds the employee.", [
        { label: "Add a payslip", journal: "payroll" },
      ]) +
      renderEmployees(snap, helpers) +
      '<div class="panel-card"><h3>Every payslip</h3>' +
      scrollBox(
        helpers,
        "Every payslip",
        '<table class="register-table"><thead><tr><th>Month</th><th class="text">Employee</th><th>Gross</th><th>PAYE</th><th>Employee NI</th><th>Employer NI</th><th>Net</th></tr></thead><tbody>' +
          body +
          "</tbody></table>",
      ) +
      "</div>" +
      renderWagesInterface(snap, helpers) +
      renderPayeSchedule(snap, helpers)
    );
  }

  // The people the book declares, which is what the Employee sheet's five
  // blocks hold and what a payslip has to name.
  function renderEmployees(snap, helpers) {
    var employees = snap.payroll.employees;
    if (!employees.length) return "";
    return (
      '<div class="panel-card"><h3>Employees</h3>' +
      '<table class="register-table"><thead><tr><th>Employee</th><th class="text">Reference</th><th class="text">Role</th></tr></thead><tbody>' +
      employees
        .map(function (employee) {
          return (
            "<tr><td>" +
            helpers.esc(employee.name || "") +
            "</td><td>" +
            helpers.esc(employee.employeeID || "") +
            "</td><td>" +
            helpers.esc(employee.role || "") +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table></div>"
    );
  }

  // The month totals the hub reads back across the payroll link, one row a
  // tax month.
  function renderWagesInterface(snap, helpers) {
    var columns = ["grossPay", "incomeTax", "employeeNI", "employerNI", "pensionEmployer"];
    var body = snap.months
      .map(function (month, index) {
        var row = PAYROLL_FIRST_ROW + index;
        return (
          "<tr><th>" +
          helpers.esc(month.label) +
          "</th>" +
          columns
            .map(function (field) {
              var cell = WAGES_COLUMNS[field] + row;
              return (
                '<td class="num"' +
                cellRk(snap, helpers, WAGES_SHEET, cell) +
                ">" +
                helpers.fmtMoney(cellValue(snap.results, WAGES_SHEET, cell)) +
                "</td>"
              );
            })
            .join("") +
          "</tr>"
        );
      })
      .join("");
    return (
      '<div class="panel-card"><h3>Month totals</h3>' +
      scrollBox(
        helpers,
        "Payroll month totals",
        '<table class="register-table"><thead><tr><th>Month</th><th>Gross</th><th>PAYE</th><th>Employee NI</th><th>Employer NI</th><th>Employer pension</th></tr></thead><tbody>' +
          body +
          "</tbody></table>",
      ) +
      "</div>"
    );
  }

  // What has to reach HMRC each tax month, and the day it falls due.
  function renderPayeSchedule(snap, helpers) {
    var productMod = snap.context.productMod;
    var body = snap.months
      .map(function (month, index) {
        var row = PAYROLL_FIRST_ROW + index;
        function figure(field) {
          var cell = PAYE_SCHEDULE_COLUMNS[field] + row;
          var unit = PAYE_SCHEDULE_DATE_FIELDS[field] ? "date" : unitOf(productMod, PAYE_SCHEDULE_SHEET, cell);
          return (
            '<td class="num"' +
            cellRk(snap, helpers, PAYE_SCHEDULE_SHEET, cell) +
            ">" +
            formatByUnit(snap.results[PAYE_SCHEDULE_SHEET] && snap.results[PAYE_SCHEDULE_SHEET][cell], unit, helpers) +
            "</td>"
          );
        }
        return (
          "<tr><th>" +
          helpers.esc(month.label) +
          "</th>" +
          figure("monthEnd") +
          figure("dueDate") +
          figure("nationalInsurance") +
          figure("incomeTax") +
          figure("total") +
          "</tr>"
        );
      })
      .join("");
    return (
      '<div class="panel-card"><h3>PAYE remittance schedule</h3>' +
      scrollBox(
        helpers,
        "PAYE remittance schedule",
        '<table class="register-table"><thead><tr><th>Month</th><th>Tax month end</th><th>Due</th><th>National Insurance</th><th>Income Tax</th><th>Total payable</th></tr></thead><tbody>' +
          body +
          "</tbody></table>",
      ) +
      "</div>"
    );
  }

  // ============================== the month-card mileage-and-CIS strip ==============================

  // Six figures on the two journals' own month tabs that no category column,
  // P&L row or VAT box carries through to a rendered view (verified against
  // the template): Purchases C2 pools the month's own mileage-log column
  // with the Sales month's D1 into a running total of business miles;
  // Purchases G2 bands that total at the Admin approved rates into the
  // month's own mileage claim, and A2 carries the claim on to the next
  // month (C2 = <prior>!C2 + D1 + [1]<month>!$D$1; G2 the IF() band; A2 =
  // G2 + <prior>!A2, first month A2 = G2). Sales W1 is a month's own CIS
  // suffered on its sales (SUM(W5:W300)) and X1 carries it to the next
  // month (X1 = W1 + <prior>!X1, first month X1 = W1). Purchases AD1 is the
  // month's own CIS certificates total, the tax withheld on subcontractor
  // payments (SUM(AD5:AD300)).
  var MONTH_CARD_ROWS = [
    {
      label: "Mileage",
      figures: [
        { sheet: "Purchases.xlsx", cell: "C2", after: " miles to date" },
        { sheet: "Purchases.xlsx", cell: "G2", before: ", ", after: " claim this month" },
        { sheet: "Purchases.xlsx", cell: "A2", before: ", ", after: " to date" },
      ],
    },
    {
      label: "CIS",
      figures: [
        { sheet: "Sales.xlsx", cell: "W1", after: " suffered this month" },
        { sheet: "Sales.xlsx", cell: "X1", before: ", ", after: " to date" },
        { sheet: "Purchases.xlsx", cell: "AD1", before: "; ", after: " deducted" },
      ],
    },
  ];

  // Whether the book holds a figure of the line in any month of the year:
  // most books hold no mileage and no CIS, and a line of noughts is left out.
  function holdsFigure(snap, row) {
    return snap.months.some(function (month) {
      return row.figures.some(function (figure) {
        var sheetResults = snap.results[figure.sheet + "!" + month.label];
        var value = sheetResults ? sheetResults[figure.cell] : undefined;
        return typeof value === "number" && value !== 0;
      });
    });
  }

  // The shell's month-card hook: one line a group the book holds a figure
  // of, each figure formatted in its cell's own unit (miles a plain count,
  // everything else money) with the r-key a blank cell carries none of, the
  // same trim-aware test cellRk uses everywhere else in this manifest.
  function monthCardRows(snap, monthIndex, helpers) {
    var month = snap.months[monthIndex];
    if (!month) return [];
    var productMod = snap.context.productMod;
    return MONTH_CARD_ROWS.filter(function (row) {
      return holdsFigure(snap, row);
    }).map(function (row) {
      return {
        label: row.label,
        figures: row.figures.map(function (figure) {
          var sheet = figure.sheet + "!" + month.label;
          var sheetResults = snap.results[sheet];
          var value = sheetResults ? sheetResults[figure.cell] : undefined;
          return {
            before: figure.before || "",
            value: formatByUnit(value, unitOf(productMod, sheet, figure.cell), helpers),
            after: figure.after,
            rkAttr: cellRk(snap, helpers, sheet, figure.cell),
          };
        }),
      };
    });
  }

  // ============================== the VAT interface ==============================

  // The hub table the five return forms read: one row per VAT period in date
  // order, the two periods before the accounting year and the three after it
  // included. D, F, H and J are the period's own sales and purchases, net and
  // VAT; E, G, I and K sum each period with the two before it, which is the
  // figure the return's box picks up. The first two rows close no quarter, so
  // the sheet leaves their quarter columns empty.
  var VATINTERFACE_SHEET = "Vat.xlsx!Vatinterface";
  var VATINTERFACE_FIRST_ROW = 4;
  var VATINTERFACE_LAST_ROW = 20;
  var VATINTERFACE_COLUMNS = [
    ["B", "Period ending", "text"],
    ["C", "Final date for VAT payment"],
    ["D", "Month sales"],
    ["E", "Quarter sales net of VAT"],
    ["F", "Month VAT output"],
    ["G", "Quarter VAT due, sales"],
    ["H", "Month purchases"],
    ["I", "Quarter purchases net of VAT"],
    ["J", "Month VAT input"],
    ["K", "Quarter VAT reclaimed, purchases"],
    ["M", "Flat rate"],
  ];

  function renderVatInterface(snap, helpers) {
    var productMod = snap.context.productMod;
    var sheetResults = snap.results[VATINTERFACE_SHEET];
    if (!sheetResults) return "";
    var head = VATINTERFACE_COLUMNS.map(function (column) {
      return (column[2] === "text" ? '<th class="text">' : "<th>") + helpers.esc(column[1]) + "</th>";
    }).join("");
    var body = "";
    for (var row = VATINTERFACE_FIRST_ROW; row <= VATINTERFACE_LAST_ROW; row++) {
      body += "<tr>" + vatInterfaceRow(snap, helpers, productMod, row) + "</tr>";
    }
    return (
      '<details class="vat-interface"><summary>' +
      (snap.book.entityInformation["diya-gl:vatRegistered"] === true
        ? "The interface table behind these five returns"
        : "The workbook's own VAT table, with no VAT in it") +
      "</summary>" +
      '<p class="view-lede">Read-only. Each return looks its boxes up against the row whose period it names.</p>' +
      scrollBox(
        helpers,
        "VAT interface table",
        '<table class="register-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>",
      ) +
      "</details>"
    );
  }

  function vatInterfaceRow(snap, helpers, productMod, row) {
    var sheetResults = snap.results[VATINTERFACE_SHEET];
    return VATINTERFACE_COLUMNS.map(function (column) {
      var cell = column[0] + row;
      return (
        (column[2] === "text" ? "<td" : '<td class="num"') +
        cellRk(snap, helpers, VATINTERFACE_SHEET, cell) +
        ">" +
        formatByUnit(sheetResults[cell], unitOf(productMod, VATINTERFACE_SHEET, cell), helpers) +
        "</td>"
      );
    }).join("");
  }

  // ============================== book details ==============================

  function renderBusinessDetails(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var details = snap.businessDetails;
    var entity = snap.book.entityInformation || {};
    var nameRow = helpers
      .sectionRows(BUSINESS_DETAILS_SECTION)
      .filter(function (row) {
        return row.path.indexOf(ENTITY_PATH_PREFIX) === 0;
      })
      .map(function (row) {
        var bookField = row.path.slice(ENTITY_PATH_PREFIX.length);
        return helpers.field(row.label, bookField, details[bookField] || "", { rKeyAttr: cellRk(snap, helpers, row.sheet, row.cell) });
      })
      .join("");
    // The trader's own stated book figure for goods and services taken for
    // private use, which the SA103F full return reads on to box 60
    // (SE Full!D169) -- a tax adjustment, not an entity field, so it sits
    // beside the book details rather than among the editable ones above.
    var ownUseRow = helpers.kvRows([
      {
        label: labelFor(productMod, BUSINESS_DETAILS_SHEET, GOODS_FOR_OWN_USE_CELL, "Value of goods and services for own use (box 24)"),
        value: cellValue(snap.results, BUSINESS_DETAILS_SHEET, GOODS_FOR_OWN_USE_CELL),
        rKeyAttr: cellRk(snap, helpers, BUSINESS_DETAILS_SHEET, GOODS_FOR_OWN_USE_CELL),
      },
    ]);
    return (
      "<h2>Business details</h2>" +
      '<div class="panel-card panel-form-width">' +
      nameRow +
      helpers.field("Description", "organizationDescription", details.organizationDescription) +
      helpers.field("Telephone", "organizationTelephone", entity.organizationTelephone || "") +
      helpers.field("VAT number", "vatNumber", entity["diya-gl:vatNumber"] || "", { path: "entityInformation.diya-gl:vatNumber" }) +
      helpers.field("Period start", "periodCoveredStart", details.periodCoveredStart, { type: "date", periodEdge: "start" }) +
      helpers.field("Year end", "periodCoveredEnd", details.periodCoveredEnd, {
        type: "date",
        periodEdge: "end",
        hint: "Changing this loads that year's tax rates and runs every check again.",
      }) +
      helpers.readOnlyField("Basis of accounting", helpers.basisOfAccountingText(details.basisOfAccounting), {
        hint: helpers.basisOfAccountingHint(details.basisOfAccounting),
      }) +
      helpers.readOnlyField("VAT registered", details.vatRegistered ? "Yes" : "No") +
      helpers.flatRateFields(snap.book) +
      "</div>" +
      '<div class="panel-card"><h3>Tax return adjustments</h3>' +
      ownUseRow +
      "</div>"
    );
  }

  function bindBusinessDetails(root, state, helpers) {
    helpers.bindBookFields(root);
  }

  // ============================== new book and upload ==============================

  // The nine workbooks read back as one book, through the same extractBook
  // the CLI's --file mode runs: a Self Employed book carries the ledgers,
  // the employees, the fixed asset register, the HP agreements and the
  // year's rate tables, all of them off workbooks CELL_MAP names no cell on.
  // The rate tables come from the app/data file the package's own Admin
  // sheet declares, which a browser reads through the resource loader rather
  // than off disk. The upload says where it came from, as every other
  // upload does.
  async function bookFromWorkbook(set, lines, ctx) {
    var book = await ctx.engine.extractBook(set, PRODUCT_ID, lines, ctx.productMod.CELL_MAP, {
      readRateData: function (fileName) {
        return ctx.resources.readText("data/" + fileName);
      },
    });
    book.documentInfo.entriesComment = "Uploaded from " + ctx.fileName;
    return book;
  }

  function buildNewBook(values, ctx) {
    return ctx.engine.buildNewBook({
      product: PRODUCT_ID,
      businessName: values.businessName,
      yearEnd: values.yearEnd,
      vatRegistered: !!values.vatRegistered,
      property: global.DiyaGlEntryForms.propertyOf(values),
    });
  }

  global.DiyaGlProducts.se = {
    id: PRODUCT_ID,
    schemaName: SCHEMA_NAME,
    title: "Self Employed",
    page: "se.html",
    stylesheet: "se.css",
    multiFile: true,
    submitActivities: ["vat", "itsa-quarterly", "itsa-annual", "uk-property", "foreign-property"],
    vatQuickEntry: true,
    hub: HUB_FILE,
    views: [
      { id: "year", label: "Months and entries", sheets: "Sales, Purchases, Bank, Cash, Payslips Apr–Mar", shared: "year" },
      { id: "bank", label: "Bank", sheets: "Bank, Cash Apr–Mar", render: renderBank, bind: bindBank },
      { id: "payroll", label: "Payroll", sheets: "Payslips, Payment, Wagesinterface", render: renderPayroll },
      { id: "profit-loss", label: "P&L", sheets: PL_SHEET, render: renderProfitLoss, bind: bindProfitLoss },
      { id: "quarterly", label: "Quarterly", sheets: "VitalTax", files: ["itsa-quarterly"], render: renderQuarterly },
      { id: "forecast", label: "Forecast", sheets: "Profit Forecast", render: renderForecast },
      { id: "stock", label: "Stock", sheets: STOCK_SHEET, render: renderStock, bind: bindStock },
      { id: "ledgers", label: "Debtors and creditors", sheets: "Opening/Closing Debtors & Creditors", render: renderLedgers },
      { id: "fixed-assets", label: "Fixed assets", sheets: "Schedule, HPfinance", render: renderFixedAssets },
      {
        id: "income-tax",
        label: "Income Tax",
        sheets: "Income Tax",
        files: ["itsa-quarterly", "itsa-annual"],
        render: function (snap, state, helpers) {
          return global.DiyaGlSeForms.renderComputation(snap, state, helpers);
        },
      },
      {
        id: "sa103s",
        label: "SA103S",
        sheets: "SE Short",
        render: function (snap, state, helpers) {
          return global.DiyaGlSeForms.renderSa103s(snap, state, helpers);
        },
      },
      {
        id: "sa103f",
        label: "SA103F",
        sheets: "SE Full",
        render: function (snap, state, helpers) {
          return global.DiyaGlSeForms.renderSa103f(snap, state, helpers);
        },
      },
      {
        id: "vat",
        label: "VAT returns",
        sheets: "VATQtr1–5, Vatinterface",
        render: function (snap, state, helpers) {
          return global.DiyaGlSeForms.renderVat(snap, state, helpers) + renderVatInterface(snap, helpers);
        },
      },
      {
        id: "business-details",
        label: "Business details",
        sheets: BUSINESS_DETAILS_SHEET,
        render: renderBusinessDetails,
        bind: bindBusinessDetails,
      },
      { id: "admin", label: "Admin", sheets: "Admin", render: renderAdmin },
    ],
    months: {
      journals: [
        { id: "sales", label: "Sales" },
        { id: "purchases", label: "Purchases", asset: BOUGHT_ASSET_ASKS },
        { id: "bank", label: "Bank", add: { kind: "bank", fields: BANK_ADD_FIELDS, codes: bankAddCodes } },
        { id: "cash", label: "Cash", add: { kind: "bank", fields: BANK_ADD_FIELDS, codes: bankAddCodes } },
        { id: "payroll", label: "Payroll", add: { kind: "payroll", fields: PAYROLL_ADD_FIELDS, codes: payrollAddCodes } },
      ],
      categories: categories,
      classify: classify,
      derive: derive,
    },
    yearTable: {
      adjustments: [],
      defaultColumns: ["sales", "costOfSales", "totalExpenses", "netProfit"],
      alwaysHidden: [POSTED_TOTAL_KEY],
      composite: [],
      monthlyCell: monthlyCell,
      monthCardRows: monthCardRows,
      summary: [
        ["Sales turnover", "sales", true],
        ["Gross profit", "grossProfit"],
        ["Administrative expenses", "totalExpenses"],
        ["Profit before tax", "netProfit"],
      ],
      sticky: [
        ["Sales turnover", "sales"],
        ["Profit before tax", "netProfit"],
      ],
      card: {
        headline: "netProfit",
        figures: [
          ["Sales", "sales", true],
          ["Expenses", "totalExpenses"],
        ],
      },
    },
    snapshot: snapshot,
    newBook: {
      fields: [
        { id: "new-book-name", name: "businessName", label: "Business name", type: "text", required: "Enter a business name." },
        { id: "new-book-year-end", name: "yearEnd", label: "Year end (5 April)", type: "date", required: "Enter a real year-end date." },
        { id: "new-book-vat", name: "vatRegistered", label: "VAT registered", type: "checkbox" },
        { id: "new-book-uk-property", name: "ukProperty", label: "I let property in the UK", type: "checkbox", kind: "uk-property" },
        {
          id: "new-book-foreign-property",
          name: "foreignProperty",
          label: "I let property abroad",
          type: "checkbox",
          kind: "foreign-property",
        },
      ],
      build: buildNewBook,
      label: function (values) {
        return values.businessName;
      },
    },
    upload: {
      validate: function (engine, set) {
        return engine.validateAnchors(set, engine.SE_ANCHORS, "Self Employed");
      },
      extract: function (engine, set) {
        return engine.extractLines(set, PRODUCT_ID);
      },
      bookFromWorkbook: bookFromWorkbook,
    },
    bookFields: { documentInfo: ["periodCoveredStart", "periodCoveredEnd"] },
    drift: { units: { money: 1, rate: 1, count: 1 }, excludedSections: { "Admin (Generator Injected)": 1 } },
  };
})(typeof window !== "undefined" ? window : globalThis);
