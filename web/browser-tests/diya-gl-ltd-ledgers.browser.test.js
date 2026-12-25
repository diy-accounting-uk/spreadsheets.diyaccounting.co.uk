// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-ltd-ledgers.browser.test.js
//
// The Limited Company Ledgers view: each debtors and creditors listing is
// set against the trial balance in the listing's own sign, so a listing the
// trial balance agrees with prints its total and nothing more, and one it
// does not agree with prints a row saying by how much the two differ.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { encodeBookFragment } from "../../app/lib/diya-gl-link.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const BOOK_DIR = path.join(process.cwd(), "examples/brickwork-pro/ltd-vat");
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

function ledgerCard(page, title) {
  return page.locator(".panel-card").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function openLedgers(page, url) {
  await page.setViewportSize(DESKTOP_LANDSCAPE);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await openView(page, "ledgers");
  await expect(page.getByRole("heading", { name: "Debtors and creditors", exact: true })).toBeVisible({ timeout: 30_000 });
}

test.describe("DIYA-GL page — Ltd ledgers against the trial balance", () => {
  test("a book whose listings agree with the trial balance shows no per trial balance row", async ({ page }) => {
    await openLedgers(page, `${baseUrl}/ltd.html?example=ltd-brickwork-pro-vat`);

    for (const title of ["Debtors brought forward", "Debtors carried forward", "Creditors brought forward", "Creditors carried forward"]) {
      await expect(ledgerCard(page, title).locator("tfoot tr")).toHaveCount(1);
    }
    await expect(ledgerCard(page, "Creditors carried forward").locator("tfoot")).toContainText("£2,718.00");
    await expect(page.locator("#view-root")).not.toContainText("Per trial balance");
  });

  test("a sale the debtors listing does not carry shows the difference under the carried forward debtors", async ({ page }) => {
    const lines = fs.readFileSync(path.join(BOOK_DIR, "lines.jsonl"), "utf8");
    const sale = {
      entryNumber: "TXN-9001",
      sourceJournalID: "sales",
      postingDate: "2026-03-20",
      accountMainID: "sales-product-a",
      amount: 1200.0,
      documentType: "invoice",
      documentReference: "INV-9001",
      detailComment: "Acme Developments",
      lineItemComment: "Bricklaying work",
      taxCode: "S",
      taxRate: 0.2,
      paymentMethod: "bank-transfer",
    };
    const fragment = encodeBookFragment({
      toml: fs.readFileSync(path.join(BOOK_DIR, "book.toml"), "utf8"),
      lines: lines.trimEnd() + "\n" + JSON.stringify(sale) + "\n",
    }).fragment;

    await openLedgers(page, `${baseUrl}/ltd.html#book=${fragment}`);

    const carriedForward = ledgerCard(page, "Debtors carried forward");
    await expect(carriedForward.locator("tfoot tr")).toHaveCount(2);
    await expect(carriedForward.locator("tfoot")).toContainText("Per trial balance, differs by £1,200.00");
    await expect(ledgerCard(page, "Debtors brought forward").locator("tfoot")).not.toContainText("Per trial balance");
  });
});
