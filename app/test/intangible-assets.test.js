// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// intangible-assets.test.js — Precision Code Ltd capitalises the 3,000.00
// goodwill it bought on 1 July 2025 (purchase line TXN-0197) and
// holds a software licence brought forward at 1,200.00 cost less 600.00
// amortisation over three years. Each is amortised on a straight line from
// the month it is acquired, over its stated life or ten years, never below
// nil (FRS 105 13.15, FRS 102 18.20). The cost reaches TrialBalance row 4,
// the amortisation row 5, the charge row 85; the balance sheet line 8 and
// note 5 show them; the register rolls into the next year, survives the
// package round trip, and each check flips on one input.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData, diyaGlToScenario, extractTaxDataFromBook } from "../lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../lib/diya-gl-calculator.js";
import { calculateLtdTrialBalance, ltdIntangibleRows } from "../lib/calculators/ltd.js";
import { trialBalance } from "../lib/book-queries.js";
import { yearEndPostings } from "../lib/posting-rules.js";
import { runBookChecks } from "../lib/book-checks.js";
import { rollForward, rollForwardChecks } from "../lib/diya-gl-roll-forward.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { savePackageZip } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { PRODUCTS } from "../lib/products.js";
import { accountsFacts } from "../lib/accounts-facts.js";
import { createMethods } from "../lib/mcp/server.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));

const GOODWILL = {
  assetID: "IA-GW-1",
  description: "Goodwill of the J. Smith practice",
  kind: "goodwill",
  cost: 3000,
  acquiredDate: "2025-07-01",
};
const LICENCE = {
  assetID: "IA-SW-1",
  description: "Design software licence",
  kind: "other",
  cost: 1200,
  accumulatedAmortisation: 600,
  acquiredDate: "2023-04-01",
  usefulLifeYears: 3,
};
const GOODWILL_ENTRY = "TXN-0197";

function bookWith(assets = [GOODWILL, LICENCE]) {
  return { ...example.book, intangibleAssets: assets };
}

// The goodwill purchase names its register entry; the licence opens on intangible assets
// with retained earnings taking the net.
function linesWith({ naming = GOODWILL.assetID, opening = LICENCE, extra = [] } = {}) {
  const lines = example.lines.map((line) =>
    line.entryNumber === GOODWILL_ENTRY && naming ? { ...line, "diya-gl:assetID": naming } : line,
  );
  const ob = (entryNumber, accountMainID, debitCreditCode, amount, lineItemComment) => ({
    entryNumber,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID,
    debitCreditCode,
    amount,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment,
    taxCode: "OS",
    taxRate: 0,
  });
  if (opening) {
    const net = opening.cost - (opening.accumulatedAmortisation || 0);
    lines.push(
      ob("TXN-IA-OB-1", "intangible-assets", "D", opening.cost, "Intangible assets cost"),
      ob("TXN-IA-OB-2", "intangible-assets", "C", opening.accumulatedAmortisation, "Intangible assets accumulated amortisation"),
      ob("TXN-IA-OB-3", "retained-earnings", "C", net, "Retained earnings"),
    );
  }
  return [...lines, ...extra];
}

function figures(book, lines) {
  const taxData = extractTaxDataFromBook(book, "ltd");
  const scenario = diyaGlToScenario(book, lines, "ltd");
  const results = calculateFromDiyaGl(book, lines, "ltd", taxData, scenario);
  const { trialBalance: tb } = calculateLtdTrialBalance(book, lines, taxData, scenario);
  return { results, tb, taxData, scenario };
}

const rowsOf = (book, lines) => {
  const { scenario } = figures(book, lines);
  return Object.fromEntries(ltdIntangibleRows(book, scenario).map((row) => [row.asset.id, row]));
};
const checkOf = (book, lines, id) => runBookChecks({ book, lines }).results.find((result) => result.id === id);

async function report(book, lines) {
  const response = await createMethods()["tools/call"]({ name: "report", arguments: { book, lines } });
  return response.structuredContent.report;
}

describe("the year's amortisation charge", () => {
  it("spreads goodwill over ten years from the month it is acquired: nine months of 300.00 a year", () => {
    expect(rowsOf(bookWith([GOODWILL]), linesWith({ opening: null }))[GOODWILL.assetID]).toMatchObject({ L: 3000, M: 9, N: 225 });
  });

  it("takes the whole month an asset is acquired in", () => {
    const midMonth = { ...GOODWILL, acquiredDate: "2025-07-15" };
    expect(rowsOf(bookWith([midMonth]), linesWith({ opening: null }))[GOODWILL.assetID]).toMatchObject({ M: 9, N: 225 });
  });

  it("spreads it over a stated life: five years charge 450.00 for the nine months", () => {
    const fiveYears = { ...GOODWILL, usefulLifeYears: 5 };
    expect(rowsOf(bookWith([fiveYears]), linesWith({ opening: null }))[GOODWILL.assetID].N).toBeCloseTo(450, 6);
  });

  it("charges an asset brought forward the full year: 400.00 on the licence", () => {
    expect(rowsOf(bookWith(), linesWith())[LICENCE.assetID]).toMatchObject({ K: 1200, L: 0, M: 12, N: 400, Q: 1000, R: 200 });
  });

  it("stops at the carrying amount: a one-year life on the licence charges the 600.00 left", () => {
    const short = { ...LICENCE, usefulLifeYears: 1 };
    expect(rowsOf(bookWith([GOODWILL, short]), linesWith())[LICENCE.assetID]).toMatchObject({ N: 600, R: 0 });
  });

  it("takes a disposal out at cost and amortisation, charging to the month before it", () => {
    const sold = { ...LICENCE, disposedDate: "2025-10-15", disposalProceeds: 500 };
    expect(rowsOf(bookWith([GOODWILL, sold]), linesWith())[LICENCE.assetID]).toMatchObject({
      M: 6,
      N: 200,
      O: 1200,
      P: 800,
      Q: 0,
      R: 0,
      S: -100,
    });
  });
});

describe("Precision Code with the goodwill capitalised and the licence brought forward", () => {
  const book = bookWith();
  const lines = linesWith();
  const base = figures(example.book, example.lines);
  const after = figures(book, lines);
  const charge = 225 + 400;

  it("validates", () => {
    expect(validateBook(book).errors).toEqual([]);
  });

  it("opens the licence on TrialBalance rows 4 and 5 and closes them on the register", () => {
    expect(after.tb.D4).toBe(1200);
    expect(after.tb.D5).toBe(-600);
    expect(after.tb.EJ4).toBeCloseTo(4200, 6);
    expect(after.tb.EJ5).toBeCloseTo(-(600 + charge), 6);
  });

  it("moves the goodwill purchase off row 85 and charges the amortisation there", () => {
    expect(after.tb.EJ85 - base.tb.EJ85).toBeCloseTo(charge - 3000, 6);
  });

  it("shows the net book value on balance sheet line 8, inside fixed assets", () => {
    const pub = after.results.PubBalSht;
    expect(pub.F8).toBeCloseTo(4200 - 600 - charge, 6);
    // Net assets move by the intangibles and by the tax the licence's
    // amortisation saves.
    const taxSaved = base.results["PubP&L"].F50 - after.results["PubP&L"].F50;
    expect(pub.F26 - base.results.PubBalSht.F26).toBeCloseTo(pub.F8 + taxSaved, 6);
  });

  it("fills note 5 with the cost and amortisation movements", () => {
    const notes = after.results.PubNotes;
    expect([notes.D44, notes.D45, notes.D46, notes.D47]).toEqual([1200, 3000, 0, 4200]);
    expect(notes.D48).toBe(600);
    expect(notes.D49).toBeCloseTo(charge, 6);
    expect(notes.D50).toBe(0);
    expect(notes.D51).toBeCloseTo(600 + charge, 6);
    expect(notes.D52).toBeCloseTo(pub(after).F8, 6);
  });

  it("files intangible assets inside fixed assets and the note's six movements", () => {
    const [was, now] = [accountsFacts(base.results), accountsFacts(after.results)];
    const nbv = after.results.PubBalSht.F8;
    expect(now.frs102.intangibleAssets.value).toBeCloseTo(nbv, 6);
    expect(now.frs102.intangibleAssets.concept).toBe("IntangibleAssets");
    expect(now.frs105.fixedAssets.value - was.frs105.fixedAssets.value).toBeCloseTo(nbv, 6);
    expect(now.frs102.fixedAssets.value - was.frs102.fixedAssets.value).toBeCloseTo(nbv, 6);
    expect(was.intangibleAssetNote).toBeUndefined();
    expect(now.intangibleAssetNote).toEqual({
      costAtStart: 1200,
      additions: 3000,
      disposals: 0,
      amortisationAtStart: 600,
      amortisationCharge: expect.closeTo(charge, 6),
      amortisationOnDisposals: 0,
    });
  });

  it("keeps the accounts balanced, and the posting rules tie to rows 4, 5 and 85", () => {
    expect(Math.abs(after.tb.EJ91)).toBeLessThan(0.005);
    expect(after.results.PubBalSht.F33).toBeCloseTo(after.results.PubBalSht.F39, 6);
    const { accounts, totals } = trialBalance(book, lines, { yearEndPostings: yearEndPostings(book, lines, after.taxData) });
    expect(Math.abs(totals.debit - totals.credit)).toBeLessThan(0.005);
    const balance = (account) => {
      const row = accounts.find((entry) => entry.account === account);
      return row ? row.debit - row.credit : 0;
    };
    expect(balance("intangible-assets")).toBeCloseTo(after.tb.EJ4, 6);
    expect(balance("intangible-assets-amortisation")).toBeCloseTo(after.tb.EJ5, 6);
    expect(balance("goodwill-written-off") + balance("amortisation")).toBeCloseTo(after.tb.EJ85, 6);
  });

  it("balances with a disposal whose proceeds are a sale on fixed-asset-sales naming the asset, which the Schedule leaves alone", () => {
    const sold = bookWith([GOODWILL, { ...LICENCE, disposedDate: "2025-10-15", disposalProceeds: 500 }]);
    const sale = {
      "entryNumber": "TXN-IA-SALE",
      "sourceJournalID": "sales",
      "postingDate": "2025-10-15",
      "accountMainID": "fixed-asset-sales",
      "amount": 500,
      "documentType": "invoice",
      "documentReference": "INV-IA-1",
      "detailComment": "Licence buyer",
      "lineItemComment": "Disposal of the design software licence",
      "taxCode": "OS",
      "taxRate": 0,
      "diya-gl:assetID": LICENCE.assetID,
    };
    const soldLines = linesWith({ extra: [sale] });
    const { tb, results } = figures(sold, soldLines);
    expect(Math.abs(tb.EJ91)).toBeLessThan(0.005);
    expect(tb.EJ4).toBeCloseTo(3000, 6);
    expect(tb.EJ5).toBeCloseTo(-225, 6);
    expect(tb.EJ86 - base.tb.EJ86).toBeCloseTo(-100, 6);
    expect(results.PubNotes.D46).toBe(1200);
    expect(results.PubNotes.D50).toBeCloseTo(800, 6);
    expect(results["Fixedassets.xlsx!Schedule"]).toEqual(base.results["Fixedassets.xlsx!Schedule"]);
  });

  it("rolls the register forward: amortisation grows by the charge and both open on intangible-assets", async () => {
    const rolled = rollForward(book, lines, rateData);
    expect(rolled.book.intangibleAssets).toEqual([
      { ...GOODWILL, accumulatedAmortisation: 225 },
      { ...LICENCE, accumulatedAmortisation: 1000 },
    ]);
    const opening = rolled.lines.filter(
      (line) => String(line.documentReference).startsWith("OB-") && String(line.accountMainID) === "intangible-assets",
    );
    expect(opening.map((line) => [line.debitCreditCode, line.amount])).toEqual([
      ["D", 4200],
      ["C", 1225],
    ]);
    expect(rolled.book.openingBalances).toMatchObject({ intangibleAssetCost: 4200, intangibleAssetAmortisation: 1225 });
    const next = figures(rolled.book, rolled.lines);
    expect(next.tb.D4).toBeCloseTo(after.tb.EJ4, 2);
    expect(next.tb.D5).toBeCloseTo(after.tb.EJ5, 2);
    const checks = rollForwardChecks({
      priorBook: book,
      priorLines: lines,
      priorReport: await report(book, lines),
      rolledBook: rolled.book,
      rolledReport: await report(rolled.book, rolled.lines),
      rolledLines: rolled.lines,
    });
    expect(checks.find((check) => check.key === "openingJournal.intangible-assets")).toEqual({
      key: "openingJournal.intangible-assets",
      expected: 2975,
      actual: 2975,
      result: "pass",
    });
  }, 120000);

  it("drops an asset disposed of in the year from the rolled register", () => {
    const sold = bookWith([GOODWILL, { ...LICENCE, disposedDate: "2025-10-15", disposalProceeds: 500 }]);
    const rolled = rollForward(sold, linesWith(), rateData);
    expect(rolled.book.intangibleAssets.map((asset) => asset.assetID)).toEqual([GOODWILL.assetID]);
  });

  it("writes the register to the package's Intangibles sheet and reads it back", async () => {
    const { zip, filename } = await savePackageZip(book, lines);
    const source = await readBookSource(zip, filename, { products: PRODUCTS });
    expect(source.book.intangibleAssets).toEqual([GOODWILL, LICENCE]);
    expect(source.book.openingBalances).toMatchObject({ intangibleAssetCost: 1200, intangibleAssetAmortisation: 600 });
  }, 120000);
});

function pub(run) {
  return run.results.PubBalSht;
}

describe("book-ltd-goodwill-expensed", () => {
  it("warns on the goodwill purchase the example writes off, and passes once it names a register entry", () => {
    const expensed = checkOf(example.book, example.lines, "book-ltd-goodwill-expensed");
    expect(expensed.result).toBe("warn");
    expect(expensed.offenders.map((offender) => offender.entryNumber)).toEqual([GOODWILL_ENTRY]);
    expect(checkOf(bookWith(), linesWith(), "book-ltd-goodwill-expensed").result).toBe("pass");
  });
});

describe("book-ltd-intangible-register-matches", () => {
  // Precision Code Ltd is VAT registered. Its goodwill purchase is outside the
  // scope of VAT, so the register's cost is the whole 3,000.00. The same
  // purchase at the standard rate is 2,500.00 net of VAT.
  const netGoodwill = { ...GOODWILL, cost: 2500 };
  const standardRatedLines = () =>
    linesWith().map((line) => (line.entryNumber === GOODWILL_ENTRY ? { ...line, taxCode: "S", taxRate: 0.2 } : line));
  const unregistered = (assets) => {
    const book = bookWith(assets);
    return { ...book, entityInformation: { ...book.entityInformation, "diya-gl:vatRegistered": false } };
  };

  it("passes a VAT-registered company's addition whose cost is its purchase net of VAT", () => {
    expect(checkOf(bookWith([netGoodwill, LICENCE]), standardRatedLines(), "book-ltd-intangible-register-matches").result).toBe("pass");
  });

  it("passes a VAT-registered company's addition whose cost is the whole of a purchase outside the scope of VAT", () => {
    expect(checkOf(bookWith(), linesWith(), "book-ltd-intangible-register-matches").result).toBe("pass");
    expect(checkOf(bookWith([netGoodwill, LICENCE]), linesWith(), "book-ltd-intangible-register-matches").result).toBe("warn");
  });

  it("warns on a VAT-registered company's addition that carries the purchase's gross as its cost", () => {
    const check = checkOf(bookWith(), standardRatedLines(), "book-ltd-intangible-register-matches");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ assetID: GOODWILL.assetID, description: GOODWILL.description, cost: 3000, purchased: 2500 }]);
    expect(check.consequence).toContain(
      "IA-GW-1 costs £3,000.00 on the register and £2,500.00 net of VAT in purchases on goodwill-written-off.",
    );
  });

  it("passes an addition of a company not registered for VAT whose cost is the gross purchase", () => {
    expect(checkOf(unregistered([GOODWILL, LICENCE]), linesWith(), "book-ltd-intangible-register-matches").result).toBe("pass");
  });

  it("warns on an addition of a company not registered for VAT that carries the net as its cost", () => {
    const check = checkOf(unregistered([netGoodwill, LICENCE]), linesWith(), "book-ltd-intangible-register-matches");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ assetID: GOODWILL.assetID, description: GOODWILL.description, cost: 2500, purchased: 3000 }]);
    expect(check.consequence).toContain("IA-GW-1 costs £2,500.00 on the register and £3,000.00 in purchases on goodwill-written-off.");
  });

  it("warns on an addition whose cost the purchases do not match", () => {
    const check = checkOf(bookWith([{ ...GOODWILL, cost: 3100 }, LICENCE]), linesWith(), "book-ltd-intangible-register-matches");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ assetID: GOODWILL.assetID, description: GOODWILL.description, cost: 3100, purchased: 3000 }]);
  });

  it("warns on a purchase naming an asset the register lacks", () => {
    const check = checkOf(bookWith([LICENCE]), linesWith(), "book-ltd-intangible-register-matches");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ assetID: GOODWILL.assetID, cost: 0, purchased: 3000 }]);
  });
});

describe("the Corporation Tax add-back for intangible assets", () => {
  // The goodwill purchase standard rated, so its 2,500.00 net is the cost
  // and row 85 holds the two charges alone: goodwill 187.50, licence 400.00.
  const netGoodwill = { ...GOODWILL, cost: 2500 };
  const standardRatedLines = () =>
    linesWith().map((line) => (line.entryNumber === GOODWILL_ENTRY ? { ...line, taxCode: "S", taxRate: 0.2 } : line));
  const taxSheet = (assets) => figures(bookWith(assets), standardRatedLines()).results;

  it("adds back goodwill's 187.50 and leaves out the licence's 400.00, which is relieved as debited", () => {
    const results = taxSheet([netGoodwill, LICENCE]);
    expect(results["MnthP&L"].B38).toBeCloseTo(587.5, 6);
    expect(results["Fixedassets.xlsx!Intangibles"].T15).toBeCloseTo(400, 6);
    expect(results.CorporationTax.I7).toBeCloseTo(187.5, 6);
  });

  it("adds the licence's 400.00 back when it is marked goodwill or not marked at all", () => {
    const { kind: _kind, ...unmarked } = LICENCE;
    expect(taxSheet([netGoodwill, { ...LICENCE, kind: "goodwill" }]).CorporationTax.I7).toBeCloseTo(587.5, 6);
    expect(taxSheet([netGoodwill, unmarked]).CorporationTax.I7).toBeCloseTo(587.5, 6);
  });
});

describe("book-ltd-goodwill-relief-may-apply", () => {
  it("warns on goodwill acquired on or after 1 April 2019 and names it", () => {
    const check = checkOf(bookWith(), linesWith(), "book-ltd-goodwill-relief-may-apply");
    expect(check.result).toBe("warn");
    expect(check.offenders).toEqual([{ assetID: GOODWILL.assetID, description: GOODWILL.description, acquiredDate: "2025-07-01" }]);
  });

  it("passes goodwill acquired before 1 April 2019 and an intangible that is not goodwill", () => {
    const older = { ...GOODWILL, acquiredDate: "2019-03-31" };
    expect(checkOf(bookWith([older, LICENCE]), linesWith(), "book-ltd-goodwill-relief-may-apply").result).toBe("pass");
    expect(checkOf(bookWith([{ ...GOODWILL, kind: "other" }, LICENCE]), linesWith(), "book-ltd-goodwill-relief-may-apply").result).toBe(
      "pass",
    );
  });

  it("warns on an entry whose kind is not marked, which the add-back takes as goodwill", () => {
    const { kind: _kind, ...unmarked } = GOODWILL;
    expect(checkOf(bookWith([unmarked, LICENCE]), linesWith(), "book-ltd-goodwill-relief-may-apply").result).toBe("warn");
  });
});
