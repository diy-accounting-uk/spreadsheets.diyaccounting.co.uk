// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-vat-boxes.browser.test.js
//
// Every screen that shows the VAT return's boxes gives each box the same
// number, words and figure format: the quick entry, the VAT views of Self
// Employed and Company, and both dialogs that record a filing.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { waitForRenderSettled } from "./render-settled.js";
import { waitForSettledToast } from "./settled-toast.js";
import { openView } from "./diya-gl-views.js";
import { VAT_RETURN_BOXES } from "../../app/lib/derivations/index.js";

const LABELS = VAT_RETURN_BOXES.map((one) => [String(one.box), one.label]);
const PENCE = /^-?£?\d{1,3}(,\d{3})*\.\d{2}$/;
const POUNDS = /^-?£?\d{1,3}(,\d{3})*$/;
const FIGURES = { box1: 3690, box2: 0, box3: 3690, box4: 1190.5, box5: 2499.5, box6: 21092, box7: 6695, box8: 0, box9: 0 };
const FILING = {
  kind: "vat",
  period: { periodStart: "2025-04-01", periodEnd: "2025-06-30" },
  filedDate: "2025-08-01",
  figures: FIGURES,
};

let site;

test.beforeAll(async () => {
  site = await startStaticServer(
    path.join(process.cwd(), "web/diya-gl.co.uk/public"),
    path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
  );
});

test.afterAll(async () => {
  await site.close();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
  await page.route("https://www.googletagmanager.com/**", (route) => route.abort());
});

async function openExample(page, address) {
  await page.goto(`${site.baseUrl}/${address}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

for (const [product, address, view] of [
  ["se", "se.html?example=se-scenario-advanced", "vat"],
  ["ltd", "ltd.html?example=ltd-scenario-full", "vat-returns"],
]) {
  test(`the ${product} VAT view gives every quarter's boxes the return's words and format`, async ({ page }) => {
    await openExample(page, address);
    await openView(page, view);
    const quarters = await page.locator(".form-render").evaluateAll((forms) =>
      forms.map((form) =>
        [...form.querySelectorAll(".form-row")].map((row) => ({
          box: row.querySelector(".box-chip").textContent,
          label: row.querySelector(".form-row-label").textContent,
          amount: row.querySelector(".form-amount-box").textContent,
          height: row.querySelector(".form-amount-box").getBoundingClientRect().height,
        })),
      ),
    );
    expect(quarters).toHaveLength(5);
    for (const rows of quarters) {
      expect(rows.map((row) => [row.box, row.label])).toEqual(LABELS);
      for (const row of rows.slice(0, 5)) expect(row.amount, `box ${row.box}`).toMatch(PENCE);
      for (const row of rows.slice(5, 7)) expect(row.amount, `box ${row.box}`).toMatch(POUNDS);
      for (const row of rows) expect(Math.abs(row.height - rows[0].height), `box ${row.box}'s height`).toBeLessThan(1);
    }
  });
}

test("the quick entry gives the boxes the return's words and format", async ({ page }) => {
  await page.goto(`${site.baseUrl}/se.html?summary=vat&from=2026-04-01&to=2026-06-30`, { waitUntil: "domcontentloaded" });
  await page.locator("#summary-name").fill("Marlow Joinery");
  await page.locator("#summary-business button[type=submit]").click();
  await expect(page.locator("#view-root")).toHaveAttribute("data-summary-boxes", "ready", { timeout: 30_000 });
  const rows = await page
    .locator(".summary-box")
    .evaluateAll((boxes) =>
      boxes.map((box) => [
        box.querySelector(".box-chip").textContent,
        box.querySelector("dt").lastChild.textContent.trim(),
        box.querySelector("dd").textContent,
      ]),
    );
  expect(rows.map(([box, label]) => [box, label])).toEqual(LABELS);
  expect(rows.map(([, , amount]) => amount)).toEqual([..."12345"].map(() => "£0.00").concat([..."6789"].map(() => "£0")));
});

test("a filing link shows the return's boxes in the same words and format", async ({ page }) => {
  const fragment = Buffer.from(JSON.stringify(FILING), "utf8").toString("base64url");
  await openExample(page, `ltd.html?example=ltd-brickwork-pro-vat#filing=${fragment}`);
  const terms = page.locator("#record-filing-summary dt:has(.box-chip)");
  await expect(terms).toHaveCount(9);
  const rows = await terms.evaluateAll((all) =>
    all.map((dt) => [dt.firstChild.textContent, dt.lastChild.textContent.trim(), dt.nextElementSibling.textContent]),
  );
  expect(rows.map(([box, label]) => [box, label])).toEqual(LABELS);
  expect(rows.map(([, , figure]) => figure)).toEqual([
    "£3,690.00",
    "£0.00",
    "£3,690.00",
    "£1,190.50",
    "£2,499.50",
    "£21,092",
    "£6,695",
    "£0",
    "£0",
  ]);
});

for (const colorScheme of ["light", "dark"]) {
  test(`both filing dialogs pass axe and fit at 1440, 390 and 320 wide, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const fragment = Buffer.from(JSON.stringify(FILING), "utf8").toString("base64url");
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const hash of [`#filing=${fragment}`, ""]) {
        await page.goto("about:blank");
        await openExample(page, `ltd.html?example=ltd-brickwork-pro-vat${hash}`);
        if (hash) {
          await expect(page.locator("#record-filing-difference-list li").first()).toBeVisible({ timeout: 30_000 });
        } else {
          await openView(page, "book");
          await page.getByRole("button", { name: "Record a filing made elsewhere" }).click();
          await expect(page.getByLabel(VAT_RETURN_BOXES[7].label)).toBeVisible();
        }
        await waitForRenderSettled(page);
        await waitForSettledToast(page);
        const name = `${hash ? "link" : "form"} at ${width}`;
        const { violations } = await new AxeBuilder({ page })
          .include("#record-filing")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          violations.map((one) => `${one.id}: ${one.nodes[0].html}`),
          name,
        ).toEqual([]);
        const spill = await page.locator("#record-filing > div").evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);
        expect(spill, `${name}: sideways scroll`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `target/vat-boxes/${hash ? "link" : "form"}-${width}-${colorScheme}.png` });
      }
    }
  });
}
