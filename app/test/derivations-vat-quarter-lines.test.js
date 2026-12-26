// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// derivations-vat-quarter-lines.test.js — which lines a VAT quarter counts,
// over small books whose nine boxes are worked out by hand.

import { readFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { describe, expect, test } from "vitest";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { deriveVatReturn, interfaceRows, vatPeriodFault, vatQuarterEnding } from "../lib/derivations/vat-return.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { calculatedResultsFor } from "../bin/export.js";

const EXAMPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "examples");
const TAX_DATA_DIR = resolve(EXAMPLES_DIR, "..", "app", "data");
const PRODUCTS = [
  ["se", "2026-03-31"],
  ["ltd", "2026-03-31"],
];
const STANDARD = { taxCode: "S", taxRate: 0.2 };

const bookOf = (product, yearEnd) => buildNewBook({ product, businessName: "Alder Trading", yearEnd, vatRegistered: true });
const entry = (sourceJournalID, postingDate, accountMainID, amount, more) => ({
  sourceJournalID,
  postingDate,
  accountMainID,
  amount,
  documentType: "invoice",
  detailComment: "Somebody",
  ...STANDARD,
  ...more,
});
const sale = (date, amount, more) => entry("sales", date, "sales-product-a", amount, more);
const numbered = (lines) => lines.map((line, index) => ({ entryNumber: `T-${index + 1}`, ...line }));
const buy = (date, amount, more) => entry("purchases", date, "stock-and-materials", amount, more);
const vatOf = (book, lines, periodEnd = "2025-06-30") =>
  deriveVatReturn(
    book,
    lines.map((line, index) => ({ entryNumber: `T-${index + 1}`, ...line })),
    { periodEnd },
  );
const boxesOf = ({ boxes }) => Object.values(boxes).map((value) => value + 0);

describe.each(PRODUCTS)("a quarter that crosses the year end of a %s book", (product, yearEnd) => {
  test("names the days after the year, and that the book holds nothing for them", async () => {
    const answer = await vatOf(bookOf(product, yearEnd), [sale("2026-02-10", 1200), sale("2026-03-10", 1200)], "2026-04-30");
    expect(boxesOf(answer)).toEqual([400, 0, 400, 0, 400, 2000, 0, 0, 0]);
    expect(answer.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 0 }]);
    expect(answer.notes).toContainEqual(
      expect.stringContaining("days from 1 April 2026 to 30 April 2026 are outside the book's year, and the book holds no line for them"),
    );
  });

  test("names the days before the year", async () => {
    const answer = await vatOf(bookOf(product, "2027-03-31"), [sale("2026-04-10", 1200)], "2026-04-30");
    expect(answer.notCovered).toEqual([{ from: "2026-02-01", to: "2026-03-31", lines: 0 }]);
  });

  test("counts the lines that name a period end in those days, and says how many", async () => {
    const next = { "diya-gl:vatPeriodEnd": "2026-04-30" };
    const lines = [sale("2026-02-10", 1200), sale("2026-03-10", 1200), sale("2026-04-10", 1200, next), buy("2026-04-11", 60, next)];
    const answer = await vatOf(bookOf(product, yearEnd), lines, "2026-04-30");
    expect(boxesOf(answer)).toEqual([600, 0, 600, 10, 590, 3000, 50, 0, 0]);
    expect(answer.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 2 }]);
  });

  test("covers a quarter inside the year, with no day named", async () => {
    for (const periodEnd of ["2025-06-30", "2026-03-31"]) {
      expect((await vatOf(bookOf(product, yearEnd), [sale("2025-05-10", 1200)], periodEnd)).notCovered).toEqual([]);
    }
  });
});

describe.each([
  ["se", "2026-03-31", "exchange-differences", "5950", "5950; Exchange gains and losses"],
  ["ltd", "2026-03-31", "uk-property-total-rent", "5950", "5950; Total rent, UK property"],
])("a line of a %s book on an account that the workbook has no column for", (product, yearEnd, income, expense, names) => {
  test("fills the boxes by its own tax code, and the difference from the workbook names its account", async () => {
    const lines = [
      sale("2025-05-10", 1200),
      sale("2025-05-10", 600, { accountMainID: income }),
      buy("2025-05-10", 210, { accountMainID: expense, taxCode: "R", taxRate: 0.05 }),
    ];
    const answer = await vatOf(bookOf(product, yearEnd), lines);
    expect(boxesOf(answer)).toEqual([300, 0, 300, 10, 290, 1500, 200, 0, 0]);
    expect(answer.workbookBoxes).toMatchObject({ box1: 200, box4: 0, box6: 1000, box7: 0 });
    expect(answer.workbookDifference).toContain(
      `The boxes take 2 lines on accounts ${names}, which the workbook's VAT return has no column for`,
    );
    expect(answer.workbookDifference).toContain("box 1 £300.00 (workbook £200.00)");
    expect(answer.lines.box1.map(({ entryNumber }) => entryNumber)).toEqual(["T-1", "T-2"]);
    expect(answer.leftOut).toEqual([]);
  });

  test("is named, and is in no box, when it is no supply", async () => {
    const lines = [
      sale("2025-05-10", 1200),
      sale("2025-05-11", 500, { accountMainID: income, taxCode: "NA", taxRate: 0 }),
      buy("2025-05-12", 90, { accountMainID: expense, taxCode: "OS", taxRate: 0 }),
    ];
    const answer = await vatOf(bookOf(product, yearEnd), lines);
    expect(boxesOf(answer)).toEqual([200, 0, 200, 0, 200, 1000, 0, 0, 0]);
    expect(answer.leftOut.map(({ entryNumber, account, amount }) => [entryNumber, account, amount])).toEqual([
      ["T-2", income, 500],
      ["T-3", expense, 90],
    ]);
    expect(answer.workbookDifference).toBeNull();
  });

  test("is in no box, and is named with what to add, when it says nothing of its VAT", async () => {
    const wages = buy("2025-05-10", 600, { accountMainID: expense, taxCode: undefined, taxRate: undefined });
    const answer = await vatOf(bookOf(product, yearEnd), [sale("2025-05-10", 1200), wages]);
    expect(boxesOf(answer)).toEqual([200, 0, 200, 0, 200, 1000, 0, 0, 0]);
    expect(answer.leftOut).toEqual([
      expect.objectContaining({
        entryNumber: "T-2",
        amount: 600,
        reason: expect.stringContaining("it has no VAT code, and its account does not say one"),
      }),
    ]);
    expect(answer.workbookDifference).toBeNull();
  });

  test.each([
    ["a code alone", { taxCode: "S", taxRate: undefined }, 100, 500],
    ["a rate alone", { taxCode: undefined, taxRate: 0.05 }, 28.57, 571],
    ["a stated VAT alone", { taxCode: undefined, taxRate: undefined, taxAmount: 60 }, 60, 540],
  ])("is counted when it says %s", async (_, vat, box4, box7) => {
    const answer = await vatOf(bookOf(product, yearEnd), [buy("2025-05-10", 600, { accountMainID: expense, ...vat })]);
    expect(answer.boxes).toMatchObject({ box4, box7 });
    expect(answer.leftOut).toEqual([]);
  });

  test("is left out and named when its date is outside the year, unless it names its VAT period", async () => {
    const next = sale("2026-04-10", 600, { accountMainID: income });
    const book = bookOf(product, yearEnd);
    const without = await vatOf(book, [next], "2026-04-30");
    expect(without.boxes.box1).toBe(0);
    expect(without.leftOut).toMatchObject([
      { date: "2026-04-10", amount: 600, reason: "its date is outside the book's year, so it is in no figure of this year." },
    ]);
    const answer = await vatOf(book, [{ ...next, "diya-gl:vatPeriodEnd": "2026-04-30" }], "2026-04-30");
    expect(answer.boxes.box1).toBe(100);
    expect(answer.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 1 }]);
  });

  test("is counted once when it names a VAT period after the year, where the workbook's own entry sheet takes it", async () => {
    const next = { "accountMainID": expense, "diya-gl:vatPeriodEnd": "2026-04-30" };
    const answer = await vatOf(bookOf(product, yearEnd), [buy("2026-04-10", 600, next)], "2026-04-30");
    expect(answer.boxes).toMatchObject({ box4: 100, box7: 500 });
    expect(answer.workbookDifference).toBeNull();

    const silent = buy("2026-04-10", 600, { ...next, taxCode: undefined, taxRate: undefined });
    const without = await vatOf(bookOf(product, yearEnd), [silent], "2026-04-30");
    expect(without.boxes).toMatchObject({ box4: 0, box7: 0 });
    expect(without.leftOut).toHaveLength(1);
    expect(without.workbookDifference).toContain("The workbook's VAT return takes 1 line that the boxes leave out");
  });

  test("stays out of another quarter, and out of every figure when it is proposed", async () => {
    const lines = [
      sale("2025-08-10", 600, { accountMainID: income }),
      sale("2025-05-10", 600, { accountMainID: income, postingStatus: "proposed" }),
    ];
    const answer = await vatOf(bookOf(product, yearEnd), lines);
    expect(boxesOf(answer)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(answer.leftOut).toEqual([]);
  });
});

test("the Flat Rate Scheme takes its percentage of a sale on an account with no column", async () => {
  const book = bookOf("ltd", "2026-03-31");
  Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 });
  const answer = await vatOf(book, [sale("2025-05-10", 1200), sale("2025-05-10", 600, { accountMainID: "uk-property-total-rent" })]);
  expect(boxesOf(answer)).toEqual([225, 0, 225, 0, 225, 1800, 0, 0, 0]);
  expect(answer.workbookDifference).toContain("on account Total rent, UK property, which the workbook's VAT return has no column for");
});

describe.each(PRODUCTS)("a line of a %s book that states its own tax point", (product, yearEnd) => {
  const book = bookOf(product, yearEnd);
  const lines = [
    sale("2025-05-10", 1200),
    sale("2025-06-28", 600, { taxPointDate: "2025-07-05" }),
    sale("2025-07-08", 240, { taxPointDate: "2025-06-30" }),
    buy("2025-06-29", 60, { taxPointDate: "2025-07-01" }),
  ];

  test("counts in the quarter of the tax point, once, and the difference from the workbook says so", async () => {
    const first = await vatOf(book, lines);
    expect(boxesOf(first)).toEqual([240, 0, 240, 0, 240, 1200, 0, 0, 0]);
    expect(first.workbookBoxes).toMatchObject({ box1: 300, box4: 10 });
    expect(first.workbookDifference).toContain(
      "3 lines count by the tax point and not by the date, which the workbook's VAT return goes by: box 1 £240.00",
    );
    expect(boxesOf(await vatOf(book, lines, "2025-09-30"))).toEqual([100, 0, 100, 10, 90, 500, 50, 0, 0]);
  });

  test("keeps its own date in the answer, beside the tax point", async () => {
    const [, moved] = (await vatOf(book, lines)).lines.box1;
    expect(moved).toMatchObject({ entryNumber: "T-3", date: "2025-07-08", taxPointDate: "2025-06-30" });
  });

  test("changes nothing when the tax point is in the same quarter, or is the line's own date", async () => {
    const inside = [sale("2025-05-10", 1200, { taxPointDate: "2025-05-20" }), sale("2025-05-11", 120, { taxPointDate: "2025-05-11" })];
    const answer = await vatOf(book, inside);
    expect(boxesOf(answer)).toEqual([220, 0, 220, 0, 220, 1100, 0, 0, 0]);
    expect(answer.workbookDifference).toBeNull();
  });

  test("goes by the period end that it names before its tax point", async () => {
    const named = [sale("2026-04-10", 1200, { "diya-gl:vatPeriodEnd": "2026-04-30", "taxPointDate": "2026-03-10" })];
    expect(boxesOf(await vatOf(book, named, "2026-04-30"))[0]).toBe(200);
    expect(boxesOf(await vatOf(book, named, "2026-03-31"))[0]).toBe(0);
  });
});

test("the Flat Rate Scheme takes the percentage of the day of the tax point", async () => {
  const book = bookOf("ltd", "2026-03-31");
  Object.assign(book.entityInformation, {
    "diya-gl:vatFlatRateScheme": true,
    "diya-gl:vatFlatRatePeriods": [
      { from: "2025-04-01", percent: 0 },
      { from: "2025-07-01", percent: 10 },
    ],
  });
  const lines = [sale("2025-06-28", 1200, { taxPointDate: "2025-07-05" }), sale("2025-07-08", 240, { taxPointDate: "2025-06-30" })];
  expect(boxesOf(await vatOf(book, lines))).toEqual([40, 0, 40, 0, 40, 200, 0, 0, 0]);
  expect(boxesOf(await vatOf(book, lines, "2025-09-30"))).toEqual([120, 0, 120, 0, 120, 1200, 0, 0, 0]);
});

test("a rent of the month after the year is left out and named, and counts for the days not covered when it names its VAT period", async () => {
  const book = bookOf("se", "2026-03-31");
  const rent = sale("2026-04-10", 600, { accountMainID: "uk-property-total-rent" });
  const without = await vatOf(book, [rent], "2026-04-30");
  expect(without.boxes.box1).toBe(0);
  expect(without.leftOut).toMatchObject([{ date: "2026-04-10", account: "uk-property-total-rent", amount: 600 }]);
  const answer = await vatOf(book, [{ ...rent, "diya-gl:vatPeriodEnd": "2026-04-30" }], "2026-04-30");
  expect(answer.boxes.box1).toBe(100);
  expect(answer.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 1 }]);
});

test("a year that opens on 6 April names the five days before it in its first quarter", async () => {
  const answer = await vatOf(bookOf("se", "2026-04-05"), [sale("2025-04-06", 1200)]);
  expect(answer.notCovered).toEqual([{ from: "2025-04-01", to: "2025-04-05", lines: 0 }]);
});

describe.each(PRODUCTS)("goods acquired from the EU in Northern Ireland, in a %s book", (product, yearEnd) => {
  const lines = [
    sale("2025-05-10", 1200),
    buy("2025-05-10", 1000, { "taxCode": "RC", "taxRate": undefined, "diya-gl:vatTreatment": "eu-acquisition" }),
  ];

  test("reclaim nothing in box 4 on the Flat Rate Scheme, and owe the standard rate in box 2", async () => {
    const book = bookOf(product, yearEnd);
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 });
    const answer = await vatOf(book, lines);
    expect(boxesOf(answer)).toEqual([150, 200, 350, 0, 350, 1200, 1000, 0, 1000]);
    expect(answer.lines.box4).toEqual([]);
    expect(answer.notes).toContainEqual(expect.stringContaining("VAT Notice 733 paragraphs 2.4, 6.4 and 15.2"));
  });

  test("reclaim their VAT on the scheme when they are capital goods of £2,000 or more including it", async () => {
    const book = bookOf(product, yearEnd);
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 });
    const machine = (amount) => ({ ...lines[1], accountMainID: "fixed-asset-purchases", amount });
    expect((await vatOf(book, [machine(1700)])).boxes).toMatchObject({ box2: 340, box4: 340, box7: 1700, box9: 1700 });
    expect((await vatOf(book, [machine(1600)])).boxes).toMatchObject({ box2: 320, box4: 0, box7: 1600, box9: 1600 });
  });

  test("reclaim their VAT off the scheme", async () => {
    expect(boxesOf(await vatOf(bookOf(product, yearEnd), lines))).toEqual([200, 200, 400, 200, 200, 1000, 1000, 0, 1000]);
  });
});

describe.each(PRODUCTS)("a reverse charge purchase in a %s book", (product, yearEnd) => {
  const overheads = product === "ltd" ? "telephone-postage-and-stationery" : "general-admin";
  const from = (accountMainID, more) => buy("2025-05-10", 1000, { accountMainID, taxCode: "RC", taxRate: undefined, ...more });

  test.each([
    ["a sub-contractor paid gross, with no CIS field", "subcontractors", {}, 1000],
    ["a sub-contractor with a deduction", "subcontractors", { "diya-gl:cisRate": 0.2 }, 1000],
    ["construction on another account that carries a CIS field", overheads, { "diya-gl:cisRate": 0 }, 1000],
    ["services from abroad", overheads, {}, 2000],
  ])("from %s", async (_, account, more, box6) => {
    const answer = await vatOf(bookOf(product, yearEnd), [sale("2025-05-10", 1200), from(account, more)]);
    expect(boxesOf(answer)).toEqual([400, 0, 400, 200, 200, box6, 1000, 0, 0]);
  });
});

describe.each(PRODUCTS)("a line of a %s book with no VAT code, on an account of the workbook", (product, yearEnd) => {
  const silent = { taxCode: undefined, taxRate: undefined };
  const notesOf = async (lines, change = {}) => {
    const book = bookOf(product, yearEnd);
    Object.assign(book.entityInformation, change);
    return (await vatOf(book, lines)).notes.join(" ");
  };

  test("is taken at the standard rate, and a note counts it", async () => {
    const answer = await vatOf(bookOf(product, yearEnd), [
      sale("2025-05-10", 1200),
      buy("2025-05-10", 600, silent),
      buy("2025-05-11", 60, silent),
    ]);
    expect(boxesOf(answer)).toEqual([200, 0, 200, 110, 90, 1000, 550, 0, 0]);
    const notes = answer.notes.join(" ");
    expect(notes).toContain("2 lines state no VAT code and are taken at the standard rate of 20%, as the workbook takes them.");
    expect(notes).toContain("that states a VAT code is standard rated, and the others are taken at 20%");
    expect(notes).not.toContain("line in the quarter is standard rated at");
  });

  test("is counted beside lines of other codes, and in a quarter where no line has a code", async () => {
    expect(await notesOf([buy("2025-05-10", 50, { taxCode: "Z", taxRate: 0 }), buy("2025-05-10", 600, silent)])).toContain(
      "1 line states no VAT code and is taken",
    );
    const none = await notesOf([buy("2025-05-10", 600, silent)]);
    expect(none).toContain("Every sales and purchases line in the quarter is taken at 20%");
    expect(none).toContain("1 line states no VAT code");
  });

  test("is not counted when it states a rate or its VAT, or when the Flat Rate Scheme prices it", async () => {
    for (const vat of [
      { ...silent, taxRate: 0.2 },
      { ...silent, taxAmount: 100 },
    ]) {
      const notes = await notesOf([buy("2025-05-10", 600, vat)]);
      expect(notes).not.toContain("no VAT code");
    }
    const scheme = { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 };
    expect(await notesOf([sale("2025-05-10", 1200, silent)], scheme)).not.toContain("no VAT code");
  });
});

describe("a mileage claim", () => {
  const claim = (more) =>
    entry("purchases", "2025-05-12", "motor-expenses", 45, { measurableQuantity: 100, measurableUnitOfMeasure: "miles", ...more });

  test.each(PRODUCTS)("fills no box of a %s book, whatever its code, and is not named as left out", async (product, yearEnd) => {
    for (const code of [{ taxCode: "NA", taxRate: 0 }, {}, { taxCode: undefined, taxRate: undefined }]) {
      const answer = await vatOf(bookOf(product, yearEnd), [sale("2025-05-10", 1200), buy("2025-05-11", 60), claim(code)]);
      expect(boxesOf(answer)).toEqual([200, 0, 200, 10, 190, 1000, 50, 0, 0]);
      expect(answer.leftOut).toEqual([]);
      expect(answer.notes.join(" ")).not.toContain("no VAT code");
    }
  });

  test("is in box 7 of the Self Employed workbook, and the difference says so", async () => {
    const answer = await vatOf(bookOf("se", "2026-03-31"), [sale("2025-05-10", 1200), claim({ taxCode: "NA", taxRate: 0 })]);
    expect(answer.workbookBoxes.box7).toBe(45);
    expect(answer.workbookDifference).toContain("The workbook's VAT return has the mileage claim of £45.00 in box 7");
    expect(answer.workbookDifference).toContain("box 7 £0 (workbook £45)");
  });

  test("leaves the Flat Rate Scheme's boxes as they are", async () => {
    const book = bookOf("se", "2026-03-31");
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 });
    expect(boxesOf(await vatOf(book, [sale("2025-05-10", 1200), claim({})]))).toEqual([150, 0, 150, 0, 150, 1200, 0, 0, 0]);
  });

  test("lets a book that claims miles in every month answer each quarter of its year", async () => {
    const { book, lines } = loadDiyaGlData(resolve(EXAMPLES_DIR, "precision-code-ltd", "advanced"));
    for (const periodEnd of ["2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31"]) {
      const answer = await deriveVatReturn(book, lines, { periodEnd });
      expect(answer.workbookDifference).toContain("mileage claim");
      expect(answer.workbookBoxes.box7).toBeGreaterThan(answer.boxes.box7);
    }
  });
});

test.each(PRODUCTS)("a line of a %s book coded R that states no rate carries the reduced rate", async (product, yearEnd) => {
  const reduced = { taxCode: "R", taxRate: undefined };
  const answer = await vatOf(bookOf(product, yearEnd), [sale("2025-05-10", 105, reduced), buy("2025-05-10", 210, reduced)]);
  expect(boxesOf(answer)).toEqual([5, 0, 5, 10, -5, 100, 200, 0, 0]);
});

test("every year's tax data states the reduced rate of VAT, for a sole trader and for a company", () => {
  const files = readdirSync(TAX_DATA_DIR).filter((name) => /^(se|ltd)-.*\.toml$/.test(name));
  expect(files.length).toBeGreaterThan(10);
  for (const name of files) expect(parseTOML(readFileSync(resolve(TAX_DATA_DIR, name), "utf8")).vat.reduced_rate, name).toBe(0.05);
});

describe.each(PRODUCTS)("capital goods of a %s book on the Flat Rate Scheme", (product, yearEnd) => {
  const boxesFor = async (lines) => {
    const book = bookOf(product, yearEnd);
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 });
    return (await vatOf(book, [sale("2025-05-10", 1200), ...lines])).boxes;
  };
  const part = (amount, more) =>
    buy("2025-05-10", amount, { accountMainID: "fixed-asset-purchases", detailComment: "Oven Ltd", documentReference: "INV-77", ...more });

  test("reclaim the VAT of one invoice of £2,000 or more, on one line or on several", async () => {
    expect(await boxesFor([part(2400)])).toMatchObject({ box4: 400, box7: 2000 });
    expect(await boxesFor([part(1200), part(1200)])).toMatchObject({ box1: 150, box4: 400, box7: 2000 });
    expect(await boxesFor([part(666.67), part(666.67), part(666.66)])).toMatchObject({ box4: 333.33, box7: 1667 });
  });

  test("reclaim none for two purchases that are each under it", async () => {
    for (const other of [{ detailComment: "Fridge Ltd" }, { documentReference: "INV-78" }, { postingDate: "2025-05-11" }]) {
      expect(await boxesFor([part(1200), part(1200, other)])).toMatchObject({ box4: 0, box7: 0 });
    }
    const unnamed = { detailComment: undefined, documentReference: undefined };
    expect(await boxesFor([part(1200, unnamed), part(1200, unnamed)])).toMatchObject({ box4: 0, box7: 0 });
  });
});

test.each(PRODUCTS)(
  "VAT that a %s book states on a bank or a journal line is in no box, and is named with what to do",
  async (product, yearEnd) => {
    const bank = entry("bank", "2025-05-12", "current-account", 60, {
      "taxAmount": 10,
      "debitCreditCode": "C",
      "documentType": "bank-statement",
      "diya-gl:bankCode": "B",
      "diya-gl:bankAccountID": "current-account",
    });
    const journal = entry("journal", "2025-05-13", product === "ltd" ? "charitable-donations" : "other-expenses", 500, {
      taxAmount: 100,
      debitCreditCode: "D",
      documentType: "journal",
      documentReference: "J-1",
    });
    const lines = [
      sale("2025-05-10", 1200),
      bank,
      { ...bank, taxAmount: 0 },
      { ...bank, postingDate: "2025-08-12" },
      ...(product === "ltd" ? [journal] : []),
    ];
    const answer = await vatOf(bookOf(product, yearEnd), lines);
    expect(boxesOf(answer)).toEqual([200, 0, 200, 0, 200, 1000, 0, 0, 0]);
    expect(answer.leftOut.map(({ entryNumber, amount }) => [entryNumber, amount])).toEqual([
      ["T-2", 10],
      ...(product === "ltd" ? [["T-5", 100]] : []),
    ]);
    expect(answer.leftOut[0].reason).toContain("Enter the cost as a purchase");
    if (product === "ltd") expect(answer.leftOut[1].reason).toContain("Enter it as a purchase when the VAT is to be claimed");
  },
);

describe.each(PRODUCTS)("the start of a VAT period of a %s book", (product, yearEnd) => {
  const book = bookOf(product, yearEnd);
  const lines = [sale("2025-05-01", 1200), sale("2025-05-12", 600), buy("2025-05-11", 60), buy("2025-06-02", 120)];
  const from = (periodStart, some = lines) =>
    deriveVatReturn(
      book,
      some.map((line, index) => ({ entryNumber: `T-${index + 1}`, ...line })),
      { periodStart, periodEnd: "2025-06-30" },
    );

  test("can be a day inside a month, and nothing dated before it is counted", async () => {
    const answer = await from("2025-05-12");
    expect(answer).toMatchObject({ periodStart: "2025-05-12", periodEnd: "2025-06-30", countsByInvoiceDate: true });
    expect(boxesOf(answer)).toEqual([100, 0, 100, 20, 80, 500, 100, 0, 0]);
    expect(answer.workbookDifference).toContain(
      "The workbook's VAT return counts 2 lines dated before this VAT period starts: box 1 £100.00 (workbook £300.00)",
    );
    expect(answer.notes).toContainEqual(
      expect.stringContaining("The boxes count from 12 May 2025, the day given as the start of this VAT period"),
    );
    expect(boxesOf(await from("2025-05-12", [sale("2025-05-01", 1200)]))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test("is the quarter's first day when none is given, and the notes say what to give for a first period", async () => {
    const answer = await from(undefined);
    expect(answer).toMatchObject({ periodStart: "2025-04-01", countsByInvoiceDate: true });
    expect(answer.workbookDifference).toBeNull();
    const notes = answer.notes.join(" ");
    expect(notes).toContain("counts from the day it registered for VAT");
    expect(notes).toContain("A business on the VAT Cash Accounting Scheme counts the payments instead");
    expect(await from("2025-04-01")).toEqual(answer);
  });

  test("is refused before the book's months, or after the period ends", async () => {
    for (const day of ["2025-03-31", "2025-07-01"]) await expect(from(day)).rejects.toThrow("is not one");
  });
});

describe.each(PRODUCTS)("a first VAT period of a %s book that is longer than a quarter", (product, yearEnd) => {
  const book = bookOf(product, yearEnd);
  const lines = [
    sale("2025-04-10", 1200),
    sale("2025-04-20", 600),
    buy("2025-05-11", 60),
    sale("2025-07-31", 2400),
    sale("2025-08-01", 120),
    buy("2025-08-31", 240, { taxCode: "Z", taxRate: 0 }),
    sale("2025-09-01", 6000),
  ];
  const answerOf = (periodStart, some = lines) => deriveVatReturn(book, numbered(some), { periodStart, periodEnd: "2025-08-31" });

  test("counts the lines of each of its days, and none before or after", async () => {
    const answer = await answerOf("2025-04-20");
    expect(answer).toMatchObject({ periodStart: "2025-04-20", periodEnd: "2025-08-31", dueDate: "2025-10-07", notCovered: [] });
    expect(answer.months).toHaveLength(5);
    expect(boxesOf(answer)).toEqual([520, 0, 520, 10, 510, 2600, 290, 0, 0]);
    expect(answer.workbookDifference).toContain("counts 1 line dated before this VAT period starts");
    expect(answer.workbookDifference).toContain("box 1 £520.00 (workbook £720.00)");
    expect(answer.notes).toContainEqual(
      expect.stringMatching(/^This VAT period reaches over 5 months\. The workbook's VAT return form holds three/),
    );
    expect(answer.notes.join(" ")).not.toContain("in the quarter");
  });

  test("is the workbook's months when it opens on the first day of one and its lines are standard rated", async () => {
    const standard = lines.filter(({ taxCode }) => taxCode === "S");
    const answer = await answerOf("2025-04-01", standard);
    expect(answer.workbookDifference).toBeNull();
    expect(answer.notes[0]).toContain("Every sales and purchases line in the period is standard rated at 20%");
    expect(boxesOf(answer)).toEqual([720, 0, 720, 10, 710, 3600, 50, 0, 0]);
  });

  test("takes a line whose tax point is in its first months, and names the ones it leaves out", async () => {
    const moved = sale("2025-09-02", 1200, { taxPointDate: "2025-04-25" });
    const wages = buy("2025-04-30", 500, { taxCode: undefined, taxRate: undefined, accountMainID: "5250" });
    const withAccount = {
      ...book,
      accounts: { ...book.accounts, purchases: { ...book.accounts.purchases, 5250: { accountMainDescription: "Wages" } } },
    };
    const answer = await deriveVatReturn(withAccount, numbered([...lines, moved, wages]), {
      periodStart: "2025-04-20",
      periodEnd: "2025-08-31",
    });
    expect(answer.boxes.box1).toBe(720);
    expect(answer.leftOut.map(({ amount }) => amount)).toEqual([500]);
  });

  test("names the days after the year that the book does not cover", async () => {
    const answer = await deriveVatReturn(book, numbered([sale("2026-01-15", 1200)]), {
      periodStart: "2026-01-10",
      periodEnd: "2026-05-31",
    });
    expect(answer.boxes.box1).toBe(200);
    expect(answer.notCovered).toEqual([{ from: "2026-04-01", to: "2026-05-31", lines: 0 }]);
    expect(answer.notes).toContainEqual(expect.stringMatching(/^The period's days from 1 April 2026 to 31 May 2026 are outside/));
  });
});

describe("the periods that a VAT return can be worked out for", () => {
  const quarter = { start: "2025-07-01", end: "2025-09-30" };

  test("are the same for the period alone and for the return of a book", async () => {
    expect(vatQuarterEnding("2025-09-30")).toEqual(quarter);
    expect(vatPeriodFault(quarter)).toBeNull();
    expect(vatPeriodFault({ start: "2024-01-15", end: "2025-09-30" })).toBeNull();
    expect(vatPeriodFault({ start: "2025-10-01", end: "2025-09-30" })).toMatchObject({ id: "ends-before-start", quarters: [quarter] });
    expect(vatPeriodFault({ start: "2025-07-01", end: "2025-09-15" })).toMatchObject({
      id: "not-month-end",
      quarters: [{ start: "2025-06-01", end: "2025-08-31" }, quarter],
    });
  });

  test.each([
    ["se", "2026-04-05", "2025-04-01"],
    ["se", "2026-03-31", "2025-04-01"],
    ["se", "2025-12-31", "2025-04-01"],
    ["ltd", "2026-03-31", "2025-04-01"],
    ["ltd", "2025-12-31", "2025-01-01"],
  ])(
    "a %s book to %s answers a long one from %s, the first month its VAT interface holds, and none before it",
    async (product, yearEnd, opens) => {
      const book = bookOf(product, yearEnd);
      const end = "2025-10-31";
      const results = calculatedResultsFor(book, [], await loadTaxDataForBook(book));
      expect(
        interfaceRows(results, product)
          .find((row) => row.quarter)
          .periodEnd.slice(0, 7),
      ).toBe(opens.slice(0, 7));
      expect(vatPeriodFault({ start: opens, end }, book)).toBeNull();
      const answer = await deriveVatReturn(book, [], { periodStart: opens, periodEnd: end });
      expect(answer.months[0].periodEnd.slice(0, 7)).toBe(opens.slice(0, 7));
      const before = new Date(Date.parse(opens) - 86400000).toISOString().slice(0, 10);
      const fault = vatPeriodFault({ start: before, end }, book);
      expect(fault.id).toBe("before-book");
      await expect(deriveVatReturn(book, [], { periodStart: before, periodEnd: end })).rejects.toThrow(fault.message);
    },
  );
});

describe.each(PRODUCTS)("the rounding of a %s book's VAT return", (product, yearEnd) => {
  const answerOf = (lines, book = bookOf(product, yearEnd)) => deriveVatReturn(book, numbered(lines), { periodEnd: "2025-06-30" });
  const refund = { documentType: "credit-note", debitCreditCode: "D" };

  test("takes a half pound away from zero, in a sale and in its refund", async () => {
    expect((await answerOf([sale("2025-05-01", 3000.6)])).boxes.box6).toBe(2501);
    expect((await answerOf([sale("2025-05-01", 3000.6, refund)])).boxes.box6).toBe(-2501);
    expect((await answerOf([buy("2025-05-01", 3000.6, { documentType: "credit-note", debitCreditCode: "C" })])).boxes.box7).toBe(-2501);
  });

  test("takes a half penny away from zero, in a sale and in its refund", async () => {
    const flat = bookOf(product, yearEnd);
    Object.assign(flat.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 });
    // 12.5% of 100.20 is 12.525.
    expect((await answerOf([sale("2025-05-01", 100.2)], flat)).boxes.box1).toBe(12.53);
    expect((await answerOf([sale("2025-05-01", 100.2, refund)], flat)).boxes.box1).toBe(-12.53);
  });

  test("gives boxes 6 to 9 before they are rounded, so that the returns of two books add up", async () => {
    const [first, second] = [await answerOf([sale("2025-05-01", 1200.48)]), await answerOf([sale("2025-05-01", 600.48)])];
    expect([first.hmrc.totalValueSalesExVAT, second.hmrc.totalValueSalesExVAT]).toEqual([1000, 500]);
    expect(first.hmrcExact.totalValueSalesExVAT + second.hmrcExact.totalValueSalesExVAT).toBeCloseTo(1500.8, 8);
    const abroad = await answerOf([
      buy("2025-05-01", 100.4, { "taxCode": "RC", "diya-gl:vatTreatment": "eu-acquisition" }),
      sale("2025-05-02", 50.3, { "taxCode": "Z", "taxRate": 0, "diya-gl:vatTreatment": "eu-dispatch" }),
    ]);
    expect(abroad.hmrcExact).toEqual({
      totalValueSalesExVAT: 50.3,
      totalValuePurchasesExVAT: 100.4,
      totalValueGoodsSuppliedExVAT: 50.3,
      totalAcquisitionsExVAT: 100.4,
    });
  });
});
