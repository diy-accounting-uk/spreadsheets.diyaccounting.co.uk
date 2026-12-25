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
// every product; a Company's equipment hire account takes what it hires.

import { accountOfLongCode, chartOfBook } from "./account-codes.js";

const bst = (longCode) => accountOfLongCode("bst", longCode);
const taxi = (longCode) => accountOfLongCode("taxi", longCode);
const se = (longCode) => accountOfLongCode("se", longCode);
const ltd = (longCode) => accountOfLongCode("ltd", longCode);

/** Each cost kind and its accounts, in order of preference, per product. */
export const COST_KIND_TABLE = [
  {
    costKind: "Stock and materials",
    accounts: {
      bst: [bst("stock-and-materials"), bst("direct-costs")],
      taxi: [],
      se: [se("stock-and-materials"), se("other-direct-costs")],
      ltd: [ltd("stock-and-materials"), ltd("consumable-materials")],
    },
  },
  {
    costKind: "Tools and equipment",
    accounts: {
      bst: [bst("fixed-asset-purchases")],
      taxi: [taxi("fixed-asset-purchases")],
      se: [se("fixed-asset-purchases")],
      ltd: [ltd("fixed-asset-purchases")],
    },
  },
  {
    costKind: "Travel and fuel",
    accounts: {
      bst: [bst("motor-expenses"), bst("travel-and-hotels")],
      taxi: [taxi("fuel")],
      se: [se("motor-expenses"), se("travel-and-hotels")],
      ltd: [ltd("motor-expenses"), ltd("travel-and-hotels")],
    },
  },
  {
    costKind: "Phone and internet",
    accounts: {
      bst: [bst("general-admin")],
      taxi: [taxi("general-admin")],
      se: [se("general-admin")],
      ltd: [ltd("telephone-postage-and-stationery")],
    },
  },
  {
    costKind: "Premises",
    accounts: {
      bst: [bst("premises-costs")],
      taxi: [taxi("premises-costs")],
      se: [se("premises-costs"), se("rent-and-rates")],
      ltd: [ltd("rent-and-rates")],
    },
  },
  {
    costKind: "Professional fees",
    accounts: {
      bst: [bst("legal-and-professional")],
      taxi: [taxi("legal-and-professional")],
      se: [se("legal-and-professional")],
      ltd: [ltd("legal-and-professional")],
    },
  },
  {
    costKind: "Something else",
    accounts: {
      bst: [bst("other-expenses")],
      taxi: [taxi("other-expenses")],
      se: [se("other-expenses")],
      ltd: [ltd("telephone-postage-and-stationery")],
    },
  },
];

/** The cost kinds' names, in the order the pages list them. */
export const COST_KINDS = COST_KIND_TABLE.map((row) => row.costKind);

function rowOf(costKind) {
  const row = COST_KIND_TABLE.find((one) => one.costKind === costKind);
  if (!row) throw new Error(`"${costKind}" is not a cost kind. The cost kinds are: ${COST_KINDS.join(", ")}`);
  return row;
}

/**
 * The account a cost kind posts to in this book: the first of the kind's
 * accounts for the chart the book is on that the book's chart declares under
 * purchases, or undefined when it declares none of them.
 * @param {Object} book - parsed book.toml
 * @param {string} costKind - one of COST_KINDS
 * @returns {string|undefined} the accountMainID
 */
export function costKindAccount(book, costKind) {
  const candidates = rowOf(costKind).accounts[chartOfBook(book)] || [];
  const purchases = book?.accounts?.purchases || {};
  return candidates.find((accountMainID) => purchases[accountMainID] !== undefined);
}

/**
 * The cost kind an account in this book belongs to: the first kind whose
 * accounts for the chart the book is on name it, or undefined.
 * @param {Object} book - parsed book.toml
 * @param {string} accountMainID
 * @returns {string|undefined}
 */
export function costKindOfAccount(book, accountMainID) {
  const chart = chartOfBook(book);
  return COST_KIND_TABLE.find((row) => (row.accounts[chart] || []).includes(String(accountMainID)))?.costKind;
}
