// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ledger-projects.test.js — the project cost report. Precision Code Ltd's
// book, as diya-gl/5, with two projects in the register and lines tagged to
// them: purchases (TXN-0017, TXN-0020, TXN-0021, TXN-0022, TXN-0018), pay runs
// (TXN-0074, TXN-0131, TXN-0075, TXN-0189), a sale (TXN-0016) and a journal
// line. Every figure is worked by hand from those lines' own amounts and
// rates, and held against the spend-by-category report for what is untagged.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { setProject, setLineProject } from "../lib/diya-gl-edits.js";
import { projectCosts, spendByCategory, ledgerReport } from "../lib/ledger-reports.js";
import { TOOLS, createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";
import { createMethods } from "../lib/mcp/server.js";
import * as engine from "../lib/diya-gl-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const v5 = migrateToV5(example.book, example.lines);

const SMART = {
  projectID: "SMART-1",
  name: "Route optimiser prototype",
  kind: "grant",
  funder: "Innovate UK",
  reference: "10012345",
  startDate: "2025-04-15",
  endDate: "2026-11-30",
};
const RND = { projectID: "RND-2", name: "Demand forecasting", kind: "research-and-development" };
const TAGS = {
  "SMART-1": ["TXN-0017", "TXN-0020", "TXN-0021", "TXN-0022", "TXN-0074", "TXN-0131", "TXN-0075", "TXN-0016", "TXN-0911"],
  "RND-2": ["TXN-0018", "TXN-0189"],
};

let book = [SMART, RND].reduce((current, project) => setProject(current, v5.lines, { project }), v5.book);
let lines = v5.lines;
for (const [projectID, entries] of Object.entries(TAGS)) {
  for (const entryNumber of entries) lines = setLineProject(book, lines, { entryNumber, projectID });
}

const report = projectCosts(book, lines);
const smart = report.projects.find((project) => project.projectID === "SMART-1");
const rnd = report.projects.find((project) => project.projectID === "RND-2");
const near = (a, b) => Math.abs(a - b) < 0.0051;

describe("the project report in the engine", () => {
  it("is an engine export beside the ledger report", () => {
    expect(engine.projectCosts).toBe(projectCosts);
    expect(engine.ledgerReport).toBe(ledgerReport);
  });
});

describe("a project's purchases", () => {
  it("totals gross, VAT at each line's own rate and net: 2709, 211.50 and 2497.50", () => {
    expect(smart.purchases.total).toEqual({ gross: 2709, vat: 211.5, net: 2497.5 });
  });

  it("groups by account, largest net first, with the entries behind each", () => {
    expect(smart.purchases.rows.map((row) => [row.accountMainID, row.count, row.net, row.entryNumbers])).toEqual([
      ["insurance", 1, 1440, ["TXN-0021"]],
      ["rent-and-rates", 1, 1000, ["TXN-0017"]],
      ["other-direct-costs", 2, 57.5, ["TXN-0020", "TXN-0022"]],
    ]);
  });

  it("leaves a VAT-straddling line out of the totals and lists it in apart", () => {
    expect(smart.purchases.rows.flatMap((row) => row.entryNumbers)).not.toContain("TXN-0911");
    expect(report.apart.map((entry) => [entry.entryNumber, entry.reason])).toEqual([
      ["TXN-0911", "A VAT-straddling line: its return sits outside the year"],
    ]);
  });
});

describe("a project's staff time", () => {
  it("costs each employee's pay runs at gross pay plus employer's National Insurance", () => {
    expect(smart.staff.rows).toEqual([
      {
        employeeID: "EMP001",
        name: "Alice Johnson",
        payslips: 2,
        gross: 7000,
        employerNI: 765,
        employerPension: 0,
        total: 7765,
        entryNumbers: ["TXN-0074", "TXN-0131"],
      },
      {
        employeeID: "EMP002",
        name: "Bob Williams",
        payslips: 1,
        gross: 2200,
        employerNI: 187.5,
        employerPension: 0,
        total: 2387.5,
        entryNumbers: ["TXN-0075"],
      },
    ]);
    expect(smart.staff.total).toEqual({ gross: 9200, employerNI: 952.5, employerPension: 0, total: 10152.5 });
  });

  it("adds the employer's pension contribution a pay run carries", () => {
    const pension = lines.map((line) => (line.entryNumber === "TXN-0131" ? { ...line, "diya-gl:pensionEmployer": 105 } : line));
    const staff = projectCosts(book, pension).projects.find((project) => project.projectID === "SMART-1").staff;
    expect(staff.rows[0]).toMatchObject({ employeeID: "EMP001", employerPension: 105, total: 7870 });
    expect(staff.total).toEqual({ gross: 9200, employerNI: 952.5, employerPension: 105, total: 10257.5 });
  });

  it("costs a pay run at the gross pay it carries when its amount differs, as its postings do", () => {
    const netAmount = lines.map((line) => (line.entryNumber === "TXN-0075" ? { ...line, amount: 1834 } : line));
    const staff = projectCosts(book, netAmount).projects.find((project) => project.projectID === "SMART-1").staff;
    expect(staff.rows[1]).toMatchObject({ employeeID: "EMP002", gross: 2200, total: 2387.5 });
    expect(staff.total).toEqual({ gross: 9200, employerNI: 952.5, employerPension: 0, total: 10152.5 });
  });

  it("holds the other project's pay run apart", () => {
    expect(rnd.staff.rows.map((row) => [row.employeeID, row.total])).toEqual([["EMP001", 3882.5]]);
    expect(rnd.purchases.total).toEqual({ gross: 30, vat: 5, net: 25 });
  });
});

describe("a project's income and cost", () => {
  it("reports a tagged sale as income and adds purchases and staff for the cost", () => {
    expect(smart.income).toEqual({ count: 1, gross: 1200, vat: 200, net: 1000, entryNumbers: ["TXN-0016"] });
    expect(smart.cost).toBe(12650);
    expect(rnd.cost).toBe(3907.5);
    expect(report.total.cost).toBe(16557.5);
  });

  it("lists a tagged line of another journal without adding it to the cost", () => {
    const journal = lines.find((line) => line.sourceJournalID === "journal");
    const withJournal = setLineProject(book, lines, { entryNumber: journal.entryNumber, projectID: "RND-2" });
    const again = projectCosts(book, withJournal).projects.find((project) => project.projectID === "RND-2");
    expect(again.otherLines).toEqual([
      expect.objectContaining({
        entryNumber: journal.entryNumber,
        journal: "journal",
        accountMainID: journal.accountMainID,
        amount: journal.amount,
      }),
    ]);
    expect(again.cost).toBe(rnd.cost);
  });

  it("lists the lines dated outside the project's start and end days", () => {
    expect(smart.outsideDates.map((entry) => [entry.entryNumber, entry.postingDate])).toEqual([
      ["TXN-0016", "2025-04-01"],
      ["TXN-0017", "2025-04-01"],
      ["TXN-0020", "2025-04-01"],
      ["TXN-0021", "2025-04-01"],
      ["TXN-0022", "2025-04-01"],
    ]);
    expect(rnd.outsideDates).toEqual([]);
  });
});

describe("what no project carries", () => {
  it("is every other purchase and pay run, so tagged and untagged add up to the spend report", () => {
    const spend = spendByCategory(book, lines);
    const tagged = report.projects.reduce((sum, project) => sum + project.purchases.total.net, 0);
    expect(near(report.untagged.purchases.net + tagged, spend.total.net)).toBe(true);
    const raw = readFileSync(resolve(ROOT, "examples", "precision-code-ltd", "full", "lines.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map(JSON.parse);
    const payroll = raw.filter((line) => line.sourceJournalID === "payroll");
    const gross = payroll.reduce((sum, line) => sum + line.amount, 0);
    const taggedGross = report.projects.reduce((sum, project) => sum + project.staff.total.gross, 0);
    expect(near(report.untagged.staff.gross + taggedGross, gross)).toBe(true);
    expect(report.untagged.staff.count).toBe(payroll.length - 4);
  });
});

describe("a day range and one project", () => {
  it("counts only the lines dated inside the range", () => {
    const later = projectCosts(book, lines, { from: "2025-05-01" }).projects.find((project) => project.projectID === "SMART-1");
    expect(later.purchases.total).toEqual({ gross: 0, vat: 0, net: 0 });
    expect(later.staff.rows.map((row) => [row.employeeID, row.gross, row.entryNumbers])).toEqual([["EMP001", 3500, ["TXN-0131"]]]);
    expect(later.income.count).toBe(0);
  });

  it("answers for the one project asked for, and refuses one the register does not hold", () => {
    expect(projectCosts(book, lines, { projectID: "RND-2" }).projects.map((project) => project.projectID)).toEqual(["RND-2"]);
    expect(() => projectCosts(book, lines, { projectID: "NOPE" })).toThrow('no project has projectID "NOPE"');
  });

  it("answers an empty register with no projects", () => {
    expect(projectCosts(v5.book, v5.lines).projects).toEqual([]);
  });
});

describe("the project report through the ledger tool", () => {
  const call = async (args) => {
    const session = createSession();
    loadIntoSession(session, book, lines);
    return (await createMethods(session)["tools/call"]({ name: "ledger", arguments: args })).structuredContent;
  };
  const same = (value) => JSON.parse(JSON.stringify(value));

  it("is a view of the ledger tool with a projectID argument", () => {
    expect(TOOLS.ledger.inputSchema.properties.report.enum).toContain("project");
    expect(TOOLS.ledger.inputSchema.properties.projectID.type).toBe("string");
  });

  it("answers with the engine function's own figures", async () => {
    expect(await call({ report: "project" })).toEqual(same(projectCosts(book, lines)));
    expect(await call({ report: "project", projectID: "SMART-1", from: "2025-05-01", to: "2025-12-31" })).toEqual(
      same(ledgerReport(book, lines, null, { report: "project", projectID: "SMART-1", from: "2025-05-01", to: "2025-12-31" })),
    );
  });

  it("refuses a project the register does not hold", async () => {
    await expect(call({ report: "project", projectID: "NOPE" })).rejects.toThrow("NOPE");
  });
});
