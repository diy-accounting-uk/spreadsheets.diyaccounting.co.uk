#!/usr/bin/env bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited
#
# brew-formula-test.sh — install the Homebrew tap's diya-gl formula from this
# tree's own diya-gl package, before that package reaches npm. Packs diya-gl/,
# points a copy of the tap's Formula/diya-gl.rb at the tarball, and runs
# `brew install --build-from-source` and `brew test` on it inside the
# homebrew/brew Linux image. Exits non-zero on any failure.
#
# Usage: scripts/brew-formula-test.sh [--formula FILE] [--scratch DIR]
#   --formula FILE  the formula to test (default: the tap's, read with gh api)
#   --scratch DIR   where the tarball and the formula copy go (default: mktemp)
# BREW_IMAGE overrides the image (default homebrew/brew:latest).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BREW_IMAGE="${BREW_IMAGE:-homebrew/brew:latest}"
FORMULA_SOURCE=""
SCRATCH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --formula) FORMULA_SOURCE="$2"; shift 2 ;;
    --scratch) SCRATCH="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

command -v docker >/dev/null 2>&1 || { echo "docker is not on PATH" >&2; exit 1; }

SCRATCH="${SCRATCH:-$(mktemp -d)}"
mkdir -p "$SCRATCH/tarball" "$SCRATCH/formula"
SCRATCH="$(cd "$SCRATCH" && pwd)"
echo "=== brew formula test ==="
echo "scratch dir: $SCRATCH"

echo "--- npm pack diya-gl ---"
rm -f "$SCRATCH"/tarball/*.tgz
TARBALL_NAME=$(cd "$REPO_ROOT/diya-gl" && npm pack --pack-destination "$SCRATCH/tarball" --json \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8'))[0].filename")
TARBALL="$SCRATCH/tarball/$TARBALL_NAME"
SHA256=$(node -e "process.stdout.write(require('crypto').createHash('sha256').update(require('fs').readFileSync(process.argv[1])).digest('hex'))" "$TARBALL")
echo "tarball: $TARBALL_NAME sha256 $SHA256"

echo "--- formula ---"
if [[ -n "$FORMULA_SOURCE" ]]; then
  cp "$FORMULA_SOURCE" "$SCRATCH/formula/source.rb"
  echo "from $FORMULA_SOURCE"
else
  gh api repos/diy-accounting-uk/homebrew-diya-gl/contents/Formula/diya-gl.rb --jq .content \
    | node -e "process.stdout.write(Buffer.from(require('fs').readFileSync(0,'utf8'),'base64'))" \
    > "$SCRATCH/formula/source.rb"
  echo "from diy-accounting-uk/homebrew-diya-gl Formula/diya-gl.rb"
fi
node "$REPO_ROOT/scripts/brew-formula.mjs" "$SCRATCH/formula/source.rb" \
  "file:///tarball/$TARBALL_NAME" "$SHA256" > "$SCRATCH/formula/diya-gl.rb"
grep -E '^\s*(url|sha256) ' "$SCRATCH/formula/diya-gl.rb"

echo "--- brew install and brew test in $BREW_IMAGE ---"
# The formula goes into a local tap, because Homebrew installs formulae from
# taps and refuses a bare file path.
docker run --rm \
  -v "$SCRATCH/tarball:/tarball:ro" \
  -v "$SCRATCH/formula:/formula:ro" \
  -e HOMEBREW_NO_AUTO_UPDATE=1 \
  -e HOMEBREW_NO_ENV_HINTS=1 \
  -e HOMEBREW_NO_INSTALL_CLEANUP=1 \
  -e HOMEBREW_NO_ANALYTICS=1 \
  "$BREW_IMAGE" \
  bash -euo pipefail -c '
    # The image can ship a Homebrew older than the bottles it pours, which
    # then fail to load. One update here, at a known point; auto-update stays
    # off for the install and the test.
    brew update --force --quiet
    brew --version
    brew tap-new --no-git local/diya-gl >/dev/null
    TAP_DIR="$(brew --repository)/Library/Taps/local/homebrew-diya-gl"
    cp /formula/diya-gl.rb "$TAP_DIR/Formula/diya-gl.rb"
    brew install --build-from-source --verbose local/diya-gl/diya-gl
    brew test --verbose local/diya-gl/diya-gl
  '
echo "brew formula test: passed"
