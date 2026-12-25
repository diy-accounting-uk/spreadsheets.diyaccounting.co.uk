// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-bst-edits.browser.test.js
// The books page's edit path, undo stack and fix-it helpers, driven through
// the page itself.
//
// Every assertion is anchored in a figure the page renders, never in the
// page's own internal state: an added purchase of X has to drop the Net
// Profit column of the rendered year table by exactly X with Sales Turnover
// unmoved, or the edit did not reach the calculator. The helper proofs go
// the other way round -- a deliberate breaking edit is typed into the grid
// first, the book check has to notice it, and the fix-it has to clear it
// while every engine check stays green.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { applyNamedEdit } from "./r-sources.js";
import {
  addSaleLine,
  addPurchaseLine,
  changeLineAmount,
  removeLine,
  changeLinePostingDate,
  changeLineAccount,
} from "../../app/lib/diya-gl-edits.js";
import { applyHelper } from "../../app/lib/book-checks.js";
import { checksTab, yearTab, downloadFromBookTab, openView, lineName } from "./diya-gl-views.js";

const screenshotsDir = path.join(process.cwd(), "reports/screenshots");
fs.mkdirSync(screenshotsDir, { recursive: true });

const DESKTOP_LANDSCAPE = { width: 1440, height: 900 };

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

// ── Reading the rendered year table ────────────────────────────────────────
// The figures the assertions move are read back out of the DOM the reader
// sees, parsed from their rendered currency strings, so a check can only
// pass if the page actually printed the new number.

const COLUMNS = { sales: 1, netProfit: 17 };

function parseMoney(text) {
  return Number(String(text).replace(/[£,\s]/g, ""));
}

async function yearTotal(page, column) {
  await yearTab(page);
  const cells = page.locator("tfoot.year-totals td");
  return parseMoney(await cells.nth(COLUMNS[column] - 1).innerText());
}

async function monthCell(page, monthKey, column) {
  await yearTab(page);
  const row = page.locator(`.year-row[data-month="${monthKey}"]`);
  return parseMoney(await row.locator("td").nth(COLUMNS[column]).innerText());
}

async function openBook(page, example = "bst-scenario-basic") {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
  await page.locator(`[data-example="${example}"]`).click();
  await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });
}

// April is the month every book here opens on and the one it carries entries
// for, so every hand edit below is made in a grid that is already showing.
// The year is the book's own -- a generated package sits in the year it was
// generated for -- so the row is found by month and its key handed back for
// dating an entry into it.
async function openAprilEntries(page) {
  await yearTab(page);
  const april = page.locator('.year-row[data-month$="-04"]');
  if ((await april.getAttribute("aria-expanded")) !== "true") await april.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  await expect(page.locator("table.entries-table")).toHaveCount(2);
  return april.getAttribute("data-month");
}

// A commit is asynchronous -- the whole book recalculates before the page
// re-renders -- so the helpers below wait on a rendered consequence rather
// than on the click returning. The add row's own amount field clearing is
// the signal that the entry landed and the grid was rebuilt.
async function addEntry(page, journal, { date, account, detail, amount, paidBy }) {
  await yearTab(page);
  const row = page.locator(`.entry-add-row[data-add-journal="${journal}"]`);
  if (date) await row.locator('[data-add-field="date"]').fill(date);
  if (account) await row.locator('[data-add-field="account"]').selectOption(account);
  if (detail) await row.locator('[data-add-field="detail"]').fill(detail);
  if (paidBy) await row.locator('[data-add-field="paymentMethod"]').selectOption({ label: paidBy });
  await row.locator('[data-add-field="amount"]').fill(String(amount));
  await row.locator("[data-add-entry]").click();
  await expect(page.locator(`.entry-add-row[data-add-journal="${journal}"] [data-add-field="amount"]`)).toHaveValue("");
}

// Puts a purchase in the book as a loaded file would: the add row refuses a date outside the year
// and part of a penny, and a file can still carry either.
async function loadPurchase(page, line) {
  await page.evaluate(async (loaded) => {
    const purchase = { sourceJournalID: "purchases", documentType: "invoice", ...loaded };
    await window.DiyaGlPage.setLines(window.DIYA_GL_SNAPSHOT.lines.concat([purchase]), "test: a line from a file");
  }, line);
  await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);
}

// The × opens a reason field in the row; the reason is typed and Remove
// commits it.
async function removeRow(row, reason = "Entered in error") {
  await row.locator("[data-delete-entry]").click();
  await row.locator("[data-delete-reason]").fill(reason);
  await row.locator("[data-delete-confirm]").click();
}

async function expectYearTable(page, text) {
  await yearTab(page);
  await expect.poll(() => page.locator(".year-table").innerText()).toBe(text);
}

async function expectYearTotal(page, column, value) {
  await yearTab(page);
  await expect.poll(() => yearTotal(page, column)).toBe(value);
}

// Calls window.DiyaGlPage.undo() directly instead of clicking #undo-btn:
// the button's click handler fires undoLastEdit and returns immediately, so
// a plain click can resolve before the recalculation it starts has landed.
// Awaiting the API call waits for the actual recalculation promise instead.
// Not used by the tests that exist to prove the button and keyboard
// shortcut themselves are wired to undo -- those keep the real click.
async function undo(page) {
  await page.evaluate(async () => {
    await window.DiyaGlPage.undo();
  });
}

async function bookCheck(page, id) {
  return (await checksTab(page)).locator(`[data-book-check="${id}"]`);
}

async function allChecksPass(page) {
  await expect((await checksTab(page)).locator(".check-item.fail")).toHaveCount(0);
}

// ── E1: the browser's report.json equals Node's after the same edit ───────
// applyNamedEdit (r-sources.js) applies one of diya-gl-edits.js's named
// edits to examples/precision-code-ltd/bst in Node and builds report.json
// exactly the way the page's own buildReport does -- same package, engine,
// merged scenario, checks, scenarioName and yearEnd. The featured book's
// own directory, so the two sides start from the same D.
const BST_SCENARIO_BASIC_DIR = "examples/precision-code-ltd/bst";

// The Book tab's diya-gl zip download, captured and unzipped -- the same
// mechanism diya-gl-formats.browser.test.js uses for A1/A2, kept local here so
// this file does not reach into another task's spec for a helper.
async function downloadDiyaGlReport(page) {
  const download = await downloadFromBookTab(page, "DIYA-GL book (.zip)");
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  return zip.file("report.json").async("string");
}

test.describe("DIYA-GL page — in-place edits", () => {
  test("a purchase entered as a credit is settled entry by entry, as a refund or as a purchase", async ({ page }) => {
    await openBook(page);
    const cost = { postingDate: "2025-04-20", accountMainID: "general-admin", debitCreditCode: "C" };
    await loadPurchase(page, { ...cost, entryNumber: "SIDE-1", detailComment: "Refund from Shell", amount: 30 });
    await loadPurchase(page, { ...cost, entryNumber: "SIDE-2", detailComment: "Printer paper", amount: 12 });
    await checksTab(page);
    const refund = page.getByRole("button", { name: "Make refunds into credit notes" });
    await expect(page.getByText("2 purchases are entered as a credit, and a purchase is a debit.")).toBeVisible();
    await refund.click();
    const apply = page.getByRole("button", { name: "Apply", exact: true });
    await expect(apply).toBeDisabled();
    await page.getByLabel(/SIDE-1 — Refund from Shell a credit → a credit note/).check();
    await apply.click();
    const sides = () =>
      page.evaluate(() =>
        window.DIYA_GL_SNAPSHOT.lines.filter((l) => /^SIDE-/.test(l.entryNumber)).map((l) => [l.documentType, l.debitCreditCode ?? null]),
      );
    await expect.poll(sides).toEqual([
      ["credit-note", null],
      ["invoice", "C"],
    ]);
    await expect(page.getByText("1 purchase is entered as a credit")).toBeVisible();
    await page.getByRole("button", { name: "Take the side off sales and purchases" }).click();
    await page.getByLabel(/SIDE-2/).check();
    await apply.click();
    await expect.poll(sides).toEqual([
      ["credit-note", null],
      ["invoice", null],
    ]);
    await expect(refund).toHaveCount(0);
  });

  test("an added purchase of X lowers profit by X and leaves turnover alone", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const salesBefore = await yearTotal(page, "sales");
    const profitBefore = await yearTotal(page, "netProfit");
    const aprilProfitBefore = await monthCell(page, "2025-04", "netProfit");

    await addEntry(page, "purchases", { date: "2025-04-15", account: "advertising", detail: "Extra advertising", amount: 250 });
    await expect(page.locator("#toast")).toContainText("Added a purchases entry of £250.00");

    expect(await yearTotal(page, "sales")).toBe(salesBefore);
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore - 250);
    expect(await monthCell(page, "2025-04", "netProfit")).toBe(aprilProfitBefore - 250);
    await allChecksPass(page);

    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-bst-entries-grid-edit.png"), fullPage: false });
  });

  test("an added sale of Y raises turnover and profit by Y", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const salesBefore = await yearTotal(page, "sales");
    const profitBefore = await yearTotal(page, "netProfit");

    await addEntry(page, "sales", { date: "2025-04-20", account: "sales-product-b", detail: "Extra licence", amount: 400 });
    await expect(page.locator("#toast")).toContainText("Added a sales entry of £400.00");

    expect(await yearTotal(page, "sales")).toBe(salesBefore + 400);
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore + 400);
    await allChecksPass(page);
  });

  test("changing a line's amount moves its month and the year by the difference", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const salesBefore = await yearTotal(page, "sales");
    const aprilSalesBefore = await monthCell(page, "2025-04", "sales");

    const amountField = page.locator('.entries-table[data-journal="sales"] .entry-amount-input').first();
    const was = Number((await amountField.inputValue()).replace(/[£,]/g, ""));
    await amountField.fill(String(was + 175));
    await amountField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed");

    await expectYearTotal(page, "sales", salesBefore + 175);
    expect(await monthCell(page, "2025-04", "sales")).toBe(aprilSalesBefore + 175);
    await allChecksPass(page);
  });

  test("removing a line takes its amount back out of the month and the year", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const salesBefore = await yearTotal(page, "sales");
    const firstRow = page.locator('.entries-table[data-journal="sales"] tbody tr.entry-row').first();
    const removedAmount = Number((await firstRow.locator(".entry-amount-input").inputValue()).replace(/[£,]/g, ""));
    const removedEntry = await firstRow.getAttribute("data-entry");
    const removedName = await lineName(page, removedEntry);

    await removeRow(firstRow);
    await expect(page.locator("#toast")).toContainText("Removed " + removedName);

    // A posted line is reversed: it stays, and its credit note takes the amount back out.
    await expectYearTotal(page, "sales", salesBefore - removedAmount);
    await expect(page.locator(`tr.entry-row[data-entry="${removedEntry}"]`)).toHaveCount(1);
    await expect(page.locator(`tr.entry-row[data-entry="${removedEntry}-R1"]`)).toHaveCount(1);
    await allChecksPass(page);
  });

  test("removing a line asks why, and refuses to go ahead without a reason", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const salesBefore = await yearTotal(page, "sales");
    const firstRow = page.locator('.entries-table[data-journal="sales"] tbody tr.entry-row').first();
    const entryNumber = await firstRow.getAttribute("data-entry");
    await firstRow.locator("[data-delete-entry]").click();
    await expect(firstRow.locator("[data-delete-reason]")).toHaveAttribute("aria-label", "Why remove entry " + entryNumber);
    await firstRow.locator("[data-delete-confirm]").click();
    await expect(page.locator("#toast")).toContainText("Say why " + entryNumber + " is being removed");
    await expectYearTotal(page, "sales", salesBefore);
  });

  test("an entry names its account, keeps its detail on one line, and offers undo when removed", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const row = page.locator('.entries-table[data-journal="purchases"] tbody tr.entry-row').first();
    const account = await row.locator(".entry-account-select option:checked").innerText();
    expect(account).toMatch(/^[a-z]+(-[a-z]+)* — \S/);

    // The whole detail is on the element's title even when the cell shows
    // only as much as fits.
    const detail = row.locator(".entry-detail");
    await expect(detail).toHaveAttribute("title", await detail.inputValue());

    const remove = row.locator("[data-delete-entry]");
    await expect(remove).toHaveAttribute("aria-label", /Remove entry/);

    const profitBefore = await yearTotal(page, "netProfit");
    await removeRow(row);
    const toast = page.locator("#toast");
    await expect(toast).toContainText("Removed");
    await toast.locator(".toast-action-btn").click();
    await expectYearTotal(page, "netProfit", profitBefore);
  });

  test("a typed non-amount is refused and leaves the line where it was", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const salesBefore = await yearTotal(page, "sales");
    const amountField = page.locator('.entries-table[data-journal="sales"] .entry-amount-input').first();
    const was = await amountField.inputValue();

    await amountField.fill("not a number");
    await amountField.press("Enter");
    await expect(amountField).toHaveAccessibleDescription("“not a number” is not an amount.");
    await amountField.press("Escape");
    await amountField.blur();
    await expect(amountField).toHaveValue(was);
    expect(await yearTotal(page, "sales")).toBe(salesBefore);
  });
});

test.describe("DIYA-GL page — E1: each edit's report.json equals Node's", () => {
  test("add a purchase of X: browser and Node agree, and profit falls by X with turnover unchanged", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const salesBefore = await yearTotal(page, "sales");
    const profitBefore = await yearTotal(page, "netProfit");

    const line = {
      entryNumber: "NEW-0001",
      sourceJournalID: "purchases",
      postingDate: "2025-04-15",
      accountMainID: "advertising",
      amount: 250,
      documentType: "invoice",
      detailComment: "Extra advertising",
    };
    await addEntry(page, "purchases", {
      date: line.postingDate,
      account: line.accountMainID,
      detail: line.detailComment,
      amount: line.amount,
    });
    await expect(page.locator("#toast")).toContainText("Added a purchases entry of £250.00");

    expect(await yearTotal(page, "sales")).toBe(salesBefore);
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore - 250);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) => addPurchaseLine(book, lines, { line }));
    expect(browserReport).toBe(nodeReport.text);
  });

  test("add a sale of Y: browser and Node agree, and turnover and profit both rise by Y", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const salesBefore = await yearTotal(page, "sales");
    const profitBefore = await yearTotal(page, "netProfit");

    const line = {
      entryNumber: "NEW-0001",
      sourceJournalID: "sales",
      postingDate: "2025-04-20",
      accountMainID: "sales-product-b",
      amount: 400,
      documentType: "invoice",
      detailComment: "Extra licence",
    };
    await addEntry(page, "sales", { date: line.postingDate, account: line.accountMainID, detail: line.detailComment, amount: line.amount });
    await expect(page.locator("#toast")).toContainText("Added a sales entry of £400.00");

    expect(await yearTotal(page, "sales")).toBe(salesBefore + 400);
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore + 400);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) => addSaleLine(book, lines, { line }));
    expect(browserReport).toBe(nodeReport.text);
  });

  test("add a sale paid by bank: browser and Node agree, and the line carries its payment method", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const row = page.locator('.entry-add-row[data-add-journal="sales"]');
    await expect(row.locator('[data-add-field="paymentMethod"] option')).toHaveText(["Not paid yet", "Bank", "Cash"]);
    await expect(row.locator('[data-add-field="paymentMethod"]')).toHaveValue("");

    const line = {
      entryNumber: "NEW-0001",
      sourceJournalID: "sales",
      postingDate: "2025-04-20",
      accountMainID: "sales-product-b",
      amount: 400,
      documentType: "invoice",
      detailComment: "Extra licence",
      paymentMethod: "bank-transfer",
    };
    await addEntry(page, "sales", {
      date: line.postingDate,
      account: line.accountMainID,
      detail: line.detailComment,
      amount: line.amount,
      paidBy: "Bank",
    });
    await expect(page.locator("#toast")).toContainText("Added a sales entry of £400.00");

    const browserReport = await downloadDiyaGlReport(page);
    const paid = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) => addSaleLine(book, lines, { line }));
    const { paymentMethod, ...unpaidLine } = line;
    expect(paymentMethod).toBe("bank-transfer");
    const unpaid = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) => addSaleLine(book, lines, { line: unpaidLine }));
    expect(browserReport).toBe(paid.text);
    expect(browserReport).not.toBe(unpaid.text);
  });

  test("change an amount: browser and Node agree, and the month and year move by the difference", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const salesBefore = await yearTotal(page, "sales");
    const aprilSalesBefore = await monthCell(page, "2025-04", "sales");

    const firstRow = page.locator('.entries-table[data-journal="sales"] tbody tr.entry-row').first();
    const entryNumber = await firstRow.getAttribute("data-entry");
    const amountField = firstRow.locator(".entry-amount-input");
    const was = Number((await amountField.inputValue()).replace(/[£,]/g, ""));
    const newAmount = was + 175;
    await amountField.fill(String(newAmount));
    await amountField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed");

    await expectYearTotal(page, "sales", salesBefore + 175);
    expect(await monthCell(page, "2025-04", "sales")).toBe(aprilSalesBefore + 175);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) => changeLineAmount(book, lines, { entryNumber, newAmount }));
    expect(browserReport).toBe(nodeReport.text);
  });

  test("remove a line: browser and Node agree, and the removed amount leaves its month", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const salesBefore = await yearTotal(page, "sales");
    const aprilSalesBefore = await monthCell(page, "2025-04", "sales");

    const firstRow = page.locator('.entries-table[data-journal="sales"] tbody tr.entry-row').first();
    const entryNumber = await firstRow.getAttribute("data-entry");
    const removedAmount = Number((await firstRow.locator(".entry-amount-input").inputValue()).replace(/[£,]/g, ""));

    const removedName = await lineName(page, entryNumber);
    await removeRow(firstRow, "Invoice raised twice");
    await expect(page.locator("#toast")).toContainText("Removed " + removedName);

    await expectYearTotal(page, "sales", salesBefore - removedAmount);
    expect(await monthCell(page, "2025-04", "sales")).toBe(aprilSalesBefore - removedAmount);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) =>
      removeLine(book, lines, { entryNumber, reason: "Invoice raised twice" }),
    );
    expect(browserReport).toBe(nodeReport.text);
  });

  test("apply the whole-pence helper: browser and Node agree after rounding a crafted sub-penny line", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const craftedLine = {
      entryNumber: "NEW-0001",
      sourceJournalID: "purchases",
      postingDate: "2025-04-19",
      accountMainID: "advertising",
      amount: 100.005,
      documentType: "invoice",
      detailComment: "Third of a bill",
    };
    await loadPurchase(page, craftedLine);

    const check = await bookCheck(page, "book-amounts-whole-pence");
    await expect(check).toHaveClass(/fail/);
    await check.locator("[data-helper-preview]").click();
    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-amounts-whole-pence")).toHaveClass(/pass/);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) => {
      const withCraftedLine = addPurchaseLine(book, lines, { line: craftedLine });
      return applyHelper({ book, lines: withCraftedLine }, "book-amounts-whole-pence");
    });
    expect(browserReport).toBe(nodeReport.text);
  });

  // TXN-0017: a purchases line dated 2025-04-01, posted to premises-costs.
  // Moving its date to May moves the expense out of April's month total and
  // into May's, with the year's own net profit unmoved.
  test("change a date via setLines: browser and Node agree, and the expense moves from April into May", async ({ page }) => {
    await openBook(page);
    const entryNumber = "TXN-0017";
    const newPostingDate = "2025-05-15";
    const profitBefore = await yearTotal(page, "netProfit");
    const aprilProfitBefore = await monthCell(page, "2025-04", "netProfit");
    const mayProfitBefore = await monthCell(page, "2025-05", "netProfit");

    await page.evaluate(
      async ({ entryNumber, newPostingDate }) => {
        const snapshot = window.DIYA_GL_SNAPSHOT;
        const lines = snapshot.lines.map((line) => (line.entryNumber === entryNumber ? { ...line, postingDate: newPostingDate } : line));
        await window.DiyaGlPage.setLines(lines, "test: change a date");
      },
      { entryNumber, newPostingDate },
    );
    await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);

    expect(await yearTotal(page, "netProfit")).toBe(profitBefore);
    expect(await monthCell(page, "2025-04", "netProfit")).toBe(aprilProfitBefore + 1200);
    expect(await monthCell(page, "2025-05", "netProfit")).toBe(mayProfitBefore - 1200);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) =>
      changeLinePostingDate(book, lines, { entryNumber, newPostingDate }),
    );
    expect(browserReport).toBe(nodeReport.text);
  });

  // TXN-0020: a purchases line posted to other-expenses. Reposting it to
  // general-admin moves it between two expense categories that both roll
  // into the same P&L total, so net profit does not move -- only the entry's
  // own account does.
  test("change an account via setLines: browser and Node agree, and net profit does not move", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const entryNumber = "TXN-0020";
    const newAccountMainID = "general-admin";
    const profitBefore = await yearTotal(page, "netProfit");

    await page.evaluate(
      async ({ entryNumber, newAccountMainID }) => {
        const snapshot = window.DIYA_GL_SNAPSHOT;
        const lines = snapshot.lines.map((line) =>
          line.entryNumber === entryNumber ? { ...line, accountMainID: newAccountMainID } : line,
        );
        await window.DiyaGlPage.setLines(lines, "test: change an account");
      },
      { entryNumber, newAccountMainID },
    );
    await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);

    expect(await yearTotal(page, "netProfit")).toBe(profitBefore);
    const movedRow = page.locator(`tr.entry-row[data-entry="${entryNumber}"] .entry-account-select`);
    await expect(movedRow).toHaveValue(newAccountMainID);

    const browserReport = await downloadDiyaGlReport(page);
    const nodeReport = applyNamedEdit(BST_SCENARIO_BASIC_DIR, (book, lines) =>
      changeLineAccount(book, lines, { entryNumber, newAccountMainID }),
    );
    expect(browserReport).toBe(nodeReport.text);
  });
});

test.describe("DIYA-GL page — a book started from nothing", () => {
  test("a brand-new book takes its first entry in the grid", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });

    // The new book's own chart is what the add row offers, and April opens
    // on an empty grid with nothing but the row under the rule.
    await openAprilEntries(page);
    await expect(page.locator(".entries-table tbody tr.entry-row")).toHaveCount(0);
    expect(await yearTotal(page, "sales")).toBe(0);

    await addEntry(page, "sales", { date: "2025-04-06", account: "sales-product-a", detail: "First invoice", amount: 1500 });
    await expectYearTotal(page, "sales", 1500);
    await expectYearTotal(page, "netProfit", 1500);
    await allChecksPass(page);
  });
});

test.describe("DIYA-GL page — undo", () => {
  test("undo restores the exact prior render, by button and by keyboard", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const before = await page.locator(".year-table").innerText();
    await expect(page.locator("#undo-btn")).toHaveClass(/hidden/);

    await addEntry(page, "purchases", { date: "2025-04-15", account: "advertising", detail: "Undo me", amount: 999 });
    expect(await page.locator(".year-table").innerText()).not.toBe(before);
    await expect(page.locator("#undo-btn")).not.toHaveClass(/hidden/);

    await page.locator("#undo-btn").click();
    await expectYearTable(page, before);
    await expect(page.locator("#undo-btn")).toHaveClass(/hidden/);

    // The same again through the keyboard, so the shortcut is not a second
    // path that only looks like the button.
    await addEntry(page, "purchases", { date: "2025-04-15", account: "advertising", detail: "Undo me again", amount: 123 });
    expect(await page.locator(".year-table").innerText()).not.toBe(before);
    await page.keyboard.press("ControlOrMeta+z");
    await expectYearTable(page, before);
    await expect(page.locator("#undo-btn")).toHaveClass(/hidden/);
  });

  test("mobile portrait offers undo in the topbar", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const start = await yearTotal(page, "netProfit");
    await addEntry(page, "purchases", { date: "2025-04-15", account: "advertising", detail: "Undo me on a phone", amount: 60 });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("#undo-btn")).toBeVisible();

    await page.locator("#undo-btn").click();
    await expect(page.locator("#undo-btn")).toBeHidden();

    // Back on a landscape desktop, the year table shows the book restored.
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await expectYearTotal(page, "netProfit", start);
  });

  test("undo walks back through several edits one at a time", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const start = await yearTotal(page, "netProfit");
    await addEntry(page, "purchases", { date: "2025-04-15", account: "advertising", detail: "First", amount: 100 });
    await addEntry(page, "purchases", { date: "2025-04-16", account: "advertising", detail: "Second", amount: 200 });
    expect(await yearTotal(page, "netProfit")).toBe(start - 300);

    await undo(page);
    await expectYearTotal(page, "netProfit", start - 100);

    await undo(page);
    await expect(page.locator("#undo-btn")).toHaveClass(/hidden/);
    await expectYearTotal(page, "netProfit", start);
  });

  test("a second undo fired before the first settles does not corrupt the undo stack", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const start = await yearTotal(page, "netProfit");
    await addEntry(page, "purchases", { date: "2025-04-15", account: "advertising", detail: "First", amount: 100 });
    await addEntry(page, "purchases", { date: "2025-04-16", account: "advertising", detail: "Second", amount: 200 });
    expect(await yearTotal(page, "netProfit")).toBe(start - 300);

    // Both calls fire in the same tick, so the second reaches undoLastEdit
    // while state.committing is still true from the first and the guard
    // turns it into a no-op -- proving the stack survives even when nothing
    // paces the two calls apart.
    await page.evaluate(() => Promise.all([window.DiyaGlPage.undo(), window.DiyaGlPage.undo()]));

    await expectYearTotal(page, "netProfit", start - 100);
    expect(await page.evaluate(() => window.DiyaGlEdits.undo.depth())).toBe(1);
    await expect(page.locator("#undo-btn")).not.toHaveClass(/hidden/);
  });
});

test.describe("DIYA-GL page — the rung: helpers fix a deliberately broken book", () => {
  test("the featured book passes every book check before anything is broken", async ({ page }) => {
    await openBook(page);
    for (const id of ["book-dates-in-period", "book-accounts-in-chart", "book-amounts-whole-pence"]) {
      await expect(await bookCheck(page, id)).toHaveClass(/pass/);
    }
    await expect((await checksTab(page)).locator(".book-checks-list .check-item.fail")).toHaveCount(0);
    await allChecksPass(page);
  });

  test("the panel opens on what needs attention and folds what passes behind one line", async ({ page }) => {
    await openBook(page);

    // This book's turnover is far past the VAT registration threshold, so
    // its warning is one of the rows the panel opens on.
    const vat = await bookCheck(page, "book-vat-threshold");
    await expect(vat).toBeVisible();
    await expect(vat).toHaveClass(/warn/);
    await expect(vat).toContainText("Warning");
    await expect(vat).toContainText("VAT registration threshold");

    // Every passing check is still there, behind a disclosure that says how
    // many there are rather than printing them all.
    const engineSummary = (await checksTab(page)).locator(".checks-list .checks-passing summary");
    await expect(engineSummary).toHaveText(/^\d+ checks of the figures pass$/);
    await expect((await checksTab(page)).locator(".checks-list .checks-passing .check-item.pass").first()).toBeHidden();
    await engineSummary.click();
    await expect((await checksTab(page)).locator(".checks-list .checks-passing .check-item.pass").first()).toBeVisible();
  });

  test("an entry dated outside the period is caught and moved back into it", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const profitBefore = await yearTotal(page, "netProfit");
    await loadPurchase(page, {
      entryNumber: "FILE-0001",
      postingDate: "2024-05-10",
      accountMainID: "advertising",
      detailComment: "Last year's advertising",
      amount: 500,
    });

    const check = await bookCheck(page, "book-dates-in-period");
    await expect(check).toHaveClass(/fail/);
    await expect(check).toContainText("10 May 2024");
    // Exactly this check moved: one defect, one flipped verdict.
    await expect((await checksTab(page)).locator(".book-checks-list .check-item.fail")).toHaveCount(1);
    await expect((await checksTab(page)).locator(".checks-list .check-item.fail")).toHaveCount(0);

    // The check names the line, so the entry it is talking about can be
    // followed all the way through the fix.
    const offender = await check.locator(".check-offenders li").first().innerText();
    const entryNumber = offender.split(" · ")[0];
    // Dated outside the twelve months, it belongs to no month's grid.
    await yearTab(page);
    await expect(page.locator(`tr.entry-row[data-entry="${entryNumber}"]`)).toHaveCount(0);

    await checksTab(page);
    await check.locator("[data-helper-preview]").click();
    const preview = check.locator(".helper-changes li");
    await expect(preview).toHaveCount(1);
    await expect(preview).toContainText("date 10 May 2024 → 1 Apr 2025");

    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-bst-helper-preview.png"), fullPage: false });

    await check.locator("[data-helper-apply]").click();
    await expect(page.locator("#toast")).toHaveText("Move these entries into the period — applied.");
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/pass/);
    await allChecksPass(page);

    // The entry itself is still there, still £500 against the same account,
    // now sitting in April of the book's own year.
    await yearTab(page);
    const moved = page.locator(`.entries-table[data-journal="purchases"] tr.entry-row[data-entry="${entryNumber}"]`);
    await expect(moved).toHaveCount(1);
    await expect(moved.locator(".entry-amount-input")).toHaveValue("£500.00");
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore - 500);

    // Undo puts the broken book back, helper and all: the whole plan was one
    // step, and the entry is out of the period again.
    await undo(page);
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/fail/);
    await yearTab(page);
    await expect(page.locator(`tr.entry-row[data-entry="${entryNumber}"]`)).toHaveCount(0);
  });

  test("an entry posted outside the chart is caught and reposted so its money arrives", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const profitBefore = await yearTotal(page, "netProfit");

    // The add-entry row only offers accounts the book's own chart carries,
    // so this defect cannot be typed in -- it arrives with the data. The
    // line is installed the way a book from another surface would land,
    // through the page's own setLines seam.
    await page.evaluate(async () => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const imported = {
        entryNumber: "IMPORT-0001",
        sourceJournalID: "purchases",
        postingDate: "2025-04-18",
        accountMainID: "5999",
        amount: 700,
        documentType: "invoice",
        detailComment: "Imported against a code this book has no account for",
      };
      await window.DiyaGlPage.setLines(snapshot.lines.concat([imported]), "import a line");
    });

    // The amount reached no total: the money is simply not in the book.
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore);

    const check = await bookCheck(page, "book-accounts-in-chart");
    await expect(check).toHaveClass(/fail/);
    await expect(check).toContainText("5999");
    await expect((await checksTab(page)).locator(".book-checks-list .check-item.fail")).toHaveCount(1);
    await expect((await checksTab(page)).locator(".checks-list .check-item.fail")).toHaveCount(0);

    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("account 5999 → Other direct costs");

    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-accounts-in-chart")).toHaveClass(/pass/);
    await allChecksPass(page);

    // Reposted, the £700 now lands in the expenses it always belonged in.
    expect(await yearTotal(page, "netProfit")).toBe(profitBefore - 700);
  });

  test("an amount finer than a penny is caught and rounded", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    await loadPurchase(page, {
      entryNumber: "FILE-0001",
      postingDate: "2025-04-19",
      accountMainID: "advertising",
      detailComment: "Third of a bill",
      amount: 100.005,
    });

    const check = await bookCheck(page, "book-amounts-whole-pence");
    await expect(check).toHaveClass(/fail/);
    await expect((await checksTab(page)).locator(".book-checks-list .check-item.fail")).toHaveCount(1);
    await expect((await checksTab(page)).locator(".checks-list .check-item.fail")).toHaveCount(0);
    const entryNumber = (await check.locator(".check-offenders li").first().innerText()).split(" · ")[0];

    await check.locator("[data-helper-preview]").click();
    const preview = check.locator(".helper-changes li");
    await expect(preview).toHaveCount(1);
    await expect(preview).toContainText("amount 100.005 → 100.01");

    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-amounts-whole-pence")).toHaveClass(/pass/);
    await allChecksPass(page);

    // The sheet's own P&L columns round to the pound, so the fix shows on
    // the line itself: the amount the book carries is now a real penny
    // figure rather than a third of one.
    await yearTab(page);
    const rounded = page.locator(`.entries-table[data-journal="purchases"] tr.entry-row[data-entry="${entryNumber}"] .entry-amount-input`);
    await expect(rounded).toHaveValue("£100.01");
  });

  test("no bank-item card: Basic Sole Trader has no bank book to make an entry from", async ({ page }) => {
    await openBook(page);
    await expect(await checksTab(page)).not.toContainText("bank item");
    await expect((await checksTab(page)).locator(".helper-card")).toHaveCount(0);
  });
});

test.describe("DIYA-GL page — drift after an edit", () => {
  test("an uploaded workbook's drift annotations relabel as recalculated once the book is edited", async ({ page }) => {
    await page.setViewportSize(DESKTOP_LANDSCAPE);
    await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
    await page.locator("#file-picker").setInputFiles(path.join(process.cwd(), "examples/bst-latest/GB_Accounts_Basic_Sole_Trader.xlsx"));
    await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });

    // A freshly generated package reconciles, so nothing is annotated yet.
    await expect(page.locator(".pencil-correction")).toHaveCount(0);

    const april = await openAprilEntries(page);
    await addEntry(page, "sales", { date: `${april}-21`, account: "sales-product-b", detail: "Sale the workbook never saw", amount: 1000 });

    // Now the calculated side has moved away from the cached workbook
    // values, and every annotation says so rather than reading as a
    // reconciliation finding.
    await openView(page, "income-tax");
    const corrections = page.locator(".pencil-correction");
    await expect(corrections.first()).toBeVisible();
    await expect(corrections.first().locator(".drift-tag")).toHaveText("recalculated");
    await expect((await checksTab(page)).locator(".drift-summary")).toContainText("figures have changed since the workbook was read.");

    await page.screenshot({ path: path.join(screenshotsDir, "diya-gl-bst-edit-recalculated.png"), fullPage: false });
  });
});

test.describe("DIYA-GL page — correct a whole line", () => {
  test("a sale's name and reference change where they stand, and undo and redo carry both", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const row = page.locator('.entries-table[data-journal="sales"] tr.entry-row').first();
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
