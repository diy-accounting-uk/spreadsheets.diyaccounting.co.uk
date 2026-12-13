#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// prepack.mjs — copies the runtime files this package's bins need out of
// the parent repository into dist/, in the same relative layout
// app-resources.js expects (dist/app beside dist/web/.../public/schema),
// so the copied app/lib code resolves its own data files exactly as it
// does inside the parent repo. Run automatically by npm before pack and
// publish; safe to re-run, since it clears dist/ first.
//
// What ships is the entry points' import closure, the runtime data, the
// published schemas and, under dist/browser/, the engine built for a browser
// with the data and schemas it reads. The workbook templates and the repository's build scripts
// stay behind: they are the company's own work under different terms, and the
// engine fetches a template from the site when it first needs one.

import { cpSync, mkdirSync, rmSync, readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { engineClosure } from "./engine-closure.mjs";
import { buildBrowserEngine } from "../../scripts/build-diya-gl-bundle.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(__dirname, "..");
const REPO_ROOT = resolve(PKG_ROOT, "..");
const DIST = resolve(PKG_ROOT, "dist");

// The version here and the parent repo's are the one thing this script
// checks rather than derives: bump both together, or prepack refuses to
// build a mismatched tarball.
const ownPkg = JSON.parse(readFileSync(resolve(PKG_ROOT, "package.json"), "utf8"));
const rootPkg = JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf8"));
if (ownPkg.version !== rootPkg.version) {
  console.error(
    `diya-gl/package.json is at version ${ownPkg.version} but the repository root is at ${rootPkg.version}. Bump both to the same value.`,
  );
  process.exit(1);
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

// The entry points and every module they reach, one file at a time.
// engineClosure throws on an import that resolves to nothing, so a moved
// file fails here rather than at publish.
const closure = engineClosure(REPO_ROOT);
for (const file of closure) {
  const target = resolve(DIST, file);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(resolve(REPO_ROOT, file), target);
}

// The tax year files, the HMRC form layouts and the filing data the closure
// reads through app-resources.js at run time.
cpSync(resolve(REPO_ROOT, "app", "data"), resolve(DIST, "app", "data"), { recursive: true });

// The published v2 and v3 schemas, at the path app-resources.js's
// nodeResourceLoader resolves relative to dist/app: dist/app/../web/....
cpSync(
  resolve(REPO_ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema"),
  resolve(DIST, "web", "spreadsheets.diyaccounting.co.uk", "public", "schema"),
  { recursive: true },
);

// The engine as the books page runs it, for a site that copies it from a
// pinned version of this package rather than building the bundle itself.
const browser = await buildBrowserEngine(resolve(DIST, "browser"));

// stderr, not stdout: `npm pack --json` writes its own result as the last
// line of stdout, and a lifecycle script's stdout output lands ahead of it
// on the same stream, so a caller parsing that line as JSON needs this
// script to stay off stdout entirely.
console.error(
  `diya-gl: prepack copied ${closure.length} engine files, app/data and the published schemas into dist/, and built the browser engine (${(browser.engineBytes / 1048576).toFixed(1)} MB) into dist/browser/`,
);
