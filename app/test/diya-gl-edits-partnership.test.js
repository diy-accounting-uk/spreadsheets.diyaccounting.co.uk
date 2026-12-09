// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-edits-partnership.test.js — setPartners replaces a partnership or
// LLP book's partners register as a book edit: it leaves the input alone,
// refuses a sole trader's book, a partner given twice, an invalid partner, and
// a register that drops a partner a line still names.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { setPartners, PARTNERSHIP_BOOK_EDITS } from "../lib/diya-gl-edits-partnership.js";
import { closePeriod, reopenPeriod } from "../lib/diya-gl-filings.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book: soleTrader, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro", "se-nonvat"));
const partnership = {
  ...soleTrader,
  entityInformation: { ...soleTrader.entityInformation, "diya-gl:businessStructure": "partnership" },
};
const PARTNERS = [
  { partnerID: "P1", name: "Ada Mason", profitShare: 60, salary: 12000 },
  { partnerID: "P2", name: "Ben Slater", profitShare: 40 },
];
const drawing = lines.find((line) => line["diya-gl:bankCode"] === "DL");
const namingP2 = lines.map((line) => (line === drawing ? { ...line, "diya-gl:partnerID": "P2" } : line));

describe("setPartners", () => {
  it("returns a new book carrying the register and leaves the input as it was", () => {
    const changed = setPartners(partnership, lines, { partners: PARTNERS });
    expect(changed.partners).toEqual(PARTNERS);
    expect(partnership.partners).toBeUndefined();
    expect(changed.entityInformation).toBe(partnership.entityInformation);
  });

  it("replaces an earlier register whole", () => {
    const first = setPartners(partnership, lines, { partners: PARTNERS });
    const second = setPartners(first, lines, { partners: [{ partnerID: "P3", name: "Cal Joiner", profitShare: 100 }] });
    expect(second.partners.map((partner) => partner.partnerID)).toEqual(["P3"]);
  });

  it("refuses a sole trader's book", () => {
    expect(() => setPartners(soleTrader, lines, { partners: PARTNERS })).toThrow("setPartners refuses a sole trader's book");
  });

  it("refuses a partner given twice, a register that is not an array and a partner the schema refuses", () => {
    expect(() => setPartners(partnership, lines, { partners: [PARTNERS[0], PARTNERS[0]] })).toThrow('partnerID "P1" given twice');
    expect(() => setPartners(partnership, lines, { partners: "P1" })).toThrow("setPartners expects partners as an array");
    expect(() => setPartners(partnership, lines, { partners: [{ partnerID: "P1", name: "Ada Mason" }] })).toThrow(
      "setPartners would make the book invalid",
    );
  });

  it("refuses to drop a partner a line names", () => {
    const withBoth = setPartners(partnership, namingP2, { partners: PARTNERS });
    expect(() => setPartners(withBoth, namingP2, { partners: [PARTNERS[0]] })).toThrow(
      `setPartners would leave the lines invalid: line ${lines.indexOf(drawing) + 1} (${drawing.entryNumber}): diya-gl:partnerID "P2"`,
    );
  });

  it("is the module's one book edit", () => {
    expect(PARTNERSHIP_BOOK_EDITS).toEqual({ setPartners });
  });

  it("refuses the register while a period close covers the book's period, and takes it once the period is reopened", () => {
    const close = { periodStart: "2025-04-06", periodEnd: "2025-07-05", closedDate: "2025-07-20", reason: "Quarter reviewed" };
    const closed = closePeriod(partnership, lines, close);
    expect(() => setPartners(closed, lines, { partners: PARTNERS })).toThrow(
      /setPartners refuses the register: .*period close.*reopenPeriod/,
    );
    const reopened = reopenPeriod(closed, lines, {
      periodStart: close.periodStart,
      periodEnd: close.periodEnd,
      reason: "Partner's share corrected",
    });
    expect(setPartners(reopened, lines, { partners: PARTNERS }).partners).toEqual(PARTNERS);
  });
});
