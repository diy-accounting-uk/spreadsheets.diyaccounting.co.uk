// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-flat-rate-workbook.browser.test.js
//
// A Self Employed and a Company package on the VAT Flat Rate Scheme, opened on
// the DIYA-GL pages: the VAT view gives the scheme's boxes, and a percentage
// the page cannot use gives a sentence in place of standard-rate boxes.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import JSZip from "jszip";
import fs from "node:fs";
import path from "node:path";
import { parse as parseTOML } from "smol-toml";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";
import { waitForRenderSettled } from "./render-settled.js";
import { waitForSettledToast } from "./settled-toast.js";
import { buildNewBook } from "../../app/lib/diya-gl-new-book.js";
import { diyaGlToScenario } from "../../app/lib/diya-gl-loader.js";
import { VAT_RETURN_BOXES } from "../../app/lib/derivations/index.js";
import { generateSpreadsheet } from "../../app/lib/generator.js";
import { applyCellWrites } from "../../app/lib/spreadsheet-runner.js";
import * as se from "../../app/products/se.js";
import * as ltd from "../../app/products/ltd.js";

const APP_DIR = path.join(process.cwd(), "app");
const PRODUCTS = {
  se: { module: se, rates: "se-2025-2026.toml", marker: "H4", view: "vat", vatFile: "Vat.xlsx", details: "business-details" },
  ltd: { module: ltd, rates: "ltd-2025.toml", marker: "G4", view: "vat-returns", vatFile: "Vatreturns.xlsx", details: "business-details" },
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

// A package with a sale of 1,200 in July and one of 600 in August, whose
// Sales month tabs hold the markers given.
async function packageWith(product, markers) {
  const { module, rates, marker } = PRODUCTS[product];
  const taxData = parseTOML(fs.readFileSync(path.join(APP_DIR, "data", rates), "utf8"));
  const book = buildNewBook({ product, businessName: "Marlow Joinery", yearEnd: "2026-03-31", vatRegistered: true }, taxData);
  const sale = (number, postingDate, amount) => ({
    entryNumber: `FLAT-${number}`,
    sourceJournalID: "sales",
    postingDate,
    accountMainID: "sales-product-a",
    amount,
    documentType: "invoice",
    documentReference: `INV-${number}`,
    detailComment: "Customer",
    taxCode: "S",
    taxRate: 0.2,
  });
  const writes = module.cellWrites(diyaGlToScenario(book, [sale(1, "2025-07-10", 1200), sale(2, "2025-08-12", 600)], product), 2025);
  for (const [tab, value] of Object.entries(markers)) writes["Sales.xlsx"][tab] = { ...writes["Sales.xlsx"][tab], [marker]: value };
  const templates = path.join(APP_DIR, "templates", product);
  const meta = parseTOML(fs.readFileSync(path.join(templates, "meta.toml"), "utf8"));
  const zip = new JSZip();
  for (const file of meta.template.files.filter((name) => name.endsWith(".xlsx"))) {
    const template = fs.readFileSync(path.join(templates, file));
    const sheets = meta.sheets?.[file.replace(".xlsx", "").toLowerCase()];
    const bytes = sheets && Object.keys(sheets).length > 0 ? await generateSpreadsheet(template, taxData, sheets) : template;
    zip.file(file, writes[file] ? await applyCellWrites(bytes, writes[file]) : bytes);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

async function openPackage(page, product, markers) {
  await page.goto(`${site.baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.DiyaGlPage && window.DiyaGlPage.manifest, null, { timeout: 30_000 });
  const buffer = await packageWith(product, markers);
  await page.locator("#file-picker").setInputFiles({ name: "package.zip", mimeType: "application/zip", buffer });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 60_000 });
}

const figure = async (page, key) => Number((await page.locator(`#view-root [data-r-key*="${key}"]`).textContent()).replace(/[£,]/g, ""));

for (const [product, { view, vatFile, details }] of Object.entries(PRODUCTS)) {
  test(`a ${product} package on the scheme shows the scheme's boxes`, async ({ page }) => {
    await openPackage(page, product, { Apr: 12.5 });
    await openView(page, view);
    expect(await figure(page, `${vatFile}!VATQtr2!G9`)).toBe(225);
    expect(await figure(page, `${vatFile}!VATQtr2!G21`)).toBe(1800);
    await page.locator(`#view-root [data-r-key*="${vatFile}!VATQtr2!G9"] .figure-btn`).click();
    await expect(page.locator("#figure-lines tbody td.num")).toHaveText(["£150.00", "£75.00"]);
    await expect(page.locator("#figure-lines tfoot tr.total td")).toHaveText("£225.00");
  });

  test(`a ${product} package whose percentage changes uses each month's, and its details say so`, async ({ page }) => {
    await openPackage(page, product, { Apr: 11.5, Aug: 12.5 });
    await openView(page, view);
    expect(await figure(page, `${vatFile}!VATQtr2!G9`)).toBe(213);
    await openView(page, details);
    await expect(page.locator("#book-flat-rate-periods")).toHaveText(
      "Your records hold 11.5% from 1 Apr 2025, 12.5% from 1 Aug 2025. A change here applies to the whole year.",
    );
  });

  test(`a ${product} package with an unusable percentage shows a sentence and no box, until one is typed`, async ({ page }) => {
    await openPackage(page, product, { Apr: 0.125 });
    await openView(page, view);
    await expect(page.locator("[data-flat-rate-unstated]")).toContainText(
      "its flat rate percentage is missing or is not one that HMRC sets",
    );
    await expect(page.locator("#view-root .form-amount-box")).toHaveCount(0);
    await waitForRenderSettled(page);
    await waitForSettledToast(page);
    const { violations } = await new AxeBuilder({ page })
      .include("#view-root")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.map((one) => one.id)).toEqual([]);

    // The other way to a VAT return: the dialog says the same, and has nothing to send.
    await openView(page, "book");
    await page.getByRole("button", { name: "File with DIY Accounting Submit: VAT return" }).click();
    const dialog = page.getByRole("dialog", { name: /VAT return/ });
    await expect(dialog).toContainText("its flat rate percentage is missing or is not one that HMRC sets");
    await expect(dialog).not.toContainText("diya-gl:");
    await expect(dialog.getByRole("button")).toHaveText(["Cancel"]);
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await openView(page, details);
    await page.locator("#book-flat-rate-percent").fill("12.5");
    await page.locator("#book-flat-rate-percent").press("Enter");
    await openView(page, view);
    await expect(page.locator("[data-flat-rate-unstated]")).toHaveCount(0);
    await expect(page.locator("#view-root .form-render").first().locator(".form-row-label")).toHaveText(
      VAT_RETURN_BOXES.map((box) => box.label),
    );
    expect(await figure(page, `${vatFile}!VATQtr2!G9`)).toBe(225);
  });
}
