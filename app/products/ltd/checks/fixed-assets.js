// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { excelSerialToUtcDate } from "../../../lib/product-sheets/serial-dates.js";
import { SCHEDULE_ASSET_CLASSES, SCHEDULE_EXISTING_WRITING_DOWN_PERCENT } from "../layout.js";

export function checkFixedAssets(ctx) {
  const { check, checkText, expected, num, results, taxData } = ctx;

  // ── Fixed assets: the published note against the asset schedule ──────────
  //
  // PubNotes reads the Schedule class by class across a cross-file external
  // link, so reading both sides and comparing them proves the link carried
  // the right figures. Every row is anchored in the Schedule's own totals,
  // never in another cell of the note, so consistent zeros cannot pass.
  const schedule = results["Fixedassets.xlsx!Schedule"];
  const notes = results.PubNotes;
  if (schedule) {
    // Closing NBV identity within the Schedule itself: cost less disposals,
    // less depreciation carried forward less depreciation on the disposals.
    check(
      "Fixed assets: closing NBV = cost less disposals, less depreciation carried forward less depreciation on disposals",
      num(schedule.K1),
      num(schedule.E1) - num(schedule.W1) - (num(schedule.J1) - num(schedule.X1)),
    );
  }
  // Row 50's opening tax value (O50) and disposal proceeds (V50, read via
  // Y50's own inputs) are values this module wrote from the fixture, not
  // sheet arithmetic, so recomputing the WDA and balancing allowance from
  // them independently pins the split. The year of sale is the asset pool's
  // final chargeable period (CAA 2001 s.55, s.56): the proceeds come off the
  // opening tax value before any WDA, so that year claims no WDA, the
  // shortfall is a balancing allowance, and the pool ends. A year with no
  // sale claims the WDA in full and carries the rest forward.
  if (schedule && taxData && num(schedule.O50) > 0) {
    const openingTaxValue = num(schedule.O50);
    const proceeds = num(schedule.V50) || 0;
    const sold = proceeds > 0;
    const wdaRate = SCHEDULE_EXISTING_WRITING_DOWN_PERCENT(taxData, excelSerialToUtcDate(num(results.Admin.F21)));
    const expectedWda = sold ? 0 : openingTaxValue * wdaRate;
    const expectedPool = sold ? 0 : openingTaxValue - expectedWda;
    const expectedBalancingAllowance = sold ? Math.max(openingTaxValue - proceeds, 0) : 0;
    check("Schedule: motor vehicle WDA = opening tax value x the year's WDA rate, nil in the year of sale", num(schedule.R50), expectedWda);
    check("Schedule: motor vehicle pool carried forward = opening tax value less WDA, nil once sold", num(schedule.S50), expectedPool);
    check(
      "Schedule: motor vehicle balancing allowance = opening tax value less disposal proceeds",
      num(schedule.Y50),
      expectedBalancingAllowance,
    );
    if (sold) {
      check(
        "Schedule: motor vehicle WDA + balancing allowance = opening tax value less disposal proceeds",
        num(schedule.R50) + num(schedule.Y50),
        openingTaxValue - proceeds,
      );
    }
  }
  if (schedule && notes) {
    for (const [className, layout] of Object.entries(SCHEDULE_ASSET_CLASSES)) {
      const col = layout.noteColumn;
      const existing = layout.existingTotalRow;
      const added = layout.newTotalRow;
      const noteRow = (row) => num(notes[`${col}${row}`]);
      const both = (scheduleCol) => num(schedule[`${scheduleCol}${existing}`]) + num(schedule[`${scheduleCol}${added}`]);

      check(`Fixed asset note (${className}): cost brought forward = Schedule`, noteRow(8), num(schedule[`E${existing}`]));
      check(`Fixed asset note (${className}): additions = Schedule`, noteRow(9), num(schedule[`E${added}`]));
      check(`Fixed asset note (${className}): disposals at cost = Schedule`, noteRow(10), both("W"));
      check(`Fixed asset note (${className}): cost carried forward`, noteRow(11), noteRow(8) + noteRow(9) - noteRow(10));
      check(`Fixed asset note (${className}): depreciation brought forward = Schedule`, noteRow(14), num(schedule[`F${existing}`]));
      check(`Fixed asset note (${className}): charge for the year = Schedule`, noteRow(15), both("I") + num(schedule[`AB${existing}`]));
      check(`Fixed asset note (${className}): depreciation on disposals = Schedule`, noteRow(16), both("X"));
      check(`Fixed asset note (${className}): depreciation carried forward`, noteRow(17), noteRow(14) + noteRow(15) - noteRow(16));
      check(`Fixed asset note (${className}): net book value = cost less depreciation`, noteRow(20), noteRow(11) - noteRow(17));
    }

    check("Fixed asset note: total cost brought forward = Schedule existing assets", num(notes.G8), num(schedule.E57));
    check("Fixed asset note: total additions = Schedule new assets", num(notes.G9), num(schedule.E110));
    const impairment = Object.values(SCHEDULE_ASSET_CLASSES).reduce(
      (total, layout) => total + num(schedule[`AB${layout.existingTotalRow}`]),
      0,
    );
    check("Fixed asset note: total charge for the year = Schedule", num(notes.G15), num(schedule.I1) + impairment);
    check("Fixed asset note: total disposals at cost = Schedule", num(notes.G10), num(schedule.W1));
    check("Fixed asset note: total depreciation on disposals = Schedule", num(notes.G16), num(schedule.X1));
    check(
      "Fixed asset note: total net book value = the asset class columns",
      num(notes.G20),
      Object.values(SCHEDULE_ASSET_CLASSES).reduce((s, l) => s + num(notes[`${l.noteColumn}20`]), 0),
    );

    // The Schedule's own per-class comparison against the opening balance
    // sheet. Column B on each class totals row reads OpenAccounts across a
    // leaf-to-hub external link and reports either the class name or a
    // warning to go back and check the opening figures. It is the only place
    // the fixed asset schedule and the opening balance sheet meet, so a
    // class entered on one and not the other shows up here and nowhere else.
    for (const [className, layout] of Object.entries(SCHEDULE_ASSET_CLASSES)) {
      const verdict = schedule[`B${layout.existingTotalRow}`];
      checkText(
        `Fixed asset schedule (${className}): opening cost and depreciation agree with the opening balance sheet`,
        typeof verdict === "string" ? verdict : "",
        (text) => text.startsWith("Existing "),
        "an Existing ... heading",
      );
    }
  }

  // The balance sheet's fixed asset line is built from the trial balance,
  // which takes the cost movements from Purchases and Sales and the
  // depreciation from the Schedule. It can only equal the note's net book
  // value when the Schedule and the two ledgers agree.
  const pubBalSht = results.PubBalSht;
  if (pubBalSht && notes) {
    check("Published balance sheet: fixed assets = fixed asset note net book value", num(pubBalSht.F6), num(notes.G20));
  }

  // A leased asset whose lessee claims no allowances (a finance lease that is
  // not a long funding lease, SP3/91) is marked on the Schedule in column AF:
  // AF1 totals its depreciation and AG1 its net book value. The computation
  // adds back only the rest of the depreciation, and the deferred tax timing
  // difference leaves the asset out (the add-back is checked with the other
  // add-backs). AF1 is anchored in the book's leases:
  // with no such asset it must be nil.
  const corporationTax = results.CorporationTax;
  if (schedule && expected) {
    const leases = expected.leases || [];
    const leaseOf = (id) => leases.find((lease) => lease.id === id);
    const noAllowanceAsset =
      leases.some((lease) => lease.on_balance_sheet && lease.commences_in_year && !lease.long_funding) ||
      (expected.opening_fixed_assets || []).some((asset) => asset.lease_id !== undefined && !leaseOf(asset.lease_id)?.long_funding);
    if (!noAllowanceAsset) {
      check(
        "Fixed assets: no leased asset without allowances, so the Schedule's AF1 and AG1 are nil",
        num(schedule.AF1) + num(schedule.AG1),
        0,
      );
    }
  }
  if (schedule) {
    // Land and buildings claim no allowances, so the whole land block's net
    // book value carried forward joins the leased assets without allowances
    // in AI1. The land block's figure is worked from its own cost,
    // depreciation and disposal columns, never from its K cells.
    const land = SCHEDULE_ASSET_CLASSES.land;
    const existingLand =
      num(schedule[`E${land.existingTotalRow}`]) -
      num(schedule[`W${land.existingTotalRow}`]) -
      (num(schedule[`F${land.existingTotalRow}`]) +
        num(schedule[`I${land.existingTotalRow}`]) +
        num(schedule[`AB${land.existingTotalRow}`]) -
        num(schedule[`X${land.existingTotalRow}`]));
    const newLand =
      num(schedule[`E${land.newTotalRow}`]) -
      num(schedule[`W${land.newTotalRow}`]) -
      (num(schedule[`I${land.newTotalRow}`]) - num(schedule[`X${land.newTotalRow}`]));
    check(
      "Schedule: net book value claiming no allowances = land and buildings carried forward plus leased assets without allowances",
      num(schedule.AI1),
      existingLand + newLand + num(schedule.AG1),
    );
  }
  if (schedule && corporationTax) {
    check(
      "CT: deferred tax timing difference = net book value less the assets claiming no allowances, less the pool",
      num(corporationTax.K41),
      num(schedule.K1) - num(schedule.AI1) - num(schedule.S1),
    );
  }

  // The share register carries no opening/closing split of its own -- it is
  // the company's live share register as of the accounts date -- so it ties
  // to the closing balance sheet figure. F1 is the sheet's own nominal-value
  // formula (=F3) and G1 its own shares-issued total (=SUM(G3:G19)).
  const register = results["Companysecretary.xlsx!RegisterofMembers"];
  if (register && pubBalSht) {
    check(
      "RegisterofMembers: nominal value x shares issued = PubBalSht share capital",
      (register.F1 || 0) * (register.G1 || 0),
      num(pubBalSht.F36),
    );
  }

  return { schedule, notes, pubBalSht, register };
}
