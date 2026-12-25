// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// loss-year.test.js — a first year whose costs are more than its sales, for
// each product: one sale, a year's rent, office or fuel costs, and one asset.
// HMRC's working sheets (SA103F Notes 2026, page SEFN 12; SA103S Notes 2026,
// boxes 28 to 32) start from a net loss as a negative figure: the result goes
// in the loss box, the profit box is nil, and a loss brought forward goes up
// to the year's profit and no further. The page and the recalculated workbook
// say so, and every check passes on both.
//
// Requires: LibreOffice installed (https://www.libreoffice.org/download/)

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";
import { buildSheetMap, hasLibreOffice } from "../lib/spreadsheet-runner.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { differences, failing, pageOf, workbookOf } from "./helpers/recalculated-book.js";

const describeCalc = hasLibreOffice() ? describe : describe.skip;
const HERE = dirname(fileURLToPath(import.meta.url));
const bookOf = (product) => loadDiyaGlData(resolve(HERE, "fixtures", "loss-year", product));

// Each product's return on its loss book, box by box.
const RETURNS = {
  // Sales 3,000 less rent 6,500 and office costs 1,250; the computer claims 1,000.
  bst: {
    "SE Short": { D71: 0, O71: 4750, D80: 1000, D99: 0, O94: 0, D106: 0, O106: 5750 },
    "Income Tax": { E5: 0, E6: 0, E11: 0, E18: 0 },
  },
  // The page rounds each cost up; the car claims 18% of 8,000.
  taxi: {
    "SE Short": { D71: 0, O71: 4751, O80: 1440, D99: 0, O94: 0, D106: 0, O106: 6191 },
    "Draft Tax calculation": { E5: 0, E6: 0, E11: 0, E17: 0 },
  },
  // Depreciation of 100 is in the net loss (box 48) and comes back in box 46.
  se: {
    "SE Full": { D129: 0, O129: 4850.4, O122: 100, O154: 1000, O174: 0, O179: 5750.4, O194: 0, O199: 0, O210: 0, D219: 5750.4 },
    "SE Short": { D71: 0, O71: 4750.4, D106: 0, O106: 5750.4 },
    "Income Tax": { E5: 0, E6: 0, E18: 0 },
  },
  ltd: { CorporationTax: { K12: -4750.4, K20: 1000, K22: -5750.4, K35: 0, K39: 0 } },
};

describe.each(Object.entries(RETURNS))("%s on the page", (product, boxes) => {
  it("puts the loss in the loss box, leaves the profit at nil, and passes every check", async () => {
    const { inputs, cells } = await pageOf(bookOf(product));
    for (const [sheet, expected] of Object.entries(boxes)) {
      for (const [cell, value] of Object.entries(expected))
        expect(Number(cells[sheet][cell]) || 0, `${sheet}!${cell}`).toBeCloseTo(value, 2);
    }
    expect(failing(cells, inputs)).toEqual([]);
  });
});

describeCalc.each(Object.entries(RETURNS))("%s in the workbook", (product, boxes) => {
  it("shows the page's figures, and passes every check", async () => {
    const { inputs, cells } = await pageOf(bookOf(product));
    const workbook = await workbookOf(inputs);
    for (const [sheet, expected] of Object.entries(boxes)) {
      for (const [cell, value] of Object.entries(expected)) expect(workbook[sheet][cell] || 0, `${sheet}!${cell}`).toBeCloseTo(value, 2);
    }
    expect(differences(cells, workbook)).toEqual([]);
    expect(failing(workbook, inputs)).toEqual([]);
  }, 600_000);
});

describe("the checks on a loss", () => {
  const broken = async (product, sheet, cell, by) => {
    const { inputs, cells } = await pageOf(bookOf(product));
    cells[sheet][cell] = (Number(cells[sheet][cell]) || 0) + by;
    return failing(cells, inputs);
  };
  const BRIDGE = "Accounting profit to tax profit bridge closes to zero";

  it("fail on a loss box that is wrong", async () => {
    expect(await broken("bst", "SE Short", "O106", 500)).toEqual([BRIDGE]);
    expect(await broken("taxi", "SE Short", "O106", 500)).toEqual([BRIDGE]);
    expect(await broken("bst", "SE Short", "O71", 500)).toContain("SA103S: Net profit close to P&L Net");
    expect(await broken("taxi", "SE Short", "O71", 500)).toContain(
      "SA103S: Net profit (pre-capital-allowance) = P&L Net + Capital Allowances",
    );
  });

  it("fail on a box 65 that leaves the net loss out", async () => {
    const names = await broken("se", "SE Full", "O179", -4850.4);
    expect(names).toContain("SA103F box 65 net business loss for tax purposes (O179) = box 48 or box 47, plus box 63, less box 61");
  });

  it("fail on a box 77 that takes box 71 off the loss", async () => {
    const { inputs, cells } = await pageOf(yearWith({ adjustments: box71 }));
    Object.assign(cells["SE Full"], { O194: 0, D219: 3750.4 });
    const names = failing(cells, inputs);
    expect(names).toContain("SA103F box 73 adjusted profit (O194) = box 64 less box 65 plus box 68, floored at nil, plus box 71");
    expect(names).toContain("SA103F box 77 adjusted loss (D219) = box 65 less boxes 64 and 68, floored at nil");
    expect(names).toContain(BRIDGE);
  });

  it("fail on a personal allowance shown with no profit to set it against", async () => {
    expect(await broken("bst", "Income Tax", "E6", 12570)).toEqual(["Tax: Personal allowance after taper"]);
    expect(await broken("taxi", "Draft Tax calculation", "E6", 12570)).toEqual(["Tax: Personal allowance after taper"]);
  });
});

// The Self Employed book with a grant (box 75), 500 of income in box 62 and
// 9,000 of losses from earlier years, beside a sale that makes a loss, a
// profit smaller than those losses, or one larger.
function withLossesBroughtForward(sale) {
  const { book, lines } = bookOf("se");
  const [sold] = lines;
  const grant = {
    ...sold,
    entryNumber: "TXN-0005",
    accountMainID: "investment-grants-received",
    amount: 2000,
    documentReference: "GRANT-1",
  };
  book.tax.selfEmployment = {
    ...book.tax.selfEmployment,
    lossesBroughtForward: 9000,
    adjustments: { includedNonTaxableProfits: 500 },
  };
  return { book, lines: [{ ...sold, amount: sale }, ...lines.slice(1), grant] };
}

describeCalc("Self Employed losses brought forward", () => {
  let savedTo;
  beforeAll(() => {
    savedTo = mkdtempSync(join(tmpdir(), "loss-year-"));
  });
  afterAll(() => rmSync(savedTo, { recursive: true, force: true }));

  // Costs are 7,750.40, the computer claims 1,000, and box 62 takes 500 off.
  it.each([
    [
      "none against a loss, nor against a grant",
      3000,
      { O174: 0, O179: 6250.4, O194: 0, O199: 0, O204: 2000, O210: 2000, D219: 6250.4, O224: 15250.4 },
    ],
    ["up to a profit smaller than they are", 13250.4, { O174: 4000, O179: 0, O194: 4000, O199: 4000, O204: 2000, O210: 2000, O224: 5000 }],
    ["in full against a larger profit", 29250.4, { O174: 20000, O179: 0, O194: 20000, O199: 9000, O204: 2000, O210: 13000, O224: 0 }],
  ])(
    "are used %s",
    async (what, sale, boxes) => {
      const { inputs, cells } = await pageOf(withLossesBroughtForward(sale));
      const workbook = await workbookOf(inputs, join(savedTo, String(sale)));
      for (const [cell, value] of Object.entries(boxes)) {
        expect(Number(cells["SE Full"][cell]) || 0, `page ${cell}`).toBeCloseTo(value, 2);
        expect(workbook["SE Full"][cell] || 0, `workbook ${cell}`).toBeCloseTo(value, 2);
      }
      expect(differences(cells, workbook)).toEqual([]);
      expect(failing(workbook, inputs)).toEqual([]);
      expect(failing(cells, inputs)).toEqual([]);
    },
    600_000,
  );
});

// The Self Employed book with what a year can add on SE Full alone. The whole
// loss goes in box 77 (D219), and an adjustment in box 71 (D210) is a taxable
// profit of its own in box 73 (O194) that losses brought forward can meet
// (SA103F Notes 2026, page SEFN 13). A year to 5 July 2026 has 91 of its 365
// days in the tax year and takes 274 from the period that follows (box 68).
function yearWith({ sale = 3000, losses, allowances, adjustments, followingPeriodProfit }) {
  const { book, lines } = loadDiyaGlData(
    resolve(HERE, "fixtures", "loss-year", "se"),
    ...(followingPeriodProfit === undefined ? [] : ["+P3M"]),
  );
  const stated = {
    ...(losses && { lossesBroughtForward: losses }),
    ...(allowances && { allowances }),
    ...(adjustments && { adjustments }),
    ...(followingPeriodProfit !== undefined && { basisPeriod: { followingPeriodProfit } }),
  };
  if (Object.keys(stated).length > 0) book.tax.selfEmployment = stated;
  return { book, lines: [{ ...lines[0], amount: sale }, ...lines.slice(1)] };
}
const PROFIT = 13250.4;
const box71 = { accountingAdjustment: 2000 };
const box62 = { includedNonTaxableProfits: 500 };
const YEARS = [
  ["a loss with box 71", { adjustments: box71 }, { O179: 5750.4, O194: 2000, O199: 0, O210: 2000, D219: 5750.4, O224: 5750.4 }],
  [
    "a loss with box 71 and losses brought forward",
    { adjustments: box71, losses: 9000 },
    { O179: 5750.4, O194: 2000, O199: 2000, O210: 0, D219: 5750.4, O224: 12750.4 },
  ],
  [
    "a profit with box 71 and losses brought forward",
    { sale: PROFIT, adjustments: box71, losses: 9000 },
    { O174: 4500, O194: 6500, O199: 6500, O210: 0, D219: 0, O224: 2500 },
  ],
  [
    "a profit with box 62 and losses brought forward",
    { sale: PROFIT, adjustments: box62, losses: 1000 },
    { O174: 4000, O194: 4000, O199: 1000, O210: 3000, D219: 0, O224: 0 },
  ],
  [
    "a loss before a period with a profit",
    { followingPeriodProfit: 36500 },
    { O179: 5750.4, O194: 25966.34, O199: 0, O210: 25966.34, D219: 0, O224: 0 },
  ],
  ["a loss before a period with none", { followingPeriodProfit: 0 }, { O179: 5750.4, O194: 0, O210: 0, D219: 1433.66, O224: 1433.66 }],
  [
    "a loss before a period with a profit, and losses brought forward",
    { followingPeriodProfit: 36500, losses: 9000 },
    { O179: 5750.4, O194: 25966.34, O199: 9000, O210: 16966.34, D219: 0, O224: 0 },
  ],
  [
    "a profit before a period with a loss",
    { sale: PROFIT, followingPeriodProfit: -6000 },
    { O174: 4500, O194: 0, O210: 0, D219: 3382.19, O224: 3382.19 },
  ],
];

describeCalc("the Self Employed working sheet for boxes 73 to 80", () => {
  it.each(YEARS)(
    "gives HMRC's figures for %s",
    async (what, year, boxes) => {
      const { inputs, cells } = await pageOf(yearWith(year));
      const workbook = await workbookOf(inputs);
      for (const [cell, value] of Object.entries(boxes)) {
        expect(Number(cells["SE Full"][cell]) || 0, `page ${cell}`).toBeCloseTo(value, 2);
        expect(workbook["SE Full"][cell] || 0, `workbook ${cell}`).toBeCloseTo(value, 2);
      }
      expect(differences(cells, workbook)).toEqual([]);
      expect(failing(workbook, inputs)).toEqual([]);
      expect(failing(cells, inputs)).toEqual([]);
    },
    600_000,
  );
});

describeCalc("the Self Employed losses brought forward cell, emptied", () => {
  it("relieves none of the profit", async () => {
    const { inputs } = await pageOf(yearWith({ sale: PROFIT }));
    const workbook = await workbookOf(inputs, undefined, async (files) => {
      const zip = await JSZip.loadAsync(files["Financialaccounts.xlsx"]);
      const part = (await buildSheetMap(zip)).get("Business Details");
      const xml = await zip.file(part).async("string");
      const emptied = xml.replace(/(<c r="D50"[^>]*)><v>0<\/v><\/c>/, "$1/>");
      expect(emptied).not.toBe(xml);
      zip.file(part, emptied);
      files["Financialaccounts.xlsx"] = await zip.generateAsync({ type: "nodebuffer" });
    });
    expect(workbook["SE Full"]).toMatchObject({ O194: 4500, O199: 0, O210: 4500, O224: 0 });
    expect(failing(workbook, inputs)).toEqual([]);
  }, 600_000);
});

// Box 80 of the full return is the loss that the next year starts with. The
// first two books state no [tax.selfEmployment] table.
const building = {
  qualifyingDate: "2024-05-01",
  qualifyingAmountExpenditure: 60000,
  building: { name: "Store", number: "4", postcode: "LS1 4AP" },
};
describe("the loss a Self Employed year carries into the next", () => {
  it.each([
    ["the whole loss of a first year", {}, 5750.4],
    ["a loss that the allowances make of a profit", { sale: 8500 }, 250.4],
    ["a loss and the losses from earlier years", { losses: 9000 }, 14750.4],
    ["what a profit leaves of them", { sale: PROFIT, losses: 9000 }, 4500],
    ["nothing after a profit that uses them all", { sale: PROFIT, adjustments: box62, losses: 1000 }, undefined],
    ["the income that box 62 takes out", { adjustments: box62 }, 6250.4],
    ["the whole loss beside box 71", { adjustments: box71 }, 5750.4],
    ["what box 71 leaves of earlier losses", { adjustments: box71, losses: 9000 }, 12750.4],
    ["what a profit and box 71 leave", { sale: PROFIT, adjustments: box71, losses: 9000 }, 2500],
    ["nothing after box 68 uses the loss", { followingPeriodProfit: 36500 }, undefined],
    ["what box 68 leaves of the loss", { followingPeriodProfit: 0 }, 1433.66],
    ["nothing after box 68 uses earlier losses too", { followingPeriodProfit: 36500, losses: 9000 }, undefined],
    ["the loss that box 68 makes of a profit", { sale: PROFIT, followingPeriodProfit: -6000 }, 3382.19],
    ["a buildings allowance", { allowances: { structuredBuildingAllowance: [building] } }, 7550.4],
    ["a zero-emission car's allowance", { allowances: { zeroEmissionsCarAllowance: 2500 } }, 8250.4],
  ])("is %s", (what, year, carried) => {
    const { book, lines } = yearWith(year);
    const taxYear = year.followingPeriodProfit === undefined ? "2026-2027" : "2027-2028";
    const rates = parseTOML(readFileSync(resolve(HERE, "..", "data", `se-${taxYear}.toml`), "utf8"));
    const next = rollForward(book, lines, rates);
    expect(next.book.tax.selfEmployment?.lossesBroughtForward).toBe(carried);
  });
});

// The book has no field for a Company's earlier losses: a person types them on
// OpenAccounts!Q5. The Company Tax Return guide has box 160 (Z72) take only
// enough of them to cover the profit in box 155 (Z70).
describeCalc("a Company's losses brought forward on its CT600", () => {
  it.each([
    ["cover a smaller profit and no more", 13750.4, 9000, { Z70: 5000, Z72: 5000, AJ74: 0, AJ110: 0, Q206: 0 }],
    ["are used in full against a larger one", 13750.4, 3000, { Z70: 5000, Z72: 3000, AJ74: 2000, AJ110: 2000, Q206: 0 }],
    ["are nil when nothing is typed", 13750.4, undefined, { Z70: 5000, Z72: 0, AJ74: 5000, AJ110: 5000, Q206: 0 }],
    ["are left out beside a loss", 3000, 9000, { Z70: 0, Z72: 0, AJ74: 0, AJ110: 0, Q206: 5750.4 }],
  ])(
    "%s",
    async (what, sale, losses, boxes) => {
      const { book, lines } = bookOf("ltd");
      const { inputs } = await pageOf({ book, lines: [{ ...lines[0], amount: sale }, ...lines.slice(1)] });
      const hub = inputs.writes["Financialaccounts.xlsx"];
      if (losses !== undefined) hub.OpenAccounts = { ...hub.OpenAccounts, Q5: losses };
      const workbook = await workbookOf(inputs);
      for (const [cell, value] of Object.entries(boxes)) expect(Number(workbook.CT600[cell]) || 0, cell).toBeCloseTo(value, 2);
      expect(failing(workbook, inputs)).toEqual([]);
    },
    600_000,
  );
});
