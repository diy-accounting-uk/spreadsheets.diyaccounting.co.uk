#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// recalc-set.js — recalculate a folder of workbooks with LibreOffice, their
// external links refreshed from each other, into another folder.
//
// Usage:
//   node app/bin/recalc-set.js --in <dir> --out <dir>             # recalculate only
//   node app/bin/recalc-set.js --in <dir> --out <dir> --compare   # and list each formula cell
//                                                                   whose stored value differs;
//                                                                   exit 1 when any does

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { compareStoredToRecalculated, recalculateSet } from "../lib/workbook-recalc.js";

function parseArgs(argv) {
  const args = { in: null, out: null, compare: false };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--in") args.in = argv[++i];
    else if (argv[i] === "--out") args.out = argv[++i];
    else if (argv[i] === "--compare") args.compare = true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if (!args.in || !args.out) throw new Error("Usage: recalc-set.js --in <dir> --out <dir> [--compare]");
  return args;
}

const show = (value) => JSON.stringify(value);

async function main() {
  const args = parseArgs(process.argv);
  const inDir = resolve(args.in);
  const files = Object.fromEntries(
    readdirSync(inDir)
      .filter((name) => name.endsWith(".xlsx"))
      .sort()
      .map((name) => [name, readFileSync(resolve(inDir, name))]),
  );
  if (Object.keys(files).length === 0) throw new Error(`No .xlsx files in ${inDir}`);
  console.log(`Recalculating ${Object.keys(files).length} workbook(s) from ${inDir} into ${resolve(args.out)}`);
  const recalculated = await recalculateSet(files, resolve(args.out));
  if (!args.compare) return;

  const differences = await compareStoredToRecalculated(files, recalculated);
  for (const { key, stored, recalculated: value, formula } of differences) {
    console.log(`${key}: stored ${show(stored)}, recalculated ${show(value)}, =${formula}`);
  }
  console.log(`${differences.length} formula cell(s) differ`);
  if (differences.length > 0) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(2);
  });
}
