// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// roll-forward-account-order.test.js — the next year's book lists its
// accounts as a book read from its file does, the ones that its opening
// entries add among them.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseTOML } from "smol-toml";
import { expect, it } from "vitest";
import { withAccountsInKeyOrder } from "../lib/account-codes.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

it("a rolled Company book lists the accounts that its opening entries add as a book read from its file does", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-accruals", "ltd"));
  const rates = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2026.toml"), "utf8"));
  const next = rollForward(book, lines, rates).book;
  const listed = ({ accounts }) => Object.entries(accounts).map(([table, declared]) => [table, Object.keys(declared)]);
  expect(Object.keys(next.accounts.assets).length).toBeGreaterThan(Object.keys(book.accounts.assets ?? {}).length);
  expect(listed(next)).toEqual(listed(withAccountsInKeyOrder(next)));
});
