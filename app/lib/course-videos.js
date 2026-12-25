// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// course-videos.js — the bookkeeping course's videos: one of each unit, and
// one of each lesson, which is its part of the unit's. A unit video's id is its
// id in Submit's list, so its watch address opens the current recording. A
// lesson's YouTube id is for the player on the lesson's page alone.

/** Each unit's full video, by unit id. */
export const UNIT_VIDEOS = {
  "introduction-to-bookkeeping": {
    id: "course-h-618-3583",
    youtubeId: "FZDysyrABu0",
    title: "Introduction to Bookkeeping course, AAT H/618/3583 | DIY Accounting",
  },
  "principles-of-bookkeeping-controls": {
    id: "course-k-618-3584",
    youtubeId: "-AgLHHOawJk",
    title: "Bookkeeping Controls course, AAT K/618/3584 | DIY Accounting",
  },
  "financial-accounting-preparing-financial-statements": {
    id: "course-r-618-3580",
    youtubeId: "wnOUwSHA9W8",
    title: "Preparing Financial Statements course, AAT R/618/3580 | DIY Accounting",
  },
  "tax-processes-for-businesses": {
    id: "course-y-618-3581",
    youtubeId: "QDNv8Kwa-Bg",
    title: "Tax Processes for Businesses course, AAT Y/618/3581 | DIY Accounting",
  },
};

/** Each lesson's video, by lesson id. It is unlisted, so Submit's watch page does not know it. */
export const LESSON_VIDEOS = {
  "introduction-to-bookkeeping-1": {
    id: "introduction-to-bookkeeping-1",
    youtubeId: "Hog1bXuJvdU",
    title: "Set up bookkeeping systems | Introduction to Bookkeeping, lesson 1",
  },
  "introduction-to-bookkeeping-2": {
    id: "introduction-to-bookkeeping-2",
    youtubeId: "zUiB8Gqsf1g",
    title: "Process customer transactions | Introduction to Bookkeeping, lesson 2",
  },
  "introduction-to-bookkeeping-3": {
    id: "introduction-to-bookkeeping-3",
    youtubeId: "MYCC--DxYBQ",
    title: "Process supplier transactions | Introduction to Bookkeeping, lesson 3",
  },
  "introduction-to-bookkeeping-4": {
    id: "introduction-to-bookkeeping-4",
    youtubeId: "6XVhKTqagoA",
    title: "Process receipts and payments | Introduction to Bookkeeping, lesson 4",
  },
  "introduction-to-bookkeeping-5": {
    id: "introduction-to-bookkeeping-5",
    youtubeId: "u08MpnTG9Q8",
    title: "Post to the ledger accounts | Introduction to Bookkeeping, lesson 5",
  },
  "principles-of-bookkeeping-controls-1": {
    id: "principles-of-bookkeeping-controls-1",
    youtubeId: "3HVRN_qLfVA",
    title: "Use control accounts | Bookkeeping Controls, lesson 1",
  },
  "principles-of-bookkeeping-controls-2": {
    id: "principles-of-bookkeeping-controls-2",
    youtubeId: "8O3E6GCZiOw",
    title: "Bank reconciliation | Bookkeeping Controls, lesson 2",
  },
  "principles-of-bookkeeping-controls-3": {
    id: "principles-of-bookkeeping-controls-3",
    youtubeId: "ooeeofiplo0",
    title: "Use the journal | Bookkeeping Controls, lesson 3",
  },
  "principles-of-bookkeeping-controls-4": {
    id: "principles-of-bookkeeping-controls-4",
    youtubeId: "LeHA9EmaEl8",
    title: "Produce trial balances | Bookkeeping Controls, lesson 4",
  },
  "financial-accounting-preparing-financial-statements-1": {
    id: "financial-accounting-preparing-financial-statements-1",
    youtubeId: "i5MacZEqvVE",
    title: "Accounting principles | Financial Statements, lesson 1",
  },
  "financial-accounting-preparing-financial-statements-2": {
    id: "financial-accounting-preparing-financial-statements-2",
    youtubeId: "ZdYjbPAkm9k",
    title: "Advanced double-entry | Financial Statements, lesson 2",
  },
  "financial-accounting-preparing-financial-statements-3": {
    id: "financial-accounting-preparing-financial-statements-3",
    youtubeId: "482RKxTqQqE",
    title: "Non-current assets | Financial Statements, lesson 3",
  },
  "financial-accounting-preparing-financial-statements-4": {
    id: "financial-accounting-preparing-financial-statements-4",
    youtubeId: "S_DZDK1ugFU",
    title: "Depreciation | Financial Statements, lesson 4",
  },
  "financial-accounting-preparing-financial-statements-5": {
    id: "financial-accounting-preparing-financial-statements-5",
    youtubeId: "98-bLnxJyT0",
    title: "Period end adjustments | Financial Statements, lesson 5",
  },
  "financial-accounting-preparing-financial-statements-6": {
    id: "financial-accounting-preparing-financial-statements-6",
    youtubeId: "wgbd8LBJRK4",
    title: "Extended trial balance | Financial Statements, lesson 6",
  },
  "financial-accounting-preparing-financial-statements-7": {
    id: "financial-accounting-preparing-financial-statements-7",
    youtubeId: "8rwMscALTG0",
    title: "Sole trader and partnership accounts | Financial Statements, lesson 7",
  },
  "financial-accounting-preparing-financial-statements-8": {
    id: "financial-accounting-preparing-financial-statements-8",
    youtubeId: "xgl_tAaDPaQ",
    title: "Profitability ratios | Financial Statements, lesson 8",
  },
  "financial-accounting-preparing-financial-statements-9": {
    id: "financial-accounting-preparing-financial-statements-9",
    youtubeId: "xM7ATqjZILg",
    title: "Incomplete records | Financial Statements, lesson 9",
  },
  "tax-processes-for-businesses-1": {
    id: "tax-processes-for-businesses-1",
    youtubeId: "1GP9rgMDnCw",
    title: "VAT legislation | Tax Processes, lesson 1",
  },
  "tax-processes-for-businesses-2": {
    id: "tax-processes-for-businesses-2",
    youtubeId: "DdSAtlddayA",
    title: "Calculate VAT | Tax Processes, lesson 2",
  },
  "tax-processes-for-businesses-3": {
    id: "tax-processes-for-businesses-3",
    youtubeId: "puaG6YdMycg",
    title: "Review and verify VAT returns | Tax Processes, lesson 3",
  },
  "tax-processes-for-businesses-4": {
    id: "tax-processes-for-businesses-4",
    youtubeId: "QN9HzZXy5eQ",
    title: "Principles of payroll | Tax Processes, lesson 4",
  },
  "tax-processes-for-businesses-5": {
    id: "tax-processes-for-businesses-5",
    youtubeId: "-AEEi7lF6fY",
    title: "Report information | Tax Processes, lesson 5",
  },
};
