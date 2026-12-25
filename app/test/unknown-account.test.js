// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// unknown-account.test.js — a question on an account that the book does not
// have is refused, by the account's name and with the place that lists the
// accounts, in the library, through the diya-gl command's server and in the
// MCP tools. An account that the book declares, or that its figures work out,
// is answered even when nothing is on it.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { queryLines, trialBalanceReport } from "../lib/book-queries.js";
import { writeBookJson } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { cashFlow, dayBook, nominalLedger } from "../lib/ledger-reports.js";
import { createMethods } from "../lib/mcp/server.js";
import { loadTaxDataForBook } from "../lib/product-workbook.js";
import { yearEndPostings } from "../lib/posting-rules.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const company = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
const driver = loadDiyaGlData(resolve(ROOT, "examples", "sp-sixty-driving", "bst"));
const taxData = await loadTaxDataForBook(company.book);

const dir = mkdtempSync(join(tmpdir(), "unknown-account-"));
const bookFile = join(dir, "book.json");
writeFileSync(bookFile, writeBookJson(company.book, company.lines));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const IN_THE_BOOK = "The accounts table of the book lists the accounts it has.";
const IN_THE_TOOLS = "The chart tool lists the accounts it has.";
const OLD_RENT = 'The book has no account "5200". 5200 is rent-and-rates now.';
const OLD_BANK = 'The book has no account "1200". 1200 is current-account now.';

describe("the library", () => {
  const { book, lines } = company;

  it("refuses lines on an account the book does not have, and names an old number's long code", () => {
    expect(() => queryLines(book, lines, { accountMainID: "5200" })).toThrow(`${OLD_RENT} ${IN_THE_BOOK}`);
    expect(() => queryLines(book, lines, { accountMainID: "rent" })).toThrow(`The book has no account "rent". ${IN_THE_BOOK}`);
    expect(() => queryLines(book, lines, { accountMainID: ["5200", "rent-and-rates", "rent"] })).toThrow(
      `The book has no accounts "5200" or "rent". 5200 is rent-and-rates now. ${IN_THE_BOOK}`,
    );
  });

  it("names the long code that the number has on the book's own chart", () => {
    expect(() => queryLines(driver.book, driver.lines, { accountMainID: "5200" })).toThrow("5200 is car-hire now.");
  });

  it("refuses the nominal ledger and the trial balance of such an account", () => {
    expect(() => nominalLedger(book, lines, "1200")).toThrow(`${OLD_BANK} ${IN_THE_BOOK}`);
    expect(() => trialBalanceReport(book, lines, taxData, { account: "1200" })).toThrow(`${OLD_BANK} ${IN_THE_BOOK}`);
  });

  it("refuses the cash book and the cash flow of a bank account the book does not have", () => {
    expect(() => dayBook(book, lines, "bank", { bankAccountID: "1200" })).toThrow(OLD_BANK);
    expect(() => cashFlow(book, lines, { bankAccountID: "rent-and-rates" })).toThrow('The book has no account "rent-and-rates".');
  });

  it("answers an account the book declares with nothing on it", () => {
    const accounts = { ...book.accounts, purchases: { ...book.accounts.purchases, "equipment-hire": { accountMainDescription: "Hire" } } };
    const quiet = lines.filter((line) => line.accountMainID !== "equipment-hire");
    expect(queryLines({ ...book, accounts }, quiet, { accountMainID: "equipment-hire" })).toMatchObject({ count: 0, lines: [] });
    expect(nominalLedger({ ...book, accounts }, quiet, "equipment-hire")).toMatchObject({ closingBalance: 0, rows: [] });
  });

  it("answers an account that a line is on and the book does not declare", () => {
    const [first] = lines.filter((line) => line.sourceJournalID === "purchases");
    const odd = [...lines, { ...first, entryNumber: "ODD-1", accountMainID: "7777" }];
    expect(queryLines(book, odd, { accountMainID: "7777" }).count).toBe(1);
  });

  it("answers the accounts that the engine works out, which no book declares", () => {
    const yearEnd = yearEndPostings(book, lines, taxData);
    for (const account of ["corporation-tax-charge", "plant-and-machinery-depreciation", "stock-movement"]) {
      expect(nominalLedger(book, lines, account, { yearEndPostings: yearEnd }).account).toBe(account);
      expect(trialBalanceReport(book, lines, taxData, { account }).accountLines.account).toBe(account);
      expect(queryLines(book, lines, { accountMainID: account }).count).toBe(0);
    }
    const everyAccount = trialBalanceReport(book, lines, taxData).accounts.map((row) => row.account);
    for (const account of everyAccount) expect(trialBalanceReport(book, lines, taxData, { account }).accountLines.account).toBe(account);
  });
});

// Each question on an old number, as a tool call and the refusal it gets.
const QUESTIONS = [
  ["lines", { accountMainID: "5200" }, `${OLD_RENT} ${IN_THE_TOOLS}`],
  ["trial_balance", { account: "1200" }, `${OLD_BANK} ${IN_THE_TOOLS}`],
  ["trial_balance", { account: "1200", asAt: "2025-12-31" }, `${OLD_BANK} ${IN_THE_TOOLS}`],
  ["ledger", { report: "nominal", account: "1200" }, `${OLD_BANK} ${IN_THE_TOOLS}`],
  ["ledger", { report: "dayBook", journal: "bank", bankAccountID: "1200" }, `${OLD_BANK} ${IN_THE_TOOLS}`],
];

describe("the MCP tools", () => {
  const methods = createMethods();
  const call = (name, args) => methods["tools/call"]({ name, arguments: args });
  beforeAll(() => call("extract_book", { path: bookFile }));

  it.each(QUESTIONS)("%s refuses %j and points to the chart tool", async (name, args, refusal) => {
    await expect(call(name, args)).rejects.toThrow(refusal);
  });

  it("answer the same questions by the long code", async () => {
    expect((await call("lines", { accountMainID: "rent-and-rates" })).structuredContent).toHaveProperty("count");
    expect((await call("trial_balance", { account: "current-account" })).structuredContent.accountLines.rows.length).toBeGreaterThan(0);
    expect((await call("ledger", { report: "nominal", account: "corporation-tax-charge" })).structuredContent.rows).toHaveLength(1);
  });
});

describe("the server that the diya-gl command starts", () => {
  let server;
  const waiting = new Map();
  const ask = (id, method, params) =>
    new Promise((done) => {
      waiting.set(id, done);
      server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

  beforeAll(async () => {
    server = spawn(process.execPath, [resolve(ROOT, "app", "bin", "diya-gl-mcp.js")], { stdio: ["pipe", "pipe", "inherit"] });
    createInterface({ input: server.stdout }).on("line", (text) => {
      const answer = JSON.parse(text);
      waiting.get(answer.id)?.(answer);
    });
    await ask("load", "tools/call", { name: "extract_book", arguments: { path: bookFile } });
  }, 60000);
  afterAll(() => server.kill());

  it.each(QUESTIONS)("%s refuses %j in the error it sends back", async (name, args, refusal) => {
    const answer = await ask(`${name} ${JSON.stringify(args)}`, "tools/call", { name, arguments: args });
    expect(answer.result).toBeUndefined();
    expect(answer.error.message).toBe(refusal);
  });
});
