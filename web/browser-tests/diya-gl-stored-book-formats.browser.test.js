// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-stored-book-formats.browser.test.js
//
// A book that this browser kept in an earlier format, which names its accounts by number, opens in
// the quick entry with its figures in the boxes; saving it again changes nothing; and what the
// browser noted of the book's other copies still names the same content.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { allowSubmit, submitTakes } from "./submit-answer.js";
import { captureOpenedWindows } from "./diya-gl-views.js";
import { ACCOUNT_CODES, chartOfBook } from "../../app/lib/account-codes.js";
import { withAccountsRenamed } from "../../app/lib/diya-gl-v5.js";

const SUBMIT = "https://submit.test.invalid";
const VAT = "summary=vat&from=2026-04-01&to=2026-06-30";
const INCOME_TAX = "summary=itsa-quarterly&taxYear=2026-27&to=2026-07-05";
const PROPERTY = "summary=uk-property&taxYear=2026-27&to=2026-07-05";
const VAT_FIGURES = { "#summary-uk-sales-net": "5000.00", "#summary-uk-sales-vat": "1000.00" };
const TOTALS = { "#summary-income-0": "1000.00", "#summary-expenses-0": "100.00" };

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
  await submitTakes(page, SUBMIT, ["vat", "itsa-quarterly", "uk-property"]);
});

const open = (page, product, query) => page.goto(`${site.baseUrl}/${product}.html?${query}`, { waitUntil: "domcontentloaded" });

async function saveBook(page) {
  await page.getByRole("button", { name: "Save the book" }).click();
  await expect(page.locator("#summary-heading")).toHaveText("Saved in this browser", { timeout: 30_000 });
}

async function keepBook(page, product, query, figures) {
  await open(page, product, query);
  await page.locator("#summary-name").fill("Priya Shah");
  await page.getByRole("button", { name: "Continue to the figures" }).click();
  for (const [box, amount] of Object.entries(figures)) await page.locator(box).fill(amount);
  await saveBook(page);
}

// The one record of the store, as it is kept.
const storedRecord = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("diya-books-autosave");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const all = request.result.transaction("books").objectStore("books").getAll();
          all.onsuccess = () => {
            request.result.close();
            if (all.result.length === 1) resolve(all.result[0]);
            else reject(new Error(`${all.result.length} records`));
          };
        };
      }),
  );

const putRecord = (page, record) =>
  page.evaluate(
    (kept) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("diya-books-autosave");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const writing = request.result.transaction("books", "readwrite");
          writing.objectStore("books").put(kept);
          writing.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    record,
  );

function inEarlierFormat(record, format) {
  const numbers = new Map(ACCOUNT_CODES[chartOfBook(record.book)].map(({ longCode, account }) => [longCode, account]));
  const { book, lines } = withAccountsRenamed(record.book, record.lines, (id) => numbers.get(id) ?? id);
  return { ...record, book: { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": format } }, lines };
}

async function reopen(page, product, query) {
  await open(page, product, query);
  await page.getByRole("button", { name: "Add to \u2018Priya Shah\u2019" }).click();
}

const CASES = [
  { name: "VAT, se", product: "se", query: VAT, figures: VAT_FIGURES },
  { name: "VAT, ltd", product: "ltd", query: VAT, figures: VAT_FIGURES },
  { name: "Income Tax, se", product: "se", query: INCOME_TAX, figures: TOTALS },
  { name: "Income Tax, bst", product: "bst", query: INCOME_TAX, figures: TOTALS },
  { name: "Income Tax, taxi", product: "taxi", query: INCOME_TAX, figures: TOTALS },
  {
    name: "Income Tax, a Basic Sole Trader book on the taxi chart",
    product: "taxi",
    query: INCOME_TAX,
    figures: TOTALS,
    declares: "BasicSoleTrader",
  },
  { name: "UK property, se", product: "se", query: PROPERTY, figures: null },
];

for (const { name, product, query, figures, declares } of CASES) {
  for (const format of ["diya-gl/3", "diya-gl/4"]) {
    test(`${name}: a book kept as ${format} shows its figures, and saving it again changes nothing`, async ({ page }) => {
      let typed = figures;
      if (!typed) {
        await open(page, product, query);
        await page.locator("#summary-name").fill("Priya Shah");
        await page.getByRole("button", { name: "Continue to the figures" }).click();
        const box = page.locator('#view-root input[inputmode="decimal"]').first();
        await box.waitFor();
        typed = { [`#${await box.getAttribute("id")}`]: "900.00" };
      }
      await keepBook(page, product, query, typed);
      const saved = await storedRecord(page);
      if (declares) saved.book.entityInformation["diya-gl:product"] = declares;
      const older = inEarlierFormat(saved, format);
      expect(older.lines.every((line) => /^\d+$/.test(line.accountMainID))).toBe(true);
      await putRecord(page, older);

      await reopen(page, product, query);
      for (const [box, amount] of Object.entries(typed)) await expect(page.locator(box)).toHaveValue(amount, { timeout: 30_000 });
      await expect(page.locator(".summary-held-lines")).toHaveCount(0);
      await saveBook(page);
      const again = await storedRecord(page);
      expect(again.lines).toEqual(saved.lines);
      expect(again.book.accounts).toEqual(saved.book.accounts);
      expect(again.bookId).toBe(saved.bookId);
    });
  }
}

test("a note of the account's copy and of a download follows the book into the format of today", async ({ page }) => {
  await keepBook(page, "se", VAT, VAT_FIGURES);
  const older = inEarlierFormat(await storedRecord(page), "diya-gl/4");
  await putRecord(page, older);
  const answer = await page.evaluate(async (kept) => {
    const store = window.DiyaGlAutosave;
    await store.noteInAccount(kept.bookId, kept, { version: 3, savedAt: "2026-12-01T00:00:00.000Z" });
    await store.noteDownload(kept.bookId, kept, "json");
    const read = await store.loadBook(kept.bookId);
    await store.loadBook(kept.bookId);
    const { account, download } = store.noteOf(kept.bookId);
    const changed = { ...read, lines: read.lines.map((line) => ({ ...line, amount: 1 })) };
    return {
      fingerprint: await store.fingerprintOf(read),
      account,
      download: download.fingerprint,
      sameIsUnsaved: await store.hasUnsavedChanges(kept.bookId, read, changed),
      changeIsUnsaved: await store.hasUnsavedChanges(kept.bookId, changed, read),
    };
  }, older);
  expect(answer.account).toEqual({ fingerprint: answer.fingerprint, version: 3, savedAt: "2026-12-01T00:00:00.000Z" });
  expect(answer.download).toBe(answer.fingerprint);
  expect(answer.sameIsUnsaved).toBe(false);
  expect(answer.changeIsUnsaved).toBe(true);
});

test("one book kept in two formats under two ids becomes one book when it moves", async ({ page }) => {
  await keepBook(page, "se", VAT, VAT_FIGURES);
  const saved = await storedRecord(page);
  const accountId = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";
  await putRecord(page, { ...inEarlierFormat(saved, "diya-gl/4"), bookId: accountId });
  expect(await page.evaluate(([from, to]) => window.DiyaGlAutosave.moveBook(from, to), [saved.bookId, accountId])).toBe(true);
  expect((await storedRecord(page)).bookId).toBe(accountId);

  const other = inEarlierFormat(saved, "diya-gl/4");
  other.lines[0].amount = 12;
  await putRecord(page, other);
  await page.evaluate(([from, to]) => window.DiyaGlAutosave.moveBook(from, to), [saved.bookId, accountId]);
  expect(await page.evaluate(async () => (await window.DiyaGlAutosave.listBooks()).length)).toBe(2);
});

test("a book that cannot be converted is refused with the reason, and stays as it is", async ({ page }) => {
  await keepBook(page, "se", VAT, VAT_FIGURES);
  const later = await storedRecord(page);
  later.book.documentInfo["diya-gl:formatVersion"] = "diya-gl/99";
  await putRecord(page, later);
  await reopen(page, "se", VAT);
  await expect(page.locator("#summary-business-error")).toHaveText(/^This page could not convert the book from its earlier format: \S/);
  await expect(page.locator("#summary-figures")).toHaveCount(0);
  expect(await storedRecord(page)).toEqual(later);
});

test("a tab of an earlier page lets go of the store, and the book it kept opens", async ({ page, context }) => {
  await keepBook(page, "se", VAT, VAT_FIGURES);
  const older = inEarlierFormat(await storedRecord(page), "diya-gl/4");
  await page.goto("about:blank");
  const earlier = await context.newPage();
  const address = `${site.baseUrl}/earlier-tab`;
  await earlier.route(address, (route) => route.fulfill({ contentType: "text/html", body: "<title>An earlier page</title>" }));
  await earlier.goto(address);
  await earlier.evaluate(async (record) => {
    await new Promise((resolve, reject) => {
      const gone = indexedDB.deleteDatabase("diya-books-autosave");
      gone.onsuccess = resolve;
      gone.onerror = gone.onblocked = () => reject(new Error("the store is still open"));
    });
    await new Promise((resolve) => {
      const request = indexedDB.open("diya-books-autosave", 2);
      request.onupgradeneeded = () => request.result.createObjectStore("books", { keyPath: "bookId" }).put(record);
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve();
      };
    });
  }, older);

  await reopen(page, "se", VAT);
  for (const [box, amount] of Object.entries(VAT_FIGURES)) await expect(page.locator(box)).toHaveValue(amount, { timeout: 30_000 });
  await saveBook(page);
  const refusal = await earlier.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("diya-books-autosave", 2);
        request.onerror = () => resolve(request.error.name);
        request.onsuccess = () => resolve("opened");
      }),
  );
  expect(refusal).toBe("VersionError");
});

test("the VAT form says which lines the book holds beside the totals", async ({ page }) => {
  await keepBook(page, "se", VAT, VAT_FIGURES);
  const record = await storedRecord(page);
  for (const line of record.lines) delete line["diya-gl:summary"];
  await putRecord(page, inEarlierFormat(record, "diya-gl/4"));
  await reopen(page, "se", VAT);
  await expect(page.locator("#summary-book-lines-note")).toHaveText(
    "The book holds another line for this period. The boxes count it too, so enter only what the book does not hold yet.",
  );
  await page.locator(".summary-held-lines summary").click();
  await expect(page.locator(".summary-held-lines tbody tr")).toHaveText([/30 June.*£6,000\.00/]);
  await expect(page.locator('[data-box="1"] dd').first()).toHaveText("£1,000.00", { timeout: 30_000 });
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(
        violations.map((violation) => `${violation.id} ${violation.nodes[0].target}`),
        `${colorScheme} at ${width}`,
      ).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  }
});
