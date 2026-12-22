#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-donate-page.mjs — Generate donate.html from a template with
// per-environment Stripe Payment Links and the line about the packages
// (package-facts.mjs) and the Resident Pro line (resident-pro-upsell.mjs), and the same £12 link for the DIYA-GL pages'
// donation prompts (web/diya-gl.co.uk/public/shell.js).
//
// Usage:
//   node scripts/build-donate-page.mjs
//   ENVIRONMENT_NAME=prod node scripts/build-donate-page.mjs
//
// Reads:  web/spreadsheets.diyaccounting.co.uk/donate.template.html
//         web/spreadsheets.diyaccounting.co.uk/donate-links.toml
// Writes: web/spreadsheets.diyaccounting.co.uk/public/donate.html
//         web/spreadsheets.diyaccounting.co.uk/public/lib/donate-links.js
//         web/diya-gl.co.uk/public/donate-config.js
//
// ENVIRONMENT_NAME picks the [ci] or [prod] section of donate-links.toml --
// the same name deploy.yml already resolves for the CDK deploy step
// (needs.params.outputs.environment-name). Defaults to "ci": unset is the
// safe direction, so a forgotten ENVIRONMENT_NAME builds test-mode links,
// never live ones. A build that names ENVIRONMENT_NAME (deploy.yml's, from
// a full clone) fails when git log cannot give the packages' line; an
// unnamed build in a shallow clone writes the page without it. deploy.yml
// runs this build step before it builds the
// DIYA-GL engine bundle, so donate-config.js is always in place before
// anything that would precache or serve it.

import { parse as parseTOML } from "smol-toml";
import { readFileSync, renameSync, writeFileSync } from "fs";
import { basename, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { readPackageFacts } from "./package-facts.mjs";
import { RESIDENT_PRO_UPSELL, upsellHtml } from "./resident-pro-upsell.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const SITE_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk");
const TEMPLATE_PATH = resolve(SITE_DIR, "donate.template.html");
const LINKS_TOML_PATH = resolve(SITE_DIR, "donate-links.toml");
const OUTPUT_PATH = resolve(SITE_DIR, "public", "donate.html");
const DONATE_LINKS_PATH = resolve(SITE_DIR, "public", "lib", "donate-links.js");
const DIYA_GL_CONFIG_PATH = resolve(ROOT, "web", "diya-gl.co.uk", "public", "donate-config.js");

// Placeholder in the template -> its key in donate-links.toml's section.
const PLACEHOLDERS = {
  "{{DONATE_LINK_12}}": "amount12",
  "{{DONATE_LINK_24}}": "amount24",
  "{{DONATE_LINK_45}}": "amount45",
  "{{DONATE_LINK_CUSTOM}}": "custom",
};

// The amounts donate.html offers, in its order, for the download page's generated-package choice.
const DONATE_AMOUNTS = [
  { key: "amount12", amount: "12", label: "£12" },
  { key: "amount24", amount: "24", label: "£24" },
  { key: "amount45", amount: "45", label: "£45" },
  { key: "custom", amount: "custom", label: "Any amount" },
];

// A server can read the file during the build, and a plain write empties it first.
// The rename replaces the file in one step.
function replaceFile(path, content) {
  const temporaryPath = resolve(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  writeFileSync(temporaryPath, content, "utf8");
  renameSync(temporaryPath, path);
}

function main() {
  const environment = process.env.ENVIRONMENT_NAME || "ci";
  if (environment !== "ci" && environment !== "prod") {
    throw new Error(`build-donate-page.mjs: ENVIRONMENT_NAME must be "ci" or "prod", got "${environment}"`);
  }

  const config = parseTOML(readFileSync(LINKS_TOML_PATH, "utf8"));
  const links = config[environment];
  if (!links) {
    throw new Error(`build-donate-page.mjs: donate-links.toml has no [${environment}] section`);
  }

  for (const key of Object.values(PLACEHOLDERS)) {
    if (!links[key]) {
      throw new Error(`build-donate-page.mjs: donate-links.toml [${environment}] is missing "${key}"`);
    }
  }

  // ci must never carry a live Payment Link -- that is the bug this build
  // step exists to close. Stripe's test-mode Payment Links carry "/test_" in
  // the path; anything else in [ci] would take a real payment.
  if (environment === "ci") {
    for (const [key, url] of Object.entries(links)) {
      if (!url.includes("/test_")) {
        throw new Error(
          `build-donate-page.mjs: donate-links.toml [ci] "${key}" is not a Stripe test-mode link (${url}). ` +
            `Run STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-spreadsheets-setup.js to mint one.`,
        );
      }
    }
  }

  let facts = "";
  try {
    facts = readPackageFacts(ROOT, new Date());
  } catch (error) {
    if (process.env.ENVIRONMENT_NAME !== undefined) throw error;
    console.warn(`build-donate-page.mjs: ${error.message}; donate.html is written with no line about the packages.`);
  }

  let html = readFileSync(TEMPLATE_PATH, "utf8");
  for (const [placeholder, key] of Object.entries(PLACEHOLDERS)) {
    html = html.split(placeholder).join(links[key]);
  }
  html = html.split("{{PACKAGE_FACTS}}").join(facts ? `<p class="donate-facts">${facts}</p>` : "");
  if (!html.includes("{{RESIDENT_PRO_UPSELL}}")) {
    throw new Error("build-donate-page.mjs: donate.template.html has no {{RESIDENT_PRO_UPSELL}} for the Resident Pro line");
  }
  html = html.split("{{RESIDENT_PRO_UPSELL}}").join(upsellHtml(RESIDENT_PRO_UPSELL));

  replaceFile(OUTPUT_PATH, html);
  console.log(`donate.html written for environment "${environment}": ${OUTPUT_PATH}`);

  // download.html's generated package offers the same amounts and links as donate.html, because
  // the package lives in the page's memory and is lost when the reader leaves for donate.html.
  const donateLinks = [
    "// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0",
    "// Copyright (C) 2006-2026 DIY Accounting Limited",
    "",
    "// Generated by scripts/build-donate-page.mjs -- do not edit by hand.",
    "//",
    `// donate.html's amounts and Stripe Payment Links, from donate-links.toml's [${environment}] section,`,
    "// and its lines about the packages and the Resident Pro bundle.",
    `var DONATE_LINKS = ${JSON.stringify(
      DONATE_AMOUNTS.map(({ key, amount, label }) => ({ amount, label, url: links[key] })),
      null,
      2,
    )};`,
    `var DONATE_FACTS = ${JSON.stringify(facts)};`,
    `var DONATE_UPSELL = ${JSON.stringify(RESIDENT_PRO_UPSELL, null, 2)};`,
    "",
  ].join("\n");
  replaceFile(DONATE_LINKS_PATH, donateLinks);
  console.log(`donate-links.js written for environment "${environment}": ${DONATE_LINKS_PATH}`);

  // diya-gl/shell.js's two donation prompts carry the same £12 link this
  // page's own £12 button does -- one source, so ci can never point a books
  // page at a live payment either.
  const diyaGlConfig = [
    "// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0",
    "// Copyright (C) 2006-2026 DIY Accounting Limited",
    "",
    "// Generated by scripts/build-donate-page.mjs -- do not edit by hand.",
    "//",
    "// The Stripe Payment Link diya-gl/shell.js's donation prompts use, from",
    `// donate-links.toml's [${environment}] section.`,
    `window.DIYA_GL_DONATE_LINK = ${JSON.stringify(links.amount12)};`,
    "",
  ].join("\n");
  replaceFile(DIYA_GL_CONFIG_PATH, diyaGlConfig);
  console.log(`donate-config.js written for environment "${environment}": ${DIYA_GL_CONFIG_PATH}`);
}

main();
