// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-left-out-of-workbook.browser.test.js — a person who downloads the
// spreadsheet package is told which lines of the book it does not hold: in
// the message about the download, and under its button with the day, the
// account's name, the amount and the reason of each. A book whose every line
// is in the workbook gets the message alone.

import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { buildNewBook } from "../../app/lib/diya-gl-new-book.js";
import { writeBookJson } from "../../app/lib/diya-gl-interchange.js";
import { openView } from "./diya-gl-views.js";
import { startEmbeddedServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { submitTakes } from "./submit-answer.js";

const PACKAGE = "Spreadsheet package (.zip)";
const book = buildNewBook({ product: "bst", businessName: "Priory Lane Framing", yearEnd: "2027-04-05" });
book.accounts.purchases["business-entertainment"] = { accountMainDescription: "Client lunches" };
const cost = (entryNumber, postingDate, accountMainID, amount) => ({
  entryNumber,
  sourceJournalID: "purchases",
  postingDate,
  accountMainID,
  amount,
  detailComment: "Mill Lane",
  documentType: "invoice",
  taxCode: "NA",
});
const MATERIALS = cost("OWN-1", "2026-07-01", "stock-and-materials", 120);
const LUNCH = cost("OWN-2", "2026-07-08", "business-entertainment", 45.5);
const DINNER = cost("OWN-3", "2026-09-02", "business-entertainment", 80);

let site;
test.beforeAll(async () => {
  site = await startEmbeddedServer();
});
test.afterAll(() => site.close());
test.beforeEach(({ context }) => signInToSubmit(context));

async function openBook(page, lines) {
  await page.goto(`${site.accountingUrl}/bst.html`, { waitUntil: "domcontentloaded" });
  const buffer = Buffer.from(writeBookJson(book, lines));
  await page.locator("#file-picker").setInputFiles({ name: "own.json", mimeType: "application/json", buffer });
  await expect(page.locator("#save-status")).toHaveText(/^(Saved|Only) in this browser/, { timeout: 30_000 });
}

async function downloadPackage(page) {
  await openView(page, "book");
  const button = page.locator("#view-root .book-downloads").getByRole("button", { name: PACKAGE, exact: true });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return download.suggestedFilename();
}

for (const width of [1440, 390, 320]) {
  test(`at ${width} wide, the line on business entertainment is named under the button`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openBook(page, [MATERIALS, LUNCH]);
    const filename = await downloadPackage(page);

    const toast = page.locator("#toast");
    await expect(toast).toContainText(`Saved ${filename}. One line of the book is not in it.`);
    await toast.getByRole("button", { name: "See it" }).click();

    const message = page.locator("#workbook-left-out");
    await expect(message).toBeFocused();
    await expect(message).toContainText("This line is not in the spreadsheet. Your book keeps it.");
    await expect(message.locator("li")).toHaveText([
      /8 Jul(y)? 2026, Client lunches\s*£?45\.50\s*The workbook has no column for its account\./,
    ]);
    await expect(message).toBeInViewport();
    expect(await message.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const { violations } = await new AxeBuilder({ page }).include("#workbook-left-out").analyze();
    expect(violations).toEqual([]);
    if (process.env.SHOTS_TO) await page.screenshot({ path: path.join(process.env.SHOTS_TO, `left-out-${width}.png`) });
  });
}

test("two lines are both named, the message comes back with the Book tab, and goes when the next package holds every line", async ({
  page,
}) => {
  await openBook(page, [MATERIALS, LUNCH, DINNER]);
  const filename = await downloadPackage(page);
  await expect(page.locator("#toast")).toContainText(`Saved ${filename}. 2 lines of the book are not in it.`);
  await expect(page.locator("#workbook-left-out")).toContainText("These lines are not in the spreadsheet. Your book keeps them.");
  await openView(page, "year");
  await openView(page, "book");
  await expect(page.locator("#workbook-left-out li")).toHaveCount(2);

  await openBook(page, [MATERIALS]);
  await openView(page, "book");
  await expect(page.locator("#workbook-left-out")).toHaveCount(0);
});

test("a book whose every line is in the workbook gets the message about the download alone", async ({ page }) => {
  await openBook(page, [MATERIALS]);
  const filename = await downloadPackage(page);
  await expect(page.locator("#toast")).toHaveText(`Saved ${filename}.`);
  await expect(page.locator("#workbook-left-out")).toHaveCount(0);
});

test("a quick entry names the line under its own package button", async ({ page }) => {
  await submitTakes(page, new URL(site.accountingUrl).origin, ["vat", "itsa-quarterly"]);
  await openBook(page, [LUNCH]);
  await page.goto(`${site.accountingUrl}/bst.html?summary=itsa-quarterly&taxYear=2026-27&to=2026-10-05`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Add to \u2018Priory Lane Framing\u2019" }).click({ timeout: 30_000 });
  await page.locator("#summary-sales-0").fill("360");
  await page.getByRole("button", { name: "Save the book" }).click();
  const button = page.locator('[data-summary-download="package"]');
  await Promise.all([page.waitForEvent("download"), button.click({ timeout: 30_000 })]);

  await page.locator("#toast").getByRole("button", { name: "See it" }).click();
  await expect(page.locator('[data-summary-download="package"] + #workbook-left-out')).toBeFocused();
  await expect(page.locator("#workbook-left-out")).toContainText("Client lunches");
});
