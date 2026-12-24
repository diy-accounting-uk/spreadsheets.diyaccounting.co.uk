// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

// autosave.js is a classic browser script (no import/export) that publishes on window. Submit's
// pages load it too, so what it exports and what it read before stay as they are. It runs here
// with the browser's globals it takes a note with, and no IndexedDB.
const SOURCE = readFileSync(resolve(process.cwd(), "web/diya-gl.co.uk/public/autosave.js"), "utf8");
const NOTES_KEY = "diya-gl.bookNotes";
const ID = "5d0c7a34-1f6e-4c92-a7b8-2e9f4d6c1b03";

function storeWith(notes, { crypto = webcrypto, setItem } = {}) {
  const kept = new Map(notes === undefined ? [] : [[NOTES_KEY, JSON.stringify(notes)]]);
  const localStorage = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: setItem ?? ((key, value) => kept.set(key, value)),
  };
  const window = { localStorage, crypto, setTimeout, clearTimeout };
  vm.runInNewContext(SOURCE, { window, TextEncoder, console: { warn() {} } });
  return { store: window.DiyaGlAutosave, notes: () => JSON.parse(kept.get(NOTES_KEY) ?? "{}") };
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const copy = (amount = 1200) => ({
  book: { entityInformation: { organizationIdentifier: "Alder Trading" } },
  lines: [{ entryNumber: "TXN-1", amount, detailComment: "Northgate Contracts" }],
});
const SAVED = { version: 3, savedAt: "2026-12-21T09:12:00.000Z" };

describe("the id of a new book", () => {
  it("is a random version 4 UUID also in a browser without randomUUID", () => {
    const olderBrowser = { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) };
    const { store } = storeWith(undefined, { crypto: olderBrowser });
    const ids = Array.from({ length: 200 }, () => store.newBookId());
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(200);
  });
});

describe("what this browser notes of a book's other copies", () => {
  it("knows nothing of a book with no note, and of one that a link alone named", () => {
    const unknown = { account: null, download: null, clientId: null };
    expect(plain(storeWith().store.noteOf(ID))).toEqual(unknown);
    const { store } = storeWith({ [ID]: { named: true } });
    expect(plain(store.noteOf(ID))).toEqual(unknown);
    expect(store.isNamedOnSubmit(ID)).toBe(true);
  });

  it("reads a note made before versions were kept as an account copy of an unknown version", async () => {
    const { store } = storeWith();
    const fingerprint = await store.fingerprintOf(copy());
    const older = storeWith({ [ID]: { inAccount: fingerprint } }).store;
    expect(plain(older.noteOf(ID)).account).toEqual({ fingerprint, version: null, savedAt: null });
    expect(await older.hasUnsavedChanges(ID, copy(), copy(900))).toBe(false);
    expect(await older.hasUnsavedChanges(ID, copy(1300), copy(900))).toBe(true);
  });

  it("notes the version the account took or gave, and each one takes the place of the last", async () => {
    const { store } = storeWith();
    await store.noteInAccount(ID, copy(), SAVED);
    expect(plain(store.noteOf(ID)).account).toEqual({ fingerprint: await store.fingerprintOf(copy()), ...SAVED });
    await store.noteInAccount(ID, copy(1300), { version: 4, savedAt: "2026-12-22T10:00:00.000Z" });
    expect(plain(store.noteOf(ID)).account).toMatchObject({ version: 4, savedAt: "2026-12-22T10:00:00.000Z" });
  });

  it("does not leave an earlier version beside content whose version the caller did not give", async () => {
    const { store } = storeWith();
    await store.noteInAccount(ID, copy(), SAVED);
    await store.noteInAccount(ID, copy(1300));
    expect(plain(store.noteOf(ID)).account).toEqual({ fingerprint: await store.fingerprintOf(copy(1300)), version: null, savedAt: null });
  });

  it("notes the last download with its content, its format and its time, beside the rest", async () => {
    const { store } = storeWith({ [ID]: { named: true } });
    await store.noteInAccount(ID, copy(), SAVED);
    await store.noteDownload(ID, copy(), "diya-gl-zip");
    await store.noteDownload(ID, copy(1300), "package");
    const { account, download } = plain(store.noteOf(ID));
    expect(download).toEqual({ fingerprint: await store.fingerprintOf(copy(1300)), format: "package", at: download.at });
    expect(Math.abs(Date.now() - Date.parse(download.at))).toBeLessThan(60_000);
    expect(account).toMatchObject(SAVED);
    expect(store.isNamedOnSubmit(ID)).toBe(true);
  });

  it("holds no name, figure or line of the book", async () => {
    const { store, notes } = storeWith();
    await store.noteInAccount(ID, copy(), SAVED);
    await store.noteDownload(ID, copy(), "json");
    expect(Object.keys(notes()[ID]).sort()).toEqual(["accountSavedAt", "accountVersion", "download", "inAccount"]);
    expect(JSON.stringify(notes())).not.toMatch(/Alder|Northgate|1200|TXN/);
  });

  it("knows nothing, and stops no download, where storage or the fingerprint is not to be had", async () => {
    const blocked = storeWith(undefined, {
      setItem() {
        throw new Error("blocked");
      },
    }).store;
    await blocked.noteInAccount(ID, copy(), SAVED);
    await blocked.noteDownload(ID, copy(), "json");
    const insecure = storeWith(undefined, { crypto: { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) } }).store;
    await insecure.noteDownload(ID, copy(), "json");
    for (const store of [blocked, insecure]) expect(plain(store.noteOf(ID))).toEqual({ account: null, download: null, clientId: null });
  });
});
