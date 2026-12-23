// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// help-page.js — the spreadsheets site's help page, guides/index.html: each
// product's manual and its sections, the Getting Started walk-through, the
// videos, the cheese shop ladder (a workbook download and a DIYA-GL book on
// diya-gl.co.uk for each step) and the knowledge base search. The page is made
// from the manual sidecars, guides/help-videos.json, the ladder's step folders
// and scripts/example-books.json, so it lists what those hold.

import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { SITE_URL, contentsTree, sectionTree } from "./manual.js";
import { COURSE_LESSONS, COURSE_UNITS } from "./diya-gl-course-definitions.js";
import { COURSE_DIR, COURSE_INDEX, lessonsOf, unitLevel, unitPageName } from "./course-pages.js";
import { HELP_URL } from "./package-builder.js";

export const HELP_PAGE = "index.html";
export const VIDEOS_FILE = "help-videos.json";
export const DIYA_GL_URL = "https://diya-gl.co.uk";

// Each product with a manual: its name, its id in catalogue.toml (the
// download page's ?product=), its DIYA-GL page, and the diya-gl:product a
// book of it declares.
export const HELP_PRODUCTS = [
  { product: "bst", name: "Basic Sole Trader", catalogueId: "BasicSoleTrader", diyaGlPage: "bst.html", bookProduct: "BasicSoleTrader" },
  { product: "se", name: "Self Employed", catalogueId: "SelfEmployed", diyaGlPage: "se.html", bookProduct: "SelfEmployed" },
  { product: "ltd", name: "Company", catalogueId: "Company", diyaGlPage: "ltd.html", bookProduct: "Company" },
  { product: "taxi", name: "Taxi Driver", catalogueId: "TaxiDriver", diyaGlPage: "taxi.html", bookProduct: "TaxiDriver" },
  { product: "payslip", name: "Payslip", catalogueId: "Payslip05", diyaGlPage: null, bookProduct: null },
];

const LADDER_DIR = join("examples", "cheese-shop");
const GETTING_STARTED = "-getting-started";

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const productInfo = (product) => {
  const info = HELP_PRODUCTS.find((one) => one.product === product);
  if (!info) throw new Error(`The help page has no product entry for manual product "${product}"`);
  return info;
};

const pageNameOf = (url) => new URL(url).pathname.split("/").pop();

export const youtubeUrl = (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
export const downloadUrl = (catalogueId) => `../download.html?product=${encodeURIComponent(catalogueId)}`;
export const diyaGlBookUrl = (page, key) => `${DIYA_GL_URL}/${page}?example=${encodeURIComponent(key)}`;

/**
 * The manual sidecars in guides/, grouped by product: the manual and its
 * Getting Started walk-through, in HELP_PRODUCTS order.
 * @param {string} guidesDir
 * @returns {{info: object, manual: object, gettingStarted: object|null}[]}
 */
export function readManuals(guidesDir) {
  const sidecars = readdirSync(guidesDir)
    .filter((file) => file.endsWith(".index.json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(guidesDir, file), "utf8")));
  const byProduct = new Map();
  for (const sidecar of sidecars) {
    const entry = byProduct.get(sidecar.product) || { info: productInfo(sidecar.product), manual: null, gettingStarted: null };
    if (pageNameOf(sidecar.url).endsWith(`${GETTING_STARTED}.html`)) entry.gettingStarted = sidecar;
    else entry.manual = sidecar;
    byProduct.set(sidecar.product, entry);
  }
  return HELP_PRODUCTS.filter((info) => byProduct.has(info.product)).map((info) => {
    const entry = byProduct.get(info.product);
    if (!entry.manual) throw new Error(`guides/ holds a walk-through for ${info.product} but no manual`);
    return entry;
  });
}

/**
 * The cheese shop's ladder steps, each with its title from the step's README,
 * its product from book.toml and its key on the DIYA-GL product page from
 * scripts/example-books.json.
 * @param {string} root - the repository root
 * @returns {{step: string, title: string, business: string, info: object, key: string, page: string}[]}
 */
export function readLadder(root) {
  const examples = JSON.parse(readFileSync(join(root, "scripts", "example-books.json"), "utf8"));
  const offered = Object.entries(examples).flatMap(([page, list]) => list.map((example) => ({ ...example, page })));
  return readdirSync(join(root, LADDER_DIR), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
    .map((folder) => {
      const readme = readFileSync(join(root, LADDER_DIR, folder, "README.md"), "utf8");
      const heading = readme.match(/^# .*?, step (L\d+): (.+)$/m);
      if (!heading) throw new Error(`${LADDER_DIR}/${folder}/README.md has no "step Ln: title" heading`);
      const book = readFileSync(join(root, LADDER_DIR, folder, "book.toml"), "utf8");
      const bookProduct = book.match(/"diya-gl:product" = "([^"]+)"/)[1];
      const business = book.match(/organizationIdentifier = "([^"]+)"/)[1];
      const info = HELP_PRODUCTS.find((one) => one.bookProduct === bookProduct);
      if (!info) throw new Error(`${LADDER_DIR}/${folder} is a ${bookProduct} book, which no help product names`);
      const example = offered.find((one) => one.dir === "cheese-shop" && one.product === folder);
      if (!example) throw new Error(`scripts/example-books.json does not offer ${LADDER_DIR}/${folder}, so diya-gl.co.uk cannot open it`);
      return { step: heading[1], title: heading[2], business, info, key: example.key, page: `${example.page}.html` };
    });
}

/** The videos of guides/help-videos.json. */
export function readVideos(guidesDir) {
  return JSON.parse(readFileSync(join(guidesDir, VIDEOS_FILE), "utf8"));
}

/**
 * The manual video of a product: of the help-videos.json entries for that
 * product, the one titled "<product name> manual". A product can have other
 * videos (the Company's Companies House walk-through), so the title is what
 * tells the manual's own video apart.
 * @param {{product: string, title: string, youtubeId: string}[]} videos
 * @param {string} product
 * @returns {{product: string, title: string, youtubeId: string}}
 */
export function manualVideo(videos, product) {
  const info = productInfo(product);
  const own = videos.filter((video) => video.product === product && video.youtubeId);
  const manual = own.filter((video) => video.title === `${info.name} manual`);
  if (manual.length !== 1) {
    throw new Error(
      `${VIDEOS_FILE} needs exactly one "${info.name} manual" video for product "${product}"; it has ${manual.length} of its ${own.length} entries for that product`,
    );
  }
  return manual[0];
}

/** Everything the help page lists, read from the repository. */
export function readHelpInputs(root, guidesDir) {
  return { manuals: readManuals(guidesDir), ladder: readLadder(root), videos: readVideos(guidesDir) };
}

function videoList(videos) {
  return `<ul class="help-videos">
${videos.map((video) => `          <li><a href="${youtubeUrl(video.youtubeId)}">${escapeHtml(video.title)}</a></li>`).join("\n")}
        </ul>`;
}

// The bookkeeping course's units, each with its code, AAT level and lessons,
// and the course index.
function coursesSection() {
  const units = COURSE_UNITS.map(
    (unit) =>
      `            <li><a href="../${COURSE_DIR}/${unitPageName(unit)}">${escapeHtml(unit.title)}</a>, ${escapeHtml(unit.code)}, ${escapeHtml(unitLevel(unit))}: ${lessonsOf(unit).length} lessons</li>`,
  );
  return `<section id="courses" aria-labelledby="courses-title">
          <h2 id="courses-title">Courses</h2>
          <p>Bookkeeping lessons in ${COURSE_UNITS.length} units, ${COURSE_LESSONS.length} in all, mapped to AAT learning outcomes and worked in the cheese shop's DIYA-GL book. AAT has not written or approved them. <a href="../${COURSE_DIR}/${COURSE_INDEX}">All the courses and their lessons</a>.</p>
          <ul class="help-courses">
${units.join("\n")}
          </ul>
        </section>`;
}

function ladderTable(ladder) {
  const rows = ladder.map(
    (step) => `            <tr id="ladder-${step.step.toLowerCase()}">
              <th scope="row">${escapeHtml(step.step)}</th>
              <td>${escapeHtml(step.title.charAt(0).toUpperCase() + step.title.slice(1))}<br /><span class="help-business">${escapeHtml(step.business)}</span></td>
              <td><a href="${downloadUrl(step.info.catalogueId)}" aria-label="Download the ${escapeHtml(step.info.name)} workbook for ${escapeHtml(step.step)}">Download</a></td>
              <td><a href="${diyaGlBookUrl(step.page, step.key)}" aria-label="Open the ${escapeHtml(step.step)} DIYA-GL book on diya-gl.co.uk">Open</a></td>
            </tr>`,
  );
  return `<table class="help-ladder">
          <caption>The cheese shop ladder: each step's workbook and its DIYA-GL book</caption>
          <thead>
            <tr><th scope="col">Step</th><th scope="col">What it covers</th><th scope="col">Workbook</th><th scope="col">DIYA-GL book</th></tr>
          </thead>
          <tbody>
${rows.join("\n")}
          </tbody>
        </table>`;
}

// A manual's contents tree for the help page, without its contact chapter,
// which every manual ends on.
function manualTree(sidecar) {
  const nodes = sectionTree(sidecar.sections).filter((node) => node.title !== "Contact Information");
  return contentsTree(nodes, pageNameOf(sidecar.url));
}

// Every manual's contents: product, chapter, section, each level a twisty.
function contentsSection(manuals) {
  const products = manuals.map(({ info, manual, gettingStarted }) => {
    const walkThrough = gettingStarted
      ? `
<li><details><summary>Getting Started walk-through</summary><ul>
<li><a href="${pageNameOf(gettingStarted.url)}">Open the walk-through</a></li>
</ul>${manualTree(gettingStarted)}</details></li>`
      : "";
    return `<li><details id="contents-${info.product}"><summary>${escapeHtml(info.name)}</summary><ul>
<li><a href="${pageNameOf(manual.url)}">Open the ${escapeHtml(info.name)} manual</a></li>${walkThrough}
</ul>${manualTree(manual)}</details></li>`;
  });
  return `<section id="contents" aria-labelledby="contents-title">
          <h2 id="contents-title">Contents of the manuals</h2>
          <p>Open a product, then a chapter, to see its sections.</p>
          <ul class="contents-tree help-tree">
${products.join("\n")}
          </ul>
        </section>`;
}

function productSection({ info, manual, gettingStarted }, videos) {
  const own = videos.filter((video) => video.product === info.product);
  const parts = [
    `        <section class="help-product" id="${info.product}" aria-labelledby="${info.product}-title">`,
    `          <h2 id="${info.product}-title">${escapeHtml(info.name)}</h2>`,
    `          <p><a href="${pageNameOf(manual.url)}">${escapeHtml(manual.title)}</a>, ${manual.sections.length} sections${
      info.catalogueId ? ` &middot; <a href="${downloadUrl(info.catalogueId)}">Download the ${escapeHtml(info.name)} workbook</a>` : ""
    }${info.diyaGlPage ? ` &middot; <a href="${DIYA_GL_URL}/${info.diyaGlPage}">${escapeHtml(info.name)} on diya-gl.co.uk</a>` : ""}</p>`,
  ];
  if (gettingStarted) {
    parts.push(
      `          <p>Getting Started: <a href="${pageNameOf(gettingStarted.url)}">${escapeHtml(gettingStarted.title)}</a>, ${gettingStarted.sections.length} sections</p>`,
    );
  }
  if (own.length) parts.push(`          <h3>Videos</h3>`, `          ${videoList(own)}`);
  parts.push(`        </section>`);
  return parts.join("\n");
}

/**
 * The help page.
 * @param {{manuals: object[], ladder: object[], videos: {product: string, title: string, youtubeId: string}[]}} inputs
 * @returns {string}
 */
export function helpPage({ manuals, ladder, videos }) {
  const published = videos.filter((video) => video.youtubeId);
  const general = published.filter((video) => video.product === "all");
  const title = "Help: manuals, examples and videos - DIY Accounting Spreadsheets";
  const description =
    "Help with your records: the manual for each spreadsheet, the Getting Started walk-through, the videos, the cheese shop worked examples and the knowledge base search.";
  const breadcrumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "DIY Accounting Spreadsheets", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": "Help", "item": HELP_URL },
    ],
  });
  return `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Written by app/bin/build-manuals.js through app/lib/help-page.js: edit the manuals, help-videos.json or the ladder, then build. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" type="image/svg+xml" href="../favicon.svg" />
    <link rel="icon" type="image/x-icon" href="../favicon.ico" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${HELP_URL}" />
    <meta property="og:url" content="${HELP_URL}" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary" />
    <link rel="stylesheet" href="../spreadsheets.css" />
    <script type="application/ld+json">${breadcrumbs.replaceAll("<", "\\u003c")}</script>
    <script src="../lib/analytics.js"></script>
    <script src="../lib/consent-banner.js"></script>
  </head>
  <body>
    <a href="#mainContent" class="skip-link">Skip to main content</a>
    <nav class="top-nav" aria-label="Main navigation">
      <a href="../index.html">Products</a>
      <a href="https://diya-gl.co.uk/">DIYA-GL</a>
      <a href="../download.html">Download</a>
      <a href="../knowledge-base.html">Knowledge Base</a>
      <a href="../community.html">Community</a>
      <a href="https://submit.diyaccounting.co.uk/?utm_source=spreadsheets&amp;utm_medium=nav">Submit VAT MTD</a>
      <a href="../donate.html">Donate</a>
      <a href="index.html" class="nav-current" aria-current="page">Help</a>
    </nav>
    <header>
      <h1>DIY Accounting Spreadsheets</h1>
      <p class="subtitle">Excel bookkeeping and accounting software for UK small businesses</p>
    </header>
    <main id="mainContent">
      <article class="manual help">
        <h1>Help</h1>
        <p>Help with your records: the manual for each spreadsheet and every section in it, the Getting Started walk-through, the videos, and the cheese shop's worked examples as workbooks and as DIYA-GL books. A DIYA-GL book is your records in the form the DIYA-GL pages on diya-gl.co.uk read and check.</p>
        <nav class="help-contents" aria-label="On this page">
          <ul>
            <li><a href="#search">Search the knowledge base</a></li>
            <li><a href="#ladder">The cheese shop ladder</a></li>
            <li><a href="#videos">Videos</a></li>
            <li><a href="#courses">Courses</a></li>
${manuals.map(({ info }) => `            <li><a href="#${info.product}">${escapeHtml(info.name)}</a></li>`).join("\n")}
            <li><a href="#contents">Contents of the manuals</a></li>
          </ul>
        </nav>
        <section id="search" aria-labelledby="search-title">
          <h2 id="search-title">Search the knowledge base</h2>
          <p><a href="../knowledge-base.html">Search the knowledge base</a> for articles on bookkeeping, VAT, payroll and tax.</p>
        </section>
        <section id="ladder" aria-labelledby="ladder-title">
          <h2 id="ladder-title">The cheese shop ladder</h2>
          <p>One business, the Curdwell Cheese Shop, worked through ${ladder.length} steps from a first year as a sole trader to a company with VAT and a payroll. Each step has the workbook to download and a DIYA-GL book that opens on diya-gl.co.uk.</p>
        ${ladderTable(ladder)}
        </section>
        <section id="videos" aria-labelledby="videos-title">
          <h2 id="videos-title">Videos</h2>
          <p>For every product:</p>
          ${videoList(general)}
          <p>Each product's own videos are with its manual below.</p>
        </section>
        ${coursesSection()}
${manuals.map((entry) => productSection(entry, published)).join("\n")}
        ${contentsSection(manuals)}
      </article>
    </main>
    <footer>
      <div class="footer-content">
        <div class="footer-left">
          <a href="https://diyaccounting.co.uk">diyaccounting.co.uk</a>
          <a href="../knowledge-base.html">knowledge base</a>
          <a href="https://submit.diyaccounting.co.uk/privacy.html">privacy</a>
          <a href="https://submit.diyaccounting.co.uk/terms.html">terms</a>
          <a href="https://submit.diyaccounting.co.uk/accessibility.html">accessibility</a>
        </div>
        <div class="footer-center">
          <p>
            DIY Accounting Spreadsheets&trade; is free to use, source available under the
            <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/blob/main/LICENSE">PolyForm Internal Use License</a>.
            <a href="https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk">Source on GitHub</a>.
          </p>
          <p>&copy; 2006-2026 DIY Accounting Limited</p>
        </div>
      </div>
    </footer>
  </body>
</html>
`;
}
