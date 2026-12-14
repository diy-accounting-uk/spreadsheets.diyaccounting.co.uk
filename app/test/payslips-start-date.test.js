// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payslips-start-date.test.js — the start date the writer puts on the
// Payslips Employee sheet: an employee already paid when the book's payroll
// record opens gets the payroll year's first day; a new starter, the book's
// first employee among them, keeps the day they joined.

import { describe, it, expect } from "vitest";
import { payslipsStartDate, payrollYearStart } from "../lib/payslips-layout.js";

const day = (iso) => new Date(`${iso}T00:00:00Z`);
const yearStart = payrollYearStart(2026);
const onSheet = (iso) => payslipsStartDate(day(iso), day("2026-06-28"), day(iso), yearStart).toISOString().slice(0, 10);

describe("payslipsStartDate, with the book's first payslip on 28 June 2026", () => {
  it("keeps the joining day of a starter who joined in the tax month of that first payslip", () => {
    expect(onSheet("2026-06-08")).toBe("2026-06-08");
    expect(onSheet("2026-06-06")).toBe("2026-06-06");
  });

  it("gives the payroll year's first day to an employee who joined before that tax month", () => {
    expect(onSheet("2026-06-05")).toBe("2026-04-06");
    expect(onSheet("2026-05-20")).toBe("2026-04-06");
  });

  it("gives the payroll year's first day to an employee who joined before the payroll year", () => {
    expect(payslipsStartDate(day("2025-11-01"), null, day("2025-11-01"), yearStart).toISOString().slice(0, 10)).toBe("2026-04-06");
  });
});
