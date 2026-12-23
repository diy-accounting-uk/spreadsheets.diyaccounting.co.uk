// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// submit-styles.test.js — the copy of DIY Accounting Submit's design tokens
// and fonts that the DIYA-GL pages wear is the pinned Submit commit's, any
// difference is named, and a refresh copies what the pinned commit holds.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import http from "http";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { refreshSubmitStyles, submitStylesFaults } from "../../scripts/build-diya-gl-bundle.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PIN_FILE = resolve(ROOT, "scripts", "submit-styles.json");
const PUBLIC_DIR = resolve(ROOT, "web", "diya-gl.co.uk", "public");
const OTHER_COMMIT = "0123456789abcdef0123456789abcdef01234567";

const readPin = (file) => JSON.parse(readFileSync(file, "utf8"));

let workDir;
let pinFile;
let publicDir;

beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), "submit-styles-"));
  pinFile = join(workDir, "submit-styles.json");
  publicDir = join(workDir, "public");
  cpSync(PIN_FILE, pinFile);
  for (const folder of ["css", "fonts"]) cpSync(join(PUBLIC_DIR, folder), join(publicDir, folder), { recursive: true });
});

afterEach(() => rmSync(workDir, { recursive: true, force: true }));

function pinCommit(commit) {
  writeFileSync(pinFile, JSON.stringify({ ...readPin(pinFile), commit }));
}

describe("the copy of Submit's design tokens", () => {
  it("is the pinned commit's", () => {
    expect(readPin(PIN_FILE).commit).toMatch(/^[0-9a-f]{40}$/);
    expect(submitStylesFaults()).toEqual([]);
  });

  it("is refused when a file in it was changed or removed", () => {
    writeFileSync(join(publicDir, "css/tokens.css"), readFileSync(join(publicDir, "css/tokens.css"), "utf8").replace("#2c5aa0", "#2c5aa1"));
    rmSync(join(publicDir, "fonts/arimo-latin-400-normal.woff2"));
    const { commit } = readPin(pinFile);
    expect(submitStylesFaults({ pinFile, publicDir })).toEqual([
      `css/tokens.css differs from Submit commit ${commit}`,
      "fonts/arimo-latin-400-normal.woff2 is missing",
    ]);
  });

  it("is refused when the pin moves and the copy does not", () => {
    const { commit } = readPin(pinFile);
    pinCommit(OTHER_COMMIT);
    expect(submitStylesFaults({ pinFile, publicDir })).toEqual([`the copy is of Submit commit ${commit}, and the pin is ${OTHER_COMMIT}`]);
  });
});

describe("a refresh of the copy", () => {
  let server;
  let repository;
  let served;

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const body = served.get(request.url);
      response.writeHead(body === undefined ? 404 : 200).end(body);
    });
    await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
    repository = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => new Promise((closed) => server.close(closed)));

  beforeEach(() => {
    const at = (path) => `/${OTHER_COMMIT}/web/public/${path}`;
    served = new Map([
      [at("css/tokens.css"), '@font-face { src: url("../fonts/new-face.woff2") format("woff2"); }'],
      [at("fonts/new-face.woff2"), "new face"],
      [at("fonts/OFL.txt"), "licence"],
      [at("fonts/OFL-Arimo.txt"), "licence of Arimo"],
    ]);
    pinCommit(OTHER_COMMIT);
  });

  it("takes the tokens, the fonts they name and the licences, and drops the files the commit no longer names", async () => {
    await refreshSubmitStyles({ pinFile, publicDir, repository });
    expect(submitStylesFaults({ pinFile, publicDir })).toEqual([]);
    expect(readPin(pinFile).copied.commit).toBe(OTHER_COMMIT);
    expect(readFileSync(join(publicDir, "fonts/new-face.woff2"), "utf8")).toBe("new face");
    expect(existsSync(join(publicDir, "fonts/arimo-latin-400-normal.woff2"))).toBe(false);
  });

  it("changes nothing when the commit lacks a font its tokens name", async () => {
    served.delete(`/${OTHER_COMMIT}/web/public/fonts/new-face.woff2`);
    const before = readFileSync(pinFile, "utf8");
    await expect(refreshSubmitStyles({ pinFile, publicDir, repository })).rejects.toThrow(/new-face\.woff2 answered 404/);
    expect(readFileSync(pinFile, "utf8")).toBe(before);
    expect(existsSync(join(publicDir, "fonts/arimo-latin-400-normal.woff2"))).toBe(true);
  });
});
