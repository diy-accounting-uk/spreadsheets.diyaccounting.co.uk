// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-row-editing.browser.test.js
//
// The entries grid's date and account editors, and the year table's default
// column set. Every figure the assertions move is read back out of the
// rendered year table, the same way diya-gl-bst-edits.browser.test.js reads
// an amount edit's effect -- an edit that never reaches the calculator
// leaves the totals exactly where they were.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { checksTab, yearTab } from "./diya-gl-views.js";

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

// ── Reading the rendered year table ────────────────────────────────────────
// The year table's own column order (yearTableColumns(), shell.js): the
// seventeen P&L categories in the manifest's own order, then the Cost of
// Sales composite appended after all of them so their positions never move.

const COLUMNS = {
  sales: 1,
  generalAdmin: 8,
  advertising: 11,
  otherExpenses: 15,
  totalExpenses: 16,
  netProfit: 17,
  costOfSalesComposite: 18,
};

function parseMoney(text) {
  return Number(String(text).replace(/[£,\s]/g, ""));
}

async function yearTotal(page, column) {
  await yearTab(page);
  const cells = page.locator("tfoot.year-totals td");
  return parseMoney(await cells.nth(COLUMNS[column] - 1).innerText());
}

async function monthCell(page, monthKey, column) {
  await yearTab(page);
  const row = page.locator(`.year-row[data-month="${monthKey}"]`);
  return parseMoney(await row.locator("td").nth(COLUMNS[column]).innerText());
}

async function openBook(page) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-example="bst-scenario-basic"]').click();
  await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });
}

// April is the month the fixture opens on and carries entries for.
async function openAprilEntries(page) {
  await yearTab(page);
  const april = page.locator('.year-row[data-month="2025-04"]');
  if ((await april.getAttribute("aria-expanded")) !== "true") await april.click();
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  await expect(page.locator("table.entries-table")).toHaveCount(2);
}

async function enableAllCategories(page) {
  await yearTab(page);
  const checkbox = page.locator("#all-categories-toggle");
  if (!(await checkbox.isChecked())) await checkbox.check();
  await expect(page.locator(".year-table-scroll")).toHaveClass(/show-all-categories/);
}

async function bookCheck(page, id) {
  return (await checksTab(page)).locator(`[data-book-check="${id}"]`);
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

// ── Date editing ─────────────────────────────────────────────────────────

test.describe("DIYA-GL page — entry date editing", () => {
  test("moving an entry's date to another month moves both months' totals and leaves the year alone", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const netProfitBefore = await yearTotal(page, "netProfit");
    const aprilProfitBefore = await monthCell(page, "2025-04", "netProfit");
    const mayProfitBefore = await monthCell(page, "2025-05", "netProfit");

    // TXN-0020: a purchases line dated 2025-04-01, £45.00, account other-expenses.
    // The box prints the date and takes the stored form while it is edited;
    // Enter commits it.
    const dateField = page.locator('[data-date-entry="TXN-0020"]');
    await expect(dateField).toHaveValue("1 Apr 2025");
    await dateField.fill("2025-05-01");
    await dateField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed “GitHub”'s date to 1 May 2025");

    // A purchase's date moving out of April drops April's own expenses (and
    // so raises April's profit) by exactly the amount that left it, and does
    // the opposite to May, the month it landed in.
    await expect.poll(() => monthCell(page, "2025-04", "netProfit")).toBe(aprilProfitBefore + 45);
    await expect.poll(() => monthCell(page, "2025-05", "netProfit")).toBe(mayProfitBefore - 45);
    expect(await yearTotal(page, "netProfit")).toBe(netProfitBefore);
  });

  test("Escape reverts an in-progress date edit", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const dateField = page.locator('[data-date-entry="TXN-0022"]');
    await dateField.focus();
    const committed = await dateField.inputValue();
    await dateField.fill("2025-06-15");
    await expect(dateField).toHaveAttribute("data-dirty", "true");
    await dateField.press("Escape");
    await expect(dateField).toHaveValue(committed);
    await expect(dateField).toHaveAttribute("data-dirty", "false");
  });

  test("a line a file dates outside the period fails the check, and a new date in its box mends it", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    await page.evaluate(async () => {
      const lines = window.DIYA_GL_SNAPSHOT.lines.map((line) =>
        line.entryNumber === "TXN-0022" ? { ...line, postingDate: "2026-04-15" } : line,
      );
      await window.DiyaGlPage.setLines(lines, "test: a line from a file");
    });
    const check = await bookCheck(page, "book-dates-in-period");
    await expect(check).toHaveClass(/fail/);
    await check.locator("[data-helper-preview]").click();
    await expect(check).toContainText("TXN-0022");
    await expect(check).toContainText("15 Apr 2026");

    await undo(page);
    await expect(await bookCheck(page, "book-dates-in-period")).toHaveClass(/pass/);
    await yearTab(page);
    await expect(page.locator('[data-date-entry="TXN-0022"]')).toHaveValue("1 Apr 2025");
  });

  test("the date input is reachable by keyboard and a committed date moves the entry", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const aprilProfitBefore = await monthCell(page, "2025-04", "netProfit");
    const mayProfitBefore = await monthCell(page, "2025-05", "netProfit");

    const dateField = page.locator('[data-date-entry="TXN-0020"]');
    await dateField.focus();
    await expect(dateField).toBeFocused();
    // The focused box holds the stored form; Enter commits the new date and
    // the row re-renders under May.
    await expect(dateField).toHaveValue("01/04/2025");
    await dateField.fill("2025-05-01");
    await dateField.press("Enter");
    await expect(page.locator("#toast")).toContainText("Changed “GitHub”'s date to 1 May 2025");

    await expect.poll(() => monthCell(page, "2025-04", "netProfit")).toBe(aprilProfitBefore + 45);
    await expect.poll(() => monthCell(page, "2025-05", "netProfit")).toBe(mayProfitBefore - 45);
  });
});

// ── Account editing ─────────────────────────────────────────────────────

test.describe("DIYA-GL page — entry account editing", () => {
  test("reposting an entry moves the category columns and leaves the year alone", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    await enableAllCategories(page);

    const netProfitBefore = await yearTotal(page, "netProfit");
    const generalAdminBefore = await monthCell(page, "2025-04", "generalAdmin");
    const advertisingBefore = await monthCell(page, "2025-04", "advertising");

    // TXN-0018: a purchases line dated 2025-04-01, £30.00, posted to
    // general-admin.
    const accountSelect = page.locator('[data-account-entry="TXN-0018"]');
    await expect(accountSelect).toHaveValue("general-admin");
    await accountSelect.selectOption("advertising");
    await expect(page.locator("#toast")).toContainText("Changed “Microsoft”'s account to advertising");

    await expect.poll(() => monthCell(page, "2025-04", "generalAdmin")).toBe(generalAdminBefore - 30);
    await expect.poll(() => monthCell(page, "2025-04", "advertising")).toBe(advertisingBefore + 30);
    expect(await yearTotal(page, "netProfit")).toBe(netProfitBefore);
  });

  test("an out-of-chart account is not offered: the select carries only the book's own chart", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);

    const accountSelect = page.locator('[data-account-entry="TXN-0018"]');
    const values = await accountSelect.locator("option").evaluateAll((options) => options.map((o) => o.value));
    expect(values).toContain("general-admin");
    expect(values).not.toContain("9999");
  });

  test("undo restores a reposted entry's category", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    await enableAllCategories(page);

    const generalAdminBefore = await monthCell(page, "2025-04", "generalAdmin");

    await page.locator('[data-account-entry="TXN-0019"]').selectOption("advertising");
    await expect(page.locator("#toast")).toContainText("Changed “Slack”'s account to advertising");
    await expect.poll(() => monthCell(page, "2025-04", "generalAdmin")).not.toBe(generalAdminBefore);

    await undo(page);
    await expect.poll(() => monthCell(page, "2025-04", "generalAdmin")).toBe(generalAdminBefore);
    await expect(page.locator('[data-account-entry="TXN-0019"]')).toHaveValue("general-admin");
  });
});

// ── The year table's default columns ────────────────────────────────────

test.describe("DIYA-GL page — year table default columns", () => {
  test("five columns show by default; the toggle reveals the eleven expense columns, hidden cells kept with their r-key", async ({
    page,
  }) => {
    await openBook(page);

    // The composite column carries no r-key of its own (no single cell holds
    // C6+C7's sum), so it is appended after the seventeen category columns
    // rather than spliced among them -- Sales Turnover keeps its own
    // position and Cost of Sales renders last of the five default columns.
    const visibleHeaders = page.locator(".year-table > thead > tr > th:visible");
    await expect(visibleHeaders).toHaveCount(5);
    await expect(visibleHeaders).toContainText(["Month", "Sales turnover", "Total expenses", "Net profit", "Cost of sales"]);

    // The columns it stands in for still carry their own r-key, present in
    // the DOM though display:none hides them.
    const costOfSalesCell = page.locator('.year-table [data-r-key*="Profit & Loss Acc!C6"]').first();
    await expect(costOfSalesCell).toBeAttached();
    await expect(costOfSalesCell).toBeHidden();

    await enableAllCategories(page);
    await expect(page.locator(".year-table > thead > tr > th:visible")).toHaveCount(16);
    for (const label of [
      "Employee Costs",
      "Premises Costs",
      "Repairs & Maintenance",
      "General Admin",
      "Motor Expenses",
      "Travel & Subsistence",
      "Advertising",
      "Legal & Professional",
      "Bad Debts",
      "Interest & Finance",
      "Other Expenses",
    ]) {
      await expect(page.locator(".year-table > thead > tr > th", { hasText: label })).toBeVisible();
    }
    // Cost of Sales' own two component columns and Gross Profit are still
    // not among the eleven the toggle answers for.
    await expect(costOfSalesCell).toBeHidden();
  });

  test("the toggle's state survives a reload", async ({ page }) => {
    await openBook(page);
    await enableAllCategories(page);

    // The URL now carries the example as a deep link, so the reload loads
    // the book by itself; there is no example button to click.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });

    await expect(page.locator("#all-categories-toggle")).toBeChecked();
    await expect(page.locator(".year-table > thead > tr > th:visible")).toHaveCount(16);
  });
});

// ── The add row ─────────────────────────────────────────────────────────

const addBox = (page, name, journal = "sales") => page.locator(`.entry-add-row[data-add-journal="${journal}"] [data-add-field="${name}"]`);
const lineCount = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);
const lastLine = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.at(-1));

// Opens an example at its first month with the entries showing, and one journal of several.
async function openEntries(page, product, example, journal) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(`${baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll")).toBeVisible({ timeout: 30_000 });
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const switchTo = page.locator(`[data-journal-switch="${journal}"]`);
  if (await switchTo.count()) await switchTo.click();
  await expect(page.locator(`.entries-table[data-journal="${journal}"]`)).toBeVisible();
}

test.describe("DIYA-GL page — the add row", () => {
  test("five sales go in with the keyboard alone, and the focus is on the next line's date after each", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const before = await lineCount(page);
    const date = addBox(page, "date");
    await date.focus();
    const typed = [
      ["13/4/25", "2025-04-13", "Acme", "100.10"],
      ["13-4-2025", "2025-04-13", "Bell", "200"],
      ["14 Apr", "2025-04-14", "Crane", "300.30"],
      ["", "2025-04-14", "Dunn", "400"],
      ["5 May 2025", "2025-05-05", "Ellis", "500.55"],
    ];
    for (const [index, [text, iso, name, amount]] of typed.entries()) {
      // An empty text keeps the date that the line before left in the box.
      if (text) await page.keyboard.type(text);
      await page.keyboard.press("Tab");
      await expect(addBox(page, "account")).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.type(`INV-${index}`);
      await page.keyboard.press("Tab");
      await page.keyboard.type(name);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(addBox(page, "amount")).toBeFocused();
      await page.keyboard.type(amount);
      await page.keyboard.press("Enter");

      await expect.poll(() => lineCount(page)).toBe(before + index + 1);
      expect(await lastLine(page)).toMatchObject({
        postingDate: iso,
        detailComment: name,
        documentReference: `INV-${index}`,
        amount: Number(amount),
      });
      await expect(date).toBeFocused();
      await expect(date).toHaveValue(iso.split("-").reverse().join("/"));
      for (const box of ["documentReference", "detail", "amount"]) await expect(addBox(page, box)).toHaveValue("");
    }
  });

  test("Enter adds the line from every box, a choice among them", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    for (const box of ["date", "account", "documentReference", "detail", "paymentMethod", "amount"]) {
      const before = await lineCount(page);
      await addBox(page, "amount").fill("12.50");
      await addBox(page, box).press("Enter");
      await expect.poll(() => lineCount(page), box).toBe(before + 1);
      await expect(addBox(page, "date")).toBeFocused();
    }
  });

  test("Ctrl+Z on the untouched next line takes back the line just added, and leaves typing to the browser", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const before = await lineCount(page);
    await addBox(page, "amount").fill("12.50");
    await addBox(page, "amount").press("Enter");
    await expect.poll(() => lineCount(page)).toBe(before + 1);
    await addBox(page, "detail").pressSequentially("Acme");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(addBox(page, "detail")).toHaveValue("");
    expect(await lineCount(page)).toBe(before + 1);
    await addBox(page, "date").focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => lineCount(page)).toBe(before);
  });

  test("the first date is the month's first day inside the book's year, and another month starts on its own", async ({ page }) => {
    await openEntries(page, "taxi", "taxi-scenario-basic", "purchases");
    await expect(addBox(page, "date", "purchases")).toHaveValue("6 Apr 2025");
    await page.locator('.year-row[data-month="2025-05"]').click();
    await page.locator("#entries-toggle").click();
    await expect(addBox(page, "date", "purchases")).toHaveValue("1 May 2025");
  });

  const wrongDate = "is not a date. Type it as 1 Apr 2025.";
  for (const [text, box, typed, message] of [
    ["a word for a date", "date", "rubbish", `“rubbish” ${wrongDate}`],
    ["a day the month does not have", "date", "31/04/2025", `“31/04/2025” ${wrongDate}`],
    ["no date", "date", "", "This line needs a date. Type it as 1 Apr 2025."],
    ["no amount", "amount", "", "This line needs an amount."],
    ["an amount of nil", "amount", "0", "This line needs an amount other than nil."],
    ["a word for an amount", "amount", "ten", "“ten” is not an amount."],
    ["part of a penny", "amount", "12.345", "12.345 has part of a penny. Round it to the penny."],
  ]) {
    test(`${text} is told under its box, and the line is not added`, async ({ page }) => {
      await openBook(page);
      await openAprilEntries(page);
      const before = await lineCount(page);
      await addBox(page, "detail").fill("Acme");
      await addBox(page, "amount").fill("75");
      await addBox(page, box).fill(typed);
      await addBox(page, box).press("Enter");

      const wrong = addBox(page, box);
      await expect(wrong).toHaveAttribute("aria-invalid", "true");
      await expect(wrong).toHaveAccessibleDescription(message);
      await expect(wrong).toBeFocused();
      const [boxAt, messageAt] = await Promise.all([wrong.boundingBox(), page.locator(".entry-add-problem").boundingBox()]);
      expect(messageAt.y).toBeGreaterThanOrEqual(boxAt.y + boxAt.height);
      expect(await lineCount(page)).toBe(before);
      await expect(addBox(page, "detail")).toHaveValue("Acme");

      await wrong.fill(box === "date" ? "2 Apr" : "80");
      await expect(page.locator(".entry-add-problem")).toHaveCount(0);
      await expect(wrong).not.toHaveAttribute("aria-invalid");
      await wrong.press("Enter");
      await expect.poll(() => lineCount(page)).toBe(before + 1);
    });
  }

  test("a date outside the year says so and offers the same day in the right year", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const before = await lineCount(page);
    await addBox(page, "amount").fill("77");
    await addBox(page, "date").fill("10 May 2027");
    await page.locator('[data-add-entry="sales"]').click();
    const date = addBox(page, "date");
    await expect(date).toHaveAccessibleDescription(/^10 May 2027 is outside this book's year, 1 Apr 2025 to 31 Mar 2026\./);
    expect(await lineCount(page)).toBe(before);

    await page.getByRole("button", { name: "Use 10 May 2025" }).click();
    await expect(date).toBeFocused();
    await expect(page.locator(".entry-add-problem")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect.poll(() => lineCount(page)).toBe(before + 1);
    expect(await lastLine(page)).toMatchObject({ postingDate: "2025-05-10", amount: 77 });
  });

  test("the bank row has a column for each part, on the add row and on a saved line", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "bank");
    const table = page.locator('.entries-table[data-journal="bank"]');
    expect((await table.locator("thead th").allTextContents()).slice(0, 7)).toEqual([
      "Date",
      "Account",
      "Direction",
      "Code",
      "Reference",
      "Detail",
      "Amount",
    ]);
    await addBox(page, "direction", "bank").selectOption("C");
    await addBox(page, "code", "bank").selectOption("B");
    await addBox(page, "documentReference", "bank").fill("BNK-9");
    await addBox(page, "detail", "bank").fill("Card fee");
    await addBox(page, "amount", "bank").fill("4.20");
    await addBox(page, "amount", "bank").press("Enter");
    await expect(addBox(page, "date", "bank")).toBeFocused();
    const line = await lastLine(page);
    expect(line).toMatchObject({ "debitCreditCode": "C", "diya-gl:bankCode": "B", "documentReference": "BNK-9", "amount": 4.2 });
    const saved = (box) => table.locator(`[data-${box}-entry="${line.entryNumber}"]`);
    await expect(saved("direction").locator("option:checked")).toHaveText("Payment");
    await expect(saved("code").locator("option:checked")).toHaveText("Bank charges paid (B)");
    await expect(saved("reference")).toHaveValue("BNK-9");
    await expect(saved("name")).toHaveValue("Card fee");
  });

  test("the payroll row has a column for each figure, and a wrong one is told under its box", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "payroll");
    const before = await lineCount(page);
    await addBox(page, "amount", "payroll").fill("1000");
    await addBox(page, "incomeTax", "payroll").fill("12.345");
    await addBox(page, "incomeTax", "payroll").press("Enter");
    await expect(addBox(page, "incomeTax", "payroll")).toHaveAccessibleDescription("12.345 has part of a penny. Round it to the penny.");
    await expect(addBox(page, "employee", "payroll")).toHaveAccessibleDescription("This line needs an employee's name.");
    await addBox(page, "employee", "payroll").fill("Alice Johnson");
    await addBox(page, "incomeTax", "payroll").fill("12.34");
    await page.locator(".entry-add-row .entry-add-payrun summary").click();
    await addBox(page, "studentLoan", "payroll").fill("lots");
    await addBox(page, "studentLoan", "payroll").press("Enter");
    await expect(addBox(page, "studentLoan", "payroll")).toHaveAccessibleDescription(/is not an amount of nil or more\.$/);
    expect(await lineCount(page)).toBe(before);
    await addBox(page, "studentLoan", "payroll").fill("9");
    await addBox(page, "studentLoan", "payroll").press("Enter");
    await expect.poll(() => lineCount(page)).toBe(before + 1);
    expect(await lastLine(page)).toMatchObject({
      "diya-gl:employeeID": "EMP001",
      "diya-gl:grossPay": 1000,
      "diya-gl:incomeTax": 12.34,
      "diya-gl:studentLoan": 9,
    });
    await expect(addBox(page, "date", "payroll")).toBeFocused();
  });

  // A phone on its side has the width of the table, and little height.
  test("on a phone on its side a wrong figure's whole message and its box's focus ring are in view, on the add row and on a saved line", async ({
    page,
  }) => {
    const wholeInTable = async (box, where) => {
      await expect(box).toBeFocused();
      const [message, focused, table] = await box.evaluate((input) => {
        const sides = (rect) => ({ left: rect.left, right: rect.right });
        let scroller = input.parentElement;
        while (!/auto|scroll/.test(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement;
        const problem = document.getElementById(input.getAttribute("aria-describedby"));
        return [problem, input, scroller].map((element) => sides(element.getBoundingClientRect()));
      });
      expect(message.left, `${where}: the message starts in view`).toBeGreaterThanOrEqual(table.left);
      expect(message.right, `${where}: the message ends in view`).toBeLessThanOrEqual(table.right);
      expect(focused.left - 5, `${where}: the ring's left side`).toBeGreaterThanOrEqual(table.left);
      expect(focused.right + 5, `${where}: the ring's right side`).toBeLessThanOrEqual(table.right);
    };
    for (const [journal, name] of [
      ["bank", "amount"],
      ["payroll", "incomeTax"],
    ]) {
      await openEntries(page, "ltd", "ltd-scenario-full", journal);
      await page.setViewportSize({ width: 844, height: 390 });
      const box = addBox(page, name, journal);
      if (journal === "payroll") {
        await addBox(page, "employee", journal).fill("Alice Johnson");
        await addBox(page, "amount", journal).fill("100");
      }
      await box.fill("12.345");
      await box.press("Enter");
      await wholeInTable(box, journal);
    }
    await openEntries(page, "ltd", "ltd-scenario-full", "bank");
    await page.setViewportSize({ width: 844, height: 390 });
    const saved = page.locator('.entries-table[data-journal="bank"] [data-amount-entry]').first();
    await saved.fill("12.345");
    await saved.press("Enter");
    await wholeInTable(saved, "a saved line");
  });

  test("in a phone's sheet a wrong figure's box and message stand clear of the sheet's head, from above and from below", async ({
    page,
  }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "bank");
    await page.setViewportSize({ width: 390, height: 500 });
    await page.locator("[data-open-add]").click();
    const sheet = page.getByRole("dialog", { name: "Add a line" });
    const box = sheet.locator('[data-add-field="amount"]');
    for (const [from, top] of [
      ["behind the head", 10],
      ["at the foot of the screen", 470],
    ]) {
      await box.fill("12.345");
      await box.evaluate((input, at) => {
        input.closest(".line-sheet").scrollTop += input.getBoundingClientRect().top - at;
      }, top);
      await page.keyboard.press("Enter");
      await expect(box).toBeFocused();
      const seen = await box.evaluate((input) => ({
        head: document.querySelector(".line-sheet-head").getBoundingClientRect().bottom,
        box: input.getBoundingClientRect().top,
        message: document.getElementById(input.getAttribute("aria-describedby")).getBoundingClientRect().bottom,
        screen: window.innerHeight,
      }));
      expect(seen.box - 5, `${from}: the box and its ring`).toBeGreaterThanOrEqual(seen.head);
      expect(seen.message, `${from}: the message`).toBeLessThanOrEqual(seen.screen);
    }
  });

  test("a new employee's payslip added while a change is worked out lands after it, and ends the redo", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "sales");
    const entryNumber = await page.locator('.entries-table[data-journal="sales"] tr.entry-row').first().getAttribute("data-entry");
    await savedBox(page, "name", entryNumber).fill("Undone");
    await savedBox(page, "name", entryNumber).press("Enter");
    await expect.poll(() => undoDepth(page)).toBe(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator("#redo-btn")).toBeVisible();

    await page.locator('[data-journal-switch="payroll"]').click();
    await addBox(page, "employee", "payroll").fill("Nadia Khan");
    await addBox(page, "amount", "payroll").fill("1000");
    const staff = () => page.evaluate(() => window.DiyaGlPage.currentBook().book.employees.map((one) => one.name));
    const before = await staff();
    await page.evaluate(() => {
      window.DiyaGlPage.setLines(window.DiyaGlPage.currentBook().lines, "a change under way");
      document.querySelector('[data-add-entry="payroll"]').click();
    });
    await expect.poll(staff, { timeout: 30_000 }).toEqual([...before, "Nadia Khan"]);
    await expect(page.locator("#toast")).toContainText("Nadia Khan as an employee");
    expect(await undoDepth(page)).toBe(2);
    await expect(page.locator("#redo-btn")).toBeHidden();
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the grid and its messages pass axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ colorScheme });
      for (const [product, example, journal] of [
        ["bst", "bst-scenario-basic", "sales"],
        ["ltd", "ltd-scenario-full", "bank"],
        ["ltd", "ltd-scenario-full", "payroll"],
        ["ltd", "ltd-scenario-full", "sales"],
      ]) {
        await openEntries(page, product, example, journal);
        await expect(page.locator("#toast")).not.toHaveClass(/is-visible/, { timeout: 15_000 });
        for (const width of [1440, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          // A phone keeps the add row in a sheet that its Add button opens.
          const openSheet = page.locator("[data-open-add]");
          if (width < 900) await expect(openSheet).toBeVisible();
          if (width === 390) await openSheet.click();
          await expect(page.locator(`.entries-table[data-journal="${journal}"]`)).toBeVisible();
          await addBox(page, "date", journal).fill("10 May 2030");
          await page.locator(`[data-add-entry="${journal}"]`).click();
          await expect(page.locator(".entry-add-problem").first()).toBeVisible();
          // Axe counts a control that the scroll position leaves under the page's sticky bar as covered.
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
          const { violations } = await new AxeBuilder({ page })
            .include(".entries-table")
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            violations.map((violation) => `${violation.id} ${violation.nodes[0].target}`),
            `${product} ${journal} at ${width}`,
          ).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        }
      }
    });
  }
});

// ── Correcting a saved line ─────────────────────────────────────────────

const savedBox = (page, box, entryNumber) => page.locator(`[data-${box}-entry="${entryNumber}"]`);
const lineOf = (page, entryNumber) =>
  page.evaluate((number) => window.DiyaGlPage.currentBook().lines.find((line) => line.entryNumber === number), entryNumber);
// A line of the open month: a receipt from a customer on the bank, the third line elsewhere.
async function aSavedLine(page, journal) {
  const rows = page.locator(`.entries-table[data-journal="${journal}"] tr.entry-row`);
  const row = journal === "bank" ? rows.filter({ has: page.locator('[data-code-entry] option[value="DR"]:checked') }).first() : rows.nth(2);
  return row.getAttribute("data-entry");
}
const undoDepth = (page) => page.evaluate(() => window.DiyaGlEdits.undo.depth());

test.describe("DIYA-GL page — correcting a whole line", () => {
  // Each kind of change: the book it is made in, how, and what the line then holds.
  const type = (box, words) => async (page, entryNumber) => {
    await savedBox(page, box, entryNumber).fill(words);
    await savedBox(page, box, entryNumber).press("Enter");
  };
  const choose = (box, value) => (page, entryNumber) => savedBox(page, box, entryNumber).selectOption(value);
  const BST = ["bst", "bst-scenario-basic", "sales"];
  const BANK = ["ltd", "ltd-scenario-full", "bank"];
  const VAT = ["ltd", "ltd-scenario-full", "sales"];
  for (const [name, [product, example, journal], change, holds] of [
    ["the name", BST, type("name", "Acme & Sons"), { detailComment: "Acme & Sons" }],
    ["the reference", BST, type("reference", "INV-900"), { documentReference: "INV-900" }],
    ["the paid state", BST, choose("payment", "cash"), { paymentMethod: "cash" }],
    ["the date", BST, type("date", "13/4/25"), { postingDate: "2025-04-13" }],
    ["the account", BST, choose("account", "other-income"), { accountMainID: "other-income" }],
    ["the amount", BST, type("amount", "321.09"), { amount: 321.09 }],
    ["the VAT code", VAT, choose("vat-code", "Z"), { taxCode: "Z" }],
    ["the net", VAT, type("vat-net", "700"), { amount: 840 }],
    ["a bank line's code", BANK, choose("code", "BS"), { "diya-gl:bankCode": "BS" }],
    [
      "a bank line's direction",
      BANK,
      async (page, entryNumber) => {
        await savedBox(page, "direction", entryNumber).selectOption("C");
        await savedBox(page, "code", entryNumber).selectOption("CR");
      },
      { "debitCreditCode": "C", "diya-gl:bankCode": "CR" },
    ],
  ]) {
    test(`${name} changes where it stands, shows on the line, and undoes and redoes`, async ({ page }) => {
      await openEntries(page, product, example, journal);
      const entryNumber = await aSavedLine(page, journal);
      const before = await lineOf(page, entryNumber);
      expect(before).not.toMatchObject(holds);

      await change(page, entryNumber);
      await expect.poll(() => lineOf(page, entryNumber)).toMatchObject(holds);
      expect(await undoDepth(page)).toBe(1);
      await page.evaluate(() => document.activeElement.blur());
      const boxes = await page
        .locator(`tr[data-entry="${entryNumber}"] :is(input, select)`)
        .evaluateAll((all) => all.map((one) => one.value));

      await page.locator("#undo-btn").click();
      await expect.poll(() => lineOf(page, entryNumber)).toEqual(before);
      await expect(page.locator("#undo-btn")).toBeHidden();
      await page.locator("#redo-btn").click();
      await expect.poll(() => lineOf(page, entryNumber)).toMatchObject(holds);
      await expect(page.locator("#redo-btn")).toBeHidden();
      await page.evaluate(() => document.activeElement.blur());
      expect(
        await page.locator(`tr[data-entry="${entryNumber}"] :is(input, select)`).evaluateAll((all) => all.map((one) => one.value)),
      ).toEqual(boxes);
    });
  }

  test("a line marked not paid yet carries no payment method", async ({ page }) => {
    await openEntries(page, "bst", "bst-scenario-basic", "purchases");
    const select = page.locator('.entries-table[data-journal="purchases"] [data-payment-entry]').first();
    const entryNumber = await select.getAttribute("data-payment-entry");
    await select.selectOption("");
    await expect.poll(async () => "paymentMethod" in (await lineOf(page, entryNumber))).toBe(false);
    await expect(savedBox(page, "payment", entryNumber).locator("option:checked")).toHaveText("Not paid yet");
  });

  for (const [text, [product, example, journal], box, typed, message] of [
    ["part of a penny", BST, "amount", "12.345", "12.345 has part of a penny. Round it to the penny."],
    ["a word for an amount", BST, "amount", "ten", "“ten” is not an amount."],
    ["part of a penny in a net", VAT, "vat-net", "12.345", "12.345 has part of a penny. Round it to the penny."],
    ["a word for a date", BST, "date", "rubbish", "“rubbish” is not a date. Type it as 5 Apr 2025."],
    ["a date outside the year", BST, "date", "10 May 2027", /^10 May 2027 is outside this book's year, 1 Apr 2025 to 31 Mar 2026\./],
  ]) {
    test(`${text} is refused under a saved line's box, and the line stays as it was`, async ({ page }) => {
      await openEntries(page, product, example, journal);
      const entryNumber = await aSavedLine(page, journal);
      const before = await lineOf(page, entryNumber);
      const refused = savedBox(page, box, entryNumber);
      const shown = await refused.inputValue();
      await refused.fill(typed);
      await refused.press("Enter");
      await expect(refused).toBeFocused();
      await expect(refused).toHaveAttribute("aria-invalid", "true");
      await expect(refused).toHaveAccessibleDescription(message);
      await expect(refused).toHaveValue(typed);
      expect(await lineOf(page, entryNumber)).toEqual(before);
      expect(await undoDepth(page)).toBe(0);

      await refused.press("Escape");
      await expect(page.locator(".entry-add-problem")).toHaveCount(0);
      await refused.blur();
      await expect(refused).toHaveValue(shown);
    });
  }

  test("a saved line's date outside the year offers the same day inside it, and one press takes it", async ({ page }) => {
    await openEntries(page, "bst", "bst-scenario-basic", "sales");
    const entryNumber = await aSavedLine(page, "sales");
    await savedBox(page, "date", entryNumber).fill("10 Apr 2027");
    await savedBox(page, "date", entryNumber).press("Tab");
    await page.getByRole("button", { name: "Use 10 Apr 2025" }).click();
    await expect.poll(async () => (await lineOf(page, entryNumber)).postingDate).toBe("2025-04-10");
    await expect(savedBox(page, "date", entryNumber)).toBeFocused();
    await expect(page.locator(".entry-add-problem")).toHaveCount(0);
  });

  test("a wrong box has the error's edge with and without the focus, in the add row and in a saved line", async ({ page }) => {
    await openEntries(page, "bst", "bst-scenario-basic", "sales");
    const entryNumber = await aSavedLine(page, "sales");
    const edge = (box) => box.evaluate((element) => getComputedStyle(element).borderTopColor);
    const error = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement("i"));
      probe.style.color = "var(--correction)";
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    for (const box of [addBox(page, "amount"), savedBox(page, "amount", entryNumber)]) {
      expect(await edge(box)).not.toBe(error);
      await box.fill("ten");
      await box.press("Enter");
      await expect(box).toHaveAttribute("aria-invalid", "true");
      await expect(box).toBeFocused();
      expect(await edge(box)).toBe(error);
      await page.evaluate(() => document.activeElement.blur());
      await expect(box).toHaveAttribute("aria-invalid", "true");
      expect(await edge(box)).toBe(error);
      const icon = await page
        .locator(".entry-add-problem")
        .first()
        .evaluate((message) => getComputedStyle(message, "::before").backgroundColor);
      expect(icon).toBe(error);
      await box.focus();
      await box.fill("5");
    }
  });

  test("a new direction asks for its code, and leaving without one puts the line back", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "bank");
    const entryNumber = await aSavedLine(page, "bank");
    const before = await lineOf(page, entryNumber);
    await savedBox(page, "direction", entryNumber).selectOption("C");
    const code = savedBox(page, "code", entryNumber);
    await expect(code).toBeFocused();
    await expect(code).toHaveAccessibleDescription("Choose the code for this payment. The line changes when you do.");
    await page.keyboard.press("Tab");
    await expect(savedBox(page, "direction", entryNumber)).toHaveValue("D");
    await expect(code).toHaveValue(before["diya-gl:bankCode"]);
    expect(await lineOf(page, entryNumber)).toEqual(before);
    expect(await undoDepth(page)).toBe(0);
  });

  test("a change keeps the focus and the typing in the box the key moved to, and both changes land", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const entryNumber = await page.locator('.entries-table[data-journal="sales"] tr.entry-row').first().getAttribute("data-entry");
    await savedBox(page, "reference", entryNumber).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("INV-1");
    await page.keyboard.press("Tab");
    await page.keyboard.type("Typed while the first was worked out");
    await expect.poll(() => undoDepth(page)).toBe(1);
    const name = savedBox(page, "name", entryNumber);
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("Typed while the first was worked out");
    await page.keyboard.press("Tab");
    await expect.poll(() => undoDepth(page)).toBe(2);
    await expect(savedBox(page, "payment", entryNumber)).toBeFocused();
    expect(await lineOf(page, entryNumber)).toMatchObject({
      documentReference: "INV-1",
      detailComment: "Typed while the first was worked out",
    });
  });

  test("changes made faster than the book is worked out all land, in order", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "sales");
    const entryNumber = await page.locator('.entries-table[data-journal="sales"] tr.entry-row').first().getAttribute("data-entry");
    await page.evaluate((number) => {
      for (const [box, value] of [
        ["vat-net", "500"],
        ["vat-vat", "90"],
        ["name", "Quick & Co"],
      ]) {
        const input = document.querySelector(`[data-${box}-entry="${number}"]`);
        input.value = value;
        input.dispatchEvent(new Event("change"));
      }
    }, entryNumber);
    await expect.poll(() => undoDepth(page)).toBe(3);
    expect(await lineOf(page, entryNumber)).toMatchObject({ amount: 600, taxAmount: 90, detailComment: "Quick & Co" });
  });

  test("changes to the book's details made while a line is worked out all land, in order", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const entryNumber = await aSavedLine(page, "sales");
    await page.evaluate(async (number) => {
      const { helpers, currentBook } = window.DiyaGlPage;
      const { book } = currentBook();
      const withDetail = (key, value) => ({ ...book, entityInformation: { ...book.entityInformation, [key]: value } });
      const name = document.querySelector(`[data-name-entry="${number}"]`);
      name.value = "Named first";
      name.dispatchEvent(new Event("change"));
      await Promise.all([
        helpers.commitBook(withDetail("organizationTown", "Leeds"), "change Town"),
        helpers.commitBook(withDetail("organizationPostcode", "LS1 1AA"), "change Postcode"),
      ]);
    }, entryNumber);
    expect(await undoDepth(page)).toBe(3);
    expect((await lineOf(page, entryNumber)).detailComment).toBe("Named first");
    const entity = () => page.evaluate(() => window.DiyaGlPage.currentBook().book.entityInformation);
    expect(await entity()).toMatchObject({ organizationTown: "Leeds", organizationPostcode: "LS1 1AA" });
    await undo(page);
    expect((await entity()).organizationPostcode).not.toBe("LS1 1AA");
    expect((await entity()).organizationTown).toBe("Leeds");
  });

  test("an amount of a million and more shows whole in every figure box", async ({ page }) => {
    for (const [product, example, journal, box] of [
      ["bst", "bst-scenario-basic", "sales", "amount"],
      ["ltd", "ltd-scenario-full", "sales", "vat-gross"],
      ["ltd", "ltd-scenario-full", "bank", "amount"],
    ]) {
      await openEntries(page, product, example, journal);
      const entryNumber = await aSavedLine(page, journal);
      await savedBox(page, box, entryNumber).fill("1234567.89");
      await savedBox(page, box, entryNumber).press("Tab");
      await expect(savedBox(page, box, entryNumber)).toHaveValue("£1,234,567.89");
      await expect.poll(() => undoDepth(page)).toBe(1);
      const cut = await page
        .locator(`.entries-table[data-journal="${journal}"] .entry-amount-input`)
        .evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.value));
      expect(cut, `${product} ${journal}`).toEqual([]);
    }
  });

  test("the keys undo and redo, and a new change ends the redo", async ({ page }) => {
    await openBook(page);
    await openAprilEntries(page);
    const entryNumber = await page.locator('.entries-table[data-journal="sales"] tr.entry-row').first().getAttribute("data-entry");
    const before = (await lineOf(page, entryNumber)).detailComment;
    const name = async () => (await lineOf(page, entryNumber)).detailComment;
    await savedBox(page, "name", entryNumber).fill("Acme");
    await savedBox(page, "name", entryNumber).press("Enter");
    await expect.poll(name).toBe("Acme");
    for (const redoKeys of ["Control+y", "ControlOrMeta+Shift+z"]) {
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(name).toBe(before);
      await expect(page.locator("#toast")).toContainText("Undid: ");
      await page.keyboard.press(redoKeys);
      await expect.poll(name).toBe("Acme");
      await expect(page.locator("#toast")).toContainText("Redid: ");
    }
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(name).toBe(before);
    await expect(page.locator("#redo-btn")).toBeVisible();
    await savedBox(page, "name", entryNumber).fill("Bell");
    await savedBox(page, "name", entryNumber).press("Enter");
    await expect.poll(name).toBe("Bell");
    await expect(page.locator("#redo-btn")).toBeHidden();
  });

  test("a company's opening bank balance names its code in words", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "bank");
    const opening = page.locator('.entries-table[data-journal="bank"] tr.entry-row').filter({ hasText: "Opening balance (BC)" });
    expect(await opening.count()).toBeGreaterThan(0);
    await expect(opening.first().locator("[data-code-entry], [data-direction-entry]")).toHaveCount(0);
  });

  test("a line in a filed period shows its words and no boxes, says why, and refuses a change", async ({ page }) => {
    await openEntries(page, "ltd", "ltd-scenario-full", "sales");
    await page.evaluate(async () => {
      const engine = await import("./engine/diya-gl-engine.js");
      const { book, lines } = window.DiyaGlPage.currentBook();
      const filing = { kind: "accounts", periodStart: "2025-04-01", periodEnd: "2026-03-31", filedDate: "2026-06-01", reference: "CH-1" };
      await window.DiyaGlPage.helpers.commitBook(engine.recordFiling(book, lines, filing), "record a filing");
    });
    for (const journal of ["sales", "bank", "payroll"]) {
      await page.locator(`[data-journal-switch="${journal}"]`).click();
      const rows = page.locator(`.entries-table[data-journal="${journal}"] tr.entry-row`);
      expect(await rows.count(), journal).toBeGreaterThan(0);
      await expect(rows.locator("input, select"), journal).toHaveCount(0);
      await expect(rows.first().locator("[data-locked-mark]")).toHaveText("In a filed period");
    }
    await expect(page.locator("[data-payslip-entry]")).toHaveCount(0);
    const refused = await page.evaluate(async () => {
      const { book, lines } = window.DiyaGlPage.currentBook();
      const named = (journal) => lines.find((line) => line.sourceJournalID === journal && line.postingDate > "2025-04-01").entryNumber;
      const edits = window.DiyaGlEdits;
      const outcomes = [];
      for (const change of [
        () => edits.changeDetail(book, lines, named("sales"), "x"),
        () => edits.changeReference(book, lines, named("sales"), "x"),
        () => edits.changePayment(book, lines, named("sales"), "cash"),
        () => edits.changeBankCode(book, lines, named("bank"), "D", "DR"),
      ]) {
        outcomes.push(
          await change().then(
            () => "changed",
            (error) => error.name,
          ),
        );
      }
      return outcomes;
    });
    expect(refused).toEqual(Array(4).fill("LockedPeriodError"));
  });
});
