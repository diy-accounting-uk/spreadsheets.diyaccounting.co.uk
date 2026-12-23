// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// vat-boxes.test.js — the nine VAT return boxes: their words, the form their
// figures take, and that the page's engine and the package hand out the one list.

import { describe, it, expect } from "vitest";
import * as engine from "../lib/diya-gl-engine.js";
import * as published from "../lib/derivations/index.js";

const { VAT_RETURN_BOXES, vatReturnBox, formatVatBox } = published;

describe("the VAT return's boxes", () => {
  it("carry the words of the return, without the box number", () => {
    expect(VAT_RETURN_BOXES.map((one) => [one.box, one.name, one.label])).toEqual([
      [1, "box1", "VAT due in the period on sales and other outputs"],
      [2, "box2", "VAT due in the period on acquisitions of goods made in Northern Ireland from EU member states"],
      [3, "box3", "Total VAT due"],
      [4, "box4", "VAT reclaimed in the period on purchases and other inputs (including acquisitions from the EU)"],
      [5, "box5", "Net VAT to pay to HMRC or reclaim"],
      [6, "box6", "Total value of sales and all other outputs excluding any VAT"],
      [7, "box7", "Total value of purchases and all other inputs excluding any VAT"],
      [8, "box8", "Total value of all supplies of goods and related costs, excluding any VAT, to EU member states"],
      [9, "box9", "Total value of all acquisitions of goods and related costs, excluding any VAT, from EU member states"],
    ]);
  });

  it("are the same list in the page's engine and the package", () => {
    expect(engine.VAT_RETURN_BOXES).toBe(VAT_RETURN_BOXES);
    expect(engine.formatVatBox).toBe(formatVatBox);
  });

  it("are found by number or key, and no other box is", () => {
    expect(vatReturnBox(4)).toBe(vatReturnBox("box4"));
    expect(vatReturnBox("4")).toBe(vatReturnBox("box4"));
    expect(() => vatReturnBox("box10")).toThrow('The VAT return has no box "box10"');
  });
});

describe("a VAT box's figure", () => {
  it.each([
    ["box1", 3690, "£3,690.00"],
    ["box5", -1234567.5, "-£1,234,567.50"],
    ["box5", 0, "£0.00"],
    ["box3", -0.001, "£0.00"],
    ["box1", 1.005, "£1.01"],
    ["box6", 21092, "£21,092"],
    ["box7", 999.5, "£1,000"],
    ["box8", 0, "£0"],
    ["box9", 1e-9, "£0"],
  ])("%s of %s prints as %s", (box, value, text) => {
    expect(formatVatBox(box, value)).toBe(text);
  });

  it("is refused when there is none", () => {
    expect(() => formatVatBox("box1", undefined)).toThrow("Box box1 has no figure");
    expect(() => formatVatBox("box1", NaN)).toThrow("Box box1 has no figure");
  });
});
