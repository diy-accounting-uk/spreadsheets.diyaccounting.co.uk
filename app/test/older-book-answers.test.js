// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// older-book-answers.test.js — a book that names its accounts by number keeps
// what its owner said of it. An answer to a check holds while the lines behind
// it stand; the versions beside the book are no change by hand; and every
// tool, function and command that takes a book answers it as it answers the
// same book in long codes.

import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runBookChecks } from "../lib/book-checks.js";
import { CHECK_ANSWERS_FIELD, markAnswers } from "../lib/check-answers.js";
import * as derivations from "../lib/derivations/index.js";
import { canonicalBookToml, canonicalLinesJsonl } from "../lib/diya-gl-canonical.js";
import { readBookSource, writeBookJson } from "../lib/diya-gl-interchange.js";
import { loadDiyaGlData, readDiyaGlFiles } from "../lib/diya-gl-loader.js";
import { HISTORY_FOLDER, HISTORY_INDEX, versionsFromFolderFiles } from "../lib/diya-gl-portable-history.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NUMBER_FORM = resolve(ROOT, "app", "test", "fixtures", "number-form");
const textOf = (name) => ({
  bookToml: readFileSync(resolve(NUMBER_FORM, name, "book.toml"), "utf8"),
  linesJsonl: readFileSync(resolve(NUMBER_FORM, name, "lines.jsonl"), "utf8"),
});
const older = (name) => readDiyaGlFiles(textOf(name).bookToml, textOf(name).linesJsonl);

const scratch = mkdtempSync(join(tmpdir(), "older-book-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe("the owner's answer to a check of an older book", () => {
  // The digests are the ones that the engine of diya-gl/4 pinned these two answers by.
  const ANSWERS = {
    "book-duplicate-entries": "a59ec12cc4a0a50f52fa68e37813cb148c9f28caaa96697406ce6b46bd0a12ff",
    "book-bank-statement-differs": "c0f07ad36b8cb0fa5967051f50e556583c2c29f542b951f459399b351bb7740e",
  };
  const account = (accountMainDescription, more) => ({ accountMainDescription, ...more });
  const book = {
    "documentInfo": {
      "entriesType": "journal",
      "language": "en",
      "periodCoveredStart": "2025-04-01",
      "periodCoveredEnd": "2026-03-31",
      "defaultCurrency": "GBP",
      "diya-gl:formatVersion": "diya-gl/4",
    },
    "entityInformation": { "organizationIdentifier": "Two Sales Ltd", "diya-gl:product": "Company", "diya-gl:vatRegistered": false },
    "accounts": {
      sales: { 4000: account("Sales") },
      purchases: { 5000: account("Stock") },
      bank: { 1200: account("Current account", { accountType: "bank" }) },
    },
    "diya-gl:statementBalances": { 1200: [{ date: "2026-03-31", balance: 100 }] },
    [CHECK_ANSWERS_FIELD]: Object.entries(ANSWERS).map(([checkId, linesBehind]) => ({ checkId, answeredOn: "2026-04-02", linesBehind })),
  };
  const sale = (entryNumber) => ({
    entryNumber,
    sourceJournalID: "sales",
    postingDate: "2025-05-01",
    accountMainID: "4000",
    amount: 120,
    documentReference: "INV-1",
    detailComment: "Alder",
    documentType: "invoice",
    taxCode: "NA",
    taxRate: 0,
  });
  const lines = [sale("S-1"), sale("S-2")];
  const answersOf = (its, itsLines) => {
    const { results } = runBookChecks({ book: its, lines: itsLines });
    const marked = markAnswers(its, itsLines, results).filter((result) => ANSWERS[result.id]);
    return Object.fromEntries(
      marked.map(({ id, answered, answerCleared }) => [id, answered ? "holds" : answerCleared ? "cleared" : "passes"]),
    );
  };

  it("holds after the book becomes diya-gl/5, and after it is saved and opened again", async () => {
    const both = { "book-duplicate-entries": "holds", "book-bank-statement-differs": "holds" };
    const current = migrateToV5(book, lines);
    expect(answersOf(current.book, current.lines)).toEqual(both);
    const saved = await readBookSource(Buffer.from(writeBookJson(current.book, current.lines)), "book.json");
    expect(answersOf(saved.book, saved.lines)).toEqual(both);
  });

  it("is cleared when a line behind it changes, and when it did not hold before", () => {
    const current = migrateToV5(book, lines);
    const dearer = current.lines.map((line) => ({ ...line, amount: 121 }));
    expect(answersOf(current.book, dearer)["book-duplicate-entries"]).toBe("cleared");
    const moved = { ...book, "diya-gl:statementBalances": { 1200: [{ date: "2026-03-31", balance: 90 }] } };
    const stale = migrateToV5(moved, lines);
    expect(answersOf(stale.book, stale.lines)["book-bank-statement-differs"]).toBe("cleared");
  });
});

describe("the versions beside an older book", () => {
  const { bookToml, linesJsonl } = textOf("company");
  const files = {
    "book.toml": bookToml,
    "lines.jsonl": linesJsonl,
    [HISTORY_INDEX]: JSON.stringify({
      format: "diya-gl-history",
      version: 1,
      versions: [{ version: 1, savedAt: "2026-04-01T09:00:00Z", message: "Saved", folder: "0001" }],
    }),
    [`${HISTORY_FOLDER}/0001/book.toml`]: bookToml,
    [`${HISTORY_FOLDER}/0001/lines.jsonl`]: linesJsonl,
  };
  const versionsOf = (changed = {}) =>
    versionsFromFolderFiles((path) => ({ ...files, ...changed })[path] ?? null, { handEditAt: "2026-05-01T09:00:00Z" });

  it("are not a change by hand, neither as they stand nor when the engine has saved the book since", () => {
    expect(versionsOf()).toMatchObject({ handEdit: false, versions: [{ version: 1, bookToml }] });
    const { book, lines } = migrateToV5(older("company").book, older("company").lines);
    const saved = { "book.toml": canonicalBookToml(book), "lines.jsonl": canonicalLinesJsonl(lines, book) };
    expect(versionsOf(saved).handEdit).toBe(false);
  });

  it("take a change by hand as one more version", () => {
    const { book, lines } = older("company");
    const edited = lines.map((line, index) => (index === 0 ? { ...line, detailComment: "Changed" } : line));
    const { handEdit, versions } = versionsOf({ "lines.jsonl": canonicalLinesJsonl(edited, book) });
    expect(handEdit).toBe(true);
    expect(versions).toHaveLength(2);
  });
});

// What a tool needs beside the book. A tool with no entry here takes the book alone.
const TOOL_PARAMS = {
  edit_lines: { edits: [{ edit: "changeLineDetail", params: { entryNumber: "TXN-0003", detailComment: "Somebody else" } }] },
  save_workbook: { format: "json" },
  pack: { name: "compliance" },
  ledger: { report: "keyFigures" },
  // Reads a provider over the network, so it answers with the refusal of a source that has no credential.
  pull_source: { source: "stripe", from: "2025-04-01", to: "2025-04-30", bankAccountID: "current-account" },
};
const WHEN = /"(at|enteredDate|when)":"[^"]*"/g;
const answerOf = async (name, params) => {
  try {
    return JSON.stringify(await TOOLS[name].handler(createSession(), params)).replace(WHEN, "");
  } catch (error) {
    return `refused: ${error.message}`;
  }
};
const takesABook = Object.values(TOOLS)
  .filter((tool) => tool.inputSchema.properties?.book)
  .map((tool) => tool.name);

describe("an older book given to a tool as its book and lines", () => {
  it.each(takesABook)("%s answers it as it answers the same book in long codes", async (name) => {
    const { book, lines } = older("company");
    const current = migrateToV5(book, lines);
    const expected = await answerOf(name, { ...TOOL_PARAMS[name], ...current });
    if (name !== "pull_source") expect(expected).not.toMatch(/^refused/);
    expect(await answerOf(name, { ...TOOL_PARAMS[name], book, lines })).toBe(expected);
  });

  it("is brought up to date in a session too, as are lines given beside the session's book", async () => {
    const { book, lines } = older("company");
    const session = createSession();
    loadIntoSession(session, book, lines);
    expect(session.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    const all = await TOOLS.lines.handler(session, {});
    expect((await TOOLS.lines.handler(session, { lines })).lines).toEqual(all.lines);
  });
});

describe("an older book given to the package's own functions", () => {
  const NEEDS = {
    deriveUkPropertyPeriod: { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" },
    deriveForeignPropertyPeriod: { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" },
    deriveVatReturn: { periodEnd: "2026-03-31" },
  };
  const functions = Object.keys(derivations).filter((name) => name.startsWith("derive") || name === "linesOutsideYear");
  const said = async (name, state) => {
    try {
      return JSON.stringify(await derivations[name](state.book, state.lines, NEEDS[name]));
    } catch (error) {
      return `refused: ${error.message}`;
    }
  };
  const cases = functions.flatMap((name) => ["company", "self-employed", "basic-sole-trader-taxi-chart"].map((fixture) => [name, fixture]));

  it.each(cases)("%s answers the %s book as it answers the same book in long codes", async (name, fixture) => {
    const { book, lines } = older(fixture);
    expect(await said(name, { book, lines })).toBe(await said(name, migrateToV5(book, lines)));
  });

  it("answers the figures of the book, not only the same refusals", async () => {
    const { book, lines } = older("basic-sole-trader-taxi-chart");
    const { periods } = await derivations.deriveItsaQuarterlyUpdate(book, lines);
    expect(periods.at(-1).periodIncome.turnover).toBe(900);
    const company = older("company");
    expect(await said("deriveCompanyTax", company)).not.toMatch(/^refused/);
  });
});

describe("an older book given to a command", () => {
  const dirOf = (name, { book, lines }) => {
    const dir = mkdtempSync(join(scratch, `${name}-`));
    writeFileSync(join(dir, "book.toml"), canonicalBookToml(book));
    writeFileSync(join(dir, "lines.jsonl"), canonicalLinesJsonl(lines, book));
    return dir;
  };
  const run = (command, args) =>
    execFileSync(process.execPath, [resolve(ROOT, "app", "bin", `${command}.js`), ...args], { encoding: "utf8" });
  const states = () => {
    const { book, lines } = older("company");
    return [dirOf("older", { book, lines }), dirOf("current", migrateToV5(book, lines))];
  };

  it("edit saves it as diya-gl/5 with the edit made", () => {
    const [dir] = states();
    const params = JSON.stringify({ entryNumber: "TXN-0003", detailComment: "Somebody else" });
    run("edit", [dir, "--edit", "changeLineDetail", "--params", params, "--by", "Sam"]);
    const { book, lines } = readDiyaGlFiles(readFileSync(join(dir, "book.toml"), "utf8"), readFileSync(join(dir, "lines.jsonl"), "utf8"));
    expect(book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(lines.find((line) => line.entryNumber === "TXN-0003").detailComment).toBe("Somebody else");
  }, 60000);

  it("roll-forward opens the same next year", () => {
    const [next, expected] = states().map((dir) => {
      const out = mkdtempSync(join(scratch, "next-"));
      run("roll-forward", ["--data", dir, "--output-dir", out]);
      return loadDiyaGlData(out);
    });
    expect(next.lines).toEqual(expected.lines);
    expect(next.book.accounts).toEqual(expected.book.accounts);
  }, 60000);

  it("report prints the same report", () => {
    const [printed, expected] = states().map((dir) => {
      const out = mkdtempSync(join(scratch, "report-"));
      run("report", ["--package", "ltd", "--data", dir, "--output-dir", out]);
      return readFileSync(join(out, "profit-loss-account.md"), "utf8");
    });
    expect(printed).toBe(expected);
  }, 60000);
});

describe("a tool that works its answer out at once", () => {
  it("gives the answer itself, with the book converted", () => {
    const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd"));
    expect(TOOLS.book.handler(createSession(), { book, lines })).toHaveProperty("retention");
  });
});
