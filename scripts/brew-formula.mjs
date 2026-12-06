#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// brew-formula.mjs — point a Homebrew formula at another tarball. Replaces the
// formula's one `url` line and its one `sha256` line and leaves every other
// byte as it was, so the formula installed in the test is the tap's own.
//
// Usage: node scripts/brew-formula.mjs <formula.rb> <url> <sha256>
// Writes the rewritten formula to stdout.

import { readFileSync } from "fs";
import { fileURLToPath } from "url";

const URL_LINE = /^(\s*)url "[^"]*"(.*)$/gm;
const SHA256_LINE = /^(\s*)sha256 "[^"]*"(.*)$/gm;

function replaceOnce(source, pattern, field, value) {
  const count = [...source.matchAll(pattern)].length;
  if (count !== 1) throw new Error(`The formula has ${count} ${field} lines; it needs exactly one.`);
  return source.replace(pattern, (_line, indent, rest) => `${indent}${field} "${value}"${rest}`);
}

export function pointFormulaAt(source, { url, sha256 }) {
  if (!url || url.includes('"')) throw new Error(`Not a usable url: ${url}`);
  if (!/^[0-9a-f]{64}$/.test(sha256 || "")) throw new Error(`Not a sha256: ${sha256}`);
  return replaceOnce(replaceOnce(source, URL_LINE, "url", url), SHA256_LINE, "sha256", sha256);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [formulaPath, url, sha256] = process.argv.slice(2);
  if (!formulaPath || !url || !sha256) {
    console.error("Usage: node scripts/brew-formula.mjs <formula.rb> <url> <sha256>");
    process.exit(2);
  }
  process.stdout.write(pointFormulaAt(readFileSync(formulaPath, "utf8"), { url, sha256 }));
}
