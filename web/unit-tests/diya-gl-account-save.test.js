// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

// account-save.js is a classic browser script that publishes on window. The account here keeps one
// book the way Submit does: a save names the version it came from, and any other is refused.
const SOURCE = readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public/account-save.js"), "utf8");
const window = {};
vm.runInNewContext(SOURCE, { window });
const { create, SAVE_AFTER_MS } = window.DiyaGlAccountSave;

const PRO = { reason: "active-subscription" };
const settled = async () => {
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
};

let account;
beforeEach(() => {
  account = { version: 1, content: "first", entitlement: PRO, expiresAt: null, isReachable: true, refusal: null, puts: [] };
});

const metadataOf = () => ({
  bookId: "book-1",
  latestVersion: account.version,
  latestETag: `e${account.version}`,
  updatedAt: `2026-12-24T0${account.version}:00:00.000Z`,
});

// One tab with the book open. noted is the version its copy came from, or null for no note.
function tab({ content = "first", noted = 1, savesItself = true, notes = {} } = {}) {
  const timers = new Map();
  let ids = 0;
  const page = { content, isOnline: true, isSignedIn: true, statuses: [], notes };
  if (noted !== null && !notes["book-1"]) notes["book-1"] = { fingerprint: account.content, version: noted, savedAt: "" };
  const reach = (answer) =>
    account.isReachable ? Promise.resolve(answer) : Promise.reject(Object.assign(new Error("no answer"), { reachFailure: true }));
  const save = create({
    isSignedIn: () => page.isSignedIn,
    isOnline: () => page.isOnline,
    book: () => (page.content === null ? null : { bookId: "book-1", accountId: "book-1", copy: page.content }),
    list: () =>
      reach({ entitlement: account.entitlement, books: account.version ? [{ ...metadataOf(), expiresAt: account.expiresAt }] : [] }),
    isResidentPro: (entitlement) => entitlement.reason === "active-subscription",
    accountCopy: () => reach(account.content),
    put: (accountId, etag, how) => {
      const sent = page.content;
      return reach(null).then(() => {
        account.puts.push({ content: sent, etag, ...how });
        if (account.refusal) return account.refusal;
        if (etag !== `e${account.version}`) return { status: 412 };
        account.version += 1;
        account.content = sent;
        return { status: 200, metadata: metadataOf() };
      });
    },
    savesItself: () => Promise.resolve(savesItself),
    notes: {
      noteOf: (id) => ({ account: notes[id] ?? null }),
      fingerprintOf: (copy) => Promise.resolve(copy),
      noteInAccount: (id, copy, { version, savedAt }) => {
        notes[id] = { fingerprint: copy, version, savedAt };
        return Promise.resolve();
      },
    },
    show: () => page.statuses.push(save?.status().where),
    setTimeout: (work, ms) => {
      timers.set(++ids, { work, ms });
      return ids;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  return {
    ...page,
    save,
    page,
    timers,
    where: () => save.status().where,
    change: (to) => {
      page.content = to;
      save.changed();
    },
    minute: async () => {
      const due = [...timers.values()];
      timers.clear();
      due.forEach((timer) => timer.work());
      await settled();
    },
  };
}

async function openTab(options) {
  const one = tab(options);
  await one.save.opened();
  await settled();
  return one;
}

describe("where the open book is", () => {
  it("is not said without a sign-in or without a book of the person's own", async () => {
    const signedOut = tab();
    signedOut.page.isSignedIn = false;
    await signedOut.save.opened();
    expect(signedOut.where()).toBe("unknown");
    const example = tab({ content: null });
    await example.save.opened();
    expect(example.where()).toBe("unknown");
    example.save.changed();
    expect(example.timers.size).toBe(0);
  });

  it.each([
    ["the account has this content", {}, {}, "account"],
    ["this browser changed it since", { content: "mine" }, {}, "waiting"],
    ["the account has a later version, and this copy has no change", {}, { version: 2, content: "theirs" }, "newer"],
    ["both changed", { content: "mine" }, { version: 2, content: "theirs" }, "differ"],
    ["there is no note, and the two are the same", { noted: null }, {}, "account"],
    ["there is no note, and the two are not the same", { noted: null, content: "mine" }, {}, "differ"],
    ["the account has no copy", {}, { version: 0 }, "browser"],
    ["Resident Pro ended and the copy has a date", {}, { entitlement: { reason: "none" }, expiresAt: "2027-01-27" }, "ended"],
  ])("when %s", async (name, page, held, where) => {
    const one = tab(page);
    Object.assign(account, held);
    await one.save.opened();
    await settled();
    expect(one.where()).toBe(where);
  });

  it("asks again when the account did not answer and the browser comes online", async () => {
    account.isReachable = false;
    const one = await openTab();
    expect(one.save.status()).toMatchObject({ where: "failed", isUnchecked: true });
    one.change("mine");
    expect(one.timers.size).toBe(0);
    account.isReachable = true;
    one.save.online();
    await settled();
    expect(one.where()).toBe("waiting");
  });
});

describe("a book that is in the account", () => {
  it("saves 60 seconds after the last change, once, and names the version it came from", async () => {
    const one = await openTab();
    one.change("a");
    one.change("b");
    expect(one.where()).toBe("waiting");
    expect([...one.timers.values()].map((timer) => timer.ms)).toEqual([SAVE_AFTER_MS]);
    expect(SAVE_AFTER_MS).toBe(60000);
    expect(account.puts).toEqual([]);
    await one.minute();
    expect(account.puts).toEqual([{ content: "b", etag: "e1", automatic: true }]);
    expect(one.save.status()).toEqual({ where: "account", savedAt: "2026-12-24T02:00:00.000Z" });
    one.change("c");
    await one.minute();
    expect(account.puts.at(-1)).toMatchObject({ content: "c", etag: "e2" });
  });

  it("keeps a change made during a save for the next one", async () => {
    const one = await openTab();
    one.change("a");
    const saving = one.minute();
    one.change("b");
    await saving;
    expect([account.content, one.where()]).toEqual(["a", "waiting"]);
    await one.minute();
    expect([account.content, one.where()]).toEqual(["b", "account"]);
  });

  it("saves at once when the page is hidden, and does not save the same change again", async () => {
    const one = await openTab();
    await one.save.hidden();
    expect(account.puts).toEqual([]);
    one.change("a");
    await one.save.hidden();
    expect(account.puts).toEqual([{ content: "a", etag: "e1", automatic: true, isHiding: true }]);
    expect(one.timers.size).toBe(0);
  });

  it("waits offline and saves when the browser is online again", async () => {
    const one = await openTab();
    one.change("a");
    one.page.isOnline = false;
    one.save.offline();
    expect([one.where(), one.timers.size]).toEqual(["offline", 0]);
    one.change("b");
    await one.save.hidden();
    expect(account.puts).toEqual([]);
    one.page.isOnline = true;
    await one.save.online();
    expect([account.content, one.where()]).toEqual(["b", "account"]);
  });

  it("says so when a save is refused, and tries again at the next change or when asked", async () => {
    const one = await openTab();
    account.refusal = { status: 413, message: "Too big." };
    one.change("a");
    await one.minute();
    expect(one.save.status()).toEqual({ where: "failed", message: "Too big." });
    expect(account.version).toBe(1);
    one.change("b");
    expect(one.where()).toBe("waiting");
    await one.minute();
    account.refusal = null;
    await one.save.saveNow();
    expect([account.content, one.where()]).toEqual(["b", "account"]);
  });

  it("only offers the save where Submit takes no automatic one", async () => {
    const one = await openTab({ savesItself: false });
    one.change("a");
    expect([one.where(), one.timers.size]).toEqual(["changed", 0]);
    await one.save.hidden();
    await one.save.online();
    expect(account.puts).toEqual([]);
    await one.save.saveNow();
    expect(account.puts).toEqual([{ content: "a", etag: "e1", automatic: false }]);
  });
});

describe("two copies that both changed", () => {
  it("writes nothing over the account's, and sends nothing more until the person chooses", async () => {
    const one = await openTab();
    account.version = 2;
    account.content = "theirs";
    one.change("mine");
    await one.minute();
    expect([account.content, account.version, one.where()]).toEqual(["theirs", 2, "differ"]);
    one.change("mine again");
    await one.save.hidden();
    await one.save.online();
    expect([one.timers.size, account.puts.length]).toEqual([0, 1]);
    one.save.matches({ latestETag: "e2", latestVersion: 2, updatedAt: "2026-12-24T02:00:00.000Z" });
    await settled();
    one.change("goes on");
    await one.minute();
    expect(account.content).toBe("goes on");
  });

  it("two tabs on one book: the second to save finds that they differ, though they share one note", async () => {
    const notes = {};
    const first = await openTab({ notes });
    const second = await openTab({ notes });
    first.change("from the first");
    await first.minute();
    expect(notes["book-1"].version).toBe(2);
    second.change("from the second");
    await second.minute();
    expect([account.content, account.version]).toEqual(["from the first", 2]);
    expect([first.where(), second.where()]).toEqual(["account", "differ"]);
  });
});

describe("the account's copy opened by the person", () => {
  const metadata = { latestETag: "e1", latestVersion: 1, updatedAt: "2026-12-24T01:00:00.000Z" };

  it("saves its changes with Resident Pro", async () => {
    const one = await openTab();
    await one.save.matches(metadata, { isOpened: true });
    one.change("a");
    await one.minute();
    expect(account.content).toBe("a");
  });

  it("takes no save when Resident Pro has ended, and one more only by hand when the account does not say", async () => {
    const one = await openTab();
    Object.assign(account, { entitlement: { reason: "none" }, expiresAt: "2027-01-27" });
    await one.save.matches(metadata, { isOpened: true });
    expect(one.save.status()).toEqual({ where: "ended", deletesOn: "2027-01-27" });
    one.change("a");
    expect([one.where(), one.timers.size]).toEqual(["ended", 0]);
    account.isReachable = false;
    await one.save.matches(metadata, { isOpened: true });
    one.change("b");
    expect([one.where(), one.timers.size]).toEqual(["changed", 0]);
  });
});

it("an answer about the book before does not speak for the one that is open now", async () => {
  const one = tab();
  const first = one.save.opened();
  one.page.content = null;
  await one.save.opened();
  await first;
  await settled();
  expect(one.where()).toBe("unknown");
});
