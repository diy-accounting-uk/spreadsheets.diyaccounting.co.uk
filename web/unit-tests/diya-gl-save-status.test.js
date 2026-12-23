// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

// frame.js is a classic browser script, so it runs in a sandbox that stands in for the page.
let frame;
const NOW = new Date(2026, 3, 30, 14, 5);
const at = (...parts) => new Date(...parts).toISOString();
const statusOf = (book) => frame.saveStatus(book, NOW);

beforeAll(() => {
  const src = readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public/frame.js"), "utf8");
  const sandbox = { window: {}, document: { addEventListener: () => {} } };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  frame = sandbox.window.DiyaGlFrame;
});

describe("saveStatus", () => {
  it("gives the time of a save made today, and the date too for an earlier one", () => {
    expect(statusOf({ savedAt: at(2026, 3, 30, 0, 42) })).toMatchObject({
      text: "Saved in this browser 00:42",
      saved: true,
      notSaved: false,
    });
    expect(statusOf({ savedAt: at(2026, 3, 28, 9, 7) }).text).toBe("Saved in this browser 28 Apr 09:07");
  });

  it("does not call a book saved once a later save fails", () => {
    expect(statusOf({ savedAt: at(2026, 3, 30, 0, 42), saveFailed: true })).toMatchObject({
      text: "Not saved: download a copy",
      saved: false,
      notSaved: true,
      offersDownload: true,
    });
  });

  it("tells a save under way, an example and a quick entry apart", () => {
    expect(statusOf({ saving: true })).toMatchObject({ text: "Saving in this browser", saved: false, notSaved: false });
    expect(statusOf({ example: true })).toMatchObject({ text: "Example, not saved", saved: false, notSaved: true });
    expect(statusOf({ unsavedEntry: true })).toMatchObject({ text: "Not saved yet", saved: false, notSaved: true });
  });
});

describe("saveStatusHtml", () => {
  it("marks only a book that is not saved with the warning icon", () => {
    expect(frame.saveStatusHtml(statusOf({ example: true }))).toMatch(/is-not-saved.*<svg.*Example, not saved/);
    expect(frame.saveStatusHtml(statusOf({ savedAt: at(2026, 3, 30, 0, 42) }))).not.toContain("<svg");
  });
});
