// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

// submit-filings.js and submit-handoff.js are classic browser scripts that publish on window.
const read = (name) => readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public", name), "utf8");
const SOURCES = ["submit-handoff.js", "submit-filings.js"].map(read);
const VAT_ALONE = { kinds: ["vat"], accountSavesItself: false, handoffMaxCharacters: 32768 };

function pageWith(fetch, config = { submitOrigin: "https://submit.example/" }) {
  const window = { fetch, DIYA_GL_CLOUD_CONFIG: config, setTimeout: (work) => setTimeout(work, 5), clearTimeout };
  const sandbox = { window, AbortController, TextEncoder, btoa, atob };
  vm.createContext(sandbox);
  for (const source of SOURCES) vm.runInContext(source, sandbox);
  return window;
}
const answering = (file) => async () => ({ ok: true, json: async () => file });
const plain = (value) => JSON.parse(JSON.stringify(value));

describe("what Submit takes from a DIYA-GL book", () => {
  it("is a VAT return alone until Submit answers, then the kinds this page knows", async () => {
    const asked = [];
    const file = { formatVersion: 1, kinds: ["ct600", "vat", "a-later-kind"], accountSavesItself: true, laterField: 1 };
    const page = pageWith((url) => {
      asked.push(url);
      return answering(file)();
    });
    expect(plain(page.DiyaGlSubmitFilings.taken())).toEqual(VAT_ALONE);
    expect(page.DiyaGlSubmitFilings.heardFromSubmit()).toBe("nothing yet");
    const [first, second] = await Promise.all([page.DiyaGlSubmitFilings.ask(), page.DiyaGlSubmitFilings.ask()]);
    expect(plain(first)).toEqual({ kinds: ["vat", "ct600"], accountSavesItself: true, handoffMaxCharacters: 32768 });
    expect(second).toBe(first);
    expect(plain(page.DiyaGlSubmitFilings.taken())).toEqual(plain(first));
    expect(page.DiyaGlSubmitFilings.heardFromSubmit()).toBe("an answer");
    expect(asked).toEqual(["https://submit.example/diya-gl-filings.json"]);
  });

  it.each([
    ["a later formatVersion", answering({ formatVersion: 2, kinds: ["ct600"] })],
    ["a file with no kinds", answering({ formatVersion: 1 })],
    ["a file that is not an object", answering(null)],
    ["a file that does not read", async () => ({ ok: true, json: () => Promise.reject(new SyntaxError("not JSON")) })],
    ["no file", async () => ({ ok: false, json: async () => ({ formatVersion: 1, kinds: ["ct600"] }) })],
    ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    [
      "no answer in time",
      (url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))),
    ],
  ])("is a VAT return alone with %s", async (name, fetch) => {
    const { DiyaGlSubmitFilings: filings } = pageWith(fetch);
    expect(plain(await filings.ask())).toEqual(VAT_ALONE);
    expect(filings.heardFromSubmit()).toBe("no answer");
  });

  it("asks nothing in the offline runner, which has no Submit", async () => {
    const fetch = () => {
      throw new Error("asked");
    };
    const { DiyaGlSubmitFilings: filings } = pageWith(fetch, null);
    expect(plain(await filings.ask())).toEqual(VAT_ALONE);
    expect(filings.heardFromSubmit()).toBe("nothing yet");
  });

  it.each([
    [1_000_000, 1_000_000],
    [20_000, 20_000],
    [undefined, 32_768],
    ["1000000", 32_768],
    [null, 32_768],
    [0, 32_768],
    [-5, 32_768],
  ])("reads handoffMaxCharacters %s as %s", async (stated, read) => {
    const page = pageWith(answering({ formatVersion: 1, kinds: ["vat"], handoffMaxCharacters: stated }));
    expect(page.DiyaGlSubmitFilings.taken().handoffMaxCharacters).toBe(32_768);
    expect((await page.DiyaGlSubmitFilings.ask()).handoffMaxCharacters).toBe(read);
    expect(page.DiyaGlSubmitFilings.taken().handoffMaxCharacters).toBe(read);
  });

  it("does not read the account's field from anything but true", async () => {
    const page = pageWith(answering({ formatVersion: 1, kinds: ["vat"], accountSavesItself: "yes" }));
    expect((await page.DiyaGlSubmitFilings.ask()).accountSavesItself).toBe(false);
  });
});

describe("a filing whose form works out its figures from the book", () => {
  const { DiyaGlSubmitHandoff: handoff } = pageWith(answering({}));
  const period = { start: "2025-04-01", end: "2026-03-31" };
  const source = { sourceFileName: "book.json", packageVersion: "1.0.0" };

  it("sends the period, the book and no figures, and the id alone for a longer book", () => {
    const head = { ...handoff.bookHandoff("ct600", {}, period, source), bookId: "book-12345678", product: "ltd" };
    const short = handoff.encodeFragment({ ...head, bookDeflated: "AAAA" });
    const sent = JSON.parse(Buffer.from(short.slice("#books=".length), "base64url").toString("utf8"));
    expect(sent).toEqual({
      kind: "ct600",
      ...source,
      period: { periodStart: "2025-04-01", periodEnd: "2026-03-31" },
      bookId: "book-12345678",
      product: "ltd",
      bookDeflated: "AAAA",
    });
    expect(handoff.carriesBook(short)).toBe(true);
    expect(handoff.carriesBook(handoff.encodeFragment({ ...head, bookDeflated: "A".repeat(40000) }))).toBe(false);
  });

  it("carries a sample's mark, which Submit refuses", () => {
    expect(handoff.bookHandoff("ct600", { "diya-gl:sample": { scenario: "x" } }, period, source)["diya-gl:sample"]).toEqual({
      scenario: "x",
    });
  });

  it("is refused for a form that takes figures", () => {
    expect(() => handoff.bookHandoff("vat", {}, period, source)).toThrow("takes figures");
    expect(() => handoff.encodeFragment({ kind: "vat", ...source, period: {} })).toThrow("no figures");
  });
});
