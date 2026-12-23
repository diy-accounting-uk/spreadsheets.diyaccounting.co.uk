// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-words.browser.test.js
//
// The words of the four products' pages: no view and no start page shows a
// word that only the people who build the site know, a view has one name in
// every product, an example is told by its business and its note, a detail
// that is only read has no box, and the period fields keep a year in order.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const EXAMPLES = { bst: "bst-scenario-basic", se: "se-scenario-advanced", taxi: "taxi-scenario-basic", ltd: "ltd-scenario-full" };
const INTERNAL_WORDS = [
  /\b(bst|se|taxi|ltd)-(scenario|brickwork|sp)-[a-z-]+/,
  /cheese-shop-l\d/,
  /cheese shop ladder/i,
  /cells? differ/i,
  /engine check/i,
  /missing half/i,
  /runner file/i,
  /\bengine v/i,
  /CT603/,
  /CELL_MAP/,
];
const OLD_NAMES = ["Year", "Ledgers", "Book details", "Bank book", "VAT return", "Debtors/Creditors"];

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(PUBLIC_DIR, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

async function openExample(page, product, view) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html?example=${EXAMPLES[product]}${view ? `&view=${view}` : ""}`, {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator(".tab-btn[data-view]").first()).toBeAttached({ timeout: 60_000 });
  await expect(page.locator("#view-root h2").first()).toBeAttached({ timeout: 60_000 });
}

// What a person reads or hears: the text of the page with each closed part opened, and the names
// and hints of its controls.
async function wordsOnPage(page) {
  return page.locator("#app").evaluate((app) => {
    app.querySelectorAll("details").forEach((details) => (details.open = true));
    const said = [...app.querySelectorAll("[aria-label], [title], [placeholder]")].flatMap((element) =>
      ["aria-label", "title", "placeholder"].map((name) => element.getAttribute(name) || ""),
    );
    return [app.textContent, ...said].join("\n");
  });
}

function internalWordsIn(text) {
  return INTERNAL_WORDS.flatMap((word) => text.match(word)?.[0] ?? []);
}

for (const product of Object.keys(EXAMPLES)) {
  test(`${product}: no view holds an internal word, and each has the name the other products use`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto(`${baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".empty-state")).toBeVisible();
    expect(internalWordsIn(await wordsOnPage(page)), "the start page").toEqual([]);

    await openExample(page, product);
    const views = await page
      .locator(".tab-btn[data-view]")
      .evaluateAll((tabs) => tabs.map((tab) => ({ id: tab.dataset.view, name: tab.textContent.trim() })));
    expect(views.map((view) => view.name).filter((name) => OLD_NAMES.includes(name))).toEqual([]);
    expect(views.find((view) => view.id === "year").name).toBe("Months and entries");
    expect(views.find((view) => view.id === "business-details").name).toBe("Business details");
    for (const { id } of views) {
      await openView(page, id);
      await expect(page.locator("#view-root .view-loading")).toHaveCount(0, { timeout: 30_000 });
      expect(internalWordsIn(await wordsOnPage(page)), id).toEqual([]);
      const panels = await page.locator("#view-root").evaluate((root) =>
        [...root.querySelectorAll(".figure-btn")].map((figure) => {
          figure.click();
          const words = root.querySelector("#figure-lines").textContent;
          figure.click();
          return words;
        }),
      );
      expect(internalWordsIn(panels.join("\n")), `${id}, the lines behind its figures`).toEqual([]);
    }
    await openView(page, "year");
    await page.getByLabel("Find a line").fill("1");
    await expect(page.locator("[data-found-line]").first()).toBeVisible();
    expect(internalWordsIn(await wordsOnPage(page)), "a search").toEqual([]);
  });

  test(`${product}: Business details prints what is only read as words, and passes axe`, async ({ page }) => {
    await openExample(page, product, "business-details");
    const readOnly = page.locator("#view-root .read-only-field");
    await expect(readOnly.first()).toBeVisible();
    await expect(readOnly.locator("input, select, textarea")).toHaveCount(0);
    await expect(page.locator("#view-root :is(input, select)[readonly], #view-root :is(input, select):disabled")).toHaveCount(0);
    await expect(readOnly.filter({ hasText: "VAT registered" }).locator("dd").first()).toHaveText(/^(Yes|No)$/);
    const unnamed = await page
      .locator("#view-root :is(input, select, textarea)")
      .evaluateAll((controls) => controls.filter((control) => !control.labels.length).map((control) => control.id));
    expect(unnamed).toEqual([]);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const { violations } = await new AxeBuilder({ page })
          .include("#view-root")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(", ")}`),
          `${colorScheme} ${width}`,
        ).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} wide`).toBe(width);
      }
    }
  });
}

test("an example is told by its business and its note", async ({ page }) => {
  await page.goto(`${baseUrl}/se.html`, { waitUntil: "domcontentloaded" });
  const example = page.locator('[data-example="se-brickwork-pro-nonvat"]');
  await expect(example.locator(".example-name")).toHaveText("BrickWork Pro Trading");
  await expect(example.locator(".example-note")).toHaveText("not VAT registered, CIS withheld");
});

test("a new year end moves the start, and the message and Undo name the field alone", async ({ page }) => {
  await openExample(page, "bst", "business-details");
  const yearEnd = page.getByLabel("Year end", { exact: true });
  await yearEnd.fill("2027-04-05");
  await yearEnd.press("Enter");
  await yearEnd.blur();
  await expect(page.locator("#toast")).toHaveText("Changed Year end. The year runs from 6 Apr 2026 to 5 Apr 2027.");
  await expect(page.getByLabel("Period start", { exact: true })).toHaveValue("6 Apr 2026");
  await expect(page.locator("#undo-btn")).toHaveAttribute("title", "Undo: change Year end");
});

for (const product of Object.keys(EXAMPLES)) {
  test(`${product}: a year end before the start is refused, and the records stay`, async ({ page }) => {
    await openExample(page, product, "business-details");
    const yearEnd = page.getByLabel("Year end", { exact: true });
    const before = await yearEnd.inputValue();
    await yearEnd.fill("2024-12-31");
    await yearEnd.blur();
    await expect(page.locator("#toast")).toContainText("A year that ends on 31 Dec 2024 ends before it starts");
    await expect(yearEnd).toHaveValue(before);
    await expect(page.locator("#undo-btn")).toBeHidden();
  });
}

test("the Trial balance offers the quarters of the company's own VAT pattern first", async ({ page }) => {
  await openExample(page, "ltd", "trial-balance");
  await expect(page.locator("#trial-balance-period")).toBeVisible({ timeout: 30_000 });
  const groups = () => page.locator("#trial-balance-period optgroup").evaluateAll((all) => all.map((group) => group.label));
  const quarters = {
    march: "VAT quarters ending March, June, September and December",
    april: "VAT quarters ending January, April, July and October",
    may: "VAT quarters ending February, May, August and November",
  };
  expect(await groups()).toEqual(["Months", quarters.april, quarters.may, quarters.march]);
  await expect(page.locator(`#trial-balance-period optgroup[label="${quarters.march}"] option`).first()).toHaveText(
    "Quarter ending 30 June 2025",
  );
  for (const [group, first] of [
    [1, quarters.march],
    [2, quarters.april],
    [3, quarters.may],
  ]) {
    await page.evaluate((staggerGroup) => {
      const { book } = window.DiyaGlPage.currentBook();
      const documentInfo = { ...book.documentInfo, "diya-gl:vatStaggerGroup": staggerGroup };
      return window.DiyaGlPage.helpers.commitBook({ ...book, documentInfo }, "a change", "Changed.");
    }, group);
    expect((await groups())[1]).toBe(first);
  }
});
