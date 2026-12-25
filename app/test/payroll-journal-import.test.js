// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// payroll-journal-import.test.js — a payroll provider's journal or summary
// CSV read into proposed payroll lines: the columns found by a provider's
// preset or by the usual heading words, every row through the net pay check
// and the employee check before any line is added, the lines left out of
// every total until the person confirms them.

import { describe, it, expect } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { chartOfBook, longCodeOf } from "../lib/account-codes.js";
import { NEW_BOOK_CHARTS } from "../lib/diya-gl-new-book.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import {
  importPayrollJournal,
  parsePayrollJournal,
  payrollNetPayCheck,
  confirmPayrollLines,
  payrollJournalPreset,
  PAYROLL_JOURNAL_PRESETS,
  PAYROLL_JOURNAL_FIELD,
} from "../lib/payroll-journal-import.js";
import { createMethods } from "../lib/mcp/server.js";
import { createSession, loadIntoSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { book, lines } = loadDiyaGlData(resolve(ROOT, "examples", "brickwork-pro-payroll", "ltd"));
const tom = book.employees.find((employee) => employee.employeeID === "EMP002");

// A BrightPay journal for May: Mike Brown (a director) by works number, Tom
// Davies by name, with a totals row the import leaves out.
const BRIGHTPAY = [
  "Works Number,Employee Name,Pay Date,Gross Pay,PAYE,Employee NI,Employer NI,Student Loan,Employee Pension,Employer Pension,Net Pay,Tax Code,NI Category",
  "EMP001,Mike Brown,28/05/2025,1048.00,0.00,0.00,0.00,,,,1048.00,1257L,A",
  '"",Tom Davies,28/05/2025,"2,600.00",310.50,124.16,0.00,20.00,83.20,62.40,2062.14,1257L,A',
  ",Total,,3648.00,310.50,124.16,0.00,20.00,83.20,62.40,3110.14,,",
].join("\n");

const imported = () => importPayrollJournal(book, lines, { text: BRIGHTPAY }, { reference: "May 2025" });

describe("the payroll journal presets", () => {
  it("names each provider once, and gives every preset an employee, gross pay and net pay", () => {
    const ids = PAYROLL_JOURNAL_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["brightpay", "moneysoft", "sage", "xero", "quickbooks", "basic-paye-tools"]));
    for (const preset of PAYROLL_JOURNAL_PRESETS) {
      expect(preset.columns.grossPay.length).toBeGreaterThan(0);
      expect(preset.columns.netPay.length).toBeGreaterThan(0);
      expect(["employeeID", "employee", "niNumber"].some((role) => preset.columns[role]?.length > 0)).toBe(true);
    }
    expect(payrollJournalPreset("sage").name).toBe("Sage Payroll");
  });
});

describe("parsePayrollJournal", () => {
  it("finds a provider's columns by its preset and reads each employee's figures in pence, leaving the totals row out", () => {
    const journal = parsePayrollJournal(BRIGHTPAY);
    expect(journal.provider).toBe("brightpay");
    expect(journal.rows).toHaveLength(2);
    expect(journal.rows[1]).toMatchObject({
      row: 3,
      employee: "Tom Davies",
      payDate: "2025-05-28",
      taxCode: "1257L",
      niCategory: "A",
      figures: {
        grossPay: 260000,
        incomeTax: 31050,
        employeeNI: 12416,
        employerNI: 0,
        studentLoan: 2000,
        pensionEmployee: 8320,
        pensionEmployer: 6240,
        netPay: 206214,
      },
    });
  });

  it("reads a file no preset fits by the usual heading words, whatever its delimiter", () => {
    const text = [
      "Payroll summary;May 2025",
      "NINO;Gross;Income Tax;EE NI;ER NI;Take Home Pay",
      "AB 12 34 56 C;1500.00;100.00;40.00;45.00;1360.00",
    ].join("\n");
    const journal = parsePayrollJournal(text);
    expect(journal.provider).toBe("generic");
    expect(journal.rows).toEqual([
      {
        row: 3,
        niNumber: "AB 12 34 56 C",
        figures: { grossPay: 150000, incomeTax: 10000, employeeNI: 4000, employerNI: 4500, netPay: 136000 },
      },
    ]);
  });

  it("refuses a file with no heading row it can read, and a preset that does not exist", () => {
    expect(() => parsePayrollJournal("Name,Hours\nTom,40")).toThrow(/needs an employee, gross pay and net pay/);
    expect(() => parsePayrollJournal(BRIGHTPAY, { preset: "nobody" })).toThrow(/"nobody" is not a payroll journal preset/);
  });
});

describe("payrollNetPayCheck", () => {
  it("agrees when gross pay less every deduction the employee bears is the net pay, and names a row that differs", () => {
    expect(payrollNetPayCheck(parsePayrollJournal(BRIGHTPAY).rows).state).toBe("agrees");
    const wrong = BRIGHTPAY.replace("2062.14", "2082.14");
    const check = payrollNetPayCheck(parsePayrollJournal(wrong).rows);
    expect(check.state).toBe("differs");
    expect(check.rows[1]).toMatchObject({
      employee: "Tom Davies",
      expectedNetPay: 2062.14,
      netPay: 2082.14,
      difference: 20,
      agrees: false,
    });
    expect(check.message).toBe(
      "Row 3 (Tom Davies): gross pay £2,600.00 less deductions £537.86 is £2,062.14, but the file gives net pay of £2,082.14.",
    );
  });
});

describe("importPayrollJournal", () => {
  it("adds one proposed payroll line per row, for the register's employee, carrying the journal it came from", () => {
    const result = imported();
    expect(result.accepted).toBe(true);
    expect(result.provider).toBe("brightpay");
    expect(result.bookLines).toHaveLength(lines.length + 2);
    const [mike, davies] = result.proposedLines;
    expect(davies).toMatchObject({
      "sourceJournalID": "payroll",
      "postingDate": "2025-05-28",
      "accountMainID": "5101",
      "amount": 2600,
      "documentType": "payslip",
      "documentReference": "May 2025-EMP002",
      "detailComment": tom.name,
      "diya-gl:employeeID": "EMP002",
      "diya-gl:grossPay": 2600,
      "diya-gl:incomeTax": 310.5,
      "diya-gl:employeeNI": 124.16,
      "diya-gl:studentLoan": 20,
      "diya-gl:pensionEmployee": 83.2,
      "diya-gl:pensionEmployer": 62.4,
      "diya-gl:taxMonth": 2,
      "postingStatus": "proposed",
      [PAYROLL_JOURNAL_FIELD]: { provider: "brightpay", reference: "May 2025", row: 3 },
    });
    expect(davies["diya-gl:netPay"]).toBeCloseTo(2062.14, 9);
    expect(mike).toMatchObject({ "diya-gl:employeeID": "EMP001", "diya-gl:netPay": 1048 });
    expect(mike).not.toHaveProperty("diya-gl:studentLoan");
    expect(validateLines(result.bookLines, book)).toEqual(expect.objectContaining({ valid: true }));
  });

  it("sends a director's line to the directors' wages account when the chart declares one", () => {
    const withDirectors = {
      ...book,
      accounts: { ...book.accounts, purchases: { ...book.accounts.purchases, 5100: { accountMainDescription: "Directors Wages" } } },
    };
    const [mike, davies] = importPayrollJournal(withDirectors, lines, { text: BRIGHTPAY }, { reference: "May 2025" }).proposedLines;
    expect(mike.accountMainID).toBe("5100");
    expect(davies.accountMainID).toBe("5101");
  });

  it.each([
    ["Company", NEW_BOOK_CHARTS.ltd, { director: "directors-wages", employee: "casual-wages" }],
    ["SelfEmployed", NEW_BOOK_CHARTS.se, { director: "wages-and-salaries", employee: "wages-and-salaries" }],
    ["BasicSoleTrader", NEW_BOOK_CHARTS.bst, { director: "employee-costs", employee: "employee-costs" }],
    ["TaxiDriver", NEW_BOOK_CHARTS.taxi, { director: "employee-costs", employee: "employee-costs" }],
    ["BasicSoleTrader", NEW_BOOK_CHARTS.taxi, { director: "employee-costs", employee: "employee-costs" }],
  ])("posts wages to the wage account of the chart a %s book is on", (product, accounts, longCodes) => {
    const onChart = { ...book, entityInformation: { ...book.entityInformation, "diya-gl:product": product }, accounts };
    const [mike, davies] = importPayrollJournal(onChart, [], { text: BRIGHTPAY }, { reference: "May 2025" }).proposedLines;
    const longCode = (line) => longCodeOf(chartOfBook(onChart), line.accountMainID);
    expect({ director: longCode(mike), employee: longCode(davies) }).toEqual(longCodes);
  });

  it("refuses a book whose chart declares no wage account, and takes the one the import names", () => {
    const { 5500: _employeeCosts, ...purchases } = NEW_BOOK_CHARTS.taxi.purchases;
    const taxi = {
      ...book,
      entityInformation: { ...book.entityInformation, "diya-gl:product": "TaxiDriver" },
      accounts: { ...NEW_BOOK_CHARTS.taxi, purchases },
    };
    expect(() => importPayrollJournal(taxi, [], { text: BRIGHTPAY }, { reference: "May 2025" })).toThrow(/declares no wage account/);
    const named = importPayrollJournal(taxi, [], { text: BRIGHTPAY }, { reference: "May 2025", accountMainID: "6200" });
    expect(named.proposedLines.map((line) => line.accountMainID)).toEqual(["6200", "6200"]);
  });

  it("adds nothing when a row fails the net pay check or names no employee, and says which rows", () => {
    const wrong = importPayrollJournal(book, lines, { text: BRIGHTPAY.replace("2062.14", "2082.14") }, { reference: "May 2025" });
    expect(wrong.accepted).toBe(false);
    expect(wrong.proposedLines).toEqual([]);
    expect(wrong.refusal).toMatch(/^No lines were added\. Row 3 \(Tom Davies\): gross pay/);
    expect(wrong).not.toHaveProperty("bookLines");

    const stranger = importPayrollJournal(book, lines, { text: BRIGHTPAY.replace("Tom Davies", "Ann Other") }, { reference: "May 2025" });
    expect(stranger.accepted).toBe(false);
    expect(stranger.unmatched).toEqual([{ row: 3, employee: "Ann Other" }]);
    expect(stranger.refusal).toContain("Row 3 (Ann Other) names no employee in the book's register.");
  });

  it("takes the pay date from the import for a file whose rows give none, and refuses without one", () => {
    // Several presets accept these headings, so the provider is recorded as generic.
    const undated = "Employee,Gross Pay,PAYE,Employee NI,Employer NI,Net Pay\nTom Davies,2600.00,310.50,124.16,0.00,2165.34";
    const refused = importPayrollJournal(book, lines, { text: undated, fileName: "june.csv" });
    expect(refused.accepted).toBe(false);
    expect(refused.refusal).toContain("Row 2 has no pay date; give the import a payDate.");
    const dated = importPayrollJournal(book, lines, { text: undated, fileName: "june.csv" }, { payDate: "2025-06-27" });
    expect(dated.accepted).toBe(true);
    expect(dated.proposedLines[0]).toMatchObject({
      "postingDate": "2025-06-27",
      "diya-gl:taxMonth": 3,
      [PAYROLL_JOURNAL_FIELD]: { provider: "generic", reference: "june.csv", row: 2 },
    });
  });

  it("refuses a journal with no reference and a wage account the chart does not declare", () => {
    expect(() => importPayrollJournal(book, lines, { text: BRIGHTPAY })).toThrow(/expects the journal's reference/);
    expect(() => importPayrollJournal(book, lines, { text: BRIGHTPAY }, { reference: "May", accountMainID: "9999" })).toThrow(
      /accountMainID declared in the book's own chart/,
    );
  });
});

describe("confirmPayrollLines", () => {
  const { bookLines, proposedLines } = imported();

  it("posts every proposed line of one journal by its reference", () => {
    const after = confirmPayrollLines(book, bookLines, { reference: "May 2025" });
    const posted = after.filter((line) => line[PAYROLL_JOURNAL_FIELD]);
    expect(posted.map((line) => line.postingStatus)).toEqual(["posted", "posted"]);
    expect(after).toHaveLength(bookLines.length);
  });

  it("posts the lines named by entryNumber and leaves the rest proposed", () => {
    const after = confirmPayrollLines(book, bookLines, { entryNumbers: [proposedLines[1].entryNumber] });
    expect(after.filter((line) => line[PAYROLL_JOURNAL_FIELD]).map((line) => line.postingStatus)).toEqual(["proposed", "posted"]);
  });

  it("refuses a line not read from a journal, one already posted, an unknown journal, and both ways at once", () => {
    const other = lines.find((line) => line.sourceJournalID === "payroll").entryNumber;
    expect(() => confirmPayrollLines(book, bookLines, { entryNumbers: [other] })).toThrow(/it was not read from a payroll journal/);
    const posted = confirmPayrollLines(book, bookLines, { reference: "May 2025" });
    expect(() => confirmPayrollLines(book, posted, { entryNumbers: [proposedLines[0].entryNumber] })).toThrow(
      /it is posted, not waiting to be confirmed/,
    );
    expect(() => confirmPayrollLines(book, bookLines, { reference: "June 2025" })).toThrow(/No proposed payroll line/);
    expect(() => confirmPayrollLines(book, bookLines, { reference: "May 2025", entryNumbers: [] })).toThrow(/not both/);
  });
});

describe("the MCP server over an imported payroll journal", () => {
  it("moves no figure while the lines are proposed, and the payroll figures once they are confirmed", async () => {
    const { bookLines } = imported();
    const session = createSession();
    loadIntoSession(session, book, bookLines);
    const methods = createMethods(session);
    const report = async () => (await methods["tools/call"]({ name: "report", arguments: {} })).structuredContent;
    const before = await report();
    const proposedOnly = createSession();
    loadIntoSession(proposedOnly, book, lines);
    const without = (await createMethods(proposedOnly)["tools/call"]({ name: "report", arguments: {} })).structuredContent;
    expect(before.report).toEqual(without.report);

    const confirmed = (
      await methods["tools/call"]({
        name: "edit_lines",
        arguments: { edits: [{ edit: "confirmPayrollLines", params: { reference: "May 2025" } }], author: "Ada Mason" },
      })
    ).structuredContent;
    // Tom Davies' gross pay of 2,600.00 and the employer's pension of 62.40 reach the employees'
    // wages, and Mike Brown's 1,048.00 the directors' wages, as he is a director; the tax, employee
    // NI and student loan, 310.50, 124.16 and 20.00, reach the PAYE owed.
    const delta = (key) => confirmed.movedFigures.find((figure) => figure.key === key)?.delta;
    expect(delta("cell/Financialaccounts.xlsx!MnthP&L!B18")).toBeCloseTo(2662.4, 6);
    expect(delta("cell/Financialaccounts.xlsx!MnthP&L!B19")).toBeCloseTo(1048, 6);
    expect(delta("cell/Financialaccounts.xlsx!PubBalSht!E18")).toBeCloseTo(454.66, 6);
    expect(confirmed.book["diya-gl:history"].at(-1)).toMatchObject({ op: "confirmPayrollLines", by: "Ada Mason" });
  });
});
