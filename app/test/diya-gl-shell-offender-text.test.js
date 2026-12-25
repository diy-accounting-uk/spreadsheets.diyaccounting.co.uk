// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-shell-offender-text.test.js — the DIYA-GL page names each offender
// a book check returns. offenderText throws on a shape it does not know, and
// that throw stops the whole page from rendering, so every offender shape the
// engine's checks produce needs its own line here.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHELL = readFileSync(resolve(ROOT, "web", "diya-gl.co.uk", "public", "shell.js"), "utf8");

function functionSource(name) {
  const start = SHELL.indexOf("function " + name + "(");
  if (start < 0) throw new Error("shell.js has no function " + name);
  let depth = 0;
  for (let at = SHELL.indexOf("{", start); at < SHELL.length; at++) {
    if (SHELL[at] === "{") depth++;
    else if (SHELL[at] === "}" && --depth === 0) return SHELL.slice(start, at + 1);
  }
  throw new Error("function " + name + " does not close");
}

const moneyFmt = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2 });
// The shell's own date printer, with the constants it reads.
function varSource(name) {
  const match = new RegExp(`var ${name} = [^;]*;`).exec(SHELL);
  if (!match) throw new Error("shell.js has no var " + name);
  return match[0];
}
const fmtDate = new Function(
  [
    varSource("SHORT_MONTHS"),
    varSource("EXCEL_EPOCH_MS"),
    varSource("MS_PER_DAY"),
    functionSource("parseRealDate"),
    functionSource("fmtDate"),
  ].join("\n") + "\nreturn fmtDate;",
)();
const basisOfAccountingText = new Function(
  [varSource("BASIS_OF_ACCOUNTING_TEXT"), functionSource("basisOfAccountingText")].join("\n") + "\nreturn basisOfAccountingText;",
)();
// The shell's own words for an account, over a book that declares two.
const BOOK = {
  accounts: {
    sales: { "sales-product-a": { accountMainDescription: "Joinery work" } },
    liabilities: { "net-wages-due": { accountMainDescription: "Net wages due" } },
  },
};
await import(resolve(ROOT, "web", "diya-gl.co.uk", "public", "words.js"));
const accountName = new Function(
  "window",
  "SNAPSHOT",
  [varSource("namedBook"), varSource("accountNames"), functionSource("accountName")].join("\n") + "\nreturn accountName;",
)(globalThis, { book: BOOK });
const offenderText = new Function(
  "accountName",
  "fmtMoney",
  "fmtDate",
  "basisOfAccountingText",
  functionSource("offenderText") + "\nreturn offenderText;",
)(accountName, (n) => moneyFmt.format(n), fmtDate, basisOfAccountingText);

describe("offenderText", () => {
  it("names a line by its entry number, date, account and amount", () => {
    expect(offenderText({ entryNumber: "TXN-0014", postingDate: "2025-04-04", accountMainID: "sales-product-a", amount: 8190 })).toBe(
      "TXN-0014 · 4 Apr 2025 · Joinery work · £8,190.00",
    );
  });

  it("names an account that the book does not declare by its code", () => {
    expect(offenderText({ entryNumber: "TXN-0015", postingDate: "2025-04-05", accountMainID: "no-such-account", amount: 5 })).toBe(
      "TXN-0015 · 5 Apr 2025 · no-such-account · £5.00",
    );
  });

  it("names a control account by its name and role, with its balance", () => {
    expect(offenderText({ account: "net-wages-due", role: "net wages", balance: -250 })).toBe("Net wages due · net wages · -£250.00");
  });

  it("names a history event by its number and operation, with what is wrong with it", () => {
    expect(offenderText({ seq: 3, at: "2025-07-20T10:00:00Z", op: "closePeriod", problem: "seq 3 where 2 is next" })).toBe(
      "Event 3 · closePeriod · seq 3 where 2 is next",
    );
  });

  it("names a partnership's part of the period by its dates, partners and share total", () => {
    expect(offenderText({ start: "2025-04-06", end: "2025-10-05", partners: ["P1"], profitShares: 60 })).toBe(
      "6 Apr 2025 to 5 Oct 2025 · P1 · shares total 60",
    );
    expect(offenderText({ start: "2025-10-06", end: "2026-04-05", partners: [], profitShares: 0 })).toBe(
      "6 Oct 2025 to 5 Apr 2026 · no partners · shares total 0",
    );
  });

  it("names an LLP's designated members, its basis of accounting, a partner and a tax year", () => {
    expect(offenderText({ designatedMembers: ["M1"], needed: 2 })).toBe("Designated members M1 · 2 needed");
    expect(offenderText({ designatedMembers: [], needed: 2 })).toBe("Designated members none · 2 needed");
    expect(offenderText({ basisOfAccounting: "cash" })).toBe("Basis of accounting · Cash basis");
    expect(offenderText({ partnerID: "P2", name: "Bea Moss" })).toBe("Bea Moss · P2");
    expect(offenderText({ taxYear: "2026-27" })).toBe("Tax year 2026-27");
  });

  it("refuses a shape it does not know", () => {
    expect(() => offenderText({ unknown: 1 })).toThrow(/no known shape/);
  });
});
