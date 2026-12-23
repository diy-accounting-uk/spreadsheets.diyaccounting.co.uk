// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-line-vat.browser.test.js
//
// A sale or purchase line in a VAT-registered book takes and shows its VAT code, net, VAT and
// gross: the VAT quick entry's line shows its stated VAT, a new line is added from a gross and a
// VAT as an invoice prints them, the quick entry's line takes a new VAT where it stands, and VAT
// box 1 reads the typed VAT. A book that is not VAT registered keeps one Amount column.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { readBookSource } from "../../app/lib/diya-gl-interchange.js";
import { deriveVatReturn } from "../../app/lib/derivations/vat-return.js";

const BOX_1 = "cell/Vat.xlsx!VATQtr3!G9";
const BOX_6 = "cell/Vat.xlsx!VATQtr3!G21";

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

// A Self Employed book from the VAT quick entry: UK sales of 767.00 net and 344.00 VAT for the
// quarter to 31 December 2026, kept as one line of 1,111.00 that states its VAT.
async function openQuickEntryBook(page, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${baseUrl}/se.html?summary=vat&from=2026-10-01&to=2026-12-31`, { waitUntil: "domcontentloaded" });
  await page.locator("#summary-name").fill("Holt Carpentry");
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  await page.locator("#summary-uk-sales-net").fill("767.00");
  await page.locator("#summary-uk-sales-vat").fill("344.00");
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-heading")).toHaveText("Saved in this browser", { timeout: 30_000 });
  await page.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Open Holt Carpentry" }).click();
  await expect(page.locator("#app-title")).toContainText("Holt Carpentry", { timeout: 30_000 });
}

async function openMonthSales(page, monthKey) {
  await page.locator('.tab-btn[data-view="year"]').click();
  const row = page.locator(`.year-row[data-month="${monthKey}"]`);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const table = page.locator('table.entries-table[data-journal="sales"]');
  await expect(table).toBeVisible();
  return table;
}

const openDecemberSales = (page) => openMonthSales(page, "2026-12");

async function vatBox(page, key) {
  await page.locator('.tab-btn[data-view="vat"]').click();
  const box = page.locator(`#view-root [data-r-key*="${key}"]`);
  await expect(box).toHaveCount(1);
  return box;
}

test.describe("a VAT-registered book's sales and purchase lines", () => {
  test("the columns are date, account, reference, detail, VAT code, net, VAT and gross", async ({ page }) => {
    await openQuickEntryBook(page);
    const table = await openDecemberSales(page);
    await expect(table.locator("thead th")).toHaveText([
      "Date",
      "Account",
      "Reference",
      "Detail",
      "VAT code",
      "Net",
      "VAT",
      "Gross",
      "Add or remove",
    ]);
    const line = table.locator("tbody tr.entry-row").first();
    await expect(line.locator("[data-vat-code-entry]")).toHaveValue("S");
    await expect(line.locator("[data-vat-net-entry]")).toHaveValue("£767.00");
    await expect(line.locator("[data-vat-vat-entry]")).toHaveValue("£344.00");
    await expect(line.locator("[data-vat-gross-entry]")).toHaveValue("£1,111.00");
    const add = table.locator(".entry-add-row");
    for (const name of ["VAT", "Net", "Gross"]) {
      await expect(add.getByLabel(`${name} for the new sales entry`, { exact: true })).toBeVisible();
    }
  });

  test("a line added from a gross and a VAT keeps the VAT as typed, and box 1 reads it", async ({ page }) => {
    await openQuickEntryBook(page);
    const table = await openDecemberSales(page);
    const add = table.locator(".entry-add-row");
    await add.getByLabel("Detail for the new sales entry").fill("Fitted wardrobes");
    await add.getByLabel("Gross for the new sales entry").fill("1111.00");
    await add.getByLabel("VAT for the new sales entry", { exact: true }).fill("344.00");
    await expect(add.getByLabel("Net for the new sales entry")).toHaveValue("767.00");
    await add.getByRole("button", { name: "Add" }).click();

    const added = table.locator("tbody tr.entry-row").filter({ has: page.locator('[data-name-entry][value="Fitted wardrobes"]') });
    await expect(added).toHaveCount(1, { timeout: 30_000 });
    await expect(added.locator("[data-vat-net-entry]")).toHaveValue("£767.00");
    await expect(added.locator("[data-vat-vat-entry]")).toHaveValue("£344.00");
    await expect(added.locator("[data-vat-gross-entry]")).toHaveValue("£1,111.00");

    await expect(await vatBox(page, BOX_1)).toHaveText("688.00");
    await expect(await vatBox(page, BOX_6)).toHaveText("1,534");
  });

  test("a gross alone takes the code's rate for the VAT; a net alone too", async ({ page }) => {
    await openQuickEntryBook(page);
    const table = await openDecemberSales(page);
    const add = table.locator(".entry-add-row");
    const net = add.getByLabel("Net for the new sales entry");
    const vat = add.getByLabel("VAT for the new sales entry", { exact: true });
    const gross = add.getByLabel("Gross for the new sales entry");
    await gross.fill("100.00");
    await expect(vat).toHaveValue("16.67");
    await expect(net).toHaveValue("83.33");
    await gross.fill("");
    await expect(vat).toHaveValue("");
    await net.fill("250");
    await expect(vat).toHaveValue("50.00");
    await expect(gross).toHaveValue("300.00");
    await add.getByLabel("VAT code for the new sales entry").selectOption("Z");
    await expect(vat).toHaveValue("0.00");
    await expect(gross).toHaveValue("250.00");
  });

  test("the quick entry's line takes a new VAT where it stands, and box 1 follows", async ({ page }) => {
    await openQuickEntryBook(page);
    const table = await openDecemberSales(page);
    const line = table.locator("tbody tr.entry-row").first();
    const vat = line.locator("[data-vat-vat-entry]");
    await vat.fill("200.00");
    await vat.press("Enter");
    await expect(line.locator("[data-vat-net-entry]")).toHaveValue("£911.00", { timeout: 30_000 });
    await expect(line.locator("[data-vat-gross-entry]")).toHaveValue("£1,111.00");
    // The box keeps the focus after the commit, so it holds the stored form.
    await expect(line.locator("[data-vat-vat-entry]")).toHaveValue("200.00");
    await expect(await vatBox(page, BOX_1)).toHaveText("200.00");

    // The book the page keeps carries the VAT as typed on the line.
    await page.locator('.tab-btn[data-view="book"]').click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#view-root .book-downloads").getByRole("button", { name: "DIYA-GL book (.zip)", exact: true }).click(),
    ]);
    const kept = await readBookSource(new Uint8Array(fs.readFileSync(await download.path())), download.suggestedFilename());
    expect(kept.lines.map((one) => [one.taxCode, one.amount, one.taxAmount])).toEqual([["S", 1111, 200]]);
    const derived = await deriveVatReturn(kept.book, kept.lines, { periodEnd: "2026-12-31" });
    expect(derived.boxes.box1).toBe(200);
  });

  test("a new code keeps the gross and takes the code's VAT", async ({ page }) => {
    await openQuickEntryBook(page);
    const table = await openDecemberSales(page);
    const line = table.locator("tbody tr.entry-row").first();
    await line.locator("[data-vat-code-entry]").selectOption("Z");
    await expect(line.locator("[data-vat-vat-entry]")).toHaveValue("£0.00", { timeout: 30_000 });
    await expect(line.locator("[data-vat-net-entry]")).toHaveValue("£1,111.00");
    await expect(line.locator("[data-vat-gross-entry]")).toHaveValue("£1,111.00");
  });

  test("a VAT on a line that does not fit its gross is refused, and the line is unchanged", async ({ page }) => {
    await openQuickEntryBook(page);
    const table = await openDecemberSales(page);
    const add = table.locator(".entry-add-row");
    await add.getByLabel("VAT code for the new sales entry").selectOption("E");
    await add.getByLabel("Gross for the new sales entry").fill("100.00");
    await add.getByLabel("VAT for the new sales entry", { exact: true }).fill("20.00");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(add.locator('[data-add-field="vat"]')).toHaveAccessibleDescription("A E line carries no VAT. Leave the VAT at 0.00.");
    await expect(table.locator("tbody tr.entry-row")).toHaveCount(1);
  });

  test("a book that is not VAT registered keeps one Amount column", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/se.html?example=se-brickwork-pro-nonvat`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    const month = await page.locator(".year-row").first().getAttribute("data-month");
    const table = await openMonthSales(page, month);
    await expect(table.locator("thead th")).toHaveText(["Date", "Account", "Reference", "Detail", "Amount", "Add or remove"]);
    await expect(table.locator("[data-vat-gross-entry]")).toHaveCount(0);
    await expect(table.locator(".entry-add-row [data-add-field='amount']")).toHaveCount(1);
  });
});

test.describe("a VAT-registered book's month", () => {
  async function monthVat(page, journal) {
    const line = page.locator(`.month-vat-line[data-month-vat="${journal}"]`);
    await expect(line).toHaveCount(1);
    return {
      net: line.locator('[data-month-vat-figure="net"]'),
      vat: line.locator('[data-month-vat-figure="vat"]'),
      gross: line.locator('[data-month-vat-figure="gross"]'),
      line,
    };
  }

  test("the open month gives its sales and purchases as net, VAT and gross, and the month rows name their columns as net", async ({
    page,
  }) => {
    await openQuickEntryBook(page);
    await openDecemberSales(page);
    const sales = await monthVat(page, "sales");
    await expect(sales.line).toHaveText("Sales £767.00 net, £344.00 VAT, £1,111.00 gross");
    const purchases = await monthVat(page, "purchases");
    await expect(purchases.line).toHaveText("Purchases £0.00 net, £0.00 VAT, £0.00 gross");

    const heads = await page.locator(".year-table > thead th").allTextContents();
    expect(heads[0]).toBe("Month");
    expect(heads.slice(1).filter((head) => !head.endsWith(", net"))).toEqual([]);
    await expect(page.locator('.year-row[data-month="2026-12"] td').nth(1)).toHaveText("£767.00");
  });

  test("a purchase added from its gross joins the month's purchases at the code's VAT", async ({ page }) => {
    await openQuickEntryBook(page);
    await openDecemberSales(page);
    await page.locator('.journal-switch-btn[data-journal-switch="purchases"]').click();
    const add = page.locator('table.entries-table[data-journal="purchases"] .entry-add-row');
    await add.getByLabel("Detail for the new purchases entry").fill("Timber");
    await add.getByLabel("Gross for the new purchases entry").fill("120.00");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(page.locator("#toast")).toContainText("Added a purchases entry of £120.00", { timeout: 30_000 });
    const purchases = await monthVat(page, "purchases");
    await expect(purchases.net).toHaveText("£100.00");
    await expect(purchases.vat).toHaveText("£20.00");
    await expect(purchases.gross).toHaveText("£120.00");
  });

  test("a book that is not VAT registered gives no VAT figures and names no column as net", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/se.html?example=se-brickwork-pro-nonvat`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
    const month = await page.locator(".year-row").first().getAttribute("data-month");
    await openMonthSales(page, month);
    await expect(page.locator(".month-vat-figures")).toHaveCount(0);
    await expect(page.locator(".year-table .col-basis")).toHaveCount(0);
  });
});
