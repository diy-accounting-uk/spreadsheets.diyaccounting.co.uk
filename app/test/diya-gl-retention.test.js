// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-retention.test.js — how long a book is kept, by record kind, and
// the warning before an early deletion. Precision Code Ltd's year to 31 March
// 2026: a VAT-registered, CIS-registered company with employees, and the
// same business as a sole trader's book.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { setKeepUntil } from "../lib/diya-gl-edits.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { retention, deletionWarning } from "../lib/diya-gl-retention.js";
import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const load = (subset) => {
  const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", subset));
  return migrateToV5(example.book, example.lines);
};
// The company's book without the van it bought in the year, so each case
// below states the assets bought in it for itself.
const ltd = (({ book, lines }) => ({ book: { ...book, fixedAssets: book.fixedAssets.filter((asset) => !asset.acquiredDate) }, lines }))(
  load("full"),
);
const bst = load("bst");
const kindOf = (kept, kind) => kept.kinds.find((entry) => entry.kind === kind);
const GRANT = { date: "2034-03-31", reason: "Grant conditions: records kept 8 years after the project ends" };
// The sole trader's book with the allowances on its three purchases claimed
// in full in the year, so no claim runs on past its period.
const bstClaimed = { ...bst.book, fixedAssets: bst.book.fixedAssets.map((asset) => ({ ...asset, taxWrittenDownValue: 0 })) };
// A later year's book of the same business: its period end and its register.
const yearTo = (book, periodCoveredEnd, fixedAssets) => ({
  ...book,
  documentInfo: { ...book.documentInfo, periodCoveredStart: `${Number(periodCoveredEnd.slice(0, 4)) - 1}-04-01`, periodCoveredEnd },
  fixedAssets,
});

describe("a company's book", () => {
  const kept = retention(ltd.book);

  it("is kept 6 years after the period end, the latest of the kinds it holds", () => {
    expect(kept.keepUntil).toBe("2032-03-31");
    expect(kindOf(kept, "sales-and-purchases")).toMatchObject({ inBook: true, keepUntil: "2032-03-31" });
    expect(kindOf(kept, "vat-account")).toMatchObject({ inBook: true, keepUntil: "2032-03-31" });
  });

  it("keeps payroll and CIS records 3 years after the tax year the period ends in", () => {
    expect(kindOf(kept, "payroll").keepUntil).toBe("2029-04-05");
    expect(kindOf(kept, "cis").keepUntil).toBe("2029-04-05");
  });

  it("lists minutes as kept 10 years beside the book, outside the book's own day", () => {
    expect(kindOf(kept, "minutes")).toMatchObject({ inBook: false, keepUntil: "2036-03-31" });
  });

  it("keeps the registers for as long as the company exists", () => {
    expect(kindOf(kept, "statutory-registers").keepUntil).toBeNull();
    expect(kept.whileCompanyExists).toBe(true);
  });

  it("cites a source for every record kind", () => {
    for (const entry of kept.kinds) expect(entry.source).toMatch(/\S/);
  });
});

describe("a sole trader's book", () => {
  const kept = retention(bst.book);

  it("is kept 5 years after the 31 January filing deadline for the tax year the period ends in", () => {
    expect(kept.keepUntil).toBe("2032-01-31");
    expect(kept.whileCompanyExists).toBe(false);
  });

  it("holds no company, payroll, CIS or VAT records when the book has none", () => {
    expect(kept.kinds.map((entry) => entry.kind)).toEqual([
      "sales-and-purchases",
      "bank-statements",
      "capital-allowance-assets",
      "private-use-workings",
      "cash-takings",
    ]);
  });

  it("is kept 6 years after the period end once VAT registered, the later of the two", () => {
    const book = { ...bst.book, entityInformation: { ...bst.book.entityInformation, "diya-gl:vatRegistered": true } };
    expect(retention(book).keepUntil).toBe("2032-03-31");
  });

  it("follows the tax year a period end on 5 April falls in", () => {
    const book = {
      ...bst.book,
      documentInfo: { ...bst.book.documentInfo, periodCoveredStart: "2025-04-06", periodCoveredEnd: "2026-04-05" },
    };
    expect(retention(book).keepUntil).toBe("2032-01-31");
    const later = {
      ...bst.book,
      documentInfo: { ...bst.book.documentInfo, periodCoveredStart: "2025-04-07", periodCoveredEnd: "2026-04-06" },
    };
    expect(retention(later).keepUntil).toBe("2033-01-31");
  });
});

describe("a stated keep-until day", () => {
  it("lengthens the book's day and names its reason in the warning", () => {
    const book = setKeepUntil(ltd.book, ltd.lines, { keepUntil: GRANT });
    expect(retention(book)).toMatchObject({ keepUntil: "2034-03-31", lawKeepUntil: "2032-03-31", stated: GRANT });
    expect(deletionWarning(book, { today: "2033-06-01" }).message).toMatch(/^Keep this book until 31 March 2034 \(Grant conditions/);
  });

  it("is refused on or before the law's day, by the edit and by the validator", () => {
    const short = { date: "2032-03-31", reason: "Shorter" };
    expect(() => setKeepUntil(ltd.book, ltd.lines, { keepUntil: short })).toThrow(/2032-03-31 is not after 2032-03-31/);
    expect(validateBook({ ...ltd.book, "diya-gl:keepUntil": short }).errors).toEqual([
      "diya-gl:keepUntil: 2032-03-31 is not after 2032-03-31, the day the law asks the book to be kept until",
    ]);
  });

  it("needs a reason and goes back to the law's day when cleared", () => {
    expect(() => setKeepUntil(ltd.book, ltd.lines, { keepUntil: { date: "2034-03-31", reason: " " } })).toThrow(/needs the reason/);
    const book = setKeepUntil(ltd.book, ltd.lines, { keepUntil: GRANT });
    expect(setKeepUntil(book, ltd.lines, { keepUntil: null })["diya-gl:keepUntil"]).toBeUndefined();
  });

  it("stays with its own year when the book rolls forward", () => {
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    const rolled = rollForward(setKeepUntil(ltd.book, ltd.lines, { keepUntil: GRANT }), ltd.lines, rateData);
    expect(rolled.book["diya-gl:keepUntil"]).toBeUndefined();
  });
});

describe("the warning before a book is deleted", () => {
  it("names the day and its source while the book is still to be kept, the day itself included", () => {
    expect(deletionWarning(bstClaimed, { today: "2032-01-31" })).toEqual({
      early: true,
      keepUntil: "2032-01-31",
      message:
        "Keep this book until 31 January 2032 (HMRC: Self Assessment records, 5 years after the 31 January filing deadline). Deleting it now deletes records you must keep.",
    });
  });

  it("is null for a sole trader's book once its day has passed", () => {
    expect(deletionWarning(bstClaimed, { today: "2032-02-01" })).toBeNull();
  });

  it("asks a company to keep a copy of its registers even after its day", () => {
    expect(deletionWarning(ltd.book, { today: "2032-04-01" })).toEqual({
      early: false,
      keepUntil: "2032-03-31",
      message:
        "The registers of members, directors and charges in this book are kept for as long as the company exists (Companies Act 2006), so keep a copy of them.",
    });
  });
});

describe("a book that holds the purchase of an asset", () => {
  const van = { assetID: "LTD-FA-9", class: "motorVehicles", description: "Van", cost: 24000, acquiredDate: "2025-06-01" };
  const company = { ...ltd.book, fixedAssets: [...ltd.book.fixedAssets, van] };
  const assetKind = (kept) => kindOf(kept, "capital-allowance-assets");

  it("is kept with no day to delete it on while the asset is held and claimed", () => {
    const kept = retention(company);
    expect(kept.whileClaimed).toEqual(["LTD-FA-9"]);
    expect(assetKind(kept)).toMatchObject({
      keepUntil: null,
      assets: [{ assetID: "LTD-FA-9", description: "Van", acquiredDate: "2025-06-01", claimEnds: null, keepUntil: null }],
    });
    const still = retention(company, { laterBooks: [yearTo(ltd.book, "2027-03-31", [{ ...van, taxWrittenDownValue: 18000 }])] });
    expect(still.whileClaimed).toEqual(["LTD-FA-9"]);
  });

  it("warns before deletion however long after the period end while the claim runs", () => {
    expect(deletionWarning(company, { today: "2040-01-01" })).toEqual({
      early: true,
      keepUntil: "2032-03-31",
      message:
        "Keep this book while capital allowances are claimed on LTD-FA-9, bought in it, and for the business records period after the claim ends (HMRC: company records, 6 years from the end of the accounting period; VAT Regulations 1995 regulation 31, 6 years, counted from the end of the period in which the allowances stop being claimed). Deleting it now deletes records you must keep. The registers of members, directors and charges in this book are kept for as long as the company exists (Companies Act 2006), so keep a copy of them.",
    });
  });

  it("keeps a company's book 6 years from the end of the period the asset is disposed of in", () => {
    const laterBooks = [
      yearTo(ltd.book, "2028-03-31", [{ ...van, taxWrittenDownValue: 13500, disposedDate: "2028-01-10", disposalProceeds: 9000 }]),
      yearTo(ltd.book, "2027-03-31", [{ ...van, taxWrittenDownValue: 18000 }]),
    ];
    const kept = retention(company, { laterBooks });
    expect(kept.whileClaimed).toEqual([]);
    expect(assetKind(kept)).toMatchObject({ keepUntil: "2034-03-31", assets: [{ claimEnds: "2028-03-31", keepUntil: "2034-03-31" }] });
    expect(kept.keepUntil).toBe("2034-03-31");
    expect(deletionWarning(company, { today: "2034-03-31", laterBooks }).early).toBe(true);
    expect(deletionWarning(company, { today: "2034-04-01", laterBooks }).early).toBe(false);
  });

  it("ends the claim at the last period end before the pool is written off or the asset leaves the register", () => {
    const writtenOff = [
      yearTo(ltd.book, "2027-03-31", [{ ...van, taxWrittenDownValue: 18000 }]),
      yearTo(ltd.book, "2028-03-31", [{ ...van, taxWrittenDownValue: 0 }]),
    ];
    expect(assetKind(retention(company, { laterBooks: writtenOff })).assets[0].claimEnds).toBe("2027-03-31");
    const gone = [yearTo(ltd.book, "2027-03-31", [])];
    expect(assetKind(retention(company, { laterBooks: gone })).assets[0].claimEnds).toBe("2026-03-31");
  });

  it("keeps a sole trader's book 5 years after the filing deadline for the tax year the claim ends in", () => {
    const laptop = bst.book.fixedAssets[0];
    const laterBooks = [yearTo(bstClaimed, "2027-03-31", [{ ...laptop, taxWrittenDownValue: 1000 }]), yearTo(bstClaimed, "2028-03-31", [])];
    const book = { ...bstClaimed, fixedAssets: [{ ...laptop }, ...bstClaimed.fixedAssets.slice(1)] };
    const kept = retention(book, { laterBooks });
    expect(assetKind(kept).assets.map(({ assetID, claimEnds, keepUntil }) => [assetID, claimEnds, keepUntil])).toEqual([
      ["BST-FA-1", "2027-03-31", "2033-01-31"],
      ["BST-FA-2", "2026-03-31", "2032-01-31"],
      ["LTD-FA-4", "2026-03-31", "2032-01-31"],
    ]);
    expect(kept.keepUntil).toBe("2033-01-31");
  });

  it("leaves the day alone for an asset brought into the year, a disposal in the year and a lease with no allowances", () => {
    expect(retention(ltd.book).whileClaimed).toEqual([]);
    expect(assetKind(retention(ltd.book)).assets).toBeUndefined();
    const disposed = { ...company, fixedAssets: [{ ...van, disposedDate: "2026-02-01" }] };
    expect(retention(disposed)).toMatchObject({ keepUntil: "2032-03-31", whileClaimed: [] });
    const leased = { ...company, fixedAssets: [{ ...van, leaseID: "LEASE-1" }] };
    expect(retention(leased).whileClaimed).toEqual([]);
  });
});

describe("the book tool", () => {
  it("answers the retention with the book's profile", async () => {
    const profile = await TOOLS.book.handler(createSession(), { book: ltd.book, lines: ltd.lines });
    expect(profile.retention).toEqual(retention(ltd.book));
  });
});
