// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-docs-examples.test.js — every JSON, JSONL and TOML example in the
// format document and the package's README opens in the library as part of a
// diya-gl/5 book, and names its accounts by long code. The document's tables
// of accounts say what the library says.

import { describe, it, expect } from "vitest";
import { stringify as stringifyTOML } from "smol-toml";
import { readFileSync } from "fs";
import { basename, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { withAccountTables } from "../bin/build-diya-gl-spec.js";
import { ACCOUNT_CODES, longCodeOf } from "../lib/account-codes.js";
import { COST_KIND_TABLE } from "../lib/diya-gl-cost-kinds.js";
import { parseDiyaGlData, readDiyaGlFiles } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (path) => readFileSync(resolve(ROOT, path), "utf8");
const FORMAT_DOCUMENT = "web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-docs.md";
const documents = { [FORMAT_DOCUMENT]: read(FORMAT_DOCUMENT), "diya-gl/README.md": read("diya-gl/README.md") };

const examples = Object.entries(documents).flatMap(([file, text]) =>
  [...text.matchAll(/^```(jsonl?|toml)\n([\s\S]*?)^```$/gm)]
    .map(([, language, content], index) => ({ file, language, content, name: `${basename(file)} example ${index + 1}, ${language},` }))
    .filter(({ language, content }) => language !== "json" || !JSON.parse(content).$schema),
);
const lineExamples = examples.filter(({ language }) => language !== "toml");
const bookExamples = examples.filter(({ language }) => language === "toml");

// A book that declares every account of its product's chart, as book.toml text.
function bookText(product, chart) {
  const accounts = {};
  for (const { longCode, name, chartTable } of ACCOUNT_CODES[chart]) {
    if (chartTable !== null) (accounts[chartTable] ??= {})[longCode] = { accountMainDescription: name };
  }
  return stringifyTOML({
    documentInfo: {
      "entriesType": "journal",
      "diya-gl:formatVersion": "diya-gl/5",
      "periodCoveredStart": "2025-04-01",
      "periodCoveredEnd": "2026-03-31",
      "defaultCurrency": "GBP",
    },
    entityInformation: { "organizationIdentifier": "Harbour Trading", "diya-gl:product": product },
    accounts,
  });
}
const SELF_EMPLOYED_BOOK = bookText("SelfEmployed", "se");
const COMPANY_BOOK = bookText("Company", "ltd");

// The sale that the example of a bank match settles.
const LINES_BESIDE = {
  "TXN-0064": [
    { entryNumber: "TXN-0053", sourceJournalID: "sales", postingDate: "2025-04-20", accountMainID: "sales-product-a", amount: 2400 },
  ],
};

function open(book, lines) {
  const text = lines.map((line) => JSON.stringify(line)).join("\n");
  const saved = readDiyaGlFiles(book, text);
  expect(validateBook(saved.book)).toEqual({ valid: true, errors: [] });
  expect(validateLines(saved.lines, saved.book)).toEqual({ valid: true, errors: [] });
  return { saved, opened: parseDiyaGlData(book, text) };
}

const accountsNamed = (line) => [line.accountMainID, line["diya-gl:bankAccountID"]];

describe("the examples in the format's documents", () => {
  it("are of all three kinds", () => {
    expect(lineExamples.length).toBeGreaterThan(9);
    expect(bookExamples.length).toBeGreaterThan(9);
  });

  it.each(lineExamples)("$name opens as a line of a book", ({ language, content }) => {
    const lines = language === "json" ? [JSON.parse(content)] : content.trim().split("\n").map(JSON.parse);
    const beside = lines.flatMap(({ entryNumber }) => LINES_BESIDE[entryNumber] ?? []);
    const { opened } = open(SELF_EMPLOYED_BOOK, [...lines, ...beside]);
    for (const line of lines) {
      const read = opened.lines.find(({ entryNumber }) => entryNumber === line.entryNumber);
      expect(accountsNamed(read)).toEqual(accountsNamed(line));
      expect(line.accountMainID).not.toMatch(/^\d/);
    }
  });

  it.each(bookExamples)("$name opens as a book, or as part of one", ({ content }) => {
    const isWholeBook = content.includes("[documentInfo]");
    const { saved, opened } = open(
      isWholeBook ? content : `${content.includes("[[directors]]") ? COMPANY_BOOK : SELF_EMPLOYED_BOOK}\n${content}`,
      [],
    );
    expect(saved.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(opened.book.accounts).toMatchObject(saved.book.accounts);
    expect(content).not.toMatch(/^(accountMainID|bankAccountID) = "\d|^\[accounts\.\w+\."?\d/m);
  });
});

// The rows of the first table after a heading, each cell without its code marks.
function tableAfter(marker) {
  const text = documents[FORMAT_DOCUMENT];
  const [table] = /(?:^\|.*\n)+/m.exec(text.slice(text.indexOf(marker)));
  return table
    .trim()
    .split("\n")
    .map((row) =>
      row
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.replaceAll("`", "").trim()),
    );
}

describe("the format document's tables of accounts", () => {
  it("are as the builder writes them", () => {
    expect(withAccountTables(documents[FORMAT_DOCUMENT])).toBe(documents[FORMAT_DOCUMENT]);
  });

  it("give each old number of each product its long code, and no other", () => {
    const [headings, , ...trade] = tableAfter("<!-- account codes:");
    const [, , ...property] = tableAfter("The accounts for income from property:");
    const products = { ltd: "Company", se: "Self Employed", bst: "Basic Sole Trader", taxi: "Taxi Driver" };
    for (const [chart, product] of Object.entries(products)) {
      const column = headings.indexOf(product);
      const listed = trade.filter((row) => row[column] !== "—").map((row) => [row[0], row[column]]);
      const all = chart === "ltd" ? listed : [...listed, ...property];
      const numbered = ACCOUNT_CODES[chart].filter(({ account, longCode }) => account !== longCode);
      expect(Object.fromEntries(all), product).toEqual(Object.fromEntries(numbered.map(({ account, longCode }) => [account, longCode])));
      expect(all, product).toHaveLength(numbered.length);
    }
  });

  it("give each cost kind the accounts it posts to", () => {
    const [headings, , ...rows] = tableAfter("<!-- cost kinds:");
    expect(headings).toEqual(["Cost kind", "Basic Sole Trader", "Taxi Driver", "Self Employed", "Company"]);
    expect(rows).toEqual(
      COST_KIND_TABLE.map(({ costKind, accounts }) => [
        costKind,
        ...["bst", "taxi", "se", "ltd"].map(
          (chart) => accounts[chart].map((account) => longCodeOf(chart, account) ?? account).join(", ") || "—",
        ),
      ]),
    );
  });
});
