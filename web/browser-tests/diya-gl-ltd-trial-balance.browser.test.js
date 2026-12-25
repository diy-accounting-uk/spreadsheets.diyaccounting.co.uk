// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-ltd-trial-balance.browser.test.js
//
// The Company books page's Trial balance view: the debit and credit totals
// shown equal each other in the year, a month and a VAT quarter; an
// account's lines open in a row under the account, take focus clear of the
// sticky header, close back to the account and add up to its balance; and
// the view stays inside the viewport on a phone, with no axe violation
// at 1440, 390 and 320 wide while the lines are open.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { startStaticServer } from "./serve.js";
import { waitForSettledToast } from "./settled-toast.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const ROOT = process.cwd();
const LTD_FULL_DIR = "examples/precision-code-ltd/full";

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

async function diyaGlZipOf(bookDir) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(ROOT, bookDir, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(ROOT, bookDir, "lines.jsonl")));
  zip.file("report.json", "{}\n");
  return zip.generateAsync({ type: "nodebuffer" });
}

async function dropFile(page, bytes, name) {
  const base64 = bytes.toString("base64");
  await page.evaluate(
    ({ base64, name }) => {
      const binary = atob(base64);
      const array = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) array[i] = binary.charCodeAt(i);
      const file = new File([array], name, { type: "application/zip" });
      const dt = new DataTransfer();
      dt.items.add(file);
      const target = document.querySelector(".empty-state") || document.body;
      target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    },
    { base64, name },
  );
}

async function openTrialBalance(page, viewport = { width: 1440, height: 900 }) {
  await page.setViewportSize(viewport);
  await page.goto(`${baseUrl}/ltd.html`, { waitUntil: "domcontentloaded" });
  await dropFile(page, await diyaGlZipOf(LTD_FULL_DIR), "precision-code-ltd-full.zip");
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  await openView(page, "trial-balance");
  await expect(page.locator("#trial-balance-table")).toBeVisible();
}

const money = (text) => Number(String(text).replace(/[£,\s]/g, "") || 0);

async function totals(page) {
  return {
    debit: money(await page.locator("#trial-balance-total-debit").innerText()),
    credit: money(await page.locator("#trial-balance-total-credit").innerText()),
  };
}

async function rowSums(page) {
  const cells = await page.$$eval("#trial-balance-table tbody tr.trial-balance-account", (rows) =>
    rows.map((row) => [row.children[1].textContent, row.children[2].textContent]),
  );
  const read = (text) => Number(String(text).replace(/[£,\s]/g, "") || 0);
  return { debit: cells.reduce((sum, [d]) => sum + read(d), 0), credit: cells.reduce((sum, [, c]) => sum + read(c), 0) };
}

test.describe("DIYA-GL Ltd page: the Trial balance view", () => {
  test("shows equal debit and credit totals for the year, a month and a VAT quarter", async ({ page }) => {
    test.setTimeout(120_000);
    await openTrialBalance(page);
    const picker = page.locator("#trial-balance-period");
    const options = await picker.locator("option").evaluateAll((nodes) => nodes.map((node) => node.value));
    expect(options[0]).toBe("year");
    expect(options.filter((value) => value.startsWith("month:"))).toHaveLength(12);
    expect(options.filter((value) => value.startsWith("vatQuarter:")).length).toBeGreaterThanOrEqual(12);

    for (const value of ["year", options.find((v) => v.startsWith("month:")), options.find((v) => v.startsWith("vatQuarter:"))]) {
      await picker.selectOption(value);
      await expect(page.locator("#trial-balance-period")).toHaveValue(value);
      const shown = await totals(page);
      expect(shown.debit, `${value} has a debit total`).toBeGreaterThan(0);
      expect(shown.debit, `${value} debits equal credits`).toBe(shown.credit);
      await expect(page.locator("#trial-balance-status")).toHaveText("Debits equal credits.");
      const summed = await rowSums(page);
      // Each row is shown to the penny, so the rows add to the total within a penny a row.
      const rowCount = await page.locator("#trial-balance-table tbody tr.trial-balance-account").count();
      expect(Math.abs(summed.debit - shown.debit), `${value} account rows add to the debit total`).toBeLessThanOrEqual(
        rowCount * 0.005 + 0.001,
      );
      expect(Math.abs(summed.credit - shown.credit), `${value} account rows add to the credit total`).toBeLessThanOrEqual(
        rowCount * 0.005 + 0.001,
      );
    }
  });

  test("opens an account's lines on demand and they add up to its balance", async ({ page }) => {
    test.setTimeout(120_000);
    await openTrialBalance(page);
    await expect(page.locator("#trial-balance-lines")).toHaveCount(0);

    const row = page.locator('#trial-balance-table tbody tr:has([data-trial-balance-account="trade-debtors"])');
    await expect(row).toBeVisible();
    const balance = money(await row.locator("td").nth(0).innerText()) - money(await row.locator("td").nth(1).innerText());
    await row.locator("[data-trial-balance-account]").click();

    const panel = page.locator("#trial-balance-lines");
    await expect(panel).toBeVisible();
    const lines = await panel
      .locator("#trial-balance-lines-table tbody tr")
      .evaluateAll((rows) => rows.map((r) => [r.children[3].textContent, r.children[4].textContent]));
    expect(lines.length).toBeGreaterThan(1);
    const net = lines.reduce((sum, [d, c]) => sum + Number(d.replace(/[£,\s]/g, "") || 0) - Number(c.replace(/[£,\s]/g, "") || 0), 0);
    expect(Math.round(net * 100)).toBe(Math.round(balance * 100));

    await panel.getByRole("button", { name: "Close the lines for Trade Debtors" }).click();
    await expect(page.locator("#trial-balance-lines")).toHaveCount(0);
  });

  test("fits a phone screen with the totals in view", async ({ page }) => {
    test.setTimeout(120_000);
    await openTrialBalance(page, { width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.locator("#trial-balance-total-debit")).toBeAttached();
  });
});

const FULL_TRIAL_BALANCE = "/ltd.html?example=ltd-scenario-full&view=trial-balance";

async function openFromLink(page, viewport) {
  await page.setViewportSize(viewport);
  await page.goto(`${baseUrl}${FULL_TRIAL_BALANCE}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#trial-balance-table")).toBeVisible({ timeout: 30_000 });
}

function accountButton(page, account) {
  return page.locator(`#trial-balance-table [data-trial-balance-account="${account}"]`);
}

async function openLines(page, account) {
  await accountButton(page, account).click();
  await expect(page.locator("#trial-balance-lines")).toBeVisible();
}

// The bottom edge of the sticky topbar and tab strip, whichever is lower.
async function stickyBottom(page) {
  return page.evaluate(() =>
    Math.max(
      ...[".app-topbar", "#sheet-tabs"]
        .map((selector) => document.querySelector(selector))
        .filter((el) => el && el.getBoundingClientRect().height > 0)
        .map((el) => el.getBoundingClientRect().bottom),
    ),
  );
}

test.describe("DIYA-GL Ltd page: an account's lines in the Trial balance", () => {
  test("open in the row directly after the account's row", async ({ page }) => {
    test.setTimeout(120_000);
    await openFromLink(page, { width: 1440, height: 900 });
    const button = accountButton(page, "current-account");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const placement = await page.evaluate(() => {
      const accountRow = document.querySelector('[data-trial-balance-account="current-account"]').closest("tr");
      const next = accountRow.nextElementSibling;
      return {
        nextHoldsLines: Boolean(next && next.querySelector("#trial-balance-lines")),
        linesCount: document.querySelectorAll("#trial-balance-lines").length,
      };
    });
    expect(placement).toEqual({ nextHoldsLines: true, linesCount: 1 });
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`focus the lines heading, in view below the sticky header, at ${viewport.width} wide`, async ({ page }) => {
      test.setTimeout(120_000);
      await openFromLink(page, viewport);
      await openLines(page, "current-account");
      const heading = page.locator("#trial-balance-lines-heading");
      await expect(heading).toBeFocused();
      await expect
        .poll(async () => {
          const box = await heading.boundingBox();
          const top = await stickyBottom(page);
          return box.y >= top && box.y + box.height <= viewport.height;
        })
        .toBe(true);
    });
  }

  test("close on Escape and on the Close button, with focus back on the account", async ({ page }) => {
    test.setTimeout(120_000);
    await openFromLink(page, { width: 1440, height: 900 });
    await openLines(page, "current-account");
    await expect(page.locator("#trial-balance-lines-heading")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#trial-balance-lines")).toHaveCount(0);
    await expect(accountButton(page, "current-account")).toBeFocused();
    await expect(accountButton(page, "current-account")).toHaveAttribute("aria-expanded", "false");

    await openLines(page, "current-account");
    await page.getByRole("button", { name: "Close the lines for Current account" }).click();
    await expect(page.locator("#trial-balance-lines")).toHaveCount(0);
    await expect(accountButton(page, "current-account")).toBeFocused();
  });

  test("say in words where each line comes from, with the day and the month together on a phone", async ({ page }) => {
    test.setTimeout(120_000);
    await openFromLink(page, { width: 320, height: 640 });
    await openLines(page, "computer-equipment-depreciation");
    const rows = page.locator("#trial-balance-lines-table tbody tr");
    await expect(rows.locator("td:nth-child(2)")).toHaveText([/^Line \S+$/, "Fixed assets register"]);
    const linesOfDate = await rows.locator("td:first-child").evaluateAll((cells) =>
      cells.map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      }),
    );
    expect(linesOfDate).toEqual([2, 2]);
  });

  test("end with a total equal to the account's balance", async ({ page }) => {
    test.setTimeout(120_000);
    await openFromLink(page, { width: 1440, height: 900 });
    const row = page.locator("#trial-balance-table tbody tr.trial-balance-account", {
      has: page.locator('[data-trial-balance-account="current-account"]'),
    });
    const balance = money(await row.locator("td").nth(0).innerText()) - money(await row.locator("td").nth(1).innerText());
    expect(balance).not.toBe(0);
    await openLines(page, "current-account");
    const shown = page.locator("#trial-balance-lines-balance td");
    const shownBalance = money(await shown.nth(0).innerText()) - money(await shown.nth(1).innerText());
    expect(Math.round(shownBalance * 100)).toBe(Math.round(balance * 100));
    const lines = await page
      .locator("#trial-balance-lines-table tbody tr")
      .evaluateAll((rows) => rows.map((r) => [r.children[3].textContent, r.children[4].textContent]));
    const net = lines.reduce((sum, [d, c]) => sum + money(d) - money(c), 0);
    expect(Math.round(net * 100)).toBe(Math.round(balance * 100));
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`pass axe at WCAG 2.2 AA with the lines open at ${viewport.width} wide`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await openFromLink(page, viewport);
      await openLines(page, "current-account");
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
      await waitForSettledToast(page);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      if (results.violations.length) {
        await testInfo.attach(`axe-violations-${viewport.width}.json`, {
          body: JSON.stringify(results.violations, null, 2),
          contentType: "application/json",
        });
      }
      expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`)).toEqual([]);
    });
  }

  for (const width of [320, 390]) {
    test(`show every account and both figures at ${width} wide without a sideways scroll`, async ({ page }) => {
      test.setTimeout(120_000);
      await openFromLink(page, { width, height: 800 });
      const table = page.locator("#trial-balance-table");
      const cut = await table.evaluate((element) => {
        const limit = document.documentElement.clientWidth;
        return [...element.querySelectorAll("th, td")].filter((cell) => {
          const box = cell.getBoundingClientRect();
          return box.left < 0 || box.right > limit || cell.scrollWidth > cell.clientWidth + 1;
        }).length;
      });
      expect(cut).toBe(0);
      const row = page.getByRole("row").filter({ has: page.locator('[data-trial-balance-account="trade-creditors"]') });
      await expect(row.getByRole("cell")).toHaveCount(2);
    });

    test(`keep the document from scrolling sideways at ${width} wide with the lines open`, async ({ page }) => {
      test.setTimeout(120_000);
      await openFromLink(page, { width, height: 800 });
      await openLines(page, "current-account");
      const sizes = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.clientWidth);
    });
  }
});
