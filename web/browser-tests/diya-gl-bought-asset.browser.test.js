// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-bought-asset.browser.test.js — a purchase on the fixed asset
// account asks what was bought, says what the answer claims, and puts the
// line and its register entry in the book in one step. A purchase that is in
// the book with no answer is a warning on the Checks page, which asks the
// same. Each £10,000 purchase claims what its answer allows.

import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { checksTab, openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const ASSETS = "fixed-asset-purchases";
let site;

test.beforeAll(async () => {
  site = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
});
test.afterAll(() => site.close());
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem("consent.analytics", "declined")));

async function newBook(page, product, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${site.baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#new-book-name").fill("Alder Trading");
  await page.locator("#new-book-year-end").fill(product === "ltd" ? "2026-03-31" : "2026-04-05");
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

const box = (root, name) => root.locator(`[data-add-field="${name}"]`);
const book = (page) => page.evaluate(() => window.DiyaGlPage.currentBook());

// The add row of Purchases, as the Fixed assets view's own button opens it.
async function assetRow(page, product) {
  await openView(page, "fixed-assets");
  await page.getByRole("button", { name: product === "taxi" ? "Add a vehicle you bought" : "Add an asset you bought" }).click();
  if (await page.locator("[data-open-add]").isVisible()) await page.locator("[data-open-add]").click();
  const row = page.locator('.entry-add-row[data-add-journal="purchases"]');
  await expect(box(row, "account")).toHaveValue(ASSETS);
  await expect(box(row, "assetKind")).toBeVisible();
  return row;
}

async function answer(root, { kind, emissions, privateUse }) {
  await box(root, "assetKind").selectOption(kind);
  if (emissions) await box(root, "assetEmissions").selectOption(emissions);
  if (privateUse) await box(root, "assetPrivateUse").fill(privateUse);
}

const SCHEDULE = {
  se: ["Schedule", { equipment: "Q1", main: "R1", special: "AC1" }],
  ltd: ["Schedule", { equipment: "Q1", main: "R1", special: "R1" }],
  bst: ["Fixed Assets", { equipment: "K1", main: "L1" }],
  taxi: ["Fixed Assets", { equipment: "I1", main: "J1", special: "J1" }],
};
const claimed = (page, product, block) =>
  page.evaluate(
    ([sheet, cell]) => {
      const { results } = window.DIYA_GL_SNAPSHOT;
      const key = Object.keys(results).find((name) => name === sheet || name.endsWith(`!${sheet}`));
      return Number(results[key][cell]) || 0;
    },
    [SCHEDULE[product][0], SCHEDULE[product][1][block]],
  );

const CASES = [
  ["se", "a car", { kind: "car", emissions: "low" }, "main", 1800, "claim 18% of its cost"],
  ["se", "a car over 50g/km", { kind: "car", emissions: "high" }, "special", 600, "claim 6% of its cost"],
  ["se", "a car with private use", { kind: "car", emissions: "low", privateUse: "20%" }, "main", 1440, "less your private use"],
  ["se", "a van", { kind: "van" }, "equipment", 10000, "claim 100% of its cost"],
  ["ltd", "a car", { kind: "car", emissions: "low" }, "main", 1800, "claim 18% of its cost"],
  ["ltd", "a car over 50g/km", { kind: "car", emissions: "high" }, "special", 600, "claim 6% of its cost"],
  ["ltd", "a van", { kind: "van" }, "equipment", 10000, "claim 100% of its cost"],
  ["bst", "a car", { kind: "car", emissions: "low" }, "main", 1800, "claim 18% of its cost"],
  ["bst", "a van", { kind: "van" }, "equipment", 10000, "claim 100% of its cost"],
  ["taxi", "a car over 50g/km", { kind: "car", emissions: "high" }, "special", 600, "claim 6% of its cost"],
  ["taxi", "a purpose-built taxi", { kind: "purposeBuiltTaxi" }, "equipment", 10000, "claim 100% of its cost"],
];

for (const [product, what, given, block, claim, words] of CASES) {
  test(`${product}: ${what} of £10,000 claims £${claim}, and the line and its entry come and go together`, async ({ page }) => {
    await newBook(page, product);
    const row = await assetRow(page, product);
    await box(row, "detail").fill("Bought from Alder Motors");
    await box(row, "amount").fill("10000");
    await answer(row, given);
    await expect(row.locator("[data-asset-note]")).toContainText(words);
    await row.locator("[data-add-entry]").click();
    await expect(page.locator("#toast")).toContainText("Added a purchases entry of £10,000.00", { timeout: 30_000 });

    expect(await claimed(page, product, block)).toBeCloseTo(claim, 2);
    const kept = await book(page);
    expect(kept.lines[0]["diya-gl:assetID"]).toBe(kept.book.fixedAssets.at(-1).assetID);
    expect(await (await checksTab(page)).locator(".check-item.fail").allInnerTexts()).toEqual([]);
    await openView(page, "fixed-assets");
    await expect(page.locator("#view-root")).toContainText("Bought from Alder Motors");

    await page.evaluate(() => window.DiyaGlPage.undo());
    const undone = await book(page);
    expect([undone.lines.length, (undone.book.fixedAssets || []).length]).toEqual([0, 0]);
  });
}

test("the Basic Sole Trader row says that its spreadsheet claims too much on a car over 50g/km, and its register shows the car's own claim", async ({
  page,
}) => {
  await newBook(page, "bst");
  const row = await assetRow(page, "bst");
  await box(row, "amount").fill("10000");
  await answer(row, { kind: "car", emissions: "high" });
  await expect(row.locator("[data-asset-note]")).toContainText("HMRC allows only 6% on this car");
  await row.locator("[data-add-entry]").click();
  await expect(page.locator("#toast")).toContainText("Added a purchases entry", { timeout: 30_000 });
  await openView(page, "fixed-assets");
  await expect(page.locator(".register-table tbody tr")).toHaveText([/£10,000\.00\s*£0\.00\s*£1,800\.00\s*£8,200\.00/]);
});

test("a new car with no emissions is told of the first-year claim and its box", async ({ page }) => {
  await newBook(page, "se");
  const row = await assetRow(page, "se");
  await answer(row, { kind: "car", emissions: "none" });
  await expect(row.locator("[data-asset-note]")).toContainText("the whole cost of a new car with no emissions in the first year. Box 52.1");
});

test("the row asks only for a fixed asset, and does not add one until it is answered", async ({ page }) => {
  await newBook(page, "se");
  const row = await assetRow(page, "se");
  await box(row, "amount").fill("10000");
  await expect(box(row, "assetEmissions")).toBeHidden();
  await row.locator("[data-add-entry]").click();
  await expect(box(row, "assetKind")).toBeFocused();
  await expect(row).toContainText("Say what you bought.");
  await answer(row, { kind: "car" });
  await row.locator("[data-add-entry]").click();
  await expect(box(row, "assetEmissions")).toBeFocused();
  expect((await book(page)).lines).toEqual([]);

  await box(row, "account").selectOption("stock-and-materials");
  await expect(box(row, "assetKind")).toBeHidden();
  await row.locator("[data-add-entry]").click();
  await expect(page.locator("#toast")).toContainText("Added a purchases entry", { timeout: 30_000 });
  expect((await book(page)).book.fixedAssets || []).toEqual([]);
});

test("the Checks page asks what a purchase already in the book is", async ({ page }) => {
  await newBook(page, "se");
  await page.evaluate(
    (accountMainID) =>
      window.DiyaGlPage.setLines([
        {
          entryNumber: "OLD-1",
          sourceJournalID: "purchases",
          postingDate: "2025-06-01",
          accountMainID,
          amount: 10000,
          documentType: "invoice",
          detailComment: "Estate car",
        },
      ]),
    ASSETS,
  );
  expect(await claimed(page, "se", "equipment")).toBe(10000);
  const check = (await checksTab(page)).locator('[data-book-check="book-bought-asset-register"]');
  await expect(check).toHaveClass(/warn/);
  const form = check.locator('[data-asset-entry="OLD-1"]');
  await expect(form).toContainText("1 Jun 2025, Estate car, £10,000.00");
  await form.getByRole("button", { name: "Save this answer" }).click();
  await expect(box(form, "assetKind")).toBeFocused();
  await answer(form, { kind: "car", emissions: "high" });
  await form.getByRole("button", { name: "Save this answer" }).click();
  await expect(check).toHaveClass(/pass/, { timeout: 30_000 });
  expect(await claimed(page, "se", "equipment")).toBe(0);
  expect(await claimed(page, "se", "special")).toBeCloseTo(600, 2);
});

for (const width of [1440, 390, 320]) {
  test(`at ${width} wide the questions fit, and axe finds nothing in the row or on the Checks page`, async ({ page }) => {
    await newBook(page, "se", width);
    const row = await assetRow(page, "se");
    await answer(row, { kind: "car", emissions: "none", privateUse: "20" });
    await box(row, "assetKind").scrollIntoViewIfNeeded();
    if (process.env.SHOTS_TO) await page.screenshot({ path: path.join(process.env.SHOTS_TO, `asset-${width}.png`) });
    for (const name of ["assetKind", "assetEmissions", "assetPrivateUse"]) {
      const at = await box(row, name).boundingBox();
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(width);
    }
    expect((await new AxeBuilder({ page }).include('.entry-add-row[data-add-journal="purchases"]').analyze()).violations).toEqual([]);

    await page.goto(`${site.baseUrl}/se.html?example=se-scenario-advanced`, { waitUntil: "domcontentloaded" });
    const check = (await checksTab(page)).locator('[data-book-check="book-bought-asset-register"]');
    await expect(check.locator("[data-asset-entry]").first()).toBeVisible({ timeout: 30_000 });
    await box(check, "assetKind").first().selectOption("car");
    if (process.env.SHOTS_TO) await check.screenshot({ path: path.join(process.env.SHOTS_TO, `asset-check-${width}.png`) });
    expect((await new AxeBuilder({ page }).include('[data-book-check="book-bought-asset-register"]').analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
