// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-first-lines.browser.test.js
//
// A new book of each product, from the New book form: each empty view says how a figure reaches it
// and its button opens the form, every form the views offer takes a line, and no check on the
// package fails afterwards. A payslip in a new name adds its employee, and a company's Business
// details change its year end.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { checksTab, openView, yearTab } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

const PRODUCTS = {
  bst: {
    yearEnd: "2026-04-05",
    stock: true,
    assetsView: "fixed-assets",
    assetButton: "Add an asset you bought",
    assetAccount: "fixed-asset-purchases",
  },
  taxi: {
    yearEnd: "2026-04-05",
    assetsView: "fixed-assets",
    assetButton: "Add a vehicle you bought",
    assetAccount: "fixed-asset-purchases",
  },
  se: {
    yearEnd: "2026-04-05",
    stock: true,
    payroll: "wages-and-salaries",
    assetsView: "fixed-assets",
    assetButton: "Add an asset you bought",
    assetAccount: "fixed-asset-purchases",
  },
  ltd: {
    yearEnd: "2026-03-31",
    payroll: "directors-wages",
    assetsView: "fixed-assets",
    assetButton: "Add an asset you bought",
    assetAccount: "fixed-asset-purchases",
  },
};

async function newBook(page, product, yearEnd = PRODUCTS[product].yearEnd) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#new-book-name").fill("Alder Trading");
  await page.locator("#new-book-year-end").fill(yearEnd);
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

const snapshot = (page, read) => page.evaluate(read);
const lineCount = (page) => snapshot(page, () => window.DIYA_GL_SNAPSHOT.lines.length);
const addRow = (page, journal) => page.locator(`.entry-add-row[data-add-journal="${journal}"]`);

const box = (row, field) => row.locator(`[data-add-field="${field}"]`);

async function press(page, journal) {
  const before = await lineCount(page);
  await addRow(page, journal).locator("[data-add-entry]").click();
  await expect(page.locator("#toast")).toContainText(`Added a ${journal} entry`, { timeout: 30_000 });
  await expect.poll(() => lineCount(page)).toBe(before + 1);
}

async function addPurchase(page, account, amount, detail) {
  const row = addRow(page, "purchases");
  await expect(row.locator('[data-add-field="date"]')).toBeFocused();
  await expect(row.locator('[data-add-field="account"]')).toHaveValue(account);
  await row.locator('[data-add-field="detail"]').fill(detail);
  await row.locator('[data-add-field="amount"]').fill(String(amount));
  const kind = row.locator('[data-add-field="assetKind"]');
  if (account === "fixed-asset-purchases") await kind.selectOption("equipment");
  else await expect(kind).toBeHidden();
  await press(page, "purchases");
}

async function addPayslip(page, { employee, gross, account }) {
  const row = addRow(page, "payroll");
  if (account) await box(row, "account").selectOption(account);
  await box(row, "employee").fill(employee);
  await box(row, "amount").fill(String(gross));
  await press(page, "payroll");
}

async function expectNoCheckFails(page) {
  const checks = await checksTab(page);
  await expect(checks.locator(".check-item").first()).toBeAttached();
  expect(await checks.locator(".check-item.fail").allInnerTexts()).toEqual([]);
  expect(await page.locator("[data-book-check].fail").allInnerTexts()).toEqual([]);
}

for (const [product, facts] of Object.entries(PRODUCTS)) {
  test(`a new ${product} book takes a line in each form its views offer, and no check fails`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await newBook(page, product);

    if (product === "taxi") {
      await page.locator("tr.week-row").nth(1).click();
      await page.locator("[data-add-fare]").first().click();
      await page.locator('[data-draft-field="amount"]').fill("9000");
      await page.locator("[data-draft-commit]").click();
      await expect.poll(() => lineCount(page)).toBe(1);
    } else {
      const sale = addRow(page, "sales");
      await sale.locator('[data-add-field="detail"]').fill("First customer");
      await sale.locator('[data-add-field="amount"]').fill("9000");
      await press(page, "sales");
    }
    if (facts.payroll) {
      await page.locator('[data-journal-switch="bank"]').click();
      const receipt = addRow(page, "bank");
      await receipt.locator('[data-add-field="detail"]').fill("First customer");
      await receipt.locator('[data-add-field="amount"]').fill("9000");
      await press(page, "bank");
    }

    await openView(page, facts.assetsView);
    await page.getByRole("button", { name: facts.assetButton }).click();
    await addPurchase(page, facts.assetAccount, 1200, "First asset");

    if (facts.stock) {
      await openView(page, "stock");
      await page.locator('[data-stock-field="openingValue"]').fill("300");
      await page.locator('[data-stock-field="openingValue"]').blur();
      await expect(page.locator("#toast")).toContainText("Changed the stock figures.");
      await page.locator('[data-stock-field="closingValue"]').fill("450");
      await page.locator('[data-stock-field="closingValue"]').blur();
      await expect.poll(() => snapshot(page, () => window.DIYA_GL_SNAPSHOT.book.stock)).toEqual({ openingValue: 300, closingValue: 450 });
    }
    if (product !== "taxi") {
      await openView(page, "stock");
      await page.getByRole("button", { name: "Add a stock purchase" }).click();
      await addPurchase(page, "stock-and-materials", 80, "First stock");
    }

    if (facts.payroll) {
      await openView(page, "payroll");
      await page.getByRole("button", { name: "Add a payslip" }).click();
      const row = addRow(page, "payroll");
      await expect(box(row, "date")).toBeFocused();
      const table = page.locator('.entries-table[data-journal="payroll"]');
      for (const heading of ["Employee", "Gross pay", "Income tax", "Employee NI", "Employer NI"]) {
        await expect(table.locator("thead th").getByText(new RegExp(`^${heading}$`, "i"))).toBeVisible();
      }
      for (const field of ["employee", "amount", "incomeTax", "employeeNI", "employerNI"]) await expect(box(row, field)).toHaveValue("");
      await addPayslip(page, { employee: "Priya Shah", gross: 1000, account: facts.payroll });
      const employees = await snapshot(page, () => window.DIYA_GL_SNAPSHOT.book.employees);
      expect(employees).toEqual([
        {
          employeeID: "EMP001",
          name: "Priya Shah",
          grossPay: 1000,
          payFrequency: "monthly",
          taxCode: "",
          niCategory: "A",
          startDate: "2025-04-01",
          isDirector: facts.payroll === "directors-wages",
        },
      ]);
      await expectNoCheckFails(page);
    }

    await yearTab(page);
    await expectNoCheckFails(page);
    expect(errors).toEqual([]);
  });
}

test("a payslip in a name the book holds adds no employee, a sixth name is refused, and undo takes a new employee back", async ({
  page,
}) => {
  await newBook(page, "ltd");
  await openView(page, "payroll");
  await page.getByRole("button", { name: "Add a payslip" }).click();
  const names = ["Ann Lee", "Bo Cole", "Cy Dean", "Di Eves", "Ed Ford"];
  for (const name of names) await addPayslip(page, { employee: name, gross: 500, account: "casual-wages" });
  const held = () => snapshot(page, () => (window.DIYA_GL_SNAPSHOT.book.employees || []).map((employee) => employee.name));
  expect(await held()).toEqual(names);

  await addPayslip(page, { employee: "  ann lee ", gross: 520 });
  expect(await held()).toEqual(names);
  expect(await snapshot(page, () => window.DIYA_GL_SNAPSHOT.lines.at(-1)["diya-gl:employeeID"])).toBe("EMP001");

  const row = addRow(page, "payroll");
  await box(row, "employee").fill("Flo Gray");
  await box(row, "amount").fill("500");
  await row.locator("[data-add-entry]").click();
  await expect(row.locator(".entry-add-problem")).toHaveText("The payslips workbook holds 5 employees, so Flo Gray is not added.");
  expect(await lineCount(page)).toBe(6);

  await page.evaluate(() => window.DiyaGlPage.undo());
  await page.evaluate(() => window.DiyaGlPage.undo());
  expect(await held()).toEqual(names.slice(0, 4));
  expect(await lineCount(page)).toBe(4);
});

test("a company's counted closing stock goes in its box, moves the accounts, and comes out again", async ({ page }) => {
  await newBook(page, "ltd");
  await openView(page, "stock");
  await page.getByRole("button", { name: "Add a stock purchase" }).click();
  await addPurchase(page, "stock-and-materials", 800, "Boards");
  const costOfSales = () => snapshot(page, () => window.DIYA_GL_SNAPSHOT.results["MnthP&L"].B14);
  expect(await costOfSales()).toBe(800);

  await openView(page, "stock");
  const count = page.getByLabel("Closing Stock (physical count)");
  await expect(count).toHaveValue("£0.00");
  await count.fill("-5");
  await count.blur();
  await expect(page.locator("#toast")).toContainText("That is not an amount of stock.");
  await count.fill("300");
  await count.blur();
  await expect(count).toHaveValue("£300.00", { timeout: 30_000 });
  expect(await snapshot(page, () => window.DIYA_GL_SNAPSHOT.book.stock)).toEqual({ closingValue: 300 });
  expect(await costOfSales()).toBe(500);
  await expectNoCheckFails(page);

  await openView(page, "stock");
  await count.fill("");
  await count.blur();
  await expect(page.locator("#toast")).toContainText("The closing stock is the calculated figure again.", { timeout: 30_000 });
  await expect(count).toHaveValue("£0.00");
  expect(await costOfSales()).toBe(800);
});

test("a company's Business details show its period and VAT registration, and take a year end that ends a month", async ({ page }) => {
  await newBook(page, "ltd");
  await openView(page, "business-details");
  const details = page.locator("#view-root");
  await expect(details.getByLabel("Period start")).toHaveValue("1 Apr 2025");
  await expect(details.locator(".read-only-field", { hasText: "VAT registered" }).locator("dd").first()).toHaveText("No");
  const yearEnd = details.getByLabel("Year end");
  await expect(yearEnd).toHaveValue("31 Mar 2026");

  await yearEnd.fill("2026-03-15");
  await yearEnd.blur();
  await expect(page.locator("#toast")).toContainText("15 Mar 2026 does not end one");
  await expect(yearEnd).toHaveValue("31 Mar 2026");

  await yearEnd.fill("2025-12-31");
  await yearEnd.blur();
  await expect(page.locator("#toast")).toContainText("Changed Year end.", { timeout: 30_000 });
  const period = () => snapshot(page, () => window.DIYA_GL_SNAPSHOT.period);
  expect(await period()).toEqual({ start: "2025-04-01", end: "2025-12-31" });

  await yearEnd.fill("2026-09-30");
  await yearEnd.blur();
  await expect(page.locator("#toast")).toContainText("The year runs from 1 Oct 2025 to 30 Sep 2026.", { timeout: 30_000 });
  expect(await period()).toEqual({ start: "2025-10-01", end: "2026-09-30" });

  await details.getByLabel("Period start").fill("2025-04-01");
  await details.getByLabel("Period start").blur();
  await expect(page.locator("#toast")).toContainText("The year runs from 1 Apr 2025 to 31 Mar 2026.", { timeout: 30_000 });
  expect(await period()).toEqual({ start: "2025-04-01", end: "2026-03-31" });
  await expectNoCheckFails(page);
});

test("a company's opening balance sheet names both ways to fill it, and each button opens its form", async ({ page }) => {
  await newBook(page, "ltd");
  await openView(page, "business-details");
  const note = page.locator(".way-in", { hasText: "OpenAccounts" });
  await expect(note).toContainText("Companies House");
  await note.getByRole("button", { name: "Open your workbooks" }).click();
  await expect(page.locator("#start-open-heading")).toBeFocused();

  await openView(page, "business-details");
  await page.getByRole("button", { name: "Look up the company" }).click();
  await expect(page.locator("#company-book-query")).toBeFocused();
});
