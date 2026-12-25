// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-chart.js — which chart a Basic Sole Trader workbook is kept on: its
// own, or the Taxi Driver's. The two share account codes, so a year whose
// lines are on those alone does not say. A workbook written from a book on the
// taxi chart names it in its custom document properties. An older workbook
// holds each purchase's account number beside its expense letter, and the two
// agree on one chart only. chartOfBook (account-codes.js) weighs the two with the
// rest of the evidence.

import { accountOfLongCode, chartOfBook, longCodeOf } from "./account-codes.js";
import { BST_PURCHASE_CODE_MAP } from "./scenario-extractor.js";
import { customPropertyOf, withCustomProperty } from "./workbook-custom-properties.js";

const CHART_PROPERTY = "diya-gl:chart";
const TAXI = "taxi";

// The letters in a workbook whose purchases hold account numbers. Road tax was
// with the other expenses then, and bank charges were in the bad debts column.
const LETTERS_BESIDE_NUMBERS = {
  ...BST_PURCHASE_CODE_MAP,
  [accountOfLongCode(TAXI, "road-tax-and-insurance")]: "o",
  [accountOfLongCode(TAXI, "bank-charges")]: "b",
};

const isOnTaxiChart = (book) => book.entityInformation?.["diya-gl:product"] === "BasicSoleTrader" && chartOfBook(book) === TAXI;

/**
 * The workbook of a book, naming the taxi chart when a Basic Sole Trader
 * keeps the book on it.
 * @param {Uint8Array} bytes - an .xlsx
 * @param {Object} book - parsed book.toml
 * @returns {Promise<Uint8Array>}
 */
export async function withChartNamed(bytes, book) {
  return isOnTaxiChart(book) ? withCustomProperty(bytes, CHART_PROPERTY, TAXI) : bytes;
}

/**
 * The chart a workbook names.
 * @param {JSZip} zip - the opened workbook
 * @returns {Promise<"taxi"|undefined>} undefined when it names none
 */
export async function chartNamedBy(zip) {
  return (await customPropertyOf(zip, CHART_PROPERTY)) === TAXI ? TAXI : undefined;
}

/**
 * The chart on which every account number of a workbook's purchases has the
 * expense letter beside it.
 * @param {Array<{account: string, letter: string}>} purchases - the rows that hold a number
 * @returns {"bst"|"taxi"|undefined} undefined when there is no row, or no chart fits them all
 */
export function chartOfLetters(purchases) {
  if (purchases.length === 0) return undefined;
  return ["bst", TAXI].find((chart) =>
    purchases.every(({ account, letter }) => LETTERS_BESIDE_NUMBERS[longCodeOf(chart, account)] === letter),
  );
}
