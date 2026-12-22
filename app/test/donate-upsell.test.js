// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The Resident Pro line: build-donate-page.mjs writes the one line into
// donate.html and into the download page's donation choice, with the link to
// Submit's bundles page.

import { describe, it, expect, beforeAll } from "vitest";
import { execFileSync } from "child_process";
import { closeSync, fstatSync, openSync, readFileSync, statSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import vm from "vm";

import { RESIDENT_PRO_UPSELL, upsellHtml } from "../../scripts/resident-pro-upsell.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk");
const LINE = "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list";
const BUNDLES = "https://submit.diyaccounting.co.uk/bundles.html";

const BUILT_FILES = [
  resolve(SITE, "public", "donate.html"),
  resolve(SITE, "public", "lib", "donate-links.js"),
  resolve(ROOT, "web", "diya-gl.co.uk", "public", "donate-config.js"),
];

function buildDonatePage() {
  const env = { ...process.env };
  delete env.ENVIRONMENT_NAME;
  execFileSync("node", ["scripts/build-donate-page.mjs"], { cwd: ROOT, env, stdio: "pipe", timeout: 120000 });
}

describe("the Resident Pro line", () => {
  let donatePage;
  let generatedChoice;

  beforeAll(() => {
    buildDonatePage();
    donatePage = readFileSync(resolve(SITE, "public", "donate.html"), "utf8");
    const context = {};
    vm.runInNewContext(readFileSync(resolve(SITE, "public", "lib", "donate-links.js"), "utf8"), context);
    generatedChoice = context.DONATE_UPSELL;
  }, 120000);

  it("names the bundle, its price and what it gives, and links to Submit's bundles page", () => {
    expect(RESIDENT_PRO_UPSELL).toEqual({ text: LINE, url: BUNDLES });
  });

  it("stands on the built donate page beside the packages' line, as one link", () => {
    expect(donatePage).toContain(`<p class="donate-upsell"><a href="${BUNDLES}">${LINE}</a>.</p>`);
    expect(donatePage).not.toContain("{{RESIDENT_PRO_UPSELL}}");
  });

  it("is the same line and link in the download page's donation choice", () => {
    expect(generatedChoice).toEqual({ text: LINE, url: BUNDLES });
  });

  it("is escaped as HTML on the donate page", () => {
    expect(upsellHtml({ text: 'A <b> & "c"', url: "https://example.test/?a=1&b=2" })).toBe(
      '<p class="donate-upsell"><a href="https://example.test/?a=1&amp;b=2">A &lt;b&gt; &amp; &quot;c&quot;</a>.</p>',
    );
  });

  it("has its place in the donate page's template", () => {
    expect(readFileSync(resolve(SITE, "donate.template.html"), "utf8")).toContain("{{RESIDENT_PRO_UPSELL}}");
  });
});

describe("a rebuild of the donate page", () => {
  it("replaces each built file whole, so a reader never gets an empty one", () => {
    buildDonatePage();
    // The open descriptors keep the old inodes in use, so a new file cannot take the same number.
    const descriptors = BUILT_FILES.map((path) => openSync(path, "r"));
    try {
      buildDonatePage();
      const rewrittenInPlace = BUILT_FILES.filter((path, i) => statSync(path).ino === fstatSync(descriptors[i]).ino);
      expect(rewrittenInPlace).toEqual([]);
    } finally {
      descriptors.forEach((descriptor) => closeSync(descriptor));
    }
  }, 240000);
});
