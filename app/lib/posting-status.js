// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// posting-status.js — which lines the totals take. A line with no
// postingStatus, or one marked posted, is totalled; a proposed or cancelled
// line is kept in the book and left out of every figure.

/**
 * @param {Object} line
 * @returns {boolean} whether the line is totalled
 */
export function isPosted(line) {
  return line.postingStatus === undefined || line.postingStatus === null || line.postingStatus === "posted";
}

/**
 * The lines the totals take.
 * @param {Array} lines
 * @returns {Array}
 */
export function postedLines(lines) {
  return lines.every(isPosted) ? lines : lines.filter(isPosted);
}
