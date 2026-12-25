// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-paste.browser.test.js
//
// Rows copied from Excel, Google Sheets and Numbers and pasted into the add row: the preview of
// what each becomes, the rows that do not read with their reasons, and the lines that are added.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "path";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast } from "./settled-toast.js";

let baseUrl;
let closeServer;

test.beforeAll(async () => {
  const root = process.cwd();
  const server = await startStaticServer(
    path.join(root, "web/diya-gl.co.uk/public"),
    path.join(root, "infra/main/resources/diya-gl-security-headers.json"),
  );
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

const lineCount = (page) => page.evaluate(() => window.DiyaGlPage.currentBook().lines.length);

async function openEntries(page, product, example, journal, { width = 1440, height = 900 } = {}) {
  await page.setViewportSize({ width, height });
  await page.goto(`${baseUrl}/${product}.html?example=${example}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#line-search")).toBeVisible({ timeout: 30_000 });
  const toggle = page.locator("#entries-toggle");
  if (!(await toggle.count())) await page.locator("[data-month-card] > .month-card-head").first().click();
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  const switchTo = page.locator(`[data-journal-switch="${journal}"]`);
  if (await switchTo.count()) await switchTo.click();
}

async function expectAxeClean(page, where) {
  await waitForSettledToast(page);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    return Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})));
  });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(
    violations.map((violation) => `${violation.id} ${violation.nodes[0].target}`),
    where,
  ).toEqual([]);
}

const addBox = (page, name, journal = "sales") => page.locator(`.entry-add-row[data-add-journal="${journal}"] [data-add-field="${name}"]`);

// A paste as a browser delivers it: the clipboard's own text, on the box in focus.
async function paste(page, box, text) {
  await box.focus();
  return box.evaluate((target, rows) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", rows);
    return target.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, text);
}

const preview = (page) => page.getByRole("dialog", { name: /^Paste into / });
const lastLines = (page, count) => page.evaluate((many) => window.DiyaGlPage.currentBook().lines.slice(-many), count);

// Excel ends every row with CR LF, Google Sheets leaves the last row without a line end, and
// Numbers writes a date with its time. Each quotes a cell that holds a line end or a quote.
const CLIPBOARDS = {
  "Excel":
    '13/04/2025\tsales-product-a\tINV-1\t"Acme\nLtd"\tBank\t"£1,200.00"\r\n14-Apr-25\tsales-product-b\tINV-2\tBell\tCash\t 35.50 \r\n',
  "Google Sheets": "13/04/2025\tsales-product-a\tINV-1\tAcme Ltd\tBank\t£1,200.00\n14/04/2025\tsales-product-b\tINV-2\tBell\tCash\t35.5",
  "Numbers": "13/04/2025 00:00:00\tsales-product-a\tINV-1\tAcme Ltd\tBank\t1200\n14 Apr 2025\tsales-product-b\tINV-2\tBell\tCash\t35.5\n",
};

for (const [spreadsheet, text] of Object.entries(CLIPBOARDS)) {
  test(`rows from ${spreadsheet} show in a preview and go in as one step`, async ({ page }) => {
    await openEntries(page, "bst", "bst-scenario-basic", "sales");
    const before = await lineCount(page);
    expect(await paste(page, addBox(page, "date"), text)).toBe(false);
    await expect(preview(page)).toBeFocused();
    await expect(addBox(page, "date")).toHaveValue("1 Apr 2025");
    const cells = await preview(page)
      .locator("[data-pasted-row]")
      .evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent)));
    expect(cells).toEqual([
      ["1", "13 Apr 2025", "Product A - Consultancy", "INV-1", "Acme Ltd", "Bank", "£1,200.00"],
      ["2", "14 Apr 2025", "Product B - Software licences", "INV-2", "Bell", "Cash", "£35.50"],
    ]);
    expect(await lineCount(page)).toBe(before);

    await preview(page).getByRole("button", { name: "Add 2 lines" }).click();
    await expect.poll(() => lineCount(page)).toBe(before + 2);
    await expect(preview(page)).toHaveCount(0);
    await expect(addBox(page, "date")).toBeFocused();
    expect(await lastLines(page, 2)).toMatchObject([
      {
        postingDate: "2025-04-13",
        accountMainID: "sales-product-a",
        documentReference: "INV-1",
        detailComment: "Acme Ltd",
        paymentMethod: "bank-transfer",
        amount: 1200,
      },
      { postingDate: "2025-04-14", accountMainID: "sales-product-b", detailComment: "Bell", paymentMethod: "cash", amount: 35.5 },
    ]);
    await expect(page.locator("#toast")).toContainText("Added 2 lines to Sales.");

    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => lineCount(page)).toBe(before);
    await expect(page.locator("#undo-btn")).toBeHidden();
  });
}

test("a heading row is matched by name, and a column left out takes the add row's choice", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  const before = await lineCount(page);
  await addBox(page, "account").selectOption("other-income");
  await paste(page, addBox(page, "amount"), "Total\tCustomer\tNotes\tDate\n10\tAcme\tlate\t3 Apr\n20\tBell\t\t4 May 2025");
  await expect(preview(page)).toContainText("The columns are matched by their headings.");
  await expect(preview(page)).toContainText("Not used: Notes.");
  await preview(page).getByRole("button", { name: "Add 2 lines" }).click();
  await expect.poll(() => lineCount(page)).toBe(before + 2);
  expect(await lastLines(page, 2)).toMatchObject([
    { postingDate: "2025-04-03", accountMainID: "other-income", detailComment: "Acme", amount: 10 },
    { postingDate: "2025-05-04", accountMainID: "other-income", detailComment: "Bell", amount: 20 },
  ]);
  await expect(page.locator("#toast")).toContainText("Added 2 lines to Sales, 1 of them in other months.");
});

test("a wrong date and a wrong amount are left out with their reasons, and the rest go in", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  const before = await lineCount(page);
  await paste(
    page,
    addBox(page, "date"),
    [
      "13/04/2025\tsales-product-a\t\tAcme\t\t10",
      "31/04/2025\tsales-product-a\t\tBell\t\t20",
      "14/04/2025\tsales-product-a\t\tCrane\t\tten",
      "10/05/2027\tsales-product-a\t\tDunn\t\t40",
      "15/04/2025\tsales-product-a\t\tEllis\t\t12.345",
      "16/04/2025\t9999\t\tFinch\t\t60",
      "17/04/2025\tsales-product-a\t\tGray\t\t0",
    ].join("\n"),
  );
  const dialog = preview(page);
  await expect(dialog).toContainText("6 rows do not read and are left out.");
  expect(await dialog.locator(".is-refused td:last-child").allTextContents()).toEqual([
    "Left out. “31/04/2025” is not a date.",
    "Left out. “ten” is not an amount.",
    "Left out. 10 May 2027 is outside this book's year, 1 Apr 2025 to 31 Mar 2026.",
    "Left out. 12.345 has part of a penny. Round it to the penny.",
    "Left out. “9999” is not a choice of account here.",
    "Left out. The amount is nil.",
  ]);
  await expect(dialog.locator('[data-pasted-row="2"]')).toContainText("Bell");
  await dialog.getByRole("button", { name: "Add 1 line", exact: true }).click();
  await expect.poll(() => lineCount(page)).toBe(before + 1);
  expect((await lastLines(page, 1))[0]).toMatchObject({ detailComment: "Acme", amount: 10 });
});

test("on a phone the reason a row is left out shows whole, and stays in view as the rows scroll", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales", { width: 320 });
  await page.locator("[data-open-add]").click();
  await paste(page, addBox(page, "date"), "16/04/2025\t9999\t\tFinch\t\t60\n17/04/2025\tsales-product-a\tINV-9\tGray and Sons\t\t70");
  const rows = preview(page).getByRole("region", { name: "The pasted rows" });
  const reason = rows.getByText("Left out. “9999” is not a choice of account here.");
  for (const scrolled of [0, 200]) {
    await rows.evaluate((box, left) => (box.scrollLeft = left), scrolled);
    const [box, words] = [await rows.boundingBox(), await reason.boundingBox()];
    expect(words.x, `scrolled ${scrolled}`).toBeGreaterThanOrEqual(box.x);
    expect(words.x + words.width, `scrolled ${scrolled}`).toBeLessThanOrEqual(box.x + box.width);
  }
});

test("an account typed as its number is the account of that number", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  const before = await lineCount(page);
  await paste(page, addBox(page, "date"), "13/04/2025\t4001\t\tAcme\t\t10\n14/04/2025\tsales-product-b\t\tBell\t\t20");
  await expect(preview(page).locator(".is-refused")).toHaveCount(0);
  await preview(page).getByRole("button", { name: "Add 2 lines", exact: true }).click();
  await expect.poll(() => lineCount(page)).toBe(before + 2);
  expect((await lastLines(page, 2)).map((line) => line.accountMainID)).toEqual(["sales-product-b", "sales-product-b"]);
});

test("rows that all fail offer no Add, and Escape goes back to the add row with nothing changed", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  const before = await lineCount(page);
  await paste(page, addBox(page, "date"), "rubbish\tmore\nrubbish\tmore");
  await expect(preview(page).locator("[data-paste-add]")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(preview(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(preview(page)).toHaveCount(0);
  await expect(addBox(page, "date")).toBeFocused();
  expect(await lineCount(page)).toBe(before);
});

test("one cell of words goes into the box, with no preview", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  expect(await paste(page, addBox(page, "detail"), "Acme Ltd")).toBe(true);
  await expect(preview(page)).toHaveCount(0);
});

test("a VAT-registered book's rows take the VAT code as a rate and work out the figure left out", async ({ page }) => {
  await openEntries(page, "ltd", "ltd-scenario-full", "sales");
  const before = await lineCount(page);
  await paste(
    page,
    addBox(page, "date"),
    "Date\tName\tVAT rate\tNet\tVAT\tGross\n13/4/25\tAcme\t20%\t100\t\t\n13/4/25\tBell\t0%\t\t\t50\n13/4/25\tCrane\t20%\t100\t20\t130",
  );
  await expect(preview(page).locator('[data-pasted-row="2"]')).toContainText("£120.00");
  await expect(preview(page).locator(".is-refused")).toHaveText("Left out. The net and the VAT do not add up to the gross.");
  await preview(page).getByRole("button", { name: "Add 2 lines" }).click();
  await expect.poll(() => lineCount(page)).toBe(before + 2);
  expect(await lastLines(page, 2)).toMatchObject([
    { detailComment: "Acme", taxCode: "S", amount: 120 },
    { detailComment: "Bell", taxCode: "Z", amount: 50 },
  ]);
});

test("bank rows take a direction and a code by name, and a payroll row its employee", async ({ page }) => {
  await openEntries(page, "ltd", "ltd-scenario-full", "bank");
  const before = await lineCount(page);
  await paste(page, addBox(page, "date", "bank"), "13/4/25\tcurrent-account\tPayment\tBank charges paid\tB-1\tCard fee\t4.20");
  await preview(page).getByRole("button", { name: "Add 1 line", exact: true }).click();
  await expect.poll(() => lineCount(page)).toBe(before + 1);
  expect((await lastLines(page, 1))[0]).toMatchObject({ "debitCreditCode": "C", "diya-gl:bankCode": "B", "amount": 4.2 });

  await page.locator('[data-journal-switch="payroll"]').click();
  await paste(page, addBox(page, "date", "payroll"), "Date\tEmployee\tGross pay\n30/4/25\t\t1000\n30/4/25\tNobody\t1000");
  expect(await preview(page).locator(".is-refused td:last-child").allTextContents()).toEqual([
    "Left out. There is no employee.",
    "Left out. “Nobody” is not a choice of employee here.",
  ]);
  await page.keyboard.press("Escape");
  await paste(page, addBox(page, "date", "payroll"), "Date\tEmployee\tGross pay\tIncome tax\n30/4/25\tBob Williams\t1000\t120.50");
  await preview(page).getByRole("button", { name: "Add 1 line", exact: true }).click();
  await expect.poll(() => lineCount(page)).toBe(before + 2);
  expect((await lastLines(page, 1))[0]).toMatchObject({
    "detailComment": "Bob Williams",
    "diya-gl:grossPay": 1000,
    "diya-gl:incomeTax": 120.5,
    "diya-gl:employerNI": 0,
  });
});

test("a row dated in a closed period is left out", async ({ page }) => {
  await openEntries(page, "bst", "bst-scenario-basic", "sales");
  await page.evaluate(async () => {
    const engine = await import("./engine/diya-gl-engine.js");
    const { book, lines } = window.DiyaGlPage.currentBook();
    const close = { periodStart: "2025-04-01", periodEnd: "2025-04-30", closedDate: "2025-05-15", reason: "April is final" };
    await window.DiyaGlPage.helpers.commitBook(engine.closePeriod(book, lines, close), "close April");
  });
  await paste(page, addBox(page, "date"), "13/4/25\tsales-product-a\t\tAcme\t\t10\n13/5/25\tsales-product-a\t\tBell\t\t20");
  await expect(preview(page).locator(".is-refused")).toHaveText("Left out. 13 Apr 2025 is in a closed period.");
  await expect(preview(page).getByRole("button", { name: "Add 1 line", exact: true })).toBeVisible();
});

for (const colorScheme of ["light", "dark"]) {
  test(`the preview passes axe at 1440, 390 and 320 wide in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 390, 320]) {
      await openEntries(page, "ltd", "ltd-scenario-full", "sales", { width });
      if (width < 900) await page.locator("[data-open-add]").click();
      await paste(page, addBox(page, "date"), "Date\tName\tNet\n13/4/25\tAcme\t100\n31/4/25\tBell\t50");
      await expect(preview(page)).toBeVisible();
      await expectAxeClean(page, `${width}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
