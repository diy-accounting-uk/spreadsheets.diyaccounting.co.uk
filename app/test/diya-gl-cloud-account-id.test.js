// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test/diya-gl-cloud-account-id.test.js
//
// The id the first save to the account gives a DIYA-GL book (cloud.js accountTargetFor): a near
// duplicate in the account wins, then the book's own UUID v4 id, so a VAT receipt's
// ?open=<bookId> link finds the account copy, then a new id.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLOUD = readFileSync(resolve(ROOT, "web", "diya-gl.co.uk", "public", "cloud.js"), "utf8");

function functionSource(name) {
  const start = CLOUD.indexOf("function " + name + "(");
  if (start < 0) throw new Error("cloud.js has no function " + name);
  let depth = 0;
  for (let at = CLOUD.indexOf("{", start); at < CLOUD.length; at++) {
    if (CLOUD[at] === "{") depth++;
    else if (CLOUD[at] === "}" && --depth === 0) return CLOUD.slice(start, at + 1);
  }
  throw new Error("function " + name + " does not close");
}

function varSource(name) {
  const match = new RegExp(`var ${name} = [^\\n]*;`).exec(CLOUD);
  if (!match) throw new Error("cloud.js has no var " + name);
  return match[0];
}

const accountTargetFor = new Function(
  [varSource("UUID_V4"), functionSource("accountTargetFor")].join("\n") + "\nreturn accountTargetFor;",
)();

const ARRIVED = "3f2b8c1e-9d4a-4b6f-8e2d-7a1c5b9e0f42";
const FRESH = "c7e1a0d2-5b3f-4e8a-9c6d-1f2e3a4b5c6d";

describe("accountTargetFor", () => {
  it("keeps the UUID v4 id the book arrived with as a new account book", () => {
    expect(accountTargetFor([], undefined, ARRIVED, FRESH)).toEqual({ bookId: ARRIVED, ifMatch: null, isNew: true });
  });

  it("updates the account book that already holds the book's own id", () => {
    const books = [{ bookId: ARRIVED, latestETag: '"v3"' }];
    expect(accountTargetFor(books, undefined, ARRIVED, FRESH)).toEqual({ bookId: ARRIVED, ifMatch: '"v3"', isNew: false });
  });

  it("gives a book whose id is not a UUID v4 a new id", () => {
    expect(accountTargetFor([], undefined, "book-lx2k9a-4f8e2c1d", FRESH)).toEqual({ bookId: FRESH, ifMatch: null, isNew: true });
    expect(accountTargetFor([], undefined, null, FRESH)).toEqual({ bookId: FRESH, ifMatch: null, isNew: true });
    expect(accountTargetFor([], undefined, "3f2b8c1e-9d4a-1b6f-8e2d-7a1c5b9e0f42", FRESH).bookId).toBe(FRESH);
  });

  it("saves over a near duplicate in the account before the book's own id", () => {
    const duplicate = { bookId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", latestETag: '"v7"' };
    expect(accountTargetFor([duplicate], duplicate, ARRIVED, FRESH)).toEqual({ bookId: duplicate.bookId, ifMatch: '"v7"', isNew: false });
  });
});
