// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-v3.test.js — a book read as v2 takes v3's migration in memory:
// the marker, each account's class and, for a Company account, its concept,
// and the GL posting status words; and every writer writes the current
// format, diya-gl/5, with those classes and concepts.

import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { parse as parseTOML } from "smol-toml";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { lineAsV3, migrateToV3, withAccountClasses } from "../lib/diya-gl-v3.js";
import { FORMAT_VERSION_V5, bookAsV5, migrateToV5, stampV5 } from "../lib/diya-gl-v5.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { writeBookJson, writeDiyaGlZip } from "../lib/diya-gl-interchange.js";
import { buildFileReportDocument } from "../bin/export.js";
import { productModule } from "../lib/products.js";
import { PROVENANCE_DATA } from "../lib/provenance-data.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FULL_DIR = resolve(ROOT, "examples", "precision-code-ltd", "full");
const SP_SIXTY_BST_DIR = resolve(ROOT, "examples", "sp-sixty-driving", "bst");

const v2Book = (accounts) => ({
  documentInfo: { periodCoveredStart: "2025-04-01", periodCoveredEnd: "2026-03-31" },
  entityInformation: { "diya-gl:product": "Company" },
  accounts,
});

describe("the format a writer stamps", () => {
  it("is diya-gl/5", () => {
    expect(PROVENANCE_DATA.formatVersion).toBe(FORMAT_VERSION_V5);
    expect(FORMAT_VERSION_V5).toBe("diya-gl/5");
  });
});

describe("migrateToV3", () => {
  it("marks the book diya-gl/3 and gives each declared account its class and concept", () => {
    const { book } = migrateToV3(
      v2Book({
        sales: { "sales-product-a": { accountMainDescription: "Sales" } },
        bank: { "current-account": { accountMainDescription: "Bank" } },
      }),
      [],
    );
    expect(book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/3");
    expect(book.accounts.sales["sales-product-a"]).toEqual({
      "accountMainDescription": "Sales",
      "diya-gl:accountClass": "income",
      "diya-gl:summaryConcept": "TurnoverRevenue",
    });
    expect(book.accounts.bank["current-account"]).toMatchObject({
      "diya-gl:accountClass": "asset",
      "diya-gl:summaryConcept": "CashBankOnHand",
    });
  });

  it("gives an account that a book names by number its class and concept on the way to diya-gl/5", () => {
    const { book } = migrateToV5(v2Book({ sales: { 4000: { accountMainDescription: "Sales" } } }), []);
    expect(book.accounts.sales).toEqual({
      "sales-product-a": {
        "accountMainDescription": "Sales",
        "diya-gl:accountClass": "income",
        "diya-gl:summaryConcept": "TurnoverRevenue",
      },
    });
  });

  it("reads v2's draft as proposed and voided as cancelled, and leaves posted and an unstated status alone", () => {
    const lines = [{ postingStatus: "draft" }, { postingStatus: "voided" }, { postingStatus: "posted" }, {}];
    expect(migrateToV3(v2Book({}), lines).lines).toEqual([
      { postingStatus: "proposed" },
      { postingStatus: "cancelled" },
      { postingStatus: "posted" },
      {},
    ]);
    expect(lineAsV3({ postingStatus: "draft" })).toEqual({ postingStatus: "proposed" });
  });

  it("returns a diya-gl/3 book and its lines as they are", () => {
    const book = { ...v2Book({}), documentInfo: { "diya-gl:formatVersion": "diya-gl/3" } };
    const lines = [{ postingStatus: "proposed" }];
    const migrated = migrateToV3(book, lines);
    expect(migrated.book).toBe(book);
    expect(migrated.lines).toBe(lines);
  });

  it("states £1 on each member of a book that predates the nominal value", () => {
    const { book } = migrateToV3({ ...v2Book({}), members: [{ memberID: "M1", name: "A", shares: 100 }] }, []);
    expect(book.members).toEqual([{ memberID: "M1", name: "A", shares: 100, nominalValue: 1 }]);
  });
});

describe("withAccountClasses", () => {
  it("keeps a class or concept the book already states, and leaves an account the table does not know without one", () => {
    const book = withAccountClasses(
      v2Book({
        sales: {
          "sales-product-a": {
            "accountMainDescription": "Sales",
            "diya-gl:accountClass": "expense",
            "diya-gl:summaryConcept": "CostSales",
          },
        },
        purchases: { 8888: { accountMainDescription: "Unknown" } },
      }),
    );
    expect(book.accounts.sales["sales-product-a"]).toMatchObject({
      "diya-gl:accountClass": "expense",
      "diya-gl:summaryConcept": "CostSales",
    });
    expect(book.accounts.purchases["8888"]).toEqual({ accountMainDescription: "Unknown" });
  });

  it("states no concept on a sole trader's account", () => {
    const book = withAccountClasses({
      ...v2Book({ sales: { "sales-product-a": { accountMainDescription: "Sales" } } }),
      entityInformation: { "diya-gl:product": "SelfEmployed" },
    });
    expect(book.accounts.sales["sales-product-a"]).toEqual({ "accountMainDescription": "Sales", "diya-gl:accountClass": "income" });
  });

  it("classes a Basic Sole Trader book on the Taxi Driver chart by that chart", () => {
    const { book } = loadDiyaGlData(SP_SIXTY_BST_DIR);
    expect(book.accounts.purchases["legal-and-professional"]["diya-gl:accountClass"]).toBe("expense");
  });
});

describe("a book saved again", () => {
  const { book, lines } = loadDiyaGlData(FULL_DIR);
  const report = buildFileReportDocument(book, lines, "ltd", productModule("ltd"));

  it("is written as v5 by the zip writer and validates against v5", async () => {
    const zip = await JSZip.loadAsync(await writeDiyaGlZip({ book, lines, report }));
    const written = parseTOML(await zip.file("book.toml").async("string"));
    expect(written.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(written.accounts.sales["sales-product-a"]["diya-gl:accountClass"]).toBe("income");
    expect(validateBook(written).errors).toEqual([]);
  });

  it("is written as v5 by the JSON writer and validates against v5", () => {
    const document = JSON.parse(writeBookJson(book, lines));
    expect(document.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(validateBook(document.book).errors).toEqual([]);
    expect(validateLines(document.lines, document.book).errors).toEqual([]);
  });

  it("stamps a book a writer builds without classes", () => {
    const stamped = stampV5(v2Book({ sales: { "sales-product-a": { accountMainDescription: "Sales" } } }));
    expect(stamped.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
    expect(stamped.accounts.sales["sales-product-a"]["diya-gl:accountClass"]).toBe("income");
    expect(bookAsV5(v2Book({})).documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
  });
});
