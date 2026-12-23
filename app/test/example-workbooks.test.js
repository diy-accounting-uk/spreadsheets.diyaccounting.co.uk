// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// example-workbooks.test.js — each ladder step's zip holds its marked
// workbooks with the figures the engine reports for the step's book, and a
// README for a reader who has no source; no manual sends its reader to the
// source for an example.

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { load as parseYaml } from "js-yaml";

import { exampleReadme, exampleZip } from "../lib/example-workbooks.js";
import { exampleWorkbookUrl, readLadder } from "../lib/help-page.js";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { productOf } from "../lib/product-workbook.js";
import { productModule } from "../lib/products.js";
import { sampleMarkerOf } from "../lib/workbook-sample-marker.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "../lib/xlsx-parts.js";
import { manualSources } from "../bin/build-manuals.js";
import { s2 } from "../../web/browser-tests/r-sources.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LICENCE = readFileSync(join(ROOT, "LICENSE"), "utf8");
const LADDER = readLadder(ROOT);
const FOLDER = join("examples", "cheese-shop");

const zipOf = async (step) => {
  const dir = join(ROOT, FOLDER, step.step.toLowerCase());
  const { book, lines } = loadDiyaGlData(dir);
  return exampleZip({ key: step.key, book, lines, readme: readFileSync(join(dir, "README.md"), "utf8"), licence: LICENCE });
};

describe.each(LADDER)("the filled workbook of $step", (step) => {
  const dir = join(FOLDER, step.step.toLowerCase());
  const { book } = loadDiyaGlData(join(ROOT, dir));
  const product = productOf(book);
  const turnoverKey = productModule(product).HEADLINES.turnover.key;
  const turnover = Number(s2(dir, step.key, product).get(turnoverKey).value);
  const yearEnd = readFileSync(join(ROOT, dir, "book.toml"), "utf8").match(/^periodCoveredEnd = "?(\d{4}-\d{2}-\d{2})/m)[1];
  let zip;
  let workbooks;

  beforeAll(async () => {
    zip = await JSZip.loadAsync(await zipOf(step));
    workbooks = Object.keys(zip.files).filter((name) => name.endsWith(".xlsx"));
  }, 120000);

  it("holds every file in one folder, with a README and the licence", () => {
    for (const name of Object.keys(zip.files)) expect(name).toMatch(new RegExp(`^${step.key}/[^/]+$`));
    expect(zip.file(`${step.key}/README.txt`)).not.toBeNull();
    expect(zip.file(`${step.key}/LICENCE.txt`)).not.toBeNull();
    expect(workbooks.length).toBeGreaterThan(0);
  });

  it("marks every workbook as this step's sample", async () => {
    for (const name of workbooks) {
      const marker = await sampleMarkerOf(await JSZip.loadAsync(await zip.file(name).async("uint8array")));
      expect(marker, name).toEqual({ scenario: step.key, asOf: yearEnd });
    }
  });

  it("holds the turnover that the step's report gives, in the workbook and in the README", async () => {
    expect(turnover).toBeGreaterThan(0);
    const parts = turnoverKey.replace(/^cell\//, "").split("!");
    const cell = parts.pop();
    const sheet = parts.pop();
    const name = workbooks.length === 1 ? workbooks[0] : `${step.key}/${parts.pop()}`;
    const workbook = await JSZip.loadAsync(await zip.file(name).async("uint8array"));
    const xml = await workbook.file((await buildSheetMap(workbook)).get(sheet)).async("string");
    expect(Number(readCellValue(xml, cell, await loadSharedStrings(workbook)))).toBe(turnover);
    const readme = await zip.file(`${step.key}/README.txt`).async("string");
    expect(readme).toMatch(new RegExp(`^Turnover .* ${turnover.toLocaleString("en-GB")}$`, "m"));
  });

  it("has a README with the story and no word for a reader of the source", async () => {
    const readme = await zip.file(`${step.key}/README.txt`).async("string");
    expect(readme.split("\n")[0]).toContain(`step ${step.step}: ${step.title}`);
    expect(readme).toContain("marked as a sample");
    expect(readme).not.toMatch(/examples\/|\bnode |book\.toml|lines\.jsonl|SPDX|\*\*|`|^#|^\|/m);
  });
});

describe("a step's README", () => {
  it("lines its figures up under their heading, and drops what follows the expected figures", () => {
    const readme = exampleReadme(
      "<!-- x -->\n# T\n\nStory.\n\n## Expected figures\n\n| Figure | Amount |\n|---|---:|\n| Turnover | 1,000 |\n\nWrite it with `node x`.\n",
    );
    expect(readme).toMatch(
      /^T\n-\n\nStory\.\n\nExpected figures\n-{16}\n\nFigure {4}Amount\nTurnover {3}1,000\n\nThis is a worked example\./,
    );
    expect(readme).not.toContain("node x");
  });

  it("refuses a step with no expected figures", () => {
    expect(() => exampleReadme("# T\n")).toThrow('no "## Expected figures" section');
  });
});

describe("where the zips are", () => {
  const deploy = parseYaml(readFileSync(join(ROOT, ".github", "workflows", "deploy.yml"), "utf8"));
  const commands = Object.values(deploy.jobs)
    .flatMap((job) => job.steps || [])
    .map((step) => step.run || "")
    .join("\n");

  it("is /examples/, which the deploy writes and refreshes, outside the package downloads", () => {
    for (const step of LADDER) expect(exampleWorkbookUrl(step.key)).toBe(`../examples/${step.key}.zip`);
    expect(commands).toContain("npm run build:example-workbooks");
    expect(commands).toContain('aws s3 sync target/examples/ "s3://${BUCKET_NAME}/examples/"');
    expect(commands).toMatch(/create-invalidation .*"\/examples\/\*"/);
  });
});

describe("the manuals' examples", () => {
  const SITE_EXAMPLE = /https:\/\/spreadsheets\.diyaccounting\.co\.uk\/examples\/(cheese-shop-l\d)\.zip/g;

  it.each(manualSources().map((path) => [path.slice(ROOT.length + 1), readFileSync(path, "utf8")]))(
    "%s names no source folder and no command",
    (_path, text) => {
      expect(text.replace(SITE_EXAMPLE, "")).not.toMatch(/examples\/|\bnode /);
      for (const [, key] of text.matchAll(SITE_EXAMPLE)) expect(LADDER.map((step) => step.key)).toContain(key);
    },
  );

  it("links every step from L2 to L8 in the manual of its product", () => {
    const linked = manualSources().flatMap((path) => [...readFileSync(path, "utf8").matchAll(SITE_EXAMPLE)].map((match) => match[1]));
    for (const step of LADDER.slice(1)) expect(linked, step.step).toContain(step.key);
  });
});
