// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-roll-forward.test.js — the MCP server's roll_forward tool and the
// roll-forward command: the next year of a book opens on the balances the
// year closed on, its lines hold only the opening entries, and no book check
// fails.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";

import { createMethods } from "../lib/mcp/server.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward, rollForwardChecks, rolledYearEnd } from "../lib/diya-gl-roll-forward.js";
import { taxTablesForProduct } from "../lib/xlsx-exporter.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { deriveVatReturn } from "../lib/derivations/vat-return.js";
import { deadlinesOf } from "../lib/diya-gl-deadlines.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const example = (path) => loadDiyaGlData(resolve(ROOT, "examples", path));
const rateData = (name) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));

async function callTool(name, args, methods = createMethods()) {
  const response = await methods["tools/call"]({ name, arguments: args });
  return response.structuredContent;
}

const failing = (checks) => checks.filter((check) => check.result === "fail");
const lineOn = (lines, account) => lines.filter((line) => line.sourceJournalID === "journal" && line.accountMainID === account);

describe("roll_forward on BrickWork Pro Ltd", async () => {
  const prior = example("brickwork-pro/ltd-nonvat");
  const rolled = await callTool("roll_forward", prior);

  it("moves the year to 2026-04-01 to 2027-03-31 with that year's rates, keeping the associated companies", () => {
    expect(rolled.book.documentInfo.periodCoveredStart).toBe("2026-04-01");
    expect(rolled.book.documentInfo.periodCoveredEnd).toBe("2027-03-31");
    const tables = taxTablesForProduct(rateData("ltd-2026"), "ltd");
    expect(rolled.book.tax).toEqual({ ...tables, corporationTax: { ...tables.corporationTax, associatedCompanies: 0 } });
  });

  it("holds only the opening journal and the bank's brought-forward lines, all dated 2026-04-01", () => {
    expect(rolled.lines.length).toBeGreaterThan(0);
    for (const line of rolled.lines) {
      expect(line.postingDate).toBe("2026-04-01");
      if (line.sourceJournalID === "journal") expect(line.documentReference).toBe("OB-001");
      else {
        expect(line.sourceJournalID).toBe("bank");
        expect(line["diya-gl:bankCode"]).toBe("BC");
      }
    }
    const debits = rolled.lines.filter((line) => line.sourceJournalID === "journal" && line.debitCreditCode === "D");
    const credits = rolled.lines.filter((line) => line.sourceJournalID === "journal" && line.debitCreditCode === "C");
    const total = (lines) => Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100);
    expect(total(debits)).toBe(total(credits));
  });

  it("splits the 726.70 of tax and social security into the CIS and the PAYE owed", () => {
    const published = rolled.rollChecks.find((check) => check.key === "section/opening-balance-sheet/taxation-and-social-security");
    expect(published).toEqual({ key: published.key, expected: 726.7, actual: 726.7, result: "pass" });
    expect(lineOn(rolled.lines, "cis-liability")).toEqual([expect.objectContaining({ debitCreditCode: "C", amount: 600 })]);
    expect(lineOn(rolled.lines, "paye-and-ni-liability")).toEqual([expect.objectContaining({ debitCreditCode: "C", amount: 126.7 })]);
  });

  it("opens each bank account on its own balance, the unmatched sweep landing on the savings account", () => {
    const banks = rolled.lines.filter((line) => line.sourceJournalID === "bank");
    expect(banks.map((line) => [line["diya-gl:bankAccountID"], line.debitCreditCode, line.amount])).toEqual([
      ["current-account", "C", 3819.3],
      ["savings-account", "D", 15000],
    ]);
    expect(rolled.book.accounts.bank["savings-account"]).toEqual({ accountMainDescription: "Savings account", accountType: "bank" });
  });

  it("carries the van at cost less a year's depreciation, and the debtors and creditors listings", () => {
    expect(rolled.book.fixedAssets).toEqual([
      {
        assetID: "FA-VAN-001",
        class: "motorVehicles",
        description: "Ford Transit Custom van",
        cost: 12000,
        acquiredDate: "2025-09-01",
        accumulatedDepreciation: 1200,
        taxWrittenDownValue: 0,
      },
    ]);
    expect(rolled.book.stock.openingValue).toBe(2500);
    expect(rolled.book.debtors.every((entry) => entry.timing === "opening")).toBe(true);
    expect(rolled.book.debtors.map((entry) => entry.invoice)).toEqual(["INV-1510", "INV-1520"]);
    expect(rolled.book.creditors.map((entry) => entry.invoice)).toEqual(["VF-2603", "JW-2603", "SH-2603", "TP-2603"]);
  });

  it("opens every figure of the opening balance sheet on the published balance sheet it closed on", () => {
    expect(rolled.rollChecks.map((check) => check.key)).toEqual([
      "section/opening-balance-sheet/tangible-assets-net-book-value",
      "section/opening-balance-sheet/stock-at-cost",
      "section/opening-balance-sheet/trade-debtors",
      "section/opening-balance-sheet/cash-and-bank-balances",
      "section/opening-balance-sheet/trade-creditors",
      "section/opening-balance-sheet/corporation-tax",
      "section/opening-balance-sheet/taxation-and-social-security",
      "section/opening-balance-sheet/directors-loan-account",
      "section/opening-balance-sheet/called-up-share-capital",
      "section/opening-balance-sheet/retained-profit-and-loss-account",
      "section/opening-balance-sheet/accuracy-check",
      "openingJournal.retained-earnings",
      "cell/Financialaccounts.xlsx!PubP&L!B9",
      "cell/Financialaccounts.xlsx!PubP&L!B16",
      "cell/Financialaccounts.xlsx!PubP&L!B18",
      "cell/Financialaccounts.xlsx!PubP&L!B44",
      "cell/Financialaccounts.xlsx!PubP&L!B46",
      "cell/Financialaccounts.xlsx!PubP&L!B49",
      "cell/Financialaccounts.xlsx!PubP&L!B50",
      "cell/Financialaccounts.xlsx!PubP&L!B51",
      "cell/Financialaccounts.xlsx!PubP&L!B52",
      "cell/Financialaccounts.xlsx!PubP&L!B54",
    ]);
    expect(failing(rolled.rollChecks)).toEqual([]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
    expect(validateBook(rolled.book).valid).toBe(true);
    expect(validateLines(rolled.lines, rolled.book).valid).toBe(true);
  });

  it("fails exactly the checks a dropped opening line moves", async () => {
    const withoutCis = rolled.lines.filter((line) => !(line.sourceJournalID === "journal" && line.accountMainID === "cis-liability"));
    expect(withoutCis.length).toBe(rolled.lines.length - 1);
    const { report } = await callTool("report", { book: rolled.book, lines: withoutCis });
    const priorReport = (await callTool("report", prior)).report;
    const checks = rollForwardChecks({
      priorBook: prior.book,
      priorLines: prior.lines,
      priorReport,
      rolledBook: rolled.book,
      rolledReport: report,
    });
    expect(failing(checks)).toEqual([
      { key: "section/opening-balance-sheet/taxation-and-social-security", expected: 726.7, actual: 126.7, result: "fail" },
      { key: "section/opening-balance-sheet/accuracy-check", expected: 0, actual: 600, result: "fail" },
    ]);
  });

  it("fails only the retained earnings pair when the opening journal brings forward a different reserve on retained-earnings", async () => {
    const priorReport = (await callTool("report", prior)).report;
    const moved = rolled.lines.map((line) =>
      line.sourceJournalID === "journal" && line.accountMainID === "retained-earnings" ? { ...line, amount: line.amount + 100 } : line,
    );
    const checks = rollForwardChecks({
      priorBook: prior.book,
      priorLines: prior.lines,
      priorReport,
      rolledBook: rolled.book,
      rolledReport: rolled.report,
      rolledLines: moved,
    });
    const pair = checks.find((check) => check.key === "openingJournal.retained-earnings");
    expect(failing(checks)).toEqual([{ ...pair, actual: pair.expected + 100, result: "fail" }]);
  });

  it("keeps the director's, employees' and member's dates as days through a JSON round trip", () => {
    const book = JSON.parse(JSON.stringify(rolled.book));
    expect(book.directors.map((director) => director.appointed)).toEqual(["2019-06-01"]);
    expect(book.employees.map((employee) => employee.startDate)).toEqual(["2019-06-01", "2023-03-15"]);
    expect(book.members.map((member) => member.acquiredDate)).toEqual(["2019-06-01"]);
    expect(validateBook(book).valid).toBe(true);
  });

  it("loads the next year into the session, so a second roll starts from it", async () => {
    const methods = createMethods();
    await callTool("roll_forward", prior, methods);
    const second = await callTool("roll_forward", {}, methods);
    expect(second.book.documentInfo.periodCoveredEnd).toBe("2028-03-31");
    expect(failing(second.rollChecks)).toEqual([]);
    expect(second.bookChecks.summary.fail).toBe(0);
  });
});

describe("roll_forward on Precision Code Ltd", async () => {
  const prior = example("precision-code-ltd/full");
  const rolled = await callTool("roll_forward", prior);

  it("clears the dividends, carries the loans and hire purchase owed on long term creditors and the agreements still running, and passes every check", () => {
    expect(prior.book.dividends.length).toBeGreaterThan(0);
    expect(rolled.book.dividends).toBeUndefined();
    expect(rolled.book.hpAgreements.map((agreement) => agreement.agreementID)).toEqual(["HP-2025-01", "HP-2025-02"]);
    expect(lineOn(rolled.lines, "long-term-creditors")).toEqual([expect.objectContaining({ debitCreditCode: "C", amount: 45000 })]);
    expect(failing(rolled.rollChecks)).toEqual([]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });

  it("carries each asset still held with its own cost, depreciation and tax written-down value, and drops the one sold", () => {
    const ids = rolled.book.fixedAssets.map((asset) => asset.assetID);
    expect(ids).not.toContain("LTD-FA-1");
    const nbv = rolled.book.fixedAssets.reduce((sum, asset) => sum + asset.cost - asset.accumulatedDepreciation, 0);
    expect(Math.round(nbv * 100) / 100).toBe(208990);
  });
});

describe("roll_forward on the Company example with a pay run", async () => {
  const prior = example("brickwork-pro-payroll/ltd");
  const rolled = await callTool("roll_forward", prior);

  it("opens the pension contributions still owed on pension-contributions-due, not on the deductions from wages, and passes every check", () => {
    const march = prior.lines
      .filter((line) => line.sourceJournalID === "payroll" && line["diya-gl:taxMonth"] === 12)
      .reduce((sum, line) => sum + (line["diya-gl:pensionEmployee"] || 0) + (line["diya-gl:pensionEmployer"] || 0), 0);
    expect(march).toBeGreaterThan(0);
    expect(lineOn(rolled.lines, "pension-contributions-due")).toEqual([expect.objectContaining({ debitCreditCode: "C", amount: march })]);
    expect(lineOn(rolled.lines, "wage-deductions-due")).toEqual([]);
    expect(rolled.book.accounts.liabilities["pension-contributions-due"]).toEqual({ accountMainDescription: "Pension contributions due" });
    expect(failing(rolled.rollChecks)).toEqual([]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });
});

describe("roll_forward on a Company book holding every register account", () => {
  const prior = example("precision-code-ltd/full");
  const openingLine = (number, account, side, amount) => ({
    entryNumber: `TXN-9${number}`,
    lineNumber: 40 + number,
    sourceJournalID: "journal",
    postingDate: "2025-04-01",
    accountMainID: account,
    debitCreditCode: side,
    amount,
    documentType: "journal",
    documentReference: "OB-001",
    detailComment: "Opening balances",
    lineItemComment: "Opening balance",
    taxCode: "OS",
    taxRate: 0,
  });
  const declare = (book, entries) => {
    for (const [table, account, description] of entries) {
      book.accounts[table] ??= {};
      book.accounts[table][account] = { accountMainDescription: description };
    }
  };
  // Opening balances on the six accounts, the retained earnings opening
  // moved by their net so the opening journal still balances.
  const bookHolding = (openingLines, net, extra = () => {}) => {
    const book = structuredClone(prior.book);
    book.entityInformation["diya-gl:accountsFramework"] = "frs102-section-1a";
    book.members[0].amountUnpaid = 40;
    declare(book, [
      ["assets", "intangible-assets", "Intangible assets"],
      ["assets", "long-term-debtors", "Long term debtors"],
      ["assets", "share-capital-not-paid", "Called up share capital not paid"],
      ["liabilities", "provisions-for-liabilities", "Provisions for liabilities"],
    ]);
    extra(book);
    const lines = prior.lines
      .map((line) =>
        line.accountMainID === "retained-earnings" && line.documentReference === "OB-001" ? { ...line, amount: line.amount + net } : line,
      )
      .concat(openingLines);
    return { book, lines };
  };
  const longTermDebtors = openingLine(1, "long-term-debtors", "D", 5000);
  const notPaid = openingLine(2, "share-capital-not-paid", "D", 40);
  const provisions = openingLine(3, "provisions-for-liabilities", "C", 3000);
  const cost = openingLine(5, "intangible-assets", "D", 10000);
  const amortisation = openingLine(6, "intangible-assets", "C", 2000);
  const balance = (lines, account) =>
    lineOn(lines, account).reduce((total, line) => total + (line.debitCreditCode === "D" ? line.amount : -line.amount), 0);

  it("opens each of the six on the balance the year closed on, deferred tax included, and passes every check", async () => {
    const held = bookHolding([longTermDebtors, notPaid, provisions, cost, amortisation], 5000 + 40 + 10000 - 3000 - 2000, (book) => {
      book.intangibleAssets = [
        {
          assetID: "IA-1",
          description: "Licence",
          kind: "other",
          acquiredDate: "2023-04-01",
          cost: 10000,
          accumulatedAmortisation: 2000,
          usefulLifeYears: 5,
        },
      ];
    });
    const rolled = await callTool("roll_forward", held);
    expect(balance(rolled.lines, "long-term-debtors")).toBe(5000);
    expect(balance(rolled.lines, "share-capital-not-paid")).toBe(40);
    expect(balance(rolled.lines, "provisions-for-liabilities")).toBe(-3000);
    expect(balance(rolled.lines, "deferred-tax")).toBeLessThan(0);
    expect(balance(rolled.lines, "intangible-assets")).toBe(10000 - 4000);
    expect(rolled.book.openingBalances).toMatchObject({
      longTermDebtors: 5000,
      shareCapitalNotPaid: 40,
      provisionsForLiabilities: 3000,
      intangibleAssetCost: 10000,
      intangibleAssetAmortisation: 4000,
    });
    expect(rolled.book.openingBalances.deferredTax).toBeGreaterThan(0);
    expect(failing(rolled.rollChecks)).toEqual([]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });

  it("carries an intangible asset that opens on intangible-assets with no register entry, at the closing cost and amortisation", async () => {
    const held = bookHolding([cost, amortisation], 10000 - 2000);
    const rolled = await callTool("roll_forward", held);
    expect(rolled.book.intangibleAssets).toBeUndefined();
    expect(balance(rolled.lines, "intangible-assets")).toBe(8000);
    expect(rolled.book.openingBalances).toMatchObject({ intangibleAssetCost: 10000, intangibleAssetAmortisation: 2000 });
    expect(failing(rolled.rollChecks)).toEqual([]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });
});

describe("roll_forward on the sole trader products", () => {
  it("Self Employed: opens the bank on a brought-forward line, and the stock and schedule on what the year closed on", async () => {
    const rolled = await callTool("roll_forward", example("brickwork-pro/se-nonvat"));
    expect(rolled.book.documentInfo.periodCoveredEnd).toBe("2027-03-31");
    expect(rolled.book.tax).toEqual(taxTablesForProduct(rateData("se-2026-2027"), "se"));
    expect(rolled.lines).toEqual([
      expect.objectContaining({
        sourceJournalID: "bank",
        postingDate: "2026-04-01",
        accountMainID: "current-account",
        debitCreditCode: "D",
        amount: 5256.7,
      }),
    ]);
    expect(rolled.rollChecks.map((check) => [check.key, check.result])).toEqual([
      ["cell/Bank.xlsx!Mar!A1", "pass"],
      ["cell/Cash.xlsx!Mar!A1", "pass"],
      ["cell/Financialaccounts.xlsx!StockControl!AB6", "pass"],
      ["cell/Fixedassets.xlsx!Schedule!E57", "pass"],
      ["cell/Fixedassets.xlsx!Schedule!F1", "pass"],
      ["cell/Fixedassets.xlsx!Schedule!G1", "pass"],
    ]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });

  it("Basic Sole Trader: owed at the start of the year equals owed at the end of the last, with no lines", async () => {
    const rolled = await callTool("roll_forward", example("brickwork-pro/bst-nonvat"));
    expect(rolled.lines).toEqual([]);
    expect(rolled.rollChecks).toEqual([
      { key: "section/debtors-creditors/owed-by-customers-at-start-of-year", expected: 6700, actual: 6700, result: "pass" },
      { key: "section/debtors-creditors/owed-to-suppliers-at-start-of-year", expected: 1510, actual: 1510, result: "pass" },
      { key: "section/stock/opening-stock", expected: 2500, actual: 2500, result: "pass" },
      { key: "fixedAssets.taxWrittenDownValue", expected: 0, actual: 0, result: "pass" },
    ]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });

  it("Taxi Driver: the register carries the pool the year carried forward", async () => {
    const rolled = await callTool("roll_forward", example("basic-taxi-driver/taxi"));
    expect(rolled.book.documentInfo.periodCoveredEnd).toBe("2027-04-05");
    expect(rolled.lines).toEqual([]);
    expect(rolled.book.fixedAssets).toEqual([
      expect.objectContaining({ assetID: "FA-VEHICLE-001", cost: 8000, taxWrittenDownValue: 6560 }),
    ]);
    expect(rolled.rollChecks).toEqual([{ key: "fixedAssets.taxWrittenDownValue", expected: 6560, actual: 6560, result: "pass" }]);
    expect(rolled.bookChecks.summary.fail).toBe(0);
  });

  it("Taxi Driver: a second roll reaches the year ending 2028-04-05 on the 2027-28 tax tables", async () => {
    const methods = createMethods();
    const first = await callTool("roll_forward", example("basic-taxi-driver/taxi"), methods);
    expect(first.book.documentInfo.periodCoveredEnd).toBe("2027-04-05");
    const second = await callTool("roll_forward", {}, methods);
    expect(second.book.documentInfo.periodCoveredEnd).toBe("2028-04-05");
    expect(failing(second.rollChecks)).toEqual([]);
    expect(second.bookChecks.summary.fail).toBe(0);
  });
});

describe("roll_forward's advertisement", () => {
  it("names the questions it answers", async () => {
    const { tools } = await createMethods()["tools/list"]();
    expect(tools.find((entry) => entry.name === "roll_forward").description).toMatch(/Answers: .+\?/);
  });
});

describe("rolledYearEnd", () => {
  it("moves the year end on a year, to 28 February from a 29th", () => {
    expect(rolledYearEnd({ documentInfo: { periodCoveredEnd: "2026-03-31" } })).toBe("2027-03-31");
    expect(rolledYearEnd({ documentInfo: { periodCoveredEnd: "2028-02-29" } })).toBe("2029-02-28");
  });
});

describe("diya-gl roll-forward", () => {
  it("writes the next year and its roll checks, and exits 0 when every check passes", () => {
    const outputDir = mkdtempSync(join(tmpdir(), "diya-gl-roll-forward-"));
    try {
      execFileSync(
        process.execPath,
        [
          resolve(ROOT, "app", "bin", "roll-forward.js"),
          "--data",
          resolve(ROOT, "examples", "brickwork-pro", "ltd-nonvat"),
          "--output-dir",
          outputDir,
        ],
        { encoding: "utf8" },
      );
      const book = parseTOML(readFileSync(join(outputDir, "book.toml"), "utf8"));
      expect(new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10)).toBe("2027-03-31");
      const lines = readFileSync(join(outputDir, "lines.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      expect(lines.every((line) => line.postingDate === "2026-04-01")).toBe(true);
      const rollChecks = JSON.parse(readFileSync(join(outputDir, "rollchecks.json"), "utf8"));
      expect(failing(rollChecks)).toEqual([]);
      const bookchecks = JSON.parse(readFileSync(join(outputDir, "bookchecks.json"), "utf8"));
      expect(failing(bookchecks)).toEqual([]);
    } finally {
      rmSync(outputDir, { recursive: true, force: true });
    }
  }, 60000);

  it("prints the usage and exits 1 without an output directory", () => {
    let failure;
    try {
      execFileSync(process.execPath, [resolve(ROOT, "app", "bin", "roll-forward.js"), "--data", "examples/brickwork-pro/ltd-nonvat"], {
        encoding: "utf8",
        stdio: "pipe",
      });
    } catch (error) {
      failure = error;
    }
    expect(failure.status).toBe(1);
    expect(failure.stderr).toContain("Usage: diya-gl roll-forward --data");
    expect(failure.stderr).toMatch(/Answers: .+\?/);
  }, 30000);
});

describe("roll_forward on a partnership book", async () => {
  const prior = loadDiyaGlData(resolve(ROOT, "app", "test", "fixtures", "partnership"));
  const rolled = await callTool("roll_forward", prior);

  it("opens each continuing partner on their closing capital and current accounts and drops the partner who left", () => {
    expect(rolled.book.partners.map((partner) => [partner.partnerID, partner.capitalOpening, partner.currentOpening])).toEqual([
      ["P1", 10000, 7198],
      ["P3", 5000, -1639.39],
    ]);
    expect(rolled.book.entityInformation["diya-gl:businessStructure"]).toBe("partnership");
    expect(validateBook(rolled.book).valid).toBe(true);
  });

  it("checks each opening against the year's partners' accounts, and fails a partner's opening moved by five pence", async () => {
    const priorReport = (await callTool("report", prior)).report;
    const partnerChecks = rolled.rollChecks.filter((check) => check.key.startsWith("partners/"));
    expect(partnerChecks.map((check) => [check.key, check.result])).toEqual([
      ["partners/P1/capitalOpening", "pass"],
      ["partners/P1/currentOpening", "pass"],
      ["partners/P3/capitalOpening", "pass"],
      ["partners/P3/currentOpening", "pass"],
    ]);
    const moved = {
      ...rolled.book,
      partners: rolled.book.partners.map((partner) =>
        partner.partnerID === "P1" ? { ...partner, currentOpening: partner.currentOpening + 0.05 } : partner,
      ),
    };
    const checks = rollForwardChecks({
      priorBook: prior.book,
      priorLines: prior.lines,
      priorReport,
      rolledBook: moved,
      rolledReport: rolled.report,
    });
    expect(failing(checks.filter((check) => check.key.startsWith("partners/"))).map((check) => check.key)).toEqual([
      "partners/P1/currentOpening",
    ]);
  });
});

describe("a book whose flat rate percentage changes in the year", () => {
  const entityAfter = async (periods) => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
    Object.assign(book.entityInformation, { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePeriods": periods });
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2026.toml"), "utf8"));
    const { entityInformation } = rollForward(book, lines, rateData).book;
    return ["Scheme", "Percent", "Periods"].map((field) => entityInformation[`diya-gl:vatFlatRate${field}`]);
  };

  it("opens the next year on the last percentage, and off the scheme when the business has left", async () => {
    const changed = await entityAfter([
      { from: "2025-04-01", percent: 11.5 },
      { from: "2025-10-01", percent: 12.5 },
    ]);
    expect(changed).toEqual([true, 12.5, undefined]);
    const left = await entityAfter([
      { from: "2025-04-01", percent: 9 },
      { from: "2025-10-01", percent: 0 },
    ]);
    expect(left).toEqual([false, undefined, undefined]);
  });
});

describe("a book whose VAT table declares the Flat Rate Scheme", () => {
  const rolledWith = (vat, entity = {}) => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
    book.tax = { ...book.tax, vat: { ...book.tax?.vat, ...vat } };
    Object.assign(book.entityInformation, entity);
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2026.toml"), "utf8"));
    return rollForward(book, lines, rateData).book;
  };

  it("keeps the scheme and its percentage there, beside the next year's rates", async () => {
    const book = rolledWith({ flatRateScheme: true, flatRatePercentage: 0.125 });
    expect(book.tax.vat).toEqual({ ...rolledWith({}).tax.vat, flatRateScheme: true, flatRatePercentage: 0.125 });
    expect(book.entityInformation["diya-gl:vatFlatRateScheme"]).toBeUndefined();
    expect(validateBook(book).errors).toEqual([]);
    const sale = {
      sourceJournalID: "sales",
      accountMainID: "sales-product-a",
      amount: 1200,
      taxCode: "S",
      taxRate: 0.2,
      entryNumber: "S-1",
    };
    const answer = await deriveVatReturn(book, [{ ...sale, postingDate: "2026-05-01" }], { periodEnd: "2026-06-30" });
    expect([answer.scheme, answer.boxes.box1]).toEqual(["flat-rate", 150]);
  });

  it("keeps a scheme with no percentage, so that the next year's return is refused too", async () => {
    const book = rolledWith({ flatRateScheme: true });
    await expect(deriveVatReturn(book, [], { periodEnd: "2026-06-30" })).rejects.toThrow(/states no flat rate percentage/);
  });

  it("keeps the word of a business that left the scheme", async () => {
    const book = rolledWith({ flatRateScheme: true, flatRatePercentage: 0.125 }, { "diya-gl:vatFlatRateScheme": false });
    expect((await deriveVatReturn(book, [], { periodEnd: "2026-06-30" })).scheme).toBe("standard");
  });
});

describe("a book whose VAT table says when its VAT periods end", () => {
  const isoOf = (value) => new Date(value).toISOString().slice(0, 10);
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));
  const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2026.toml"), "utf8"));
  const withPeriods = (vat) => {
    const { "diya-gl:vatStaggerGroup": _group, ...documentInfo } = book.documentInfo;
    return { ...book, documentInfo, tax: { ...book.tax, vat: { ...book.tax?.vat, ...vat } } };
  };
  const vatPeriodEnds = (of) =>
    deadlinesOf(of, { years: [0] })
      .filter((deadline) => deadline.kind === "vatReturn")
      .map((deadline) => deadline.periodEnd);
  const rolledOf = (vat) => rollForward(withPeriods(vat), lines, rateData).book;

  it.each([
    [1, ["2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31"]],
    [2, ["2026-04-30", "2026-07-31", "2026-10-31", "2027-01-31"]],
    [3, ["2026-05-31", "2026-08-31", "2026-11-30", "2027-02-28"]],
  ])("keeps stagger group %d and the next year's VAT deadlines", (staggerGroup, ends) => {
    const rolled = rolledOf({ staggerGroup });
    expect(rolled.tax.vat.staggerGroup).toBe(staggerGroup);
    expect(vatPeriodEnds(rolled)).toEqual(ends);
    expect(validateBook(rolled).errors).toEqual([]);
  });

  it.each([
    ["2025-05-31", "2026-05-31"],
    ["2025-11-30", "2026-05-31"],
    ["2026-02-28", "2026-05-31"],
    ["2025-06-30", "2026-06-30"],
  ])("moves a first period that ends on %s to the next year's first, %s", (firstPeriodEnd, next) => {
    const rolled = rolledOf({ firstPeriodEnd });
    expect(isoOf(rolled.tax.vat.firstPeriodEnd)).toBe(next);
    expect(vatPeriodEnds(rolled)[0]).toBe(next);
    expect(validateBook(rolled).errors).toEqual([]);
  });

  it("says nothing of them when the book does not", () => {
    expect(vatPeriodEnds(rolledOf({}))).toEqual([]);
  });
});
