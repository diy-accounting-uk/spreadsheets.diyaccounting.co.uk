// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

// mode.js and cloud-config.js are classic browser scripts (no import/export) loaded via
// <script src> on the DIYA-GL pages, so each publishes its result on window. They run here in a
// sandbox with only the globals a browser carries, in the order the pages load them.
const read = (name) => readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public", name), "utf8");
const MODE_SRC = read("mode.js");
const CONFIG_SRC = read("cloud-config.js");

function runAt(address, extra = {}) {
  const element = () => ({ setAttribute() {}, classList: { add() {} } });
  const { protocol, pathname, origin } = new URL(address);
  const window = { location: { protocol, pathname, origin }, ...extra };
  const document = { ...element(), documentElement: element(), head: { appendChild() {} }, createElement: element };
  Object.assign(document, { querySelector: () => null, addEventListener() {} });
  const sandbox = { window, document };
  vm.createContext(sandbox);
  vm.runInContext(MODE_SRC, sandbox);
  vm.runInContext(CONFIG_SRC, sandbox);
  return { mode: window.DiyaGlMode, config: window.DIYA_GL_CLOUD_CONFIG };
}

describe("the mode of a DIYA-GL page and where its Submit is", () => {
  it("is anonymous on diya-gl.co.uk, its ci host and a local server, and links to Submit's released environment", () => {
    for (const origin of ["https://diya-gl.co.uk", "https://ci.diya-gl.co.uk", "http://127.0.0.1:3001"]) {
      const { mode, config } = runAt(`${origin}/se.html`);
      expect([mode.name, mode.embedded, mode.prefix]).toEqual(["anonymous", false, ""]);
      expect(config).toEqual({
        apiBase: "https://submit.diyaccounting.co.uk/api/v1",
        submitOrigin: "https://submit.diyaccounting.co.uk",
        residentProPrice: "£39.99 a year",
      });
    }
  });

  it("is embedded under /accounting/, and uses the origin it is on", () => {
    for (const origin of ["https://submit.diyaccounting.co.uk", "https://ci.submit.diyaccounting.co.uk"]) {
      const { mode, config } = runAt(`${origin}/accounting/ltd.html`, { DIYA_GL_SUBMIT_TEST_ORIGIN: "https://elsewhere.invalid" });
      expect([mode.name, mode.embedded, mode.prefix]).toEqual(["embedded", true, "/accounting"]);
      expect(config.submitOrigin).toBe(origin);
      expect(config.apiBase).toBe(`${origin}/api/v1`);
    }
  });

  it("is anonymous for a path that only starts like the prefix, and for a file opened from a disk", () => {
    expect(runAt("https://diya-gl.co.uk/accounting-help.html").mode.embedded).toBe(false);
    expect(runAt("file:///accounting/diya-gl-se.html").mode.embedded).toBe(false);
  });
});
