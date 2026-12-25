// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-schema.test.js — Holds the published book and lines schemas to
// what the example books actually carry. Every book.toml and lines.jsonl
// under examples/ is validated against them, so a field or a code letter
// added to a fixture without being added to the schema fails here rather
// than being discovered by whoever downloads the schema and tries to
// validate their own book.

import { describe, it, expect } from "vitest";
import { parse as parseTOML } from "smol-toml";
import { build } from "esbuild";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { resolve, dirname, join, relative } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { buildNewBook } from "../lib/diya-gl-new-book.js";
import { addBankLine } from "../lib/diya-gl-edits.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import {
  validateBook,
  validateLines,
  useSchemas,
  useValidators,
  generateStandaloneValidatorSource,
  STANDALONE_VALIDATOR_NAMES,
} from "../lib/diya-gl-schema.js";
import { schemaVersionOf } from "../lib/app-resources.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { withLongCodes } from "../lib/diya-gl-v5.js";
import { inNumbers } from "./helpers/number-form.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const EXAMPLES_DIR = resolve(ROOT, "examples");
const SCHEMA_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema");

function findBookDirs(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...findBookDirs(path));
    else if (entry === "book.toml") found.push(dir);
  }
  return found.sort();
}

function readBook(dir) {
  return parseTOML(readFileSync(join(dir, "book.toml"), "utf8"));
}

function readLines(dir) {
  return readFileSync(join(dir, "lines.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

const bookDirs = findBookDirs(EXAMPLES_DIR);

describe("diya-gl schema", () => {
  it("finds the example books to validate", () => {
    expect(bookDirs.length).toBeGreaterThan(0);
    expect(bookDirs.map((dir) => relative(ROOT, dir))).toContain("examples/precision-code-ltd/full");
  });

  it.each(bookDirs.map((dir) => [relative(ROOT, dir), dir]))("validates %s", (_name, dir) => {
    const book = readBook(dir);
    const lines = readLines(dir);
    const bookResult = validateBook(book);
    const linesResult = validateLines(lines, book);
    expect([...bookResult.errors, ...linesResult.errors]).toEqual([]);
  });
});

describe("diya-gl schema, proved breakable", () => {
  const fullDir = join(EXAMPLES_DIR, "precision-code-ltd", "full");
  const book = readBook(fullDir);
  const lines = readLines(fullDir);

  it("rejects an extension field the schema does not declare", () => {
    const line = { ...lines[0], "diya-gl:notAField": "x" };
    const result = validateLines([line], book);
    expect(result.valid).toBe(false);
  });

  it("rejects a bank code outside the analysis columns", () => {
    const banked = lines.find((l) => l["diya-gl:bankCode"]);
    expect(validateLines([{ ...banked, "diya-gl:bankCode": "ZZ" }], book).valid).toBe(false);
    expect(validateLines([banked], book).valid).toBe(true);
  });

  it("declares every bank code the bank workbooks analyse", () => {
    const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, "diya-gl-lines-v2.schema.json"), "utf8"));
    const declared = new Set(schema.properties["diya-gl:bankCode"].enum);
    for (const code of ["BB", "BS", "BC", "BD", "DR", "CR", "K", "LDR", "LCR", "RV", "RC", "RT", "RP", "W", "B", "J", "DV", "DL", "X"]) {
      expect(declared, code).toContain(code);
    }
  });

  it("declares every field the example books carry, in the lines schema of each book's own version", () => {
    const undeclared = new Set();
    for (const dir of bookDirs) {
      const version = schemaVersionOf(readBook(dir));
      const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, `diya-gl-lines-${version}.schema.json`), "utf8"));
      const declared = new Set(Object.keys(schema.properties));
      for (const line of readLines(dir)) for (const key of Object.keys(line)) if (!declared.has(key)) undeclared.add(key);
    }
    expect([...undeclared]).toEqual([]);
  });

  it("requires debitCreditCode on a journal line", () => {
    const journalLine = lines.find((l) => l.sourceJournalID === "journal");
    expect(journalLine.debitCreditCode).toBeDefined();
    const { debitCreditCode, ...withoutSign } = journalLine;
    expect(validateLines([withoutSign], book).valid).toBe(false);
  });

  it("rejects a line posting to an account the book does not declare", () => {
    const line = { ...lines[0], accountMainID: "9999" };
    const result = validateLines([line], book);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain('accountMainID "9999" is not declared');
  });

  it("rejects a hire purchase line naming an agreement the book does not declare", () => {
    const hpLine = lines.find((l) => l["diya-gl:hpAgreement"]);
    expect(hpLine).toBeDefined();
    const bookWithHp = {
      ...book,
      hpAgreements: [
        {
          agreementID: hpLine["diya-gl:hpAgreement"],
          amountFinanced: 13000,
          adminCharges: 200,
          totalInterest: 1800,
          termMonths: 20,
          startDate: "2025-06-01",
        },
      ],
    };
    expect(validateLines([hpLine], bookWithHp).valid).toBe(true);
    const result = validateLines([{ ...hpLine, "diya-gl:hpAgreement": "HP-NOT-DECLARED" }], bookWithHp);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain("does not match any hpAgreements[].agreementID");
  });

  it("rejects an asset purchase naming a fixed asset the book does not declare", () => {
    const line = { ...lines[0], "diya-gl:assetID": "ASSET-NOT-DECLARED" };
    const bookWithAssets = { ...book, fixedAssets: [{ assetID: "ASSET-0001", class: "computerTechnology", cost: 1000 }] };
    expect(validateLines([line], bookWithAssets).valid).toBe(false);
    const matching = { ...line, "diya-gl:assetID": "ASSET-0001" };
    expect(validateLines([matching], bookWithAssets).valid).toBe(true);
  });

  it("rejects a dividend payment naming a member the book does not declare", () => {
    const line = { ...lines[0], "diya-gl:memberID": "MEMBER-NOT-DECLARED" };
    const bookWithMembers = { ...book, members: [{ memberID: "MEM-0001", name: "Carol Smith", shares: 60 }] };
    expect(validateLines([line], bookWithMembers).valid).toBe(false);
    const matching = { ...line, "diya-gl:memberID": "MEM-0001" };
    expect(validateLines([matching], bookWithMembers).valid).toBe(true);
  });

  it("rejects a book carrying a table the schema does not declare", () => {
    const withStrayTable = { ...book, notATable: { anything: 1 } };
    expect(validateBook(withStrayTable).valid).toBe(false);
    expect(validateBook(book).valid).toBe(true);
  });
});

// The browser bundle validates with functions ajv's standalone code
// generator built ahead of time (scripts/build-diya-gl-bundle.mjs), because
// ajv.compile() reaches `new Function`, which the production CSP forbids.
// This proves that path agrees with the runtime-compiled one it replaces:
// same verdict, same errors, on a book and lines fixture that pass and on
// one crafted to fail, for a v2, a v3, a v4 and a v5 book.
describe("diya-gl schema, the standalone-generated validators agree with the runtime-compiled ones", () => {
  const readSchema = (name) => JSON.parse(readFileSync(join(SCHEMA_DIR, name), "utf8"));
  const schemas = {
    v2: { book: readSchema("diya-gl-book-v2.schema.json"), lines: readSchema("diya-gl-lines-v2.schema.json") },
    v3: { book: readSchema("diya-gl-book-v3.schema.json"), lines: readSchema("diya-gl-lines-v3.schema.json") },
    v4: { book: readSchema("diya-gl-book-v4.schema.json"), lines: readSchema("diya-gl-lines-v4.schema.json") },
    v5: { book: readSchema("diya-gl-book-v5.schema.json"), lines: readSchema("diya-gl-lines-v5.schema.json") },
  };
  const fullDir = join(EXAMPLES_DIR, "precision-code-ltd", "full");
  const fullBook = readBook(fullDir);
  const { book: numbered, lines: v2Lines } = inNumbers(fullBook, readLines(fullDir));
  // A v2 book states no class and no concept on its accounts.
  const withoutClasses = (table) =>
    Object.fromEntries(
      Object.entries(table).map(([id, { "diya-gl:accountClass": _class, "diya-gl:summaryConcept": _concept, ...account }]) => [
        id,
        account,
      ]),
    );
  const v2Book = {
    ...numbered,
    documentInfo: { ...numbered.documentInfo, "diya-gl:formatVersion": "diya-gl/2" },
    accounts: Object.fromEntries(Object.entries(numbered.accounts).map(([name, table]) => [name, withoutClasses(table)])),
  };
  const v3Book = {
    ...v2Book,
    "documentInfo": { ...v2Book.documentInfo, "diya-gl:formatVersion": "diya-gl/3" },
    "diya-gl:statementBalances": { [Object.keys(v2Book.accounts.bank)[0]]: [{ date: "2025-04-30", balance: 100 }] },
  };
  const v3Lines = v2Lines.map((line) => ({ ...line, entryType: "standard" }));
  const v4Book = { ...v3Book, documentInfo: { ...v3Book.documentInfo, "diya-gl:formatVersion": "diya-gl/4" } };
  const v4Lines = v3Lines.map((line) => (line.documentReference === "JNL-001" ? { ...line, "diya-gl:reverseOn": "2026-04-01" } : line));
  const v5Book = {
    ...fullBook,
    "documentInfo": { ...fullBook.documentInfo, "diya-gl:formatVersion": "diya-gl/5" },
    "diya-gl:statementBalances": { "current-account": [{ date: "2025-04-30", balance: 100 }] },
  };
  const { lines: v5Lines } = withLongCodes(v4Book, v4Lines);

  // generateStandaloneValidatorSource() emits a module with a bare
  // require("ajv-formats/dist/formats") for its format checks - the same
  // thing the books bundle resolves at build time. esbuild does the same
  // resolution here, into a real ES module on disk that import() can load.
  async function loadGeneratedValidators() {
    const source = generateStandaloneValidatorSource(schemas);
    const result = await build({
      stdin: { contents: source, resolveDir: ROOT, loader: "js" },
      bundle: true,
      format: "esm",
      platform: "node",
      write: false,
    });
    const dir = mkdtempSync(join(tmpdir(), "diya-gl-schema-standalone-"));
    const file = join(dir, "generated-validators.mjs");
    writeFileSync(file, result.outputFiles[0].text);
    try {
      const generated = await import(pathToFileURL(file).href);
      return Object.fromEntries(
        Object.entries(STANDALONE_VALIDATOR_NAMES).map(([version, names]) => [
          version,
          { book: generated[names.book], lines: generated[names.lines] },
        ]),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Every verdict both paths give: each book and its lines, and the same
  // book and a line each crafted to fail.
  function verdicts() {
    return [
      [v2Book, v2Lines],
      [v3Book, v3Lines],
      [v4Book, v4Lines],
      [v5Book, v5Lines],
    ].map(([book, lines]) => ({
      validBook: validateBook(book),
      validLines: validateLines(lines, book),
      invalidBook: validateBook({ ...book, notATable: { anything: 1 } }),
      invalidLines: validateLines([{ ...lines[0], "diya-gl:notAField": "x" }], book),
    }));
  }

  it.each(["v2", "v3", "v4", "v5"])("the generator exports the %s validators", async (version) => {
    const generated = await loadGeneratedValidators();
    expect(typeof generated[version].book).toBe("function");
    expect(typeof generated[version].lines).toBe("function");
  });

  it("validates a v2, a v3, a v4 and a v5 book and their lines identically through both paths", async () => {
    useSchemas(schemas);
    const runtime = verdicts();

    useValidators(await loadGeneratedValidators());
    const generated = verdicts();

    // Restore the runtime-compiled path, so every other test in this file
    // (and any test file sharing this worker) validates with it.
    useSchemas(schemas);

    for (const [index, version] of ["v2", "v3", "v4", "v5"].entries()) {
      expect(runtime[index].validBook.errors, `the ${version} fixture book validates`).toEqual([]);
      expect(runtime[index].validLines.errors, `the ${version} fixture lines validate`).toEqual([]);
      expect(runtime[index].invalidBook.valid, `the crafted ${version} book fails`).toBe(false);
      expect(runtime[index].invalidLines.valid, `the crafted ${version} line fails`).toBe(false);
    }
    expect(generated).toEqual(runtime);
  }, 30000);

  it("refuses schemas that leave a version out", () => {
    expect(() => useSchemas({ v2: schemas.v2 })).toThrow("v3 is missing");
    expect(() => useSchemas({ v2: schemas.v2, v3: schemas.v3 })).toThrow("v4 is missing");
    expect(() => useSchemas({ v2: schemas.v2, v3: schemas.v3, v4: schemas.v4 })).toThrow("v5 is missing");
    expect(() => generateStandaloneValidatorSource({ v3: schemas.v3 })).toThrow("v2 is missing");
  });
});

describe("diya-gl schema, opening balances below nil", () => {
  const rates = (name) => parseTOML(readFileSync(resolve(ROOT, "app", "data", `${name}.toml`), "utf8"));
  const withOpening = (openingBalances) => ({ ...readBook(resolve(EXAMPLES_DIR, "precision-code-ltd", "full")), openingBalances });

  it("accepts the book a roll forward writes after a payment with no invoice behind it", () => {
    const book = buildNewBook({ product: "ltd", businessName: "Early Payer Ltd", yearEnd: "2023-03-31" }, rates("ltd-2022"));
    const lines = addBankLine(book, [], {
      line: {
        "entryNumber": "TXN-0001",
        "sourceJournalID": "bank",
        "postingDate": "2022-04-01",
        "accountMainID": "current-account",
        "debitCreditCode": "C",
        "amount": 0.01,
        "documentType": "bank-statement",
        "documentReference": "BNK-1",
        "detailComment": "Supplier",
        "taxCode": "OS",
        "taxRate": 0,
        "diya-gl:bankCode": "CR",
        "diya-gl:bankAccountID": "current-account",
      },
    });
    const rolled = rollForward(book, lines, rates("ltd-2023"));
    expect(rolled.book.openingBalances.tradeCreditors).toBe(-0.01);
    expect(validateBook(rolled.book).errors).toEqual([]);
  });

  it.each(["tradeDebtors", "tradeCreditors", "longTermDebtors"])("accepts a negative %s", (name) => {
    expect(validateBook(withOpening({ [name]: -25.5 })).errors).toEqual([]);
  });

  it("still refuses a negative stock figure", () => {
    expect(validateBook(withOpening({ stock: -1 })).errors).toEqual(["book/openingBalances/stock must be >= 0"]);
  });
});

describe("a partnership or LLP book's partners register", () => {
  const { book, lines } = loadDiyaGlData(resolve(EXAMPLES_DIR, "brickwork-pro", "se-nonvat"));
  const PARTNERS = [
    {
      partnerID: "P1",
      name: "Ada Mason",
      profitShare: 60,
      salary: 12000,
      interestOnCapitalRate: 5,
      capitalOpening: 10000,
      currentOpening: -250,
    },
    { partnerID: "P2", name: "Ben Slater", profitShare: 40, utr: "1234567890", nino: "AB123456C", appointedDate: "2025-10-01" },
  ];
  const as = (structure, partners = PARTNERS) => ({
    ...book,
    entityInformation: { ...book.entityInformation, "diya-gl:businessStructure": structure },
    ...(partners && { partners }),
  });
  const drawing = lines.find((line) => line["diya-gl:bankCode"] === "DL");
  const withPartner = (partnerID) => lines.map((line) => (line === drawing ? { ...line, "diya-gl:partnerID": partnerID } : line));

  it("validates on a partnership and on an LLP, and an LLP member's designation and capital class", () => {
    expect(validateBook(as("partnership")).errors).toEqual([]);
    const llp = as("llp", [
      { ...PARTNERS[0], designatedMember: true, capitalClass: "equity" },
      { ...PARTNERS[1], designatedMember: true },
    ]);
    expect(validateBook(llp).errors).toEqual([]);
    expect(validateBook(as("soleTrader", null)).errors).toEqual([]);
  });

  it("refuses a register on a sole trader's book, with the field absent or soleTrader", () => {
    expect(validateBook({ ...book, partners: PARTNERS }).errors).toEqual([
      'partners: a partners register needs entityInformation diya-gl:businessStructure "partnership" or "llp", got none',
    ]);
    expect(validateBook(as("soleTrader")).valid).toBe(false);
  });

  it("refuses a business structure on a book that is not Self Employed", () => {
    const { book: company } = loadDiyaGlData(resolve(EXAMPLES_DIR, "brickwork-pro", "ltd-nonvat"));
    const entityInformation = { ...company.entityInformation, "diya-gl:businessStructure": "partnership" };
    expect(validateBook({ ...company, entityInformation }).errors).toEqual([
      'entityInformation: diya-gl:businessStructure belongs to a SelfEmployed book, got diya-gl:product "Company"',
    ]);
  });

  it("refuses an LLP member's designation or capital class on a partnership", () => {
    const partnership = as("partnership", [
      { ...PARTNERS[0], designatedMember: true },
      { ...PARTNERS[1], capitalClass: "debt" },
    ]);
    expect(validateBook(partnership).errors).toEqual([
      "partners[0]: designatedMember belongs to an LLP member, and this book is not an LLP",
      "partners[1]: capitalClass belongs to an LLP member, and this book is not an LLP",
    ]);
  });

  it("refuses an unknown structure, a share over 100, a missing share and a malformed UTR", () => {
    expect(validateBook(as("company")).valid).toBe(false);
    expect(validateBook(as("partnership", [{ ...PARTNERS[0], profitShare: 101 }])).valid).toBe(false);
    const { profitShare, ...noShare } = PARTNERS[0];
    expect(validateBook(as("partnership", [noShare])).valid).toBe(false);
    expect(validateBook(as("partnership", [{ ...PARTNERS[1], utr: "12345" }])).valid).toBe(false);
  });

  it("checks a line's partnerID against the register", () => {
    expect(validateLines(withPartner("P1"), as("partnership")).errors).toEqual([]);
    const unknown = validateLines(withPartner("P9"), as("partnership"));
    expect(unknown.errors).toEqual([
      `line ${lines.indexOf(drawing) + 1} (${drawing.entryNumber}): diya-gl:partnerID "P9" does not match any partners[].partnerID in book.toml`,
    ]);
  });
});

describe("the property register", () => {
  const params = { product: "se", businessName: "Lark Lane", yearEnd: "2027-04-05", property: ["foreign"] };
  const withProperties = (...properties) => ({ ...buildNewBook(params), "diya-gl:properties": properties });
  const gite = { propertyRef: "gite", name: "Le Gite", location: "foreign", countryCode: "FRA" };
  const flat = { propertyRef: "flat", name: "Flat 2", location: "uk", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 };

  it("takes a UK and a foreign property, and a line that names one", () => {
    const book = withProperties({ ...gite, hmrcPropertyId: "8e8b8450-dc1b-4360-8109-7067337b42cb" }, flat);
    expect(validateBook(book)).toMatchObject({ valid: true });
    const line = {
      entryNumber: "P-1",
      sourceJournalID: "sales",
      postingDate: "2026-05-01",
      accountMainID: "foreign-property-rents-and-other-receipts",
      amount: 10,
    };
    expect(validateLines([{ ...line, "diya-gl:propertyRef": "gite" }], book).errors).toEqual([]);
    expect(validateLines([{ ...line, "diya-gl:propertyRef": "villa" }], book).errors).toEqual([
      'line 1 (P-1): diya-gl:propertyRef "villa" does not match any diya-gl:properties[].propertyRef in book.toml',
    ]);
  });

  it.each([
    ["a foreign property with no country", { ...gite, countryCode: undefined }],
    ["a country that is not three letters", { ...gite, countryCode: "FR" }],
    ["a UK property with a country", { ...flat, countryCode: "GBR" }],
    ["a share of a property let alone", { ...flat, jointlyLet: false }],
    ["a share over the whole", { ...flat, share: 1.5 }],
  ])("refuses %s", (_, property) => {
    expect(validateBook(withProperties(JSON.parse(JSON.stringify(property)))).valid).toBe(false);
  });

  it("refuses one propertyRef for two properties", () => {
    expect(validateBook(withProperties(gite, { ...gite, name: "Second" })).errors).toEqual([
      'diya-gl:properties: propertyRef "gite" is declared more than once',
    ]);
  });
});
