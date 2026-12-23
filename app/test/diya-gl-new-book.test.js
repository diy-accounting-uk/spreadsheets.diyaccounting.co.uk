// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-new-book.test.js — the MCP server's new_book tool and the
// new-book command: an empty book per product, the starting chart, the
// twelve months to the year end, that year's tax tables, no lines and no
// failing book check.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import { createMethods } from "../lib/mcp/server.js";
import { NEW_BOOK_CHARTS } from "../lib/diya-gl-new-book.js";
import { taxTablesForProduct } from "../lib/xlsx-exporter.js";
import { validateBook } from "../lib/diya-gl-schema.js";
import { accountClasses } from "../lib/account-classes.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const DATA_DIR = resolve(ROOT, "app", "data");

async function callTool(methods, name, args) {
  const response = await methods["tools/call"]({ name, arguments: args });
  return response.structuredContent;
}

const CASES = [
  { product: "bst", schemaName: "BasicSoleTrader", yearEnd: "2027-04-05", start: "2026-04-06", dataFile: "se-2026-2027" },
  { product: "taxi", schemaName: "TaxiDriver", yearEnd: "2026-04-05", start: "2025-04-06", dataFile: "se-2025-2026" },
  { product: "se", schemaName: "SelfEmployed", yearEnd: "2027-04-05", start: "2026-04-06", dataFile: "se-2026-2027", vatRegistered: true },
  { product: "ltd", schemaName: "Company", yearEnd: "2027-03-31", start: "2026-04-01", dataFile: "ltd-2026", vatRegistered: true },
];

// The product's new-book chart with each account's class, and for a Company
// account its concept, as the account classes table states them.
function chartWithClasses(product) {
  const classes = accountClasses(product);
  return Object.fromEntries(
    Object.entries(NEW_BOOK_CHARTS[product]).map(([table, accounts]) => [
      table,
      Object.fromEntries(
        Object.entries(accounts).map(([id, account]) => {
          const entry = classes.get(id);
          const stated = { ...account, "diya-gl:accountClass": entry.accountClass };
          if (entry.frs102) stated["diya-gl:summaryConcept"] = entry.frs102.concept;
          return [id, stated];
        }),
      ),
    ]),
  );
}

describe("new_book", () => {
  for (const { product, schemaName, yearEnd, start, dataFile, vatRegistered } of CASES) {
    it(`starts an empty ${product} book with the product's chart and that year's tax tables, and no check fails`, async () => {
      const result = await callTool(createMethods(), "new_book", { product, businessName: "Lark Lane", yearEnd, vatRegistered });
      expect(result.lines).toEqual([]);
      expect(result.book.documentInfo.periodCoveredStart).toBe(start);
      expect(result.book.documentInfo.periodCoveredEnd).toBe(yearEnd);
      expect(result.book.entityInformation.organizationIdentifier).toBe("Lark Lane");
      expect(result.book.entityInformation["diya-gl:product"]).toBe(schemaName);
      expect(result.book.entityInformation["diya-gl:vatRegistered"]).toBe(Boolean(vatRegistered));
      expect(result.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/4");
      expect(result.book.accounts).toEqual(chartWithClasses(product));
      const rateData = parseTOML(readFileSync(resolve(DATA_DIR, `${dataFile}.toml`), "utf8"));
      expect(result.book.tax).toEqual(taxTablesForProduct(rateData, product));
      expect(validateBook(result.book).valid).toBe(true);
      expect(result.report.package).toBe(product);
      expect(result.bookChecks.summary.fail).toBe(0);
      expect(result.bookChecks.results.filter((check) => check.result === "fail")).toEqual([]);
    });
  }

  it("loads the new book into the session, so edit_lines adds its first sale", async () => {
    const methods = createMethods();
    await callTool(methods, "new_book", { product: "se", businessName: "Lark Lane", yearEnd: "2027-04-05" });
    const edited = await callTool(methods, "edit_lines", {
      edits: [
        {
          edit: "addSaleLine",
          params: {
            line: {
              entryNumber: "TXN-0001",
              sourceJournalID: "sales",
              postingDate: "2026-05-01",
              accountMainID: "4000",
              amount: 250,
              documentType: "invoice",
              documentReference: "INV-1",
              detailComment: "First customer",
              taxCode: "NA",
              taxRate: 0,
            },
          },
        },
      ],
    });
    expect(edited.lines).toHaveLength(1);
    const checks = await callTool(methods, "checks", {});
    expect(checks.summary.fail).toBe(0);
  });

  it("refuses a VAT registered Basic Sole Trader or Taxi Driver book", async () => {
    const methods = createMethods();
    for (const product of ["bst", "taxi"]) {
      await expect(
        callTool(methods, "new_book", { product, businessName: "Lark Lane", yearEnd: "2027-04-05", vatRegistered: true }),
      ).rejects.toThrow(/carries no VAT return/);
    }
  });

  it("starts a partnership book on its chosen basis and an LLP book on accruals, each with an empty partners register", async () => {
    const methods = createMethods();
    const partnership = await callTool(methods, "new_book", {
      product: "se",
      businessName: "Lark Lane Partners",
      yearEnd: "2027-04-05",
      businessStructure: "partnership",
    });
    expect(partnership.book.entityInformation["diya-gl:businessStructure"]).toBe("partnership");
    expect(partnership.book.entityInformation["diya-gl:basisOfAccounting"]).toBe("cash");
    expect(partnership.book.partners).toEqual([]);
    expect(validateBook(partnership.book).valid).toBe(true);

    const llp = await callTool(methods, "new_book", {
      product: "se",
      businessName: "Lark Lane LLP",
      yearEnd: "2027-04-05",
      businessStructure: "llp",
    });
    expect(llp.book.entityInformation["diya-gl:businessStructure"]).toBe("llp");
    expect(llp.book.entityInformation["diya-gl:basisOfAccounting"]).toBe("accrual");
    expect(llp.book.partners).toEqual([]);
    expect(llp.bookChecks.summary.fail).toBe(0);
    const twoPartners = llp.bookChecks.results.find((check) => check.id === "book-partnership-two-partners");
    expect(twoPartners.result).toBe("warn");
  });

  it("starts a sole trader's book without a partners register, and refuses a businessStructure on bst, taxi or ltd", async () => {
    const methods = createMethods();
    const soleTrader = await callTool(methods, "new_book", {
      product: "se",
      businessName: "X",
      yearEnd: "2027-04-05",
      businessStructure: "soleTrader",
    });
    expect(soleTrader.book.partners).toBeUndefined();
    for (const product of ["bst", "taxi", "ltd"]) {
      await expect(
        callTool(methods, "new_book", { product, businessName: "X", yearEnd: "2027-04-05", businessStructure: "partnership" }),
      ).rejects.toThrow(/Only a Self Employed book takes a businessStructure/);
    }
  });

  // The first and the last year that app/data holds a file for, as the calendar years they start in.
  const yearsHeld = (regime) => {
    const starts = readdirSync(resolve(__dirname, "..", "data"))
      .map((file) => new RegExp(`^${regime}-(\\d{4})`).exec(file))
      .filter(Boolean)
      .map((match) => Number(match[1]));
    return [Math.min(...starts), Math.max(...starts)];
  };

  it.each([
    [
      "se",
      "2041-04-05",
      "5 April 2041",
      (first, last) => `6 April ${first} to 5 April ${last + 1}`,
      ", or update DIYA-GL when it has the later rates",
    ],
    [
      "ltd",
      "2041-03-31",
      "31 March 2041",
      (first, last) => `1 April ${first} to 31 March ${last + 1}`,
      ", or update DIYA-GL when it has the later rates",
    ],
    ["se", "2015-04-05", "5 April 2015", (first, last) => `6 April ${first} to 5 April ${last + 1}`, ""],
  ])(
    "refuses a %s year that ends on %s with the year ends it has rates for and what to do",
    async (product, yearEnd, asked, held, next) => {
      await expect(callTool(createMethods(), "new_book", { product, businessName: "Lark Lane", yearEnd })).rejects.toThrow(
        `DIYA-GL has no tax rates for a year that ends on ${asked}. It has them for a year end from ${held(...yearsHeld(product))}. Use a year end between those dates${next}.`,
      );
    },
  );

  it("starts a book on the first and the last year end it names", async () => {
    const [first, last] = yearsHeld("se");
    const [firstCompany, lastCompany] = yearsHeld("ltd");
    for (const [product, yearEnd] of [
      ["se", `${first + 1}-04-05`],
      ["se", `${last + 1}-04-05`],
      ["ltd", `${firstCompany + 1}-03-31`],
      ["ltd", `${lastCompany + 1}-03-31`],
    ]) {
      const { book } = await callTool(createMethods(), "new_book", { product, businessName: "Lark Lane", yearEnd });
      expect(String(book.documentInfo.periodCoveredEnd)).toContain(yearEnd);
    }
  });

  it("refuses an unknown product, a date that is not a date, and a missing name", async () => {
    const methods = createMethods();
    await expect(callTool(methods, "new_book", { product: "llp", businessName: "X", yearEnd: "2027-04-05" })).rejects.toThrow(
      /Unknown product "llp"/,
    );
    await expect(callTool(methods, "new_book", { product: "se", businessName: "X", yearEnd: "2027-02-30" })).rejects.toThrow(
      /not a real date/,
    );
    await expect(callTool(methods, "new_book", { product: "se", businessName: " ", yearEnd: "2027-04-05" })).rejects.toThrow(
      /businessName/,
    );
  });

  it("is advertised with the questions it answers", async () => {
    const { tools } = await createMethods()["tools/list"]();
    const tool = tools.find((entry) => entry.name === "new_book");
    expect(tool.description).toMatch(/Answers: .+\?/);
    expect(tool.inputSchema.required).toEqual(["product", "businessName", "yearEnd"]);
  });
});

describe("diya-gl new-book", () => {
  it("writes book.toml, an empty lines.jsonl, report.json and bookchecks.json with no failing check", () => {
    const outputDir = mkdtempSync(join(tmpdir(), "diya-gl-new-book-"));
    try {
      execFileSync(
        process.execPath,
        [
          resolve(ROOT, "app", "bin", "new-book.js"),
          "--product",
          "ltd",
          "--name",
          "Lark Lane Ltd",
          "--year-end",
          "2027-03-31",
          "--vat",
          "--output-dir",
          outputDir,
        ],
        { encoding: "utf8" },
      );
      const book = parseTOML(readFileSync(join(outputDir, "book.toml"), "utf8"));
      expect(book.entityInformation.organizationIdentifier).toBe("Lark Lane Ltd");
      expect(book.entityInformation["diya-gl:vatRegistered"]).toBe(true);
      expect(new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10)).toBe("2027-03-31");
      expect(readFileSync(join(outputDir, "lines.jsonl"), "utf8").trim()).toBe("");
      expect(existsSync(join(outputDir, "report.json"))).toBe(true);
      const bookchecks = JSON.parse(readFileSync(join(outputDir, "bookchecks.json"), "utf8"));
      expect(bookchecks.filter((check) => check.result === "fail")).toEqual([]);
    } finally {
      rmSync(outputDir, { recursive: true, force: true });
    }
  }, 60000);

  it("prints the usage and exits 1 without a year end", () => {
    let failure;
    try {
      execFileSync(process.execPath, [resolve(ROOT, "app", "bin", "new-book.js"), "--product", "se", "--name", "Lark Lane"], {
        encoding: "utf8",
        stdio: "pipe",
      });
    } catch (error) {
      failure = error;
    }
    expect(failure.status).toBe(1);
    expect(failure.stderr).toContain("Usage: diya-gl new-book --product <bst|se|taxi|ltd>");
    expect(failure.stderr).toMatch(/Answers: .+\?/);
  }, 30000);
});
