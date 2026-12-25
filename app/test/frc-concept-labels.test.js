// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// frc-concept-labels.test.js — every concept, dimension and member the
// account-to-concept map names has an English and a Welsh label in
// app/data/frc-concept-labels.json; the label builder gives the same bytes on
// a second run; and every account of the starting charts has a Welsh name.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { accountClasses, FRS_105_LINES, STANDARD_CHART_WELSH_NAMES, standardChartWelshName } from "../lib/account-classes.js";
import { NEW_BOOK_CHARTS } from "../lib/diya-gl-new-book.js";
import { buildConceptLabels, conceptLabelsOfLinkbase, serialiseConceptLabels, LANGUAGES } from "../../scripts/build-frc-concept-labels.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LABELS_PATH = resolve(ROOT, "app", "data", "frc-concept-labels.json");
const COMMITTED = readFileSync(LABELS_PATH, "utf8");
const LABELS = JSON.parse(COMMITTED);

function namesInTheOutboundMap() {
  const named = new Set();
  const add = (placed) => {
    for (const name of [placed.concept, placed.dimension, placed.member]) if (name) named.add(name);
  };
  for (const entry of accountClasses("ltd").values()) {
    for (const placed of [entry.frs102, entry.frs105]) if (placed) add(placed);
  }
  for (const line of Object.values(FRS_105_LINES)) add(line);
  return [...named].sort();
}

function namesWithoutBothLabels(names, labelsFile) {
  return names.filter((name) => LANGUAGES.some((language) => !labelsFile.labels[name]?.[language]));
}

function chartAccountsWithoutWelshNames(charts, welshNames) {
  const missing = [];
  for (const [product, chart] of Object.entries(charts)) {
    for (const table of Object.values(chart)) {
      for (const account of Object.keys(table)) if (!welshNames[product]?.[account]) missing.push(`${product} ${account}`);
    }
  }
  return missing;
}

function welshNamesOutsideTheCharts(charts, welshNames) {
  const stray = [];
  for (const [product, names] of Object.entries(welshNames)) {
    const declared = new Set(Object.values(charts[product] || {}).flatMap((table) => Object.keys(table)));
    for (const account of Object.keys(names)) if (!declared.has(account)) stray.push(`${product} ${account}`);
  }
  return stray;
}

const linkbase = (body) => `<?xml version="1.0" encoding="UTF-8"?>
<link:linkbase xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink">
  <link:labelLink xlink:role="http://www.xbrl.org/2003/role/link" xlink:type="extended">
${body}
  </link:labelLink>
</link:linkbase>`;

const conceptLabels = (prefix, name, en, cy) => `
    <link:loc xlink:href="m.xsd#${prefix}_${name}" xlink:label="${prefix}_${name}" xlink:type="locator"/>
    <link:labelArc xlink:arcrole="http://www.xbrl.org/2003/arcrole/concept-label" xlink:from="${prefix}_${name}" xlink:to="lbl_${name}" xlink:type="arc"/>
    <link:label xlink:label="lbl_${name}" xlink:role="http://www.xbrl.org/2003/role/documentation" xlink:type="resource" xml:lang="en">Guidance on ${name}</link:label>
    <link:label xlink:label="lbl_${name}" xlink:role="http://www.xbrl.org/2003/role/label" xlink:type="resource" xml:lang="en">${en}</link:label>
    ${cy === undefined ? "" : `<link:label xlink:label="lbl_${name}" xlink:role="http://www.xbrl.org/2003/role/label" xlink:type="resource" xml:lang="cy">${cy}</link:label>`}`;

describe("app/data/frc-concept-labels.json", () => {
  it("labels every concept, dimension and member the account-to-concept map names, in English and Welsh", () => {
    const named = namesInTheOutboundMap();
    expect(named.length).toBeGreaterThanOrEqual(30);
    expect(namesWithoutBothLabels(named, LABELS)).toEqual([]);
  });

  it("names exactly the concept that loses its Welsh label", () => {
    const named = namesInTheOutboundMap();
    const broken = structuredClone(LABELS);
    delete broken.labels.TurnoverRevenue.cy;
    expect(namesWithoutBothLabels(named, broken)).toEqual(["TurnoverRevenue"]);
  });

  it("carries the suite's own standard labels", () => {
    expect(LABELS.suite).toBe("2026-01-01");
    expect(LABELS.labels.TurnoverRevenue).toEqual({ en: "Turnover / revenue", cy: "Trosiant / refeniw" });
    expect(LABELS.labels.Creditors).toEqual({ en: "Creditors", cy: "Credydwyr" });
  });

  it("is the builder's own serialisation, sorted by concept", async () => {
    expect(await serialiseConceptLabels(LABELS)).toBe(COMMITTED);
    const names = Object.keys(LABELS.labels);
    expect(names).toEqual([...names].sort());
  });
});

describe("the label builder", () => {
  const core = linkbase(conceptLabels("core", "Zeta", "Zeta", "Seta") + conceptLabels("core", "Alpha", "Alpha", "Alffa"));
  const bus = linkbase(conceptLabels("bus", "Beta", "Beta", undefined) + conceptLabels("core", "Alpha", "Alpha", "Alffa"));

  it("keeps the standard label of each language and drops the documentation", () => {
    const labels = conceptLabelsOfLinkbase(core);
    expect(Object.fromEntries(labels)).toEqual({ Zeta: { en: "Zeta", cy: "Seta" }, Alpha: { en: "Alpha", cy: "Alffa" } });
  });

  it("gives the same bytes on a second run", async () => {
    const first = await serialiseConceptLabels(buildConceptLabels([core, bus], ["Alpha", "Beta", "Zeta"]));
    const second = await serialiseConceptLabels(buildConceptLabels([core, bus], ["Alpha", "Beta", "Zeta"]));
    expect(second).toBe(first);
    expect(Object.keys(JSON.parse(first).labels)).toEqual(["Alpha", "Beta", "Zeta"]);
  });

  it("leaves out a concept the suite's concept list does not define", () => {
    expect(Object.keys(buildConceptLabels([core], ["Alpha"]).labels)).toEqual(["Alpha"]);
  });

  it("refuses two different labels of one language for one concept", () => {
    const other = linkbase(conceptLabels("core", "Alpha", "Alpha", "Rhywbeth arall"));
    expect(() => buildConceptLabels([core, other], ["Alpha"])).toThrow(/Alpha has two cy standard labels/);
  });
});

describe("the Welsh names of the starting charts", () => {
  it("name every account of every product's starting chart, and no other", () => {
    expect(chartAccountsWithoutWelshNames(NEW_BOOK_CHARTS, STANDARD_CHART_WELSH_NAMES)).toEqual([]);
    expect(welshNamesOutsideTheCharts(NEW_BOOK_CHARTS, STANDARD_CHART_WELSH_NAMES)).toEqual([]);
  });

  it("name exactly the account that loses its Welsh name, or the one added outside the chart", () => {
    const broken = structuredClone(STANDARD_CHART_WELSH_NAMES);
    delete broken.taxi["bank-charges"];
    broken.ltd["9999"] = "Cyfrif dieithr";
    expect(chartAccountsWithoutWelshNames(NEW_BOOK_CHARTS, broken)).toEqual(["taxi bank-charges"]);
    expect(welshNamesOutsideTheCharts(NEW_BOOK_CHARTS, broken)).toEqual(["ltd 9999"]);
  });

  it("are names of accounts the account classes know", () => {
    const unknown = Object.entries(STANDARD_CHART_WELSH_NAMES).flatMap(([product, names]) =>
      Object.keys(names)
        .filter((account) => !accountClasses(product).has(account))
        .map((account) => `${product} ${account}`),
    );
    expect(unknown).toEqual([]);
  });

  it("are read by product and account", () => {
    expect(standardChartWelshName("ltd", "insurance")).toBe("Yswiriant");
    expect(standardChartWelshName("ltd", "9999")).toBeUndefined();
    expect(() => standardChartWelshName("nope", "sales-product-a")).toThrow(/Unknown product/);
  });
});
