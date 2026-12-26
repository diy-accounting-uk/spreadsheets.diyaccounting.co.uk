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

test("the register follows the purchase when it is changed, moved or deleted, and Undo and Redo carry both", async ({ page }) => {
  await newBook(page, "ltd");
  const row = await assetRow(page, "ltd");
  await box(row, "detail").fill("Estate car");
  await box(row, "amount").fill("10000");
  await answer(row, { kind: "car", emissions: "low" });
  await row.locator("[data-add-entry]").click();
  await expect(page.locator("#toast")).toContainText("Added a purchases entry", { timeout: 30_000 });
  const entryNumber = (await book(page)).lines[0].entryNumber;
  const register = async () =>
    ((await book(page)).book.fixedAssets || []).map(({ cost, acquiredDate }) => [cost, String(acquiredDate).slice(0, 10)]);
  const step = (name) => page.evaluate((name) => window.DiyaGlPage[name](), name);
  const bought = [[10000, "2025-04-01"]];
  expect(await register()).toEqual(bought);

  await page.locator(`[data-amount-entry="${entryNumber}"]`).fill("12500");
  await page.locator(`[data-amount-entry="${entryNumber}"]`).press("Enter");
  await expect.poll(register).toEqual([[12500, "2025-04-01"]]);
  await page.locator(`[data-date-entry="${entryNumber}"]`).fill("20 Apr 2025");
  await page.locator(`[data-date-entry="${entryNumber}"]`).press("Enter");
  await expect.poll(register).toEqual([[12500, "2025-04-20"]]);
  await step("undo");
  await step("undo");
  expect(await register()).toEqual(bought);

  await page.locator(`[data-account-entry="${entryNumber}"]`).selectOption("stock-and-materials");
  await expect.poll(register).toEqual([]);
  expect((await book(page)).lines[0]["diya-gl:assetID"]).toBeUndefined();
  await step("undo");
  expect(await register()).toEqual(bought);

  await page.locator(`[data-delete-entry="${entryNumber}"]`).click();
  await page.locator(`[data-delete-reason="${entryNumber}"]`).fill("Entered twice");
  await page.locator(`[data-delete-confirm="${entryNumber}"]`).click();
  await expect.poll(register).toEqual([]);
  expect((await book(page)).lines).toEqual([]);
  expect(await claimed(page, "ltd", "main")).toBe(0);
  await step("undo");
  expect(await register()).toEqual(bought);
  expect(await claimed(page, "ltd", "main")).toBeCloseTo(1800, 2);
  await step("redo");
  expect(await register()).toEqual([]);
  await expect((await checksTab(page)).locator('[data-book-check="book-asset-without-purchase"]')).toHaveClass(/pass/);
});

test("the Checks page takes off an asset that has no purchase", async ({ page }) => {
  await newBook(page, "se");
  await page.evaluate(async () => {
    const { book } = window.DiyaGlPage.currentBook();
    const asset = {
      assetID: "FA-001",
      class: "motorVehicles",
      car: true,
      description: "Estate car",
      cost: 10000,
      acquiredDate: "2025-06-01",
    };
    const bookId = "kept-with-an-asset-alone";
    const kept = { ...book, fixedAssets: [asset] };
    await window.DiyaGlAutosave.saveBook({
      bookId,
      savedAt: new Date().toISOString(),
      book: kept,
      lines: [],
      source: { label: "kept", kind: "test" },
    });
    await window.DiyaGlPage.openSavedBook(bookId);
  });
  const check = (await checksTab(page)).locator('[data-book-check="book-asset-without-purchase"]');
  await expect(check).toHaveClass(/warn/);
  await expect(check).toContainText("no purchase for these assets");
  await check.locator("[data-helper-preview]").click();
  await expect(check.locator(".helper-changes li")).toContainText("FA-001 — asset Estate car £10000.00");
  await check.locator("[data-helper-apply]").click();
  await expect(check).toHaveClass(/pass/, { timeout: 30_000 });
  expect((await book(page)).book.fixedAssets).toEqual([]);
});

for (const [product, width] of [
  ["se", 1440],
  ["ltd", 390],
  ["se", 320],
]) {
  test(`${product}, ${width} wide: the VAT rule on a car stands beside the answer, the code stays the person's, and the check goes to it`, async ({
    page,
  }) => {
    await newBook(page, product);
    await page.evaluate(async () => {
      const { book } = window.DiyaGlPage.currentBook();
      const kept = { ...book, entityInformation: { ...book.entityInformation, "diya-gl:vatRegistered": true } };
      const bookId = "kept-and-registered";
      await window.DiyaGlAutosave.saveBook({
        bookId,
        savedAt: new Date().toISOString(),
        book: kept,
        lines: [],
        source: { label: "kept", kind: "test" },
      });
      await window.DiyaGlPage.openSavedBook(bookId);
    });
    await page.setViewportSize({ width, height: 900 });
    const row = await assetRow(page, product);
    const note = row.locator("[data-asset-note]");
    await box(row, "assetKind").selectOption("van");
    await expect(note).not.toContainText("VAT");
    await box(row, "assetKind").selectOption("car");
    await expect(note).toContainText("You cannot usually take back the VAT on a car.");
    await box(row, "assetEmissions").selectOption("low");
    await expect(note).toContainText(
      "self-drive hire. If not, choose a VAT code that takes no VAT back, such as Exempt. Your records claim 18%",
    );
    await expect(box(row, "vatCode")).toHaveValue("S");
    expect((await new AxeBuilder({ page }).include('.entry-add-row[data-add-journal="purchases"]').analyze()).violations).toEqual([]);
    if (process.env.SHOTS_TO) await page.screenshot({ path: path.join(process.env.SHOTS_TO, `car-vat-${width}.png`) });

    await box(row, "gross").fill("24000");
    await row.locator("[data-add-entry]").click();
    await expect.poll(async () => (await book(page)).lines.length).toBe(1);
    const entryNumber = (await book(page)).lines[0].entryNumber;
    if (width < 1000) return;
    const check = (await checksTab(page)).locator('[data-book-check="book-car-vat-taken-back"]');
    await expect(check).toHaveClass(/warn/);
    await check.locator("[data-helper-focus]").click();
    const code = page.locator(`[data-vat-code-entry="${entryNumber}"]`);
    await expect(code).toBeFocused();
    await code.selectOption("E");
    await expect.poll(async () => (await book(page)).book.fixedAssets[0].cost).toBe(24000);
    await expect((await checksTab(page)).locator('[data-book-check="book-car-vat-taken-back"]')).toHaveClass(/pass/);
  });
}

test("the check keeps what is chosen for each purchase while another is saved, and the focus goes to the next one", async ({ page }) => {
  await newBook(page, "se", 390);
  await page.evaluate(
    (accountMainID) =>
      window.DiyaGlPage.setLines(
        ["Estate car", "Panel van", "Table saw"].map((detailComment, index) => ({
          entryNumber: `OLD-${index + 1}`,
          sourceJournalID: "purchases",
          postingDate: "2025-06-01",
          accountMainID,
          amount: 1000 * (index + 1),
          documentType: "invoice",
          detailComment,
        })),
      ),
    ASSETS,
  );
  const check = (await checksTab(page)).locator('[data-book-check="book-bought-asset-register"]');
  const form = (entry) => check.locator(`[data-asset-entry="${entry}"]`);
  const save = (entry) => form(entry).getByRole("button", { name: "Save this answer" });
  const second = await form("OLD-2").boundingBox();
  const above = await save("OLD-1").boundingBox();
  expect(second.y - above.y - above.height, "room between two purchases").toBeGreaterThanOrEqual(12);

  await answer(form("OLD-3"), { kind: "van", privateUse: "25" });
  await answer(form("OLD-1"), { kind: "car", emissions: "low" });
  await save("OLD-1").click();
  await expect(form("OLD-1")).toHaveCount(0, { timeout: 30_000 });
  await expect(box(form("OLD-2"), "assetKind")).toBeFocused();
  await expect(box(form("OLD-3"), "assetKind")).toHaveValue("van");
  await expect(box(form("OLD-3"), "assetPrivateUse")).toHaveValue("25");
  await expect(form("OLD-3").locator("[data-asset-note]")).toContainText("less your private use");

  await answer(form("OLD-2"), { kind: "van" });
  await save("OLD-2").click();
  await expect(form("OLD-2")).toHaveCount(0, { timeout: 30_000 });
  await save("OLD-3").click();
  await expect(check).toHaveClass(/pass/, { timeout: 30_000 });
  await expect(page.locator("#checks").getByRole("heading", { name: "Checks", exact: true })).toBeFocused();
  expect((await book(page)).book.fixedAssets.at(-1)).toMatchObject({ van: true, privateUseProportion: 0.25 });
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
      expect(at.width, `${name} is no wider than its words need`).toBeLessThanOrEqual(width > 720 ? 320 : 390);
      const letters = (one) => one.evaluate((control) => getComputedStyle(control).fontSize);
      expect(await letters(box(row, name)), `${name}'s letters`).toBe(await letters(box(row, "assetKind")));
      expect(at.height, `${name} is as high as the box beside it`).toBeCloseTo((await box(row, "assetKind").boundingBox()).height, 0);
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
