// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// package-help.js — Where a person who opened a package finds its manual: the
// workbook to open first, the guides in the folder, the manual's web page, its
// video and a filled workbook to look at. The README of each package and the
// first page of each guide PDF state them.

import { readFileSync } from "fs";
import { join } from "path";
import { parse as parseTOML } from "smol-toml";

import { packageNaming } from "./generator.js";
import { HELP_PRODUCTS, manualVideo, readLadder, readVideos } from "./help-page.js";
import { watchUrl } from "./watch-address.js";
import { HELP_URL } from "./package-builder.js";
import { SITE_URL } from "./manual.js";

/** The address of a manual's web page, from its front matter's page or product. */
export const manualUrl = (page) => `${HELP_URL}${page}.html`;
export const filledWorkbookUrl = (key) => `${SITE_URL}/examples/${key}.zip`;

// The workbook that takes the first entries, and the sheet they go on. A
// single-file product's workbook is named after its year end.
const FIRST_SHEET = { bst: "Home", se: "Business Details", ltd: "OpenAccounts", taxi: "Home", payslip: "Employee" };
const FIRST_WORKBOOK = { se: "Financialaccounts.xlsx", ltd: "Financialaccounts.xlsx", payslip: "Payslips.xlsx" };

// Each guide PDF that build-packages.js adds to a package from the site's docs/.
const WALK_THROUGHS = { bst: "Basic Sole Trader - Getting Started.pdf" };

// Payslip has no step of its own: the payslip guide works through L4.
const EXAMPLE_STEP = { payslip: "L4" };

/** The PDF documents that a package takes from the site's docs/ when it is zipped. */
export const walkThroughOf = (productName) => WALK_THROUGHS[helpProductOf(productName).product] ?? null;

function helpProductOf(productName) {
  const found = HELP_PRODUCTS.find((info) => info.name === productName || info.name === productName.replace(/ 05$/, ""));
  if (!found) throw new Error(`No help product carries the package name "${productName}"`);
  return found;
}

/**
 * What a package's README says about where to start.
 * @param {string} root - the repository root
 * @param {string} productName - as the package folder names it
 * @param {string} date - the year end, YYYY-MM-DD
 * @returns {{firstWorkbook: string, firstSheet: string, linked: boolean, guides: string[], manualUrl: string, videoUrl: string, example: {business: string, url: string}}}
 */
export function packageHelp(root, productName, date) {
  const { product } = helpProductOf(productName);
  const templates = join(root, "app", "templates");
  const metaOf = (folder) => parseTOML(readFileSync(join(templates, folder, "meta.toml"), "utf8"));
  const ladder = readLadder(root);
  const step = ladder.find((one) => (EXAMPLE_STEP[product] ? one.step === EXAMPLE_STEP[product] : one.info.product === product));
  const output = product === "payslip" ? { guide_filename: metaOf("se").output.payslip_guide_filename } : metaOf(product).output;
  return {
    firstWorkbook: FIRST_WORKBOOK[product] ?? packageNaming(metaOf(product), metaOf("."), new Date(`${date}T00:00:00Z`)).xlsxFilename,
    firstSheet: FIRST_SHEET[product],
    linked: product === "se" || product === "ltd",
    guides: [output.guide_filename, WALK_THROUGHS[product], output.payslip_guide_filename].filter(Boolean),
    manualUrl: manualUrl(product),
    videoUrl: watchUrl(manualVideo(readVideos(join(root, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides")), product).id),
    example: { business: step.business, url: filledWorkbookUrl(step.key) },
  };
}

/**
 * A guide's markdown with the addresses of its web page and its product's
 * manual video under the title, where the PDF's first page prints them.
 * @param {string} markdown - the expanded source
 * @param {{pageUrl: string, videoUrl: string}} addresses
 */
export function withWebAddresses(markdown, { pageUrl, videoUrl }) {
  const title = markdown.match(/^# .+$/m);
  if (!title) throw new Error("The guide has no title to print its web addresses under");
  const at = title.index + title[0].length;
  const lines = `\n\n| This guide on the web:\n| [${pageUrl}](${pageUrl})\n| The manual's video:\n| [${videoUrl}](${videoUrl})`;
  return markdown.slice(0, at) + lines + markdown.slice(at);
}
