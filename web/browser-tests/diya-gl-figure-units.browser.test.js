// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-figure-units.browser.test.js
//
// Each figure on the books pages prints in the unit it holds: whole pounds
// where the workbook rounds, pence where it does not, days as days and Class 2
// as an amount a week. Entries dated outside the year have a row of their own.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const EXAMPLES = { bst: "bst-scenario-basic", taxi: "taxi-scenario-basic", se: "se-brickwork-pro-nonvat", ltd: "ltd-scenario-full" };
const YEAR_END_TEXT = "The Year total is in whole pounds, as the workbook rounds it. The months show the pence.";

let server;
test.beforeAll(async () => {
  server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
});
test.afterAll(async () => {
  await server.close();
});

async function openExample(page, product, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${server.baseUrl}/${product}.html?example=${EXAMPLES[product]}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

async function showView(page, view) {
  await openView(page, view);
  await expect(page.locator(`.tab-btn[data-view="${view}"]`)).toHaveAttribute("aria-current", "page");
}

// Changes the open book the way an edit does. The change runs in the page.
async function changeLines(page, change) {
  await page.evaluate((source) => {
    const lines = window.DiyaGlPage.currentBook().lines.map((line) => ({ ...line }));
    new Function("lines", source)(lines);
    return window.DiyaGlPage.setLines(lines, "a change", "Changed.");
  }, change);
}

const ADD_SALE_OUTSIDE_THE_YEAR = `
  const sale = lines.find((line) => line.sourceJournalID === "sales" && !line["diya-gl:vatPeriodEnd"]);
  lines.push({ ...sale, entryNumber: "OUTSIDE-1", documentReference: "OUTSIDE-1", postingDate: "2031-08-10", amount: 150.25 });`;
const FIRST_PURCHASE_WITH_PENCE = `
  lines.find((line) => line.sourceJournalID === "purchases" && Number(line.amount) > 30).amount += 0.99;`;

test.describe("whole pounds where the workbook rounds", () => {
  test("the sole trader's P&L prints no pence on a rounded row, keeps them on the tax, and says so", async ({ page }) => {
    await openExample(page, "bst");
    await changeLines(page, FIRST_PURCHASE_WITH_PENCE);
    await showView(page, "profit-loss");
    const figure = (cell) =>
      page.locator(`[data-r-key*="cell/Profit & Loss Acc!${cell} "], [data-r-key$="cell/Profit & Loss Acc!${cell}"]`);
    for (const cell of ["C4", "C6", "C9", "C21", "C22", "C24"]) await expect(figure(cell).first(), cell).toHaveText(/^-?£[\d,]+$/);
    await expect(figure("C33").first()).toHaveText(/^£[\d,]+\.\d\d$/);
    await expect(page.locator(".rounding-note")).toContainText("a cost of £24.99 shows as £25");
  });

  test("the Year view's total row is in whole pounds under months with pence", async ({ page }) => {
    await openExample(page, "bst");
    await changeLines(page, FIRST_PURCHASE_WITH_PENCE);
    await expect(page.locator(".rounding-note")).toHaveText(YEAR_END_TEXT);
    const texts = (row) => page.locator(`${row} td:visible`).allTextContents();
    for (const text of await texts("tfoot.year-totals tr")) expect(text).toMatch(/^-?£[\d,]+$/);
    expect((await texts(".year-row[data-month='2025-04']")).slice(1).every((text) => /\.\d\d$/.test(text))).toBe(true);
  });

  test("a Company book, which the workbook does not round, keeps its pence and has no note", async ({ page }) => {
    await openExample(page, "ltd");
    await expect(page.locator(".rounding-note")).toHaveCount(0);
    for (const text of await page.locator("tfoot.year-totals td:visible").allTextContents()) expect(text).toMatch(/\.\d\d$/);
  });

  test("each taxi month's takings are the sum of its weeks, to the penny", async ({ page }) => {
    await openExample(page, "taxi");
    await changeLines(page, `lines.filter((line) => line.sourceJournalID === "sales").forEach((line) => { line.amount += 0.35; });`);
    const pounds = (text) => Number(text.replace(/[£,]/g, ""));
    const months = await page.locator(".year-row").evaluateAll((rows) => rows.map((row) => row.dataset.month));
    expect(months).toHaveLength(12);
    let withPence = 0;
    for (const month of months) {
      const row = page.locator(`.year-row[data-month="${month}"]`);
      if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
      await expect(row).toHaveAttribute("aria-expanded", "true");
      const shown = pounds(await row.locator("td").nth(1).textContent());
      const weeks = await page
        .locator(".week-strip .week-row")
        .evaluateAll((rows) => rows.map((week) => [week.cells[2].textContent, week.cells[3].textContent]));
      const total = weeks.flat().reduce((sum, text) => sum + pounds(text), 0);
      expect(shown, month).toBeCloseTo(total, 2);
      if (!Number.isInteger(shown)) withPence += 1;
    }
    expect(withPence).toBeGreaterThan(6);
  });
});

test.describe("checks and rates in their own unit", () => {
  // Each failing engine check under a year end, as [label, figures].
  async function failingChecks(page, yearEnd) {
    await openExample(page, "ltd");
    await page.evaluate((periodCoveredEnd) => {
      const { book } = window.DiyaGlPage.currentBook();
      const documentInfo = { ...book.documentInfo, periodCoveredEnd };
      return window.DiyaGlPage.helpers.commitBook({ ...book, documentInfo }, "a change", "Changed.");
    }, yearEnd);
    await showView(page, "checks");
    return page
      .locator(".checks-list > .check-item:not(.pass)")
      .evaluateAll((rows) =>
        rows.map((row) => [row.querySelector(".check-label"), row.querySelector(".check-figures")].map((el) => el?.textContent)),
      );
  }

  test("a period of the wrong length is told in days", async ({ page }) => {
    // The lines after the new year end are in no figure, and the book's list of
    // closing debtors is still the one of 31 March.
    expect(await failingChecks(page, "2026-03-06")).toEqual([
      ["Published balance sheet: trade debtors = closing debtors", "expected £7,540.00 · actual -£1,180.00"],
      ["Admin: accounting period is twelve months", "expected 365 days · actual 340 days"],
    ]);
  });

  test("a check on a date prints dates, and one on money prints pounds", async ({ page }) => {
    const failing = Object.fromEntries(await failingChecks(page, "2026-02-20"));
    expect(failing["Board minute: meeting date = the scenario's board meeting"]).toBe("expected 28 Feb 2026 · actual 31 Mar 2026");
    expect(failing["Trial Balance: audit accuracy (EJ91)"]).toMatch(/^expected £0\.00 · actual £[\d,.]+$/);
    expect(Object.values(failing).filter((figures) => /NaN|undefined/.test(figures))).toEqual([]);
  });

  for (const [product, cell] of [
    ["bst", "L17"],
    ["taxi", "L16"],
  ]) {
    test(`${product}: Admin prints Class 2 as an amount a week`, async ({ page }) => {
      await openExample(page, product);
      await showView(page, "admin");
      await expect(page.locator(".kv-table tr").filter({ hasText: `Admin!${cell}` })).toContainText("£3.50 a week");
    });
  }

  for (const product of ["bst", "taxi", "se"]) {
    test(`${product}: the basis of accounting says that an unpaid invoice counts`, async ({ page }) => {
      await openExample(page, product);
      await showView(page, "business-details");
      const basis = page.locator('.read-only-field:has(dt:text-is("Basis of accounting")) dd');
      await expect(basis).toHaveText(["Cash basis", "The figures count every invoice from its date, including one marked “Not paid yet”."]);
    });
  }
});

test.describe("entries dated outside the year", () => {
  test("have a row under the months, which the Year total leaves out, with a way to the check", async ({ page }) => {
    await openExample(page, "bst");
    await expect(page.locator("tr.outside-year")).toHaveCount(0);
    await changeLines(page, ADD_SALE_OUTSIDE_THE_YEAR);
    const row = page.locator("tr.outside-year");
    await expect(row.locator("th")).toContainText("Dated outside the year");
    await expect(row.locator("th")).toContainText("1 entry. The Year total leaves it out.");
    await expect(row.locator("td").first()).toContainText("Not counted");
    await expect(page.locator('tr.year-adjustments [data-adjustment="sales"]')).toContainText("No adjustment");

    await row.getByRole("button", { name: "See the check" }).click();
    await expect(page.locator('.tab-btn[data-view="checks"]')).toHaveAttribute("aria-current", "page");
    const check = page.locator('[data-book-check="book-dates-in-period"]');
    await expect(check).toBeFocused();
    await expect(check).toContainText("OUTSIDE-1");
  });

  test("a Company's Year total leaves them out, and the row says so", async ({ page }) => {
    // The example holds the months beside its year, which its VAT returns read.
    await openExample(page, "ltd");
    await expect(page.locator("tr.outside-year")).toHaveCount(0);
    await changeLines(page, ADD_SALE_OUTSIDE_THE_YEAR);
    await expect(page.locator("tr.outside-year th")).toContainText("1 entry. The Year total leaves it out.");
    await expect(page.locator("tr.outside-year td").first()).toContainText("Not counted");
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the row, the notes and the check pass axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ colorScheme });
      await openExample(page, "taxi");
      await changeLines(page, ADD_SALE_OUTSIDE_THE_YEAR);
      await expect(page.locator("#toast")).not.toHaveClass(/is-visible/, { timeout: 15_000 });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        for (const view of ["year", "profit-loss", "summary", "business-details", "admin"]) {
          await showView(page, view);
          if (view === "year") await expect(page.locator(".outside-year:visible").first()).toContainText("Dated outside the year");
          await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            violations.map((violation) => `${violation.id} ${violation.nodes[0].target}`),
            `${view} at ${width}`,
          ).toEqual([]);
          const fits = await page.locator("#view-root").evaluate((root) => root.scrollWidth <= root.clientWidth);
          if (view !== "summary") expect(fits, `${view} at ${width}`).toBe(true);
        }
      }
    });
  }
});
