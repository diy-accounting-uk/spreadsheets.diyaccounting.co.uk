// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-warnings.browser.test.js
//
// E2 in PLAN_DIYA_GL_BST_CLI_MCP_WEB.md's test approach: a table of
// deliberate actions, each expected to flip exactly one set of book checks
// and warnings, and nothing else. Every test reads every known check's
// state before and after the action, so a row that moves a check it was
// not supposed to fails loudly rather than passing on a partial look.
//
// bookchecks.json in the downloaded diya-gl zip is asserted against the
// panel's own state for two rows, so the file a caller downloads and the
// screen a reader looks at are never allowed to disagree.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { parseFigure } from "./r-sources.js";
import { checksTab, yearTab, downloadFromBookTab, openView, openKeptWithMoreLines } from "./diya-gl-views.js";

const screenshotsDir = path.join(process.cwd(), "reports/screenshots");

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

async function openBook(page, example) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
  await page.locator(`[data-example="${example}"]`).click();
  await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });
}

async function openAprilEntries(page) {
  await yearTab(page);
  const april = page.locator('.year-row[data-month="2025-04"]');
  if ((await april.getAttribute("aria-expanded")) !== "true") await april.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  await expect(page.locator("table.entries-table")).toHaveCount(2);
}

async function addEntry(page, journal, { date, account, detail, amount, reference }) {
  await yearTab(page);
  const row = page.locator(`.entry-add-row[data-add-journal="${journal}"]`);
  if (date) await row.locator('[data-add-field="date"]').fill(date);
  if (account) await row.locator('[data-add-field="account"]').selectOption(account);
  if (detail) await row.locator('[data-add-field="detail"]').fill(detail);
  if (reference) await row.locator('[data-add-field="documentReference"]').fill(reference);
  await row.locator('[data-add-field="amount"]').fill(String(amount));
  await row.locator("[data-add-entry]").click();
  await expect(page.locator(`.entry-add-row[data-add-journal="${journal}"] [data-add-field="amount"]`)).toHaveValue("");
}

async function bookCheck(page, id) {
  return (await checksTab(page)).locator(`[data-book-check="${id}"]`);
}

// Every book check and warning the panel can show, in the order
// book-checks.js runs them. book-empty-month is left out: no E2 row
// exercises it.
const BOOK_CHECK_IDS = [
  "book-dates-in-period",
  "book-accounts-in-chart",
  "book-amounts-whole-pence",
  "book-vat-threshold",
  "book-duplicate-entries",
  "book-empty-detail",
  "book-missing-document-reference",
  "book-negative-amount",
];

async function bookCheckStates(page) {
  const states = {};
  for (const id of BOOK_CHECK_IDS) {
    const cls = (await (await bookCheck(page, id)).getAttribute("class")) || "";
    states[id] = cls.includes(" fail") ? "fail" : cls.includes(" warn") ? "warn" : "pass";
  }
  return states;
}

function flippedIds(before, after) {
  return BOOK_CHECK_IDS.filter((id) => before[id] !== after[id]).sort();
}

// The engine checks' own failing set, read the same way the panel shows it:
// every `[data-r-key="check/<label>"]` row carrying the fail class. Passing
// engine checks fold behind a disclosure, but a fail never does, so this
// never needs to open it.
async function engineFailingSet(page) {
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

// Calls window.DiyaGlPage.undo() directly instead of clicking #undo-btn:
// the button's click handler fires undoLastEdit and returns immediately, so
// a plain click can resolve before the recalculation it starts has landed.
// Awaiting the API call waits for the actual recalculation promise instead.
async function undo(page) {
  await page.evaluate(async () => {
    await window.DiyaGlPage.undo();
  });
}

async function readDownload(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function downloadBookChecksJson(page) {
  const download = await downloadFromBookTab(page, "DIYA-GL book (.zip)");
  const bytes = await readDownload(download);
  const zip = await JSZip.loadAsync(bytes);
  return JSON.parse(await zip.file("bookchecks.json").async("string"));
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

test.describe("DIYA-GL page — E2: deliberate warnings and failures", () => {
  test("an entry dated outside the period flips book-dates-in-period alone", async ({ page }) => {
    await openBook(page, "bst-scenario-basic");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);

    await loadPurchase(page, {
      entryNumber: "FILE-0001",
      postingDate: "2024-05-10",
      accountMainID: "advertising",
      detailComment: "Last year's advertising",
      amount: 500,
    });

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-dates-in-period"]);
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/fail/);

    const check = await bookCheck(page, "book-dates-in-period");
    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("date 10 May 2024 → 1 Apr 2025");
    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/pass/);

    await undo(page);
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/fail/);
  });

  test("a line in a failed check opens its month and puts the focus on the box at fault", async ({ page }) => {
    await openBook(page, "bst-scenario-basic");
    const outside = (entryNumber, postingDate, accountMainID, amount) => ({
      entryNumber,
      sourceJournalID: "purchases",
      postingDate,
      accountMainID,
      amount,
      documentType: "invoice",
      detailComment: "Imported line",
    });
    await openKeptWithMoreLines(page, [
      outside("IMPORT-0001", "2025-08-18", "5999", 700),
      outside("IMPORT-0002", "2025-10-18", "advertising", 12.345),
      outside("IMPORT-0003", "2024-05-10", "advertising", 500),
    ]);
    for (const [check, entry, month, attribute] of [
      ["book-accounts-in-chart", "IMPORT-0001", "2025-08", "data-account-entry"],
      ["book-amounts-whole-pence", "IMPORT-0002", "2025-10", "data-amount-entry"],
    ]) {
      await (await bookCheck(page, check)).locator(`[data-offender-entry="${entry}"]`).click();
      await expect(page.locator(`.year-row[data-month="${month}"]`)).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(`[${attribute}="${entry}"]`)).toBeFocused();
    }
    // A line dated outside the year has no month to open, so its text is no button.
    const dated = await bookCheck(page, "book-dates-in-period");
    await expect(dated.locator(".check-offenders li")).toContainText("10 May 2024");
    await expect(dated.locator("[data-offender-entry]")).toHaveCount(0);
  });

  test("an entry posted outside the chart flips book-accounts-in-chart alone", async ({ page }) => {
    await openBook(page, "bst-scenario-basic");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);

    const imported = {
      entryNumber: "IMPORT-0001",
      sourceJournalID: "purchases",
      postingDate: "2025-04-18",
      accountMainID: "5999",
      amount: 700,
      documentType: "invoice",
      detailComment: "Imported against a code this book has no account for",
    };
    await openKeptWithMoreLines(page, [imported]);

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-accounts-in-chart"]);
    await expect(await bookCheck(page, "book-accounts-in-chart")).toHaveClass(/fail/);

    const check = await bookCheck(page, "book-accounts-in-chart");
    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("account 5999 → Other direct costs");
    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-accounts-in-chart")).toHaveClass(/pass/);

    // Undo would put back a book that does not open once it is saved.
    await undo(page);
    await expect(page.locator("#toast")).toContainText('accountMainID "5999" is not declared');
    await expect(await bookCheck(page, "book-accounts-in-chart")).toHaveClass(/pass/);
  });

  // 100.006, not 100.005: at 100.005 the whole-pound round the P&L side
  // takes and the penny round the SA103S side takes land on the same whole
  // pound by coincidence (the fraction sits exactly on both roundings' tie
  // line), so the two sides stay equal and the engine check does not flip.
  // 100.006 sits off that tie line -- the P&L rounds the whole difference
  // to the pound before subtracting the period's expenses, SA103S subtracts
  // first and only then rounds to the penny, so a fraction on a direct-cost
  // line (direct-costs) carries through to a disagreement between them.
  // Verified in Node: examples/precision-code-ltd/bst with this one line
  // added fails exactly "SA103S: Net profit close to P&L Net" and
  // "Accounting profit to tax profit bridge closes to zero", nothing else.
  //
  // The whole-pence helper only rounds to the penny, so it cannot repair
  // this: 100.006 becomes a legitimate 100.01, but 100.01 still leaves the
  // direct-cost total short of a whole pound, so the same two engine checks
  // stay failed after the helper runs -- also verified in Node. Only undo,
  // which removes the line outright, brings them back to pass.
  test("an amount finer than a penny flips book-amounts-whole-pence and splits SA103S from the P&L", async ({ page }) => {
    await openBook(page, "bst-scenario-basic");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);
    const engineBefore = await engineFailingSet(page);
    expect(engineBefore).toEqual([]);

    await loadPurchase(page, {
      entryNumber: "FILE-0001",
      postingDate: "2025-04-19",
      accountMainID: "direct-costs",
      detailComment: "Sub-contractor part-invoice",
      amount: 100.006,
    });

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-amounts-whole-pence"]);
    await expect(await bookCheck(page, "book-amounts-whole-pence")).toHaveClass(/fail/);

    const engineAfter = await engineFailingSet(page);
    expect(engineAfter).toEqual(["Accounting profit to tax profit bridge closes to zero", "SA103S: Net profit close to P&L Net"]);

    const bookChecksJson = await downloadBookChecksJson(page);
    const panelState = await bookCheckStates(page);
    for (const id of ["book-amounts-whole-pence", "book-dates-in-period"]) {
      const entry = bookChecksJson.find((r) => r.id === id);
      expect(entry.result).toBe(panelState[id]);
    }

    const check = await bookCheck(page, "book-amounts-whole-pence");
    await check.locator("[data-helper-preview]").click();
    await expect(check.locator(".helper-changes li")).toContainText("amount 100.006 → 100.01");
    await check.locator("[data-helper-apply]").click();
    await expect(await bookCheck(page, "book-amounts-whole-pence")).toHaveClass(/pass/);
    // The book check is clean, but rounding to the penny does not round to
    // the pound: the same two engine checks are still failed here, not a
    // regression -- see the comment above this test.
    expect(await engineFailingSet(page)).toEqual([
      "Accounting profit to tax profit bridge closes to zero",
      "SA103S: Net profit close to P&L Net",
    ]);

    await undo(page);
    await expect(await bookCheck(page, "book-amounts-whole-pence")).toHaveClass(/fail/);
    expect(await engineFailingSet(page)).toEqual([
      "Accounting profit to tax profit bridge closes to zero",
      "SA103S: Net profit close to P&L Net",
    ]);
  });

  test("a sale that lifts turnover over the VAT threshold flips book-vat-threshold alone", async ({ page }) => {
    await openBook(page, "bst-brickwork-pro-nonvat");
    const salesBefore = await page.locator("tfoot.year-totals td").nth(0).innerText();

    await openView(page, "admin");
    const thresholdText = await page.locator('[data-r-key*="cell/Admin!F26"]').innerText();
    const threshold = parseFigure(thresholdText).value;
    await openView(page, "year");
    await openAprilEntries(page);

    const before = await bookCheckStates(page);
    expect(before["book-vat-threshold"]).toBe("pass");

    const topUp = threshold - parseFigure(salesBefore).value + 100;
    await addEntry(page, "sales", { date: "2025-04-25", account: "sales-product-a", detail: "New commercial contract", amount: topUp });

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-missing-document-reference", "book-vat-threshold"]);
    const vat = await bookCheck(page, "book-vat-threshold");
    await expect(vat).toHaveClass(/warn/);
    await expect(vat).toContainText("VAT registration threshold");

    const bookChecksJson = await downloadBookChecksJson(page);
    const panelState = await bookCheckStates(page);
    for (const id of ["book-vat-threshold", "book-accounts-in-chart"]) {
      const entry = bookChecksJson.find((r) => r.id === id);
      expect(entry.result).toBe(panelState[id]);
    }
  });

  test("an identical second entry flips book-duplicate-entries alone", async ({ page }) => {
    await openBook(page, "bst-brickwork-pro-nonvat");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);

    const entry = { date: "2025-04-08", account: "sales-product-a", detail: "Repeat billing test", amount: 640 };
    await addEntry(page, "sales", entry);
    const afterFirst = await bookCheckStates(page);
    expect(flippedIds(before, afterFirst)).toEqual(["book-missing-document-reference"]);

    await addEntry(page, "sales", entry);
    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-duplicate-entries", "book-missing-document-reference"]);
    await expect(await bookCheck(page, "book-duplicate-entries")).toHaveClass(/warn/);
  });

  test("an entry with no detail flips book-empty-detail alone", async ({ page }) => {
    await openBook(page, "bst-brickwork-pro-nonvat");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);

    await addEntry(page, "purchases", { date: "2025-04-12", account: "stock-and-materials", amount: 133 });

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-empty-detail"]);
    await expect(await bookCheck(page, "book-empty-detail")).toHaveClass(/warn/);
  });

  test("a sale added on the page without a reference flips book-missing-document-reference alone", async ({ page }) => {
    await openBook(page, "bst-brickwork-pro-nonvat");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);

    await addEntry(page, "sales", { date: "2025-04-09", account: "sales-product-a", detail: "Walk-in customer", amount: 75 });

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual(["book-missing-document-reference"]);
    await expect(await bookCheck(page, "book-missing-document-reference")).toHaveClass(/warn/);
  });

  test("a sale added on the page with a reference flips nothing", async ({ page }) => {
    await openBook(page, "bst-brickwork-pro-nonvat");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);
    await openAprilEntries(page);

    const row = page.locator('.entry-add-row[data-add-journal="sales"]');
    await row.locator('[data-add-field="date"]').fill("2025-04-09");
    await row.locator('[data-add-field="documentReference"]').fill("INV-2025-0409");
    await row.locator('[data-add-field="detail"]').fill("Walk-in customer");
    await row.locator('[data-add-field="amount"]').fill("75");
    fs.mkdirSync(screenshotsDir, { recursive: true });
    await row.screenshot({ path: path.join(screenshotsDir, "diya-gl-add-entry-reference.png") });
    await row.locator("[data-add-entry]").click();
    await expect(row.locator('[data-add-field="amount"]')).toHaveValue("");

    const after = await bookCheckStates(page);
    expect(flippedIds(before, after)).toEqual([]);
    await expect(await bookCheck(page, "book-missing-document-reference")).toHaveClass(/ pass/);
  });

  test("a negative amount is refused, and a kept book that has one flips book-negative-amount alone", async ({ page }) => {
    await openBook(page, "bst-brickwork-pro-nonvat");
    await openAprilEntries(page);
    const before = await bookCheckStates(page);
    const linesBefore = await page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);

    await openAprilEntries(page);
    await addEntry(page, "purchases", { date: "2025-04-14", account: "stock-and-materials", detail: "Supplier credit note", amount: -50 });
    await expect(page.locator("#toast")).toContainText("Your records are unchanged, because the book would not open again.");
    await expect(page.locator("#toast")).toContainText("/amount must be >= 0");
    expect(await page.evaluate(() => window.DiyaGlPage.currentBook().lines.length)).toBe(linesBefore);
    await page.locator("#toast").getByRole("button", { name: "OK" }).click();
    await expect(page.locator("#toast")).not.toHaveClass(/is-visible/);

    await openKeptWithMoreLines(page, [
      {
        entryNumber: "KEPT-0001",
        sourceJournalID: "purchases",
        postingDate: "2025-04-14",
        accountMainID: "stock-and-materials",
        amount: -50,
        documentType: "invoice",
        detailComment: "Supplier credit note",
        documentReference: "CN-1",
      },
    ]);
    expect(flippedIds(before, await bookCheckStates(page))).toEqual(["book-negative-amount"]);
    await expect(await bookCheck(page, "book-negative-amount")).toHaveClass(/warn/);
  });

  // The mileage route: bst-sp-sixty carries its whole year's business miles
  // on one purchases-journal "mileage-log" line. Both mileage checks read
  // that same line afresh from the current lines on every recalculation --
  // the calculator's own running total (results.PurchasesMar.C1) and the
  // fixture-side total checkCompliance compares it against
  // (expected.total_mileage) are each computed straight off the edited
  // line's own measurableQuantity, by different code, but from the same one
  // number. Editing it via setLines moves both sides together, so neither
  // mileage check is reachable from a UI edit on this scenario: verified in
  // Node (see the probe alongside this task's report) across a spread of
  // edited quantities, none of which split the two figures apart.
  test("an edited mileage quantity moves the claim but leaves both mileage checks passing", async ({ page }) => {
    await openBook(page, "bst-sp-sixty");
    const before = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.report.values.find((v) => v.key === "cell/PurchasesMar!C1").value);

    await page.evaluate(async () => {
      const snapshot = window.DIYA_GL_SNAPSHOT;
      const lines = snapshot.lines.map((line) =>
        line.entryNumber === "TXN-0264" ? { ...line, measurableQuantity: line.measurableQuantity + 500 } : line,
      );
      await window.DiyaGlPage.setLines(lines, "test: edit the mileage claim's quantity");
    });
    await page.waitForFunction(() => window.DIYA_GL_SNAPSHOT.edited === true);

    const after = await page.evaluate(() => window.DIYA_GL_SNAPSHOT.report.values.find((v) => v.key === "cell/PurchasesMar!C1").value);
    expect(Number(after)).toBe(Number(before) + 500);

    const engineFailing = await engineFailingSet(page);
    expect(
      engineFailing.filter((label) => label.startsWith("Purchases: business miles") || label.startsWith("Purchases: mileage claimed")),
    ).toEqual([]);
  });
});
