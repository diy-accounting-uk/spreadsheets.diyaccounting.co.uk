// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/diya-gl-link-hosts.test.js
//
// link-hosts.js is a classic browser script; it runs here in a bare context
// the way the page runs it.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";

let checkBookUrl;
let submitHosts;

beforeAll(() => {
  const context = createContext({ URL });
  context.window = context;
  const file = resolve(process.cwd(), "web/diya-gl.co.uk/public/link-hosts.js");
  runInContext(readFileSync(file, "utf8"), context, { filename: file });
  checkBookUrl = context.DiyaGlLinkHosts.checkBookUrl;
  submitHosts = [...context.DiyaGlLinkHosts.SUBMIT_HOSTS];
});

describe("checkBookUrl accepts", () => {
  it.each([
    "https://d2hg4qibpn6ch3.cloudfront.net/books/a.zip",
    "https://chat-with-diya-gl-data-bucket-1a2b3c4d.s3.eu-west-2.amazonaws.com/a.zip?X-Amz-Signature=abc",
    "https://chat-with-diya-gl-data.s3.amazonaws.com/a.zip",
    "http://127.0.0.1:8123/book.zip",
    "http://localhost:3000/book.json",
    "https://submit.diyaccounting.co.uk/api/v1/book-link/abc123?expires=1765300000&signature=def",
    "https://ci.submit.diyaccounting.co.uk/api/v1/book-link/abc123?signature=def",
    "https://ci-set1.submit.diyaccounting.co.uk/api/v1/book-link/abc123",
    "https://ci-set2.submit.diyaccounting.co.uk/api/v1/book-link/abc123",
  ])("%s", (url) => {
    expect(checkBookUrl(url)).toEqual({ ok: true, url: new URL(url).href });
  });
});

describe("checkBookUrl refuses, naming where books open from", () => {
  it.each([
    "https://example.com/x.zip",
    "http://d2hg4qibpn6ch3.cloudfront.net/a.zip",
    "https://evil.s3.eu-west-2.amazonaws.com/a.zip",
    "https://chat-with-diya-gl-data.s3.us-east-1.amazonaws.com/a.zip",
    "https://chat-with-diya-gl-data.s3.eu-west-2.amazonaws.com.evil.example/a.zip",
    "https://xchat-with-diya-gl-data.s3.eu-west-2.amazonaws.com/a.zip",
    "https://d2hg4qibpn6ch3.cloudfront.net@evil.example/a.zip",
    "https://user:pw@d2hg4qibpn6ch3.cloudfront.net/a.zip",
    "https://amazonaws.com/a.zip",
    "https://127.0.0.1.evil.example/a.zip",
    "http://submit.diyaccounting.co.uk/api/v1/book-link/abc123",
    "https://submit.diyaccounting.co.uk.evil.example/a.zip",
    "https://evil-submit.diyaccounting.co.uk/a.zip",
    "https://ci-set3.submit.diyaccounting.co.uk/a.zip",
    "https://user:pw@submit.diyaccounting.co.uk/a.zip",
    "ftp://127.0.0.1/a.zip",
    "javascript:alert(1)",
    "not a url",
    "",
  ])("%j", (url) => {
    const result = checkBookUrl(url);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("opens DIYA-GL books only from");
  });
});

describe("the Submit hosts a book link may name", () => {
  it("are the prod Submit host and the ci hosts the non-prod connect-src adds", () => {
    const headers = JSON.parse(readFileSync(resolve(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"), "utf8"));
    const ciHosts = headers.nonProdConnectSrc.map((origin) => new URL(origin).hostname);
    expect(submitHosts).toEqual(["submit.diyaccounting.co.uk", ...ciHosts]);
    expect(headers.contentSecurityPolicy).toContain("connect-src 'self'");
    expect(headers.contentSecurityPolicy).toContain("https://submit.diyaccounting.co.uk");
  });

  it("name Submit in the refusal", () => {
    expect(checkBookUrl("https://example.com/x.zip").message).toContain("submit.diyaccounting.co.uk");
  });
});
