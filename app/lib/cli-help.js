// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cli-help.js — the --help and -h answer every diya-gl command gives: its
// usage on stdout and exit 0, before any other argument is read.

export function exitWithUsageOnHelp(argv, usage) {
  const args = argv.slice(2);
  if (!args.includes("--help") && !args.includes("-h")) return;
  console.log(usage);
  process.exit(0);
}
