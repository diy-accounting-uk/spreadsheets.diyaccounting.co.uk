#!/usr/bin/env bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited
#
# recalc-set.sh — recalculate a folder of workbooks with LibreOffice, their
# external links refreshed from each other, and optionally list each formula
# cell whose stored value differs from its recalculated one.
#
#   scripts/recalc-set.sh --in <dir> --out <dir> [--compare]
exec node "$(dirname "$0")/../app/bin/recalc-set.js" "$@"
