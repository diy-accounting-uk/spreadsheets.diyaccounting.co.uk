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

describe("saveStatus where the person's account can hold the book", () => {
  const now = at(2026, 3, 30, 0, 42);
  const say = (account, more = {}) => {
    const { text, action, isWarning } = statusOf({ savedAt: now, account, ...more });
    return [text, action && action.label, !!isWarning];
  };
  it.each([
    [{ where: "account", savedAt: now }, "Saved in your account at 00:42", null, false],
    [{ where: "account", savedAt: at(2026, 3, 28, 14, 5) }, "Saved in your account on 28 Apr 14:05", null, false],
    [{ where: "saving" }, "Saving to your account\u2026", null, false],
    [{ where: "waiting" }, "Saved in this browser. Your account takes it within a minute.", null, false],
    [{ where: "offline" }, "Saved in this browser. Your account takes it when you are online again.", null, false],
    [{ where: "changed" }, "Your last change is only in this browser", "Save to my account", false],
    [{ where: "browser" }, "Only in this browser", "Save to my account", false],
    [
      { where: "ended", deletesOn: "2027-01-27T00:00:00.000Z" },
      "Only in this browser. Your account deletes its copy on 27 January 2027.",
      "Renew Resident Pro",
      false,
    ],
    [{ where: "newer" }, "Newer in your account", "Open the newer copy", false],
    [{ where: "differ" }, "Two copies differ", "Choose a copy", true],
    [{ where: "failed" }, "Not saved in your account. This browser has it.", "Try again", true],
    [{ where: "failed", isUnchecked: true }, "Your account could not be reached", "Try again", true],
    [{ where: "signedOut" }, "Saved in this browser. Your session ended.", "Sign in", true],
  ])("%j", (account, text, label, isWarning) => {
    expect(say(account)).toEqual([text, label, isWarning]);
  });

  it("leaves it to the browser's own words until the account answers, and where the browser kept nothing", () => {
    expect(say({ where: "checking" })[0]).toBe("Saved in this browser 00:42");
    expect(say({ where: "unknown" })[0]).toBe("Saved in this browser 00:42");
    expect(say({ where: "waiting" }, { saveFailed: true })[0]).toBe("Not saved: download a copy");
    expect(say({ where: "account", savedAt: now }, { saveFailed: true })[0]).toBe("Saved in your account at 00:42");
  });
});

describe("saveStatusHtml", () => {
  it("marks only a book that is not saved with the warning icon", () => {
    expect(frame.saveStatusHtml(statusOf({ example: true }))).toMatch(/is-not-saved.*<svg.*Example, not saved/);
    expect(frame.saveStatusHtml(statusOf({ savedAt: at(2026, 3, 30, 0, 42) }))).not.toContain("<svg");
  });
});
