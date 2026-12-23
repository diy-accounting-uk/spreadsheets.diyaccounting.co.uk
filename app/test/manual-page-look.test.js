// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// manual-page-look.test.js — what the manual build does to pandoc's HTML
// before it goes on the page: a comma only between two notes that touch, each
// table in a named scroll box, and each picture with its own size, loaded
// lazily.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { separateTouchingFootnotes, scrollableTables, pngSize, sizedImages, fullSizeLinks } from "../lib/manual.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUIDES = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides");

const note = (n) => `<a href="#fn${n}" class="footnote-ref" id="fnref${n}" role="doc-noteref"><sup>${n}</sup></a>`;

describe("separateTouchingFootnotes", () => {
  it("puts a comma between two notes that touch", () => {
    expect(separateTouchingFootnotes(`rates.${note(4)}${note(5)} Next`)).toBe(
      `rates.${note(4)}<sup class="footnote-sep">,</sup>${note(5)} Next`,
    );
  });

  it("puts none before a note that follows text, or after the last note", () => {
    const html = `HMRC.${note(38)} and then HMRC.${note(39)}`;
    expect(separateTouchingFootnotes(html)).toBe(html);
  });

  it("separates each pair in a run of three", () => {
    expect(separateTouchingFootnotes(`${note(1)}${note(2)}${note(3)}`).match(/footnote-sep/g)).toHaveLength(2);
  });
});

describe("scrollableTables", () => {
  it("puts each table in a focusable region named by its caption", () => {
    const html = "<p>a</p><table><caption>Rates &amp; bands</caption><tr><td>1</td></tr></table><p>b</p>";
    expect(scrollableTables(html)).toBe(
      '<p>a</p><div class="table-scroll" role="region" tabindex="0" aria-label="Rates &amp; bands"><table><caption>Rates &amp; bands</caption><tr><td>1</td></tr></table></div><p>b</p>',
    );
  });

  it("names a table without a caption Table, and wraps each of two tables once", () => {
    const out = scrollableTables('<table class="x"><tr><td>1</td></tr></table><table><tr><td>2</td></tr></table>');
    expect(out.match(/class="table-scroll"/g)).toHaveLength(2);
    expect(out).toContain('aria-label="Table"><table class="x">');
  });

  it("names the region by the caption's plain text when the caption holds markup", () => {
    const out = scrollableTables("<table><caption><strong>Tax</strong>  years <em>2025-26</em></caption><tr><td>1</td></tr></table>");
    expect(out).toContain('aria-label="Tax years 2025-26"');
  });

  it("gives a caption that spells a script tag in entities a label with no angle bracket", () => {
    const out = scrollableTables("<table><caption>&lt;script&gt;alert(1)&lt;/script&gt;</caption><tr><td>1</td></tr></table>");
    const label = out.match(/aria-label="([^"]*)"/)[1];
    expect(label).toBe("alert(1)");
    expect(label).not.toContain("<");
  });
});

describe("pictures", () => {
  it("reads a PNG's size from its header", () => {
    expect(pngSize(readFileSync(resolve(GUIDES, "se", "screenshots", "business-details.png")))).toEqual({ width: 1284, height: 1060 });
    expect(() => pngSize(Buffer.from("GIF89a....................."))).toThrow("not a PNG file");
  });

  it("gives each picture its width, height and lazy loading", () => {
    const html = '<p><img src="se/screenshots/a.png" alt="A" /></p>';
    expect(sizedImages(html, () => ({ width: 640, height: 480 }))).toBe(
      '<p><img src="se/screenshots/a.png" alt="A" width="640" height="480" loading="lazy" /></p>',
    );
  });

  it("makes a picture wider than a phone a link to its own file, and leaves a narrow one", () => {
    const wide = '<img src="se/screenshots/a.png" alt="A" width="1284" height="1060" loading="lazy" />';
    const narrow = '<img src="bst/screenshots/b.png" alt="B" width="332" height="180" loading="lazy" />';
    expect(fullSizeLinks(`<figure>${wide}</figure><figure>${narrow}</figure>`)).toBe(
      `<figure><a class="full-size" href="se/screenshots/a.png">${wide}<span class="full-size-cue">Open this picture at full size</span></a></figure><figure>${narrow}</figure>`,
    );
  });

  it("every picture on every built manual page carries its size", () => {
    for (const page of ["bst", "bst-getting-started", "se", "taxi", "ltd", "payslip"]) {
      const html = readFileSync(resolve(GUIDES, `${page}.html`), "utf8");
      const images = html.match(/<img [^>]*>/g) || [];
      for (const tag of images) expect(tag, `${page}: ${tag}`).toMatch(/ width="\d+" height="\d+" loading="lazy"/);
    }
  });
});
