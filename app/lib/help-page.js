// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// help-page.js — the spreadsheets site's help pages: the help page itself
// (guides/index.html), a landing page for each product (guides/<product>/) and
// the task index (guides/tasks.html). They are made from the manual sidecars,
// guides/help-videos.json, the jobs of help-jobs.js, the ladder's step folders
// and scripts/example-books.json, so they list what those hold.

import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { SITE_URL, contentsTree, sectionTree } from "./manual.js";
import { COURSE_LESSONS, COURSE_UNITS } from "./diya-gl-course-definitions.js";
import { COURSE_DIR, COURSE_INDEX, lessonsOf, unitLevel, unitPageName } from "./course-pages.js";
import { HELP_URL } from "./package-builder.js";
import { HELP_JOBS } from "./help-jobs.js";
import { searchField } from "./knowledge-base.js";
import { shareTags } from "./share-tags.js";

export const HELP_PAGE = "index.html";
export const TASKS_PAGE = "tasks.html";
export const VIDEOS_FILE = "help-videos.json";
export const DIYA_GL_URL = "https://diya-gl.co.uk";

// Each product with a manual: its name, its id in catalogue.toml (the
// download page's ?product=), its DIYA-GL page, and the diya-gl:product a
// book of it declares. suits says whose records it keeps.
export const HELP_PRODUCTS = [
  {
    product: "bst",
    name: "Basic Sole Trader",
    suits: "For a sole trader with no VAT and no employees.",
    catalogueId: "BasicSoleTrader",
    diyaGlPage: "bst.html",
    bookProduct: "BasicSoleTrader",
  },
  {
    product: "se",
    name: "Self Employed",
    suits: "For a sole trader, with or without VAT and employees.",
    catalogueId: "SelfEmployed",
    diyaGlPage: "se.html",
    bookProduct: "SelfEmployed",
  },
  {
    product: "ltd",
    name: "Company",
    suits: "For a limited company, with or without VAT and employees.",
    catalogueId: "Company",
    diyaGlPage: "ltd.html",
    bookProduct: "Company",
  },
  {
    product: "taxi",
    name: "Taxi Driver",
    suits: "For a taxi, private hire, van or courier driver.",
    catalogueId: "TaxiDriver",
    diyaGlPage: "taxi.html",
    bookProduct: "TaxiDriver",
  },
  {
    product: "payslip",
    name: "Payslip",
    suits: "For an employer of up to 5 people who needs payslips.",
    catalogueId: "Payslip05",
    diyaGlPage: null,
    bookProduct: null,
  },
];

const LADDER_DIR = join("examples", "cheese-shop");

// What each ladder step adds to the one before it.
const LADDER_ADDS = {
  L1: "sales, purchases, stock and a van",
  L2: "a bank account, a till and equipment",
  L3: "VAT returns, with wine and kitchenware beside the zero-rated cheese",
  L4: "an employee, payslips and PAYE",
  L5: "a limited company, a director's salary, a director's loan and a dividend",
  L6: "VAT returns for the company",
  L7: "a second director, new equipment, a car and vans, accruals and prepayments",
  L8: "takings and mileage on the Taxi Driver workbook, and the choice of mileage or actual costs",
};
const GETTING_STARTED = "-getting-started";

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const productInfo = (product) => {
  const info = HELP_PRODUCTS.find((one) => one.product === product);
  if (!info) throw new Error(`The help page has no product entry for manual product "${product}"`);
  return info;
};

const pageNameOf = (url) => new URL(url).pathname.split("/").pop();

/** A product's landing page, from guides/. */
export const landingPage = (product) => `${product}/index.html`;
export const landingUrl = (product) => `${HELP_URL}${product}/`;

/** The permanent address of a video by its id in Submit's list: it opens the current recording. */
export const watchUrl = (id) => `https://submit.diyaccounting.co.uk/watch/${encodeURIComponent(id)}`;
export const downloadUrl = (catalogueId) => `../download.html?product=${encodeURIComponent(catalogueId)}`;
/** A ladder step's filled workbook, from guides/. The deploy puts the zips there, outside zips/, so none counts as a package download. */
export const exampleWorkbookUrl = (key) => `../examples/${encodeURIComponent(key)}.zip`;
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
 * @returns {{step: string, title: string, adds: string, business: string, info: object, key: string, page: string}[]}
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
      const adds = LADDER_ADDS[heading[1]];
      if (!adds) throw new Error(`help-page.js does not say what ladder step ${heading[1]} adds`);
      return { step: heading[1], title: heading[2], adds, business, info, key: example.key, page: `${example.page}.html` };
    });
}

/** A ladder step's walkthrough page, from guides/. */
export const walkthroughPage = ({ step }) => `ladder/${step.toLowerCase()}.html`;

// An entry's id is the video's id in Submit's list. It has a youtubeId only
// when the download page plays it in place, and listed is false when it does
// nothing else.
/** The videos of guides/help-videos.json that the pages link. */
export function readVideos(guidesDir) {
  return JSON.parse(readFileSync(join(guidesDir, VIDEOS_FILE), "utf8")).filter((video) => video.listed !== false);
}

/**
 * The manual video of a product: of the help-videos.json entries for that
 * product, the one titled "<product name> manual". A product can have other
 * videos (the Company's Companies House walk-through), so the title is what
 * tells the manual's own video apart.
 * @param {{id: string, product: string, title: string}[]} videos
 * @param {string} product
 * @returns {{id: string, product: string, title: string}}
 */
export function manualVideo(videos, product) {
  const info = productInfo(product);
  const own = videos.filter((video) => video.product === product);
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
${videos.map((video) => `          <li><a href="${watchUrl(video.id)}">${escapeHtml(video.title)}</a></li>`).join("\n")}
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
              <td><a href="${walkthroughPage(step)}">${escapeHtml(capital(step.title))}</a><br /><span class="help-business">${escapeHtml(step.business)}</span></td>
              <td>${escapeHtml(capital(step.adds))}</td>
              <td><a href="${exampleWorkbookUrl(step.key)}" aria-label="Filled workbook of ${escapeHtml(step.step)}, ${escapeHtml(step.title)}">Filled workbook</a></td>
              <td><a href="${diyaGlBookUrl(step.page, step.key)}" aria-label="Open the ${escapeHtml(step.step)} DIYA-GL book on diya-gl.co.uk">Open</a></td>
            </tr>`,
  );
  return `<div class="table-scroll" role="region" aria-label="The cheese shop ladder's steps" tabindex="0"><table class="help-ladder">
          <caption>The cheese shop ladder: each step's walkthrough, its workbook and its DIYA-GL book</caption>
          <thead>
            <tr><th scope="col">Step</th><th scope="col">Walkthrough</th><th scope="col">What it adds</th><th scope="col">Workbook</th><th scope="col">DIYA-GL book</th></tr>
          </thead>
          <tbody>
${rows.join("\n")}
          </tbody>
        </table></div>`;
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

// The parts of a manual section and of every section inside it.
function sectionWithin(sidecar, anchor) {
  const at = sidecar.sections.findIndex((section) => section.anchor === anchor);
  if (at < 0) throw new Error(`help-jobs.js names ${anchor}, which is no section of ${pageNameOf(sidecar.url)}`);
  const inner = sidecar.sections.slice(at + 1);
  const end = inner.findIndex((section) => section.level <= sidecar.sections[at].level);
  return [sidecar.sections[at], ...(end < 0 ? inner : inner.slice(0, end))];
}

// The ladder step a section works its figures on: the one its text names most, the earliest of equals.
function exampleStep(sections, ladder) {
  const text = sections.map((section) => section.text).join(" ");
  const named = ladder.map((step) => ({ step, times: text.match(new RegExp(`\\b${step.step}\\b`, "g"))?.length || 0 }));
  const most = Math.max(...named.map((one) => one.times));
  return most ? named.find((one) => one.times === most).step : null;
}

/**
 * The jobs of one product: each with the address of its manual section, the
 * walk-through's step, the ladder step of its worked example and its video.
 * Addresses are from guides/.
 * @param {{info: object, manual: object, gettingStarted: object|null}} entry
 * @param {{ladder: object[], videos: object[]}} inputs
 * @returns {{id: string, title: string, main: boolean, href: string, walkThrough: object|null, step: object|null, video: object|null}[]}
 */
export function productJobs({ info, manual, gettingStarted }, { ladder, videos }) {
  return HELP_JOBS.flatMap((job) => {
    const anchor = job.sections[info.product];
    const stepAnchor = gettingStarted && job.walkThrough;
    if (!anchor && !stepAnchor) return [];
    const link = (sidecar, id) => `${pageNameOf(sidecar.url)}#${id}`;
    const sections = anchor ? sectionWithin(manual, anchor) : [];
    const [walk] = stepAnchor ? sectionWithin(gettingStarted, stepAnchor) : [];
    const shown = sections.flatMap((section) => section.videos);
    return [
      {
        id: job.id,
        title: job.title,
        main: Boolean(job.main),
        href: anchor ? link(manual, anchor) : link(gettingStarted, stepAnchor),
        walkThrough: walk ? { href: link(gettingStarted, stepAnchor), title: walk.title } : null,
        step: exampleStep(sections, ladder),
        video: videos.find((video) => shown.includes(video.id)) || null,
      },
    ];
  });
}

// One job on a product's landing page: its section, then the step, the example and the video it has.
function jobItem(job) {
  const more = [
    job.walkThrough &&
      job.walkThrough.href !== job.href &&
      `<a href="../${job.walkThrough.href}">Walk-through step ${escapeHtml(job.walkThrough.title)}</a>`,
    job.step && `<a href="../${walkthroughPage(job.step)}">Worked example ${job.step.step}: ${escapeHtml(job.step.title)}</a>`,
    job.video && `<a href="${watchUrl(job.video.id)}">Video: ${escapeHtml(job.video.title)}</a>`,
  ].filter(Boolean);
  const links = more.length ? `\n<ul>${more.map((one) => `<li>${one}</li>`).join("")}</ul>` : "";
  return `<li><a class="help-job" href="../${job.href}">${escapeHtml(job.title)}</a>${links}</li>`;
}

/**
 * A product's landing page, guides/<product>/index.html.
 * @param {{info: object, manual: object, gettingStarted: object|null}} entry
 * @param {{ladder: object[], videos: object[]}} inputs
 * @returns {string}
 */
export function productLandingPage(entry, { ladder, videos }) {
  const { info, manual, gettingStarted } = entry;
  const name = escapeHtml(info.name);
  const own = videos.filter((video) => video.product === info.product);
  const steps = ladder.filter((step) => step.info.product === info.product);
  const links = [
    `<a href="../${pageNameOf(manual.url)}">The ${name} manual</a>`,
    gettingStarted && `<a href="../${pageNameOf(gettingStarted.url)}">Getting Started walk-through</a>`,
    `<a href="../${downloadUrl(info.catalogueId)}">Download the ${name} package</a>`,
    info.diyaGlPage && `<a href="${DIYA_GL_URL}/${info.diyaGlPage}">${name} on diya-gl.co.uk</a>`,
  ].filter(Boolean);
  const examples = steps.length
    ? `
        <section id="examples" aria-labelledby="examples-title">
          <h3 id="examples-title">Worked examples</h3>
          <ul>
${steps
  .map(
    (step) =>
      `            <li><a href="../${walkthroughPage(step)}">${step.step}: ${escapeHtml(capital(step.title))}</a>, ${escapeHtml(step.business)}: <a href="../${exampleWorkbookUrl(step.key)}" aria-label="Filled workbook of ${step.step}">filled workbook</a></li>`,
  )
  .join("\n")}
          </ul>
        </section>`
    : "";
  return guidesPage({
    title: `${info.name} spreadsheet help: jobs, manual and videos - DIY Accounting Spreadsheets`,
    description: `Help with the ${info.name} spreadsheet, job by job: each one opens the section of the manual that shows where to type and what to check.`,
    pageUrl: landingUrl(info.product),
    trail: [
      { name: "Help", href: `../${HELP_PAGE}`, url: HELP_URL },
      { name: info.name, url: landingUrl(info.product) },
    ],
    up: "../../",
    main: `
      <article class="manual help-landing">
        <h2>${name} help</h2>
        <p>${escapeHtml(info.suits)}</p>
        <p class="manual-links">${links.join(" &middot; ")}</p>
        <section id="jobs" aria-labelledby="jobs-title">
          <h3 id="jobs-title">What do you want to do?</h3>
          <ul class="help-jobs">
${productJobs(entry, { ladder, videos }).map(jobItem).join("\n")}
          </ul>
        </section>${examples}
        <section id="videos" aria-labelledby="videos-title">
          <h3 id="videos-title">Videos</h3>
          ${videoList(own)}
        </section>
      </article>`,
  });
}

// One job with a link for each product that does it, and for each its worked example when withExamples. Addresses are from guides/.
function jobAcrossProducts(job, products, { withExamples = false } = {}) {
  const links = products
    .flatMap(({ info, jobs }) => jobs.filter((one) => one.id === job.id).map((one) => ({ info, href: one.href, step: one.step })))
    .map(({ info, href, step }) => {
      const example =
        withExamples && step
          ? `, <a href="${walkthroughPage(step)}" aria-label="${escapeHtml(`${job.title}: worked example ${step.step}`)}">example ${step.step}</a>`
          : "";
      return `<li><a href="${href}" aria-label="${escapeHtml(`${job.title}: ${info.name}`)}">${escapeHtml(info.name)}</a>${example}</li>`;
    });
  return `<ul class="help-job-products">${links.join("")}</ul>`;
}

const jobsByProduct = ({ manuals, ladder, videos }) =>
  manuals.map((entry) => ({ info: entry.info, jobs: productJobs(entry, { ladder, videos }) }));

/**
 * The landing pages and the task index as entries of the search index: what
 * each is called, and the jobs that a reader can find it by.
 * @param {{info: object}[]} manuals - from readManuals
 * @returns {{id: string, title: string, description: string, product: string, within: string, url: string, text: string}[]}
 */
export function helpPageEntries(manuals) {
  const jobsText = (jobs) => `${jobs.map((job) => job.title).join(". ")}.`;
  const landings = manuals.map(({ info }) => ({
    id: `help-${info.product}`,
    title: `${info.name} help`,
    description: `Every job in the ${info.name} spreadsheet, with its guide section, its worked example and its video.`,
    product: info.name,
    within: "",
    url: `guides/${landingPage(info.product)}`,
    text: jobsText(HELP_JOBS.filter((job) => job.sections[info.product])),
  }));
  const tasks = {
    id: "help-tasks",
    title: "Every task",
    description: "Find a task, such as the VAT return or the year end, and open the section of your product's manual that does it.",
    product: "",
    within: "",
    url: `guides/${TASKS_PAGE}`,
    text: jobsText(HELP_JOBS),
  };
  return [...landings, tasks];
}

/**
 * The task index, guides/tasks.html: every job, with each product's section for it.
 * @param {{manuals: object[], ladder: object[], videos: object[]}} inputs
 * @returns {string}
 */
export function tasksPage(inputs) {
  const products = jobsByProduct(inputs);
  const rows = HELP_JOBS.map(
    (job) =>
      `            <div id="${job.id}"><dt>${escapeHtml(job.title)}</dt><dd>${jobAcrossProducts(job, products, { withExamples: true })}</dd></div>`,
  );
  return guidesPage({
    title: "Every task in the spreadsheet manuals - DIY Accounting Spreadsheets",
    description:
      "Find a bookkeeping task, such as the VAT return, the year end, fixed assets or the payroll, and open the section of your product's manual that does it.",
    pageUrl: `${HELP_URL}${TASKS_PAGE}`,
    trail: [
      { name: "Help", href: HELP_PAGE, url: HELP_URL },
      { name: "Every task", url: `${HELP_URL}${TASKS_PAGE}` },
    ],
    up: "../",
    main: `
      <article class="manual">
        <h2>Every task</h2>
        <p>Find the task, then select your product. The link opens the section of its manual that does the task. An example shows the task worked in the cheese shop's records.</p>
        <dl class="help-tasks">
${rows.join("\n")}
        </dl>
      </article>`,
  });
}

// The four jobs most readers come for, ahead of everything else.
function mainJobs(inputs) {
  const products = jobsByProduct(inputs);
  const jobs = HELP_JOBS.filter((job) => job.main).map(
    (job) => `            <div><dt>${escapeHtml(job.title)}</dt><dd>${jobAcrossProducts(job, products)}</dd></div>`,
  );
  return `<section id="jobs" aria-labelledby="jobs-title">
          <h2 id="jobs-title">What do you want to do?</h2>
          <dl class="help-tasks">
${jobs.join("\n")}
          </dl>
          <p><a href="${TASKS_PAGE}">Every task, for every product</a></p>
        </section>`;
}

// A card for each product. Its id is the address other pages link to.
function productCards(manuals) {
  const cards = manuals.map(
    ({ info, manual }) => `            <li id="${info.product}">
              <h3><a href="${landingPage(info.product)}">${escapeHtml(info.name)}</a></h3>
              <p>${escapeHtml(info.suits)}</p>
              <p><a href="${pageNameOf(manual.url)}" aria-label="The ${escapeHtml(info.name)} manual">Manual</a></p>
              <p><a href="${downloadUrl(info.catalogueId)}" aria-label="Blank package for ${escapeHtml(info.name)}">Blank package</a></p>
            </li>`,
  );
  return `<section id="products" aria-labelledby="products-title">
          <h2 id="products-title">Help by product</h2>
          <ul class="help-cards">
${cards.join("\n")}
          </ul>
        </section>`;
}

function videosSection(manuals, videos) {
  const groups = manuals
    .map(({ info }) => ({ info, own: videos.filter((video) => video.product === info.product) }))
    .filter(({ own }) => own.length)
    .map(({ info, own }) => `          <h3>${escapeHtml(info.name)}</h3>\n          ${videoList(own)}`);
  return `<section id="videos" aria-labelledby="videos-title">
          <h2 id="videos-title">Videos</h2>
          <h3>Every product</h3>
          ${videoList(videos.filter((video) => video.product === "all"))}
${groups.join("\n")}
        </section>`;
}

/**
 * A page of guides/: the site's head, navigation and footer around its text.
 * @param {{title: string, description: string, pageUrl: string, trail: {name: string, href?: string, url: string}[], up: string, main: string, scripts?: string[], source?: string}} page -
 *   scripts are the page's own, from lib/; source says what writes the page and what to edit; trail is the breadcrumb below the home page, whose last entry is the page itself; up leads from the page to the site's root
 * @returns {string}
 */
export function guidesPage({
  title,
  description,
  pageUrl,
  trail,
  up,
  main,
  scripts = [],
  source = "app/bin/build-manuals.js through app/lib/help-page.js: edit the manuals, help-jobs.js, help-videos.json or the ladder",
}) {
  const breadcrumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [{ name: "DIY Accounting Spreadsheets", url: `${SITE_URL}/` }, ...trail].map((one, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "name": one.name,
      "item": one.url,
    })),
  });
  const crumbs =
    trail.length > 1
      ? `
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <ol>${trail
          .map((one) =>
            one.href
              ? `<li><a href="${one.href}">${escapeHtml(one.name)}</a></li>`
              : `<li aria-current="page">${escapeHtml(one.name)}</li>`,
          )
          .join("")}</ol>
      </nav>`
      : "";
  return `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Written by ${source}, then build. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" type="image/svg+xml" href="${up}favicon.svg" />
    <link rel="icon" type="image/x-icon" href="${up}favicon.ico" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${pageUrl}" />
    <meta property="og:url" content="${pageUrl}" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary" />
${shareTags({ title, description })}
    <link rel="stylesheet" href="${up}spreadsheets.css" />
    <script type="application/ld+json">${breadcrumbs.replaceAll("<", "\\u003c")}</script>
    <script src="${up}lib/analytics.js"></script>
    <script src="${up}lib/consent-banner.js"></script>${scripts.map((file) => `\n    <script src="${up}lib/${file}" defer></script>`).join("")}
  </head>
  <body>
    <a href="#mainContent" class="skip-link">Skip to main content</a>
    <nav class="top-nav" aria-label="Main navigation">
      <a href="${up}index.html">Products</a>
      <a href="https://diya-gl.co.uk/">DIYA-GL</a>
      <a href="${up}download.html">Download</a>
      <a href="${up}knowledge-base.html">Knowledge Base</a>
      <a href="${up}community.html">Community</a>
      <a href="https://submit.diyaccounting.co.uk/?utm_source=spreadsheets&amp;utm_medium=nav">Submit VAT MTD</a>
      <a href="${up}donate.html">Donate</a>
      <a href="${up}guides/index.html" class="nav-current" aria-current="page">Help</a>
    </nav>
    <header>
      <h1>DIY Accounting Spreadsheets</h1>
      <p class="subtitle">Excel bookkeeping and accounting software for UK small businesses</p>
    </header>
    <main id="mainContent">${crumbs}
${main.replace(/^\n/, "")}
    </main>
    <footer>
      <div class="footer-content">
        <div class="footer-left">
          <a href="https://diyaccounting.co.uk">diyaccounting.co.uk</a>
          <a href="${up}knowledge-base.html">knowledge base</a>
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

/**
 * The help page, in the order a reader needs it: the search, the jobs, the
 * products, the courses, the worked examples, the videos and every section.
 * @param {{manuals: object[], ladder: object[], videos: {id: string, product: string, title: string}[]}} inputs
 * @returns {string}
 */
export function helpPage(inputs) {
  const { manuals, ladder } = inputs;
  return guidesPage({
    title: "Help: manuals, examples and videos - DIY Accounting Spreadsheets",
    description:
      "Help with your records: the manual for each spreadsheet, the Getting Started walk-through, the videos, the cheese shop worked examples and the knowledge base search.",
    pageUrl: HELP_URL,
    trail: [{ name: "Help", url: HELP_URL }],
    up: "../",
    main: `
      <article class="manual help">
        <h1>Help</h1>
        <p>Help with your records: what each job needs, the manual for each spreadsheet, the videos, and the cheese shop's worked examples as workbooks and as DIYA-GL books. A DIYA-GL book is your records in the form the DIYA-GL pages on diya-gl.co.uk read and check.</p>
        <section id="search" aria-labelledby="search-title">
          <h2 id="search-title">Search</h2>
          ${searchField()}
        </section>
        ${mainJobs(inputs)}
        ${productCards(manuals)}
        ${coursesSection()}
        <section id="ladder" aria-labelledby="ladder-title">
          <h2 id="ladder-title">The cheese shop ladder</h2>
          <p>One business, the Curdwell Cheese Shop, worked through ${ladder.length} steps from a first year as a sole trader to a company with VAT and a payroll. Each step has a walkthrough with a picture of each entry, its workbook, filled in for the whole year, to download and a DIYA-GL book that opens on diya-gl.co.uk.</p>
        ${ladderTable(ladder)}
        </section>
        ${videosSection(manuals, inputs.videos)}
        ${contentsSection(manuals)}
      </article>`,
  });
}
