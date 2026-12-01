// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-payroll-form.browser.test.js
//
// The payroll add row's "More pay-run figures": the Company and Self Employed
// pages take a payslip's student loan, pension, tax period and statutory pay
// through the form, the saved line carries each one, and net pay comes out
// as gross less every employee deduction. The Company example with a pay run
// opens with no book check and no engine check failing.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const DESKTOP_LANDSCAPE = { width: 1440, height: 900 };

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

async function openExample(page, product, key) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/${product}.html?example=${key}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

async function openPayrollEntries(page, monthKey) {
  await page.locator('.tab-btn[data-view="year"]').click();
  const row = page.locator(`.year-row[data-month="${monthKey}"]`);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  await page.locator('.journal-switch-btn[data-journal-switch="payroll"]').click();
  await expect(page.locator('table.entries-table[data-journal="payroll"]')).toBeVisible();
}

function payrollRow(page) {
  return page.locator('.entry-add-row[data-add-journal="payroll"]');
}

async function fill(row, values) {
  for (const [field, value] of Object.entries(values)) {
    const control = row.locator(`[data-add-field="${field}"]`);
    if ((await control.evaluate((el) => el.tagName)) === "SELECT") await control.selectOption(String(value));
    else await control.fill(String(value));
  }
}

async function lineCount(page) {
  return page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines.length);
}

async function lineNumbered(page, entryNumber) {
  return page.evaluate((entryNumber) => window.DIYA_GL_SNAPSHOT.lines.find((line) => line.entryNumber === entryNumber), entryNumber);
}

async function bookCheckStates(page) {
  return page.evaluate(() => {
    const out = {};
    document.querySelectorAll("[data-book-check]").forEach((el) => {
      out[el.getAttribute("data-book-check")] = Array.from(el.classList).find((c) => c === "pass" || c === "warn" || c === "fail");
    });
    return out;
  });
}

const PAYSLIP = { grossPay: 2400, incomeTax: 270.3, employeeNI: 108.16, studentLoan: 2, pensionEmployee: 94, pensionEmployer: 56.4 };
const PAYSLIP_NET = PAYSLIP.grossPay - PAYSLIP.incomeTax - PAYSLIP.employeeNI - PAYSLIP.studentLoan - PAYSLIP.pensionEmployee;

async function addPayslip(page, { account, employee }) {
  const row = payrollRow(page);
  await expect(row.locator(".entry-add-payrun")).not.toHaveAttribute("open", "");
  await row.locator(".entry-add-payrun summary").click();
  await fill(row, { date: "2025-04-25", account, employee });
  await fill(row, {
    incomeTax: PAYSLIP.incomeTax,
    employeeNI: PAYSLIP.employeeNI,
    employerNI: 0,
    taxMonth: 1,
    taxCode: "1257L",
    taxCodeBasis: "cumulative",
    niCategory: "a",
    studentLoan: PAYSLIP.studentLoan,
    pensionEmployee: PAYSLIP.pensionEmployee,
    pensionEmployer: PAYSLIP.pensionEmployer,
    statutorySickPay: "118.75",
    amount: PAYSLIP.grossPay,
  });
  await row.locator("[data-add-entry]").click();
  await expect(page.locator("#toast")).toContainText("Added a payroll entry of £2,400.00", { timeout: 30_000 });
}

function expectedLine(employee) {
  return {
    "entryNumber": "NEW-0001",
    "sourceJournalID": "payroll",
    "diya-gl:employeeID": employee,
    "amount": PAYSLIP.grossPay,
    "diya-gl:grossPay": PAYSLIP.grossPay,
    "diya-gl:incomeTax": PAYSLIP.incomeTax,
    "diya-gl:employeeNI": PAYSLIP.employeeNI,
    "diya-gl:employerNI": 0,
    "diya-gl:taxMonth": 1,
    "diya-gl:taxCode": "1257L",
    "diya-gl:taxCodeBasis": "cumulative",
    "diya-gl:niCategory": "A",
    "diya-gl:studentLoan": PAYSLIP.studentLoan,
    "diya-gl:pensionEmployee": PAYSLIP.pensionEmployee,
    "diya-gl:pensionEmployer": PAYSLIP.pensionEmployer,
    "diya-gl:statutorySickPay": 118.75,
  };
}

test.describe("DIYA-GL payroll add row — more pay-run figures", () => {
  test("the Company example with a pay run opens with no book check and no engine check failing", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await expect(page.locator("#app-title")).toContainText("BrickWork Pro Ltd");
    await expect(page.locator('#inspector [data-book-check="book-employee-identity-for-rti"]')).toHaveClass(/pass/);
    const states = await bookCheckStates(page);
    expect(Object.keys(states).length).toBeGreaterThan(0);
    expect(Object.entries(states).filter(([, state]) => state === "fail")).toEqual([]);
    await expect(page.locator("#inspector .check-item.fail")).toHaveCount(0);
  });

  test("a Company payslip keeps its student loan, pension and tax period, and net pay takes every employee deduction off", async ({
    page,
  }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const before = await lineCount(page);

    await addPayslip(page, { account: "5101", employee: "EMP002" });

    await expect.poll(() => lineCount(page)).toBe(before + 1);
    const line = await lineNumbered(page, "NEW-0001");
    expect(line).toMatchObject(expectedLine("EMP002"));
    expect(line["diya-gl:netPay"]).toBeCloseTo(PAYSLIP_NET, 2);
    expect(line).not.toHaveProperty("diya-gl:postgraduateLoan");
    expect(line).not.toHaveProperty("diya-gl:yearToDate");
    await expect(payrollRow(page).locator('[data-add-field="studentLoan"]')).toHaveValue("");

    // The new payslip's PAYE is not paid by its due day, and the warning
    // names the tax month it falls short in.
    const paye = page.locator('#inspector [data-book-check="book-paye-paid-as-due"]');
    await expect(paye).toHaveClass(/warn/);
    await expect(paye).toContainText("Tax month 2025-04");
  });

  test("a Self Employed payslip keeps the same pay-run figures", async ({ page }) => {
    await openExample(page, "se", "se-scenario-advanced");
    await openPayrollEntries(page, "2025-04");
    const before = await lineCount(page);

    await addPayslip(page, { account: "5101", employee: "EMP001" });

    await expect.poll(() => lineCount(page)).toBe(before + 1);
    const line = await lineNumbered(page, "NEW-0001");
    expect(line).toMatchObject(expectedLine("EMP001"));
    expect(line["diya-gl:netPay"]).toBeCloseTo(PAYSLIP_NET, 2);
  });

  test("a tax month outside 1 to 12 is refused and adds no line", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const before = await lineCount(page);

    const row = payrollRow(page);
    await row.locator(".entry-add-payrun summary").click();
    await fill(row, { account: "5101", employee: "EMP002", taxMonth: 13, amount: 1000 });
    await row.locator("[data-add-entry]").click();

    await expect(page.locator("#toast")).toContainText("Tax month is a whole number from 1 to 12");
    expect(await lineCount(page)).toBe(before);
  });
});
