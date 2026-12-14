#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl.js — the dispatcher: diya-gl <recalc|read-workbook|write-workbook|link|new-book|roll-forward|edit|attach|history|view|mcp> [args].
// Each subcommand is also its own bin (diya-gl-recalc, and so on), for a
// caller that wants one command on its PATH without the others.

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

import { runDistBin } from "./run-dist-bin.js";

const SUBCOMMANDS = {
  "recalc": "app/bin/report.js",
  "read-workbook": "app/bin/export.js",
  "write-workbook": "app/bin/write-workbook.js",
  "link": "app/bin/link.js",
  "new-book": "app/bin/new-book.js",
  "roll-forward": "app/bin/roll-forward.js",
  "edit": "app/bin/edit.js",
  "attach": "app/bin/attach.js",
  "history": "app/bin/history.js",
  "view": "app/bin/view.js",
  "mcp": "app/bin/diya-gl-mcp.js",
};

const [subcommand, ...rest] = process.argv.slice(2);

if (subcommand === "--version" || subcommand === "-v") {
  const manifest = resolve(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  console.log(JSON.parse(readFileSync(manifest, "utf8")).version);
  console.log("Apache-2.0");
  console.log("Copyright (C) 2006-2026 DIY Accounting Limited");
  process.exit(0);
}

const USAGE = [
  `Usage: diya-gl <${Object.keys(SUBCOMMANDS).join("|")}> [args]`,
  "       diya-gl <command> --help",
  "       diya-gl --version",
].join("\n");

if (subcommand === "--help" || subcommand === "-h") {
  console.log(USAGE);
  process.exit(0);
}

const target = SUBCOMMANDS[subcommand];
if (!target) {
  console.error(USAGE);
  process.exit(1);
}
runDistBin(target, rest);
