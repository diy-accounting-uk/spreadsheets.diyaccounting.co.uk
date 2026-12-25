#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright (C) 2006-2026 DIY Accounting Limited
#
# smoke.sh — pack this package, install the tarball into a scratch project,
# and run each of the four bins once against a fixture from the parent
# repository's examples/ directory (never shipped in the tarball itself), then
# import the browser engine under dist/browser/ and run the same fixture
# through it.
# CI runs this after `npm run build:provenance-data`; a local run works the
# same way. Fails on the first bin that errors or writes nothing.
#
# Usage: diya-gl/smoke.sh [scratch-dir]
set -euo pipefail

DIYA_GL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DIYA_GL_DIR/.." && pwd)"
SCRATCH="${1:-$(mktemp -d)}"
mkdir -p "$SCRATCH"
SCRATCH="$(cd "$SCRATCH" && pwd)"

echo "=== diya-gl smoke test ==="
echo "package dir: $DIYA_GL_DIR"
echo "scratch dir: $SCRATCH"

source "$DIYA_GL_DIR/scripts/pack-and-install.sh"
BIN=$(pack_and_install "$DIYA_GL_DIR" "$SCRATCH")
serve_templates "$DIYA_GL_DIR" "$SCRATCH"

echo "--- engine stamp ---"
PACKAGE_VERSION=$(node -p "require('$DIYA_GL_DIR/package.json').version")
PACKED_STAMP=$(find "$SCRATCH" -path '*dist/app/lib/provenance-data.js' | head -1)
test -n "$PACKED_STAMP" || { echo "no provenance-data.js in the packed tarball" >&2; exit 1; }
PACKED_ENGINE_VERSION=$(sed -n 's/.*engineVersion: "\([^"]*\)".*/\1/p' "$PACKED_STAMP")
case "$PACKED_ENGINE_VERSION" in
  "$PACKAGE_VERSION"+*) echo "engineVersion $PACKED_ENGINE_VERSION" ;;
  *) echo "packed engineVersion '$PACKED_ENGINE_VERSION' does not start with package version $PACKAGE_VERSION" >&2; exit 1 ;;
esac

echo "--- recalc ---"
"$BIN/diya-gl-recalc" --package bst --data "$REPO_ROOT/examples/precision-code-ltd/bst" --years se-2025-2026 \
  --output-dir "$SCRATCH/recalc-out"
test -f "$SCRATCH/recalc-out/report.json"

echo "--- read-workbook ---"
"$BIN/diya-gl-read-workbook" --file "$REPO_ROOT/examples/bst-latest/GB_Accounts_Basic_Sole_Trader.xlsx" \
  --output-dir "$SCRATCH/read-out"
test -f "$SCRATCH/read-out/book.toml"
test -f "$SCRATCH/read-out/lines.jsonl"

echo "--- write-workbook ---"
"$BIN/diya-gl-write-workbook" --data "$REPO_ROOT/examples/precision-code-ltd/bst" --output-dir "$SCRATCH/write-out"
test -n "$(ls -A "$SCRATCH/write-out")"

echo "--- mcp ---"
# GNU coreutils installs as timeout on Linux and as gtimeout from MacPorts on macOS.
TIMEOUT_CMD=$(command -v timeout || command -v gtimeout) || { echo "smoke.sh needs GNU timeout (Linux) or gtimeout (MacPorts coreutils)" >&2; exit 1; }
RESPONSE=$(printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | "$TIMEOUT_CMD" 5 "$BIN/diya-gl-mcp")
echo "$RESPONSE" | grep -q '"serverInfo"'
TOOLS=$(echo "$RESPONSE" | node -e '
  const lines = require("fs").readFileSync(0, "utf8").split("\n").filter(Boolean).map(JSON.parse);
  console.log(lines.find((m) => m.id === 2).result.tools.map((t) => t.name).sort().join(" "));')
echo "tools: $TOOLS"
test "$TOOLS" = "attach_document book chart checks cis_returns connect_source directors_loan dividend_reserves documents edit_lines extract_book history import_documents ledger lines match_lines month_end_status new_book new_book_from_register p11d pack pull_source reconciliation report roll_forward save_workbook suggest_labels trial_balance"

echo "--- browser engine ---"
BROWSER_DIR=$(dirname "$BIN")/@diy-accounting-uk/diya-gl/dist/browser
test -f "$BROWSER_DIR/diya-gl-engine.js" || { echo "no dist/browser/diya-gl-engine.js in the packed tarball" >&2; exit 1; }
BROWSER=$(node "$DIYA_GL_DIR/scripts/browser-engine-smoke.mjs" "$BROWSER_DIR" "$REPO_ROOT/examples/precision-code-ltd/bst")
echo "$BROWSER"
echo "$BROWSER" | node -e '
  const r = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (!r.bookValid || !r.linesValid || r.resultKeys === 0 || r.validators.length !== 8) process.exit(1);'

echo "=== all four bins and the browser engine ran from the packed tarball ==="
