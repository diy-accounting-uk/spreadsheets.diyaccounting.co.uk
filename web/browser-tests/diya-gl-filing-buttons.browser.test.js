// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-filing-buttons.browser.test.js
//
// The File button at the top and the bottom of each view that shows a return. Submit says which
// filings it takes in /diya-gl-filings.json; with no answer the page offers a VAT return alone. The
// accounts and the Company Tax Return go as the book with no figures, and a book too long for the
// link goes by its id.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import zlib from "node:zlib";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { allowSubmit, submitAnswers, submitTakes } from "./submit-answer.js";
import { signInToSubmit } from "./submit-session.js";
import { captureOpenedWindows, openView, openedBy, readSaveLink } from "./diya-gl-views.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { writeBookJson } from "../../app/lib/diya-gl-engine.js";

const SUBMIT = "https://submit.test.invalid";
const FILE = `${SUBMIT}/diya-gl-filings.json`;
const ALL = ["vat", "micro-entity-accounts", "ct600", "itsa-quarterly", "itsa-annual"];
const ON_PROD = ["vat", "micro-entity-accounts", "ct600"];
const PREVIEW_ONLY = "DIY Accounting Submit files this kind of return on its preview site only, so there is no button here.";
const NO_ANSWER =
  "DIY Accounting Submit did not say whether it takes this filing now, so there is no button here. Reload this page later, or see what Submit files now (opens in a new tab).";
const SAMPLE = "This is a sample, so it cannot be filed.";

const BOOKS = {
  ltd: ["examples/brickwork-pro/ltd-vat", "ltd-brickwork-pro-vat"],
  se: ["examples/brickwork-pro/se-vat", "se-brickwork-pro-vat"],
  bst: ["examples/precision-code-ltd/bst", "bst-scenario-basic"],
  taxi: ["examples/basic-taxi-driver/taxi", "taxi-scenario-basic"],
};
const ACCOUNTS = "File these accounts (opens in a new tab)";
const COMPANY_TAX = "File this Company Tax Return (opens in a new tab)";
const VAT = "File this VAT return";
const QUARTERLY = "File an Income Tax quarterly update";
const ANNUAL = "File the Income Tax annual submission";
// Each view that shows a return, with its buttons.
const VIEWS = [
  ["ltd", "vat-returns", [VAT]],
  ["ltd", "accounts", [ACCOUNTS]],
  ["ltd", "corporation-tax", [COMPANY_TAX]],
  ["ltd", "ct600", [COMPANY_TAX]],
  ["se", "vat", [VAT]],
  ["se", "income-tax", [QUARTERLY, ANNUAL]],
  ["se", "quarterly", [QUARTERLY]],
  ["bst", "income-tax", [QUARTERLY, ANNUAL]],
  ["taxi", "tax-computation", [QUARTERLY, ANNUAL]],
  ["taxi", "quarterly", [QUARTERLY]],
];

// A second visit would take the page from the service worker, past the policy that the test sets.
test.use({ serviceWorkers: "block" });

let site;
let submit;
test.beforeAll(async () => {
  site = await startStaticServer(
    path.join(process.cwd(), "web/diya-gl.co.uk/public"),
    path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"),
  );
  submit = await startEmbeddedServer();
});
test.afterAll(async () => {
  await Promise.all([site.close(), submit.close()]);
});
test.beforeEach(async ({ page }) => {
  await captureOpenedWindows(page);
  await page.addInitScript((origin) => {
    localStorage.setItem("consent.analytics", "declined");
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
  }, SUBMIT);
  await allowSubmit(page, site.baseUrl, SUBMIT);
});

const answersWith = (page, body, status) => submitAnswers(page, SUBMIT, body, status);
const takes = (page, kinds) => submitTakes(page, SUBMIT, kinds);

function ownFile(product, change = (one) => one) {
  const { book, lines } = change(loadDiyaGlData(path.join(process.cwd(), BOOKS[product][0])));
  return { name: "own-book.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines)) };
}

async function openOwnBook(page, product, file = ownFile(product), base = site.baseUrl) {
  await page.goto(`${base}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.locator("#file-picker").setInputFiles(file);
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

const buttons = (page, name) => page.locator("#view-root .form-file-action").getByRole(name === VAT ? "link" : "button", { name });
const sent = (url) => JSON.parse(Buffer.from(new URL(url).hash.slice("#books=".length), "base64url").toString("utf8"));
const inflated = (data) => JSON.parse(zlib.inflateRawSync(Buffer.from(data, "base64url")).toString("utf8"));

for (const product of Object.keys(BOOKS)) {
  test(`${product}: each view that shows a return has its button at the top and at the bottom`, async ({ page }) => {
    await takes(page, ALL);
    await openOwnBook(page, product);
    for (const [, view, names] of VIEWS.filter(([of]) => of === product)) {
      await openView(page, view);
      for (const name of names) {
        const shown = buttons(page, name);
        await expect(shown.first(), `${name} in ${view}`).toBeVisible({ timeout: 30_000 });
        const parts = page.locator(name === VAT ? "#view-root .form-render" : "#view-root");
        for (const part of await parts.all()) {
          const [top, bottom] = await part.evaluate((root) => {
            const slots = [...root.querySelectorAll(".form-file-action")].map((slot) => slot.getBoundingClientRect());
            const rows = [...root.querySelectorAll(".form-row, tbody tr")].map((row) => row.getBoundingClientRect());
            return [slots[0].bottom <= rows[0].top + 1, slots.at(-1).top >= rows.at(-1).bottom - 1];
          });
          expect([top, bottom], `${name} in ${view}`).toEqual([true, true]);
        }
        const above = await shown.last().evaluate((button) => {
          const part = button.closest(".view-filing")?.previousElementSibling;
          return part ? button.getBoundingClientRect().top - part.getBoundingClientRect().bottom : null;
        });
        if (name !== VAT) expect(above, `space above the last ${name} in ${view}`).toBeGreaterThanOrEqual(16);
        const count = await parts.count();
        await expect(shown, `${name} in ${view}`).toHaveCount(2 * count);
      }
    }
  });
}

for (const [view, name, kind, form] of [
  ["accounts", ACCOUNTS, "micro-entity-accounts", "/companies-house/fileMicroEntityAccounts.html"],
  ["corporation-tax", COMPANY_TAX, "ct600", "/companies-house/fileCompanyTaxReturn.html"],
  ["ct600", COMPANY_TAX, "ct600", "/companies-house/fileCompanyTaxReturn.html"],
]) {
  test(`the ${view} view opens Submit's form with the book, its period and no figures`, async ({ page }) => {
    await takes(page, ON_PROD);
    await openOwnBook(page, "ltd");
    await openView(page, view);
    for (const place of ["first", "last"]) {
      const url = new URL(await openedBy(page, () => buttons(page, name)[place]().click()));
      expect(url.origin + url.pathname).toBe(SUBMIT + form);
      expect(Object.fromEntries(url.searchParams)).toEqual({ utm_source: "diya-gl", utm_medium: `book-${view}`, utm_campaign: "ltd" });
      const { bookDeflated, ...head } = sent(url);
      const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
      expect(head).toEqual({
        kind,
        sourceFileName: "own-book.json",
        packageVersion: expect.any(String),
        period: { periodStart: "2025-04-01", periodEnd: "2026-03-31" },
        bookId,
        product: "ltd",
      });
      const carried = inflated(bookDeflated);
      expect(carried.book.entityInformation.organizationIdentifier).toBe("BrickWork Pro Ltd");
      expect(carried.lines).toHaveLength(await page.evaluate(() => window.DiyaGlPage.currentBook().lines.length));
    }
  });
}

test("the Income Tax button of each sole trader's view opens Submit's form with its figures", async ({ page }) => {
  await takes(page, ALL);
  for (const [product, view] of [
    ["se", "income-tax"],
    ["bst", "income-tax"],
    ["taxi", "tax-computation"],
  ]) {
    await openOwnBook(page, product);
    await openView(page, view);
    await buttons(page, QUARTERLY).first().click();
    const go = page.locator("#submit-handoff-go");
    await expect(go).toBeEnabled({ timeout: 30_000 });
    // The period stands in its box, and nowhere a second time.
    await expect(page.locator("#submit-handoff-period option").first()).toHaveText("6 April to 5 July 2025");
    await expect(page.locator("#submit-handoff-summary")).toBeEmpty();
    const url = new URL(await openedBy(page, () => go.click()));
    expect(url.pathname, product).toBe("/hmrc/itsa/selfEmploymentPeriod.html");
    const link = sent(url);
    expect([link.kind, link.product], product).toEqual(["itsa-quarterly", product]);
    expect(link.figures.periodIncome.turnover, product).toBeGreaterThan(0);
  }
});

test("the quarter after the year end says so beside its button, and its figures wait for the answer", async ({ page }) => {
  await takes(page, ON_PROD);
  await openOwnBook(page, "ltd");
  await openView(page, "vat-returns");
  const message = page.locator("#submit-handoff-message");
  const go = page.locator("#submit-handoff-go");
  const statement =
    "This VAT period runs to 30 June 2026, and this DIYA-GL book ends on 31 March 2026. It holds nothing for 1 April to 30 June 2026.";
  await expect(page.locator(".vat-gap-note")).toHaveText([statement], { timeout: 30_000 });
  await expect(buttons(page, VAT).last()).toHaveAccessibleDescription(statement);
  await expect(buttons(page, VAT).first()).toHaveAccessibleDescription("");
  await buttons(page, VAT).last().click();
  const dialog = page.locator("#submit-handoff");
  await expect(dialog.locator(".vat-gap-question")).toHaveText("Did the business sell or buy anything from 1 April to 30 June 2026?");
  await expect(go).toBeDisabled();
  await expect(page.locator("#submit-handoff-summary")).toBeEmpty();
  await dialog.getByRole("button", { name: "No. Fill the boxes from this book." }).click();
  await expect(go).toBeFocused();
  await expect(go).toHaveAccessibleDescription("You said that the business sold and bought nothing from 1 April to 30 June 2026.");
  expect(sent(new URL(await openedBy(page, () => go.click()))).notCovered).toEqual([
    { from: "2026-04-01", to: "2026-06-30", lines: 0, confirmed: true },
  ]);
  await buttons(page, VAT).first().click();
  await expect(go).toBeEnabled({ timeout: 30_000 });
  await expect(message).toBeEmpty();
  await expect(dialog.locator(".vat-gap")).toHaveCount(0);
});

// A longer book than a form's link takes: the lines do not repeat, so they do not shrink.
const longBook = ({ book, lines }) => ({
  book,
  lines: lines.concat(
    Array.from({ length: 1500 }, (_, n) => ({
      ...lines.find((line) => line.sourceJournalID === "sales"),
      entryNumber: `LONG-${n}`,
      detailComment: `Customer ${((n + 1) * 7919) % 99991} ${((n + 7) * 104729) % 1299709}`,
      amount: (((n + 3) * 7907) % 90000) / 100 + 1,
    })),
  ),
});

test("a book too long for the form's link goes by its id under Submit, where this browser holds it", async ({ page, context }) => {
  await signInToSubmit(context);
  await page.route(`${submit.baseUrl}/diya-gl-filings.json`, (route) => route.fulfill({ json: { formatVersion: 1, kinds: ON_PROD } }));
  await openOwnBook(page, "ltd", ownFile("ltd", longBook), submit.accountingUrl);
  await openView(page, "accounts");
  const url = new URL(await openedBy(page, () => buttons(page, ACCOUNTS).first().click()));
  expect(url.origin).toBe(submit.baseUrl);
  const link = sent(url);
  expect(link).not.toHaveProperty("bookDeflated");
  expect(link).not.toHaveProperty("figures");
  const held = await page.evaluate((id) => window.DiyaGlAutosave.loadBook(id).then((record) => record.lines.length), link.bookId);
  expect(held).toBeGreaterThan(1500);
});

test("on diya-gl.co.uk a book too long for the form's link opens on Submit first, at the same view", async ({ page }) => {
  await takes(page, ON_PROD);
  await openOwnBook(page, "ltd", ownFile("ltd", longBook));
  await openView(page, "ct600");
  const href = await openedBy(page, () => buttons(page, COMPANY_TAX).first().click());
  const { url, carried } = readSaveLink(href);
  expect(url.origin + url.pathname + url.search).toBe(`${SUBMIT}/accounting/ltd.html?view=ct600`);
  expect(carried.book.lines.length).toBeGreaterThan(1500);
  await expect(page.locator("#toast")).toContainText("This book is too long for a link to the form.");
});

test.describe("what Submit answers", () => {
  const offers = async (page, product, views, expected) => {
    await openOwnBook(page, product);
    for (const view of views) {
      await openView(page, view);
      await page.waitForTimeout(300);
      const names = await page
        .locator("#view-root .form-file-action")
        .locator("button:not([data-mark-filed-period-end]), a.btn")
        .allInnerTexts();
      expect([...new Set(names)], view).toEqual(expected[view] || []);
    }
  };
  const LTD_VIEWS = ["vat-returns", "accounts", "corporation-tax", "ct600"];

  for (const [kind, expected] of [
    ["vat", { "vat-returns": [VAT] }],
    ["micro-entity-accounts", { accounts: [ACCOUNTS] }],
    ["ct600", { "corporation-tax": [COMPANY_TAX], "ct600": [COMPANY_TAX] }],
  ]) {
    test(`with ${kind} alone, a company's views offer that and no more`, async ({ page }) => {
      await takes(page, [kind, "a-later-kind"]);
      await offers(page, "ltd", LTD_VIEWS, expected);
    });
  }

  test("with no Income Tax kinds the view says that Submit files them on preview only, once", async ({ page }) => {
    await takes(page, ON_PROD);
    await offers(page, "se", ["income-tax", "quarterly"], {});
    await openView(page, "income-tax");
    await expect(page.locator("#view-root").getByText(PREVIEW_ONLY).filter({ visible: true })).toHaveCount(1);
    await openView(page, "book");
    await expect(page.locator("[data-submit-kind]")).toHaveText(["File with DIY Accounting Submit: VAT return"]);
  });

  for (const [name, answer] of [
    ["no file", (page) => answersWith(page, "not found", 404)],
    ["no connection", (page) => page.route(FILE, (route) => route.abort())],
    ["a file that does not read", (page) => answersWith(page, "<!doctype html><title>Submit</title>")],
    ["a file with no kinds", (page) => answersWith(page, { formatVersion: 1 })],
    ["a later formatVersion", (page) => answersWith(page, { formatVersion: 2, kinds: ALL })],
  ]) {
    test(`${name}: a VAT return alone, and the other views say that Submit did not answer`, async ({ page }) => {
      await answer(page);
      await offers(page, "ltd", LTD_VIEWS, { "vat-returns": [VAT] });
      const words = page.locator("#view-root .form-file-action p").filter({ visible: true });
      await openView(page, "vat-returns");
      await expect(buttons(page, VAT).first()).toBeVisible();
      await expect(words).toHaveCount(0);
      for (const view of ["accounts", "corporation-tax", "ct600"]) {
        await openView(page, view);
        await expect(words, view).toHaveText([NO_ANSWER]);
      }
      await expect(words.getByRole("link")).toHaveAttribute("href", `${SUBMIT}/`);
      await openView(page, "book");
      await expect(page.locator("[data-submit-kind]")).toHaveText(["File with DIY Accounting Submit: VAT return"]);
    });
  }

  test("with no answer an Income Tax view does not say that Submit files it on preview only", async ({ page }) => {
    await answersWith(page, "not found", 404);
    for (const [product, view] of [
      ["se", "income-tax"],
      ["bst", "income-tax"],
      ["taxi", "quarterly"],
    ]) {
      await openOwnBook(page, product);
      await openView(page, view);
      await expect(page.locator("#view-root .form-file-action p").filter({ visible: true }), product).toHaveText([NO_ANSWER]);
    }
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the words for no answer pass axe, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await answersWith(page, "not found", 404);
      await openOwnBook(page, "ltd");
      await openView(page, "accounts");
      await expect(page.locator("#view-root .form-file-action a")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).include("#view-root .view-filing").withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(violations.map((one) => `${one.id}: ${one.nodes[0].html}`)).toEqual([]);
    });
  }

  test("under Submit's own pages the words are the same, and a VAT return is offered", async ({ page, context }) => {
    await signInToSubmit(context);
    await openOwnBook(page, "ltd", ownFile("ltd"), submit.accountingUrl);
    await openView(page, "accounts");
    await expect(page.locator("#view-root .form-file-action p").filter({ visible: true })).toHaveText([NO_ANSWER]);
    await openView(page, "vat-returns");
    await expect(buttons(page, VAT).first()).toBeVisible();
  });

  test("a slow answer brings its buttons to the open view, and is asked for once", async ({ page }) => {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    let asked = 0;
    await page.route(FILE, async (route) => {
      asked += 1;
      await held;
      await route.fulfill({ json: { formatVersion: 1, kinds: ON_PROD }, headers: { "access-control-allow-origin": "*" } });
    });
    await openOwnBook(page, "ltd");
    await openView(page, "accounts");
    const slot = page.locator("#view-root .view-filing").first();
    await expect(slot).toBeHidden();
    const drawn = await page.locator("#view-root .form-render").first().elementHandle();
    release();
    await expect(buttons(page, ACCOUNTS)).toHaveCount(2);
    expect(await drawn.evaluate((form) => form.isConnected)).toBe(true);
    await openView(page, "book");
    await expect(page.locator("[data-submit-kind]")).toHaveCount(3);
    expect(asked).toBe(1);
  });
});

test("Submit's answer leaves the focus on the button that the person is on", async ({ page }) => {
  let answer;
  const answered = new Promise((resolve) => (answer = resolve));
  await page.route(FILE, async (route) => {
    await answered;
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { formatVersion: 1, kinds: ON_PROD } });
  });
  await openOwnBook(page, "ltd");
  await openView(page, "vat-returns");
  const mark = page.getByRole("button", { name: "Mark as filed" }).first();
  await mark.focus();
  answer();
  await expect.poll(() => page.evaluate(() => window.DiyaGlSubmitFilings.heardFromSubmit())).toBe("an answer");
  await expect(mark).toBeFocused();
});

test("a sample says in each view why it cannot be filed, and asks Submit nothing", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => new URL(request.url()).origin === SUBMIT && asked.push(request.url()));
  for (const [product, view] of VIEWS) {
    await page.goto(`${site.baseUrl}/${product}.html?example=${BOOKS[product][1]}&view=${view}`, { waitUntil: "domcontentloaded" });
    const slots = page.locator("#view-root .form-file-action").filter({ visible: true });
    await expect(slots.first(), `${product} ${view}`).toHaveText(SAMPLE, { timeout: 30_000 });
    await expect(page.locator("#view-root .form-file-action").locator("button, a")).toHaveCount(0);
  }
  expect(asked).toEqual([]);
});

for (const colorScheme of ["light", "dark"]) {
  test(`the buttons pass axe and fit at 1440, 390 and 320 wide, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await takes(page, ALL);
    for (const [product, view] of [
      ["ltd", "accounts"],
      ["ltd", "vat-returns"],
      ["se", "income-tax"],
    ]) {
      await openOwnBook(page, product);
      await openView(page, view);
      await expect(page.locator("#view-root .form-file-action .btn-primary").first()).toBeVisible({ timeout: 30_000 });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const { violations } = await new AxeBuilder({ page })
          .include("#view-root")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((one) => `${view} ${width} ${one.id}: ${one.nodes[0].html}`)).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${view} ${width}`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: path.join(process.cwd(), "target/s", `f-${product}-${view}-${colorScheme}-${width}.png`) });
      }
    }
  });
}
