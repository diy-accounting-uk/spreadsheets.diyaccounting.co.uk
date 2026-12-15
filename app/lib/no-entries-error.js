// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// no-entries-error.js — a workbook with no postings, the first state of a
// free download. The commands print its message alone and exit with
// NO_ENTRIES_EXIT_CODE, which their usage documents.

export const NO_ENTRIES_EXIT_CODE = 3;

export class NoEntriesError extends Error {
  constructor() {
    super("The workbook has no entries yet. Enter a sale or a purchase in it, or point at a workbook that has entries.");
    this.name = "NoEntriesError";
  }
}
