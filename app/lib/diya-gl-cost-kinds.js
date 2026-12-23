// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-cost-kinds.js — The one list of cost kinds the pages, the
// assistant, a match rule and a receipt name, and the account each kind
// posts to in each product's chart. A kind lists its accounts in order of
// preference (none for a product that holds no such cost, such as stock in a
// taxi book): the first one the book's own chart declares under purchases
// is the kind's account in that book, so a new book's short chart and a
// fuller chart both find one. Tools that a business buys are fixed assets in
// every product; a Company's account 5301 takes what it hires.

/** Each cost kind and its accounts, in order of preference, per product. */
export const COST_KIND_TABLE = [
  { costKind: "Stock and materials", accounts: { bst: ["5000", "5001"], taxi: [], se: ["5000", "5002"], ltd: ["5000", "5401"] } },
  { costKind: "Tools and equipment", accounts: { bst: ["5900"], taxi: ["7000"], se: ["5900"], ltd: ["5900"] } },
  { costKind: "Travel and fuel", accounts: { bst: ["5601", "5600"], taxi: ["5100"], se: ["5601", "5600"], ltd: ["5601", "5600"] } },
  { costKind: "Phone and internet", accounts: { bst: ["5501"], taxi: ["5700"], se: ["5501"], ltd: ["5501"] } },
  { costKind: "Premises", accounts: { bst: ["5200"], taxi: ["5600"], se: ["5201", "5200"], ltd: ["5200"] } },
  { costKind: "Professional fees", accounts: { bst: ["5800"], taxi: ["5900"], se: ["5800"], ltd: ["5800"] } },
  { costKind: "Something else", accounts: { bst: ["5002"], taxi: ["6200"], se: ["5801"], ltd: ["5501"] } },
];

/** The cost kinds' names, in the order the pages list them. */
export const COST_KINDS = COST_KIND_TABLE.map((row) => row.costKind);

const PRODUCT_BY_SCHEMA_NAME = { BasicSoleTrader: "bst", TaxiDriver: "taxi", SelfEmployed: "se", Company: "ltd" };

function productOfBook(book) {
  return PRODUCT_BY_SCHEMA_NAME[book?.entityInformation?.["diya-gl:product"]];
}

function rowOf(costKind) {
  const row = COST_KIND_TABLE.find((one) => one.costKind === costKind);
  if (!row) throw new Error(`"${costKind}" is not a cost kind. The cost kinds are: ${COST_KINDS.join(", ")}`);
  return row;
}

/**
 * The account a cost kind posts to in this book: the first of the kind's
 * accounts for the book's product that the book's chart declares under
 * purchases, or undefined when it declares none of them.
 * @param {Object} book - parsed book.toml
 * @param {string} costKind - one of COST_KINDS
 * @returns {string|undefined} the accountMainID
 */
export function costKindAccount(book, costKind) {
  const candidates = rowOf(costKind).accounts[productOfBook(book)] || [];
  const purchases = book?.accounts?.purchases || {};
  return candidates.find((accountMainID) => purchases[accountMainID] !== undefined);
}

/**
 * The cost kind an account in this book belongs to: the first kind whose
 * accounts for the book's product name it, or undefined.
 * @param {Object} book - parsed book.toml
 * @param {string} accountMainID
 * @returns {string|undefined}
 */
export function costKindOfAccount(book, accountMainID) {
  const product = productOfBook(book);
  return COST_KIND_TABLE.find((row) => (row.accounts[product] || []).includes(String(accountMainID)))?.costKind;
}
