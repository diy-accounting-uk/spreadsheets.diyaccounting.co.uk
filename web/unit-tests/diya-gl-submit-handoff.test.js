// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-submit-handoff.test.js
//
// submit-handoff.js is a classic browser script; it runs here in a bare context the way the page
// runs it. The decode below is a copy of Submit's lib/auth-url-builder.js decodeBase64Url and the
// checks follow its readBooksFragment and widgets/books-import.js parseHandoff.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { parse as parseTOML } from "smol-toml";

import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import * as engine from "../../app/lib/diya-gl-engine.js";

let handoff;
let filings;
const examples = resolve(process.cwd(), "examples");

beforeAll(() => {
  const context = createContext({ TextEncoder, btoa });
  context.window = context;
  ["submit-handoff.js", "submit-filings.js"].forEach((name) => {
    const file = resolve(process.cwd(), "web/diya-gl.co.uk/public", name);
    runInContext(readFileSync(file, "utf8"), context, { filename: file });
  });
  handoff = context.DiyaGlSubmitHandoff;
  filings = context.DiyaGlSubmitFilings;
});

function decodeBase64Url(encoded) {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}

function decodeFragment(fragment) {
  expect(fragment.startsWith("#books=")).toBe(true);
  const encoded = fragment.slice("#books=".length);
  expect(encoded.length).toBeLessThanOrEqual(32768);
  expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  return JSON.parse(decodeBase64Url(encoded));
}

const source = { sourceFileName: "brickwork.zip", packageVersion: "1.2.48+abc" };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function expectNumbers(figures) {
  Object.values(figures).forEach((figure) => expect(Number.isFinite(figure)).toBe(true));
}

describe("encodeFragment", () => {
  it("round-trips non-ASCII text through the receiver's decode", () => {
    const original = {
      kind: "itsa-annual",
      sourceFileName: "Café £ books.zip",
      packageVersion: "1",
      period: { taxYear: "2025-26" },
      figures: {},
    };
    expect(decodeFragment(handoff.encodeFragment({ ...original }))).toEqual(original);
  });

  it("refuses figures that encode past the receiver's length limit", () => {
    const figures = {};
    for (let i = 0; i < 3000; i++) figures[`field${i}`] = 123456.78;
    expect(() =>
      handoff.encodeFragment({
        kind: "itsa-annual",
        ...source,
        period: { taxYear: "2025-26" },
        figures: { allowances: figures, adjustments: {} },
      }),
    ).toThrow(/too large/);
  });

  it("carries a book up to the characters that Submit states, and 32,768 when it states none", () => {
    const built = {
      kind: "vat",
      ...source,
      period: { periodStart: "2026-07-01", periodEnd: "2026-09-30" },
      figures: { vatDueSales: 3690 },
      bookId: "3f8e6d52-7a41",
      product: "ltd",
      bookDeflated: "A".repeat(40_000),
    };
    const unstated = filings.taken;
    const sent = () => JSON.parse(decodeBase64Url(handoff.encodeFragment({ ...built }).slice("#books=".length)));
    expect(sent()).not.toHaveProperty("bookDeflated");
    expect(sent().bookId).toBe(built.bookId);
    try {
      filings.taken = () => ({ ...unstated(), handoffMaxCharacters: 1_000_000 });
      expect(sent().bookDeflated).toBe(built.bookDeflated);
      filings.taken = () => ({ ...unstated(), handoffMaxCharacters: 50_000 });
      expect(sent()).not.toHaveProperty("bookDeflated");
    } finally {
      filings.taken = unstated;
    }
  });

  it("refuses a handoff with no source file name", () => {
    expect(() => handoff.encodeFragment({ kind: "vat", sourceFileName: "", packageVersion: "1" })).toThrow(/sourceFileName/);
  });
});

describe("submitUrl", () => {
  it.each([
    ["vat", "/hmrc/vat/submitVat.html"],
    ["itsa-quarterly", "/hmrc/itsa/selfEmploymentPeriod.html"],
    ["itsa-annual", "/hmrc/itsa/annualSubmission.html"],
  ])("puts the %s fragment on %s", (kind, path) => {
    expect(handoff.submitUrl("https://submit.diyaccounting.co.uk/", kind, "#books=abc")).toBe(
      `https://submit.diyaccounting.co.uk${path}#books=abc`,
    );
  });
});

describe("submitUrl placement tags", () => {
  it("puts the tagged query between the page and the fragment", () => {
    expect(handoff.submitUrl("https://submit.diyaccounting.co.uk", "vat", "#books=abc", { medium: "book-vat", campaign: "ltd" })).toBe(
      "https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html?utm_source=diya-gl&utm_medium=book-vat&utm_campaign=ltd#books=abc",
    );
  });
});

describe("activitiesFor", () => {
  const company = (registered) => ({ entityInformation: { "diya-gl:vatRegistered": registered } });
  it("offers VAT to a VAT registered company book only", () => {
    expect(handoff.activitiesFor({ submitActivities: ["vat"] }, company(true), ["vat"])).toEqual(["vat"]);
    expect(handoff.activitiesFor({ submitActivities: ["vat"] }, company(false), ["vat"])).toEqual([]);
  });
  it("offers a self employed book the Income Tax filings that Submit takes", () => {
    const soleTrader = { submitActivities: ["itsa-quarterly", "itsa-annual"] };
    expect(handoff.activitiesFor(soleTrader, company(false), ["vat", "itsa-quarterly", "itsa-annual"])).toEqual([
      "itsa-quarterly",
      "itsa-annual",
    ]);
    expect(handoff.activitiesFor(soleTrader, company(false), ["vat"])).toEqual([]);
  });
  it("offers nothing for a manifest that names no activity", () => {
    expect(handoff.activitiesFor({}, company(true), ["vat"])).toEqual([]);
  });
});

describe("the figures a book hands over", () => {
  it("VAT: the seven box ids and the quarter's dates, from a VAT registered company book", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "ltd-vat"));
    const monthEnds = ["2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2025-07-31", "2025-08-31", "2025-10-31", "2025-11-30"];
    let periodEnd = null;
    for (const candidate of monthEnds) {
      if (
        await engine.deriveVatReturn(book, lines, { periodEnd: candidate }).then(
          () => true,
          () => false,
        )
      ) {
        periodEnd = candidate;
        break;
      }
    }
    expect(periodEnd).not.toBeNull();
    const built = await handoff.buildHandoff(engine, "vat", book, lines, periodEnd, source);
    const sent = decodeFragment(handoff.encodeFragment(built));
    expect(sent.kind).toBe("vat");
    expect(Object.keys(sent.figures).sort()).toEqual([...handoff.VAT_BOX_IDS].sort());
    expectNumbers(sent.figures);
    expect(sent.period.periodStart).toMatch(ISO_DATE);
    expect(sent.period.periodEnd).toBe(periodEnd);
    expect(built.notice).toBeUndefined();
  });

  it("VAT: a book whose lines carry other tax codes sends the boxes by tax code, and a notice that stays out of the fragment", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "precision-code-ltd", "full"));
    const derived = await engine.deriveVatReturn(book, lines, { periodEnd: "2025-09-30" });
    expect(derived.workbookDifference).toMatch(/follow each line's tax code/);
    const built = await handoff.buildHandoff(engine, "vat", book, lines, "2025-09-30", source);
    expect(built.notice).toBe(derived.workbookDifference);
    const sent = decodeFragment(handoff.encodeFragment(built));
    expect(Object.keys(sent).sort()).toEqual(["figures", "kind", "packageVersion", "period", "sourceFileName"]);
    handoff.VAT_BOX_IDS.forEach((id) => expect(sent.figures[id]).toBe(derived.hmrc[id]));
    // An outside the scope purchase is in the workbook's box 7 and in no box of the return.
    expect(sent.figures.totalValuePurchasesExVAT).not.toBe(derived.workbookBoxes.box7);
  });

  it("VAT: a first period goes with its own first day and its own figures", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "ltd-vat"));
    const derived = await engine.deriveVatReturn(book, lines, { periodStart: "2025-04-20", periodEnd: "2025-07-31" });
    const built = await handoff.buildHandoff(engine, "vat", book, lines, "2025-07-31", source, undefined, "2025-04-20");
    const sent = decodeFragment(handoff.encodeFragment(built));
    expect(sent.period).toEqual({ periodStart: "2025-04-20", periodEnd: "2025-07-31" });
    handoff.VAT_BOX_IDS.forEach((id) => expect(sent.figures[id], id).toBe(derived.hmrc[id]));
    const quarter = await handoff.buildHandoff(engine, "vat", book, lines, "2025-07-31", source);
    expect(quarter.period.periodStart).toBe("2025-05-01");
    expect(quarter.figures.vatDueSales).not.toBe(sent.figures.vatDueSales);
  });

  it("VAT: a quarter that runs outside the book's year makes no link before someone answers for its days", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "ltd-vat"));
    const built = await handoff.buildHandoff(engine, "vat", book, lines, "2026-04-30", source);
    expect(built.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 0 }]);
    expect(() => handoff.encodeFragment(built)).toThrow("First say what the business sold and bought");
    const notCovered = [{ ...built.notCovered[0], confirmed: true }];
    const sent = decodeFragment(handoff.encodeFragment(handoff.withAnswer(built, { vat: built.vat, notCovered })));
    expect(sent.notCovered).toEqual(notCovered);
    expect(sent.figures).toEqual(built.figures);
    expect(sent.hmrcExact).toEqual(built.vat.hmrcExact);
    expect(Object.keys(sent.hmrcExact)).toHaveLength(4);
    expect(sent).not.toHaveProperty("vat");
    const inside = decodeFragment(handoff.encodeFragment(await handoff.buildHandoff(engine, "vat", book, lines, "2026-03-31", source)));
    expect(inside).not.toHaveProperty("notCovered");
    expect(inside).not.toHaveProperty("hmrcExact");
  });

  it("VAT: the quarters the VAT view shows become the choices, by quarter and period end", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "ltd-vat"));
    const quarters = [
      { quarter: 1, periodEnd: "2025-06-30" },
      { quarter: 2, periodEnd: "2025-09-30" },
    ];
    expect(await handoff.periodChoices(engine, "vat", book, lines, undefined, quarters)).toEqual([
      { value: "2025-06-30", label: "Quarter 1, to 30 June 2025" },
      { value: "2025-09-30", label: "Quarter 2, to 30 September 2025" },
    ]);
    expect(await handoff.periodChoices(engine, "vat", book, lines, undefined, [])).toBeNull();
    expect(await handoff.periodChoices(engine, "vat", book, lines)).toBeNull();
  });

  it("ITSA quarterly: tax year, period dates and the three figure groups", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "se-vat"));
    const choices = await handoff.periodChoices(engine, "itsa-quarterly", book, lines);
    expect(choices.length).toBeGreaterThan(0);
    const built = await handoff.buildHandoff(engine, "itsa-quarterly", book, lines, choices[0].value, source);
    const sent = decodeFragment(handoff.encodeFragment(built));
    expect(sent.kind).toBe("itsa-quarterly");
    expect(sent.period.taxYear).toMatch(/^\d{4}-\d{2}$/);
    expect(sent.period.periodStartDate).toMatch(ISO_DATE);
    expect(sent.period.periodEndDate).toBe(choices[0].value);
    expect(Object.keys(sent.figures).sort()).toEqual(["periodDisallowableExpenses", "periodExpenses", "periodIncome"]);
    Object.values(sent.figures).forEach(expectNumbers);
  });

  it("ITSA annual: the tax year and numeric allowances and adjustments", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "se-vat"));
    const choices = await handoff.periodChoices(engine, "itsa-annual", book, lines);
    expect(choices).toHaveLength(1);
    const built = await handoff.buildHandoff(engine, "itsa-annual", book, lines, choices[0].value, source);
    const sent = decodeFragment(handoff.encodeFragment(built));
    expect(sent.kind).toBe("itsa-annual");
    expect(sent.period).toEqual({ taxYear: choices[0].value });
    expectNumbers(sent.figures.allowances);
    expectNumbers(sent.figures.adjustments);
  });
});

describe("a sample book's marker in the hand-off", () => {
  const rateData = (name) => parseTOML(readFileSync(resolve(process.cwd(), "app", "data", `${name}.toml`), "utf8"));

  async function sentFor(kind, book, lines) {
    const choices =
      kind === "vat"
        ? [{ value: book.documentInfo.periodCoveredStart.slice(0, 4) + "-06-30" }]
        : await handoff.periodChoices(engine, kind, book, lines);
    return decodeFragment(handoff.encodeFragment(await handoff.buildHandoff(engine, kind, book, lines, choices[0].value, source)));
  }

  it("VAT: the Marlow Joinery sample sends its diya-gl:sample table under that key", async () => {
    const { book, lines } = engine.sampleBook("marlow-joinery", "2026-09-30", rateData("ltd-2026"));
    expect(book[handoff.SAMPLE_FIELD]).toEqual({ scenario: "marlow-joinery", asOf: "2026-09-30" });
    const sent = await sentFor("vat", book, lines);
    expect(sent.kind).toBe("vat");
    expect(sent["diya-gl:sample"]).toEqual({ scenario: "marlow-joinery", asOf: "2026-09-30" });
  });

  it("Income Tax quarterly: a self employed sample sends the marker too", async () => {
    const { book, lines } = engine.sampleBook("priya-shah-photography", "2026-12-31", rateData("se-2026-2027"));
    const sent = await sentFor("itsa-quarterly", book, lines);
    expect(sent["diya-gl:sample"]).toEqual({ scenario: "priya-shah-photography", asOf: "2026-12-31" });
  });

  it("Income Tax annual: the marker rides with every kind the file builds", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "se-vat"));
    const marked = { ...book, "diya-gl:sample": { scenario: "priya-shah-photography", asOf: "2026-12-31" } };
    const sent = await sentFor("itsa-annual", marked, lines);
    expect(sent["diya-gl:sample"]).toEqual({ scenario: "priya-shah-photography", asOf: "2026-12-31" });
  });

  it("an ordinary book sends no diya-gl:sample key", async () => {
    const { book, lines } = await loadDiyaGlData(resolve(examples, "brickwork-pro", "se-vat"));
    for (const kind of ["itsa-quarterly", "itsa-annual"]) {
      const sent = await sentFor(kind, book, lines);
      expect(Object.keys(sent)).not.toContain("diya-gl:sample");
    }
  });
});
