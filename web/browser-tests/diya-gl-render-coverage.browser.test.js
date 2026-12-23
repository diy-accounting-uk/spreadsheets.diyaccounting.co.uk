// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-render-coverage.browser.test.js
//
// The render-equivalence sweep (assertion A5 in
// PLAN_DIYA_GL_BST_CLI_MCP_WEB.md): every cell/, section/ and check/ key
// report-serializer.js gives a scenario's R either carries a data-r-key
// somewhere on the DIYA-GL page, or is named with a reason in
// app/data/render-unrepresentable/bst.json. Neither side may run short --
// an undeclared absence fails, and so does a data-r-key the page invented.

import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { waitForRenderSettled } from "./render-settled.js";
import { openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const targetDir = path.join(process.cwd(), "target", "render-coverage");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".toml": "text/plain; charset=utf-8",
  ".jsonl": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

let server;
let baseUrl;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const requested = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const filePath = path.join(publicDir, requested);
    if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream" });
    res.end(fs.readFileSync(filePath));
  });
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  await new Promise((resolveClose) => server.close(resolveClose));
});

// The three examples the page's own buttons load, each paired with the
// report.js --data path that produces the same book's S2.
const BST_EXAMPLES = [
  { button: "bst-scenario-basic", dataDir: "examples/precision-code-ltd/bst", outDir: "basic" },
  { button: "bst-brickwork-pro-nonvat", dataDir: "examples/brickwork-pro/bst-nonvat", outDir: "brickwork" },
  { button: "bst-sp-sixty", dataDir: "examples/sp-sixty-driving/bst", outDir: "sp-sixty" },
];

// The three example books all cover 2025-04-01 to 2026-03-31 (se-2025-2026).
// Without --years, report.js's --data mode extracts tax data straight off
// the book (extractTaxDataFromBook), which carries no tax_year field at
// all; the page instead loads the full se-2025-2026.toml (loadTaxDataForBook),
// so every check gated on taxData.tax_year (the payroll calendar, the PAYE
// schedule dates, the 31 January filing deadline) runs on the page but not
// in a --years-less S2, and would show up as invented. Passing --years
// keeps S2 and the page computing the same checks.
const SE_YEARS = "se-2025-2026";
const SE_EXAMPLES = [
  { button: "se-scenario-advanced", dataDir: "examples/precision-code-ltd/advanced", outDir: "se-advanced" },
  { button: "se-brickwork-pro-nonvat", dataDir: "examples/brickwork-pro/se-nonvat", outDir: "se-brickwork-nonvat", vatRegistered: false },
  { button: "se-brickwork-pro-vat", dataDir: "examples/brickwork-pro/se-vat", outDir: "se-brickwork-vat" },
];

const BST_DECLARED = JSON.parse(fs.readFileSync(path.join(process.cwd(), "app/data/render-unrepresentable/bst.json"), "utf-8"));
const SE_DECLARED = JSON.parse(fs.readFileSync(path.join(process.cwd(), "app/data/render-unrepresentable/se.json"), "utf-8"));

// A business that is not VAT registered makes no VAT return, so the VAT view
// draws none of the return sheets' cells on purpose. S2 still carries them,
// because the package's workbook holds the sheets.
const SE_VAT_LAYOUT = JSON.parse(fs.readFileSync(path.join(process.cwd(), "app/data/hmrc/form-layouts/se.json"), "utf-8")).forms.vat;
const SE_VAT_RETURN_PREFIX = `cell/${SE_VAT_LAYOUT.file}!${SE_VAT_LAYOUT.sheetPrefix}`;

// The month card's mileage line and CIS line, and the Income Tax view's CIS
// line, show only for a book that holds a figure of the group, so a book that
// holds none draws none of the group's cells on purpose.
const SE_RARE_GROUPS = [
  /^cell\/Purchases\.xlsx![A-Z][a-z]{2}!(C2|G2|A2)$/,
  /^cell\/(Sales\.xlsx![A-Z][a-z]{2}!(W1|X1)|Purchases\.xlsx![A-Z][a-z]{2}!AD1|Financialaccounts\.xlsx!Income Tax!E12)$/,
];

function notDrawnOnPurpose(example, key, values) {
  if (example.vatRegistered === false && key.startsWith(SE_VAT_RETURN_PREFIX)) return true;
  const group = SE_RARE_GROUPS.find((pattern) => pattern.test(key));
  if (!group) return false;
  return [...values].every(([other, value]) => !group.test(other) || Number(value) === 0);
}

function s2KeysFor(outDir, dataDir, product = "bst", years) {
  const outputDir = path.join(targetDir, outDir);
  const args = ["app/bin/report.js", "--package", product, "--data", dataDir, "--output-dir", outputDir];
  if (years) args.push("--years", years);
  execFileSync(process.execPath, args, {
    cwd: process.cwd(),
    stdio: "pipe",
  });
  const report = JSON.parse(fs.readFileSync(path.join(outputDir, "report.json"), "utf-8"));
  return new Set(report.values.map((v) => v.key));
}

// Each S2 key's value, from the report s2KeysFor wrote for the example.
function s2ValuesFor(outDir) {
  const report = JSON.parse(fs.readFileSync(path.join(targetDir, outDir, "report.json"), "utf-8"));
  return new Map(report.values.map((v) => [v.key, v.value]));
}

const BST_VIEWS = [
  "summary",
  "checks",
  "year",
  "profit-loss",
  "stock",
  "debtors-creditors",
  "fixed-assets",
  "income-tax",
  "sa103s",
  "business-details",
  "admin",
];
const SE_VIEWS = [
  "summary",
  "checks",
  "year",
  "bank",
  "payroll",
  "profit-loss",
  "quarterly",
  "forecast",
  "stock",
  "ledgers",
  "fixed-assets",
  "income-tax",
  "sa103s",
  "sa103f",
  "vat",
  "business-details",
  "admin",
];

// Every data-r-key on the page right now, across whichever views have been
// visited so far -- a single attribute may carry several keys (a figure
// that is both a cell and a printed section row), joined with " || ".
// Each element's own text (an <input>'s value, otherwise its textContent)
// must be non-empty: a key hooked onto nothing real would pass a naive
// "attribute exists" check and still tell a reader nothing.
async function collectRenderedKeys(page, runningKeys) {
  await waitForRenderSettled(page);
  const found = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("[data-r-key]")).map((el) => ({
      raw: el.getAttribute("data-r-key"),
      text: el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" ? el.value : el.textContent,
    }));
  });
  const empty = [];
  for (const { raw, text } of found) {
    if (!text || text.trim().length === 0) empty.push(raw);
    for (const key of raw.split(" || ")) runningKeys.add(key);
  }
  // One assertion for the whole collection rather than one per element: the
  // sweep visits every view of three books and a per-element expect costs a
  // recorded step each, which is most of the run.
  expect(empty, `data-r-key values carrying no text:\n${empty.join("\n")}`).toEqual([]);
}

async function openEveryMonth(page, runningKeys) {
  const monthCount = await page.locator(".year-row").count();
  for (let i = 0; i < monthCount; i++) {
    await page.locator(".year-row").nth(i).click();
    const entriesToggle = page.locator("#entries-toggle");
    if (await entriesToggle.count()) {
      await entriesToggle.click();
    }
    await collectRenderedKeys(page, runningKeys);
  }
}

// The Profit & Loss statement's month columns (C to N) sit behind
// #pl-months-toggle (products/se.js renderProfitLoss); collapsed by default,
// so the sweep opens it before collecting that view's keys.
async function openMonthsToggleIfPresent(page) {
  const toggle = page.locator("#pl-months-toggle");
  if (await toggle.count()) {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") {
      await toggle.click();
    }
  }
}

// The bank book shows one account at a time behind its own switch
// (products/se.js renderBank), so the sweep picks each account in turn --
// otherwise every cell of every account but the first reads as unrendered.
async function openEveryAccount(page, runningKeys) {
  const accountCount = await page.locator(".account-switch-btn").count();
  for (let i = 0; i < accountCount; i++) {
    await page.locator(".account-switch-btn").nth(i).click();
    await collectRenderedKeys(page, runningKeys);
  }
}

async function sweepPage(page, exampleButton, htmlFile, views) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${htmlFile}`, { waitUntil: "domcontentloaded" });
  await page.locator(`[data-example="${exampleButton}"]`).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });

  const runningKeys = new Set();
  for (const view of views) {
    await openView(page, view);
    await openMonthsToggleIfPresent(page);
    await collectRenderedKeys(page, runningKeys);
    if (view === "year") {
      await openEveryMonth(page, runningKeys);
    }
    if (view === "bank") {
      await openEveryAccount(page, runningKeys);
    }
  }
  return runningKeys;
}

test.describe("DIYA-GL BST page — render-key coverage (A5)", () => {
  for (const example of BST_EXAMPLES) {
    test(`${example.outDir}: every S2 key is rendered or declared, nothing invented`, async ({ page }) => {
      const s2Keys = s2KeysFor(example.outDir, example.dataDir, "bst");
      const renderedKeys = await sweepPage(page, example.button, "bst.html", BST_VIEWS);

      const missing = [...s2Keys].filter((k) => !renderedKeys.has(k) && !(k in BST_DECLARED));
      // headline/* keys are the year-at-a-glance strip's own derived figures
      // (headlinesFromReport() over R, not a row R itself carries), so S2's
      // report.json never names them -- skipped by prefix rather than
      // widening what "invented" tolerates for cell/, section/ or check/.
      const invented = [...renderedKeys].filter((k) => !s2Keys.has(k) && !k.startsWith("headline/"));

      expect(missing, `S2 keys neither rendered nor declared:\n${missing.join("\n")}`).toEqual([]);
      expect(invented, `data-r-key values not in S2:\n${invented.join("\n")}`).toEqual([]);
    });
  }

  test("every declared key carries a reason, and the list is short next to S2's own size", async () => {
    const s2Keys = s2KeysFor("basic-declared-check", "examples/precision-code-ltd/bst", "bst");
    for (const [key, reason] of Object.entries(BST_DECLARED)) {
      expect(typeof reason === "string" && reason.trim().length > 0, `"${key}" carries no reason`).toBe(true);
    }
    expect(Object.keys(BST_DECLARED).length).toBeLessThan(s2Keys.size / 2);
  });
});

test.describe("DIYA-GL SE page — render-key coverage (A5)", () => {
  for (const example of SE_EXAMPLES) {
    test(`${example.outDir}: every S2 key is rendered or declared, nothing invented`, async ({ page }) => {
      // Twelve months each cycling five journals (SE's year view) takes longer
      // than BST's sweep to settle.
      test.setTimeout(240_000);
      const s2Keys = s2KeysFor(example.outDir, example.dataDir, "se", SE_YEARS);
      const renderedKeys = await sweepPage(page, example.button, "se.html", SE_VIEWS);

      const values = s2ValuesFor(example.outDir);
      const missing = [...s2Keys].filter((k) => !renderedKeys.has(k) && !(k in SE_DECLARED) && !notDrawnOnPurpose(example, k, values));
      const invented = [...renderedKeys].filter((k) => !s2Keys.has(k) && !k.startsWith("headline/"));

      expect(missing, `S2 keys neither rendered nor declared:\n${missing.join("\n")}`).toEqual([]);
      expect(invented, `data-r-key values not in S2:\n${invented.join("\n")}`).toEqual([]);
    });
  }

  test("every declared key carries a reason, and the list is short next to S2's own size", async () => {
    const s2Keys = s2KeysFor("se-advanced-declared-check", "examples/precision-code-ltd/advanced", "se", SE_YEARS);
    for (const [key, reason] of Object.entries(SE_DECLARED)) {
      expect(typeof reason === "string" && reason.trim().length > 0, `"${key}" carries no reason`).toBe(true);
    }
    expect(Object.keys(SE_DECLARED).length).toBeLessThan(s2Keys.size / 2);
  });
});
