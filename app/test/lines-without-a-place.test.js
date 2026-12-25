// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// lines-without-a-place.test.js — no line of a book is lost with no word when
// its workbook is saved. One line on every account of every chart is saved
// and the workbook is read back: each line is in the workbook, or is named in
// leftOut with its amount. Business entertainment is the case of the two
// single-file workbooks, which have no column for it.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES } from "../lib/account-codes.js";
import { deriveItsaQuarterlyUpdate } from "../lib/derivations/index.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { NEW_BOOK_CHARTS, buildNewBook } from "../lib/diya-gl-new-book.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { resolveInputs, savePackageZip } from "../lib/product-workbook.js";
import { PRODUCTS } from "../lib/products.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const YEAR_END = { ltd: "2026-03-31", se: "2026-04-05", bst: "2026-04-05", taxi: "2026-04-05" };
const newBook = (product) => buildNewBook({ product, businessName: "Every Account", yearEnd: YEAR_END[product] });

const BANK_FIELDS = { "documentType": "bank-statement", "debitCreditCode": "D", "diya-gl:bankCode": "DR" };
function lineOn(account, journal, index, more) {
  return {
    entryNumber: `T-${String(index).padStart(3, "0")}`,
    sourceJournalID: journal,
    postingDate: `2025-${String(5 + (index % 7)).padStart(2, "0")}-1${index % 9}`,
    accountMainID: account,
    amount: Math.round((100 + index * 1.01) * 100) / 100,
    detailComment: `On ${account}`,
    documentReference: `R-${index}`,
    documentType: "invoice",
    taxCode: "OS",
    taxRate: 0,
    ...(journal === "bank" && { ...BANK_FIELDS, "diya-gl:bankAccountID": account }),
    ...more,
  };
}

// A book that declares every account of a chart that a book can declare, with a line on each in its own journal.
const JOURNAL_OF_TABLE = { sales: "sales", purchases: "purchases", bank: "bank" };
function everyAccountBook(chart, product) {
  const book = newBook(product);
  const accounts = { sales: {}, purchases: {} };
  const lines = [];
  for (const { longCode, name, chartTable } of ACCOUNT_CODES[chart]) {
    if (!chartTable) continue;
    (accounts[chartTable] ??= {})[longCode] = { accountMainDescription: name, ...(chartTable === "bank" && { accountType: "bank" }) };
    const journal = JOURNAL_OF_TABLE[chartTable];
    if (journal) lines.push(lineOn(longCode, journal, lines.length + 1));
  }
  const fixedAssets = [{ assetID: "FA-1", class: "plantMachinery", description: "Sold saw", cost: 500, acquiredDate: "2020-05-01" }];
  return { book: { ...book, accounts, ...(product === "ltd" && { fixedAssets }) }, lines };
}

const pence = (amount) => Math.round(Math.abs(amount) * 100);

describe("a line on every account of a chart, saved in the product's workbook", () => {
  it.each([
    ["ltd", "ltd"],
    ["se", "se"],
    ["bst", "bst"],
    ["taxi", "bst"],
    ["taxi", "taxi"],
  ])(
    "on the %s chart in the %s workbook is in it, or is named in leftOut with its amount",
    async (chart, product) => {
      const { book, lines } = everyAccountBook(chart, product);
      expect(validateBook(book).errors).toEqual([]);
      expect(validateLines(lines, book).errors).toEqual([]);

      const { zip, filename, leftOut = [] } = await savePackageZip(book, lines);
      const read = await readBookSource(zip, filename, { products: PRODUCTS });
      const written = new Set(read.lines.map((line) => pence(line.amount)));
      const named = new Map(leftOut.map((line) => [line.entryNumber, line]));

      const isIn = (line) => written.has(pence(line.amount));
      expect(lines.filter((line) => !isIn(line) && !named.has(line.entryNumber)).map((line) => line.accountMainID)).toEqual([]);
      expect(lines.filter((line) => isIn(line) && named.has(line.entryNumber)).map((line) => line.accountMainID)).toEqual([]);
      for (const line of lines.filter((one) => named.has(one.entryNumber))) {
        const { account, amount, reason } = named.get(line.entryNumber);
        expect([account, pence(amount)]).toEqual([line.accountMainID, pence(line.amount)]);
        expect(reason).toBe("the workbook has no column for its account.");
      }
    },
    60000,
  );

  it("on each account of the Company chart in a journal is written, named in leftOut or refused by the account's name", async () => {
    const said = {};
    const base = newBook("ltd");
    for (const { longCode, name, chartTable } of ACCOUNT_CODES.ltd) {
      const accounts = structuredClone(base.accounts);
      (accounts[chartTable ?? "purchases"] ??= {})[longCode] ??= { accountMainDescription: name };
      const entry = { documentType: "journal", documentReference: "J-1", amount: 123.45 };
      const lines = [
        lineOn(longCode, "journal", 1, { ...entry, debitCreditCode: "D" }),
        lineOn("accruals-and-deferred-income", "journal", 2, { ...entry, debitCreditCode: "C" }),
      ];
      try {
        const { writes, leftOut } = await resolveInputs({ ...base, accounts }, lines);
        const isWritten = Object.values(writes["Financialaccounts.xlsx"].Journals ?? {}).includes(123.45);
        expect([isWritten, leftOut.length], longCode).toEqual(isWritten ? [true, 0] : [false, 2]);
        said[longCode] = isWritten ? "written" : "named";
      } catch (error) {
        expect(error.message).toContain(`Account ${longCode} has no journal code`);
        said[longCode] = "refused";
      }
    }
    expect(said).toMatchObject({ "rent-and-rates": "written", "stock": "named", "suspense-account": "refused" });
  });
});

describe("the other lines that a workbook has no place for", () => {
  const reasonsFor = async (product, lines, more = {}) =>
    (await resolveInputs({ ...newBook(product), ...more }, lines)).leftOut.map((line) => [line.entryNumber, line.reason]);

  it("are named: a bank line, a payslip and a journal in a single-file workbook", async () => {
    const lines = [
      lineOn("current-account", "bank", 1),
      lineOn("employee-costs", "payroll", 2),
      lineOn("fuel", "journal", 3, { debitCreditCode: "D" }),
    ];
    expect(await reasonsFor("bst", lines)).toEqual([
      ["T-001", "the workbook has no sheet for its bank account."],
      ["T-002", "the workbook has no payslips."],
      ["T-003", "the workbook has no sheet for its journal entry."],
    ]);
  });

  it("are named: a Company payslip for a person who is not in the employees register, and only that one", async () => {
    const employees = [{ employeeID: "E1", name: "Ann", grossPay: 100 }];
    const lines = [
      lineOn("casual-wages", "payroll", 1, { "diya-gl:employeeID": "E1", "diya-gl:grossPay": 100 }),
      lineOn("casual-wages", "payroll", 2, { "diya-gl:employeeID": "E2", "diya-gl:grossPay": 100 }),
    ];
    expect(await reasonsFor("ltd", lines, { employees })).toEqual([["T-002", "the workbook has no payslip row for its employee."]]);
  });

  it("are not named when they are waiting to be confirmed", async () => {
    expect(await reasonsFor("bst", [lineOn("business-entertainment", "purchases", 1, { postingStatus: "proposed" })])).toEqual([]);
  });
});

describe("business entertainment in a Basic Sole Trader or Taxi Driver book", () => {
  const withEntertainment = (product) => {
    const book = newBook(product);
    book.accounts.purchases["business-entertainment"] = { accountMainDescription: "Client lunches" };
    const own = product === "taxi" ? "fuel" : "stock-and-materials";
    return { book, lines: [lineOn(own, "purchases", 1), lineOn("business-entertainment", "purchases", 2, { amount: 45.5 })] };
  };

  it.each(["bst", "taxi"])("is no account of a new %s book, nor of the chart that a new book starts from", (product) => {
    expect(newBook(product).accounts.purchases).not.toHaveProperty("business-entertainment");
    expect(NEW_BOOK_CHARTS[product].purchases).not.toHaveProperty("business-entertainment");
  });

  it.each(["bst", "taxi"])("stays in a %s book that has it, and in its quarterly update", async (product) => {
    const { book, lines } = withEntertainment(product);
    const opened = await readBookSource(Buffer.from(writeBookJson(book, lines)), "book.json");
    expect(opened.lines.map((line) => line.accountMainID)).toContain("business-entertainment");
    const { periods } = await deriveItsaQuarterlyUpdate(opened.book, opened.lines);
    expect(periods.at(-1).periodDisallowableExpenses.advertisingCostsDisallowable).toBe(45.5);
  });

  const LEFT_OUT = {
    entryNumber: "T-002",
    account: "business-entertainment",
    amount: 45.5,
    reason: "the workbook has no column for its account.",
  };

  it("is in the answer of save_workbook, in either form", async () => {
    const { book, lines } = withEntertainment("bst");
    const session = createSession();
    loadIntoSession(session, book, lines);
    for (const format of ["xlsx", "zip"]) {
      expect((await TOOLS.save_workbook.handler(session, { format })).leftOut).toEqual([expect.objectContaining(LEFT_OUT)]);
    }
    loadIntoSession(session, book, lines.slice(0, 1));
    expect(await TOOLS.save_workbook.handler(session, {})).not.toHaveProperty("leftOut");
  }, 60000);

  it("is in what the write-workbook command says", () => {
    const { book, lines } = withEntertainment("taxi");
    const dir = mkdtempSync(join(tmpdir(), "without-a-place-"));
    try {
      writeFileSync(join(dir, "book.toml"), canonicalBookToml(book));
      writeFileSync(join(dir, "lines.jsonl"), canonicalLinesJsonl(lines, book));
      const command = `"${process.execPath}" "${resolve(ROOT, "app", "bin", "write-workbook.js")}" --data "${dir}" --output-dir "${dir}" 2>&1`;
      const said = execFileSync("bash", ["-c", command], { encoding: "utf8" });
      expect(said).toContain("Left out: T-002, 2025-07-12, business-entertainment, £45.50: the workbook has no column for its account.");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});
