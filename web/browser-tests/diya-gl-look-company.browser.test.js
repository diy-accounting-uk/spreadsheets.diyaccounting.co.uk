// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-look-company.browser.test.js
//
// What a company's owner meets who has never seen the site: a file opened from the keyboard, a new
// company's empty views, and the figures and words that the shared parts print.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
});
test.afterAll(async () => {
  await server.close();
});

async function newCompany(page, { product = "ltd", vatRegistered = true, yearEnd = "2026-03-31" } = {}) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${server.baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#new-book-name").fill("Alder Joinery Ltd");
  await page.locator("#new-book-year-end").fill(yearEnd);
  if (vatRegistered) await page.locator("#new-book-vat").check();
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator(".year-table-scroll").first()).toBeAttached({ timeout: 30_000 });
}

test("a file opens from the keyboard: Tab reaches the button, which shows the focus, and Enter or Space opens the chooser", async ({
  page,
}) => {
  await page.goto(`${server.baseUrl}/index.html`);
  const picker = page.locator("#file-picker");
  await expect(picker).toBeAttached();
  const opened = [];
  page.on("filechooser", (chooser) => opened.push(chooser));
  await page.locator("#start-open-heading").focus();
  await page.keyboard.press("Tab");
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAccessibleName("Choose a file");
  const ring = await page.locator(".file-picker-label").evaluate((label) => getComputedStyle(label).boxShadow);
  expect(ring).not.toBe("none");
  await page.keyboard.press("Space");
  await expect.poll(() => opened.length).toBe(1);
  await page.keyboard.press("Enter");
  await expect.poll(() => opened.length).toBe(2);
});

test("a new company's registers say that they are empty, with no nameless member of no shares", async ({ page }) => {
  await newCompany(page);
  await openView(page, "company");
  const said = (title) =>
    page
      .locator(".panel-card")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
      .locator("tbody tr");
  await expect(said("Directors and secretary")).toHaveText(["Your records name no director or secretary."]);
  await expect(said("Register of members")).toHaveText(["Your records name no member."]);
  await expect(said("Directors' interests")).toHaveText(["Your records hold no director's interest."]);
  await expect(said("Charges and debentures")).toHaveText(["Your records hold no charge or debenture."]);
});

test("the accounts of a company with no named director are signed by a director, and the notes stand clear of the cards", async ({
  page,
}) => {
  await newCompany(page);
  await openView(page, "accounts");
  await expect(page.locator(".form-statement").last()).toHaveText("Signed on behalf of the board by a director.");
  const notes = page.locator(".view-lede.between-cards");
  await expect(notes).toHaveCount(2);
  for (const note of await notes.all()) {
    const gap = await note.evaluate((el) => el.getBoundingClientRect().top - el.previousElementSibling.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(8);
  }
});

test("the line under a table's row is one line, from its heading to its last figure", async ({ page }) => {
  await newCompany(page);
  for (const view of ["bank", "trial-balance", "fixed-assets", "payroll"]) {
    await openView(page, view);
    const pairs = await page
      .locator(".register-table tbody tr:has(th):has(td)")
      .evaluateAll((rows) =>
        rows.map((row) => [row.querySelector("th"), row.querySelector("td")].map((cell) => getComputedStyle(cell).borderBottomColor)),
      );
    if (view !== "trial-balance") expect(pairs.length, view).toBeGreaterThan(0);
    for (const [heading, figure] of pairs) expect(heading, view).toBe(figure);
  }
});

const ADD_ASSET = `
  lines.push({ entryNumber: "LOOK-1", sourceJournalID: "purchases", postingDate: "2025-04-10", accountMainID: "fixed-asset-purchases", amount: 1080,
    documentType: "invoice", detailComment: "Bandsaw", taxCode: "S", taxRate: 0.2 });
  lines.push({ entryNumber: "LOOK-2", sourceJournalID: "sales", postingDate: "2025-04-11", accountMainID: "sales-product-a", amount: 12000,
    documentType: "invoice", detailComment: "Mrs Patel", taxCode: "S", taxRate: 0.2 });`;

async function changeLines(page, change) {
  await page.evaluate((source) => {
    const lines = window.DiyaGlPage.currentBook().lines.map((line) => ({ ...line }));
    new Function("lines", source)(lines);
    return window.DiyaGlPage.setLines(lines, "a change", "Changed.");
  }, change);
}

test("the trial balance shows an account by its name with its code under it, and never by a name from the program", async ({ page }) => {
  await newCompany(page);
  await changeLines(page, ADD_ASSET);
  await openView(page, "trial-balance");
  const accounts = page.locator(".trial-balance-account-btn");
  const words = await accounts.evaluateAll((buttons) =>
    buttons.map((button) => [
      button.dataset.trialBalanceAccount,
      ...[...button.querySelectorAll("span > span")].map((span) => span.textContent),
    ]),
  );
  expect(words).toContainEqual([
    "plant-and-machinery-depreciation",
    "Accumulated depreciation, plant and machinery",
    "plant-and-machinery-depreciation",
  ]);
  for (const [account, name, code] of words) {
    expect(code).toBe(account);
    expect(name).toMatch(/^[A-Z]/);
  }
  await expect(accounts.filter({ hasText: "Accumulated depreciation, plant and machinery" })).toHaveText(
    /^Accumulated depreciation, plant and machinery\s*plant-and-machinery-depreciation$/,
  );
  await expect(accounts.filter({ hasText: "Corporation tax charge" })).toHaveText(/^Corporation tax charge\s*corporation-tax-charge$/);
  for (const text of await accounts.allInnerTexts()) expect(text).not.toMatch(/[a-z]-[a-z]+-?[a-z]*\s|\d-dep/);
  await accounts.filter({ hasText: "Corporation tax charge" }).click();
  await expect(page.locator("#trial-balance-lines").getByRole("heading")).toHaveText(/^Lines for Corporation tax charge, /);
  const picker = await page.locator("#trial-balance-period").boundingBox();
  expect(picker.height).toBeGreaterThanOrEqual(44);
});

test("an asset costs the same where it was bought and on the schedule: without its VAT", async ({ page }) => {
  await newCompany(page);
  await changeLines(page, ADD_ASSET);
  await openView(page, "fixed-assets");
  await expect(page.locator("tr").filter({ hasText: "Bandsaw" })).toContainText("£900.00");
  await expect(page.locator(".kv-table tr").filter({ hasText: "Total cost of every asset on the schedule" })).toContainText("£900.00");
});

test("on the Flat Rate Scheme an asset under £2,000 keeps its VAT in its cost, as on the schedule", async ({ page }) => {
  await newCompany(page);
  await page.evaluate(async () => {
    const { book } = window.DiyaGlPage.currentBook();
    const scheme = { "diya-gl:vatFlatRateScheme": true, "diya-gl:vatFlatRatePercent": 12.5 };
    const entityInformation = { ...book.entityInformation, ...scheme };
    await window.DiyaGlPage.helpers.commitBook({ ...book, entityInformation }, "join the scheme", "Joined.");
    const asset = (number, detailComment, amount) => ({
      entryNumber: `ASSET-${number}`,
      sourceJournalID: "purchases",
      postingDate: "2025-08-12",
      accountMainID: "fixed-asset-purchases",
      amount,
      documentType: "invoice",
      detailComment,
      taxCode: "S",
      taxRate: 0.2,
    });
    await window.DiyaGlPage.setLines([asset(1, "Bandsaw", 1200), asset(2, "Lathe", 2400)], "buy two assets");
  });
  await openView(page, "fixed-assets");
  await expect(page.locator("tr").filter({ hasText: "Bandsaw" })).toContainText("£1,200.00");
  await expect(page.locator("tr").filter({ hasText: "Lathe" })).toContainText("£2,000.00");
  await expect(page.locator(".kv-table tr").filter({ hasText: "Total cost of every asset on the schedule" })).toContainText("£3,200.00");
});

test("the VAT view says why a quarter can fall outside the year, in words that hold for a company whose quarters fit it", async ({
  page,
}) => {
  await newCompany(page);
  await openView(page, "vat-returns");
  const card = page.locator(".panel-card").filter({ hasText: "What the returns cover" });
  await expect(card).toContainText("HMRC sets when your VAT quarters end, so a quarter can start or end outside the year.");
  await expect(card).not.toContainText("stagger");
  await expect(card.locator("li").first()).toHaveText("Quarter 1: 1 Apr 2025 to 30 Jun 2025.");
});

async function pasteIntoSales(page, text) {
  await page.locator('[data-add-field="date"]').first().focus();
  await page.evaluate((copied) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", copied);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, text);
}

test("rows with a column missing say how to paste them, and pasted that way they go in", async ({ page }) => {
  await newCompany(page);
  const row = "04/04/2025\tINV-002\tCafe Bruno, shelving\t600.00";
  await pasteIntoSales(page, `${row}\n${row}`);
  const preview = page.locator(".paste-preview");
  await expect(preview).toContainText("date, account, reference, detail, VAT code, net, VAT, gross.");
  await expect(preview).toContainText("To leave a column out, copy the headings with the rows: the columns are then matched by them.");
  await preview.getByRole("button", { name: "Cancel" }).click();
  await pasteIntoSales(page, `Date\tReference\tDetail\tGross\n${row}`);
  await preview.getByRole("button", { name: "Add 1 line" }).click();
  await expect(page.locator("#toast")).toContainText("Added 1 line to Sales.");
});

test("a detail changed from the keyboard keeps the focus on the box that Tab went to", async ({ page }) => {
  await newCompany(page);
  await openView(page, "business-details");
  const telephone = page.getByLabel("Telephone number");
  await telephone.fill("0114 496 0000");
  await telephone.press("Tab");
  await expect(page.locator("#toast")).toContainText("Changed");
  await expect(page.getByLabel("Principal activity")).toBeFocused();
  await expect(telephone).toHaveValue("0114 496 0000");
});

for (const colorScheme of ["light", "dark"]) {
  test(`selected text reads in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await newCompany(page);
    const ratio = await page
      .locator('[data-add-field="date"]')
      .first()
      .evaluate((box) => {
        const style = getComputedStyle(box, "::selection");
        const light = (value) => {
          const [r, g, b] = value.match(/[\d.]+/g).map((part) => {
            const share = Number(part) / 255;
            return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const [darker, lighter] = [light(style.color), light(style.backgroundColor)].sort((a, b) => a - b);
        return (lighter + 0.05) / (darker + 0.05);
      });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}

test("a business that is not VAT registered is offered no table behind five returns", async ({ page }) => {
  await newCompany(page, { product: "se", vatRegistered: false, yearEnd: "2026-04-05" });
  await openView(page, "vat");
  await expect(page.locator("#view-root")).toContainText("This business is not VAT registered, so it makes no VAT return.");
  await expect(page.locator(".vat-interface > summary")).toHaveText("The workbook's own VAT table, with no VAT in it");
});

test("a taxi driver's tax computation says in a whole sentence what it is", async ({ page }) => {
  await newCompany(page, { product: "taxi", vatRegistered: false, yearEnd: "2026-04-05" });
  await openView(page, "tax-computation");
  await expect(page.locator("#view-root")).toContainText("This is an indication, for your information only");
});
