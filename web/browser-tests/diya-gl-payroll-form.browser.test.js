// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-payroll-form.browser.test.js
//
// The payroll add row's "More pay-run figures": the Company and Self Employed
// pages take a payslip's student loan, pension, tax period and statutory pay
// through the form, the saved line carries each one, and net pay comes out
// as gross less every employee deduction. The Company example with a pay run
// opens with no book check and no engine check failing. An existing payslip
// changes in place under its row: each figure and pay-run field changes, a
// cleared field comes off the line, net pay derives again, and a bad value
// leaves the line as it was.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { checksTab, yearTab, openView } from "./diya-gl-views.js";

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
  await yearTab(page);
  await openView(page, "year");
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
  await checksTab(page);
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
  await yearTab(page);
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
    await expect((await checksTab(page)).locator('[data-book-check="book-employee-identity-for-rti"]')).toHaveClass(/pass/);
    const states = await bookCheckStates(page);
    expect(Object.keys(states).length).toBeGreaterThan(0);
    expect(Object.entries(states).filter(([, state]) => state === "fail")).toEqual([]);
    await expect((await checksTab(page)).locator(".check-item.fail")).toHaveCount(0);
  });

  test("a Company payslip keeps its student loan, pension and tax period, and net pay takes every employee deduction off", async ({
    page,
  }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const before = await lineCount(page);

    await addPayslip(page, { account: "casual-wages", employee: "EMP002" });

    await expect.poll(() => lineCount(page)).toBe(before + 1);
    const line = await lineNumbered(page, "NEW-0001");
    expect(line).toMatchObject(expectedLine("EMP002"));
    expect(line["diya-gl:netPay"]).toBeCloseTo(PAYSLIP_NET, 2);
    expect(line).not.toHaveProperty("diya-gl:postgraduateLoan");
    expect(line).not.toHaveProperty("diya-gl:yearToDate");
    await expect(payrollRow(page).locator('[data-add-field="studentLoan"]')).toHaveValue("");

    // The new payslip's PAYE is not paid by its due day, and the warning
    // names the tax month it falls short in.
    const paye = (await checksTab(page)).locator('[data-book-check="book-paye-paid-as-due"]');
    await expect(paye).toHaveClass(/warn/);
    await expect(paye).toContainText("Tax month 2025-04");
  });

  test("a Self Employed payslip keeps the same pay-run figures", async ({ page }) => {
    await openExample(page, "se", "se-scenario-advanced");
    await openPayrollEntries(page, "2025-04");
    const before = await lineCount(page);

    await addPayslip(page, { account: "wages-and-salaries", employee: "EMP001" });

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
    await fill(row, { account: "casual-wages", employee: "EMP002", taxMonth: 13, amount: 1000 });
    await row.locator("[data-add-entry]").click();

    await expect(row.locator('[data-add-field="taxMonth"]')).toHaveAccessibleDescription(/Tax month is a whole number from 1 to 12/);
    expect(await lineCount(page)).toBe(before);
  });
});

async function openPayslipChange(page, entryNumber) {
  await yearTab(page);
  const form = page.locator(`.entry-payslip-row[data-payslip-entry="${entryNumber}"] .entry-payslip`);
  await expect(form).not.toHaveAttribute("open", "");
  await form.locator("summary").click();
  return form;
}

async function fillPayslip(form, values) {
  for (const [field, value] of Object.entries(values)) {
    const control = form.locator(`[data-payslip-field="${field}"]`);
    if ((await control.evaluate((el) => el.tagName)) === "SELECT") await control.selectOption(String(value));
    else await control.fill(String(value));
  }
}

test.describe("DIYA-GL payslip change form", () => {
  test("a Company payslip's student loan and income tax change, a cleared field comes off, and net pay derives again", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const before = await lineNumbered(page, "TXN-0021");
    expect(before).toMatchObject({
      "diya-gl:studentLoan": 20,
      "diya-gl:pensionEmployee": 83.2,
      "diya-gl:pensionEmployer": 62.4,
      "diya-gl:niCategory": "A",
      "diya-gl:netPay": 2062.14,
    });

    const form = await openPayslipChange(page, "TXN-0021");
    await expect(form.locator('[data-payslip-field="studentLoan"]')).toHaveValue("20.00");
    await expect(form.locator('[data-payslip-field="taxCode"]')).toHaveValue("1257L");
    await fillPayslip(form, { studentLoan: 35, incomeTax: 300.5, niCategory: "" });
    await form.locator("[data-payslip-save]").click();
    await expect(page.locator("#toast")).toContainText("Changed payslip “Tom Davies”.", { timeout: 30_000 });

    const line = await lineNumbered(page, "TXN-0021");
    expect(line).toMatchObject({
      "sourceJournalID": "payroll",
      "diya-gl:employeeID": "EMP002",
      "diya-gl:grossPay": 2600,
      "amount": 2600,
      "diya-gl:incomeTax": 300.5,
      "diya-gl:employeeNI": 124.16,
      "diya-gl:studentLoan": 35,
      "diya-gl:pensionEmployee": 83.2,
      "diya-gl:pensionEmployer": 62.4,
      "diya-gl:taxMonth": 1,
      "diya-gl:taxCode": "1257L",
      "diya-gl:taxCodeBasis": "cumulative",
    });
    expect(line).not.toHaveProperty("diya-gl:niCategory");
    expect(line["diya-gl:netPay"]).toBeCloseTo(2600 - 300.5 - 124.16 - 35 - 83.2, 2);
    await expect(page.locator('.entry-payslip-row[data-payslip-entry="TXN-0021"] [data-payslip-field="studentLoan"]')).toHaveValue("35.00");
  });

  test("a Company payslip's gross pay changes and net pay follows it", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");

    const form = await openPayslipChange(page, "TXN-0021");
    await fillPayslip(form, { grossPay: 2700 });
    await form.locator("[data-payslip-save]").click();
    await expect(page.locator("#toast")).toContainText("Changed payslip “Tom Davies”.", { timeout: 30_000 });

    const line = await lineNumbered(page, "TXN-0021");
    expect(line["diya-gl:grossPay"]).toBe(2700);
    expect(line.amount).toBe(2700);
    expect(line["diya-gl:netPay"]).toBeCloseTo(2700 - 310.5 - 124.16 - 20 - 83.2, 2);
  });

  test("a bad pay-run value is refused and leaves the payslip as it was", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const before = await lineNumbered(page, "TXN-0021");

    const form = await openPayslipChange(page, "TXN-0021");
    await fillPayslip(form, { studentLoan: 50, taxMonth: 13 });
    await form.locator("[data-payslip-save]").click();

    await expect(page.locator("#toast")).toContainText("Tax month is a whole number from 1 to 12. The line is unchanged.");
    expect(await lineNumbered(page, "TXN-0021")).toEqual(before);
  });

  test("a Self Employed payslip takes a new student loan and net pay derives again", async ({ page }) => {
    await openExample(page, "se", "se-scenario-advanced");
    await openPayrollEntries(page, "2025-04");
    const before = await lineNumbered(page, "TXN-0074");
    expect(before).not.toHaveProperty("diya-gl:studentLoan");

    const form = await openPayslipChange(page, "TXN-0074");
    await fillPayslip(form, { studentLoan: 15 });
    await form.locator("[data-payslip-save]").click();
    await expect(page.locator("#toast")).toContainText("Changed payslip “Alice Johnson”.", { timeout: 30_000 });

    const line = await lineNumbered(page, "TXN-0074");
    expect(line["diya-gl:studentLoan"]).toBe(15);
    expect(line["diya-gl:netPay"]).toBeCloseTo(before["diya-gl:netPay"] - 15, 2);
    expect(line["diya-gl:grossPay"]).toBe(before["diya-gl:grossPay"]);
  });

  test("the payslip form lists the register's employees and moves the payslip to another one", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const register = await page.evaluate(() =>
      window.DIYA_GL_SNAPSHOT.book.employees.map((e) => ({ employeeID: e.employeeID, name: e.name })),
    );
    expect(register.length).toBeGreaterThan(1);
    const before = await lineNumbered(page, "TXN-0021");
    const target = register.find((e) => e.employeeID !== before["diya-gl:employeeID"]);

    const form = await openPayslipChange(page, "TXN-0021");
    const select = form.locator('[data-payslip-field="employeeID"]');
    await expect(select).toHaveValue(before["diya-gl:employeeID"]);
    const listed = await select.locator("option").evaluateAll((opts) => opts.map((o) => ({ employeeID: o.value, name: o.textContent })));
    expect(listed).toEqual(register);

    await select.selectOption(target.employeeID);
    await form.locator("[data-payslip-save]").click();
    await expect(page.locator("#toast")).toContainText("Changed payslip “Tom Davies”.", { timeout: 30_000 });

    const line = await lineNumbered(page, "TXN-0021");
    expect(line["diya-gl:employeeID"]).toBe(target.employeeID);
    expect(line.detailComment).toBe(target.name);
    expect(line["diya-gl:grossPay"]).toBe(before["diya-gl:grossPay"]);
    await expect(page.locator('.entry-payslip-row[data-payslip-entry="TXN-0021"] [data-payslip-field="employeeID"]')).toHaveValue(
      target.employeeID,
    );
  });

  test("a payslip form left on its own employee changes nothing", async ({ page }) => {
    await openExample(page, "ltd", "ltd-brickwork-pro-payroll");
    await openPayrollEntries(page, "2025-04");
    const before = await lineNumbered(page, "TXN-0021");
    const form = await openPayslipChange(page, "TXN-0021");
    await form.locator("[data-payslip-save]").click();
    await expect(page.locator("#toast")).toContainText("Nothing on payslip TXN-0021 has changed.");
    expect(await lineNumbered(page, "TXN-0021")).toEqual(before);
  });
});
