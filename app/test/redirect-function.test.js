// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// redirect-function.test.js — the CloudFront function each site's
// redirects.toml compiles to answers a request the way the TOML says.

import { beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

const ROOT = resolve(import.meta.dirname, "..", "..");
const FORMAT_PAGE = "https://diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk/spec.html";

function handlerOf(site, dir) {
  execFileSync(process.execPath, ["scripts/build-spreadsheets-redirects.cjs", "--site", site], { cwd: ROOT, stdio: "pipe" });
  const source = readFileSync(resolve(ROOT, "web", dir, "redirect-function.js"), "utf8");
  const handler = vm.runInNewContext(`${source}\nhandler;`);
  return (host, uri) => handler({ request: { uri, headers: { host: { value: host } } } });
}

const location = (response) => [response.statusCode, response.headers.location?.value];

describe("the diya-gl site's redirect function", () => {
  let request;
  beforeAll(() => {
    request = handlerOf("diya-gl", "diya-gl.co.uk");
  });

  it.each(["diya-gl.co.uk", "ci.diya-gl.co.uk"])("sends /spec.html on %s to the format page's whole address", (host) => {
    expect(location(request(host, "/spec.html"))).toEqual([301, FORMAT_PAGE]);
  });

  it("passes the site's own pages through", () => {
    expect(request("diya-gl.co.uk", "/ltd.html").uri).toBe("/ltd.html");
  });

  it("sends an alternate host to the apex first", () => {
    expect(location(request("www.diya-gl.com", "/bst.html"))).toEqual([301, "https://diya-gl.co.uk/bst.html"]);
  });
});

describe("the spreadsheets site's redirect function", () => {
  let request;
  beforeAll(() => {
    request = handlerOf("spreadsheets", "spreadsheets.diyaccounting.co.uk");
  });

  it("sends the format page's old address to the format page in one step", () => {
    expect(location(request("spreadsheets.diyaccounting.co.uk", "/diya-gl.html"))).toEqual([301, FORMAT_PAGE]);
  });

  it.each(["", "bst/", "se/", "ltd/", "taxi/", "payslip/"])("serves the page of guides/%s at the folder's address", (folder) => {
    const host = "spreadsheets.diyaccounting.co.uk";
    expect(request(host, `/guides/${folder}`).uri).toBe(`/guides/${folder}index.html`);
    expect(location(request(host, `/guides/${folder}`.replace(/\/$/, "")))).toEqual([301, `https://${host}/guides/${folder}`]);
    expect(request(host, "/guides/bst.html").uri).toBe("/guides/bst.html");
  });

  it("keeps a redirect to another site of the estate on that environment's host", () => {
    expect(location(request("ci-spreadsheets.diyaccounting.co.uk", "/books/bst.html"))).toEqual([301, "https://ci.diya-gl.co.uk/bst.html"]);
  });
});
