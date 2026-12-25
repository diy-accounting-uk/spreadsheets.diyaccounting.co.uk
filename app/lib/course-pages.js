// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// course-pages.js — the bookkeeping course's web pages and help sidecar, made
// from the lesson definitions the DIYA-GL MCP reads, so the pages, the sidecar
// and the tutorials say the same thing.

import { LESSON_VIDEOS, UNIT_VIDEOS } from "./course-videos.js";
import { COURSE, COURSE_UNITS, COURSE_LESSONS } from "./diya-gl-course-definitions.js";
import { LADDER_BOOKS } from "./diya-gl-sample-ladder.js";
import { readFileSync } from "fs";
import { join } from "path";
import { SITE_URL } from "./manual.js";
import { shareTags } from "./share-tags.js";
import { watchUrl } from "./watch-address.js";

export const COURSE_DIR = "courses";
export const SIDECAR_FILE = `${COURSE.id}.index.json`;

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A unit page's file name: the unit code in lower case, with hyphens in place of its slashes. */
export const unitPageName = (unit) => `${unit.code.toLowerCase().replaceAll("/", "-")}.html`;

export const unitPageUrl = (unit) => `${SITE_URL}/${COURSE_DIR}/${unitPageName(unit)}`;

export const COURSE_INDEX = "index.html";
export const COURSE_INDEX_URL = `${SITE_URL}/${COURSE_DIR}/${COURSE_INDEX}`;
const HELP_URL = `${SITE_URL}/guides/`;

/** A unit's AAT level, read from its qualification: "AAT Level 2". */
export function unitLevel(unit) {
  const level = unit.qualification.match(/^AAT Level \d+/);
  if (!level) throw new Error(`${unit.code}: the qualification "${unit.qualification}" names no AAT level`);
  return level[0];
}

export const lessonsOf = (unit) => COURSE_LESSONS.filter((lesson) => lesson.course.unit === unit.id);

// The lesson's own words, after the unit and outcome the tutorial puts first.
function outcomeWords(lesson) {
  const lead = `${lesson.course.unitTitle}, learning outcome ${lesson.course.outcome}: ${lesson.title}. `;
  if (!lesson.words.startsWith(lead)) throw new Error(`${lesson.id}: the words do not start with "${lead}"`);
  return lesson.words.slice(lead.length);
}

const isPartnershipCopy = (scenario) => scenario.endsWith("-partnership");

function sampleBookWords(lesson) {
  const { book, step } = LADDER_BOOKS[lesson.scenario];
  const business = book.entityInformation.organizationIdentifier;
  const copy = isPartnershipCopy(lesson.scenario) ? `, a two-partner copy of the step ${step} book` : "";
  return { business, step, copy };
}

const COMPANY_DELIVERIES = "Delivery (5001)";

// An entry's words, with the workbook's own name for the company's delivery
// account: its chart calls the account Delivery, and the workbook that the
// lesson's video works in heads the same figures Purchases Sub Contractors.
function entryWords(lesson, entry) {
  const { accounts } = LADDER_BOOKS[lesson.scenario].book;
  if (accounts.purchases.subcontractors?.accountMainDescription !== "Delivery") return entry.words;
  return entry.words.replace(COMPANY_DELIVERIES, `${COMPANY_DELIVERIES}, which the workbook calls Purchases Sub Contractors`);
}

function videoOf(videos, id) {
  const video = videos[id];
  if (!video) throw new Error(`course-videos.js has no video for ${id}`);
  return video;
}

/** The link to a unit's full video. */
export function unitVideoLink(unit) {
  return `<a href="${watchUrl(videoOf(UNIT_VIDEOS, unit.id).id)}">Watch the full ${escapeHtml(unit.title)} video</a>`;
}

// The lesson's video. The page holds a link to the unit's full video, because the lesson's own part has no
// page on Submit; lib/course-video.js puts a button in its place that plays the part, and the link under it.
function lessonVideo(lesson, unit) {
  const video = videoOf(LESSON_VIDEOS, lesson.id);
  return `          <div class="course-video" data-youtube-id="${escapeHtml(video.youtubeId)}" data-title="${escapeHtml(video.title)}" data-play="Play the video: ${escapeHtml(lesson.title)}">
            ${unitVideoLink(unit)}
          </div>`;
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
    ...entries.entries.map((entry) => entryWords(lesson, entry)),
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

// The address that opens a ladder step's book on diya-gl.co.uk.
function stepBookUrl(stepBookUrls, step) {
  const url = stepBookUrls[step];
  if (!url) throw new Error(`No DIYA-GL address opens the ladder step ${step} book`);
  return url;
}

function lessonSection(lesson, unit, anchorTitle, stepBookUrls) {
  const { course } = lesson;
  const { business, step, copy } = sampleBookWords(lesson);
  const [entries] = lesson.steps;
  const rows = [
    [
      "Sample book",
      `Ladder step ${escapeHtml(step)}: <code>${escapeHtml(lesson.scenario)}</code>, ${escapeHtml(business)}${escapeHtml(copy)}. <a href="${escapeHtml(stepBookUrl(stepBookUrls, step))}">Open the step ${escapeHtml(step)} book on diya-gl.co.uk</a>.`,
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
${lessonVideo(lesson, unit)}
          <dl class="course-facts">
${rows.map(([term, value]) => `            <dt>${term}</dt>\n            <dd>${value}</dd>`).join("\n")}
          </dl>
          <h3>${escapeHtml(entries.title)}</h3>
          <p>${escapeHtml(entries.words)}</p>
          <ol class="course-entries">
${entries.entries.map((entry) => `            <li>${escapeHtml(entryWords(lesson, entry))}</li>`).join("\n")}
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

// The site's page around a course page's breadcrumb and article.
function coursePage({ title, description, pageUrl, breadcrumbs, main, scripts = [] }) {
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
${shareTags({ title, description })}
    <link rel="stylesheet" href="../spreadsheets.css" />
    <script type="application/ld+json">${breadcrumbs.replaceAll("<", "\\u003c")}</script>
    <script src="../lib/analytics.js"></script>
    <script src="../lib/consent-banner.js"></script>${scripts.map((name) => `\n    <script src="../lib/${name}" defer></script>`).join("")}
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
      <a href="../guides/index.html" class="nav-current" aria-current="page">Help</a>
    </nav>
    <header>
      <h1>DIY Accounting Spreadsheets</h1>
      <p class="subtitle">Excel bookkeeping and accounting software for UK small businesses</p>
    </header>
    <main id="mainContent">
${main}    </main>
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
 * One unit's web page: the course shell, the unit's lessons in order.
 * @param {object} unit - a COURSE_UNITS entry
 * @param {(anchor: string) => string} anchorTitle - a manual anchor's section title
 * @param {Object<string, string>} stepBookUrls - each ladder step's book on diya-gl.co.uk, by step ("L1")
 * @returns {string}
 */
export function unitPage(unit, anchorTitle, stepBookUrls) {
  const lessons = lessonsOf(unit);
  const pageUrl = unitPageUrl(unit);
  const title = `${unit.title} (${unit.code}) - Bookkeeping course - DIY Accounting Spreadsheets`;
  const breadcrumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "DIY Accounting Spreadsheets", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": "Help", "item": HELP_URL },
      { "@type": "ListItem", "position": 3, "name": "Courses", "item": COURSE_INDEX_URL },
      { "@type": "ListItem", "position": 4, "name": unit.title, "item": pageUrl },
    ],
  });
  const description = `${lessons.length} lessons for ${unit.title}, ${unit.code}, ${unit.qualification}, mapped to AAT learning outcomes and worked in the cheese shop's DIYA-GL book.`;
  return coursePage({
    title,
    description,
    pageUrl,
    breadcrumbs,
    scripts: ["course-video.js"],
    main: `      <nav class="nav-back" aria-label="Breadcrumb">
        <a href="../guides/index.html">&larr; Help</a> &middot;
        <a href="${COURSE_INDEX}">All courses</a>
      </nav>
      <article class="manual course">
        <h1>${escapeHtml(unit.title)}</h1>
        <p class="course-unit-code">Unit ${escapeHtml(unit.code)}, ${escapeHtml(unit.qualification)}.</p>
        <p class="course-mapping">Mapped to AAT learning outcomes. AAT has not written or approved this course; AAT's assessments are taken through AAT.</p>
        <p>${lessons.length} lessons, one for each learning outcome of this unit. Each lesson starts the cheese shop's DIYA-GL book on the lesson's first day and asks for the entries up to its last day. The DIYA-GL tutorials check the entries; an assistant connected to the DIYA-GL MCP can open the book and run the lesson. The course has ${COURSE_LESSONS.length} lessons in ${COURSE_UNITS.length} units:</p>
${unitNav(unit)}
${lessons.map((lesson) => lessonSection(lesson, unit, anchorTitle, stepBookUrls)).join("\n")}
        <p class="course-source">${escapeHtml(COURSE.source)}</p>
      </article>
`,
  });
}

/**
 * The course index, courses/index.html: each unit with its code and AAT level,
 * and its lessons, each linked to its section of the unit page.
 * @returns {string}
 */
export function courseIndexPage() {
  const title = "Bookkeeping courses - DIY Accounting Spreadsheets";
  const description = `${COURSE_LESSONS.length} bookkeeping lessons in ${COURSE_UNITS.length} units, mapped to AAT learning outcomes and worked in the cheese shop's DIYA-GL book.`;
  const breadcrumbs = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "DIY Accounting Spreadsheets", "item": `${SITE_URL}/` },
      { "@type": "ListItem", "position": 2, "name": "Help", "item": HELP_URL },
      { "@type": "ListItem", "position": 3, "name": "Courses", "item": COURSE_INDEX_URL },
    ],
  });
  const units = COURSE_UNITS.map(
    (unit) => `        <section class="course-index-unit" aria-labelledby="${escapeHtml(unit.id)}-title">
          <h2 id="${escapeHtml(unit.id)}-title"><a href="${unitPageName(unit)}">${escapeHtml(unit.title)}</a></h2>
          <p class="course-unit-code">Unit ${escapeHtml(unit.code)}, ${escapeHtml(unit.qualification)}.</p>
          <p class="course-video-full">${unitVideoLink(unit)}</p>
          <ol>
${lessonsOf(unit)
  .map(
    (lesson) =>
      `            <li><a href="${unitPageName(unit)}#${escapeHtml(lesson.id)}">Learning outcome ${lesson.course.outcome}: ${escapeHtml(lesson.title)}</a></li>`,
  )
  .join("\n")}
          </ol>
        </section>`,
  );
  return coursePage({
    title,
    description,
    pageUrl: COURSE_INDEX_URL,
    breadcrumbs,
    main: `      <nav class="nav-back" aria-label="Breadcrumb">
        <a href="../guides/index.html">&larr; Help</a>
      </nav>
      <article class="manual course">
        <h1>Bookkeeping courses</h1>
        <p class="course-mapping">Mapped to AAT learning outcomes. AAT has not written or approved this course; AAT's assessments are taken through AAT.</p>
        <p>${escapeHtml(COURSE.words)}</p>
${units.join("\n")}
        <p class="course-source">${escapeHtml(COURSE.source)}</p>
      </article>
`,
  });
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
        videos: [videoOf(UNIT_VIDEOS, unit.id).id],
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
 * @param {Object<string, string>} stepBookUrls - each ladder step's book on diya-gl.co.uk, by step ("L1")
 * @returns {Array<{path: string, content: string}>}
 */
export function courseFiles(anchorTitle, stepBookUrls) {
  return [
    ...COURSE_UNITS.map((unit) => ({ path: `${COURSE_DIR}/${unitPageName(unit)}`, content: unitPage(unit, anchorTitle, stepBookUrls) })),
    { path: `${COURSE_DIR}/${COURSE_INDEX}`, content: courseIndexPage() },
    { path: `${COURSE_DIR}/${SIDECAR_FILE}`, content: `${JSON.stringify(courseSidecar(), null, 2)}\n` },
  ];
}
