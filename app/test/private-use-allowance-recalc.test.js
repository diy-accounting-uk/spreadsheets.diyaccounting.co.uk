// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// An asset a sole trader also uses privately claims the business share of its
// allowance, and the value carried forward falls by the whole allowance
// (CAA 2001 s.205 and s.207; HMRC's Capital Allowances Manual CA27005, whose
// example is a minibus bought for 50,000 with 20% private use: 40,000 claimed,
// nothing carried forward). Recalculated in LibreOffice on every kind of row of
// the three sole trader templates, and compared with the page's calculators.
//
// Requires: LibreOffice installed (brew install --cask libreoffice).

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import { bstAssetsWrittenDown } from "../lib/calculators/bst.js";
import { taxiAssetsWrittenDown } from "../lib/calculators/taxi.js";
import { seScheduleRegister } from "../lib/calculators/se.js";
import { assetCapitalAllowance } from "../lib/tax/capital-allowances.js";
import { hasLibreOffice, runSpreadsheet, toExcelSerial } from "../lib/spreadsheet-runner.js";

const APP = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const describeCalc = hasLibreOffice() ? describe : describe.skip;
const taxData = parseTOML(readFileSync(resolve(APP, "data", "se-2025-2026.toml"), "utf8"));
const WDA = 0.18;
const SPECIAL = 0.06;

// The columns of each sheet, the rows an asset owned before the year goes on,
// the rows one bought in the year goes on with the rate its block claims, and
// the row that claims at the special rate.
const SCHEDULES = {
  "Basic Sole Trader": {
    file: "bst/bst-excel.xlsx",
    sheet: "Fixed Assets",
    columns: {
      cost: "E",
      before: "I",
      share: "G",
      claimed: ["K", "L"],
      after: "M",
      soldOn: "O",
      soldFor: "P",
      allowance: "Q",
      charge: "R",
    },
    before: [14, 22, 30, 38, 44, 50, 54],
    bought: { 67: 1, 75: 1, 83: 1, 91: WDA, 97: WDA, 103: 1, 107: 1 },
  },
  "Taxi Driver": {
    file: "taxi/taxi-excel.xlsx",
    sheet: "Fixed Assets",
    columns: {
      cost: "D",
      before: "H",
      share: "F",
      claimed: ["I", "J"],
      after: "K",
      soldOn: "M",
      soldFor: "N",
      allowance: "P",
      charge: "Q",
    },
    before: [7, 14, 18, 26],
    bought: { 36: 1, 43: 1, 47: WDA, 55: WDA },
    special: { row: 19, marker: "R" },
  },
  "Self Employed": {
    file: "se/Fixedassets.xlsx",
    sheet: "Schedule",
    columns: {
      cost: "E",
      before: "O",
      share: "M",
      claimed: ["Q", "R", "AC"],
      after: "S",
      soldOn: "U",
      soldFor: "V",
      allowance: "Y",
      charge: "Z",
    },
    before: [14, 22, 30, 38, 44, 50, 54],
    bought: { 67: 1, 75: 1, 83: 1, 91: WDA, 97: WDA, 103: 1, 107: 1 },
    special: { row: 39, marker: "AB" },
  },
};

const num = (value) => (typeof value === "number" ? value : 0);

describeCalc.each(Object.entries(SCHEDULES))("private use on the %s fixed assets, recalculated by LibreOffice", (_name, schedule) => {
  const { file, sheet, columns, before, bought, special } = schedule;
  const allBefore = special ? [...before, special.row] : before;
  let template;

  async function recalculated({ share, sold }) {
    const writes = {};
    for (const row of allBefore) {
      writes[`${columns.cost}${row}`] = 9000;
      writes[`${columns.share}${row}`] = share;
      writes[`${columns.before}${row}`] = 5000;
      if (special?.row === row) writes[`${special.marker}${row}`] = "S";
    }
    for (const row of Object.keys(bought)) {
      writes[`${columns.cost}${row}`] = 50000;
      writes[`${columns.share}${row}`] = share;
    }
    if (sold) {
      for (const row of [...allBefore, ...Object.keys(bought)]) {
        writes[`${columns.soldOn}${row}`] = toExcelSerial(2025, 9, 1);
        writes[`${columns.soldFor}${row}`] = 1000;
      }
    }
    const shown = [...columns.claimed, columns.after, columns.allowance, columns.charge];
    const cells = [...allBefore, ...Object.keys(bought)].flatMap((row) => shown.map((column) => `${column}${row}`));
    const results = (await runSpreadsheet(template, { [sheet]: writes }, { [sheet]: cells }))[sheet];
    return (row) => ({
      claimed: columns.claimed.reduce((total, column) => total + num(results[`${column}${row}`]), 0),
      after: num(results[`${columns.after}${row}`]),
      balancing: num(results[`${columns.allowance}${row}`]) - num(results[`${columns.charge}${row}`]),
    });
  }

  let shared;
  let unshared;
  let sold;
  beforeAll(async () => {
    template = readFileSync(resolve(APP, "templates", file));
    shared = await recalculated({ share: 0.2 });
    unshared = await recalculated({ share: 0 });
    sold = await recalculated({ share: 0.2, sold: true });
  }, 600000);

  it("claims the business share, and carries forward the value less the whole allowance", () => {
    for (const row of allBefore) {
      const whole = 5000 * (special?.row === row ? SPECIAL : WDA);
      expect(shared(row).claimed, `row ${row} claimed`).toBeCloseTo(whole * 0.8, 6);
      expect(shared(row).after, `row ${row} carried forward`).toBeCloseTo(5000 - whole, 6);
    }
    for (const [row, rate] of Object.entries(bought)) {
      expect(shared(row).claimed, `row ${row} claimed`).toBeCloseTo(50000 * rate * 0.8, 6);
      expect(shared(row).after, `row ${row} carried forward`).toBeCloseTo(50000 - 50000 * rate, 6);
    }
  });

  it("claims the whole allowance with no private use", () => {
    for (const row of allBefore) {
      const whole = 5000 * (special?.row === row ? SPECIAL : WDA);
      expect(unshared(row).claimed, `row ${row} claimed`).toBeCloseTo(whole, 6);
      expect(unshared(row).after, `row ${row} carried forward`).toBeCloseTo(5000 - whole, 6);
    }
  });

  it("gives an asset sold in the year the business share of all it lost, whichever column claims it", () => {
    for (const row of allBefore) {
      expect(sold(row).claimed + sold(row).balancing, `row ${row}`).toBeCloseTo((5000 - 1000) * 0.8, 6);
    }
    for (const row of Object.keys(bought)) {
      expect(sold(row).claimed + sold(row).balancing, `row ${row}`).toBeCloseTo((50000 - 1000) * 0.8, 6);
    }
  });
});

describeCalc("the small pools write-off, recalculated by LibreOffice", () => {
  it.each([
    ["Basic Sole Trader", "bst/bst-excel.xlsx", { cost: "E", before: "I", share: "G" }, 44, 45],
    ["Taxi Driver", "taxi/taxi-excel.xlsx", { cost: "D", before: "H", share: "F" }, 18, 19],
  ])(
    "%s: leaves out the vehicle with private use, and still writes off the pool under 1,000",
    async (_name, file, columns, own, pooled) => {
      const template = readFileSync(resolve(APP, "templates", file));
      const d85 = async (assets) => {
        const writes = {};
        for (const [row, before, share] of assets) {
          writes[`${columns.cost}${row}`] = 9000;
          writes[`${columns.share}${row}`] = share;
          writes[`${columns.before}${row}`] = before;
        }
        return (await runSpreadsheet(template, { "Fixed Assets": writes }, { "SE Short": ["D85"] }))["SE Short"].D85;
      };
      expect(await d85([[own, 600, 0.5]])).toBeCloseTo(0, 6);
      expect(
        await d85([
          [own, 5000, 0.5],
          [pooled, 600, 0],
        ]),
      ).toBeCloseTo(600 * (1 - WDA), 6);
      expect(await d85([[pooled, 1200, 0]])).toBeCloseTo(0, 6);
    },
    600000,
  );
});

describe("private use in the page's calculators", () => {
  const addition = (kind) => ({ date: "2025-06-01", cost: 50000, private_use: 0.2, ...kind });

  it("carries forward the cost less the whole allowance", () => {
    const written = (list) => list.map(({ writtenDownValue }) => writtenDownValue);
    const bst = { fixed_asset_additions: [addition({ van: true }), addition({ car: true }), addition({})] };
    const taxi = { fixed_asset_additions: [addition({ van: true }), addition({ car: true })] };
    expect(written(bstAssetsWrittenDown(bst, taxData).additions)).toEqual([0, 41000, 0]);
    expect(written(taxiAssetsWrittenDown(taxi, taxData).additions)).toEqual([0, 41000]);
  });

  it("claims the business share on every class of a Self Employed asset, each a pool of its own", () => {
    const held = (category) => ({ category, cost: 9000, tax_wdv: 5000, private_use: 0.2 });
    const scenario = { opening_fixed_assets: ["plant", "fixtures", "computer", "motor"].map(held) };
    for (const { row } of seScheduleRegister(scenario, taxData)) {
      expect(row.R).toBeCloseTo(720, 6);
      expect(row.S).toBeCloseTo(4100, 6);
      expect(row.AG).toBeCloseTo(4100, 6);
      expect(row.AH).toBe(row.AI);
    }
  });

  it("the shared rule gives the example in HMRC's manual, and the whole claim without a share", () => {
    const rates = { investmentAllowancePercent: 100, writingDownPercent: 18 };
    const minibus = assetCapitalAllowance({ acquiredInYear: true, cost: 50000, privateUse: 0.2 }, rates);
    expect([minibus.investmentAllowance, minibus.poolCarriedForward]).toEqual([40000, 0]);
    const car = assetCapitalAllowance({ taxWrittenDownValue: 5000, cost: 9000, privateUse: 0.2 }, rates);
    expect([car.writingDownAllowance, car.poolCarriedForward]).toEqual([720, 4100]);
    expect(assetCapitalAllowance({ taxWrittenDownValue: 5000, cost: 9000 }, rates).poolCarriedForward).toBe(4100);
  });
});
