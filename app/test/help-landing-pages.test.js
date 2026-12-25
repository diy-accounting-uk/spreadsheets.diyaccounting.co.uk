// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// help-landing-pages.test.js — each product's help landing page, the task
// index and the help page's order: every job reaches its manual section, every
// link opens something, and every older address on the help page still does.

import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";

import { HELP_JOBS } from "../lib/help-jobs.js";
import {
  HELP_PAGE,
  HELP_PRODUCTS,
  TASKS_PAGE,
  helpPageEntries,
  landingPage,
  productJobs,
  productLandingPage,
  readHelpInputs,
  tasksPage,
} from "../lib/help-page.js";
import { watchUrl } from "../lib/watch-address.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUIDES = join(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "guides");
const inputs = readHelpInputs(ROOT, GUIDES);
const read = (page) => readFileSync(join(GUIDES, page), "utf8");
const idsOf = (html) => new Set([...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]));
const jobsOf = (product) =>
  productJobs(
    inputs.manuals.find((entry) => entry.info.product === product),
    inputs,
  );
const PRODUCTS = HELP_PRODUCTS.map((info) => info.product);

describe("the built pages", () => {
  it("are the build's output from the committed manuals, jobs, videos and ladder", () => {
    expect(read(TASKS_PAGE)).toBe(tasksPage(inputs));
    for (const entry of inputs.manuals) expect(read(landingPage(entry.info.product))).toBe(productLandingPage(entry, inputs));
  });

  it.each([HELP_PAGE, TASKS_PAGE, ...PRODUCTS.map(landingPage)])("%s links only to files of the site and ids they hold", (page) => {
    const html = read(page);
    for (const [, href] of html.matchAll(/ href="([^"]+)"/g)) {
      if (/^https?:|^mailto:/.test(href)) continue;
      // The deploy writes these zips; app/test/example-workbooks.test.js reads each one.
      const example = href.match(/^(?:\.\.\/)+examples\/(.+)\.zip$/);
      if (example) {
        expect(
          inputs.ladder.map((step) => step.key),
          href,
        ).toContain(example[1]);
        continue;
      }
      const [path, id] = href.split("#");
      const target = path ? resolve(dirname(join(GUIDES, page)), decodeURIComponent(path.split("?")[0])) : join(GUIDES, page);
      expect(existsSync(target), href).toBe(true);
      if (id) expect(idsOf(readFileSync(target, "utf8")), href).toContain(decodeURIComponent(id));
    }
  });

  it.each([TASKS_PAGE, ...PRODUCTS.map(landingPage)])("%s has a canonical address, a title of its own and its breadcrumb", (page) => {
    const html = read(page);
    const address = `https://spreadsheets.diyaccounting.co.uk/guides/${page.replace(/index\.html$/, "")}`;
    expect(html).toContain(`<link rel="canonical" href="${address}" />`);
    const trail = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]).itemListElement;
    expect(trail.map((one) => one.position)).toEqual([1, 2, 3]);
    expect(trail.at(-1).item).toBe(address);
  });
});

describe("the jobs", () => {
  it("each have one id and at least one product", () => {
    expect(new Set(HELP_JOBS.map((job) => job.id)).size).toBe(HELP_JOBS.length);
    for (const job of HELP_JOBS) {
      expect(Object.keys(job.sections).length, job.id).toBeGreaterThan(0);
      for (const product of Object.keys(job.sections)) expect(PRODUCTS, job.id).toContain(product);
    }
  });

  it.each(PRODUCTS)("of %s are all on its landing page, each with its section", (product) => {
    const html = read(landingPage(product));
    const jobs = jobsOf(product);
    expect(jobs.length).toBeGreaterThanOrEqual(8);
    expect(html.match(/class="help-job"/g)).toHaveLength(jobs.length);
    for (const job of jobs) expect(html).toContain(`<a class="help-job" href="../${job.href}">${job.title}</a>`);
  });

  it("show the example a section works on: VAT on the step that registers, payroll on the first with an employee", () => {
    const stepOf = (product, id) => jobsOf(product).find((job) => job.id === id).step?.step;
    expect(stepOf("se", "vat-return")).toBe("L3");
    expect(stepOf("ltd", "vat-return")).toBe("L6");
    expect(stepOf("se", "payroll")).toBe("L4");
    expect(stepOf("ltd", "directors-loan")).toBe("L7");
    expect(stepOf("taxi", "next-year")).toBe("L8");
    expect(stepOf("taxi", "record-a-sale")).toBeUndefined();
  });

  it("show the filing videos beside the job they film", () => {
    for (const [product, id, video] of [
      ["se", "vat-return", "vat-from-excel-self-employed"],
      ["ltd", "vat-return", "vat-from-excel-company"],
      ["ltd", "company-accounts", "accounts-and-tax-from-excel-company"],
    ]) {
      expect(jobsOf(product).find((job) => job.id === id).video.id).toBe(video);
      expect(read(landingPage(product))).toContain(`<a href="${watchUrl(video)}">Video: `);
    }
  });

  it("give each Basic Sole Trader job in the walk-through its step", () => {
    const walked = jobsOf("bst").filter((job) => job.walkThrough);
    expect(walked).toHaveLength(HELP_JOBS.filter((job) => job.walkThrough).length);
    expect(walked.find((job) => job.id === "record-a-sale").walkThrough.title).toBe("4. The First Month's Sales");
  });

  it("fail the build when a job names a section that no manual has", () => {
    const entry = inputs.manuals.find((one) => one.info.product === "taxi");
    const manual = { ...entry.manual, sections: entry.manual.sections.filter((section) => section.anchor !== "taxi-next-year") };
    expect(() => productJobs({ ...entry, manual }, inputs)).toThrow("taxi-next-year, which is no section of taxi.html");
  });
});

describe("the search entries of these pages", () => {
  it("are one for each landing page and one for the task index, each opening a page of the site", () => {
    const entries = helpPageEntries(inputs.manuals);
    expect(entries.map((entry) => entry.url)).toEqual([...PRODUCTS.map(landingPage), TASKS_PAGE].map((page) => `guides/${page}`));
    for (const entry of entries) expect(existsSync(join(GUIDES, "..", entry.url)), entry.url).toBe(true);
    expect(entries.find((entry) => entry.id === "help-ltd").text).toContain("Keep the director's loan account");
    expect(entries.find((entry) => entry.id === "help-bst").text).not.toContain("Do the VAT return");
  });
});

describe("the task index", () => {
  it("lists every job with every product that does it", () => {
    const html = read(TASKS_PAGE);
    for (const job of HELP_JOBS) {
      const row = html.match(new RegExp(`<div id="${job.id}">.*?</div>`, "s"))[0];
      const products = PRODUCTS.filter((product) => jobsOf(product).some((one) => one.id === job.id));
      expect(row.match(/<li>/g), job.id).toHaveLength(products.length);
    }
  });
});

describe("the help page", () => {
  const html = read(HELP_PAGE);

  it("holds one search field, and no other link to the knowledge base above the footer", () => {
    expect(html.match(/role="search"/g)).toHaveLength(1);
    const text = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    expect(text).not.toContain('href="../knowledge-base.html"');
  });

  it("puts the search and the jobs first, then the products, courses, ladder, videos and contents", () => {
    expect([...html.matchAll(/<section id="([^"]+)"/g)].map((match) => match[1])).toEqual([
      "search",
      "jobs",
      "products",
      "courses",
      "ladder",
      "videos",
      "contents",
    ]);
  });

  it("links the four main jobs for each product that does them", () => {
    const jobs = html.slice(html.indexOf('<section id="jobs"'), html.indexOf('<section id="products"'));
    expect([...jobs.matchAll(/<dt>(.*?)<\/dt>/g)].map((match) => match[1])).toEqual([
      "Record a sale",
      "Do the VAT return",
      "Close the year",
      "Start next year's workbook",
    ]);
    expect(jobs.match(/<li>/g)).toHaveLength(4 + 2 + 5 + 5);
    expect(jobs).toContain(`href="${TASKS_PAGE}"`);
  });

  it("keeps every address other pages link to", () => {
    const ids = idsOf(html);
    for (const id of [
      ...PRODUCTS,
      "search",
      "ladder",
      "videos",
      "courses",
      ...inputs.ladder.map((step) => `ladder-${step.step.toLowerCase()}`),
    ])
      expect(ids, id).toContain(id);
    for (const product of PRODUCTS) expect(html).toContain(`<a href="${landingPage(product)}">`);
  });
});
