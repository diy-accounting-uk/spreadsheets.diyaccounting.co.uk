// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/spreadsheets-download-generate.browser.test.js
// The Generate option on the download page, with the public deadlines and register routes stubbed.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { startStaticServer } from "./serve.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../../app/lib/xlsx-parts.js";

const publicDir = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const deadlinesUrl = "https://submit.diyaccounting.co.uk/api/v1/public/company-deadlines**";
const registerUrl = "https://submit.diyaccounting.co.uk/api/v1/public/company-register**";
const ciDonateLinks = parseTOML(
  fs.readFileSync(path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/donate-links.toml"), "utf8"),
).ci;
const filedAccounts = fs.readFileSync(path.join(process.cwd(), "app/test/fixtures/ixbrl/diya-2025-accounts.xhtml"), "utf8");

const catalogue = `generated = "2026-11-22"

[[products]]
id = "Company"
name = "Company"
description = "Company accounts"

  [[products.periods]]
  date = "2026-03-31"
  label = "31 March 2026"
  short = "Any"
  format = "Excel 2007"
  filename = "GB Accounts Company 2026-03-31 (Any) Excel 2007.zip"

  [[products.periods]]
  date = "2025-03-31"
  label = "31 March 2025"
  short = "Any"
  format = "Excel 2007"
  filename = "GB Accounts Company 2025-03-31 (Any) Excel 2007.zip"
`;

const matchesAnswer = {
  items: [{ companyNumber: "06846849", companyName: "DIY ACCOUNTING LIMITED", companyStatus: "active", companyType: "ltd" }],
};

function deadlinesFor(profile) {
  return {
    companyNumber: profile.companyNumber,
    companyName: profile.companyName,
    companyStatus: "active",
    companyType: "ltd",
    accountsNextPeriodStart: profile.accountsNextPeriodStart,
    accountsNextPeriodEnd: profile.accountsNextPeriodEnd,
    accountsNextDue: "2026-12-31",
    accountsOverdue: false,
  };
}

const profile = {
  companyNumber: "06846849",
  companyName: "DIY ACCOUNTING LIMITED",
  dateOfCreation: "2009-03-13",
  registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "Testtown", postalCode: "TT1 2AB", country: "England" },
  accountsNextPeriodStart: "2025-04-01",
  accountsNextPeriodEnd: "2026-03-31",
  accountsLastPeriodStart: "2024-04-01",
  accountsLastPeriodEnd: "2025-03-31",
  accountsLastType: "micro-entity",
};

const officers = [
  { name: "CARTWRIGHT, Antony Christopher", officerRole: "director", appointedOn: "2009-03-13" },
  { name: "CARTWRIGHT, Samantha Ashley", officerRole: "secretary", appointedOn: "2010-02-01" },
];

const ixbrlAnswer = {
  profile,
  officers,
  filedAccounts: {
    status: "ixbrl",
    madeUpDate: "2025-03-31",
    accountsType: "micro-entity",
    filedOn: "2025-12-01",
    ixbrl: filedAccounts,
  },
};

const pdfAnswer = {
  profile,
  officers,
  filedAccounts: { status: "pdf", madeUpDate: "2025-03-31", accountsType: "micro-entity", filedOn: "2025-12-01" },
};

const newCompanyProfile = {
  companyNumber: "06846849",
  companyName: "DIY ACCOUNTING LIMITED",
  dateOfCreation: "2025-04-01",
  accountsNextPeriodStart: "2025-04-01",
  accountsNextPeriodEnd: "2026-03-31",
};

function json(body, status = 200, headers = {}) {
  return {
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*", ...headers },
    body: JSON.stringify(body),
  };
}

// Loading the engine and the templates and writing the package takes several seconds.
const BUILD_TIMEOUT = 60_000;

let server;

test.beforeAll(async () => {
  server = await startStaticServer(publicDir);
});

test.afterAll(async () => {
  await server.close();
});

// Opens the page, finds the company and chooses the first unfiled period. handleRegister answers the register route.
async function chooseFirstPeriod(page, handleRegister, answerProfile = profile) {
  await page.route(`${server.baseUrl}/catalogue.toml`, (route) =>
    route.fulfill({ status: 200, contentType: "text/plain", body: catalogue }),
  );
  await page.route(deadlinesUrl, (route) => {
    const url = new URL(route.request().url());
    return route.fulfill(url.searchParams.has("q") ? json(matchesAnswer) : json(deadlinesFor(answerProfile)));
  });
  await page.route(registerUrl, handleRegister);
  await page.goto(`${server.baseUrl}/download.html?product=Company`);
  await expect(page.locator("#company-lookup")).toBeVisible();
  await page.locator("#company-query").fill("diy accounting");
  await page.getByRole("button", { name: "Find company" }).click();
  await page.getByRole("button", { name: /06846849/ }).click();
  await page.getByRole("list", { name: "Periods with accounts not yet filed" }).getByRole("button").first().click();
  await expect(page.locator("#company-generate")).toBeVisible();
}

const GENERATE_NAME = "Generate DIY ACCOUNTING LIMITED 31 March 2026 spreadsheets with optional donation";
const GENERATED_DOWNLOAD_NAME = "Download DIY ACCOUNTING LIMITED 31 March 2026";

// Opens the donation choice and takes "Download without donating", which builds the package at once.
async function generate(page) {
  await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
  await page.locator("#company-generate-skip").click();
}

async function cellReader(zip, entries, workbookName, sheetName) {
  const workbook = await JSZip.loadAsync(await zip.file(entries.find((entry) => entry.endsWith(`/${workbookName}`))).async("uint8array"));
  const xml = await workbook.file((await buildSheetMap(workbook)).get(sheetName)).async("string");
  const sharedStrings = await loadSharedStrings(workbook);
  return (cell) => readCellValue(xml, cell, sharedStrings);
}

function markerRequest(page, donation) {
  return page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === "/generate/downloaded.txt" && url.searchParams.get("ye") === "2026-03-31" && url.searchParams.get("d") === donation
    );
  });
}

async function downloadedZip(page, donation = "0") {
  const download = page.waitForEvent("download");
  const marker = markerRequest(page, donation);
  await page.locator("#company-generate-download").click();
  const saved = await download;
  await marker;
  const zip = await JSZip.loadAsync(fs.readFileSync(await saved.path()));
  return { name: saved.suggestedFilename(), entries: Object.keys(zip.files), zip };
}

test.describe("Download page generate option", () => {
  test("a company with filed iXBRL accounts gets a package to download", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    const registerRequests = [];
    await chooseFirstPeriod(page, (route) => {
      registerRequests.push(route.request());
      return route.fulfill(json(ixbrlAnswer));
    });
    await expect(page.locator("#company-generate-prompt")).toContainText("DIY ACCOUNTING LIMITED, year ended 31 March 2026");
    expect(requests.filter((url) => url.includes("/generate/"))).toEqual([]);

    await generate(page);
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    expect(registerRequests).toHaveLength(1);
    expect(registerRequests[0].url()).toBe("https://submit.diyaccounting.co.uk/api/v1/public/company-register?number=06846849");
    expect(requests.some((url) => url.endsWith("/generate/engine/diya-gl-engine.js"))).toBe(true);

    const contents = page.locator("#company-generate-result");
    await expect(contents).toContainText(
      "Opening balance sheet on the OpenAccounts sheet, from the accounts filed for the year ended 31 March 2025.",
    );
    await expect(contents).toContainText("Directors and secretary: 2, in Companysecretary.xlsx.");
    await expect(contents).toContainText("Register of members: left for you. The public Companies House data lists no shareholders.");
    await page.screenshot({ path: "target/browser-test-results/download-generate-ready.png", fullPage: true });
    await expect(page.getByRole("button", { name: GENERATE_NAME, exact: true })).toBeHidden();

    await expect(page.locator("#company-generate-download")).toHaveText(GENERATED_DOWNLOAD_NAME);
    await expect(page.locator("#company-generate-result [data-linked-note]")).toHaveCount(0);
    const note = page.locator("[data-linked-note]");
    await expect(note).toContainText("Unzip the whole package into one folder and open every workbook.");
    await expect(note.locator("a")).toHaveAttribute("href", "articles/linked-workbooks-show-blank-or-wrong-figures.html");
    await expect(note.locator("img")).toHaveAttribute("src", "images/workbook-links-panel.png");
    await expect(page.locator("#company-generate-filename")).toHaveText(
      "DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip",
    );
    const { name, entries, zip } = await downloadedZip(page);
    expect(name).toBe("DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip");
    expect(entries.filter((entry) => entry.endsWith("Financialaccounts.xlsx"))).toHaveLength(1);
    const read = (workbookName, sheetName) => cellReader(zip, entries, workbookName, sheetName);
    const directors = await read("Companysecretary.xlsx", "Directors&Secretary");
    expect(directors("A2")).toBe("Antony Christopher CARTWRIGHT");
    expect(directors("D2")).toBe("Director");
    expect(directors("A3")).toBe("Samantha Ashley CARTWRIGHT");
    expect(directors("D3")).toBe("Company Secretary");
    const opening = await read("Financialaccounts.xlsx", "OpenAccounts");
    expect(opening("E2")).toBe("DIY ACCOUNTING LIMITED");
    expect(opening("E18")).toBe(3353);
    expect(opening("E20")).toBe(3219);
    expect(opening("E34")).toBe(134);
  });

  test("the donation choice offers donate.html's amounts and Payment Links, and builds nothing before a choice", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
    const choice = page.locator("#company-generate-donate");
    await expect(choice).toBeVisible();
    await expect(page.locator("#company-generate-btn")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#company-generate-skip")).toHaveText("Download without donating");
    const upsell = choice.locator(".donate-upsell a");
    await expect(upsell).toHaveText(
      "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list",
    );
    await expect(upsell).toHaveAttribute("href", "https://submit.diyaccounting.co.uk/bundles.html");
    await expect(upsell).toHaveAttribute("target", "_blank");
    await choice.scrollIntoViewIfNeeded();
    await page.locator("#company-generate").screenshot({ path: "target/browser-test-results/download-generate-donate-choice.png" });

    const links = choice.locator(".stripe-donate-link");
    const expected = [
      ["£12", "12", ciDonateLinks.amount12],
      ["£24", "24", ciDonateLinks.amount24],
      ["£45", "45", ciDonateLinks.amount45],
      ["Any amount", "custom", ciDonateLinks.custom],
    ];
    await expect(links).toHaveCount(expected.length);
    for (const [index, [label, amount, url]] of expected.entries()) {
      const link = links.nth(index);
      await expect(link).toHaveText(label);
      await expect(link).toHaveAttribute("href", url);
      await expect(link).not.toHaveAttribute("target", /./);
      await expect(link).toHaveAttribute("data-amount", amount);
    }
    expect(requests.filter((url) => url.includes("/generate/") || url.includes("/api/v1/public/company-register"))).toEqual([]);
    await expect(page.locator("#company-generate-download")).toHaveCount(0);
  });

  test("an amount goes to Stripe in the same tab, and the return builds the package for its named button", async ({ page }) => {
    await page.route("https://buy.stripe.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<p>Stripe</p>" }),
    );
    const registerRequests = [];
    await chooseFirstPeriod(page, (route) => {
      registerRequests.push(route.request());
      return route.fulfill(json(ixbrlAnswer));
    });
    await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
    await page.locator("#company-generate-donate .stripe-donate-link", { hasText: "£24" }).click();
    await page.waitForURL(ciDonateLinks.amount24);
    expect(registerRequests).toHaveLength(0);

    await page.goto(`${server.baseUrl}/download.html?stripe=success`);
    await expect(page.locator("#company-generate-prompt")).toHaveText("Generating DIY ACCOUNTING LIMITED 31 March 2026 spreadsheets");
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    expect(registerRequests).toHaveLength(1);
    await expect(page.locator("#product-select")).toHaveValue("Company");
    await expect(page.locator("#company-generate-download")).toHaveText(GENERATED_DOWNLOAD_NAME);
    await expect(page.locator("#company-generate-donate")).toHaveCount(0);
    const { name } = await downloadedZip(page, "24");
    expect(name).toBe("DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip");

    await page.reload();
    await expect(page.locator("#download-form")).toBeVisible();
    await expect(page.locator("#company-generate-download")).toHaveCount(0);
    expect(registerRequests).toHaveLength(1);
  });

  test("the analytics events of a generated package name the product and never the company", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("consent.analytics", "granted"));
    await page.route("https://buy.stripe.com/**", (route) => route.abort());
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
    await page.evaluate(() =>
      document.querySelector("#company-generate-donate").addEventListener("click", (event) => event.preventDefault()),
    );
    await page.locator('#company-generate-donate .stripe-donate-link[data-amount="24"]').click();
    await page.locator("#company-generate-skip").click();

    const events = await page.evaluate(() => window.dataLayer.filter((entry) => entry[0] === "event").map((entry) => [entry[1], entry[2]]));
    const generated = events.filter(([, params]) => params?.items?.[0]?.item_name === "Company filled in from Companies House");
    expect(generated.map(([name]) => name)).toEqual(["begin_checkout", "add_to_cart"]);
    expect(generated.map(([, params]) => params.items[0].item_id)).toEqual(["Company", "Company"]);
    expect(JSON.stringify(events)).not.toContain("DIY ACCOUNTING LIMITED");
    expect(JSON.stringify(events)).not.toContain("06846849");
  });

  test("back from Stripe without paying shows the donation choice again", async ({ page }) => {
    await page.route("https://buy.stripe.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<p>Stripe</p>" }),
    );
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
    await page.locator("#company-generate-donate .stripe-donate-link", { hasText: "£12" }).click();
    await page.waitForURL(ciDonateLinks.amount12);
    await page.goBack();
    await expect(page.locator("#company-generate-donate")).toBeVisible();
    await expect(page.locator("#company-generate-skip")).toHaveText("Download without donating");
    await expect(page.locator("#company-generate-btn")).toHaveText(GENERATE_NAME);
    await expect(page.locator("#company-generate-download")).toHaveCount(0);
  });

  test("a company whose last accounts are a PDF gets a package with no opening figures and the reason", async ({ page }) => {
    await chooseFirstPeriod(page, (route) => route.fulfill(json(pdfAnswer)));
    await generate(page);
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    const contents = page.locator("#company-generate-result");
    await expect(contents).toContainText("No opening balance sheet. The accounts last filed, for the year ended 31 March 2025, are a PDF");
    await expect(contents).toContainText("Type the opening balances from the filed accounts.");
    await expect(contents).toContainText("Directors and secretary: 2");
    const { entries } = await downloadedZip(page);
    expect(entries.some((entry) => entry.endsWith("Companysecretary.xlsx"))).toBe(true);
  });

  test("a company with no accounts filed gets a package that starts empty", async ({ page }) => {
    await chooseFirstPeriod(
      page,
      (route) => route.fulfill(json({ profile: newCompanyProfile, officers, filedAccounts: { status: "none" } })),
      newCompanyProfile,
    );
    await generate(page);
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    const contents = page.locator("#company-generate-result");
    await expect(contents).toContainText("No opening balance sheet. Companies House holds no accounts figures for this company.");
    await expect(contents).toContainText("The company has filed no accounts, so the book starts empty.");
    await expect(page.locator("#company-generate-download")).toBeVisible();
  });

  test("a period that is not twelve whole months gets no package and the reason", async ({ page }) => {
    const firstPeriod = { ...newCompanyProfile, dateOfCreation: "2025-06-02", accountsNextPeriodStart: "2025-06-02" };
    await chooseFirstPeriod(
      page,
      (route) => route.fulfill(json({ profile: firstPeriod, officers, filedAccounts: { status: "none" } })),
      firstPeriod,
    );
    await generate(page);
    await expect(page.locator("#company-generate-status")).toContainText(
      "No package is built for the period 2 June 2025 to 31 March 2026.",
      { timeout: BUILD_TIMEOUT },
    );
    await expect(page.locator("#company-generate-status")).toContainText("twelve whole months");
    await expect(page.locator("#company-generate-download")).toHaveCount(0);
    await expect(page.locator("#company-generate-book-link")).toHaveAttribute(
      "href",
      "https://submit.diyaccounting.co.uk/accounting/ltd.html?new=1&company=06846849&yearEnd=2026-03-31",
    );
    await expect(page.locator("#company-generate-book-link")).toHaveText("Open a DIYA-GL book for this period on DIY Accounting Submit");
  });

  test("the link to Submit that the lookup adds carries the source of a visitor who accepted on the page they arrived at", async ({
    page,
  }) => {
    await page.context().route(
      (url) => url.origin !== server.baseUrl,
      (route) => route.fulfill({ contentType: "text/html", body: "" }),
    );
    await page.goto(`${server.baseUrl}/index.html?googsrc=ai-uk`);
    await page.getByRole("button", { name: "Accept" }).click();
    const firstPeriod = { ...newCompanyProfile, dateOfCreation: "2025-06-02", accountsNextPeriodStart: "2025-06-02" };
    await chooseFirstPeriod(
      page,
      (route) => route.fulfill(json({ profile: firstPeriod, officers, filedAccounts: { status: "none" } })),
      firstPeriod,
    );
    await generate(page);
    const link = page.locator("#company-generate-book-link");
    await expect(link).toBeVisible({ timeout: BUILD_TIMEOUT });
    const opened = page.waitForRequest("https://submit.diyaccounting.co.uk/accounting/**");
    await link.click();
    expect((await opened).url()).toBe(
      "https://submit.diyaccounting.co.uk/accounting/ltd.html?new=1&company=06846849&yearEnd=2026-03-31&utm_source=google&utm_medium=ai-answer",
    );
  });

  for (const [label, status, headers, message] of [
    ["a 404", 404, {}, "Companies House has no company with that number."],
    ["a 413", 413, {}, "The last filed accounts of this company are too large for this page to read."],
    ["a 429", 429, { "retry-after": "120" }, "Companies House is busy. Try again in a few minutes."],
    ["a 502", 502, {}, "The package builder is not available now."],
  ]) {
    test(`${label} shows a message beside the option and the rest of the page works`, async ({ page }) => {
      await chooseFirstPeriod(page, (route) => route.fulfill(json({ message: "no" }, status, headers)));
      await generate(page);
      await expect(page.locator("#company-generate-status")).toContainText(message);
      await expect(page.locator("#company-generate-download")).toHaveCount(0);
      await expect(page.getByRole("button", { name: GENERATE_NAME, exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: GENERATE_NAME, exact: true })).toBeEnabled();
      await page.locator("#period-select").selectOption("1");
      await expect(page.locator("#download-donate-btn")).toHaveAttribute("href", /2025-03-31/);
    });
  }

  test("a call that fails to connect shows a message and the rest of the page works", async ({ page }) => {
    await chooseFirstPeriod(page, (route) => route.abort());
    await generate(page);
    await expect(page.locator("#company-generate-status")).toContainText("The package builder is not available now.");
    await page.locator("#period-select").selectOption("1");
    await expect(page.locator("#download-donate-btn")).toHaveAttribute("href", /2025-03-31/);
  });
});

test.describe("Download page generate option — GENERATE_SKIP_DONATION", () => {
  test("left false, the package is built only after the donation choice and downloads from its own button", async ({ page }) => {
    let downloads = 0;
    page.on("download", () => (downloads += 1));
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
    await expect(page.locator("#company-generate-donate")).toHaveCount(1);
    await expect(page.locator("#company-generate-download")).toHaveCount(0);
    await page.locator("#company-generate-skip").click();
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    await expect(page.locator("#company-generate-download")).toHaveText(GENERATED_DOWNLOAD_NAME);
    await expect(page.locator("#company-generate-donate")).toHaveCount(0);
    expect(downloads).toBe(0);
    const { name } = await downloadedZip(page);
    expect(name).toBe("DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip");
  });

  test("set true before Generate, the package downloads at once with no donation choice", async ({ page }) => {
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await page.evaluate(() => {
      GENERATE_SKIP_DONATION = true;
    });
    const download = page.waitForEvent("download", { timeout: BUILD_TIMEOUT });
    const marker = markerRequest(page, "0");
    await page.getByRole("button", { name: GENERATE_NAME, exact: true }).click();
    const saved = await download;
    await marker;
    expect(saved.suggestedFilename()).toBe("DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip");
    const zip = await JSZip.loadAsync(fs.readFileSync(await saved.path()));
    expect(Object.keys(zip.files).filter((entry) => entry.endsWith("Financialaccounts.xlsx"))).toHaveLength(1);
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.");
    await expect(page.locator("#company-generate-donate")).toHaveCount(0);
    await expect(page.locator("#company-generate-skip")).toHaveCount(0);
    await expect(page.locator(".stripe-donate-link")).toHaveCount(0);
    await expect(page.locator("[data-linked-note]")).toHaveCount(1);
    await expect(page.locator("[data-linked-note]")).toBeVisible();

    const again = page.waitForEvent("download");
    await page.locator("#company-generate-download").click();
    expect((await again).suggestedFilename()).toBe("DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip");
  });
});

test.describe("Download page generate option — the Generate button and the file name", () => {
  test("the Generate button is hidden during the build and after it, and shows again for another company", async ({ page }) => {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await chooseFirstPeriod(page, async (route) => {
      await held;
      return route.fulfill(json(ixbrlAnswer));
    });
    const generateButton = page.getByRole("button", { name: GENERATE_NAME, exact: true });
    await generateButton.click();
    await page.locator("#company-generate-skip").click();
    await expect(generateButton).toBeHidden();
    release();
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    await expect(generateButton).toBeHidden();
    await page.locator("#period-select").selectOption("1");
    await page.getByRole("list", { name: "Periods with accounts not yet filed" }).getByRole("button").first().click();
    await expect(generateButton).toBeVisible();
  });

  test("the company's name leads the file name, with the characters a file name cannot hold removed", async ({ page }) => {
    const odd = { ...profile, companyName: 'A/B: "C" <D>* LTD?' };
    await chooseFirstPeriod(page, (route) => route.fulfill(json({ ...ixbrlAnswer, profile: odd })));
    await generate(page);
    await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
    await expect(page.locator("#company-generate-filename")).toHaveText(
      "A B C D LTD GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip",
    );
  });

  test("at 390 pixels the Find company button sits under the search box", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    const input = await page.locator("#company-query").boundingBox();
    const find = await page.locator("#company-search-btn").boundingBox();
    expect(find.y).toBeGreaterThanOrEqual(input.y + input.height);
    expect(input.width).toBeGreaterThan(300);
  });
});

test.describe("Download page with a company found — the button names and the Workbook Links note", () => {
  for (const width of [1440, 390]) {
    test(`at ${width} pixels each button names what it downloads, and the note shows once`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => window.localStorage.setItem("consent.analytics", "denied"));
      await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
      const periods = page.getByRole("list", { name: "Periods with accounts not yet filed" }).getByRole("button");
      await expect(periods.first()).toContainText("Populate with Companies House data");
      await expect(page.locator("#company-generate-btn")).toHaveText(GENERATE_NAME);
      await expect(page.locator("#download-donate-btn")).toHaveText("Download for March 2026 with optional donation");
      await expect(page.locator("#download-site-package")).toHaveText("GB Accounts Company 2026-03-31 (Any) Excel 2007.zip");

      await generate(page);
      await expect(page.locator("#company-generate-status")).toHaveText("The package is ready.", { timeout: BUILD_TIMEOUT });
      await expect(page.locator("#company-generate-prompt")).toHaveText(
        "Your DIY ACCOUNTING LIMITED 31 March 2026 spreadsheets, filled in from what Companies House holds.",
      );
      const generated = page.locator("#company-generate-result");
      await expect(generated.locator("#company-generate-download")).toHaveText(GENERATED_DOWNLOAD_NAME);
      await expect(generated.locator("#company-generate-filename")).toHaveText(
        "DIY ACCOUNTING LIMITED GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip",
      );
      const site = page.locator(".download-actions");
      await expect(site.locator("#download-donate-btn")).toHaveText("Download for March 2026 with optional donation");
      await expect(generated.locator("#company-generate-download")).not.toContainText("donation");
      await expect(site.locator("#download-site-package")).toHaveText("GB Accounts Company 2026-03-31 (Any) Excel 2007.zip");

      await expect(page.locator('img[src="images/workbook-links-panel.png"]')).toHaveCount(1);
      const noteBottom = await page.locator("#download-linked-note").evaluate((element) => element.getBoundingClientRect().bottom);
      for (const button of ["#company-generate-download", "#download-donate-btn"]) {
        const top = await page.locator(button).evaluate((element) => element.getBoundingClientRect().top);
        expect(top, button).toBeGreaterThan(noteBottom);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `target/browser-test-results/download-button-names-${width}.png`, fullPage: true });
    });
  }

  test("the site package's button names the year end chosen in the list", async ({ page }) => {
    await chooseFirstPeriod(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await page.locator("#period-select").selectOption("1");
    await expect(page.locator("#download-donate-btn")).toHaveText("Download for March 2025 with optional donation");
    await expect(page.locator("#download-site-package")).toHaveText("GB Accounts Company 2025-03-31 (Any) Excel 2007.zip");
  });
});
