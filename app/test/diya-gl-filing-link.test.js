// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-filing-link.test.js — the books page's filing link: a filing
// encoded into "#filing=..." reads back as the filing recordFiling takes; a
// link that names no known kind, carries a date that is not a date, a figure
// that is not a number, a VAT return without its nine boxes, or more than
// the length cap is refused with a message; and a VAT filing is compared box
// by box with the return the book derives for the same period.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { deriveVatReturn, vatReturnBox } from "../lib/derivations/index.js";
import { recordFiling } from "../lib/diya-gl-filings.js";
import "../../web/diya-gl.co.uk/public/filing-link.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const link = globalThis.DiyaGlFilingLink;
const engine = { deriveVatReturn, vatReturnBox };

const BOXES = { box1: 100, box2: 0, box3: 100, box4: 40, box5: 60, box6: 500, box7: 200, box8: 0, box9: 0 };
const VAT_FILING = {
  kind: "vat",
  periodStart: "2025-04-01",
  periodEnd: "2025-06-30",
  filedDate: "2025-08-01",
  reference: "123456789012",
  figures: BOXES,
};

function fragmentOf(sent) {
  return "#filing=" + Buffer.from(JSON.stringify(sent), "utf8").toString("base64url");
}

const decode = (hash) => link.decodeFiling(link.fragmentData(hash));

describe("the filing link", () => {
  it("reads back the filing it encodes, as recordFiling takes it", () => {
    const hash = link.encodeFiling(VAT_FILING);
    expect(hash.startsWith("#filing=")).toBe(true);
    expect(decode(hash)).toEqual(VAT_FILING);
    const accounts = { kind: "accounts", periodStart: "2025-04-01", periodEnd: "2026-03-31", filedDate: "2026-09-01" };
    expect(decode(link.encodeFiling(accounts))).toEqual(accounts);
  });

  it("reads the filing beside other fragment keys, and answers null when the hash carries none", () => {
    expect(decode("#view=year&" + link.encodeFiling(VAT_FILING).slice(1))).toEqual(VAT_FILING);
    expect(link.fragmentData("#book=abc")).toBeNull();
    expect(link.fragmentData("")).toBeNull();
  });

  it("refuses a link it cannot trust, saying why", () => {
    const sent = { kind: "vat", period: { periodStart: "2025-04-01", periodEnd: "2025-06-30" }, filedDate: "2025-08-01", figures: BOXES };
    expect(() => decode(fragmentOf({ ...sent, kind: "payroll" }))).toThrow("The filing link names no kind of filing this page records.");
    expect(() => decode(fragmentOf({ ...sent, period: { periodStart: "2025-02-30", periodEnd: "2025-06-30" } }))).toThrow(
      "The filing link's period is not two dates.",
    );
    expect(() => decode(fragmentOf({ ...sent, filedDate: "soon" }))).toThrow("The filing link's filed date is not a date.");
    expect(() => decode(fragmentOf({ ...sent, figures: { ...BOXES, box1: "100" } }))).toThrow(
      "The filing link's figure box1 is not a number.",
    );
    const { box9: _dropped, ...eight } = BOXES;
    expect(() => decode(fragmentOf({ ...sent, figures: eight }))).toThrow("A VAT filing link carries the nine boxes, box1 to box9.");
    expect(() => decode("#filing=" + "A".repeat(link.MAX_ENCODED_LENGTH + 1))).toThrow("The filing link is too long to read.");
    expect(() => decode("#filing=not-json")).toThrow("The filing link is not readable.");
  });

  it("cuts a reference longer than the text cap", () => {
    const sent = {
      kind: "accounts",
      period: { periodStart: "2025-04-01", periodEnd: "2026-03-31" },
      filedDate: "2026-09-01",
      reference: "R".repeat(500),
    };
    expect(decode(fragmentOf(sent)).reference).toHaveLength(200);
  });
});

describe("a VAT filing against the book", () => {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "ltd-vat"));

  it("shows no difference when the filed boxes are the boxes the book derives, and records", async () => {
    const { boxes } = await deriveVatReturn(book, lines, { periodEnd: "2025-06-30" });
    const filing = decode(link.encodeFiling({ ...VAT_FILING, figures: boxes }));
    expect(await link.differencesFromBook(engine, book, lines, filing)).toEqual({ error: null, differences: [] });
    expect(recordFiling(book, lines, filing)["diya-gl:filings"]).toEqual([filing]);
  });

  it("names each box that differs, with the filed and the derived figure", async () => {
    const { boxes } = await deriveVatReturn(book, lines, { periodEnd: "2025-06-30" });
    const filing = { ...VAT_FILING, figures: { ...boxes, box1: boxes.box1 + 10, box3: boxes.box3 + 10 } };
    expect(await link.differencesFromBook(engine, book, lines, filing)).toEqual({
      error: null,
      differences: [
        { box: "box1", label: "VAT due in the period on sales and other outputs", filed: boxes.box1 + 10, derived: boxes.box1 },
        { box: "box3", label: "Total VAT due", filed: boxes.box3 + 10, derived: boxes.box3 },
      ],
    });
  });

  it("says why when the book derives no return for the period, and compares nothing for other filings", async () => {
    const outside = await link.differencesFromBook(engine, book, lines, { ...VAT_FILING, periodEnd: "2030-06-30" });
    expect(outside.error).toMatch(/^This DIYA-GL book has no VAT period that ends on 30 June 2030\./);
    expect(
      await link.differencesFromBook(engine, book, lines, {
        kind: "accounts",
        periodStart: "2025-04-01",
        periodEnd: "2026-03-31",
        filedDate: "2026-09-01",
      }),
    ).toBeNull();
  });
});
