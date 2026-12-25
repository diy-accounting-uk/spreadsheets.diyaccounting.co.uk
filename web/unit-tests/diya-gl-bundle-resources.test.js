// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-bundle-resources.test.js
//
// What bundle-resources.js says when a file does not load: a year the site holds no rates for is
// named with the years it holds, and any other file asks for a reload.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserResourceLoader, coveredYearsOf } from "../diya-gl.co.uk/public/bundle-resources.js";

const STAMP = ["se-2020-2021", "se-2027-2028", "ltd-2020", "ltd-2027", "payroll-2020-2021", "payroll-2027-2028"]
  .map((name) => `"assets/data/${name}.toml",`)
  .join("\n");

let stamp;
beforeEach(() => {
  stamp = () => new Response(STAMP);
  vi.stubGlobal("fetch", async (url) => (url === "/build-stamp.js" ? stamp() : new Response("", { status: 404 })));
});
afterEach(() => vi.unstubAllGlobals());

const failure = (path) =>
  browserResourceLoader()
    .readText(path)
    .then(
      () => null,
      (error) => error.message,
    );

describe("the address of a file", () => {
  const addressOf = async (path) => {
    const asked = [];
    vi.stubGlobal("fetch", async (url) => (asked.push(url), new Response("x")));
    await browserResourceLoader().readText(path);
    return asked;
  };

  it("is the current templates' own for a template, and the assets' or the schemas' for the rest", async () => {
    expect(await addressOf("templates/ltd/Fixedassets.xlsx")).toEqual(["/assets/2/templates/ltd/Fixedassets.xlsx"]);
    expect(await addressOf("data/ltd-2026.toml")).toEqual(["/assets/data/ltd-2026.toml"]);
    expect(await addressOf("schema/diya-gl-book-v4.schema.json")).toEqual(["/schema/diya-gl-book-v4.schema.json"]);
  });
});

describe("the years the site holds", () => {
  it("are the first and the last of each regime in the site's own list", async () => {
    expect(await coveredYearsOf("se")).toEqual({ first: 2020, last: 2027 });
    expect(await coveredYearsOf("ltd")).toEqual({ first: 2020, last: 2027 });
  });
});

describe("a file that does not load", () => {
  it("names a later year, the years held and what to do", async () => {
    expect(await failure("data/se-2028-2029.toml")).toBe(
      "This site does not have the rates for the 2028 to 2029 tax year yet. " +
        "It has the rates from the 2020 to 2021 tax year to the 2027 to 2028 tax year. " +
        "Use an accounting year that ends in one of those years, or come back when the site has them.",
    );
    expect(await failure("data/payroll-2028-2029.toml")).toContain("the rates for the 2028 to 2029 tax year yet.");
    expect(await failure("data/ltd-2030.toml")).toContain("the rates for the financial year that starts on 1 April 2030 yet.");
  });

  it("does not promise a year before the first one", async () => {
    const message = await failure("data/ltd-2017.toml");
    expect(message).toContain("This site does not have the rates for the financial year that starts on 1 April 2017. It has");
    expect(message).toContain("or keep the spreadsheet that holds these records.");
  });

  it("asks for a reload for any other file, and for a year when the list cannot be read", async () => {
    const reload = /^This page could not load a file that it needs \(.* returned 404\)\. Reload the page to try again\.$/;
    expect(await failure("templates/meta.toml")).toMatch(reload);
    expect(await failure("data/se-2024-2025.toml")).toMatch(reload);
    stamp = () => new Response("", { status: 500 });
    expect(await failure("data/se-2028-2029.toml")).toMatch(reload);
  });
});
