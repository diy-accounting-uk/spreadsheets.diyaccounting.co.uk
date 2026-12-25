#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-manuals.js — Build every product manual from its one markdown source.
//
// Usage:
//   node app/bin/build-manuals.js                     # every output
//   node app/bin/build-manuals.js --skip-documents    # the page, the sidecar and the manifest only (no weasyprint)
//
// A manual is a markdown template with front matter in app/templates/<product>/:
// the product's guide (<product>-guide.md) and any other manual beside it, such
// as the Basic Sole Trader walk-through (bst-getting-started.md). The front
// matter's page names the web page; it defaults to the product.
// Before it writes anything the build checks the manual: its heading ids
// against <product>-guide.anchors.toml, the cells it names against the
// workbooks of its examples folders (examples/<product>-latest unless its front
// matter lists others), and its reference footnotes
// against the registry. Then it writes:
//   web/spreadsheets.diyaccounting.co.uk/public/docs/<docs>.pdf and .docx
//   web/spreadsheets.diyaccounting.co.uk/public/guides/<page>.html (and the screenshots it shows)
//   web/spreadsheets.diyaccounting.co.uk/public/guides/<page>.index.json
//   web/spreadsheets.diyaccounting.co.uk/public/docs/manifest.json
//   web/spreadsheets.diyaccounting.co.uk/public/guides/index.html, the help page, guides/tasks.html, the
//     task index, and guides/<product>/index.html, each product's landing page (app/lib/help-page.js)
// The package PDF is written by app/bin/generate.js through the same app/lib/guide.js.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";

import { generatePdf, generateDocx, generateHtmlFragment } from "../lib/guide.js";
import {
  SITE_URL,
  MANIFEST_FILE,
  isManual,
  parseManual,
  headingsOf,
  anchorFaults,
  readAnchorList,
  cellsOf,
  cellFaults,
  referencesOf,
  referenceFaults,
  loadReferences,
  sidecarOf,
  manualPage,
  separateTouchingFootnotes,
  scrollableTables,
  unbrokenCellWords,
  pngSize,
  sizedImages,
  fullSizeLinks,
  docsManifest,
} from "../lib/manual.js";
import {
  HELP_PAGE,
  TASKS_PAGE,
  downloadUrl,
  helpPage,
  landingPage,
  landingUrl,
  manualVideo,
  productInfo,
  productLandingPage,
  readLadder,
  readManuals,
  readVideos,
  tasksPage,
} from "../lib/help-page.js";
import { watchUrl } from "../lib/watch-address.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES_DIR = resolve(ROOT, "app", "templates");
const EXAMPLES_DIR = resolve(ROOT, "examples");
const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const DOCS_DIR = resolve(PUBLIC_DIR, "docs");
const GUIDES_DIR = resolve(PUBLIC_DIR, "guides");

/** Every manual source: a markdown template in a product folder that starts with front matter. */
export function manualSources() {
  const found = [];
  for (const entry of readdirSync(TEMPLATES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(TEMPLATES_DIR, entry.name);
    for (const file of readdirSync(dir)) {
      const path = join(dir, file);
      if (file.endsWith(".md") && isManual(readFileSync(path, "utf8"))) found.push(path);
    }
  }
  return found.sort();
}

/** The name of a manual's web page and sidecar: the front matter's page, or the product. */
export const pageOf = (meta) => meta.page || meta.product;

/** The example workbooks the cell check reads: every workbook in each named examples folder. */
export function exampleWorkbooks(folders) {
  return folders.flatMap((folder) => {
    const dir = join(EXAMPLES_DIR, folder);
    if (!existsSync(dir)) throw new Error(`No examples/${folder} folder holds the workbook the manual's cells are checked against`);
    const files = readdirSync(dir).filter((file) => file.endsWith(".xlsx"));
    if (files.length === 0) throw new Error(`examples/${folder} holds no workbook`);
    return files.sort().map((file) => readFileSync(join(dir, file)));
  });
}

/**
 * Every fault of one manual: its anchors, its cells and its references.
 * @param {string} path - the manual source
 * @returns {Promise<string[]>}
 */
export async function manualFaults(path) {
  const { meta, body } = parseManual(readFileSync(path, "utf8"));
  const listPath = path.replace(/\.md$/, ".anchors.toml");
  const listed = existsSync(listPath) ? readAnchorList(listPath) : [];
  return [
    ...anchorFaults(headingsOf(body), listed, meta.product),
    ...(await cellFaults(cellsOf(body), exampleWorkbooks(meta.examples))),
    ...referenceFaults(referencesOf(body), loadReferences(PUBLIC_DIR)),
  ];
}

// The last commit that touched a file, so a build from one commit stamps the same dates.
function commitEpoch(path) {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%at", "--", path], { cwd: ROOT, encoding: "utf8" }).trim();
    return out ? Number(out) : undefined;
  } catch {
    return undefined;
  }
}

export const pageUrlOf = (page) => `${SITE_URL}/guides/${page}.html`;

// The first paragraph after the title, as the page's description.
function descriptionOf(body) {
  const paragraph = body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block && !block.startsWith("#") && !block.startsWith("<!--"));
  return (paragraph || "").replace(/\s+/g, " ").slice(0, 200);
}

// The screenshots the page shows move under guides/<product>/, beside the page.
// Each picture carries its own size, loads lazily and opens at full size, each table scrolls in
// its own box with its figures and codes kept whole, and two notes cited
// together are separated by a comma.
function pageFragment(path, product, epoch) {
  const fragment = generateHtmlFragment(path, epoch).replace(/ src="screenshots\//g, ` src="${product}/screenshots/`);
  const shown = [...fragment.matchAll(new RegExp(` src="${product}/screenshots/([^"]+)"`, "g"))].map((match) => match[1]);
  const target = join(GUIDES_DIR, product, "screenshots");
  mkdirSync(target, { recursive: true });
  for (const file of new Set(shown)) copyFileSync(join(dirname(path), "screenshots", file), join(target, file));
  const sizeOf = (src) => pngSize(readFileSync(join(GUIDES_DIR, src)));
  return fullSizeLinks(sizedImages(scrollableTables(unbrokenCellWords(separateTouchingFootnotes(fragment))), sizeOf));
}

/** The manifest of public/docs/, with the documents the manual build writes marked built and linked to their pages. */
export function writeManifest(builtPages) {
  const manifest = docsManifest(readdirSync(DOCS_DIR), builtPages);
  writeFileSync(join(DOCS_DIR, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export async function main(argv = process.argv.slice(2)) {
  const skipDocuments = argv.includes("--skip-documents");
  const builtPages = new Map();
  mkdirSync(GUIDES_DIR, { recursive: true });
  const videos = readVideos(GUIDES_DIR);
  for (const path of manualSources()) {
    const faults = await manualFaults(path);
    if (faults.length) throw new Error(`${path.slice(ROOT.length + 1)}:\n  ${faults.join("\n  ")}`);
    const { meta, body } = parseManual(readFileSync(path, "utf8"));
    const epoch = commitEpoch(path);
    const downloads = [
      { format: "PDF", filename: `${meta.docs}.pdf` },
      { format: "DOCX", filename: `${meta.docs}.docx` },
    ];
    if (!skipDocuments) {
      await generatePdf(path, join(DOCS_DIR, downloads[0].filename), epoch);
      await generateDocx(path, join(DOCS_DIR, downloads[1].filename), epoch);
    }
    const pageName = pageOf(meta);
    builtPages.set(meta.docs, `guides/${pageName}.html`);
    const pageUrl = pageUrlOf(pageName);
    const source = path.slice(ROOT.length + 1);
    const info = productInfo(meta.product);
    // A product's manual page carries its manual video; a walk-through beside
    // it (bst-getting-started) is not the manual the video shows.
    const isProductManual = pageName === meta.product;
    const ownVideo = isProductManual ? manualVideo(videos, meta.product) : null;
    const sidecar = sidecarOf(body, { meta, pageUrl });
    const page = manualPage(pageFragment(path, meta.product, epoch), {
      meta,
      pageUrl,
      source,
      description: descriptionOf(body),
      sections: sidecar.sections,
      trail: [
        { name: info.name, href: landingPage(meta.product), url: landingUrl(meta.product) },
        { name: isProductManual ? "Manual" : "Getting Started" },
      ],
      links: [
        { text: "PDF", href: `../docs/${encodeURIComponent(downloads[0].filename)}` },
        { text: "Word file", href: `../docs/${encodeURIComponent(downloads[1].filename)}` },
        ...(ownVideo ? [{ text: "Video", href: watchUrl(ownVideo.id) }] : []),
        { text: `Download the ${info.name} package`, href: downloadUrl(info.catalogueId) },
      ],
    });
    writeFileSync(join(GUIDES_DIR, `${pageName}.html`), page);
    writeFileSync(join(GUIDES_DIR, `${pageName}.index.json`), `${JSON.stringify(sidecar, null, 2)}\n`);
    console.log(
      `Manual ${pageName}: ${headingsOf(body).length} sections${skipDocuments ? "" : `, ${downloads.map((file) => file.filename).join(", ")}`}`,
    );
  }
  const manifest = writeManifest(builtPages);
  console.log(`Docs manifest: ${manifest.documents.length} documents, ${builtPages.size} built`);
  const help = { manuals: readManuals(GUIDES_DIR), ladder: readLadder(ROOT), videos };
  writeFileSync(join(GUIDES_DIR, HELP_PAGE), helpPage(help));
  writeFileSync(join(GUIDES_DIR, TASKS_PAGE), tasksPage(help));
  for (const entry of help.manuals) writeFileSync(join(GUIDES_DIR, landingPage(entry.info.product)), productLandingPage(entry, help));
  console.log(`Help page: ${help.manuals.length} manuals, ${help.ladder.length} ladder steps, ${help.videos.length} videos`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
