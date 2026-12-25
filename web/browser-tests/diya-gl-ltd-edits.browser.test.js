// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-ltd-edits.browser.test.js
//
// The Limited Company page's edit path, undo stack and settlement helper,
// driven through the page itself -- diya-gl-bst-edits.browser.test.js and
// diya-gl-se-edits.browser.test.js's own proofs, carried over to the four-file
// bank book and the payroll/business-details fields only a Company carries.
//
// No example is registered for Ltd yet (LT-T10), so the featured book
// reaches the page the way diya-gl-ltd-page.browser.test.js's own package
// does: a diya-gl zip built straight from examples/precision-code-ltd/full,
// dropped on the empty state.
//
// E1 anchors each edit in a figure the page renders (the P&L's own annual
// row, the Trial Balance's bank echo, OpenAccounts), and every edit's
// downloaded report.json is checked byte for byte against applyNamedEdit
// (bst/se's edits) or this file's own applyNamedLtdBookEdit (a book-field
// edit, which touches no line) running the same edit in Node over the same
// book. The page always resolves the year's rates through
// loadTaxDataForBook, so every Node-side comparison passes that in rather
// than the imprecise book.toml [tax] reading r-sources.js falls back to --
// diya-gl-se-edits.browser.test.js's own advancedTaxData() comment explains
// why the two would otherwise disagree on every depreciation-dependent cell.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { applyNamedEdit } from "./r-sources.js";
import { loadDiyaGlData, diyaGlToScenario } from "../../app/lib/diya-gl-loader.js";
import { calculateFromDiyaGl } from "../../app/lib/diya-gl-calculator.js";
import { calculateExpectedTax } from "../../app/lib/tax/income-tax.js";
import { buildReportDocument, serializeReportDocument } from "../../app/lib/report-serializer.js";
import { productModule } from "../../app/lib/products.js";
import { loadTaxDataForBook } from "../../app/lib/product-workbook.js";
import { addSaleLine, addPurchaseLine, addBankLine } from "../../app/lib/diya-gl-edits.js";
import { changePayrollLine } from "../../app/lib/diya-gl-edits-ltd.js";
import { bankLayout, BANK_ACCOUNT_FILES } from "../../app/lib/ltd-layout.js";
import { LTD_WARNINGS } from "../../app/lib/book-checks/ltd.js";
import { checksTab, yearTab, downloadFromBookTab, openView, lineName } from "./diya-gl-views.js";

const ROOT = process.cwd();

const DESKTOP_LANDSCAPE = { width: 1440, height: 900 };
const LTD_FULL_DIR = "examples/precision-code-ltd/full";

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startEmbeddedServer();
  baseUrl = server.accountingUrl;
  closeServer = server.close;
});

test.beforeEach(async ({ context }) => {
  await signInToSubmit(context);
});

test.afterAll(async () => {
  await closeServer();
});

// ── Getting a book onto the page ───────────────────────────────────────────

async function diyaGlZipOf(bookDir) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(ROOT, bookDir, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(ROOT, bookDir, "lines.jsonl")));
  zip.file("report.json", "{}\n");
  return zip.generateAsync({ type: "nodebuffer" });
}

// The same synthetic-drop upload diya-gl-se-equivalence.browser.test.js and
// diya-gl-ltd-page.browser.test.js both use: a File built from the zip
// bytes, dropped on the empty state, the same door the page's own diya-gl
// upload goes through.
async function dropFile(page, bytes, name) {
  const base64 = bytes.toString("base64");
  await page.evaluate(
    ({ base64, name }) => {
      const binary = atob(base64);
      const array = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) array[i] = binary.charCodeAt(i);
      const file = new File([array], name, { type: "application/zip" });
      const dt = new DataTransfer();
      dt.items.add(file);
      const target = document.querySelector(".empty-state") || document.body;
      target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    },
    { base64, name },
  );
}

async function openFull(page) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
  await dropFile(page, await diyaGlZipOf(LTD_FULL_DIR), "precision-code-ltd-full.zip");
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

// A fresh Ltd book carries no settlements at all, so one crafted half is the
// only suggestion of its kind on the card -- se-edits' own
// openNewSeBook/settleTestBook pattern, over Ltd's own new-book form.
async function openNewLtdBook(page, businessName) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#new-book-name").fill(businessName);
  await page.locator("#new-book-year-end").fill("2026-03-31");
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

// ── The Year view's entries grid ───────────────────────────────────────────

// April is the month the fixture opens on and carries entries for, so every
// hand edit below is made in a grid that is already showing.
async function openAprilEntries(page) {
  await yearTab(page);
  await openView(page, "year");
  const april = page.locator('.year-row[data-month="2025-04"]');
  if ((await april.getAttribute("aria-expanded")) !== "true") await april.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  await expect(page.locator("table.entries-table")).toHaveCount(1);
}

async function switchJournal(page, journalId) {
  await yearTab(page);
  await page.locator(`.journal-switch-btn[data-journal-switch="${journalId}"]`).click();
  await expect(page.locator(`table.entries-table[data-journal="${journalId}"]`)).toBeVisible();
}

// Extra keys beyond date/account/detail/amount are the journal's own add
// descriptor fields (direction, code, employee, incomeTax, employeeNI,
// employerNI) -- filled in the order given, which matters for a bank row's
// direction: it has to land before code, since the code select's own
// options are rebuilt off the chosen account and direction.
async function addEntry(page, journal, { date, account, detail, amount, ...descriptorFields }) {
  await yearTab(page);
  const row = page.locator(`.entry-add-row[data-add-journal="${journal}"]`);
  if (date) await row.locator('[data-add-field="date"]').fill(date);
  if (account) await row.locator('[data-add-field="account"]').selectOption(account);
  for (const [field, value] of Object.entries(descriptorFields)) {
    const control = row.locator(`[data-add-field="${field}"]`);
    if ((await control.evaluate((el) => el.tagName)) === "SELECT") await control.selectOption(String(value));
    else await control.fill(String(value));
  }
  if (detail) await row.locator('[data-add-field="detail"]').fill(detail);
  // A sale or purchase in a VAT-registered book takes its amount as the gross, with the code's VAT.
  const amountField = (await row.locator('[data-add-field="gross"]').count()) ? "gross" : "amount";
  await row.locator(`[data-add-field="${amountField}"]`).fill(String(amount));
  await row.locator("[data-add-entry]").click();
  await expect(page.locator(`.entry-add-row[data-add-journal="${journal}"] [data-add-field="${amountField}"]`)).toHaveValue("");
}

async function allChecksPass(page) {
  await expect((await checksTab(page)).locator(".check-item.fail")).toHaveCount(0);
}

// The engine checks' own failing set, read the same way
// diya-gl-warnings.browser.test.js's engineFailingSet does: every
// [data-r-key="check/<label>"] row carrying the fail class.
async function engineFailingLabels(page) {
  const items = (await checksTab(page)).locator(".checks-list .check-item.fail");
  const count = await items.count();
  const labels = [];
  for (let i = 0; i < count; i++) {
    const key = await items.nth(i).getAttribute("data-r-key");
    labels.push(
      String(key)
        .split(" || ")[0]
        .replace(/^check\//, ""),
    );
  }
  return labels.sort();
}

// book.debtors and (Ltd carries no equivalent for creditors) are separate,
// declarative registers no line edit writes to -- editing an existing
// receipt or adding a new sale moves the calculated trade debtors away from
// that static table's own closing figure, which is the one true mismatch
// such an edit leaves (settlement-helpers-ltd.test.js's own
// "sale-from-receipt"/"receipt-for-sale" cases document the same thing).
// This asserts no *other* check moved with it.
async function allChecksPassExcept(page, expectedFailingLabels) {
  await expect((await checksTab(page)).locator(".book-checks-list .check-item.fail")).toHaveCount(0);
  expect(await engineFailingLabels(page)).toEqual(expectedFailingLabels.slice().sort());
}

// Calls window.DiyaGlPage.undo() directly instead of clicking #undo-btn:
// the button's click handler fires undoLastEdit and returns immediately, so
// a plain click can resolve before the recalculation it starts has landed.
// Awaiting the API call waits for the actual recalculation promise instead.
async function undo(page) {
  await page.evaluate(async () => {
    await window.DiyaGlPage.undo();
  });
}

// ── Reading a rendered figure back off the page ────────────────────────────
// The report the page just computed, read the same way
// diya-gl-warnings.browser.test.js's mileage test reads it: the live
// snapshot's own values array, not a second computation of this file's own.

async function reportValue(page, key) {
  return page.evaluate((key) => {
    const entry = window.DIYA_GL_SNAPSHOT.report.values.find((v) => v.key === key);
    if (!entry) throw new Error(`no report value carries the key "${key}"`);
    return Number(entry.value);
  }, key);
}

const B9_SALES = "cell/Financialaccounts.xlsx!MnthP&L!B9";
const B45_NET_PROFIT = "cell/Financialaccounts.xlsx!MnthP&L!B45";
const B18_PAYE_WAGES = "cell/Financialaccounts.xlsx!MnthP&L!B18";
const EJ22_CURRENT_ACCOUNT = "cell/Financialaccounts.xlsx!TrialBalance!EJ22";
const EJ91_AUDIT_ACCURACY = "cell/Financialaccounts.xlsx!TrialBalance!EJ91";
const E2_BUSINESS_NAME = "cell/Financialaccounts.xlsx!OpenAccounts!E2";

// The Book tab's diya-gl zip download, captured and unzipped -- the same
// mechanism diya-gl-se-edits.browser.test.js and diya-gl-ltd-page.browser.test.js
// both use, kept local here so this file does not reach into another
// task's spec for a helper.
async function downloadDiyaGlReport(page) {
  const download = await downloadFromBookTab(page, "DIYA-GL book (.zip)");
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  return zip.file("report.json").async("string");
}

// ── The year's rates, the way the page always resolves them ────────────────

let ltdTaxDataCache;
async function ltdTaxData() {
  if (!ltdTaxDataCache) {
    const { book } = loadDiyaGlData(path.resolve(ROOT, LTD_FULL_DIR));
    ltdTaxDataCache = await loadTaxDataForBook(book);
  }
  return ltdTaxDataCache;
}

// Finding (a)'s own comparison: applyNamedEdit (r-sources.js) only ever
// dispatches a line edit -- it always recalculates over the loaded book's
// own object, so a book-field edit (Business details' entity fields) has no
// way through it. This is the same shape, over a (book) => book edit
// instead, kept local rather than widening r-sources.js's own contract for
// every other spec that imports it.
function applyNamedLtdBookEdit(bookDir, bookEdit, taxData) {
  const { book, lines } = loadDiyaGlData(path.resolve(ROOT, bookDir));
  const newBook = bookEdit(book);
  const productMod = productModule("ltd");

  const scenario = diyaGlToScenario(newBook, lines, "ltd");
  const results = calculateFromDiyaGl(newBook, lines, "ltd", taxData, scenario);
  const mergedScenario = { ...scenario, ...scenario.expected };
  const periodEnd = newBook.documentInfo?.periodCoveredEnd;
  const yearEnd = periodEnd ? new Date(periodEnd).toISOString().slice(0, 10) : null;
  const checks = productMod.checkCompliance({ ...results }, mergedScenario, taxData, calculateExpectedTax, yearEnd, {
    book: newBook,
    lines,
  });

  const document = buildReportDocument({
    packageName: "ltd",
    engine: "js",
    results,
    productMod,
    scenario: mergedScenario,
    checks,
    scenarioName: newBook.documentInfo?.entriesComment,
    yearEnd,
  });

  return { text: serializeReportDocument(document) };
}

// ============================== E1: edits proven against a rendered figure ==============================

test.describe("DIYA-GL Ltd page — E1: an edit moves the figure it should", () => {
  // Precision Code Ltd is VAT-registered, and the Sales sheet's own analysis
  // column strips VAT as a flat gross/1.2 from every turnover line
  // regardless of that line's own taxCode (diya-gl-loader.js's own comment
  // on computeSpreadsheetNetSales) -- so a £400 gross invoice raises the P&L
  // by its net, £333.33. book.debtors is a separate, declarative register no
  // line edit writes to (settlement-helpers-ltd.test.js's own comment on the
  // same fixture): a brand-new, never-banked sale parts it from the
  // calculated trade debtors by the invoice's own gross, the one check this
  // edit is expected to move, until the closing-debtors helper rewrites the
  // listing.
  test("add a sale of X to Product A: browser and Node agree, turnover and profit both rise by X net of VAT, and the closing-debtors helper clears the one check it parts", async ({
    page,
  }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "sales");

    const salesBefore = await reportValue(page, B9_SALES);
    const profitBefore = await reportValue(page, B45_NET_PROFIT);
    const netOfVat = 400 / 1.2;

    const line = {
      entryNumber: "NEW-0001",
      sourceJournalID: "sales",
      postingDate: "2025-04-20",
      accountMainID: "sales-product-a",
      amount: 400,
      documentType: "invoice",
      detailComment: "Extra Product A licence",
      taxCode: "S",
      taxRate: 0.2,
    };
    await addEntry(page, "sales", { date: line.postingDate, account: line.accountMainID, detail: line.detailComment, amount: line.amount });
    await expect(page.locator("#toast")).toContainText("Added a sales entry of £400.00");

    await expect.poll(() => reportValue(page, B9_SALES)).toBeCloseTo(salesBefore + netOfVat, 6);
    await expect.poll(() => reportValue(page, B45_NET_PROFIT)).toBeCloseTo(profitBefore + netOfVat, 6);
    await allChecksPassExcept(page, ["Published balance sheet: trade debtors = closing debtors"]);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(LTD_FULL_DIR, (book, lines) => addSaleLine(book, lines, { line }), "ltd", await ltdTaxData());
    expect(browserReport).toBe(nodeReport.text);

    // The book warning names the gap and offers the helper that lists the
    // unpaid sales as the closing debtors; after Apply every check passes.
    const listing = (await checksTab(page)).locator('[data-book-check="book-ltd-closing-debtors-listing"]');
    await expect(listing).toHaveClass(/warn/);
    await listing.locator("[data-helper-preview]").click();
    await expect(listing.locator(".helper-changes li").first()).toContainText("closing debtor");
    await expect(listing.locator(".helper-changes")).toContainText("closing debtor added");
    await expect(listing.locator(".helper-changes")).not.toContainText("undefined");
    await listing.locator("[data-helper-apply]").click();
    await expect((await checksTab(page)).locator('[data-book-check="book-ltd-closing-debtors-listing"]')).toHaveClass(/pass/);
    await expect.poll(() => engineFailingLabels(page)).toEqual([]);
    await allChecksPassExcept(page, []);
  });

  // The same flat gross/1.2 stripping as the sale above, on the purchases
  // side: a £250 gross invoice lowers the P&L by its net, £208.33. Unlike a
  // sale, this never touches book.debtors, and Ltd carries no equivalent
  // closing-creditors listing check (settlement-helpers-ltd.test.js's own
  // "purchase-from-payment" case notes the same asymmetry) -- every check
  // stays green.
  test("add a purchase of X to Advertising: browser and Node agree, and profit falls by X net of VAT with turnover unchanged", async ({
    page,
  }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "purchases");

    const salesBefore = await reportValue(page, B9_SALES);
    const profitBefore = await reportValue(page, B45_NET_PROFIT);
    const netOfVat = 250 / 1.2;

    const line = {
      entryNumber: "NEW-0001",
      sourceJournalID: "purchases",
      postingDate: "2025-04-15",
      accountMainID: "advertising",
      amount: 250,
      documentType: "invoice",
      detailComment: "Extra advertising",
      taxCode: "S",
      taxRate: 0.2,
    };
    await addEntry(page, "purchases", {
      date: line.postingDate,
      account: line.accountMainID,
      detail: line.detailComment,
      amount: line.amount,
    });
    await expect(page.locator("#toast")).toContainText("Added a purchases entry of £250.00");

    expect(await reportValue(page, B9_SALES)).toBe(salesBefore);
    await expect.poll(() => reportValue(page, B45_NET_PROFIT)).toBeCloseTo(profitBefore - netOfVat, 6);
    await allChecksPass(page);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(LTD_FULL_DIR, (book, lines) => addPurchaseLine(book, lines, { line }), "ltd", await ltdTaxData());
    expect(browserReport).toBe(nodeReport.text);
  });

  // TXN-0044: an Acme Corp receipt on the current account in April,
  // coded DR. Bumping a banked receipt's own amount raises the cash
  // received without touching the invoice it settles, so the calculated
  // trade debtors (invoiced less received) moves away from book.debtors'
  // own static closing figure by the same amount -- the one check this
  // edit is expected to move (the same asymmetry settlement-helpers-ltd.test.js's
  // "sale-from-receipt" and "receipt-for-sale" cases document).
  test("a bank receipt's amount (coded DR) moves the current account's own trial balance echo", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    const entryNumber = "TXN-0044";
    const delta = 250;
    const amountField = page.locator(`.entries-table[data-journal="bank"] tr.entry-row[data-entry="${entryNumber}"] .entry-amount-input`);
    const was = Number((await amountField.inputValue()).replace(/[£,]/g, ""));
    expect(was).toBe(7200);
    const newAmount = was + delta;

    const currentAccountBefore = await reportValue(page, EJ22_CURRENT_ACCOUNT);
    await amountField.fill(String(newAmount));
    await amountField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed " + (await lineName(page, entryNumber)));

    await expect.poll(() => reportValue(page, EJ22_CURRENT_ACCOUNT)).toBe(currentAccountBefore + delta);
    await allChecksPassExcept(page, ["Published balance sheet: trade debtors = closing debtors"]);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(
      LTD_FULL_DIR,
      (book, lines) => lines.map((line) => (line.entryNumber === entryNumber ? { ...line, amount: newAmount } : line)),
      "ltd",
      await ltdTaxData(),
    );
    expect(browserReport).toBe(nodeReport.text);
  });

  // TXN-0026: a WorkSpace Ltd payment on the current account in
  // April, coded CR.
  test("a bank payment's amount (coded CR) moves the current account's own trial balance echo the other way", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    const entryNumber = "TXN-0026";
    const delta = 100;
    const amountField = page.locator(`.entries-table[data-journal="bank"] tr.entry-row[data-entry="${entryNumber}"] .entry-amount-input`);
    const was = Number((await amountField.inputValue()).replace(/[£,]/g, ""));
    expect(was).toBe(1200);
    const newAmount = was + delta;

    const currentAccountBefore = await reportValue(page, EJ22_CURRENT_ACCOUNT);
    await amountField.fill(String(newAmount));
    await amountField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed " + (await lineName(page, entryNumber)));

    await expect.poll(() => reportValue(page, EJ22_CURRENT_ACCOUNT)).toBe(currentAccountBefore - delta);
    await allChecksPass(page);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(
      LTD_FULL_DIR,
      (book, lines) => lines.map((line) => (line.entryNumber === entryNumber ? { ...line, amount: newAmount } : line)),
      "ltd",
      await ltdTaxData(),
    );
    expect(browserReport).toBe(nodeReport.text);
  });

  // changePayrollLine (diya-gl-edits-ltd.js) recomputes net pay and the
  // line's own amount from gross, income tax and employee NI together --
  // more than the entries grid's lone amount field carries -- and no
  // Payroll view exists yet (LT-T8), so this reaches the book the way the
  // BST and SE suites already reach an edit with no dedicated grid
  // affordance: the page's own setLines seam. TXN-0074: Alice Johnson's
  // April salary, £3,500 gross, coded to casual-wages (PAYE wages, MnthP&L!B18).
  test("changePayrollLine through setLines: browser and Node agree, and PAYE wages moves by the gross increase", async ({ page }) => {
    await openFull(page);

    const entryNumber = "TXN-0074";
    const delta = 300;
    const wagesBefore = await reportValue(page, B18_PAYE_WAGES);
    const profitBefore = await reportValue(page, B45_NET_PROFIT);

    const newGross = await page.evaluate(
      async ({ entryNumber, delta }) => {
        const snapshot = window.DIYA_GL_SNAPSHOT;
        const line = snapshot.lines.find((l) => l.entryNumber === entryNumber);
        const newGross = line["diya-gl:grossPay"] + delta;
        const lines = snapshot.lines.map((l) => {
          if (l.entryNumber !== entryNumber) return l;
          const changed = { ...l, "diya-gl:grossPay": newGross };
          changed["diya-gl:netPay"] = newGross - changed["diya-gl:incomeTax"] - changed["diya-gl:employeeNI"];
          changed.amount = newGross;
          return changed;
        });
        await window.DiyaGlPage.setLines(lines, "test: change payroll gross");
        return newGross;
      },
      { entryNumber, delta },
    );

    await expect.poll(() => reportValue(page, B18_PAYE_WAGES)).toBe(wagesBefore + delta);
    await expect.poll(() => reportValue(page, B45_NET_PROFIT)).toBe(profitBefore - delta);
    // changePayrollLine touches only this one line: the extra £300 of gross
    // (income tax and employee NI unchanged) raises net pay by the same
    // £300, and the "W"-coded bank line that pays the month's payroll out
    // does not move with it, so the net wages creditor (Trial Balance EJ29)
    // carries the £300 in the workbook and in the trial balance built from
    // the lines alike, and every check holds.
    await allChecksPassExcept(page, []);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(
      LTD_FULL_DIR,
      (book, lines) => changePayrollLine(book, lines, { entryNumber, grossPay: newGross }),
      "ltd",
      await ltdTaxData(),
    );
    expect(browserReport).toBe(nodeReport.text);
  });

  test("undo restores the downloaded report byte for byte", async ({ page }) => {
    await openFull(page);
    const before = await downloadDiyaGlReport(page);

    await openAprilEntries(page);
    await switchJournal(page, "bank");
    const entryNumber = "TXN-0044";
    const amountField = page.locator(`.entries-table[data-journal="bank"] tr.entry-row[data-entry="${entryNumber}"] .entry-amount-input`);
    const was = Number((await amountField.inputValue()).replace(/[£,]/g, ""));
    await amountField.fill(String(was + 250));
    await amountField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed " + (await lineName(page, entryNumber)));

    const afterEdit = await downloadDiyaGlReport(page);
    expect(afterEdit).not.toBe(before);

    await undo(page);
    await expect(page.locator("#undo-btn")).toHaveClass(/hidden/);
    const afterUndo = await downloadDiyaGlReport(page);
    expect(afterUndo).toBe(before);
  });
});

// ============================== E1: the settlement helper ==============================

test.describe("DIYA-GL Ltd page — E1: the settlement helper previews then applies as one undo step", () => {
  test("make a sale from this receipt: a banked receipt with no sale behind it", async ({ page }) => {
    await openNewLtdBook(page, "Settlement Test Ltd");

    await page.evaluate(async () => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const newLine = {
        "entryNumber": "BREAK-SETTLE-SALE",
        "sourceJournalID": "bank",
        "postingDate": "2025-07-20",
        "accountMainID": "current-account",
        "debitCreditCode": "D",
        "amount": 480,
        "documentType": "bank-statement",
        "documentReference": "BNK-SETTLE-1",
        "detailComment": "Acme Builders",
        "taxCode": "OS",
        "taxRate": 0,
        "diya-gl:bankCode": "DR",
        "diya-gl:bankAccountID": "current-account",
      };
      await window.DiyaGlPage.setLines(snapshot.lines.concat([newLine]), "test: append a crafted receipt");
    });

    await openView(page, "bank");
    const id = "sale-from-receipt:BREAK-SETTLE-SALE";
    const before = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length);

    // Preview alone changes nothing on the book.
    await page.locator(`[data-settlement-preview="${id}"]`).click();
    await expect(page.locator(".helper-changes li")).toContainText("sale Sales Product A — £480.00 on 20 Jul 2025");
    expect(await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before);

    // Apply is the one undoable step.
    await page.locator(`[data-settlement-apply="${id}"]`).click();
    await expect(page.locator("#toast")).toContainText("Added a sale of £480.00 for Acme Builders.");
    await expect.poll(() => page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before + 1);
    await expect(page.locator(`[data-settlement-preview="${id}"]`)).toHaveCount(0);
    await allChecksPass(page);

    await undo(page);
    await expect.poll(() => page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before);
    await openView(page, "bank");
    await expect(page.locator(`[data-settlement-preview="${id}"]`)).toHaveCount(1);
  });
});

// ============================== finding (a): Business details' entity fields reach the calculator ==============================
// LT-T7's own remainder: E3/E4/J3/J4/N6/O3 edit the book through Business
// details' own fields (already wired -- helpers.bindBookFields), but the
// worry was whether diyaGlToScenario actually carries them from a live book
// into scenario.business the way it does E2/E8. Traced the loader
// (diya-gl-loader.js:324-334): it already builds business.company_number,
// .phone, .address, .town, .postcode and .utr off entityInformation for
// every product, the same object E2/E8 read -- confirmed by loading the
// fixture straight and reading scenario.business back before writing this
// spec. This is the regression proof, not a fix: an E1 case over the field
// the panel already exposes, checked byte for byte against Node.

async function reportTextValue(page, key) {
  return page.evaluate((key) => {
    const entry = window.DIYA_GL_SNAPSHOT.report.values.find((v) => v.key === key);
    if (!entry) throw new Error(`no report value carries the key "${key}"`);
    return entry.value;
  }, key);
}

test.describe("DIYA-GL Ltd page — finding (a): the entity fields reach OpenAccounts", () => {
  test("editing the company name through Business details moves OpenAccounts!E2, byte for byte with Node", async ({ page }) => {
    await openFull(page);
    await openView(page, "business-details");

    expect(await reportTextValue(page, E2_BUSINESS_NAME)).toBe("Precision Code Ltd");
    const nameInput = page.locator('[data-book-field="organizationIdentifier"]');
    await expect(nameInput).toHaveValue("Precision Code Ltd");

    await nameInput.fill("New Name Ltd");
    await nameInput.dispatchEvent("change");
    await expect(page.locator("#toast")).toContainText("Changed");

    await expect.poll(() => reportTextValue(page, E2_BUSINESS_NAME)).toBe("New Name Ltd");
    await allChecksPass(page);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedLtdBookEdit(
      LTD_FULL_DIR,
      (book) => ({ ...book, entityInformation: { ...book.entityInformation, organizationIdentifier: "New Name Ltd" } }),
      await ltdTaxData(),
    );
    expect(browserReport).toBe(nodeReport.text);
  });

  // The other five fields the same finding named: each moves its own
  // OpenAccounts cell and nothing else about the entity path is special-cased
  // per field, so one further field stands for the rest rather than
  // repeating five near-identical byte-for-byte proofs.
  test("editing the company number moves OpenAccounts!E3", async ({ page }) => {
    await openFull(page);
    await openView(page, "business-details");

    expect(await reportTextValue(page, "cell/Financialaccounts.xlsx!OpenAccounts!E3")).toBe("12345678");
    const companyNumberInput = page.locator('[data-book-field="companyNumber"]');
    await companyNumberInput.fill("99999999");
    await companyNumberInput.dispatchEvent("change");
    await expect(page.locator("#toast")).toContainText("Changed");

    await expect.poll(() => reportTextValue(page, "cell/Financialaccounts.xlsx!OpenAccounts!E3")).toBe("99999999");
  });
});

// ============================== finding (c): Fixed assets' Class column ==============================
// ltd-ledger.js's renderFixedAssets printed asset.assetClass raw -- the
// book schema's own enum ("motorVehicles", "landBuildings"), never a label a
// reader would recognise. Fixed with a small local translation through
// SCHEDULE_ASSET_CLASSES' own labels (assetClassLabel, ltd-ledger.js).

test.describe("DIYA-GL Ltd page — finding (c): the Fixed assets Class column reads as a label", () => {
  test("the brought-forward table shows Schedule labels, not the book's own class enum", async ({ page }) => {
    await openFull(page);
    await openView(page, "fixed-assets");

    const rows = await page.locator("table.register-table tbody tr").allTextContents();
    const broughtForward = rows.slice(0, 3).join(" | ");
    expect(broughtForward).toContain("Motor vehicles");
    expect(broughtForward).toContain("Computer & technology");
    expect(broughtForward).toContain("Land & property");
    expect(broughtForward).not.toContain("motorVehicles");
    expect(broughtForward).not.toContain("computerTechnology");
    expect(broughtForward).not.toContain("landBuildings");
  });
});

// ============================== finding: the Admin view's rate cells ==============================
// LT-T8's own remainder: Admin!P6/P7/R6/R7 (corporation tax rates), M19 (VAT
// rate) and G5-G8 (capital allowances) all hold a whole percent already
// (the calculator's own Math.round(rate * 100), the same fact
// ltd-forms.js's own "percent" format documents), but the Admin view's
// generic row() sent every "rate"-unit cell through the shared fmtRate,
// which multiplies by 100 again -- P6's 19 printed as "1900%". O16/O17 (the
// mileage rate, held in pounds per mile) printed as a bogus percent the
// same way. Fixed in ltd-ledger.js's own row() with a small per-cell
// override (adminCellText) rather than widening what the shared "rate"
// unit means for every other view, which still needs it for S6 and
// G15-G19 -- genuine fractions.

test.describe("DIYA-GL Ltd page — finding: the Admin view's whole-percent and mileage cells", () => {
  test("corporation tax, VAT and capital allowance rates read as the plain percent the sheet holds", async ({ page }) => {
    await openFull(page);
    await openView(page, "admin");

    async function cellText(cell) {
      return page.locator(`[data-r-key*="Admin!${cell}"]`).first().innerText();
    }

    // Precision Code Ltd's own 2025/26 rates: small profits 19%, main 25%,
    // standard VAT 20%, 100% annual investment allowance, 18% writing-down.
    expect(await cellText("P6")).toBe("19%");
    expect(await cellText("R6")).toBe("25%");
    expect(await cellText("M19")).toBe("20%");
    expect(await cellText("G5")).toBe("100%");
    expect(await cellText("G6")).toBe("18%");

    // A genuine fraction (marginal relief, and a depreciation rate) still
    // goes through the shared rate formatter unchanged.
    expect(await cellText("S6")).toBe("1.5%");
    expect(await cellText("G17")).toBe("20%");

    // The mileage rate is pence per mile, not a percent at all.
    expect(await cellText("O16")).toBe("45p");
    expect(await cellText("O17")).toBe("25p");
  });
});

// ============================== the bank and payroll add rows ==============================
// The bank and payroll journals each carry an add descriptor (products/ltd.js)
// the shell renders as extra controls on top of the shared date/account/
// detail/amount row -- a direction and a code letter for bank, an employee
// picker and three deduction fields for payroll. bankLayout and
// BANK_ACCOUNT_FILES (app/lib/ltd-layout.js) are the same tables the
// manifest's own bankCodesFor mirrors, so the rendered code list is checked
// against them rather than against a second copy of the manifest's own
// numbers.

test.describe("DIYA-GL Ltd page — the bank add row's direction and code controls", () => {
  test("the code select's options are the chosen account's own codes for the chosen direction", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    const row = page.locator('.entry-add-row[data-add-journal="bank"]');
    await row.locator('[data-add-field="account"]').selectOption("savings-account");
    const layout = bankLayout(BANK_ACCOUNT_FILES["savings-account"]);

    const codeValues = () => row.locator('[data-add-field="code"] option').evaluateAll((options) => options.map((o) => o.value));

    await row.locator('[data-add-field="direction"]').selectOption("D");
    expect(await codeValues()).toEqual(layout.receiptCodes);

    await row.locator('[data-add-field="direction"]').selectOption("C");
    expect(await codeValues()).toEqual(layout.paymentCodes);
  });

  test("every code option on every bank account names what the code is for", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    const row = page.locator('.entry-add-row[data-add-journal="bank"]');
    for (const [accountId, file] of Object.entries(BANK_ACCOUNT_FILES)) {
      await row.locator('[data-add-field="account"]').selectOption(accountId);
      const layout = bankLayout(file);
      for (const [direction, codes] of [
        ["D", layout.receiptCodes],
        ["C", layout.paymentCodes],
      ]) {
        await row.locator('[data-add-field="direction"]').selectOption(direction);
        const texts = await row.locator('[data-add-field="code"] option').allTextContents();
        expect(texts.length, `${file} ${direction}`).toBe(codes.length);
        codes.forEach((code, index) => {
          expect(texts[index], `${file} ${direction} ${code}`).toMatch(new RegExp(`^[A-Z][A-Za-z ,]+ \\(${code}\\)$`));
        });
      }
    }
    await row.locator('[data-add-field="direction"]').selectOption("C");
    await row.locator('[data-add-field="account"]').selectOption("current-account");
    await expect(row.locator('[data-add-field="code"] option[value="B"]')).toHaveText("Bank charges paid (B)");
    await expect(row.locator('[data-add-field="code"] option[value="RP"]')).toHaveText("HMRC PAYE payments (RP)");
  });
});

// The standard-rated warning, run in Node over the lines the page holds.
async function standardRatedOffenders(page) {
  const { book, lines } = await page.evaluate(() => window.DiyaGlPage.currentBook());
  const warning = LTD_WARNINGS.find((check) => check.name === "vatCodeNotAppliedWarning");
  return warning({ book, lines }).offenders.map((offender) => offender.entryNumber);
}

async function addedLine(page, entryNumber) {
  const { lines } = await page.evaluate(() => window.DiyaGlPage.currentBook());
  return lines.find((line) => line.entryNumber === entryNumber);
}

test.describe("DIYA-GL Ltd page — the sales and purchases add rows in a VAT-registered book", () => {
  test("a sale added with the default VAT choice is standard rated at 20% and stays out of the standard-rated warning", async ({
    page,
  }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "sales");
    const row = page.locator('.entry-add-row[data-add-journal="sales"]');
    await expect(row.locator('[data-add-field="vatCode"]')).toHaveValue("S");
    expect(await row.locator('[data-add-field="vatCode"] option').allTextContents()).toEqual([
      "Standard 20%",
      "Reduced 5%",
      "Zero",
      "Exempt",
      "Outside the scope",
    ]);
    const offendersBefore = await standardRatedOffenders(page);

    await addEntry(page, "sales", { date: "2025-04-20", account: "sales-product-a", detail: "Extra Product A licence", amount: 1200 });
    await expect(page.locator("#toast")).toContainText("Added a sales entry of £1,200.00");

    const line = await addedLine(page, "NEW-0001");
    expect(line.taxCode).toBe("S");
    expect(line.taxRate).toBe(0.2);
    expect(await standardRatedOffenders(page)).toEqual(offendersBefore);
  });

  test("a sale added as zero rated carries code Z and stays out of the standard-rated warning", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "sales");
    const offendersBefore = await standardRatedOffenders(page);

    await addEntry(page, "sales", { date: "2025-04-20", account: "sales-product-a", vatCode: "Z", detail: "Export licence", amount: 1200 });

    const line = await addedLine(page, "NEW-0001");
    expect(line.taxCode).toBe("Z");
    expect(line.taxRate).toBe(0);
    expect(await standardRatedOffenders(page)).toEqual(offendersBefore);
  });

  test("a sale added at the reduced rate carries code R and stays out of the standard-rated warning", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "sales");
    const offendersBefore = await standardRatedOffenders(page);

    await addEntry(page, "sales", { date: "2025-04-20", account: "sales-product-a", vatCode: "R", detail: "Domestic fuel", amount: 1200 });

    const line = await addedLine(page, "NEW-0001");
    expect(line.taxCode).toBe("R");
    expect(line.taxRate).toBe(0.05);
    expect(await standardRatedOffenders(page)).toEqual(offendersBefore);
  });

  test("a purchase keeps the reference typed into its add row", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "purchases");

    await addEntry(page, "purchases", {
      date: "2025-04-15",
      account: "advertising",
      documentReference: "PO-0417",
      detail: "Extra advertising",
      amount: 250,
    });

    const line = await addedLine(page, "NEW-0001");
    expect(line.documentReference).toBe("PO-0417");
    expect(line.taxCode).toBe("S");
  });
});

test.describe("DIYA-GL Ltd page — the payroll add row's employee and deduction controls", () => {
  test("the employee box offers the book's own payroll register, and each deduction starts empty", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "payroll");

    const { book } = loadDiyaGlData(path.resolve(ROOT, LTD_FULL_DIR));
    const row = page.locator('.entry-add-row[data-add-journal="payroll"]');
    expect(await row.locator("#payslip-employees option").evaluateAll((options) => options.map((option) => option.value))).toEqual(
      book.employees.map((employee) => employee.name),
    );
    for (const field of ["incomeTax", "employeeNI", "employerNI"]) {
      await expect(row.locator(`[data-add-field="${field}"]`)).toHaveValue("");
    }
  });
});

// ============================== the bank journal's Add button ==============================

test.describe("DIYA-GL Ltd page — the bank journal's Add button posts through addBankLine", () => {
  test("a receipt lands under the chosen account, agreeing with Node byte for byte", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    const before = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length);

    await addEntry(page, "bank", {
      date: "2025-04-18",
      account: "current-account",
      direction: "D",
      code: "DR",
      detail: "Ad hoc receipt",
      amount: 245.6,
    });
    await expect(page.locator("#toast")).toContainText("Added a bank entry of £245.60");
    await expect.poll(() => page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before + 1);

    const row = page.locator('.entries-table[data-journal="bank"] tr.entry-row[data-entry="NEW-0001"]');
    await expect(row.locator(".entry-account-select option:checked")).toHaveText("Current account");
    await expect(row.locator(".entry-detail")).toHaveValue("Ad hoc receipt");
    await expect(row.locator(".entry-amount-input")).toHaveValue("£245.60");

    const browserReport = await downloadDiyaGlReport(page);
    const line = {
      "entryNumber": "NEW-0001",
      "sourceJournalID": "bank",
      "postingDate": "2025-04-18",
      "accountMainID": "current-account",
      "debitCreditCode": "D",
      "amount": 245.6,
      "documentType": "bank-statement",
      "detailComment": "Ad hoc receipt",
      "diya-gl:bankCode": "DR",
      "diya-gl:bankAccountID": "current-account",
    };
    const nodeReport = applyNamedEdit(LTD_FULL_DIR, (book, lines) => addBankLine(book, lines, { line }), "ltd", await ltdTaxData());
    expect(browserReport).toBe(nodeReport.text);
  });

  test("undo removes the line the Add button just added", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    const before = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length);

    await addEntry(page, "bank", {
      date: "2025-04-19",
      account: "credit-card-account",
      direction: "C",
      code: "CR",
      detail: "Ad hoc payment",
      amount: 60,
    });
    await expect(page.locator("#toast")).toContainText("Added a bank entry of £60.00");
    await expect.poll(() => page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before + 1);

    await undo(page);
    await expect(page.locator("#undo-btn")).toHaveClass(/hidden/);
    await expect.poll(() => page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before);
    await expect(page.locator('.entries-table[data-journal="bank"] tr.entry-row[data-entry="NEW-0001"]')).toHaveCount(0);
  });
});

// ============================== the entries grid ==============================
// Removing a posted sale keeps it and adds the credit note that reverses it.
// The two net to nothing only as they stand, so the grid shows them as a
// marked, read-only pair.

test.describe("DIYA-GL Ltd page — the entries grid", () => {
  async function addSale(page) {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "sales");
    await addEntry(page, "sales", { date: "2025-04-20", account: "sales-product-a", detail: "Extra Product A licence", amount: 1200 });
    await expect(page.locator("#toast")).toContainText("Added a sales entry of £1,200.00");
    return page.locator('.entries-table[data-journal="sales"] tr.entry-row[data-entry="NEW-0001"]');
  }

  test("a removed sale and its credit note show as a marked pair with no field and no remove button", async ({ page }) => {
    const row = await addSale(page);
    await row.locator('[data-delete-entry="NEW-0001"]').click();
    await row.locator('[data-delete-reason="NEW-0001"]').fill("Entered twice");
    await row.locator('[data-delete-confirm="NEW-0001"]').click();
    await expect(page.locator("#toast")).toContainText("Removed “Extra Product A licence”.");

    const original = page.locator('.entries-table[data-journal="sales"] tr.entry-row[data-entry="NEW-0001"]');
    const reversal = page.locator('.entries-table[data-journal="sales"] tr.entry-row[data-entry="NEW-0001-R1"]');
    await expect(original.locator("[data-reversal-mark]")).toHaveText("Reversed by NEW-0001-R1");
    await expect(reversal.locator("[data-reversal-mark]")).toHaveText("Reverses NEW-0001");
    await expect(original.locator('[data-vat-figure="gross"]')).toHaveText("£1,200.00");
    await expect(reversal.locator('[data-vat-figure="gross"]')).toHaveText("-£1,200.00");
    for (const pairRow of [original, reversal]) {
      await expect(pairRow.locator("input, select")).toHaveCount(0);
      await expect(pairRow.locator("[data-delete-entry]")).toHaveCount(0);
    }
    const text = await page.locator("body").innerText();
    expect(text).not.toContain("changeLineAmount");
    expect(text).not.toContain("refuses");
  });

  test("Cancel and Escape leave the line as it was and return focus to its remove button", async ({ page }) => {
    const row = await addSale(page);
    const before = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length);

    await row.locator('[data-delete-entry="NEW-0001"]').click();
    await row.locator('[data-delete-cancel="NEW-0001"]').click();
    await expect(row.locator('[data-delete-entry="NEW-0001"]')).toBeFocused();

    await row.locator('[data-delete-entry="NEW-0001"]').click();
    await row.locator('[data-delete-reason="NEW-0001"]').fill("Entered twice");
    await page.keyboard.press("Escape");
    await expect(row.locator('[data-delete-entry="NEW-0001"]')).toBeFocused();

    expect(await page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length)).toBe(before);
    await expect(row.locator("[data-vat-gross-entry]")).toHaveValue("£1,200.00");
  });

  test("the account cell is one select whose option names the account", async ({ page }) => {
    const row = await addSale(page);
    await expect(row.locator(".entry-account-name")).toHaveCount(0);
    await expect(row.locator(".entry-account-select option:checked")).toHaveText("Product A - Consultancy");
  });
});

// ============================== the transfer pair ==============================
// A transfer between two of the company's own bank accounts posts once on
// each side: a receipt on the account money arrives in, coded with the
// paying account's own transfer letter, and a payment on the account it
// left, coded with the receiving account's own transfer letter. Matched this
// way, book-ltd-transfer-has-counter-leg finds each leg's own counter-leg
// and intraTransfers (calculators/ltd.js) nets the pair to nil, so the whole
// book's own audit total is left exactly where it was.

test.describe("DIYA-GL Ltd page — a transfer entered on both accounts", () => {
  test("a receipt on Savings and its counter-leg payment on Current leave every check and the trial balance where they were", async ({
    page,
  }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");

    await addEntry(page, "bank", {
      date: "2025-04-22",
      account: "savings-account",
      direction: "D",
      code: "BB",
      detail: "Transfer from Current account",
      amount: 500,
    });
    await expect(page.locator("#toast")).toContainText("Added a bank entry of £500.00");

    await addEntry(page, "bank", {
      date: "2025-04-22",
      account: "current-account",
      direction: "C",
      code: "BS",
      detail: "Transfer to Savings account",
      amount: 500,
    });
    await expect(page.locator("#toast")).toContainText("Added a bank entry of £500.00");

    await allChecksPass(page);
    await expect.poll(() => reportValue(page, EJ91_AUDIT_ACCURACY)).toBeCloseTo(0, 2);
  });
});

// ============================== a second payslip for one employee ==============================

test.describe("DIYA-GL Ltd page — a second payslip for one employee in a month", () => {
  test("the Payroll view's April puts it with the employees and leaves the directors' pay alone", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
    await dropFile(page, await diyaGlZipOf("examples/brickwork-pro-payroll/ltd"), "brickwork-pro-payroll.zip");
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    await openAprilEntries(page);
    await switchJournal(page, "payroll");

    await addEntry(page, "payroll", {
      date: "2025-04-28",
      account: "casual-wages",
      employee: "EMP002",
      amount: 500,
    });
    await expect(page.locator("#toast")).toContainText("£500.00");

    await openView(page, "payroll");
    const wages = page.locator(".panel-card").filter({ has: page.locator("h3", { hasText: "Wages by month" }) });
    const april = wages.locator("tbody tr").filter({ has: page.locator("th", { hasText: /Apr/ }) });
    await expect(april).toHaveCount(1);
    const cells = april.locator("td");
    // Four columns a block: gross, PAYE, employee NI, employer NI.
    await expect(cells.nth(0)).toHaveText("£3,100.00");
    await expect(cells.nth(4)).toHaveText("£1,048.00");
  });
});

test.describe("DIYA-GL Ltd page — Business details shows each cell's own value", () => {
  test("franked investment income reads as the workbook's figure, and the first director's name as the director", async ({ page }) => {
    await openFull(page);
    await openView(page, "business-details");
    const detail = (label) => page.locator(`.read-only-field:has(dt:text-is("${label}")) dd`).first();
    await expect(detail("Franked investment income")).toHaveText(/^£\d/);
    await expect(detail("First director's name")).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  });
});

test.describe("DIYA-GL Ltd page — the materials percentage", () => {
  test("3% and 3 are each three per cent, and the book keeps the workbook's fraction", async ({ page }) => {
    await openFull(page);
    await openView(page, "stock");
    const box = page.locator("#ltd-materials-percent");
    const stored = () => page.evaluate(() => window.DiyaGlPage.currentBook().book.stock?.materialsPercent);
    for (const [typed, fraction, shown] of [
      ["3", 0.03, "3%"],
      ["12.5%", 0.125, "12.5%"],
      ["3%", 0.03, "3%"],
    ]) {
      await box.fill(typed);
      await box.blur();
      await expect.poll(stored).toBe(fraction);
      await expect(box).toHaveValue(shown);
    }
    await box.fill("three");
    await box.blur();
    await expect(page.locator("#toast")).toContainText("That is not a percentage, such as 3%.");
    await expect(box).toHaveValue("3%");
    expect(await stored()).toBe(0.03);
  });
});

test.describe("DIYA-GL Ltd page — correct a whole line", () => {
  test("a bank line's name and reference change where they stand, and undo and redo carry both", async ({ page }) => {
    await openFull(page);
    await openAprilEntries(page);
    await switchJournal(page, "bank");
    const row = page.locator('.entries-table[data-journal="bank"] tr.entry-row').first();
    const entryNumber = await row.getAttribute("data-entry");
    const line = () =>
      page.evaluate((number) => window.DiyaGlPage.currentBook().lines.find((one) => one.entryNumber === number), entryNumber);
    const before = await line();

    await row.locator("[data-name-entry]").fill("Corrected name");
    await row.locator("[data-name-entry]").press("Enter");
    await expect.poll(async () => (await line()).detailComment).toBe("Corrected name");
    await page.locator(`[data-reference-entry="${entryNumber}"]`).fill("REF-77");
    await page.locator(`[data-reference-entry="${entryNumber}"]`).press("Enter");
    await expect.poll(async () => (await line()).documentReference).toBe("REF-77");
    await expect(page.locator(`[data-name-entry="${entryNumber}"]`)).toHaveValue("Corrected name");

    await page.evaluate(() => window.DiyaGlPage.undo());
    await page.evaluate(() => window.DiyaGlPage.undo());
    expect(await line()).toEqual(before);
    await page.evaluate(() => window.DiyaGlPage.redo());
    await page.evaluate(() => window.DiyaGlPage.redo());
    expect(await line()).toMatchObject({ detailComment: "Corrected name", documentReference: "REF-77" });
  });
});
