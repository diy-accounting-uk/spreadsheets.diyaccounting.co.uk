// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// books/products/bst.js
//
// The Basic Sole Trader view manifest: what the shared shell (shell.js) mounts
// for a BST book. Plain data plus functions, loaded as a classic script before
// the engine, so every function that needs the engine or the product module
// receives it in its ctx argument. Every sheet cell it names comes from the
// product module's own CELL_MAP (app/products/bst.js) through
// engine.productModule("bst"); the tables kept here name snapshot keys, form
// wording and box numbers, which no sheet carries.

(function (global) {
  "use strict";
  global.DiyaGlProducts = global.DiyaGlProducts || {};

  // How a sale or purchase was settled, which the Debtors & Creditors sheet
  // reads: a line paid by bank or cash is not owed at the year end. A line
  // left "Not paid yet" carries no payment method and stays owed.
  var PAID_BY_FIELD = {
    id: "paymentMethod",
    label: "Paid by",
    options: [
      { value: "", label: "Not paid yet" },
      { value: "bank-transfer", label: "Bank" },
      { value: "cash", label: "Cash" },
    ],
  };

  var SCHEMA_NAME = "BasicSoleTrader";

  // Snapshot key per annual P&L cell. Labels, sections and units come from
  // CELL_MAP; this table names the key a month row and the annual row carry,
  // the one display label the sheet's own is too long for, and which rows
  // the P&L view rules off as totals.
  var PL_KEYS = {
    C4: { key: "sales" },
    C6: { key: "costOfSales", label: "Cost of sales" },
    C7: { key: "directCosts" },
    C9: { key: "grossProfit", total: true },
    C11: { key: "employeeCosts" },
    C12: { key: "premisesCosts" },
    C13: { key: "repairs" },
    C14: { key: "generalAdmin" },
    C15: { key: "motorExpenses" },
    C16: { key: "travel" },
    C17: { key: "advertising" },
    C18: { key: "legalProfessional" },
    C19: { key: "badDebts" },
    C20: { key: "interestFinance" },
    C21: { key: "otherExpenses" },
    C22: { key: "totalExpenses", total: true },
    C24: { key: "netProfit", total: true },
    C30: { key: "otherIncome" },
    C32: { key: "incomeTaxLessCis" },
    C33: { key: "niClass4" },
    C35: { key: "netIncomeAfterTax", total: true },
  };
  // The year table's columns stop here; C30 to C35 print below the line.
  var LAST_CATEGORY_CELL = "C24";
  var DERIVED = { grossProfit: 1, totalExpenses: 1, netProfit: 1 };

  // What the Profit & Loss Acc adds for the year alone: each row's year
  // figure is ROUND(SUM(D:O),0) of its months, and motor expenses take the
  // mileage allowance where the book claims one.
  var BST_PL_SHEET = "Profit & Loss Acc";
  function bstRounded(column, cell, words) {
    return {
      column: column,
      sheet: BST_PL_SHEET,
      cell: cell,
      source: words + " rounded to whole pounds (" + BST_PL_SHEET + "!" + cell + ")",
    };
  }
  var BST_YEAR_ADJUSTMENTS = [
    bstRounded("sales", "C4", "Sales"),
    bstRounded("costOfSales", "C6", "Cost of sales"),
    bstRounded("directCosts", "C7", "Direct costs"),
    bstRounded("costOfSalesComposite", "C6", "Cost of sales and direct costs"),
    bstRounded("grossProfit", "C9", "Gross profit"),
    bstRounded("employeeCosts", "C11", "Employee costs"),
    bstRounded("premisesCosts", "C12", "Premises costs"),
    bstRounded("repairs", "C13", "Repairs"),
    bstRounded("generalAdmin", "C14", "General admin"),
    {
      column: "motorExpenses",
      sheet: BST_PL_SHEET,
      cell: "C15",
      source:
        "Motor expenses with the mileage allowance in place of the motor costs where the book claims it, rounded to whole pounds (" +
        BST_PL_SHEET +
        "!C15)",
    },
    bstRounded("travel", "C16", "Travel"),
    bstRounded("advertising", "C17", "Advertising"),
    bstRounded("legalProfessional", "C18", "Legal and professional costs"),
    bstRounded("badDebts", "C19", "Bad debts"),
    bstRounded("interestFinance", "C20", "Interest and finance"),
    bstRounded("otherExpenses", "C21", "Other expenses"),
    {
      column: "totalExpenses",
      sheet: BST_PL_SHEET,
      cell: "C22",
      source: "The sum of the expense rows' own adjustments (" + BST_PL_SHEET + "!C22)",
    },
    {
      column: "netProfit",
      sheet: BST_PL_SHEET,
      cell: "C24",
      source: "Gross profit less total expenses after their adjustments, rounded to whole pounds (" + BST_PL_SHEET + "!C24)",
    },
  ];
  // The year's P&L cells that hold whole pounds: each is a ROUND(..., 0), and
  // C22 adds up cells that are. C26 to C28 and C32 to C35 keep their pence.
  var WHOLE_POUNDS = {
    sheet: BST_PL_SHEET,
    cells: ["C4", "C6", "C7", "C9"].concat(
      ["C11", "C12", "C13", "C14", "C15", "C16", "C17", "C18", "C19", "C20", "C21", "C22"],
      ["C24", "C30"],
    ),
    note: "The workbook rounds the year's sales and costs to whole pounds, so a cost of £24.99 shows as £25. Months and entries shows each month with its pence.",
    yearNote: "The Year total is in whole pounds, as the workbook rounds it. The months show the pence.",
    summaryNote: "The year's sales and costs are in whole pounds, as the workbook rounds them.",
  };
  var EXPENSE_KEYS = [
    "employeeCosts",
    "premisesCosts",
    "repairs",
    "generalAdmin",
    "motorExpenses",
    "travel",
    "advertising",
    "legalProfessional",
    "badDebts",
    "interestFinance",
    "otherExpenses",
  ];
  // BST code letter (the value bstPurchaseCodeMapOf gives an account) to
  // snapshot key.
  var LETTER_KEYS = {
    s: "costOfSales",
    d: "directCosts",
    e: "employeeCosts",
    p: "premisesCosts",
    r: "repairs",
    g: "generalAdmin",
    m: "motorExpenses",
    t: "travel",
    a: "advertising",
    l: "legalProfessional",
    i: "interestFinance",
    b: "badDebts",
    o: "otherExpenses",
    f: "capex",
  };

  // The P&L view swaps two of the sheet's own rows for the figures the
  // other views print: the schedule's AIA total and the tax sheet's profit
  // line. render-unrepresentable/bst.json says why.
  var CAPITAL_ALLOWANCES_CELL = "C26";
  var TAXABLE_PROFIT_CELL = "C28";

  var FIXED_ASSETS_SHEET = "Fixed Assets";
  // What a bought asset is, for the rows of that sheet. Its car rows claim the main rate alone.
  var BOUGHT_ASSET_ASKS = {
    kinds: ["car", "van", "equipment"],
    asksPrivateUse: true,
    hasSpecialRate: false,
    mainRate: function (snapshot) {
      return snapshot.context.taxData.capital_allowances.writing_down_allowance;
    },
  };
  var FIXED_ASSET_CELLS = { totalCost: "E1", aia: "K1", wda: "L1", writtenDownValue: "M1", disposals: "Q1", balancingCharge: "R1" };

  var STOCK_SECTION = "Stock";
  var STOCK_CARRIED_CELL = "D7";

  var LEDGER_SECTION = "Debtors & Creditors";
  var DEBTORS_OPENING_PATH = "openingBalances.tradeDebtors";

  var BUSINESS_DETAILS_SECTION = "Business Details";
  var ENTITY_PATH_PREFIX = "entityInformation.";
  var OPENING_BALANCES_PATH_PREFIX = "openingBalances.";

  var ADMIN_SECTION = "Admin (Generator Injected)";
  // The Admin cells echo whichever app/data/<year>.toml the page fetched, not
  // a figure derived from the book's lines, so they never read as drift.
  var DRIFT_EXCLUDED_SECTIONS = {};
  DRIFT_EXCLUDED_SECTIONS[ADMIN_SECTION] = 1;
  // The Admin cells whose CELL_MAP unit misdescribes how they print: the
  // mileage limits are miles, the mileage rates are pence, and Class 2 is an
  // amount a week.
  var ADMIN_FORMATS = { F21: "number", F22: "number", G21: "pence", G22: "pence", L17: "weekly" };
  var UNIT_FORMATS = { money: "currency", rate: "rate", count: "number" };

  // The Income Tax sheet's cells, named once so the snapshot and the form
  // read the same ones. The Additional band carries no ceiling of its own.
  var INCOME_TAX_CELLS = {
    profitFromSelfEmployment: "E5",
    personalAllowance: "E6",
    taxableIncome: "E7",
    bands: [
      { label: "Basic rate", rate: "D8", ceiling: "C9", tax: "E8" },
      { label: "Higher rate", rate: "D9", ceiling: "C10", tax: "E9" },
      { label: "Additional rate", rate: "D10", ceiling: null, tax: "E10" },
    ],
    totalIncomeTax: "E11",
    cisDeducted: "E12",
    niClass4Lower: "E15",
    niClass4Upper: "E16",
    totalTaxAndNi: "E18",
  };

  // ============================== CELL_MAP readers ==============================

  function plainLabel(label) {
    return global.DiyaGlWords.sentenceCase(String(label).replace(/\*\*/g, ""));
  }

  function columnOf(cell) {
    return cell.replace(/[0-9]+/g, "");
  }

  // "cell/<sheet>!<cell>" -> [sheet, cell]
  function sheetAndCellOfKey(key) {
    var reference = key.slice("cell/".length);
    var split = reference.lastIndexOf("!");
    return [reference.slice(0, split), reference.slice(split + 1)];
  }

  function cellMapRow(productMod, sheet, cell) {
    var rows = productMod.CELL_MAP;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][0] === sheet && rows[i][1] === cell) return rows[i];
    }
    return null;
  }

  function sectionRows(productMod, section) {
    return productMod.CELL_MAP.filter(function (row) {
      return row[4] === section;
    });
  }

  // The P&L sheet is the one the turnover headline reads; its annual
  // section is the one that row sits in.
  function plSheetOf(productMod) {
    return sheetAndCellOfKey(productMod.HEADLINES.turnover.key)[0];
  }

  function plSectionOf(productMod) {
    var turnover = sheetAndCellOfKey(productMod.HEADLINES.turnover.key);
    return cellMapRow(productMod, turnover[0], turnover[1])[4];
  }

  function plRows(productMod) {
    var sheet = plSheetOf(productMod);
    return sectionRows(productMod, plSectionOf(productMod)).filter(function (row) {
      return row[0] === sheet;
    });
  }

  function categories(productMod) {
    var rows = plRows(productMod);
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var cell = rows[i][1];
      var meta = PL_KEYS[cell];
      out.push({
        key: meta.key,
        label: meta.label || plainLabel(rows[i][2]),
        sheet: rows[i][0],
        cell: cell,
        computed: !!DERIVED[meta.key],
      });
      if (cell === LAST_CATEGORY_CELL) break;
    }
    return out;
  }

  function classify(line, book, ctx) {
    var code = String(line.accountMainID);
    if (line.sourceJournalID === "sales") {
      return { journal: "sales", key: ctx.engine.BST_SALES_ACCOUNTS.has(code) ? "sales" : null };
    }
    if (line.sourceJournalID === "purchases") {
      var letter = ctx.engine.bstPurchaseCodeMapOf(book)[code];
      return { journal: "purchases", key: letter ? LETTER_KEYS[letter] || null : null };
    }
    return { journal: null, key: null };
  }

  function derive(row) {
    row.grossProfit = row.sales - row.costOfSales - row.directCosts;
    row.totalExpenses = 0;
    for (var i = 0; i < EXPENSE_KEYS.length; i++) row.totalExpenses += row[EXPENSE_KEYS[i]];
    row.netProfit = row.grossProfit - row.totalExpenses;
    return row;
  }

  // The year-end stock movement is recognised in the period's last month,
  // exactly as the Stock sheet's own opening-minus-closing chain carries it.
  function closeYear(lastRow, book) {
    if (!book.stock) return;
    lastRow.costOfSales += (book.stock.openingValue || 0) - (book.stock.closingValue || 0);
  }

  // Of the categories, only Sales has a per-month cell CELL_MAP names: the
  // row on the P&L sheet, outside the annual section, labelled with the
  // month's short name.
  function monthlyCell(monthLabel, productMod, categoryKey) {
    if (categoryKey !== "sales") return null;
    var sheet = plSheetOf(productMod);
    var section = plSectionOf(productMod);
    var rows = productMod.CELL_MAP;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][0] === sheet && rows[i][4] !== section && rows[i][2] === monthLabel) return [sheet, rows[i][1]];
    }
    return null;
  }

  // ============================== the snapshot's product half ==============================

  function cellValue(results, sheet, cell) {
    return (results[sheet] && results[sheet][cell]) || 0;
  }

  function buildAnnual(ctx) {
    var sheet = plSheetOf(ctx.productMod);
    var annual = {};
    Object.keys(PL_KEYS).forEach(function (cell) {
      annual[PL_KEYS[cell].key] = cellValue(ctx.results, sheet, cell);
    });
    annual.capex = cellValue(ctx.results, FIXED_ASSETS_SHEET, FIXED_ASSET_CELLS.totalCost);
    return annual;
  }

  function buildStock(book) {
    if (!book.stock) return { opening: 0, closing: 0, atCost: 0 };
    return { opening: book.stock.openingValue || 0, closing: book.stock.closingValue || 0, atCost: book.stock.openingValue || 0 };
  }

  // One side of the Debtors & Creditors sheet: the section's rows in one
  // column, the first the opening figure, the last the total, the twelve
  // between them the months. The debtors side is the one whose opening
  // figure is the book's trade debtors.
  function ledgerSides(ctx) {
    var rows = sectionRows(ctx.productMod, LEDGER_SECTION);
    var byColumn = {};
    rows.forEach(function (row) {
      var column = columnOf(row[1]);
      if (!byColumn[column]) byColumn[column] = [];
      byColumn[column].push(row);
    });
    var sides = {};
    Object.keys(byColumn).forEach(function (column) {
      var side = byColumn[column];
      var opening = side[0];
      var total = side[side.length - 1];
      var monthly = side.slice(1, -1);
      var built = {
        sheet: opening[0],
        openingLabel: plainLabel(opening[2]),
        openingCell: opening[1],
        opening: cellValue(ctx.results, opening[0], opening[1]),
        // A month row with nothing owed holds the sheet's blank, a cell the
        // results leave unset, so it shows nil with no cell behind it.
        monthlyCells: monthly.map(function (row) {
          var sheetResults = ctx.results[row[0]];
          return sheetResults && sheetResults[row[1]] !== undefined ? row[1] : null;
        }),
        monthly: monthly.map(function (row) {
          return cellValue(ctx.results, row[0], row[1]);
        }),
        monthlyLabel: monthlyCaption(monthly[0][2]),
        totalLabel: plainLabel(total[2]),
        totalCell: total[1],
      };
      sides[opening[3] === DEBTORS_OPENING_PATH ? "debtors" : "creditors"] = built;
    });
    return sides;
  }

  // "Apr sales not yet received" -> "Sales not yet received"
  function monthlyCaption(label) {
    return plainLabel(String(label).replace(/^\S+\s+/, ""));
  }

  function isoOf(value) {
    return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  }

  // The fixed asset list: the register's entries, then the purchases that no entry is for. An
  // entry is for the purchase that names it, or that has its date and cost. The sheet takes what
  // an entry says of a purchase only when the purchase names it.
  function buildFixedAssets(ctx) {
    var register = ctx.book.fixedAssets || [];
    var held = register.length ? global.DiyaGlEntryForms.assetsHeldAtStart(ctx.book, ctx.lines) : [];
    var purchases = ctx.lines.filter(function (line) {
      return classify(line, ctx.book, ctx).key === "capex";
    });
    var registered = [];
    var additions = register
      .map(function (asset) {
        var isHeld = held.indexOf(asset) !== -1;
        var named = purchases.filter(function (line) {
          return line["diya-gl:assetID"] === asset.assetID;
        });
        var bought = named.length
          ? named
          : purchases.filter(function (line) {
              return !isHeld && isoOf(asset.acquiredDate) === line.postingDate && asset.cost === line.amount;
            });
        registered = registered.concat(bought);
        var stated = isHeld || named.length ? asset : {};
        return {
          description: asset.description || "Fixed asset",
          cost: named.length
            ? named.reduce(function (sum, line) {
                return sum + line.amount;
              }, 0)
            : asset.cost || 0,
          claims: stated.class !== "landBuildings" && (isHeld || bought.length > 0),
          isCar: stated.car === true,
          privateUse: stated.privateUseProportion || 0,
          heldValue: isHeld ? asset.taxWrittenDownValue || 0 : null,
        };
      })
      .concat(
        purchases
          .filter(function (line) {
            return registered.indexOf(line) === -1;
          })
          .map(function (line) {
            return {
              description: line.detailComment || "Fixed asset",
              cost: line.amount,
              claims: true,
              isCar: false,
              privateUse: 0,
              heldValue: null,
            };
          }),
      );
    var summary = { additions: additions, register: assetRegister(additions, ctx.taxData) };
    Object.keys(FIXED_ASSET_CELLS).forEach(function (field) {
      summary[field] = cellValue(ctx.results, FIXED_ASSETS_SHEET, FIXED_ASSET_CELLS[field]);
    });
    return summary;
  }

  // The register a row at a time, as the schedule computes it: the annual investment allowance on
  // an asset bought in the year, and the main writing down allowance on a car and on an asset held
  // when the year began. Private use takes its share off what is claimed; the written-down value
  // falls by the whole allowance. Land claims nothing, and its row leaves no written-down value.
  function assetRegister(additions, taxData) {
    var rates = (taxData && taxData.capital_allowances) || {};
    return additions.map(function (asset) {
      if (!asset.claims) return { description: asset.description, cost: asset.cost, aia: 0, wda: 0, writtenDownValue: null };
      var isHeld = asset.heldValue !== null;
      var value = isHeld ? asset.heldValue : asset.cost;
      var isWrittenDown = asset.isCar || isHeld;
      var allowance = value * ((isWrittenDown ? rates.writing_down_allowance : rates.annual_investment_allowance) || 0);
      var claimed = allowance * (1 - asset.privateUse);
      return {
        description: asset.description,
        cost: asset.cost,
        aia: isWrittenDown ? 0 : claimed,
        wda: isWrittenDown ? claimed : 0,
        writtenDownValue: value - allowance,
      };
    });
  }

  function buildIncomeTax(ctx) {
    var sheet = ctx.productMod.TAX_SHEET;
    function read(cell) {
      return cellValue(ctx.results, sheet, cell);
    }
    return {
      cells: INCOME_TAX_CELLS,
      profitFromSelfEmployment: read(INCOME_TAX_CELLS.profitFromSelfEmployment),
      personalAllowance: read(INCOME_TAX_CELLS.personalAllowance),
      taxableIncome: read(INCOME_TAX_CELLS.taxableIncome),
      bands: INCOME_TAX_CELLS.bands.map(function (band) {
        return {
          label: band.label,
          rate: read(band.rate),
          ceiling: band.ceiling ? read(band.ceiling) || null : null,
          tax: read(band.tax),
          cells: band,
        };
      }),
      totalIncomeTax: read(INCOME_TAX_CELLS.totalIncomeTax),
      cisDeducted: -read(INCOME_TAX_CELLS.cisDeducted),
      niClass4Lower: read(INCOME_TAX_CELLS.niClass4Lower),
      niClass4Upper: read(INCOME_TAX_CELLS.niClass4Upper),
      totalTaxAndNi: read(INCOME_TAX_CELLS.totalTaxAndNi),
    };
  }

  function buildAdmin(ctx) {
    var rows = sectionRows(ctx.productMod, ADMIN_SECTION);
    return {
      year: (ctx.taxData.tax_year && ctx.taxData.tax_year.label) || ctx.taxYearName,
      rates: rows.map(function (row) {
        return {
          sheet: row[0],
          cell: row[1],
          label: plainLabel(row[2]),
          value: cellValue(ctx.results, row[0], row[1]),
          format: ADMIN_FORMATS[row[1]] || UNIT_FORMATS[row[6]] || "currency",
        };
      }),
    };
  }

  function snapshot(ctx) {
    var sides = ledgerSides(ctx);
    return {
      annual: buildAnnual(ctx),
      stock: buildStock(ctx.book),
      debtors: sides.debtors,
      creditors: sides.creditors,
      fixedAssets: buildFixedAssets(ctx),
      incomeTax: buildIncomeTax(ctx),
      admin: buildAdmin(ctx),
    };
  }

  // ============================== the views ==============================

  function renderProfitLoss(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var rows = helpers.sectionRows(plSectionOf(productMod)).map(function (row) {
      var meta = PL_KEYS[row.cell] || {};
      var label = meta.label || row.label;
      if (row.cell === CAPITAL_ALLOWANCES_CELL) {
        return { label: label, value: snap.fixedAssets.aia, rKeyAttr: helpers.rkFor(FIXED_ASSETS_SHEET, FIXED_ASSET_CELLS.aia) };
      }
      if (row.cell === TAXABLE_PROFIT_CELL) {
        return {
          label: label,
          value: snap.incomeTax.profitFromSelfEmployment,
          rKeyAttr: helpers.rkFor(productMod.TAX_SHEET, INCOME_TAX_CELLS.profitFromSelfEmployment),
          total: true,
        };
      }
      return {
        label: label,
        value: row.value || 0,
        rKeyAttr: helpers.rkFor(row.sheet, row.cell),
        total: !!meta.total,
        sheet: row.sheet,
        cell: row.cell,
      };
    });
    return "<h2>P&amp;L</h2>" + helpers.wholePoundsNote() + '<div class="panel-card panel-form-width">' + helpers.kvRows(rows) + "</div>";
  }

  function renderStock(snap, state, helpers) {
    var forms = window.DiyaGlEntryForms;
    var s = snap.stock;
    var boxes = helpers
      .sectionRows(STOCK_SECTION)
      .filter(function (row) {
        return row.cell !== STOCK_CARRIED_CELL;
      })
      .map(function (row, index) {
        var opening = index === 0;
        return forms.stockField(
          helpers,
          opening ? "bst-stock-opening" : "bst-stock-closing",
          row.label,
          opening ? "openingValue" : "closingValue",
          opening ? s.opening : s.closing,
          helpers.rkFor(row.sheet, row.cell),
        );
      })
      .join("");
    return (
      "<h2>Stock</h2>" +
      '<div class="panel-card panel-form-width">' +
      boxes +
      helpers.readOnlyField("Stock movement (cost of sales adjustment)", helpers.fmtMoney(s.opening - s.closing)) +
      "</div>" +
      forms.wayIn("Count the stock at the start and the end of the year, and type what it cost. Stock you buy goes in Purchases.", [
        {
          label: "Add a stock purchase",
          journal: "purchases",
          account: snap.context.engine.accountOfLongCode("bst", "stock-and-materials"),
        },
      ])
    );
  }

  function bindStock(root, state, helpers) {
    window.DiyaGlEntryForms.bindStockFields(
      root,
      function () {
        return state.book;
      },
      helpers,
    );
  }

  function renderDebtorsCreditors(snap, state, helpers) {
    function ledger(title, side) {
      var total = side.monthly.reduce(function (sum, amount) {
        return sum + amount;
      }, side.opening);
      var rows = [{ label: side.openingLabel, value: side.opening, rKeyAttr: helpers.rkFor(side.sheet, side.openingCell) }];
      side.monthly.forEach(function (amount, index) {
        var cell = side.monthlyCells[index];
        rows.push({ label: snap.months[index].label, value: amount, rKeyAttr: cell ? helpers.rkFor(side.sheet, cell) : "" });
      });
      rows.push({ label: side.totalLabel, value: total, rKeyAttr: helpers.rkFor(side.sheet, side.totalCell), total: true });
      return (
        '<div class="panel-card"><h3>' +
        title +
        '</h3><p class="caps-label">' +
        helpers.esc(side.monthlyLabel) +
        ", month by month</p>" +
        helpers.kvRows(rows) +
        "</div>"
      );
    }
    return (
      "<h2>Debtors and creditors</h2>" +
      '<div class="panel-grid">' +
      ledger("Debtors", snap.debtors) +
      ledger("Creditors", snap.creditors) +
      "</div>"
    );
  }

  // One row an asset: what it cost, what the allowances take off it, and
  // what is left to carry forward.
  function renderAssetRegister(register, totalCost, helpers) {
    if (!register.length) {
      return '<p class="entries-note">No fixed assets yet.</p>';
    }
    return (
      '<table class="register-table"><thead><tr><th>Asset</th><th>Cost</th><th>AIA</th><th>WDA</th><th>Written down</th></tr></thead><tbody>' +
      register
        .map(function (asset) {
          return (
            "<tr><td>" +
            helpers.esc(asset.description) +
            '</td><td class="num">' +
            helpers.fmtMoney(asset.cost) +
            '</td><td class="num">' +
            helpers.fmtMoney(asset.aia) +
            '</td><td class="num">' +
            helpers.fmtMoney(asset.wda) +
            '</td><td class="num">' +
            (asset.writtenDownValue === null ? "—" : helpers.fmtMoney(asset.writtenDownValue)) +
            "</td></tr>"
          );
        })
        .join("") +
      '</tbody><tfoot><tr class="total"><th>Total</th><td class="num"' +
      helpers.rkFor(FIXED_ASSETS_SHEET, FIXED_ASSET_CELLS.totalCost) +
      ">" +
      helpers.fmtMoney(totalCost) +
      '</td><td colspan="3"></td></tr></tfoot></table>'
    );
  }

  function renderFixedAssets(snap, state, helpers) {
    var f = snap.fixedAssets;
    function allowance(label, field) {
      return { label: label, value: f[field], rKeyAttr: helpers.rkFor(FIXED_ASSETS_SHEET, FIXED_ASSET_CELLS[field]) };
    }
    return (
      "<h2>Fixed assets</h2>" +
      '<div class="panel-card"><h3>The register</h3>' +
      renderAssetRegister(f.register, f.totalCost, helpers) +
      window.DiyaGlEntryForms.wayIn("A tool, van or computer you buy for the business goes in Purchases, and shows here.", [
        {
          label: "Add an asset you bought",
          journal: "purchases",
          account: snap.context.engine.accountOfLongCode("bst", "fixed-asset-purchases"),
        },
      ]) +
      "</div>" +
      '<div class="panel-card"><h3>Capital allowances</h3>' +
      helpers.kvRows([
        allowance("Annual Investment Allowance", "aia"),
        allowance("Writing down allowance", "wda"),
        allowance("Written down tax value", "writtenDownValue"),
        allowance("Disposals", "disposals"),
        allowance("Balancing charge", "balancingCharge"),
      ]) +
      "</div>"
    );
  }

  // "Profit & Loss Acc!C24" -> ["Profit & Loss Acc", "C24"]
  function splitSheetCell(reference) {
    var split = reference.lastIndexOf("!");
    return [reference.slice(0, split), reference.slice(split + 1)];
  }

  var PROFIT_BRIDGE_TITLE = "Accounting profit to tax profit bridge";

  // A bridge row's own cell key, only where the snapshot actually carries a
  // value for it: report-serializer.js links a row to its cell by A1
  // reference alone, with no read-set check of its own, so a box the sheet's
  // read set never reaches (SE Short!O38, the SA103S box 10 cell no CELL_MAP
  // row names) would otherwise key to a "cell/" reference R carries no entry
  // for.
  function bridgeCellKey(snap, helpers, reference) {
    var sheetCell = splitSheetCell(reference);
    var sheetResults = snap.results && snap.results[sheetCell[0]];
    return sheetResults && sheetResults[sheetCell[1]] !== undefined ? helpers.cellKey(sheetCell[0], sheetCell[1]) : null;
  }

  // The bridge (app/products/bst.js profitBridge, report-generator.js's
  // table) as its own panel: one row a line of the bridge, each keyed to
  // both the cell it reprints (where the read set carries one) and the
  // section key report-serializer.js gives that row. The total and residue
  // rows name no cell of their own, so they carry the section key alone.
  function renderProfitBridge(snap, state, helpers) {
    var productMod = snap.context.productMod;
    var bridge = productMod.profitBridge(snap.results);
    if (!bridge) return "";
    var sectionSlug = snap.context.engine.slug(PROFIT_BRIDGE_TITLE);
    var rows = bridge.rows.map(function (row) {
      var rowSlug = snap.context.engine.slug(row.label);
      return {
        label: row.label,
        value: row.value,
        rKeyAttr: helpers.rk(bridgeCellKey(snap, helpers, row.cell), helpers.sectionKey(sectionSlug, rowSlug)),
      };
    });
    rows.push({
      label: "Tax profit the bridge computes",
      value: bridge.computed,
      total: true,
      rKeyAttr: helpers.rk(helpers.sectionKey(sectionSlug, "tax-profit-the-bridge-computes")),
    });
    rows.push({
      label: "Tax profit the sheet carries",
      value: bridge.sheetProfit,
      rKeyAttr: helpers.rk(bridgeCellKey(snap, helpers, bridge.sheetCell), helpers.sectionKey(sectionSlug, "tax-profit-the-sheet-carries")),
    });
    rows.push({
      label: "Residue",
      value: bridge.residue,
      rKeyAttr: helpers.rk(helpers.sectionKey(sectionSlug, "residue")),
    });
    return '<div class="panel-card panel-form-width"><h3>' + helpers.esc(PROFIT_BRIDGE_TITLE) + "</h3>" + helpers.kvRows(rows) + "</div>";
  }

  function renderIncomeTaxForm(snap, state, helpers) {
    var t = snap.incomeTax;
    var sheet = snap.context.productMod.TAX_SHEET;
    var form = helpers.form;
    function key(cell) {
      return helpers.rkFor(sheet, cell);
    }
    return form.render(
      "Income Tax computation",
      "Check these against your return.",
      form.section(
        "Profit",
        form.row({
          label: "Profit from self employment",
          amount: helpers.fmtBoxWhole(t.profitFromSelfEmployment),
          rKeyAttr: key(INCOME_TAX_CELLS.profitFromSelfEmployment),
        }) +
          form.row({
            label: "Less: Personal Allowance",
            amount: helpers.fmtBoxWhole(t.personalAllowance),
            rKeyAttr: key(INCOME_TAX_CELLS.personalAllowance),
          }) +
          form.row({
            label: "Taxable income",
            amount: helpers.fmtBoxWhole(t.taxableIncome),
            rKeyAttr: key(INCOME_TAX_CELLS.taxableIncome),
          }),
      ) +
        form.section(
          "Tax bands",
          t.bands
            .map(function (b) {
              return form.rateRow({
                label: b.label,
                ceiling: b.ceiling ? helpers.fmtWhole(b.ceiling) : null,
                ceilingRKeyAttr: b.cells.ceiling ? key(b.cells.ceiling) : "",
                rate: helpers.fmtRate(b.rate),
                rateRKeyAttr: key(b.cells.rate),
                amount: helpers.fmtBoxMoney(b.tax),
                rKeyAttr: key(b.cells.tax),
              });
            })
            .join("") +
            form.row({
              label: "Total Income Tax",
              amount: helpers.fmtBoxMoney(t.totalIncomeTax),
              rKeyAttr: key(INCOME_TAX_CELLS.totalIncomeTax),
              total: true,
            }) +
            // CIS is tax already paid on the reader's behalf, so it belongs with
            // the tax it comes off, not among the National Insurance lines.
            form.row({
              label: "Less: CIS deducted",
              amount: helpers.fmtBoxMoney(-t.cisDeducted),
              rKeyAttr: key(INCOME_TAX_CELLS.cisDeducted),
            }),
        ) +
        form.section(
          "National Insurance",
          form.row({
            label: "NI Class 4 (lower band)",
            amount: helpers.fmtBoxMoney(t.niClass4Lower),
            rKeyAttr: key(INCOME_TAX_CELLS.niClass4Lower),
          }) +
            form.row({
              label: "NI Class 4 (upper band)",
              amount: helpers.fmtBoxMoney(t.niClass4Upper),
              rKeyAttr: key(INCOME_TAX_CELLS.niClass4Upper),
            }),
        ) +
        form.row({
          label: "Total tax + NI",
          amount: helpers.fmtBoxMoney(t.totalTaxAndNi),
          rKeyAttr: key(INCOME_TAX_CELLS.totalTaxAndNi),
          total: true,
        }),
    );
  }

  // The book's own details, editable in place. Every change goes through
  // the same route an entry edit takes: one undo step, the whole book
  // recomputed, every check run again. Changing the year end resolves the
  // tax year afresh, so the rates the checks use follow the book.
  function renderBusinessDetails(snap, state, helpers) {
    var bd = snap.businessDetails;
    var entity = snap.book.entityInformation || {};
    var entityFields = helpers
      .sectionRows(BUSINESS_DETAILS_SECTION)
      .filter(function (row) {
        return row.path.indexOf(ENTITY_PATH_PREFIX) === 0;
      })
      .map(function (row) {
        var bookField = row.path.slice(ENTITY_PATH_PREFIX.length);
        return helpers.field(row.label, bookField, entity[bookField] || "", { rKeyAttr: helpers.rkFor(row.sheet, row.cell) });
      })
      .join("");
    return (
      "<h2>Business details</h2>" +
      '<div class="panel-card panel-form-width">' +
      entityFields +
      helpers.field("Period start", "periodCoveredStart", bd.periodCoveredStart, { type: "date", periodEdge: "start" }) +
      helpers.field("Year end", "periodCoveredEnd", bd.periodCoveredEnd, {
        type: "date",
        periodEdge: "end",
        hint: "Changing this loads that year's tax rates and runs every check again.",
      }) +
      helpers.readOnlyField("Basis of accounting", helpers.basisOfAccountingText(bd.basisOfAccounting), {
        hint: helpers.basisOfAccountingHint(bd.basisOfAccounting),
      }) +
      helpers.readOnlyField("VAT registered", bd.vatRegistered ? "Yes" : "No") +
      "</div>"
    );
  }

  function bindBusinessDetails(root, state, helpers) {
    helpers.bindBookFields(root);
  }

  function renderAdmin(snap, state, helpers) {
    var a = snap.admin;
    var rows = a.rates.map(function (r) {
      var text =
        r.format === "rate"
          ? helpers.fmtRate(r.value)
          : r.format === "pence"
            ? helpers.fmtPence(r.value)
            : r.format === "weekly"
              ? helpers.fmtMoney(r.value) + " a week"
              : r.format === "number"
                ? r.value.toLocaleString("en-GB", { signDisplay: "negative" })
                : helpers.fmtMoney(r.value);
      return { label: r.label, ref: r.sheet + "!" + r.cell, text: text, rKeyAttr: helpers.rkFor(r.sheet, r.cell) };
    });
    return (
      "<h2>Admin</h2>" +
      '<p class="view-lede rate-provenance">Rates for the ' +
      helpers.esc(a.year) +
      " tax year, read-only.</p>" +
      '<div class="panel-card">' +
      helpers.kvRows(rows) +
      "</div>"
    );
  }

  // ============================== new book and upload ==============================

  function buildNewBook(values, ctx) {
    return ctx.engine.buildNewBook({
      product: "bst",
      businessName: values.businessName,
      yearEnd: values.yearEnd,
      property: global.DiyaGlEntryForms.propertyOf(values),
    });
  }

  // Basic Sole Trader is one workbook, so the set an upload opens holds one
  // workbook, whatever name it arrived under.
  function theWorkbook(set) {
    return set.names()[0];
  }

  // A book built from the same cells CELL_MAP names: the entity fields, the
  // two entered ledger cells (everything else on that sheet is the
  // template's own formula) and the stock figures the exporter reads.
  async function bookFromWorkbook(set, lines, ctx) {
    var file = theWorkbook(set);
    var entity = { "diya-gl:product": SCHEMA_NAME, "diya-gl:vatRegistered": false };
    var openingBalances = {};
    var rows = ctx.productMod.CELL_MAP;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var path = row[3];
      if (row[4] === BUSINESS_DETAILS_SECTION && path.indexOf(ENTITY_PATH_PREFIX) === 0) {
        var text = await set.readCell(file, row[0], row[1]);
        if (text !== undefined && text !== "") entity[path.slice(ENTITY_PATH_PREFIX.length)] = String(text);
      } else if (path.indexOf(OPENING_BALANCES_PATH_PREFIX) === 0) {
        var balance = await set.readCell(file, row[0], row[1]);
        if (typeof balance === "number") openingBalances[path.slice(OPENING_BALANCES_PATH_PREFIX.length)] = balance;
      }
    }
    var stockCells = ctx.engine.STOCK_CELLS.bst;
    var openingStock = await set.readCell(file, stockCells.sheet, stockCells.openingValue);
    var closingStock = await set.readCell(file, stockCells.sheet, stockCells.closingValue);

    var book = {
      documentInfo: {
        entriesType: "journal",
        language: "en",
        periodCoveredStart: ctx.period.start,
        periodCoveredEnd: ctx.period.end,
        defaultCurrency: "GBP",
        entriesComment: "Uploaded from " + ctx.fileName,
      },
      entityInformation: entity,
      accounts: ctx.accounts,
    };
    if (typeof openingStock === "number" || typeof closingStock === "number") {
      book.stock = { openingValue: openingStock || 0, closingValue: closingStock || 0 };
    }
    if (Object.keys(openingBalances).length > 0) book.openingBalances = openingBalances;
    return book;
  }

  global.DiyaGlProducts.bst = {
    id: "bst",
    schemaName: SCHEMA_NAME,
    title: "Basic Sole Trader",
    page: "bst.html",
    stylesheet: "bst.css",
    multiFile: false,
    submitActivities: ["itsa-quarterly", "itsa-annual", "uk-property", "foreign-property"],
    views: [
      { id: "year", label: "Months and entries", sheets: "SalesApr–Mar, PurchasesApr–Mar", shared: "year" },
      { id: "profit-loss", label: "P&L", sheets: plSheetOf, render: renderProfitLoss },
      { id: "stock", label: "Stock", sheets: "PurchasesStock", render: renderStock, bind: bindStock },
      { id: "debtors-creditors", label: "Debtors and creditors", sheets: "Debtors & Creditors", render: renderDebtorsCreditors },
      { id: "fixed-assets", label: "Fixed assets", sheets: "Fixed Assets", render: renderFixedAssets },
      {
        id: "income-tax",
        label: "Income Tax",
        sheets: "Income Tax",
        files: ["itsa-quarterly", "itsa-annual"],
        render: function (snap, state, helpers) {
          return "<h2>Income Tax</h2>" + renderIncomeTaxForm(snap, state, helpers) + renderProfitBridge(snap, state, helpers);
        },
      },
      {
        id: "sa103s",
        label: "SA103S",
        sheets: "SE Short",
        render: function (snap, state, helpers) {
          return "<h2>SA103S</h2>" + global.DiyaGlBstForms.renderSa103s(snap, state, helpers);
        },
      },
      {
        id: "business-details",
        label: "Business details",
        sheets: "Business Details",
        render: renderBusinessDetails,
        bind: bindBusinessDetails,
      },
      { id: "admin", label: "Admin", sheets: "Admin", render: renderAdmin },
    ],
    months: {
      journals: [
        { id: "sales", label: "Sales", add: { fields: [PAID_BY_FIELD] } },
        { id: "purchases", label: "Purchases", add: { fields: [PAID_BY_FIELD] }, asset: BOUGHT_ASSET_ASKS },
      ],
      categories: categories,
      classify: classify,
      derive: derive,
      deriveOutside: derive,
      closeYear: closeYear,
    },
    wholePounds: WHOLE_POUNDS,
    yearTable: {
      adjustments: BST_YEAR_ADJUSTMENTS,
      defaultColumns: ["sales", "totalExpenses", "netProfit"],
      alwaysHidden: ["costOfSales", "directCosts", "grossProfit"],
      composite: [{ key: "costOfSalesComposite", label: "Cost of sales", from: ["costOfSales", "directCosts"] }],
      monthlyCell: monthlyCell,
      summary: [
        ["Sales turnover", "sales", true],
        ["Gross profit", "grossProfit"],
        ["Total expenses", "totalExpenses"],
        ["Net profit", "netProfit"],
      ],
      sticky: [
        ["Sales turnover", "sales"],
        ["Net profit", "netProfit"],
      ],
      card: {
        headline: "netProfit",
        figures: [
          ["Sales", "sales", true],
          ["Total expenses", "totalExpenses"],
        ],
      },
    },
    snapshot: snapshot,
    newBook: {
      fields: [
        { id: "new-book-name", name: "businessName", label: "Business name", type: "text", required: "Enter a business name." },
        { id: "new-book-year-end", name: "yearEnd", label: "Year end (5 April)", type: "date", required: "Enter a real year-end date." },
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
        return engine.validateAnchors(set, engine.BST_ANCHORS, "Basic Sole Trader");
      },
      extract: function (engine, set) {
        return engine.extractLines(set, "bst", engine.bstExtractionMap());
      },
      bookFromWorkbook: bookFromWorkbook,
    },
    bookFields: { documentInfo: ["periodCoveredStart", "periodCoveredEnd"] },
    drift: { units: { money: 1, rate: 1, count: 1 }, excludedSections: DRIFT_EXCLUDED_SECTIONS },
  };
})(typeof window !== "undefined" ? window : globalThis);
