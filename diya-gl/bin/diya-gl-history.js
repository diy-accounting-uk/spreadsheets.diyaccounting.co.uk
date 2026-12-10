#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-history.js — move a book's versions between an account's versions file and a git repository or .diya-gl-history/ folder.

import { runDistBin } from "./run-dist-bin.js";
runDistBin("app/bin/history.js", process.argv.slice(2));
