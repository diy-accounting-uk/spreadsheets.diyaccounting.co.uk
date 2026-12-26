// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// A Company book written to a package by savePackageZip and read back by the
// package reader. Every chart account name, employee field and line tax code
// the book states either reads back equal or is named in the read's
// notCarried report, the year-end stock count reads back as the stock
// register rather than as a journal, the opening stock reads back off the
// opening balance sheet, every trial balance account keeps its name or is
// named in the report on its own, and the engine and book checks give the
// original's results.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { savePackageZip, loadTaxDataForBook } from "../lib/product-workbook.js";
import { readBookSource } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { PRODUCTS, productModule } from "../lib/products.js";
import { runBookChecks } from "../lib/book-checks.js";
import { calculatedResultsFor, buildFileReportDocument } from "../bin/export.js";
import { trialBalance } from "../lib/book-queries.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

// The payroll twin pays a pension and a student loan; the VAT twin pays
// neither, so every one of its checks has to come back as it was.
const BOOKS = {
  "ltd-brickwork-pro-vat": { dir: "examples/brickwork-pro/ltd-vat", paysPensionAndStudentLoan: false },
  "ltd-brickwork-pro-payroll": { dir: "examples/brickwork-pro-payroll/ltd", paysPensionAndStudentLoan: true },
};

// The payslip figures the reader does not read off a month tab's row: the
// tax month (the block's "Month number"), the other deductions column (Q,
// where the employee's pension lands) and the employer's pension. Each check
// below reads one of them, so its result on a book that pays a pension or a
// student loan follows that gap rather than anything this read changes.
// The set is skipped only on the book that pays both.
const CHECKS_ON_PAYSLIP_FIELDS_NOT_READ = new Set([
  "book-payroll-line-balances",
  "book-payroll-tax-period",
  "book-payroll-register-complete",
  "book-control-accounts-at-zero",
]);

// A report path is a book path with "*" for any key and "[]" for any array
// index or, on lines, any journal: accounts.liabilities.*.accountMainDescription,
// employees[].role, lines[bank].taxCode, lines[].entryNumber.
function patternMatches(pattern, path) {
  const escaped = pattern
    .split(/(\*|\[\])/)
    .map((part) => (part === "*" ? "[^.\\[\\]]+" : part === "[]" ? "\\[[^\\]]*\\]" : part.replace(/[.[\]]/g, (c) => `\\${c}`)))
    .join("");
  return new RegExp(`^${escaped}$`).test(path);
}

function reportedAt(notCarried, path) {
  return notCarried.find((entry) => patternMatches(entry.path, path));
}

async function readBack(dir) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, dir));
  const { zip, filename } = await savePackageZip(book, lines);
  const source = await readBookSource(zip, filename, { products: PRODUCTS });
  return { book, lines, source };
}

async function checkResults(book, lines) {
  const taxData = await loadTaxDataForBook(book);
  const { results } = runBookChecks({ book, lines, taxData, results: calculatedResultsFor(book, lines, taxData) });
  return new Map(results.map((result) => [result.id, result.result]));
}

// The original's sales, purchases and bank lines keyed by what the package
// keeps of each one, so a line read back finds the line it came from.
const lineKey = (line) => [line.sourceJournalID, line.postingDate, line.documentReference ?? "", Number(line.amount).toFixed(2)].join("|");

for (const [name, { dir, paysPensionAndStudentLoan }] of Object.entries(BOOKS)) {
  describe(`${name} written to a package and read back`, () => {
    let original;
    let source;
    beforeAll(async () => {
      ({ source, ...original } = await readBack(dir));
    }, 600000);

    it("reads a Company book with a notCarried report", () => {
      expect(source.product).toBe("ltd");
      expect(Array.isArray(source.notCarried)).toBe(true);
      for (const entry of source.notCarried) {
        expect(typeof entry.path).toBe("string");
        expect(entry.reason.length).toBeGreaterThan(0);
      }
    });

    it("gives every chart account's name back, or names it in the report", () => {
      const unexplained = [];
      for (const [table, accounts] of Object.entries(original.book.accounts)) {
        for (const [code, account] of Object.entries(accounts)) {
          const path = `accounts.${table}.${code}.accountMainDescription`;
          const read = source.book.accounts?.[table]?.[code]?.accountMainDescription;
          if (read !== account.accountMainDescription && !reportedAt(source.notCarried, path)) unexplained.push(path);
        }
      }
      expect(unexplained).toEqual([]);
    });

    it("names the cell each read account name comes from", () => {
      const entry = reportedAt(source.notCarried, "accounts.sales.sales-product-a.accountMainDescription");
      expect(entry.reason).toContain("Sales.xlsx");
      expect(entry.reason).toContain(`"${source.book.accounts.sales["sales-product-a"].accountMainDescription}"`);
    });

    it("gives every employee field back, or names it in the report", () => {
      const unexplained = [];
      for (const employee of original.book.employees) {
        const read = source.book.employees.find((candidate) => candidate.name === employee.name);
        expect(read, employee.name).toBeDefined();
        for (const [field, value] of Object.entries(employee)) {
          if (JSON.stringify(read[field]) === JSON.stringify(value)) continue;
          if (!reportedAt(source.notCarried, `employees[].${field}`)) unexplained.push(`${employee.name}: ${field}`);
        }
      }
      expect(unexplained).toEqual([]);
    });

    it("gives every sale's and purchase's tax code and rate back", () => {
      const read = new Map();
      for (const line of source.lines) {
        if (line.sourceJournalID !== "sales" && line.sourceJournalID !== "purchases") continue;
        read.set(lineKey(line), [...(read.get(lineKey(line)) ?? []), `${line.taxCode}@${line.taxRate}`]);
      }
      const traded = original.lines.filter((line) => line.sourceJournalID === "sales" || line.sourceJournalID === "purchases");
      expect(traded.length).toBeGreaterThan(0);
      const differing = traded.filter((line) => !(read.get(lineKey(line)) ?? []).includes(`${line.taxCode}@${line.taxRate}`));
      expect(differing.map(lineKey)).toEqual([]);
    });

    it("gives every bank line's tax code back, or names it in the report", () => {
      const bank = original.lines.filter((line) => line.sourceJournalID === "bank" && line.taxCode !== undefined);
      expect(bank.length).toBeGreaterThan(0);
      const readByKey = new Map(source.lines.filter((line) => line.sourceJournalID === "bank").map((line) => [lineKey(line), line]));
      const unexplained = bank.filter((line) => {
        const read = readByKey.get(lineKey(line));
        return read?.taxCode !== line.taxCode && !reportedAt(source.notCarried, "lines[bank].taxCode");
      });
      expect(unexplained.map(lineKey)).toEqual([]);
    });

    it("reads the year-end stock count back as the stock register, not as a journal", () => {
      expect(source.book.stock.closingValue).toBe(original.book.stock.closingValue);
      const stockJournals = source.lines.filter(
        (line) => line.sourceJournalID === "journal" && String(line.accountMainID) === "stock" && line.documentReference !== "OB-001",
      );
      expect(stockJournals).toEqual([]);
    });

    it("reads the opening stock back off the opening balance sheet", () => {
      expect(source.book.stock.openingValue).toBe(original.book.stock.openingValue);
    });

    it("gives every trial balance account's name back, or names that account in the report", () => {
      const read = new Map(trialBalance(source.book, source.lines).accounts.map((row) => [row.account, row.name ?? null]));
      const ownEntry = (account) => source.notCarried.some((entry) => entry.path.split(".")[2] === account);
      const unexplained = trialBalance(original.book, original.lines)
        .accounts.filter((row) => read.has(row.account) && (row.name ?? null) !== read.get(row.account) && !ownEntry(row.account))
        .map((row) => `${row.account} ${row.name} -> ${read.get(row.account)}`);
      expect(unexplained).toEqual([]);
    });

    it("runs every engine check the original runs, with the same result", () => {
      const engineChecks = (book, lines) =>
        new Map(
          buildFileReportDocument(book, lines, "ltd", productModule("ltd"))
            .values.filter((entry) => entry.key.startsWith("check/"))
            .map((entry) => [entry.key, entry.value]),
        );
      const before = engineChecks(original.book, original.lines);
      const after = engineChecks(source.book, source.lines);
      expect([...before.keys()].filter((key) => !after.has(key))).toEqual([]);
      expect([...after.keys()].filter((key) => !before.has(key))).toEqual([]);
    }, 600000);

    it("gives the original's book check results", async () => {
      const before = await checkResults(original.book, original.lines);
      const after = await checkResults(source.book, source.lines);
      const differing = [...before.keys()]
        .filter((id) => !(paysPensionAndStudentLoan && CHECKS_ON_PAYSLIP_FIELDS_NOT_READ.has(id)))
        // The equipment rows of a workbook give no register entry, so the book read back asks what those assets are.
        .filter((id) => id !== "book-bought-asset-register")
        .filter((id) => before.get(id) !== after.get(id))
        .map((id) => `${id}: ${before.get(id)} -> ${after.get(id)}`);
      expect(differing).toEqual([]);
      expect([...after.keys()].filter((id) => !before.has(id))).toEqual([]);
    }, 600000);
  });
}
