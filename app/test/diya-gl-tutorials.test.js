// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-tutorials.test.js — the tutorials over the sample books: every
// definition is sound, every step fails on the book it starts from and passes
// on the sample book of its last day, a wrong or extra entry is named with
// its fix, and the checks read nothing but their arguments.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import { TUTORIALS, tutorialOf, stepOf, tutorialProblems, startTutorialStep, stepEntries, checkStep } from "../lib/diya-gl-tutorials.js";
import { sampleBook, SAMPLE_SCENARIOS } from "../lib/diya-gl-sample-book.js";
import * as engine from "../lib/diya-gl-engine.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { ENTRY_POINTS } from "../../diya-gl/scripts/engine-closure.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const rateData = (name) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

describe("tutorial definitions", () => {
  it("names a tutorial for each made-up sample business, then the course's lessons, and the engine and the package export the checks", () => {
    const tutorials = Object.values(TUTORIALS);
    expect(tutorials.slice(0, 2).map(({ id }) => id)).toEqual(["marlow-joinery-april", "priya-shah-photography-may"]);
    expect(tutorials.slice(0, 2).map(({ scenario }) => scenario)).toEqual(["marlow-joinery", "priya-shah-photography"]);
    expect(tutorials.slice(2).every(({ course }) => course)).toBe(true);
    expect(tutorials.every(({ scenario }) => SAMPLE_SCENARIOS[scenario])).toBe(true);
    expect(engine.checkStep).toBe(checkStep);
    expect(engine.TUTORIALS).toBe(TUTORIALS);
    expect(ENTRY_POINTS).toContain("app/lib/diya-gl-tutorials.js");
  });

  for (const tutorial of Object.values(TUTORIALS)) {
    it(`${tutorial.id} is sound, and each step starts on the day the step before it ends`, () => {
      expect(tutorialProblems(tutorial)).toEqual([]);
      tutorial.steps.slice(1).forEach((step, index) => expect(step.startsAsOf).toBe(tutorial.steps[index].endsAsOf));
    });
  }

  it("names what is wrong with a definition that is not sound", () => {
    const tutorial = structuredClone(TUTORIALS["marlow-joinery-april"]);
    tutorial.scenario = "cheese-shop";
    tutorial.steps[1].id = "first-sale";
    tutorial.steps[2].entries[0].line.postingDate = "2026-04-30";
    delete tutorial.steps[3].entries[0].line.amount;
    tutorial.steps[3].endsAsOf = "2026-04-20";
    expect(tutorialProblems(tutorial)).toEqual([
      'scenario "cheese-shop" is not a sample scenario',
      'step id "first-sale" is used twice',
      'step "second-sale": entry "wardrobes-invoice" is dated 2026-04-30, outside 2026-04-15 to 2026-04-20',
      'step "april-bank" ends on 2026-04-20, not after it starts on 2026-04-20',
      'step "april-bank": entry "timber-payment" has no amount',
      'step "april-bank": entry "timber-payment" is dated 2026-04-23, outside 2026-04-20 to 2026-04-20',
      'step "april-bank": entry "staircase-receipt" is dated 2026-04-27, outside 2026-04-20 to 2026-04-20',
    ]);
  });

  it("finds a step by id, by index and as itself, and refuses an unknown tutorial or step", () => {
    const step = stepOf("priya-shah-photography-may", "first-wedding");
    expect(stepOf("priya-shah-photography-may", 1)).toBe(step);
    expect(stepOf("priya-shah-photography-may", step)).toBe(step);
    expect(tutorialOf(TUTORIALS["marlow-joinery-april"])).toBe(TUTORIALS["marlow-joinery-april"]);
    expect(() => tutorialOf("cheese-shop")).toThrow('Unknown tutorial "cheese-shop"');
    expect(() => stepOf("marlow-joinery-april", "vat-return")).toThrow('Tutorial "marlow-joinery-april" has no step "vat-return"');
    expect(() => stepOf("marlow-joinery-april", 9)).toThrow(/has no step "9"/);
  });
});

describe("checkStep", () => {
  for (const tutorial of Object.values(TUTORIALS)) {
    for (const step of tutorial.steps) {
      describe(`${tutorial.id} / ${step.id}`, () => {
        it("fails on the book the step starts from, naming every entry it asks for", () => {
          const start = startTutorialStep(tutorial.id, step.id);
          const result = checkStep(start, tutorial.id, step.id);
          expect(result.passed).toBe(false);
          expect(result.results.map(({ id, passed }) => [id, passed])).toEqual(step.entries.map(({ id }) => [id, false]));
          expect(result.results.every(({ fix }) => fix.startsWith("No "))).toBe(true);
          expect(result.unexpected).toEqual([]);
        });

        it("passes on the sample book of the step's last day", () => {
          const end = sampleBook(tutorial.scenario, step.endsAsOf);
          const result = checkStep(end, tutorial.id, step.id);
          expect(result).toMatchObject({ tutorial: tutorial.id, step: step.id, passed: true, unexpected: [] });
          expect(result.results.every(({ entryNumber }) => /^TXN-\d{4}$/.test(entryNumber))).toBe(true);
        });

        it("passes once the step's own entries are added to the book it starts from, and those lines are valid", () => {
          const { rates } = SAMPLE_SCENARIOS[tutorial.scenario];
          const start = startTutorialStep(tutorial.id, step.id, rates ? rateData(rates) : undefined);
          const lines = [...start.lines, ...stepEntries(start, tutorial.id, step.id)];
          expect(validateLines(lines, start.book).errors).toEqual([]);
          expect(new Set(lines.map(({ entryNumber }) => entryNumber)).size).toBe(lines.length);
          expect(checkStep({ book: start.book, lines }, tutorial.id, step.id).passed).toBe(true);
        });
      });
    }
  }

  it("names the entry and the field to change when an entry is wrong", () => {
    const start = startTutorialStep("marlow-joinery-april", "first-sale");
    const [invoice] = stepEntries(start, "marlow-joinery-april", "first-sale");
    const lines = [...start.lines, { ...invoice, amount: 425, taxCode: "Z", taxRate: 0 }];
    const result = checkStep({ book: start.book, lines }, "marlow-joinery-april", "first-sale");
    expect(result.passed).toBe(false);
    expect(result.results).toEqual([
      {
        id: "staircase-invoice",
        passed: false,
        words: TUTORIALS["marlow-joinery-april"].steps[0].entries[0].words,
        entryNumber: invoice.entryNumber,
        fix: `Entry ${invoice.entryNumber}: amount 425.00 should be 4250.00; VAT code Z should be S; VAT rate 0% should be 20%.`,
      },
    ]);
    expect(result.unexpected).toEqual([]);
  });

  it("names a bank line on the wrong side", () => {
    const start = startTutorialStep("priya-shah-photography-may", "first-wedding");
    const [sale, receipt] = stepEntries(start, "priya-shah-photography-may", "first-wedding");
    const lines = [...start.lines, sale, { ...receipt, "debitCreditCode": "C", "diya-gl:bankCode": "CR" }];
    const result = checkStep({ book: start.book, lines }, "priya-shah-photography-may", "first-wedding");
    expect(result.results.map(({ passed }) => passed)).toEqual([true, false]);
    expect(result.results[1].fix).toBe(`Entry ${receipt.entryNumber}: side C should be D; bank code CR should be DR.`);
  });

  it("fails a step with a duplicate entry, and names the extra line", () => {
    const start = startTutorialStep("marlow-joinery-april", "second-sale");
    const [invoice] = stepEntries(start, "marlow-joinery-april", "second-sale");
    const copy = { ...invoice, entryNumber: "TXN-0999" };
    const result = checkStep({ book: start.book, lines: [...start.lines, invoice, copy] }, "marlow-joinery-april", "second-sale");
    expect(result.results.every(({ passed }) => passed)).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.unexpected).toEqual([
      {
        entryNumber: "TXN-0999",
        fix: "Entry TXN-0999 (sales, 2026-04-20, 3150.00) is not one this step asks for. Remove it or change it to an entry the step asks for.",
      },
    ]);
  });

  it("accepts the learner's own references and descriptions", () => {
    const start = startTutorialStep("priya-shah-photography-may", "may-costs");
    const lines = [
      ...start.lines,
      ...stepEntries(start, "priya-shah-photography-may", "may-costs").map((line) => ({
        ...line,
        documentReference: "MY-REF",
        detailComment: "My words",
        lineItemComment: "My description",
      })),
    ];
    expect(checkStep({ book: start.book, lines }, "priya-shah-photography-may", "may-costs").passed).toBe(true);
  });

  it("fails a book that is not the tutorial's sample book before it checks any entry", () => {
    const other = sampleBook("priya-shah-photography", "2026-05-31");
    const result = checkStep(other, "marlow-joinery-april", "first-sale");
    expect(result).toEqual({
      tutorial: "marlow-joinery-april",
      step: "first-sale",
      passed: false,
      results: [
        {
          id: "book",
          passed: false,
          words: "The tutorial works in the Marlow Joinery Ltd sample book.",
          fix: "This DIYA-GL book is not the Marlow Joinery Ltd sample book. Start the step to open it.",
        },
      ],
      unexpected: [],
    });
    const { book, lines } = sampleBook("marlow-joinery", "2026-04-06");
    const unmarked = { ...book };
    delete unmarked["diya-gl:sample"];
    expect(checkStep({ book: unmarked, lines }, "marlow-joinery-april", "first-sale").results[0].id).toBe("book");
  });

  it("changes nothing it is given, and gives the same answer every time", () => {
    const end = deepFreeze(sampleBook("marlow-joinery", "2026-04-30"));
    const tutorial = deepFreeze(structuredClone(TUTORIALS["marlow-joinery-april"]));
    const first = checkStep(end, tutorial, "april-bank");
    expect(first.passed).toBe(true);
    expect(checkStep(end, tutorial, "april-bank")).toEqual(first);
  });
});
