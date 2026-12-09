#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-attach.js — attach a source document to a line of a book folder, or list the documents by entry.

import { runDistBin } from "./run-dist-bin.js";
runDistBin("app/bin/attach.js", process.argv.slice(2));
