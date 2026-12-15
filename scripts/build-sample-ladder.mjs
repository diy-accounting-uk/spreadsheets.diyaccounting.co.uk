#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-sample-ladder.mjs — writes app/lib/diya-gl-sample-ladder.js, the
// cheese shop's eight ladder books (examples/cheese-shop/l1 to l8) and a
// two-partner copy of L2, as data the sample books read. The engine reads no
// file in a browser, so the books and their lines are written out in full.
//
// Usage:
//   node scripts/build-sample-ladder.mjs           # write the module
//   node scripts/build-sample-ladder.mjs --check   # exit 1 when the committed module differs

import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../app/lib/diya-gl-loader.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "app", "lib", "diya-gl-sample-ladder.js");
const STEPS = ["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8"];

// The partnership copy of L2: the shop's owner and a second partner share the
// profit equally until the learner sets the shares, and each drawings line
// names the partner who drew it.
const PARTNERS = [
  { partnerID: "RC", name: "Rosa Curdwell", profitShare: 50, utr: "4455667788" },
  { partnerID: "TA", name: "Tomas Ashdown", profitShare: 50, utr: "5566778811" },
];
const PARTNERSHIP_NAME = "Curdwell and Ashdown";

function ladderStep(step) {
  const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "cheese-shop", step));
  return { book: JSON.parse(JSON.stringify(book)), lines: JSON.parse(JSON.stringify(lines)) };
}

function partnershipOf({ book, lines }) {
  const copy = structuredClone(book);
  copy.entityInformation.organizationIdentifier = PARTNERSHIP_NAME;
  copy.entityInformation["diya-gl:businessStructure"] = "partnership";
  copy.documentInfo.entriesComment = `${PARTNERSHIP_NAME}: the cheese shop's L2 year run as a partnership of two`;
  copy.partners = PARTNERS.map((partner) => ({ ...partner }));
  let drawn = 0;
  const partnerLines = lines.map((line) => {
    if (line["diya-gl:bankCode"] !== "DL") return line;
    const partner = PARTNERS[drawn++ % PARTNERS.length];
    return { ...line, "detailComment": partner.name, "diya-gl:partnerID": partner.partnerID };
  });
  return { book: copy, lines: partnerLines };
}

export function ladderScenarios() {
  const scenarios = {};
  for (const step of STEPS) {
    const { book, lines } = ladderStep(step);
    scenarios[`cheese-shop-${step}`] = { step: step.toUpperCase(), book, lines };
  }
  scenarios["cheese-shop-l2-partnership"] = { step: "L2", ...partnershipOf(ladderStep("l2")) };
  return scenarios;
}

export function moduleText(scenarios) {
  const parts = [
    "// SPDX-License-Identifier: Apache-2.0",
    "// Copyright (C) 2006-2026 DIY Accounting Limited",
    "//",
    "// diya-gl-sample-ladder.js — written by scripts/build-sample-ladder.mjs from",
    "// examples/cheese-shop/<step>: edit the books there, then build. The cheese",
    "// shop's ladder books and the two-partner copy of L2, each a whole year, for",
    "// diya-gl-sample-book.js.",
    "",
    "export const LADDER_BOOKS = {",
  ];
  for (const [name, { step, book, lines }] of Object.entries(scenarios)) {
    parts.push(`  ${JSON.stringify(name)}: {`);
    parts.push(`    step: ${JSON.stringify(step)},`);
    parts.push(`    book: ${JSON.stringify(book)},`);
    parts.push("    lines: [");
    for (const line of lines) parts.push(`      ${JSON.stringify(line)},`);
    parts.push("    ],");
    parts.push("  },");
  }
  parts.push("};", "");
  return parts.join("\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = moduleText(ladderScenarios());
  if (process.argv.includes("--check")) {
    const committed = readFileSync(OUTPUT, "utf8");
    if (committed !== text) {
      console.error(
        `${OUTPUT.slice(ROOT.length + 1)} differs from the books in examples/cheese-shop: run node scripts/build-sample-ladder.mjs`,
      );
      process.exit(1);
    }
    console.log("sample ladder: up to date");
  } else {
    writeFileSync(OUTPUT, text);
    console.log(`sample ladder: ${OUTPUT.slice(ROOT.length + 1)} (${Object.keys(ladderScenarios()).length} books)`);
  }
}
