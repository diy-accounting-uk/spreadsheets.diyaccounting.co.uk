#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edit.js — make one named edit to a book folder and record it in the book's history.

import { runDistBin } from "./run-dist-bin.js";
runDistBin("app/bin/edit.js", process.argv.slice(2));
