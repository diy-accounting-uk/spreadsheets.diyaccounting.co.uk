// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// account-code-calls.test.js — every call of accountOfLongCode and longCodeOf
// that writes out a long code or a number asks for an account its chart has.
// The first refuses any other as the code runs, and the second answers
// undefined, so a misspelt name would otherwise wait for the code that uses it.

import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES, isOnChart, longCodeOf } from "../lib/account-codes.js";

const ROOT = process.cwd();
const SOURCE_DIRS = ["app", "scripts", "web/diya-gl.co.uk/public"];
const SOURCE_FILE = /\.(js|mjs|cjs|html)$/;
const NOT_SOURCE = new Set(["node_modules", "web/diya-gl.co.uk/public/engine"]);

// The lookups' own test asks for accounts that a chart does not have, and the examples below are such calls.
const ASKS_FOR_MISSING_ACCOUNTS = new Set(["app/test/account-codes.test.js", "app/test/account-code-calls.test.js"]);

const LOOKUPS = { accountOfLongCode: isOnChart, longCodeOf: (chart, account) => longCodeOf(chart, account) !== undefined };
const CHARTS = Object.keys(ACCOUNT_CODES);

const CHART_ARGUMENT = /((?:[^,()]|\([^()]*\))+?)/;
const LITERAL_ARGUMENT = /(?:"([^"]*)"|'([^']*)'|`([^`$]*)`|(\d+))/;
const CALL = new RegExp(
  `\\b(accountOfLongCode|longCodeOf)\\(\\s*${CHART_ARGUMENT.source}\\s*,\\s*${LITERAL_ARGUMENT.source}\\s*,?\\s*\\)`,
  "g",
);
const LITERAL_CHART = /^["'`]([^"'`$]*)["'`]$/;

// Each call that writes out its account, with its chart: null when the chart is worked out as the code runs.
function callsIn(source) {
  return [...source.matchAll(CALL)].map((match) => {
    const [text, lookup, chartArgument, ...literals] = match;
    return {
      text: text.replace(/\s+/g, " "),
      line: source.slice(0, match.index).split("\n").length,
      lookup,
      chart: LITERAL_CHART.exec(chartArgument)?.[1] ?? null,
      account: literals.find((literal) => literal !== undefined),
    };
  });
}

// A call whose chart is worked out as the code runs is held to every chart: one of them must have the account.
function isAnswered({ lookup, chart, account }) {
  const charts = chart === null ? CHARTS : CHARTS.filter((name) => name === chart);
  return charts.some((name) => LOOKUPS[lookup](name, account));
}

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (NOT_SOURCE.has(entry.name) || NOT_SOURCE.has(relative(ROOT, path))) return [];
    if (entry.isDirectory()) return sourceFiles(path);
    return SOURCE_FILE.test(entry.name) ? [path] : [];
  });
}

describe("the calls that name an account", () => {
  it("ask for an account that their chart has", () => {
    const calls = SOURCE_DIRS.flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .map((path) => ({ path, file: relative(ROOT, path) }))
      .filter(({ file }) => !ASKS_FOR_MISSING_ACCOUNTS.has(file))
      .flatMap(({ path, file }) => callsIn(readFileSync(path, "utf8")).map((call) => ({ ...call, file })));
    expect(calls.some(({ file }) => file === "app/products/se/cell-map.js")).toBe(true);
    expect(calls.filter((call) => !isAnswered(call)).map(({ file, line, text }) => `${file}:${line} ${text}`)).toEqual([]);
  });

  it.each([
    ['accountOfLongCode("ltd", "trade-debtors")', true],
    ['accountOfLongCode("ltd", "trade-debters")', false],
    ['accountOfLongCode("se", "trade-debtors")', false],
    ['accountOfLongCode("limited", "trade-debtors")', false],
    ['engine.accountOfLongCode(\n  "ltd",\n  "trade-debtors",\n)', true],
    ["accountOfLongCode('ltd', 'trade-debters')", false],
    ["`accounts.sales.${accountOfLongCode(`se`, `sales-product-z`)}`", false],
    ["accountOfLongCode(chartOfBook(book), 'stock')", true],
    ["accountOfLongCode(chartOfBook(book), 'stocks')", false],
    ['longCodeOf("se", 5001)', true],
    ['longCodeOf("se", "5702")', false],
    ['longCodeOf("bst", 5702)', false],
  ])("are read out of %s, which is answered: %s", (source, answered) => {
    expect(callsIn(source).map(isAnswered)).toEqual([answered]);
  });

  it.each(["accountOfLongCode(chart, longCode)", 'accountOfLongCode("ltd", codes[0])', "longCodeOf(chart, `50${suffix}`)"])(
    "are not read out of %s, which writes out no account",
    (source) => {
      expect(callsIn(source)).toEqual([]);
    },
  );
});
