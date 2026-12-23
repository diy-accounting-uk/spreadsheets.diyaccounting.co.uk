// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// sheet-rounding.js — ROUND, ROUNDUP and ROUNDDOWN as a workbook makes them.
// A workbook rounds a number on the 15 figures it keeps and by its size
// without its sign. Math.round, Math.ceil and Math.floor see the last binary
// digits too, so amounts that add to 237.50 can hold 237.49999999999997 and
// round to 237 where the sheet shows 238, and they move a negative number the
// other way.

const keptFigures = (n) => Number(n.toPrecision(15));
const shiftDecimals = (n, digits) => Number(`${n}e${digits}`);
// What is left when amounts cancel out, which a workbook shows as 0.
const NOTHING_LEFT = 1e-6;
const roundBySize =
  (whole) =>
  (n, digits = 0) => {
    if (Math.abs(n) < NOTHING_LEFT) return 0;
    const size = keptFigures(shiftDecimals(keptFigures(Math.abs(n)), digits));
    return (n < 0 ? -1 : 1) * shiftDecimals(whole(size), -digits) || 0;
  };

export const sheetRound = roundBySize(Math.round);
export const sheetRoundUp = roundBySize(Math.ceil);
export const sheetRoundDown = roundBySize(Math.floor);
