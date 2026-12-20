// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// app-resources-template-revalidate.test.js — a template the site changes
// within one diya-gl version reaches the next run: each read of a cached
// template asks the site by ETag whether the copy is current. A changed
// template replaces the cached copy, an unchanged one is not downloaded
// again, and a site that cannot be reached leaves the cached copy to serve.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { resolve } from "path";

const SOURCE = "https://templates.test/assets/";
const PATH = "templates/se/Vat.xlsx";

// A site that serves one template under an ETag, answers 304 to a request
// that names that ETag, and records every request it was sent.
function site(initial) {
  const state = { body: initial, etag: '"v1"', requests: [], reachable: true };
  const fetch = vi.fn(async (url, { headers = {} } = {}) => {
    state.requests.push({ url, ifNoneMatch: headers["if-none-match"] ?? null });
    if (!state.reachable) throw new TypeError("fetch failed");
    if (headers["if-none-match"] === state.etag) return new Response(null, { status: 304, headers: { etag: state.etag } });
    return new Response(state.body, { status: 200, headers: { "etag": state.etag, "last-modified": "Sat, 19 Dec 2026 17:41:28 GMT" } });
  });
  return { state, fetch };
}

describe("a cached template the site has since changed", () => {
  let appDir;

  beforeEach(() => {
    vi.resetModules();
    const scratch = mkdtempSync(resolve(tmpdir(), "diya-gl-template-revalidate-"));
    appDir = resolve(scratch, "app");
    mkdirSync(appDir, { recursive: true });
    process.env.DIYA_GL_TEMPLATE_SOURCE = SOURCE;
    process.env.XDG_CACHE_HOME = resolve(scratch, "cache");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.DIYA_GL_TEMPLATE_SOURCE;
    delete process.env.XDG_CACHE_HOME;
  });

  async function loader() {
    const { nodeResourceLoader } = await import("../lib/app-resources.js");
    return nodeResourceLoader(appDir);
  }

  it("replaces the cached copy with the changed template", async () => {
    const { state, fetch } = site("the old bank account");
    vi.stubGlobal("fetch", fetch);
    expect(await (await loader()).readText(PATH)).toBe("the old bank account");

    state.body = "the new bank account";
    state.etag = '"v2"';
    vi.resetModules();
    expect(await (await loader()).readText(PATH)).toBe("the new bank account");
    expect(state.requests.map((request) => request.ifNoneMatch)).toEqual([null, '"v1"']);

    vi.resetModules();
    expect(await (await loader()).readText(PATH)).toBe("the new bank account");
    expect(state.requests.at(-1).ifNoneMatch).toBe('"v2"');
  });

  it("does not download an unchanged template again", async () => {
    const { state, fetch } = site("the template");
    vi.stubGlobal("fetch", fetch);
    const resources = await loader();
    expect(await resources.readText(PATH)).toBe("the template");
    expect(await resources.readText(PATH)).toBe("the template");

    expect(state.requests).toEqual([
      { url: `${SOURCE}${PATH}`, ifNoneMatch: null },
      { url: `${SOURCE}${PATH}`, ifNoneMatch: '"v1"' },
    ]);
    const answers = await Promise.all(fetch.mock.results.map((result) => result.value));
    expect(answers.map((answer) => answer.status)).toEqual([200, 304]);
  });

  it("keeps the cached copy when the site cannot be reached, and asks no more in that run", async () => {
    const { state, fetch } = site("the cached template");
    vi.stubGlobal("fetch", fetch);
    expect(await (await loader()).readText(PATH)).toBe("the cached template");

    state.reachable = false;
    state.body = "a template this run never sees";
    vi.resetModules();
    const offline = await loader();
    expect(await offline.readText(PATH)).toBe("the cached template");
    expect(await offline.readText(PATH)).toBe("the cached template");
    expect(state.requests).toHaveLength(2);
  });

  it("keeps the cached copy when the site answers with an error", async () => {
    const { state, fetch } = site("the cached template");
    vi.stubGlobal("fetch", fetch);
    expect(await (await loader()).readText(PATH)).toBe("the cached template");

    fetch.mockImplementationOnce(async () => new Response("unavailable", { status: 503, statusText: "Service Unavailable" }));
    vi.resetModules();
    expect(await (await loader()).readText(PATH)).toBe("the cached template");
    expect(state.requests).toHaveLength(1);
  });
});
