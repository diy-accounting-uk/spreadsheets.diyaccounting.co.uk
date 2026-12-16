#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-ltd-admin-names.js — write app/products/ltd/admin-cell-names.js, the
// readable name of each Company Admin cell, from the Admin sheet's label cells
// in the Company template.
//
// Usage: node app/bin/build-ltd-admin-names.js

import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname, relative } from "path";
import { fileURLToPath } from "url";
import { ADMIN_NAMES_TEMPLATE, adminCellNamesModule, readAdminCellNames } from "../lib/ltd-admin-cell-names.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = resolve(ROOT, "app", "products", "ltd", "admin-cell-names.js");

const names = await readAdminCellNames(readFileSync(resolve(ROOT, ADMIN_NAMES_TEMPLATE)));
writeFileSync(OUT, adminCellNamesModule(names));
console.log(`${relative(ROOT, OUT)}: ${Object.keys(names).length} names from ${ADMIN_NAMES_TEMPLATE}`);
