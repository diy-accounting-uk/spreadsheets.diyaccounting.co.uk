// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-ltd-company-book.browser.test.js
//
// The company look-up, the first field of a Company's new book, with the public deadlines and register
// routes of DIY Accounting Submit stubbed: the lookup, the book for the chosen period, each case
// of the register's answer, each failed call, and the link that starts the action.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { accountOfLongCode } from "../../app/lib/account-codes.js";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { signInToSubmit } from "./submit-session.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const deadlinesUrl = "**/api/v1/public/company-deadlines**";
const registerUrl = "**/api/v1/public/company-register**";
const filedAccounts = fs.readFileSync(path.join(process.cwd(), "app/test/fixtures/ixbrl/diya-2025-accounts.xhtml"), "utf8");
const screenshotDir = path.join(process.cwd(), "target/browser-test-results");
fs.mkdirSync(screenshotDir, { recursive: true });

const BUILD_TIMEOUT = 60_000;

const matchesAnswer = {
  items: [{ companyNumber: "06846849", companyName: "DIY ACCOUNTING LIMITED", companyStatus: "active", companyType: "ltd" }],
};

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
  dateOfBirth: "1970-01-01",
};

const officers = [
  { name: "CARTWRIGHT, Antony Christopher", officerRole: "director", appointedOn: "2009-03-13", nationality: "British" },
  { name: "CARTWRIGHT, Samantha Ashley", officerRole: "secretary", appointedOn: "2010-02-01" },
];

const ixbrlAnswer = {
  profile,
  officers,
  filedAccounts: { status: "ixbrl", madeUpDate: "2025-03-31", accountsType: "micro-entity", filedOn: "2025-12-01", ixbrl: filedAccounts },
};

const pdfAnswer = {
  profile,
  officers,
  filedAccounts: { status: "pdf", madeUpDate: "2025-03-31", accountsType: "micro-entity", filedOn: "2025-12-01" },
};

const firstPeriodProfile = {
  companyNumber: "06846849",
  companyName: "DIY ACCOUNTING LIMITED",
  dateOfCreation: "2025-06-02",
  accountsNextPeriodStart: "2025-06-02",
  accountsNextPeriodEnd: "2026-03-31",
};

function deadlinesFor(answerProfile) {
  return {
    companyNumber: answerProfile.companyNumber,
    companyName: answerProfile.companyName,
    companyStatus: "active",
    companyType: "ltd",
    accountsNextPeriodStart: answerProfile.accountsNextPeriodStart,
    accountsNextPeriodEnd: answerProfile.accountsNextPeriodEnd,
    accountsNextDue: "2026-12-31",
    accountsOverdue: true,
  };
}

function json(body, status = 200) {
  return { status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) };
}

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

// Stubs both routes. handleRegister answers the register route; the deadlines route answers the
// search with one match and the number lookup with the unfiled periods of answerProfile.
async function stubRoutes(page, handleRegister, answerProfile = profile) {
  await page.route(deadlinesUrl, (route) => {
    const url = new URL(route.request().url());
    return route.fulfill(url.searchParams.has("q") ? json(matchesAnswer) : json(deadlinesFor(answerProfile)));
  });
  await page.route(registerUrl, handleRegister);
}

async function openCompanyPage(page, search = "", siteUrl = baseUrl) {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(`${siteUrl}/ltd.html${search}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.DiyaGlPage && window.DiyaGlPage.manifest, null, { timeout: 30_000 });
}

// Opens the action, finds the company and chooses its first unfiled period.
async function chooseFirstPeriod(page, siteUrl) {
  await openCompanyPage(page, "", siteUrl);
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#company-book-query").fill("diy accounting");
  await page.getByRole("button", { name: "Find company" }).click();
  await expect(page.getByRole("list", { name: "Matching companies" })).toBeVisible();
  await page.getByRole("button", { name: /06846849/ }).click();
  await page.getByRole("list", { name: "Periods with accounts not yet filed" }).getByRole("button").first().click();
}

test.describe("DIYA-GL Company page — new book from a company", () => {
  test("a company with filed iXBRL accounts opens as a book with its name, period and opening figures", async ({ page }) => {
    const registerRequests = [];
    await stubRoutes(page, (route) => {
      registerRequests.push(route.request().url());
      return route.fulfill(json(ixbrlAnswer));
    });
    await openCompanyPage(page);
    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#company-book-query").fill("diy accounting");
    await page.getByRole("button", { name: "Find company" }).click();
    await page.getByRole("button", { name: /06846849/ }).click();
    const periods = page.getByRole("list", { name: "Periods with accounts not yet filed" });
    await expect(periods).toContainText("1 April 2025 to 31 March 2026, accounts due 31 December 2026");
    await expect(periods).toContainText("Overdue");
    await page.screenshot({ path: path.join(screenshotDir, "company-book-matches.png") });

    await periods.getByRole("button").first().click();
    await expect(page.locator("#app-title")).toContainText("DIY ACCOUNTING LIMITED", { timeout: BUILD_TIMEOUT });
    await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached();
    await expect(page.locator("#view-root")).toContainText("£3,353.00");
    expect(registerRequests).toEqual(["https://submit.diyaccounting.co.uk/api/v1/public/company-register?number=06846849"]);
    await expect(page.locator("#toast")).toContainText("Opened a book for DIY ACCOUNTING LIMITED from Companies House.");
    await expect(page.locator("#toast")).toContainText("the book lists no members");
    await page.screenshot({ path: path.join(screenshotDir, "company-book-opened.png") });

    const held = await page.evaluate(() => {
      const { book, lines } = window.DiyaGlPage.currentBook();
      return { book, lines, source: window.DIYA_GL_SNAPSHOT.source };
    });
    expect(held.source).toMatchObject({ kind: "register", product: "ltd" });
    expect(held.book.documentInfo.periodCoveredStart.toString().slice(0, 10)).toBe("2025-04-01");
    expect(held.book.documentInfo.periodCoveredEnd.toString().slice(0, 10)).toBe("2026-03-31");
    expect(held.book.directors.map((director) => director.name)).toEqual(["Antony Christopher CARTWRIGHT", "Samantha Ashley CARTWRIGHT"]);
    expect(held.lines.length).toBeGreaterThan(0);
    const text = JSON.stringify(held.book);
    expect(text).not.toContain("1970");
    expect(text).not.toContain("British");
    expect(held.book.members ?? []).toEqual([]);
  });

  test("a company whose filed accounts run for fifteen months opens on the tax that they state", async ({ page }) => {
    // Filed for the year from 1 July 2025: the start moves to 1 April, so the first twelve months end in the tax year before.
    const filed = fs
      .readFileSync(path.join(process.cwd(), "app/test/fixtures/ixbrl/builder-small-bank-lines.xhtml"), "utf8")
      .replaceAll(">1 July 2025<", ">1 April 2025<")
      .replaceAll(">2025-07-01<", ">2025-04-01<")
      .replaceAll(">2025-06-30<", ">2025-03-31<")
      .replaceAll(">2024-07-01<", ">2024-04-01<");
    const longProfile = {
      companyNumber: "02706061",
      companyName: "TEST SMALL LIMITED",
      dateOfCreation: "2011-07-31",
      accountsNextPeriodStart: "2026-07-01",
      accountsNextPeriodEnd: "2027-06-30",
      accountsLastPeriodStart: "2025-04-01",
      accountsLastPeriodEnd: "2026-06-30",
    };
    const answer = {
      profile: longProfile,
      officers,
      filedAccounts: { status: "ixbrl", madeUpDate: "2026-06-30", accountsType: "small", filedOn: "2026-12-01", ixbrl: filed },
    };
    const asked = [];
    await stubRoutes(
      page,
      (route) => {
        asked.push(route.request().url());
        return route.fulfill(json(answer));
      },
      longProfile,
    );
    await openCompanyPage(page, "?company=02706061&yearEnd=2027-06-30");
    await expect(page.locator("#app-title")).toContainText("TEST SMALL LIMITED", { timeout: BUILD_TIMEOUT });
    expect(asked).toHaveLength(1);
    const { lines } = await page.evaluate(() => window.DiyaGlPage.currentBook());
    expect(
      lines
        .filter((line) => line.accountMainID === accountOfLongCode("ltd", "corporation-tax-liability"))
        .map((line) => [line.debitCreditCode, line.amount]),
    ).toEqual([["C", 1500]]);
  });

  test("a company whose last accounts are a PDF opens with its officers and no opening figures", async ({ page }) => {
    await stubRoutes(page, (route) => route.fulfill(json(pdfAnswer)));
    await chooseFirstPeriod(page);
    await expect(page.locator("#app-title")).toContainText("DIY ACCOUNTING LIMITED", { timeout: BUILD_TIMEOUT });
    await expect(page.locator("#toast")).toContainText("Type the opening balances from the filed accounts.");
    const held = await page.evaluate(() => window.DiyaGlPage.currentBook());
    expect(held.lines).toEqual([]);
    expect(held.book.directors).toHaveLength(2);
  });

  test("a company with no accounts filed opens with the company and its officers", async ({ page }) => {
    const answer = {
      profile: { ...firstPeriodProfile, dateOfCreation: "2025-04-01", accountsNextPeriodStart: "2025-04-01" },
      officers,
      filedAccounts: { status: "none" },
    };
    await stubRoutes(page, (route) => route.fulfill(json(answer)), answer.profile);
    await chooseFirstPeriod(page);
    await expect(page.locator("#app-title")).toContainText("DIY ACCOUNTING LIMITED", { timeout: BUILD_TIMEOUT });
    await expect(page.locator("#toast")).toContainText("The company has filed no accounts, so the book starts empty.");
    const held = await page.evaluate(() => window.DiyaGlPage.currentBook());
    expect(held.lines).toEqual([]);
    expect(held.book.directors).toHaveLength(2);
  });

  test("under Submit's /accounting/, a period that is not twelve whole months opens, and the package save says why it builds none", async ({
    page,
  }) => {
    const embedded = await startEmbeddedServer();
    await signInToSubmit(page);
    const answer = { profile: firstPeriodProfile, officers, filedAccounts: { status: "none" } };
    const asked = [];
    await stubRoutes(
      page,
      (route) => {
        asked.push(route.request().url());
        return route.fulfill(json(answer));
      },
      firstPeriodProfile,
    );
    await chooseFirstPeriod(page, embedded.accountingUrl);
    await expect(page.locator("#app-title")).toContainText("DIY ACCOUNTING LIMITED", { timeout: BUILD_TIMEOUT });
    const held = await page.evaluate(() => window.DiyaGlPage.currentBook());
    expect(held.book.documentInfo.periodCoveredStart.toString().slice(0, 10)).toBe("2025-06-02");

    await openView(page, "book");
    await page.getByRole("button", { name: "Spreadsheet package (.zip)", exact: true }).click();
    await expect(page.locator("#toast")).toContainText("No package is built for the period 2 June 2025 to 31 March 2026.");
    await expect(page.locator("#toast")).toContainText("Save the book as a diya-gl file instead.");
    expect(asked).toEqual([`${embedded.baseUrl}/api/v1/public/company-register?number=06846849`]);
    await embedded.close();
  });

  for (const [label, status, message] of [
    ["a 404", 404, "Companies House has no company with that number."],
    ["a 413", 413, "The last filed accounts of this company are too large for this page to read."],
    ["a 429", 429, "Companies House is busy. Try again in a few minutes."],
    ["a 502", 502, "The company book is not available now."],
  ]) {
    test(`${label} shows a message beside the action and the rest of the page works`, async ({ page }) => {
      await stubRoutes(page, (route) => route.fulfill(json({ message: "no" }, status)));
      await chooseFirstPeriod(page);
      await expect(page.locator("#company-book-status")).toContainText(message);
      await expect(page.locator("#app-title")).not.toContainText("DIY ACCOUNTING LIMITED");
      await expect(page.getByRole("button", { name: "Find company" })).toBeEnabled();
      await expect(page.locator("#new-book-form")).toBeVisible();
    });
  }

  test("a call that fails to connect shows a message beside the action", async ({ page }) => {
    await stubRoutes(page, (route) => route.abort());
    await chooseFirstPeriod(page);
    await expect(page.locator("#company-book-status")).toContainText("The company book is not available now.");
  });

  test("a failed lookup shows a message beside the action", async ({ page }) => {
    await page.route(deadlinesUrl, (route) => route.fulfill(json({ message: "busy" }, 429)));
    await openCompanyPage(page);
    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#company-book-query").fill("diy accounting");
    await page.getByRole("button", { name: "Find company" }).click();
    await expect(page.locator("#company-book-status")).toContainText("Companies House is busy.");
  });

  test("?company= starts the action for that company and lists its periods", async ({ page }) => {
    await stubRoutes(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await openCompanyPage(page, "?company=06846849");
    await expect(page.locator("#company-book-query")).toHaveValue("06846849");
    await expect(page.getByRole("list", { name: "Periods with accounts not yet filed" })).toContainText("1 April 2025 to 31 March 2026");
    expect(new URL(page.url()).search).toBe("");
  });

  test("?company= with &yearEnd= opens the book for that period", async ({ page }) => {
    await stubRoutes(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await openCompanyPage(page, "?company=06846849&yearEnd=2026-03-31");
    await expect(page.locator("#app-title")).toContainText("DIY ACCOUNTING LIMITED", { timeout: BUILD_TIMEOUT });
    const held = await page.evaluate(() => window.DiyaGlPage.currentBook());
    expect(held.book.documentInfo.periodCoveredEnd.toString().slice(0, 10)).toBe("2026-03-31");
  });

  test("under Submit's /accounting/, the download page's link opens the book for its period and names it in the address", async ({
    page,
  }) => {
    const embedded = await startEmbeddedServer();
    await signInToSubmit(page);
    await stubRoutes(page, (route) => route.fulfill(json(ixbrlAnswer)));
    await openCompanyPage(page, "?new=1&company=06846849&yearEnd=2026-03-31", embedded.accountingUrl);
    await expect(page.locator("#app-title")).toContainText("DIY ACCOUNTING LIMITED", { timeout: BUILD_TIMEOUT });
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    expect(page.url()).toBe(`${embedded.accountingUrl}/ltd.html?open=${bookId}&view=year&month=2025-04`);
    await embedded.close();
  });
});

test.describe("DIYA-GL Company page — one way in for a company", () => {
  test("the look-up is the first field, takes the focus, and no second route to Companies House is offered", async ({ page }) => {
    await openCompanyPage(page);
    await page.getByRole("button", { name: "Start a new book" }).click();
    const query = page.getByRole("textbox", { name: "Company name or number" });
    await expect(query).toBeFocused();
    const boxes = await page.locator('.start-new input:not([type="radio"])').evaluateAll((inputs) => inputs.map((input) => input.id));
    expect(boxes).toEqual(["company-book-query", "new-book-name", "new-book-year-end", "new-book-vat"]);
    await expect(page.getByRole("button", { name: "New book from a company" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Companies House/ })).toHaveCount(0);
  });

  test("a year end inside a month says that the package runs in whole months, and offers the month end", async ({ page }) => {
    await openCompanyPage(page);
    await page.getByRole("button", { name: "Start a new book" }).click();
    const yearEnd = page.locator("#new-book-year-end");
    const advice = page.locator("#new-book-year-end-advice");
    await yearEnd.fill("2026-04-05");
    await expect(advice).toContainText("The Limited Company package runs in whole months. A year that ends on 5 Apr 2026 does not fit it.");
    await expect(yearEnd).toHaveAccessibleDescription(/runs in whole months/);
    await advice.getByRole("button", { name: "Use 30 Apr 2026" }).click();
    await expect(yearEnd).toHaveValue("2026-04-30");
    await expect(yearEnd).toBeFocused();
    await expect(advice).toBeEmpty();

    await yearEnd.fill("2028-02-28");
    await expect(advice.getByRole("button", { name: "Use 29 Feb 2028" })).toBeVisible();
    await yearEnd.fill("2028-02-29");
    await expect(advice).toBeEmpty();

    await page.locator("#new-book-name").fill("Alder Joinery Ltd");
    await yearEnd.fill("2026-04-30");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator("#app-title")).toContainText("Alder Joinery Ltd", { timeout: 30_000 });
    expect(await page.evaluate(() => window.DIYA_GL_SNAPSHOT.checks.filter((check) => check.result !== "pass"))).toEqual([]);
  });

  test("a sole trader's form has no look-up and takes any year end", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto(`${baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start a new book" }).click();
    await expect(page.locator("#new-book-form")).toBeVisible();
    await expect(page.locator("#company-book-query")).toHaveCount(0);
    await page.locator("#new-book-year-end").fill("2026-04-05");
    await expect(page.locator(".new-book-advice")).toHaveCount(0);
  });
});
