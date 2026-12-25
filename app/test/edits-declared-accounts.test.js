// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// edits-declared-accounts.test.js — no edit leaves a book that does not open.
// Every edit is run once as a person makes it. It is run once more for each
// account its params name, with the account's old number in its place: the
// edit is refused, and the refusal names the long code. And it is run once
// more for each field with a closed list that its params have or can have,
// with a value that is not in the list: the edit is refused, or the value
// reaches nothing and the saved book opens.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ACCOUNT_CODES, chartOfBook, isOnChart, numberOf } from "../lib/account-codes.js";
import * as edits from "../lib/diya-gl-edits.js";
import { recordedEdit } from "../lib/diya-gl-history.js";
import { bankLedgerBalance } from "../lib/diya-gl-reconcile.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { EDIT_NAMES, runEdit } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const company = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-payroll", "ltd"));
const partnership = () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-nonvat"));
  return { book: { ...book, entityInformation: { ...book.entityInformation, "diya-gl:businessStructure": "partnership" } }, lines };
};

// The edits that the pages make beside the ones the tools and the command name: the exports of diya-gl-edits.js that
// take a book, its lines and the params.
const NOT_AN_EDIT = new Set(["enteredEdit", "derivePayrollNetAndAmount"]);
const PAGE_EDITS = Object.keys(edits).filter(
  (name) => typeof edits[name] === "function" && !EDIT_NAMES.includes(name) && !NOT_AN_EDIT.has(name),
);
const EVERY_EDIT = [...EDIT_NAMES, ...PAGE_EDITS];

const WHO = { by: "Sam Ledger", via: "test" };
const run = (edit, { book, lines }, params) =>
  EDIT_NAMES.includes(edit) ? runEdit(edit, book, lines, params, WHO) : recordedEdit(edits[edit], book, lines, params, WHO);
const after = (...steps) => steps.reduce((state, [edit, params]) => run(edit, state, params), company);

const SALE = { sourceJournalID: "sales", documentType: "invoice", taxCode: "NA", taxRate: 0 };
const BANK = { sourceJournalID: "bank", documentType: "bank-statement", taxCode: "OS", taxRate: 0 };
const RECEIPT = {
  line: {
    entryNumber: "NEW-1",
    sourceJournalID: "purchases",
    postingDate: "2025-08-01",
    accountMainID: "insurance",
    amount: 40,
    detailComment: "Direct Line",
    taxCode: "NA",
    taxRate: 0,
  },
  costKind: "Something else",
  confidence: { amount: 0.9 },
};
const ACCRUAL = {
  documentReference: "JNL-NEW",
  reason: "Billed in April",
  entryType: "adjusting",
  lines: [
    { entryNumber: "NEW-1", postingDate: "2026-03-31", accountMainID: "insurance", debitCreditCode: "D", amount: 180 },
    { entryNumber: "NEW-2", postingDate: "2026-03-31", accountMainID: "trade-creditors", debitCreditCode: "C", amount: 180 },
  ],
};
const DOCUMENT = {
  file: "documents/000000000000-invoice.pdf",
  sha256: "0".repeat(64),
  size: 10,
  mediaType: "application/pdf",
  name: "invoice.pdf",
};
const PROJECT = { projectID: "P1", name: "Yard" };
const QUARTER = { periodStart: "2025-04-01", periodEnd: "2025-06-30" };
const RULE = { ruleID: "r1", contains: "DIRECT LINE", costKind: "Something else", accountMainID: "insurance" };
// The receipt that pays invoice TXN-0018.
const RECEIVED = {
  line: {
    ...BANK,
    "entryNumber": "PAID-1",
    "postingDate": "2025-05-01",
    "accountMainID": "current-account",
    "debitCreditCode": "D",
    "amount": 1950,
    "detailComment": "HomeStyle Renovations",
    "diya-gl:bankCode": "DR",
    "diya-gl:bankAccountID": "current-account",
  },
};
const MATCH = { entryNumber: "PAID-1", entries: [{ entryNumber: "TXN-0018", amount: 1950 }], state: "suggested" };
const aprilBank = company.lines
  .filter((line) => line.sourceJournalID === "bank" && line.postingDate.startsWith("2025-04"))
  .map((line) => line.entryNumber);
const CLEARED = ["markCleared", { entryNumbers: aprilBank, clearedDate: "2025-04-30" }];
const APRIL_BALANCE = bankLedgerBalance(company.book, company.lines, "current-account", "2025-04-30");
const BUDGET = { accountMainID: "insurance", month: "2025-08", amount: 60 };

// A book with a second bank account, and one with a payslip waiting to be confirmed.
const withSavings = {
  ...company,
  book: {
    ...company.book,
    accounts: {
      ...company.book.accounts,
      bank: { ...company.book.accounts.bank, "savings-account": { accountMainDescription: "Savings", accountType: "bank" } },
    },
  },
};
const payslip = company.lines.find((line) => line.sourceJournalID === "payroll");
const proposed = {
  ...company,
  lines: company.lines.map((line) =>
    line === payslip
      ? { ...line, "postingStatus": "proposed", "diya-gl:payrollJournal": { provider: "generic", reference: "May", row: 2 } }
      : line,
  ),
};

// A sale entered as a debit, which settleLineSide puts right.
const saleAsDebit = {
  ...company,
  lines: company.lines.map((line) => (line.entryNumber === "TXN-0018" ? { ...line, debitCreditCode: "D" } : line)),
};

// How a person makes each edit: its params, and the book it is made in when that is not the company's.
const CASES = {
  addSaleLine: {
    params: {
      line: {
        ...SALE,
        entryNumber: "NEW-1",
        postingDate: "2025-08-01",
        accountMainID: "sales-product-a",
        amount: 40,
        detailComment: "Mill",
      },
    },
  },
  addPurchaseLine: { params: { line: RECEIPT.line } },
  addBankLine: {
    params: {
      line: {
        ...BANK,
        "entryNumber": "NEW-1",
        "postingDate": "2025-08-01",
        "accountMainID": "current-account",
        "debitCreditCode": "C",
        "amount": 40,
        "diya-gl:bankCode": "B",
        "diya-gl:bankAccountID": "current-account",
      },
    },
  },
  addPayrollLine: { params: { line: { ...payslip, entryNumber: "NEW-1", postingDate: "2025-08-28" } } },
  changeLineAmount: { params: { entryNumber: "TXN-0018", newAmount: 1960 } },
  removeLine: { params: { entryNumber: "TXN-0018", reason: "Raised twice" } },
  changeLinePostingDate: { params: { entryNumber: "TXN-0018", newPostingDate: "2025-04-21" } },
  changeLineAccount: { params: { entryNumber: "TXN-0010", newAccountMainID: "advertising" } },
  changeLineBankAccount: { params: { entryNumber: "TXN-0015", newBankAccountID: "savings-account" }, state: withSavings },
  changeLineDetail: { params: { entryNumber: "TXN-0018", detailComment: "Mill Lane" } },
  changeLineQuantity: { params: { entryNumber: "TXN-0018", quantity: 3, unit: "hours", description: "Work" } },
  setLineReference: { params: { entryNumber: "TXN-0018", documentReference: "INV-9" } },
  addJournalEntry: { params: ACCRUAL },
  reverseEntry: { params: { entryNumber: "NEW-1", reason: "Billed" }, state: after(["addJournalEntry", ACCRUAL]) },
  setLineProject: { params: { entryNumber: "TXN-0018", projectID: "P1" }, state: after(["setProject", { project: PROJECT }]) },
  setProject: { params: { project: PROJECT } },
  removeProject: { params: { projectID: "P1" }, state: after(["setProject", { project: PROJECT }]) },
  setBudget: { params: BUDGET },
  changePayrollLine: { params: { entryNumber: payslip.entryNumber, grossPay: 2700 } },
  setDividend: { params: { boardMeetingDate: "2026-02-01", amount: 100 } },
  setMembers: { params: { members: company.book.members.map((member) => ({ ...member, shares: 50 })) } },
  setCharges: { params: { charges: [{ chargeDate: "2025-05-01", valuation: 100, holder: "Bank" }] } },
  setStatementBalance: { params: { account: "current-account", date: "2025-04-30", balance: 10 } },
  setPartners: {
    params: {
      partners: [
        { partnerID: "A", name: "Ann", profitShare: 50 },
        { partnerID: "B", name: "Bob", profitShare: 50 },
      ],
    },
    state: partnership(),
  },
  addReceiptLine: { params: RECEIPT },
  confirmReceiptLine: {
    params: { entryNumber: "NEW-1", corrections: { accountMainID: "advertising" } },
    state: after(["addReceiptLine", RECEIPT]),
  },
  confirmPayrollLines: { params: { reference: "May" }, state: proposed },
  attachDocument: { params: { entryNumber: "TXN-0018", document: DOCUMENT } },
  detachDocument: {
    params: { entryNumber: "TXN-0018", file: DOCUMENT.file },
    state: after(["attachDocument", { entryNumber: "TXN-0018", document: DOCUMENT }]),
  },
  markCleared: { params: CLEARED[1] },
  markUncleared: { params: { entryNumbers: aprilBank }, state: after(CLEARED) },
  signOffBankReconciliation: {
    params: {
      account: "current-account",
      month: "2025-04",
      signedOffBy: "Sam",
      signedOffDate: "2025-05-02",
      statementBalance: APRIL_BALANCE,
    },
    state: after(CLEARED),
  },
  recordFiling: { params: { kind: "accounts", periodStart: "2025-04-01", periodEnd: "2026-03-31", filedDate: "2026-09-01" } },
  approveEntry: { params: { entryNumber: "TXN-0018", approver: "Jo", approvedDate: "2025-05-01" } },
  setEntryWorkings: { params: { documentReference: "JNL-NEW", workings: "12 x 15" }, state: after(["addJournalEntry", ACCRUAL]) },
  closePeriod: { params: { ...QUARTER, closedDate: "2025-07-20", reason: "Reviewed" } },
  reopenPeriod: {
    params: { ...QUARTER, reason: "Late bill" },
    state: after(["closePeriod", { ...QUARTER, closedDate: "2025-07-20", reason: "Reviewed" }]),
  },
  recordPayment: { params: { kind: "corporationTax", periodEnd: "2026-03-31", paidDate: "2026-12-20", amount: 10 } },
  undoLastChange: { params: {}, state: after(["setBudget", BUDGET]) },
  settleLineSide: { params: { entryNumber: "TXN-0018", isRefund: false }, state: saleAsDebit },
  changeLineVat: { params: { entryNumber: "TXN-0018", taxCode: "Z", taxRate: 0, amount: 1950, taxAmount: null } },
  changeLineBankCode: { params: { entryNumber: "TXN-0015", debitCreditCode: "D", bankCode: "DR" } },
  setLinePayment: { params: { entryNumber: "TXN-0018", paymentMethod: "cash" } },
  setLineDueDate: { params: { entryNumber: "TXN-0018", dueDate: "2025-05-20" } },
  setPaymentTerms: { params: { salesDays: 30, purchasesDays: 30 } },
  setKeepUntil: { params: { keepUntil: { date: "2040-01-01", reason: "Grant" } } },
  setMatch: { params: MATCH, state: after(["addBankLine", RECEIVED]) },
  confirmMatch: { params: { entryNumber: "PAID-1" }, state: after(["addBankLine", RECEIVED], ["setMatch", MATCH]) },
  clearMatch: { params: { entryNumber: "PAID-1" }, state: after(["addBankLine", RECEIVED], ["setMatch", MATCH]) },
  setMatchRule: { params: { rule: RULE } },
  removeMatchRule: { params: { ruleID: "r1" }, state: after(["setMatchRule", { rule: RULE }]) },
};

// Each place in the params that holds an account, as a copy of the params with the account's old number there.
function withEachAccountByNumber(params, chart) {
  const found = [];
  const walk = (value, rebuild) => {
    if (typeof value === "string" && isOnChart(chart, value)) {
      found.push({ longCode: value, params: rebuild(numberOf(chart, value)) });
    } else if (Array.isArray(value)) {
      value.forEach((entry, at) => walk(entry, (changed) => rebuild(value.map((one, i) => (i === at ? changed : one)))));
    } else if (value && typeof value === "object") {
      for (const [key, entry] of Object.entries(value)) walk(entry, (changed) => rebuild({ ...value, [key]: changed }));
    }
  };
  walk(params, (changed) => changed);
  return found;
}

const reopened = ({ book, lines }) => readBookSource(Buffer.from(writeBookJson(book, lines)), "book.json");

describe("every edit", () => {
  it("has a case here", () => {
    expect(Object.keys(CASES).sort()).toEqual([...EVERY_EDIT].sort());
  });

  it.each(EVERY_EDIT)("%s leaves a book that opens again", async (edit) => {
    const { params, state = company } = CASES[edit];
    const changed = run(edit, state, params);
    expect(changed).not.toEqual(state);
    const opened = await reopened(changed);
    expect(opened.lines).toHaveLength(changed.lines.length);
  });
});

const byNumber = EVERY_EDIT.flatMap((edit) => {
  const { params = {}, state = company } = CASES[edit] ?? {};
  return withEachAccountByNumber(params, chartOfBook(state.book)).map((one) => [edit, one.longCode, one.params, state]);
});

describe("an edit that names an account by its old number", () => {
  it("is tried for each edit that takes an account", () => {
    const tried = new Set(byNumber.map(([edit]) => edit));
    expect([...tried].sort()).toEqual(
      [
        "addBankLine",
        "addJournalEntry",
        "addPayrollLine",
        "addPurchaseLine",
        "addReceiptLine",
        "addSaleLine",
        "changeLineAccount",
        "changeLineBankAccount",
        "confirmReceiptLine",
        "setBudget",
        "setMatchRule",
        "setStatementBalance",
        "signOffBankReconciliation",
      ].sort(),
    );
  });

  it.each(byNumber)("%s is refused, and the refusal names %s", (edit, longCode, params, state) => {
    const number = numberOf(chartOfBook(state.book), longCode);
    expect(() => run(edit, state, params)).toThrow(`${number} is ${longCode} now.`);
  });
});

// ── Fields with a closed list ───────────────────────────────────────────────

const schemaOf = (kind) =>
  JSON.parse(
    readFileSync(resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema", `diya-gl-${kind}-v5.schema.json`), "utf8"),
  );
const [BOOK_FIELDS, LINE_FIELDS] = [schemaOf("book").properties, schemaOf("lines").properties];
const isList = (node) => Array.isArray(node?.enum);

const LISTED_VALUES = new Set();
(function gather(node) {
  if (!node || typeof node !== "object") return;
  if (isList(node)) for (const value of node.enum) LISTED_VALUES.add(value);
  Object.values(node).forEach(gather);
})([BOOK_FIELDS, LINE_FIELDS]);

// The records that an edit's params can hold whole, each with the schema of its fields.
const RECORDS = {
  line: LINE_FIELDS,
  lines: LINE_FIELDS,
  project: BOOK_FIELDS.projects.items.properties,
  rule: BOOK_FIELDS["diya-gl:matchRules"].items.properties,
  partners: BOOK_FIELDS.partners.items.properties,
  members: BOOK_FIELDS.members.items.properties,
  document: LINE_FIELDS["diya-gl:documents"].items.properties,
};
const UNLISTED = "marmalade";

// Each copy of the params with an unlisted value: in place of each listed value they hold, and in each listed field of
// a record they hold, whether the case fills it or not.
function withEachUnlistedValue(params) {
  const found = [];
  const walk = (value, key, path, rebuild) => {
    if (LISTED_VALUES.has(value) && typeof value === "string") found.push([path, rebuild(UNLISTED)]);
    else if (Array.isArray(value)) {
      value.forEach((entry, at) => walk(entry, key, `${path}[${at}]`, (one) => rebuild(value.map((held, i) => (i === at ? one : held)))));
    } else if (value && typeof value === "object") {
      for (const [field, node] of Object.entries(RECORDS[key] ?? {})) {
        if (isList(node) && value[field] === undefined) found.push([`${path}.${field}`, rebuild({ ...value, [field]: UNLISTED })]);
      }
      for (const [field, entry] of Object.entries(value))
        walk(entry, field, `${path}.${field}`, (one) => rebuild({ ...value, [field]: one }));
    }
  };
  walk(params, "", "params", (changed) => changed);
  return found;
}

const unlisted = EVERY_EDIT.flatMap((edit) => {
  const { params = {}, state = company } = CASES[edit] ?? {};
  return withEachUnlistedValue(params).map(([path, changed]) => [edit, path, changed, state]);
});

describe("an edit given a value that the schema's list does not have", () => {
  it("is tried in every listed field of a line, for each edit that adds a line", () => {
    const listedFields = Object.keys(LINE_FIELDS).filter((field) => isList(LINE_FIELDS[field]));
    for (const edit of ["addSaleLine", "addPurchaseLine", "addBankLine", "addPayrollLine", "addReceiptLine"]) {
      const tried = unlisted.filter(([name]) => name === edit).map(([, path]) => path.replace("params.line.", ""));
      expect(tried, edit).toEqual(expect.arrayContaining(listedFields));
    }
  });

  it.each(unlisted)("%s at %s is refused, or leaves a book that opens", async (edit, path, params, state) => {
    let changed;
    try {
      changed = run(edit, state, params);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(TypeError);
      return;
    }
    await reopened(changed);
  });

  it("names the units that changeLineQuantity takes, called on its own or recorded", () => {
    const params = { entryNumber: "TXN-0018", quantity: 3, unit: "days", description: "Work" };
    const refusal = 'changeLineQuantity refuses measurableUnitOfMeasure "days". It takes one of: miles, km, hours, units, litres, other';
    expect(() => edits.changeLineQuantity(company.book, company.lines, params)).toThrow(refusal);
    expect(() => run("changeLineQuantity", company, params)).toThrow(refusal);
  });

  it("leaves alone a value that the line had before the edit", () => {
    const odd = {
      ...company,
      lines: company.lines.map((line) => (line.entryNumber === "TXN-0018" ? { ...line, paymentMethod: "barter" } : line)),
    };
    expect(run("changeLineAmount", odd, { entryNumber: "TXN-0018", newAmount: 1960 }).lines).toHaveLength(company.lines.length);
  });
});

// ── Values that the reader refuses ──────────────────────────────────────────

const DAY = /^\d{4}-\d{2}-\d{2}$/;
function wrongValuesFor(value) {
  if (typeof value === "string") return DAY.test(value) ? ["", "2025-02-30", 7] : ["", " ", 7, null];
  if (typeof value === "number") return [-1, 0, 0.001, Number.NaN, Number.POSITIVE_INFINITY, "x", null];
  return typeof value === "boolean" ? ["yes"] : [];
}

// Each copy of the params with a wrong value in one place: in each value they hold, with that value taken out, and
// with a field that the schema does not know in each record.
function withEachWrongValue(params) {
  const found = [];
  const walk = (value, path, rebuild) => {
    for (const wrong of wrongValuesFor(value)) found.push([`${path} as ${String(wrong) || "nothing"}`, rebuild(wrong)]);
    if (Array.isArray(value)) {
      found.push([`${path} as an empty list`, rebuild([])], [`${path} twice over`, rebuild([...value, ...value])]);
      value.forEach((entry, at) => walk(entry, `${path}[${at}]`, (one) => rebuild(value.map((held, i) => (i === at ? one : held)))));
    } else if (value && typeof value === "object") {
      if (path !== "params") found.push([`${path}.marmalade`, rebuild({ ...value, marmalade: 1 })]);
      for (const [field, entry] of Object.entries(value)) {
        const { [field]: _without, ...rest } = value;
        found.push([`${path} without ${field}`, rebuild(rest)]);
        walk(entry, `${path}.${field}`, (one) => rebuild({ ...value, [field]: one }));
      }
    }
  };
  walk(params, "params", (changed) => changed);
  return found;
}

const WITH_PARAMS = EVERY_EDIT.filter((edit) => Object.keys(CASES[edit]?.params ?? {}).length > 0);

describe("an edit given a value that the reader refuses", () => {
  it.each(WITH_PARAMS)("%s refuses it, or leaves a book that opens", async (edit) => {
    const { params, state = company } = CASES[edit];
    const shut = [];
    let refused = 0;
    for (const [what, changed] of withEachWrongValue(params)) {
      let after;
      try {
        after = run(edit, state, changed);
      } catch {
        refused += 1;
        continue;
      }
      await reopened(after).catch((error) => shut.push(`${what}: ${error.message}`));
    }
    expect(shut).toEqual([]);
    expect(refused).toBeGreaterThan(0);
  });
});

describe("the guard on every recorded edit", () => {
  const taking = (edit) => () => recordedEdit(edit, company.book, company.lines, {}, WHO);
  const declared = { accountMainDescription: "Mine" };

  it("refuses an account in a line, in a field of the book and in the chart, when an edit does not check it", () => {
    const [first] = company.lines;
    expect(
      taking(function addAnything(_book, lines) {
        return [...lines, { ...first, entryNumber: "NEW-1", accountMainID: "5200" }];
      }),
    ).toThrow('The book has no account "5200". 5200 is rent-and-rates now.');
    expect(taking((book) => ({ ...book, budget: [{ accountMainID: "marmalade", month: "2025-08", amount: 1 }] }))).toThrow(
      'The book has no account "marmalade".',
    );
    const purchases = { ...company.book.accounts.purchases, 5300: declared };
    expect(taking((book) => ({ ...book, accounts: { ...book.accounts, purchases } }))).toThrow("5300 is distribution-and-transport now.");
  });

  it("takes an account that the edit declares with the line, and a budget for wages through PAYE", () => {
    const own = ACCOUNT_CODES.ltd.find(({ longCode }) => longCode === "equipment-hire").longCode;
    const accounts = { ...company.book.accounts, purchases: { ...company.book.accounts.purchases, [own]: declared } };
    const named = run("setBudget", { ...company, book: { ...company.book, accounts } }, { ...BUDGET, accountMainID: own });
    expect(named.book.budget).toHaveLength(1);
    expect(run("setBudget", company, { ...BUDGET, accountMainID: "paye-wages" }).book.budget).toHaveLength(1);
  });
});
