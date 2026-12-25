// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The browser's store converts a kept book that is not in the format of the engine's own writer.
// autosave.js states that format, so that a page with a book of today loads no engine for it.

import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildNewBook } from "../../app/lib/diya-gl-engine.js";

it("the store's format is the one that a new book has", () => {
  const source = readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public/autosave.js"), "utf8");
  const stated = source.match(/var FORMAT_VERSION = "([^"]+)";/)[1];
  const book = buildNewBook({ product: "se", businessName: "Alder Trading", yearEnd: "2027-04-05" });
  expect(book.documentInfo["diya-gl:formatVersion"]).toBe(stated);
});
