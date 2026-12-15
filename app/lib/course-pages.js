// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// course-pages.js — the bookkeeping course's web pages and help sidecar, made
// from the lesson definitions the DIYA-GL MCP reads, so the pages, the sidecar
// and the tutorials say the same thing.

import { COURSE, COURSE_UNITS, COURSE_LESSONS } from "./diya-gl-course-definitions.js";
import { LADDER_BOOKS } from "./diya-gl-sample-ladder.js";
import { readFileSync } from "fs";
import { join } from "path";
import { SITE_URL } from "./manual.js";

const SOURCE_TREE = "https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/tree/main";

export const COURSE_DIR = "courses";
export const SIDECAR_FILE = `${COURSE.id}.index.json`;

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A unit page's file name: the unit code in lower case, with hyphens in place of its slashes. */
export const unitPageName = (unit) => `${unit.code.toLowerCase().replaceAll("/", "-")}.html`;

export const unitPageUrl = (unit) => `${SITE_URL}/${COURSE_DIR}/${unitPageName(unit)}`;

export const lessonsOf = (unit) => COURSE_LESSONS.filter((lesson) => lesson.course.unit === unit.id);

// The lesson's own words, after the unit and outcome the tutorial puts first.
function outcomeWords(lesson) {
  const lead = `${lesson.course.unitTitle}, learning outcome ${lesson.course.outcome}: ${lesson.title}. `;
  if (!lesson.words.startsWith(lead)) throw new Error(`${lesson.id}: the words do not start with "${lead}"`);
  return lesson.words.slice(lead.length);
}

// The ladder folder a sample book is written from; the partnership book is a copy of its step's book.
const ladderFolder = (scenario) => `examples/cheese-shop/${LADDER_BOOKS[scenario].step.toLowerCase()}`;
const isPartnershipCopy = (scenario) => scenario.endsWith("-partnership");

function sampleBookWords(lesson) {
  const { book, step } = LADDER_BOOKS[lesson.scenario];
  const business = book.entityInformation.organizationIdentifier;
  const copy = isPartnershipCopy(lesson.scenario) ? `, a two-partner copy of the step ${step} book` : "";
  return { business, step, copy };
}

/**
 * One lesson as plain text, for the help index.
 * @param {object} lesson - a COURSE_LESSONS entry
 * @returns {string}
 */
export function lessonText(lesson) {
  const { business, step, copy } = sampleBookWords(lesson);
  const [entries] = lesson.steps;
  const parts = [
    `${lesson.course.unitTitle} (${lesson.course.unitCode}), learning outcome ${lesson.course.outcome}: ${lesson.title}.`,
    outcomeWords(lesson),
    `Ladder step ${step}: the sample book ${lesson.scenario} of ${business}${copy}. ${entries.words}`,
    ...entries.entries.map((entry) => entry.words),
  ];
  if (lesson.course.submit) parts.push(lesson.course.submit.words);
  return parts.join(" ");
}

// A manual anchor's link text: its section title, with the manual's page.
function anchorLink(anchor, url, anchorTitle) {
  const title = anchorTitle(anchor);
  return `<a href="${escapeHtml(url)}">${escapeHtml(title)}</a>`;
}

const codeList = (names) => names.map((name) => `<code>${escapeHtml(name)}</code>`).join(", ");

function lessonSection(lesson, anchorTitle) {
  const { course } = lesson;
  const { business, step, copy } = sampleBookWords(lesson);
  const [entries] = lesson.steps;
  const folder = ladderFolder(lesson.scenario);
  const rows = [
    [
      "Sample book",
      `Ladder step ${escapeHtml(step)}: <code>${escapeHtml(lesson.scenario)}</code>, ${escapeHtml(business)}${escapeHtml(copy)}. Source: <a href="${SOURCE_TREE}/${folder}">${escapeHtml(folder)}</a>.`,
    ],
    [
      "Manual sections",
      `<ul>${course.anchors.map((anchor, index) => `<li>${anchorLink(anchor, course.manual[index], anchorTitle)}</li>`).join("")}</ul>`,
    ],
    ["DIYA-GL tools", codeList(course.tools)],
  ];
  if (course.edits.length) rows.push(["DIYA-GL edits", `${codeList(course.edits)}, through <code>edit_lines</code>`]);
  if (course.submitTools.length) rows.push(["Submit tools", codeList(course.submitTools)]);
  if (course.submit)
    rows.push(["Filing", `${escapeHtml(course.submit.words)} <a href="${escapeHtml(course.submit.url)}">DIY Accounting Submit</a>.`]);
  rows.push(["Ask an assistant", `<q>${escapeHtml(course.prompt)}</q>`]);
  return `        <section class="course-lesson" id="${escapeHtml(lesson.id)}" aria-labelledby="${escapeHtml(lesson.id)}-title">
          <h2 id="${escapeHtml(lesson.id)}-title">Learning outcome ${course.outcome}: ${escapeHtml(lesson.title)}</h2>
          <p>${escapeHtml(outcomeWords(lesson))}</p>
          <dl class="course-facts">
${rows.map(([term, value]) => `            <dt>${term}</dt>\n            <dd>${value}</dd>`).join("\n")}
          </dl>
          <h3>${escapeHtml(entries.title)}</h3>
          <p>${escapeHtml(entries.words)}</p>
          <ol class="course-entries">
${entries.entries.map((entry) => `            <li>${escapeHtml(entry.words)}</li>`).join("\n")}
          </ol>
        </section>`;
}

function unitNav(current) {
  const items = COURSE_UNITS.map((unit) =>
    unit.id === current.id
      ? `<li><span aria-current="page">${escapeHtml(unit.title)} (${escapeHtml(unit.code)})</span></li>`
      : `<li><a href="${unitPageName(unit)}">${escapeHtml(unit.title)} (${escapeHtml(unit.code)})</a></li>`,
  );
  return `        <nav class="course-units" aria-label="Course units">
          <ul>
            ${items.join("\n            ")}
          </ul>
        </nav>`;
}

/**
 * One unit's web page: the course shell, the unit's lessons in order.
 * @param {object} unit - a COURSE_UNITS entry
 * @param {(anchor: string) => string} anchorTitle - a manual anchor's section title
 * @returns {string}
 */
export function unitPage(unit, anchorTitle) {
  const lessons = lessonsOf(unit);
  const pageUrl = unitPageUrl(unit);
  const title = `${unit.title} (${unit.code}) - Bookkeeping course - DIY Accounting Spreadsheets`;
  const breadcrumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "DIY Accounting Spreadsheets", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": "Knowledge Base", "item": `${SITE_URL}/knowledge-base.html` },
      { "@type": "ListItem", "position": 3, "name": unit.title, "item": pageUrl },
    ],
  });
  const description = `${lessons.length} lessons for ${unit.title}, ${unit.code}, ${unit.qualification}, mapped to AAT learning outcomes and worked in the cheese shop's DIYA-GL book.`;
  return `<!doctype html>
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
<!-- Written by app/bin/build-course-pages.js from app/lib/diya-gl-course-definitions.js: edit the definitions, then build. -->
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
    <link rel="canonical" href="${pageUrl}" />
    <meta property="og:url" content="${pageUrl}" />
    <meta property="og:site_name" content="DIY Accounting" />
    <meta property="og:type" content="article" />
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
    </nav>
    <header>
      <h1>DIY Accounting Spreadsheets</h1>
      <p class="subtitle">Excel bookkeeping and accounting software for UK small businesses</p>
    </header>
    <main id="mainContent">
      <nav class="nav-back" aria-label="Breadcrumb">
        <a href="../knowledge-base.html">&larr; Knowledge Base</a>
      </nav>
      <article class="manual course">
        <h1>${escapeHtml(unit.title)}</h1>
        <p class="course-unit-code">Unit ${escapeHtml(unit.code)}, ${escapeHtml(unit.qualification)}.</p>
        <p class="course-mapping">Mapped to AAT learning outcomes. AAT has not written or approved this course; AAT's assessments are taken through AAT.</p>
        <p>${lessons.length} lessons, one for each learning outcome of this unit. Each lesson starts the cheese shop's DIYA-GL book on the lesson's first day and asks for the entries up to its last day. The DIYA-GL tutorials check the entries; an assistant connected to the DIYA-GL MCP can open the book and run the lesson. The course has ${COURSE_LESSONS.length} lessons in ${COURSE_UNITS.length} units:</p>
${unitNav(unit)}
${lessons.map((lesson) => lessonSection(lesson, anchorTitle)).join("\n")}
        <p class="course-source">${escapeHtml(COURSE.source)}</p>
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

/**
 * The course's help sidecar: one record per lesson, in the shape of a
 * manual's guides/<page>.index.json, with the lesson's course fields.
 * @returns {object}
 */
export function courseSidecar() {
  return {
    product: COURSE.id,
    title: COURSE.title,
    url: unitPageUrl(COURSE_UNITS[0]),
    pages: COURSE_UNITS.map((unit) => ({ unit: unit.id, code: unit.code, title: unit.title, url: unitPageUrl(unit) })),
    sections: COURSE_UNITS.flatMap((unit) =>
      lessonsOf(unit).map((lesson) => ({
        anchor: lesson.id,
        url: `${unitPageUrl(unit)}#${lesson.id}`,
        title: `${unit.title}, learning outcome ${lesson.course.outcome}: ${lesson.title}`,
        level: 2,
        text: lessonText(lesson),
        unit: unit.id,
        unitCode: unit.code,
        qualification: unit.qualification,
        outcome: lesson.course.outcome,
        ladderStep: lesson.course.ladderStep,
        sampleBook: lesson.scenario,
        anchors: lesson.course.anchors,
        manual: lesson.course.manual,
        tools: lesson.course.tools,
        edits: lesson.course.edits,
        submitTools: lesson.course.submitTools,
        submit: lesson.course.submit ? lesson.course.submit.url : null,
        sheets: [],
        cells: [],
        references: [],
        videos: [],
      })),
    ),
  };
}

/**
 * A lookup of manual section titles by anchor, read from the manuals' sidecars
 * in a public folder. An anchor no sidecar holds is an error.
 * @param {string} publicDir - the site's public folder
 * @returns {(anchor: string) => string}
 */
export function manualAnchorTitles(publicDir) {
  const titles = new Map();
  for (const url of new Set(COURSE_LESSONS.flatMap((lesson) => lesson.course.manual))) {
    const page = new URL(url).pathname.replace(/^\//, "").replace(/\.html$/, ".index.json");
    if (titles.has(page)) continue;
    const sidecar = JSON.parse(readFileSync(join(publicDir, page), "utf8"));
    titles.set(page, new Map(sidecar.sections.map((section) => [section.anchor, section.title])));
  }
  return (anchor) => {
    for (const sections of titles.values()) if (sections.has(anchor)) return sections.get(anchor);
    throw new Error(`No manual sidecar holds the anchor ${anchor}`);
  };
}

/**
 * Every file the course build writes, under the site's public folder.
 * @param {(anchor: string) => string} anchorTitle - a manual anchor's section title
 * @returns {Array<{path: string, content: string}>}
 */
export function courseFiles(anchorTitle) {
  return [
    ...COURSE_UNITS.map((unit) => ({ path: `${COURSE_DIR}/${unitPageName(unit)}`, content: unitPage(unit, anchorTitle) })),
    { path: `${COURSE_DIR}/${SIDECAR_FILE}`, content: `${JSON.stringify(courseSidecar(), null, 2)}\n` },
  ];
}
