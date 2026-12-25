// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// guide.js — Generate a user guide from its markdown template: the package
// PDF, and for a manual (a template with front matter, app/lib/manual.js) the
// web PDF, the DOCX and the HTML of its web page from the same expanded source.
// Uses pandoc + weasyprint. Install: the pandoc .pkg from https://pandoc.org/installing.html and `pip install weasyprint`.
//
// SOURCE_DATE_EPOCH is set for reproducible PDF output:
//   - Default: mtime of the markdown source file
//   - Override: pass sourceDateEpoch parameter (e.g. git commit timestamp)

import { execFileSync } from "child_process";
import { dirname, resolve, basename } from "path";
import { existsSync, statSync, readFileSync, writeFileSync, rmSync } from "fs";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import JSZip from "jszip";

import { PACKAGE_AUTHOR, PACKAGE_RIGHTS } from "./generator.js";
import { plannedPackageFolders } from "./package-plan.js";
import { manualUrl, withWebAddresses } from "./package-help.js";
import { manualVideo, readVideos } from "./help-page.js";
import { watchUrl } from "./watch-address.js";
import { isManual, parseManual, expandManual, packageTaxYears, loadReferences } from "./manual.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA_DIR = resolve(ROOT, "app", "data");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");

// pandoc renders the guide as HTML before weasyprint prints it, and the HTML
// template carries author, description and keywords through to the PDF's own
// properties. The rights land in the description, which is where a PDF reader
// shows a copyright notice.
// pandoc gives a table a colgroup of fixed widths when a row of its markdown is
// wider than the line it wraps to; a line this long leaves the widths to the
// browser and to weasyprint, so a column is as wide as its words need.
const COLUMNS = "--columns=1000";

export function pandocArguments(markdownPath, outputPath) {
  return [
    markdownPath,
    "-o",
    outputPath,
    "--pdf-engine=weasyprint",
    COLUMNS,
    "--metadata",
    `author=${PACKAGE_AUTHOR}`,
    "--metadata",
    `rights=${PACKAGE_RIGHTS}`,
    "--metadata",
    `description=${PACKAGE_RIGHTS}`,
  ];
}

// The product name a template's meta.toml gives, as the package folders carry it.
function productNameBeside(markdownPath) {
  const meta = parseTOML(readFileSync(resolve(dirname(markdownPath), "meta.toml"), "utf8"));
  return meta.product.name;
}

/**
 * A manual's markdown as pandoc takes it: the front matter dropped, each rate
 * marker a table for every tax year the product's packages cover, and a
 * footnote for each reference. A template without front matter is returned
 * as it is.
 * @param {string} markdownPath
 * @param {{packageFolders?: string[]}} [options] - defaults to every package folder a generate run today writes
 * @returns {{manual: Object|null, markdown: string}}
 */
export function manualSource(markdownPath, { packageFolders } = {}) {
  const text = readFileSync(markdownPath, "utf8");
  if (!isManual(text)) return { manual: null, markdown: text };
  const { meta, body } = parseManual(text);
  const folders = packageFolders ?? plannedPackageFolders(new Date());
  const years = packageTaxYears(folders, productNameBeside(markdownPath), meta.taxData);
  if (years.length === 0) throw new Error(`${markdownPath}: no package covers a tax year of ${meta.taxData}`);
  const taxData = years.map((stem) => parseTOML(readFileSync(resolve(DATA_DIR, `${stem}.toml`), "utf8")));
  return { manual: { meta, body, years }, markdown: expandManual(body, { taxData, registry: loadReferences(PUBLIC_DIR) }) };
}

// Run pandoc on a guide from the markdown's own directory, so relative image
// paths (screenshots/home.png) resolve. A manual's expanded source is written
// beside it for the run and removed after.
function runPandoc(markdownPath, args, sourceDateEpoch, printed = (markdown) => markdown) {
  if (!existsSync(markdownPath)) {
    throw new Error(`Markdown file not found: ${markdownPath}`);
  }
  const absMd = resolve(markdownPath);
  const mdDir = dirname(absMd);
  const epoch = sourceDateEpoch ?? Math.floor(statSync(absMd).mtimeMs / 1000);
  const { manual, markdown } = manualSource(absMd);
  const input = manual ? resolve(mdDir, `.${basename(absMd, ".md")}.expanded.md`) : absMd;
  if (manual) writeFileSync(input, printed(markdown, manual.meta));
  try {
    // The front matter is dropped from the expanded source, so its title
    // reaches the document's own properties as pagetitle, which sets them
    // without printing a second title above the guide's heading.
    const title = manual ? ["--metadata", `pagetitle=${manual.meta.title}`, "--metadata", `title-meta=${manual.meta.title}`] : [];
    return execFileSync("pandoc", [...args(input), ...title], {
      cwd: mdDir,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, SOURCE_DATE_EPOCH: String(epoch) },
    });
  } finally {
    if (manual) rmSync(input, { force: true });
  }
}

// A PDF is read away from the site, so its first page prints the web page's and the video's addresses.
const printedAddresses = (markdown, meta) =>
  withWebAddresses(markdown, {
    pageUrl: manualUrl(meta.page || meta.product),
    videoUrl: watchUrl(manualVideo(readVideos(resolve(PUBLIC_DIR, "guides")), meta.product).id),
  });

export async function generatePdf(markdownPath, outputPath, sourceDateEpoch) {
  runPandoc(markdownPath, (input) => pandocArguments(input, resolve(outputPath)), sourceDateEpoch, printedAddresses);
}

const xmlText = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// pandoc fills a Word document's title property only from a title that it
// also prints above the body, so the manual's title goes into the document's
// properties after pandoc has written it.
export async function docxWithTitle(bytes, title) {
  const zip = await JSZip.loadAsync(bytes);
  const core = await zip.file("docProps/core.xml").async("string");
  const titled = core.replace(/<dc:title>[^<]*<\/dc:title>|<dc:title\/>/, `<dc:title>${xmlText(title)}</dc:title>`);
  if (titled === core) throw new Error("docProps/core.xml has no title element");
  // The entry keeps pandoc's date and gets no folder entry, which would carry today's, so two builds of one source write the same bytes.
  zip.file("docProps/core.xml", titled, { date: zip.file("docProps/core.xml").date, createFolders: false });
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** The guide as a Word document, with the same metadata as its PDF. */
export async function generateDocx(markdownPath, outputPath, sourceDateEpoch) {
  runPandoc(
    markdownPath,
    (input) => [input, "-o", resolve(outputPath), "--metadata", `author=${PACKAGE_AUTHOR}`, "--metadata", `description=${PACKAGE_RIGHTS}`],
    sourceDateEpoch,
  );
  const text = readFileSync(markdownPath, "utf8");
  if (isManual(text)) writeFileSync(outputPath, await docxWithTitle(readFileSync(outputPath), parseManual(text).meta.title));
}

/** The guide's body as an HTML fragment for its web page, headings keeping their fixed ids. */
export function generateHtmlFragment(markdownPath, sourceDateEpoch) {
  return runPandoc(markdownPath, (input) => [input, "-t", "html5", "--wrap=none", COLUMNS, "--shift-heading-level-by=1"], sourceDateEpoch);
}
