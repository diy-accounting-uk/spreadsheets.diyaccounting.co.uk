// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// app-resources-template-fetch.test.js — a packaged install has no
// app/templates, so the resource loader takes a template from the site,
// states the terms it comes under once, and keeps it in its own cache, which
// the site then confirms by ETag -- one cache per package version and source
// host, since a template an older version cached writes a package the current
// reader's anchors refuse.

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createServer } from "http";
import { createHash } from "crypto";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const TEMPLATE_BODY = 'spreadsheet = "bst-excel.xlsx"\n';
const VERSION = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"), "utf8")).version;

describe("a template the installed engine has no local copy of", () => {
  let server;
  let served;
  let requested;
  let appDir;
  let cacheDir;
  let sourceHost;

  beforeAll(async () => {
    requested = [];
    served = TEMPLATE_BODY;
    server = createServer((request, response) => {
      requested.push(request.url);
      const etag = `"${createHash("md5").update(served).digest("hex")}"`;
      if (request.headers["if-none-match"] === etag) {
        response.writeHead(304, { etag });
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/plain", etag });
      response.end(served);
    });
    await new Promise((ready) => server.listen(0, "127.0.0.1", ready));

    const scratch = mkdtempSync(resolve(tmpdir(), "diya-gl-template-fetch-"));
    appDir = resolve(scratch, "app");
    cacheDir = resolve(scratch, "cache");
    mkdirSync(appDir, { recursive: true });

    process.env.DIYA_GL_TEMPLATE_SOURCE = `http://127.0.0.1:${server.address().port}/diya-gl/assets/`;
    sourceHost = `127.0.0.1_${server.address().port}`;
    process.env.XDG_CACHE_HOME = cacheDir;
  });

  afterAll(async () => {
    delete process.env.DIYA_GL_TEMPLATE_SOURCE;
    delete process.env.XDG_CACHE_HOME;
    await new Promise((closed) => server.close(closed));
  });

  it("fetches it, states the terms once, then has the site confirm the cached copy", async () => {
    const { nodeResourceLoader } = await import("../lib/app-resources.js");
    const resources = nodeResourceLoader(appDir);
    const terms = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await resources.readText("templates/meta.toml")).toBe(TEMPLATE_BODY);
      expect(requested).toEqual(["/diya-gl/assets/templates/meta.toml"]);
      const announcements = terms.mock.calls.filter(([message]) => String(message).includes("PolyForm"));
      expect(announcements).toHaveLength(1);
      expect(existsSync(resolve(cacheDir, "diya-gl", VERSION, sourceHost, "templates", "meta.toml"))).toBe(true);

      terms.mockClear();
      expect(await resources.readText("templates/meta.toml")).toBe(TEMPLATE_BODY);
      expect(requested).toEqual(["/diya-gl/assets/templates/meta.toml", "/diya-gl/assets/templates/meta.toml"]);
      expect(terms.mock.calls).toHaveLength(0);
    } finally {
      terms.mockRestore();
    }
  });

  it("fetches again rather than read a copy another version cached", async () => {
    const { nodeResourceLoader } = await import("../lib/app-resources.js");
    const stale = resolve(cacheDir, "diya-gl", "0.0.1", sourceHost, "templates", "se", "Purchases.xlsx");
    mkdirSync(dirname(stale), { recursive: true });
    writeFileSync(stale, "the template as an older version cached it");
    const unversioned = resolve(cacheDir, "diya-gl", "templates", "se", "Purchases.xlsx");
    mkdirSync(dirname(unversioned), { recursive: true });
    writeFileSync(unversioned, "the template as the unversioned cache held it");

    served = "the template the site serves today";
    const before = requested.length;
    try {
      expect(await nodeResourceLoader(appDir).readText("templates/se/Purchases.xlsx")).toBe("the template the site serves today");
      expect(requested.slice(before)).toEqual(["/diya-gl/assets/templates/se/Purchases.xlsx"]);
    } finally {
      served = TEMPLATE_BODY;
    }
  });

  it("tries once more when the first request fails at the network level", async () => {
    const { nodeResourceLoader } = await import("../lib/app-resources.js");
    const flaky = createServer((request, response) => {
      attempts.push(request.url);
      if (attempts.length === 1) {
        request.socket.destroy();
        return;
      }
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("the template after a retry");
    });
    const attempts = [];
    await new Promise((ready) => flaky.listen(0, "127.0.0.1", ready));
    const previous = process.env.DIYA_GL_TEMPLATE_SOURCE;
    process.env.DIYA_GL_TEMPLATE_SOURCE = `http://127.0.0.1:${flaky.address().port}/diya-gl/assets/`;
    const terms = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await nodeResourceLoader(appDir).readText("templates/se/Bank.xlsx")).toBe("the template after a retry");
      expect(attempts).toEqual(["/diya-gl/assets/templates/se/Bank.xlsx", "/diya-gl/assets/templates/se/Bank.xlsx"]);
    } finally {
      terms.mockRestore();
      process.env.DIYA_GL_TEMPLATE_SOURCE = previous;
      await new Promise((closed) => flaky.close(closed));
    }
  });

  it("names the address it could not read when the fetch fails", async () => {
    const { nodeResourceLoader, ResourceUnavailableError } = await import("../lib/app-resources.js");
    const resources = nodeResourceLoader(appDir);
    await new Promise((closed) => server.close(closed));

    const reading = resources.readBinary("templates/bst/bst-excel.xlsx");
    await expect(reading).rejects.toThrow(ResourceUnavailableError);
    await expect(reading).rejects.toThrow(
      /^The workbook template templates\/bst\/bst-excel\.xlsx could not be downloaded: .* Check the internet/,
    );
  });

  it("reads a local template without touching the network", async () => {
    const { nodeResourceLoader } = await import("../lib/app-resources.js");
    const local = mkdtempSync(resolve(tmpdir(), "diya-gl-template-local-"));
    mkdirSync(resolve(local, "templates"), { recursive: true });
    writeFileSync(resolve(local, "templates", "meta.toml"), 'spreadsheet = "local.xlsx"\n');

    const before = requested.length;
    expect(await nodeResourceLoader(local).readText("templates/meta.toml")).toBe('spreadsheet = "local.xlsx"\n');
    expect(requested).toHaveLength(before);
  });

  it("asks diya-gl.co.uk for the current templates when no source is set", async () => {
    const { nodeResourceLoader } = await import("../lib/app-resources.js");
    const source = process.env.DIYA_GL_TEMPLATE_SOURCE;
    delete process.env.DIYA_GL_TEMPLATE_SOURCE;
    const terms = vi.spyOn(console, "error").mockImplementation(() => {});
    const asked = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("current"));
    try {
      expect(await nodeResourceLoader(appDir).readText("templates/ltd/Journals.xlsx")).toBe("current");
      expect(asked.mock.calls.map(([url]) => String(url))).toEqual(["https://diya-gl.co.uk/assets/2/templates/ltd/Journals.xlsx"]);
    } finally {
      asked.mockRestore();
      terms.mockRestore();
      process.env.DIYA_GL_TEMPLATE_SOURCE = source;
    }
  });
});
