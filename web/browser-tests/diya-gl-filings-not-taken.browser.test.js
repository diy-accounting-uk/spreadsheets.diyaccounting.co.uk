// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-filings-not-taken.browser.test.js
//
// Where Submit's public file names no Income Tax and no property filing, no page of diya-gl.co.uk
// offers one: no address opens a quick entry for it, no field of the new-book form asks about it and
// no view of a book has a button for it. Each search for an offer also runs where Submit names every
// kind, and there it finds them, so that a search that finds nothing means something.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { allowSubmit, submitTakes } from "./submit-answer.js";
import { captureOpenedWindows, openView } from "./diya-gl-views.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { writeBookJson } from "../../app/lib/diya-gl-engine.js";
import { PROPERTY_CHARTS } from "../../app/lib/property-accounts.js";

const SUBMIT = "https://submit.test.invalid";
const TAKEN = ["vat", "micro-entity-accounts", "ct600"];
const NOT_TAKEN = ["itsa-quarterly", "itsa-annual", "uk-property", "foreign-property"];
const QUICK_ENTRIES = ["itsa-quarterly", "uk-property", "foreign-property"];
const PAGES = ["index.html", "se.html", "bst.html", "taxi.html", "ltd.html"];
const BOOKS = {
  se: "examples/brickwork-pro/se-vat",
  bst: "examples/precision-code-ltd/bst",
  taxi: "examples/basic-taxi-driver/taxi",
  ltd: "examples/brickwork-pro/ltd-vat",
};
const OFFER = /Income Tax (quarterly|annual)|property (quarterly )?update|let property/i;

// A second visit would take the page from the service worker, past the policy that the test sets.
test.use({ serviceWorkers: "block" });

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
  await captureOpenedWindows(page);
  await page.addInitScript((origin) => {
    localStorage.setItem("consent.analytics", "declined");
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
  }, SUBMIT);
  await allowSubmit(page, site.baseUrl, SUBMIT);
});

const takes = (page, kinds) => submitTakes(page, SUBMIT, kinds);

// Submit has answered, and the page has drawn what the answer brings.
async function submitHasAnswered(page) {
  await page.evaluate(() => window.DiyaGlSubmitFilings.ask());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => window.DiyaGlSubmitFilings.heardFromSubmit())).toBe("an answer");
}

const address = (kind) => `summary=${kind}&taxYear=2026-27&to=2026-07-05`;

test("no address opens a quick entry for a filing that Submit does not take", async ({ page }) => {
  test.setTimeout(180_000);
  await takes(page, TAKEN);
  for (const name of PAGES) {
    for (const kind of QUICK_ENTRIES) {
      await page.goto(`${site.baseUrl}/${name}?${address(kind)}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#file-picker")).toBeAttached({ timeout: 30_000 });
      await submitHasAnswered(page);
      await expect(page.locator(".summary-entry"), `${name} ${kind}`).toHaveCount(0);
      await expect(page.locator("#new-book-btn"), `${name} ${kind}`).toBeVisible();
      expect(await page.locator("body").innerText(), `${name} ${kind}`).not.toMatch(OFFER);
    }
  }
  await takes(page, [...TAKEN, ...NOT_TAKEN]);
  for (const kind of QUICK_ENTRIES) {
    await page.goto(`${site.baseUrl}/se.html?${address(kind)}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".summary-entry"), kind).toHaveCount(1, { timeout: 30_000 });
  }
});

// The words of the new-book form for each kind of business that a page asks about.
async function newBookForms(page, name) {
  await page.goto(`${site.baseUrl}/${name}`, { waitUntil: "domcontentloaded" });
  await page.locator("#new-book-btn").click();
  const kinds = page.locator('[name="business-kind"]');
  const words = [];
  for (let index = 0; index < Math.max(await kinds.count(), 1); index++) {
    if (await kinds.count()) {
      const kind = await kinds.nth(index).getAttribute("value");
      await kinds.nth(index).check();
      // The form is drawn again once the kind's own files are here.
      await expect(page.locator(`[data-start-product="${kind}"]`)).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
    }
    await expect(page.locator("#new-book-name")).toBeVisible({ timeout: 30_000 });
    await submitHasAnswered(page);
    words.push(await page.locator("#new-book-form").innerText());
  }
  return words;
}

test("no field of the new-book form asks about a filing that Submit does not take", async ({ page }) => {
  test.setTimeout(180_000);
  await takes(page, TAKEN);
  for (const name of PAGES) for (const words of await newBookForms(page, name)) expect(words, name).not.toMatch(OFFER);
  await takes(page, [...TAKEN, ...NOT_TAKEN]);
  expect((await newBookForms(page, "index.html")).filter((words) => OFFER.test(words))).toHaveLength(2);
  for (const name of ["se.html", "bst.html"]) expect((await newBookForms(page, name))[0], name).toMatch(OFFER);
});

// A person's own book, which lets property too where its product can: every kind of filing it could have.
function ownFile(product) {
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), BOOKS[product]));
  if (product === "se" || product === "bst") {
    for (const chart of Object.values(PROPERTY_CHARTS)) {
      for (const [table, accounts] of Object.entries(chart)) Object.assign(book.accounts[table], structuredClone(accounts));
    }
  }
  return { name: "own-book.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines)) };
}

// The kinds that the buttons of a book's views file, over every view.
async function kindsWithButtons(page, product) {
  await page.goto(`${site.baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.locator("#file-picker").setInputFiles(ownFile(product));
  await expect(page.locator(".tab-btn[data-view]").first()).toBeAttached({ timeout: 30_000 });
  await submitHasAnswered(page);
  const views = await page.locator(".tab-btn[data-view]").evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute("data-view")));
  expect(views).toContain("book");
  const kinds = new Set();
  const names = [];
  for (const view of views) {
    await openView(page, view);
    const pressed = page.locator("#view-root [data-file-kind], #view-root [data-submit-kind]");
    for (const kind of await pressed.evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("data-file-kind") || button.getAttribute("data-submit-kind")),
    )) {
      kinds.add(kind);
    }
    names.push(...(await page.locator("#view-root :is(a, button)").allInnerTexts()));
  }
  return { kinds: [...kinds], offers: names.filter((name) => OFFER.test(name)) };
}

for (const product of Object.keys(BOOKS)) {
  test(`${product}: no view of a book has a button for a filing that Submit does not take`, async ({ page }) => {
    test.setTimeout(180_000);
    await takes(page, TAKEN);
    const { kinds, offers } = await kindsWithButtons(page, product);
    expect(kinds.filter((kind) => NOT_TAKEN.includes(kind))).toEqual([]);
    expect(offers).toEqual([]);

    await takes(page, [...TAKEN, ...NOT_TAKEN]);
    const all = await kindsWithButtons(page, product);
    const expected = { se: NOT_TAKEN, bst: NOT_TAKEN, taxi: ["itsa-quarterly", "itsa-annual"], ltd: [] }[product];
    expect(all.kinds.filter((kind) => NOT_TAKEN.includes(kind)).sort()).toEqual([...expected].sort());
    expect(all.offers.length > 0).toBe(expected.length > 0);
  });
}
