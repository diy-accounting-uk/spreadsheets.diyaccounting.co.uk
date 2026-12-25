// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// statement-import.test.js — a bank statement read into proposed bank lines
// from each format (CSV with bank presets, OFX, QIF, camt.053, MT940, PDF
// text items, scanned words), with the balance check and the overlap check.
// Precision Code Ltd's book already holds three of the March 2026 current
// account lines (TXN-0708 to TXN-0710) and WidgetWorks' invoice TXN-0693 of
// £1,440.00 is open.

import { describe, it, expect, beforeAll } from "vitest";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV5 } from "../lib/diya-gl-v5.js";
import { validateLines } from "../lib/diya-gl-schema.js";
import { MATCH_RULES_FIELD } from "../lib/diya-gl-match.js";
import { recordFiling } from "../lib/diya-gl-filings.js";
import {
  BANK_STATEMENT_PRESETS,
  detectStatementFormat,
  importStatement,
  ocrTextItems,
  parseStatementAmount,
  parseStatementDate,
  parseStatementText,
  pdfTextItems,
  statementBalanceCheck,
  statementOverlap,
} from "../lib/statement-import.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const migrated = migrateToV5(example.book, example.lines);
const book = {
  ...migrated.book,
  [MATCH_RULES_FIELD]: [{ ruleID: "R1", contains: "SHELL", direction: "out", costKind: "Travel and fuel" }],
};
const { lines } = migrated;
const ACCOUNT = "current-account";
const run = (input, options = {}) => importStatement(book, lines, input, { bankAccountID: ACCOUNT, ...options });

// The current account from 27 March 2026: £20,000.00, then WidgetWorks pays,
// fuel, and the three lines the book already holds.
const LLOYDS_CSV = [
  "Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance",
  "31/03/2026,FPO,'30-00-00,12345678,Dividend,6000.00,,14952.60",
  "31/03/2026,FPO,'30-00-00,12345678,Smith & Co,300.00,,20952.60",
  "31/03/2026,DD,'30-00-00,12345678,Directors loan interest,125.00,,21252.60",
  "29/03/2026,DEB,'30-00-00,12345678,SHELL WATFORD,62.40,,21377.60",
  "28/03/2026,FPI,'30-00-00,12345678,WIDGETWORKS LTD,,1440.00,21440.00",
].join("\r\n");

describe("reading a statement's dates and amounts", () => {
  it.each([
    ["2026-03-28", "2026-03-28"],
    ["20260328120000.000[0:GMT]", "2026-03-28"],
    ["28/03/2026", "2026-03-28"],
    ["28-03-26", "2026-03-28"],
    ["28.03.2026", "2026-03-28"],
    ["28 Mar 2026", "2026-03-28"],
    ["28-Mar-26", "2026-03-28"],
    ["28Mar2026", "2026-03-28"],
    ["28 March 2026", "2026-03-28"],
    ["2026-03-28 10:15:00", "2026-03-28"],
    ["28/03/2026 10:15", "2026-03-28"],
  ])("reads %s as %s", (text, iso) => {
    expect(parseStatementDate(text)).toBe(iso);
  });

  it("reads a numeric date day first, month first when told, and a day above 12 either way", () => {
    expect(parseStatementDate("03/04/2026")).toBe("2026-04-03");
    expect(parseStatementDate("03/04/2026", { dateOrder: "mdy" })).toBe("2026-03-04");
    expect(parseStatementDate("04/28/2026")).toBe("2026-04-28");
  });

  it("refuses a day that does not exist and gives a yearless date its default year", () => {
    expect(parseStatementDate("31/02/2026")).toBeNull();
    expect(parseStatementDate("28 Mar")).toBeNull();
    expect(parseStatementDate("28 Mar", { defaultYear: 2026 })).toBe("2026-03-28");
  });

  it.each([
    ["£1,234.56", 123456],
    ["-12.00", -1200],
    ["(12.00)", -1200],
    ["12.00-", -1200],
    ["12.00 CR", 1200],
    ["12.00 DR", -1200],
    ["7", 700],
    ["−62.40", -6240],
  ])("reads %s as %i pence", (text, pence) => {
    expect(parseStatementAmount(text)).toBe(pence);
  });

  it("reads a comma decimal and refuses text", () => {
    expect(parseStatementAmount("1.500,25", { commaDecimal: true })).toBe(150025);
    expect(parseStatementAmount("Tesco")).toBeNull();
  });
});

describe("telling a statement's format", () => {
  it.each([
    ["OFXHEADER:100\n<OFX>", "ofx"],
    ["!Type:Bank\nD28/03/2026", "qif"],
    ['<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt>', "camt053"],
    [":20:STMT\n:25:12345678\n:60F:C260327GBP20000,00", "mt940"],
    ["Date,Description,Amount\n28/03/2026,Tesco,-5.00", "csv"],
  ])("tells %j is %s", (text, format) => {
    expect(detectStatementFormat(text)).toBe(format);
  });

  it("falls back on the file name", () => {
    expect(detectStatementFormat("no markers here", { fileName: "march.qfx" })).toBe("ofx");
  });
});

describe("a bank's CSV export, through its preset", () => {
  let result;
  beforeAll(() => {
    result = run({ text: LLOYDS_CSV, fileName: "statement.csv" });
  });

  it("finds the bank's preset from the header row", () => {
    expect(result.format).toBe("csv");
    expect(result.preset).toBe("lloyds");
  });

  it("turns a newest-first export round and agrees the balances", () => {
    expect(result.statement.rows.map((row) => row.date)).toEqual(["2026-03-28", "2026-03-29", "2026-03-31", "2026-03-31", "2026-03-31"]);
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 14952.6, linesTotal: -5047.4 });
    expect(result.balanceCheck.message).toBe("They agree: £14,952.60.");
    expect(result.accepted).toBe(true);
  });

  it("leaves out the three lines the book already holds", () => {
    expect(result.overlap.alreadyInBook.map((one) => one.entryNumber)).toEqual(["TXN-0708", "TXN-0709", "TXN-0710"]);
    expect(result.overlap.newRows).toEqual([0, 1]);
  });

  it("adds the two new rows as proposed bank lines after the book's last entry number", () => {
    expect(
      result.lines.map((line) => [line.entryNumber, line.postingDate, line.debitCreditCode, line.amount, line["diya-gl:bankCode"]]),
    ).toEqual([
      ["TXN-0920", "2026-03-28", "D", 1440, "DR"],
      ["TXN-0921", "2026-03-29", "C", 62.4, "CR"],
    ]);
    for (const line of result.lines)
      expect(line).toMatchObject({ "postingStatus": "proposed", "diya-gl:bankAccountID": ACCOUNT, "accountMainID": ACCOUNT });
  });

  it("adds the lines through addBankLine, which refuses a statement dated in a period a filing has locked", () => {
    const filed = recordFiling(book, lines, {
      kind: "accounts",
      periodStart: "2025-04-01",
      periodEnd: "2026-03-31",
      filedDate: "2026-06-30",
      reference: "ACC-2026",
    });
    expect(() => importStatement(filed, lines, { text: LLOYDS_CSV }, { bankAccountID: ACCOUNT })).toThrow(
      /^addBankLine refuses TXN-0920: 2026-03-28 is in a period locked by /,
    );
  });

  it("gives lines the schema accepts", () => {
    expect(validateLines([...lines, ...result.lines], book).errors).toEqual([]);
  });

  it("suggests WidgetWorks' open invoice for its receipt, and the fuel rule for the fuel", () => {
    expect(result.lines[0]["diya-gl:settlesEntry"]).toMatchObject({
      state: "suggested",
      entries: [{ entryNumber: "TXN-0693", amount: 1440 }],
    });
    expect(result.lines[0]["diya-gl:settlesEntry"].reasons[0]).toContain("£1,440.00");
    expect(result.ruleSuggestions).toEqual([
      { entryNumber: "TXN-0921", rules: [expect.objectContaining({ ruleID: "R1", costKind: "Travel and fuel" })] },
    ]);
  });

  it("gives the closing balance for the book's statement balances", () => {
    expect(result.statementBalance).toEqual({ date: "2026-03-31", balance: 14952.6 });
  });

  it("adds nothing when a running balance does not follow from the line before it", () => {
    const broken = run({ text: LLOYDS_CSV.replace("21377.60", "21377.70") });
    expect(broken.balanceCheck.state).toBe("differs");
    expect(broken.balanceCheck.runningBreaks[0]).toMatchObject({ date: "2026-03-29", expected: 21377.6, shown: 21377.7 });
    expect(broken.accepted).toBe(false);
    expect(broken.lines).toEqual([]);
    expect(broken.proposedLines).toHaveLength(2);
    expect(broken.refusal).toMatch(/^No lines were added\. The running balance on 2026-03-29 shows £21,377\.70/);
  });

  it("reads a bank with no preset by its header words, past the account details above them", () => {
    const text = [
      "Account,Business current account",
      "Sort code,30-00-00",
      "",
      "Date,Details,Money in,Money out,Balance",
      "28/03/2026,WIDGETWORKS LTD,1440.00,,21440.00",
      "29/03/2026,SHELL WATFORD,,62.40,21377.60",
    ].join("\n");
    const generic = run({ text });
    expect(generic.preset).toBeUndefined();
    expect(generic.balanceCheck.state).toBe("agrees");
    expect(generic.lines.map((line) => line.detailComment)).toEqual(["WIDGETWORKS LTD", "SHELL WATFORD"]);
  });

  it("reads Nationwide's export with pound signs and month names", () => {
    const text = [
      '"Account Name:","FlexDirect ****12345"',
      '"Account Balance:","£21,377.60"',
      '"Date","Transaction type","Description","Paid out","Paid in","Balance"',
      '"28 Mar 2026","Bank credit","WIDGETWORKS LTD","","£1,440.00","£21,440.00"',
      '"29 Mar 2026","Visa purchase","SHELL WATFORD","£62.40","","£21,377.60"',
    ].join("\n");
    const nationwide = run({ text });
    expect(nationwide.preset).toBe("nationwide");
    expect(nationwide.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000 });
    expect(nationwide.lines[1]).toMatchObject({ amount: 62.4, debitCreditCode: "C", lineItemComment: "Visa purchase" });
  });

  it("adds a fee Revolut takes beside the amount as its own line, in either order of export", () => {
    const header = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
    const rows = [
      "TOPUP,Current,2026-03-28 09:00:00,2026-03-28 09:00:05,WIDGETWORKS LTD,1440.00,0.00,GBP,COMPLETED,21440.00",
      "TRANSFER,Current,2026-03-29 10:00:00,2026-03-29 10:00:01,To EUR account,-62.40,0.50,GBP,COMPLETED,21377.10",
      "CARD_PAYMENT,Current,2026-03-30 10:00:00,,Pending card payment,-9.99,0.00,GBP,PENDING,",
    ];
    for (const ordered of [rows, [...rows].reverse()]) {
      const result = run({ text: [header, ...ordered].join("\n") });
      expect(result.preset).toBe("revolut");
      expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 21377.1 });
      expect(result.lines.map((line) => [line.debitCreditCode, line.amount, line.detailComment])).toEqual([
        ["D", 1440, "WIDGETWORKS LTD"],
        ["C", 62.4, "To EUR account"],
        ["C", 0.5, "Fee: To EUR account"],
      ]);
    }
  });

  it("takes Wise's Amount as the whole movement, its Total fees already inside it", () => {
    const text = [
      '"TransferWise ID","Date","Amount","Currency","Description","Payment Reference","Running Balance","Exchange From","Exchange To","Exchange Rate","Payer Name","Payee Name","Payee Account Number","Merchant","Card Last Four Digits","Card Holder Full Name","Attachment","Note","Total fees"',
      '"TRANSFER-1001","28-03-2026","1440.00","GBP","Received money from WIDGETWORKS LTD","INV-1190","21440.00","","","","WIDGETWORKS LTD","","","","","","","","0.00"',
      '"CARD-2002","29-03-2026","-63.10","GBP","Card transaction of 62.40 GBP issued by Shell Watford","","21376.90","","","","","","","SHELL WATFORD","1234","A Smith","","","0.70"',
    ].join("\n");
    const result = run({ text });
    expect(result.preset).toBe("wise");
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 21376.9 });
    expect(result.lines.map((line) => [line.postingDate, line.debitCreditCode, line.amount, line.documentReference])).toEqual([
      ["2026-03-28", "D", 1440, "TRANSFER-1001"],
      ["2026-03-29", "C", 63.1, "CARD-2002"],
    ]);
  });

  it("adds no line for a row that moves no money, and takes its balance as the opening one", () => {
    const text = [
      '"Date","Transaction type","Description","Paid out","Paid in","Balance"',
      '"27 Mar 2026","Balance brought forward","","","","£20,000.00"',
      '"28 Mar 2026","Bank credit","WIDGETWORKS LTD","","£1,440.00","£21,440.00"',
      '"29 Mar 2026","Visa purchase","SHELL WATFORD","£62.40","","£21,377.60"',
    ].join("\n");
    const result = run({ text });
    expect(result.statement.rows.map((row) => row.description)).toEqual(["WIDGETWORKS LTD", "SHELL WATFORD"]);
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 21377.6 });
    expect(result.lines.map((line) => line.amount)).toEqual([1440, 62.4]);
  });

  it("names every preset by a unique id with a bank's name", () => {
    const ids = BANK_STATEMENT_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const preset of BANK_STATEMENT_PRESETS) expect(preset.name).toMatch(/\w/);
  });

  it("refuses a preset id it does not know", () => {
    expect(() => run({ text: LLOYDS_CSV }, { preset: "nobank" })).toThrow(/No bank preset has the id "nobank"/);
  });
});

const OFX = `OFXHEADER:100
DATA:OFXSGML
VERSION:102

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>GBP
<BANKACCTFROM><BANKID>300000<ACCTID>12345678<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260328
<DTEND>20260329
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260328
<TRNAMT>1440.00
<FITID>FIT-0001
<NAME>WIDGETWORKS LTD
<MEMO>INV-1190
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260329
<TRNAMT>-62.40
<FITID>FIT-0002
<NAME>SHELL WATFORD
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>21377.60<DTASOF>20260329</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

describe("an OFX download", () => {
  it("reads the lines, the account and the ledger balance", () => {
    const result = run({ text: OFX }, { openingBalance: 20000 });
    expect(result.format).toBe("ofx");
    expect(result.statement).toMatchObject({ accountIdentifier: "12345678", currency: "GBP", from: "2026-03-28", to: "2026-03-29" });
    expect(result.statement.rows).toEqual([
      { date: "2026-03-28", amount: 1440, description: "WIDGETWORKS LTD", memo: "INV-1190", type: "CREDIT", reference: "FIT-0001" },
      { date: "2026-03-29", amount: -62.4, description: "SHELL WATFORD", type: "DEBIT", reference: "FIT-0002" },
    ]);
    expect(result.lines.map((line) => line.documentReference)).toEqual(["FIT-0001", "FIT-0002"]);
  });

  it("adds nothing until it has an opening balance the download did not produce", () => {
    const result = run({ text: OFX });
    expect(result.balanceCheck.state).toBe("unknown");
    expect(result.refusal).toBe(
      "No lines were added. The statement does not give its opening balance. Enter it from the statement to check the lines before they are added.",
    );
  });

  it("takes the opening balance from the book's statement balance before the first day", () => {
    const withBalance = { ...book, "diya-gl:statementBalances": { [ACCOUNT]: [{ date: "2026-03-27", balance: 20000 }] } };
    const result = importStatement(withBalance, lines, { text: OFX }, { bankAccountID: ACCOUNT });
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingSource: "book statement balance of 2026-03-27" });
  });

  it("asks about a line with the bank's reference a day from its own, and adds nothing until the person answers", () => {
    const held = [...lines, { ...result0(), documentReference: "FIT-0002", postingDate: "2026-03-30" }];
    const ask = (possiblyInBook) =>
      importStatement(book, held, { text: OFX }, { bankAccountID: ACCOUNT, openingBalance: 20000, possiblyInBook });
    const asked = ask();
    expect(asked.questions).toEqual([
      {
        name: "possiblyInBook",
        row: 1,
        entryNumber: "TXN-9001",
        reason: expect.stringMatching(/^The book's TXN-9001, .* on 2026-03-29\.$/),
      },
    ]);
    expect(asked).toMatchObject({ accepted: false, lines: [], overlap: { alreadyInBook: [], newRows: [0] } });
    expect(asked.refusal).toBe(
      "No lines were added. 1 line of the statement may be in the book already. Say for each whether it is new or held.",
    );

    const asHeld = ask({ 1: "held" });
    expect(asHeld).toMatchObject({ accepted: true, questions: [], overlap: { newRows: [0] } });
    expect(asHeld.overlap.alreadyInBook.map((one) => one.row)).toEqual([1]);
    expect(asHeld.lines).toHaveLength(1);

    const asNew = ask({ 1: "new" });
    expect(asNew).toMatchObject({ accepted: true, questions: [], overlap: { alreadyInBook: [], newRows: [0, 1] } });
    expect(asNew.lines).toHaveLength(2);
    expect(() => ask({ 1: "maybe" })).toThrow('possiblyInBook answers "new" or "held" for row 1, got "maybe"');
  });

  it("adds each month's payment of a standing order, which the bank gives one reference", () => {
    const rent = (day) => `<STMTTRN><DTPOSTED>${day}<TRNAMT>-500.00<FITID>SO-77<NAME>RENT MILL LANE</STMTTRN>`;
    const text = `OFXHEADER:100\n<OFX><BANKTRANLIST>${rent("20260203")}${rent("20260303")}</BANKTRANLIST></OFX>`;
    const first = {
      ...result0(),
      amount: 500,
      documentReference: "SO-77",
      detailComment: "RENT MILL LANE",
      postingDate: "2026-01-03",
    };
    const result = importStatement(
      book,
      [...lines, first],
      { text },
      { bankAccountID: ACCOUNT, openingBalance: 5000, closingBalance: 4000 },
    );
    expect(result.overlap).toEqual({ alreadyInBook: [], possiblyInBook: [], newRows: [0, 1] });
    expect(result.lines.map((line) => line.postingDate)).toEqual(["2026-02-03", "2026-03-03"]);
  });
});

function result0() {
  return {
    "entryNumber": "TXN-9001",
    "sourceJournalID": "bank",
    "accountMainID": ACCOUNT,
    "debitCreditCode": "C",
    "amount": 62.4,
    "documentType": "bank-statement",
    "taxCode": "OS",
    "taxRate": 0,
    "diya-gl:bankCode": "CR",
    "diya-gl:bankAccountID": ACCOUNT,
  };
}

describe("a QIF file", () => {
  const QIF = [
    "!Type:Bank",
    "D28/03/2026",
    "T1,440.00",
    "PWIDGETWORKS LTD",
    "^",
    "D29/03/2026",
    "T-62.40",
    "PSHELL WATFORD",
    "MPump 4",
    "^",
  ].join("\n");

  it("reads day first and checks against the balances the person enters", () => {
    const result = run({ text: QIF }, { openingBalance: 20000, closingBalance: 21377.6 });
    expect(result.format).toBe("qif");
    expect(result.balanceCheck.state).toBe("agrees");
    expect(result.lines[1]).toMatchObject({ postingDate: "2026-03-29", detailComment: "SHELL WATFORD", lineItemComment: "Pump 4" });
  });

  it("says how far apart a wrong closing balance is", () => {
    const result = run({ text: QIF }, { openingBalance: 20000, closingBalance: 21377 });
    expect(result.balanceCheck).toMatchObject({ state: "differs", difference: -0.6 });
    expect(result.balanceCheck.message).toBe(
      "The opening balance £20,000.00 and the lines (£1,377.60) come to £21,377.60, but the closing balance is £21,377.00: £0.60 apart.",
    );
  });
});

describe("a camt.053 statement", () => {
  const CAMT = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<Id>STMT-2026-03</Id>
<Acct><Id><IBAN>GB29NWBK60161331926819</IBAN></Id></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="GBP">20000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-03-27</Dt></Dt></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="GBP">21377.60</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-03-29</Dt></Dt></Bal>
<Ntry><Amt Ccy="GBP">1440.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-03-28</Dt></BookgDt><AcctSvcrRef>CAMT-1</AcctSvcrRef>
<NtryDtls><TxDtls><RltdPties><Dbtr><Nm>WIDGETWORKS LTD</Nm></Dbtr></RltdPties><RmtInf><Ustrd>INV-1190</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="GBP">62.40</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-03-29</Dt></BookgDt><AcctSvcrRef>CAMT-2</AcctSvcrRef>
<NtryDtls><TxDtls><RltdPties><Cdtr><Nm>SHELL WATFORD</Nm></Cdtr></RltdPties></TxDtls></NtryDtls></Ntry>
</Stmt></BkToCstmrStmt></Document>`;

  it("reads a name with a tag split by another as text that holds no tag", () => {
    const result = run({ text: CAMT.replace("<Nm>SHELL WATFORD</Nm>", "<Nm>SHELL <scr<script>ipt>alert(1)</script> WATFORD</Nm>") });
    const name = result.lines.find((line) => line.documentReference === "CAMT-2").detailComment;
    expect(name).not.toMatch(/[<>]/);
    expect(name).toBe("SHELL alert(1) WATFORD");
  });

  it("checks the booked opening and closing balances against the entries", () => {
    const result = run({ text: CAMT });
    expect(result.format).toBe("camt053");
    expect(result.statement).toMatchObject({ accountIdentifier: "GB29NWBK60161331926819", currency: "GBP" });
    expect(result.balanceCheck).toMatchObject({
      state: "agrees",
      openingBalance: 20000,
      closingBalance: 21377.6,
      openingSource: "statement",
    });
    expect(result.lines.map((line) => [line.debitCreditCode, line.amount, line.detailComment, line.documentReference])).toEqual([
      ["D", 1440, "WIDGETWORKS LTD", "CAMT-1"],
      ["C", 62.4, "SHELL WATFORD", "CAMT-2"],
    ]);
  });

  it("dates the statement balance by the closing balance's own day, a Dt or a DtTm", () => {
    const later = CAMT.replace("<Dt><Dt>2026-03-29</Dt></Dt>", "<Dt><Dt>2026-03-31</Dt></Dt>");
    expect(run({ text: later }).statementBalance).toEqual({ date: "2026-03-31", balance: 21377.6 });
    expect(run({ text: later }).statement.to).toBe("2026-03-31");
    const timed = CAMT.replace("<Dt><Dt>2026-03-29</Dt></Dt>", "<Dt><DtTm>2026-03-31T23:59:59</DtTm></Dt>");
    expect(run({ text: timed }).statementBalance).toEqual({ date: "2026-03-31", balance: 21377.6 });
  });

  it("finds a closing balance that does not follow", () => {
    const result = run({ text: CAMT.replace("21377.60", "21477.60") });
    expect(result.balanceCheck).toMatchObject({ state: "differs", difference: 100 });
    expect(result.lines).toEqual([]);
  });
});

describe("an MT940 statement", () => {
  const MT940 = [
    ":20:STMT2603",
    ":25:300000/12345678",
    ":28C:00042/001",
    ":60F:C260327GBP20000,00",
    ":61:2603280328C1440,00NTRFNONREF//MT-1",
    ":86:WIDGETWORKS LTD INV-1190",
    ":61:2603290329D62,40NMSCNONREF//MT-2",
    ":86:SHELL WATFORD",
    ":62F:C260329GBP21377,60",
    "-",
  ].join("\r\n");

  it("checks :60F: plus the :61: entries against :62F:", () => {
    const result = run({ text: MT940 });
    expect(result.format).toBe("mt940");
    expect(result.statement.accountIdentifier).toBe("300000/12345678");
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 21377.6 });
    expect(
      result.lines.map((line) => [line.postingDate, line.debitCreditCode, line.amount, line.detailComment, line.documentReference]),
    ).toEqual([
      ["2026-03-28", "D", 1440, "WIDGETWORKS LTD INV-1190", "MT-1"],
      ["2026-03-29", "C", 62.4, "SHELL WATFORD", "MT-2"],
    ]);
  });

  it("reads NONREF with no bank reference as no reference, so an earlier NONREF line does not hide the row", () => {
    const text = MT940.replace("NONREF//MT-2", "NONREF//");
    expect(run({ text }).statement.rows[1].reference).toBeUndefined();
    const earlier = { ...result0(), entryNumber: "TXN-9002", amount: 99, documentReference: "NONREF", postingDate: "2026-02-05" };
    const result = importStatement(book, [...lines, earlier], { text }, { bankAccountID: ACCOUNT });
    expect(result.overlap.alreadyInBook).toEqual([]);
    expect(result.lines.map((line) => [line.amount, line.detailComment])).toEqual([
      [1440, "WIDGETWORKS LTD INV-1190"],
      [62.4, "SHELL WATFORD"],
    ]);
  });
});

// A statement page as pdf.js lays it out: one item per printed run, y from
// the top. Dates print without the year; the period line carries it.
const item = (str, x, y) => ({ str, x, y, width: str.length * 5 });
const PDF_PAGES = [
  [
    item("Your statement 27 March 2026 to 31 March 2026", 40, 60),
    item("Date", 40, 100),
    item("Description", 100, 100),
    item("Paid out", 300, 100),
    item("Paid in", 380, 100),
    item("Balance", 460, 100),
    item("27 Mar", 40, 120),
    item("BROUGHT FORWARD", 100, 120),
    item("20,000.00", 455, 120),
    item("28 Mar", 40, 140),
    item("WIDGETWORKS LTD", 100, 140),
    item("1,440.00", 380, 140),
    item("21,440.00", 455, 140),
    item("INV-1190", 100, 152),
    item("29 Mar", 40, 172),
    item("SHELL WATFORD", 100, 172),
    item("62.40", 315, 172),
    item("21,377.60", 455, 172),
    item("CARRIED FORWARD", 100, 190),
    item("21,377.60", 455, 190),
  ],
  [
    item("Date", 40, 100),
    item("Description", 100, 100),
    item("Paid out", 300, 100),
    item("Paid in", 380, 100),
    item("Balance", 460, 100),
    item("BROUGHT FORWARD", 100, 120),
    item("21,377.60", 455, 120),
    item("31 Mar", 40, 140),
    item("MONTHLY FEE", 100, 140),
    item("5.00", 320, 140),
    item("21,372.60", 455, 140),
    item("CARRIED FORWARD", 100, 160),
    item("21,372.60", 455, 160),
  ],
];

describe("a PDF statement's text", () => {
  it("reads the rows under the money columns, with the year from the period line", () => {
    const statement = parseStatementText(PDF_PAGES, { preset: "natwest" });
    expect(statement.rows).toEqual([
      { date: "2026-03-28", amount: 144000, description: "WIDGETWORKS LTD INV-1190", balance: 2144000 },
      { date: "2026-03-29", amount: -6240, description: "SHELL WATFORD", balance: 2137760 },
      { date: "2026-03-31", amount: -500, description: "MONTHLY FEE", balance: 2137260 },
    ]);
    expect(statement).toMatchObject({ openingBalance: 2000000, closingBalance: 2137260, openingSource: "statement" });
  });

  it("imports the lines once the brought forward and the last carried forward agree", () => {
    const result = run({ pages: PDF_PAGES });
    expect(result.format).toBe("pdf");
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 20000, closingBalance: 21372.6 });
    expect(result.lines.map((line) => line.amount)).toEqual([1440, 62.4, 5]);
  });

  it("takes a December line into the year before a January period end", () => {
    const pages = [
      [
        item("Statement 1 December 2025 to 5 January 2026", 40, 60),
        item("Date", 40, 100),
        item("Description", 100, 100),
        item("Paid out", 300, 100),
        item("Paid in", 380, 100),
        item("Balance", 460, 100),
        item("01 Dec", 40, 120),
        item("BROUGHT FORWARD", 100, 120),
        item("100.00", 470, 120),
        item("30 Dec", 40, 140),
        item("CAFE", 100, 140),
        item("4.00", 320, 140),
        item("96.00", 475, 140),
        item("05 Jan", 40, 160),
        item("REFUND", 100, 160),
        item("4.00", 395, 160),
        item("100.00", 470, 160),
      ],
    ];
    expect(parseStatementText(pages).rows.map((row) => row.date)).toEqual(["2025-12-30", "2026-01-05"]);
  });

  it("refuses pages with no money columns", () => {
    expect(() => parseStatementText([[item("Hello", 40, 40)]])).toThrow(/No statement lines were found/);
  });

  it("reads pdf.js's text content with y measured from the top of the page", async () => {
    const pdfjs = {
      getDocument: ({ data }) => ({
        promise: Promise.resolve({
          numPages: 1,
          getPage: async () => ({
            getViewport: () => ({ height: 800 }),
            getTextContent: async () => ({
              items: [
                { str: "Balance", transform: [1, 0, 0, 1, 460, 700], width: 35 },
                { str: " ", transform: [1, 0, 0, 1, 500, 700], width: 3 },
              ],
            }),
          }),
          data,
        }),
      }),
    };
    expect(await pdfTextItems(pdfjs, new Uint8Array([1]))).toEqual([[{ str: "Balance", x: 460, y: 100, width: 35 }]]);
  });
});

describe("a scanned statement page", () => {
  // Tesseract.js words, each with its bounding box in pixels.
  const word = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + text.length * 10, y1: y0 + 12 } });
  const words = [
    word("Statement", 40, 40),
    word("to", 140, 40),
    word("29/03/2026", 170, 40),
    word("Date", 40, 100),
    word("Details", 140, 100),
    word("Money", 500, 100),
    word("out", 560, 100),
    word("Money", 640, 100),
    word("in", 700, 100),
    word("Balance", 800, 100),
    word("27/03/2026", 40, 130),
    word("Opening", 140, 130),
    word("balance", 220, 130),
    word("20,000.00", 780, 130),
    word("28/03/2026", 40, 160),
    word("WIDGETWORKS", 140, 160),
    word("1,440.00", 640, 160),
    word("21,440.00", 780, 160),
    word("29/03/2026", 40, 190),
    word("SHELL", 140, 190),
    word("62.40", 540, 190),
    word("21,377.60", 780, 190),
    word("Closing", 140, 220),
    word("balance", 220, 220),
    word("21,377.60", 780, 220),
  ];

  it("reads Tesseract's flat words and its nested blocks the same way", () => {
    const flat = ocrTextItems({ data: { words } });
    const nested = ocrTextItems({ data: { blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } });
    expect(nested).toEqual(flat);
    expect(flat[0]).toEqual({ str: "Statement", x: 40, y: 52, width: 90 });
  });

  it("imports the scanned page as an image statement", () => {
    const result = run({ format: "image", pages: [ocrTextItems({ data: { words } })] });
    expect(result.format).toBe("image");
    expect(result.balanceCheck.state).toBe("agrees");
    expect(result.lines.map((line) => [line.debitCreditCode, line.amount, line.detailComment])).toEqual([
      ["D", 1440, "WIDGETWORKS"],
      ["C", 62.4, "SHELL"],
    ]);
  });
});

describe("a CAMT.053 file of several statements", () => {
  const balance = (code, amount, day) =>
    `<Bal><Tp><CdOrPrtry><Cd>${code}</Cd></CdOrPrtry></Tp><Amt Ccy="GBP">${Math.abs(amount)}</Amt><CdtDbtInd>${amount < 0 ? "DBIT" : "CRDT"}</CdtDbtInd><Dt><Dt>${day}</Dt></Dt></Bal>`;
  const day = (date, opening, amount, { account = "GB1", closing = opening + amount } = {}) =>
    `<Stmt><Acct><Id><IBAN>${account}</IBAN></Id></Acct>${balance("OPBD", opening, date)}${balance("CLBD", closing, date)}` +
    `<Ntry><Amt Ccy="GBP">${amount}</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>${date}</Dt></BookgDt><AddtlNtryInf>Day ${date}</AddtlNtryInf></Ntry></Stmt>`;
  const file = (...days) => `<Document><BkToCstmrStmt>${days.join("")}</BkToCstmrStmt></Document>`;

  it("joins its days in order when each opens on the balance before it", () => {
    const text = file(day("2026-03-03", 110, 20), day("2026-03-02", 100, 10), day("2026-03-04", 130, 30));
    const result = run({ text });
    expect(result.statement.rows.map((row) => [row.date, row.amount])).toEqual([
      ["2026-03-02", 10],
      ["2026-03-03", 20],
      ["2026-03-04", 30],
    ]);
    expect(result.balanceCheck).toMatchObject({ state: "agrees", openingBalance: 100, closingBalance: 160 });
    expect(result.statementBalance).toEqual({ date: "2026-03-04", balance: 160 });
  });

  it("is refused with the reason when a day is missing, or a second account is in it", () => {
    expect(() => run({ text: file(day("2026-03-02", 100, 10), day("2026-03-04", 130, 30)) })).toThrow(
      "The file holds 2 statements that do not join: the one to 2026-03-02 closes at £110.00 and the next, from 2026-03-04, opens at £130.00. A day may be missing from the file",
    );
    expect(() => run({ text: file(day("2026-03-02", 100, 10), day("2026-03-02", 110, 10, { account: "GB2" })) })).toThrow(
      "one is of account GB1 and one of GB2. Import a file for each account",
    );
  });
});

describe("rows that are easy to misread", () => {
  it("reads SWIFT's whole pounds, which end at the comma", () => {
    const text = ":20:X\n:25:1\n:28C:1\n:60F:C260327GBP1000,\n:61:2603280328D50,NTRFA\n:86:Yard\n:62F:C260328GBP950,\n";
    expect(run({ text })).toMatchObject({ balanceCheck: { state: "agrees", closingBalance: 950 }, lines: [{ amount: 50 }] });
  });

  it("turns round a file of one day that is newest first, by its running balance", () => {
    const rows = ["28/03/2026,Second,-5.00,15.00", "28/03/2026,First,20.00,20.00"];
    const text = ["Date,Details,Amount,Balance", ...rows].join("\n");
    const result = run({ text });
    expect(result.balanceCheck.state).toBe("agrees");
    expect(result.statement.rows.map((row) => row.description)).toEqual(["First", "Second"]);
    const inOrder = ["Date,Details,Amount,Balance", ...[...rows].reverse()].join("\n");
    expect(run({ text: inOrder }).statement.rows.map((row) => row.description)).toEqual(["First", "Second"]);
  });

  it("names each row with money on it that it cannot read, and says so when it refuses", () => {
    const text = "Date,Details,Amount\n28/03/2026,A,10.00\n31/02/2026,B,5.00\n29/03/2026,C,\u20ac20\n30/03/2026,D,1.234\nTotal,,\n";
    const result = run({ text }, { openingBalance: 0, closingBalance: 100 });
    expect(result.unreadRows).toEqual([
      { line: 3, text: "31/02/2026", what: "date" },
      { line: 4, text: "\u20ac20", what: "amount" },
      { line: 5, text: "1.234", what: "amount" },
    ]);
    expect(result.refusal).toContain('Line 3 was not read: "31/02/2026" is not a date. Line 4 was not read: "\u20ac20" is not an amount.');
    const qif = "!Type:Bank\nD28/03/2026\nT10.00\nPA\n^\nD31/02/2026\nT5.00\nPB\n^";
    expect(run({ text: qif }).unreadRows).toEqual([{ line: 6, text: "31/02/2026", what: "date" }]);
  });

  it("writes an ampersand as the bank means it, in CAMT.053 and OFX", () => {
    const ofx = OFX.replace(/<NAME>[^<\r\n]*/, "<NAME>Smith &amp; Sons &#39;24");
    expect(run({ text: ofx }).statement.rows[0].description).toBe("Smith & Sons '24");
  });
});

describe("the balance that the book keeps from a statement", () => {
  const text = ["Date,Details,Amount,Balance", "30/03/2026,A,10.00,110.00", "02/04/2026,B,5.00,115.00"].join("\n");
  it("is the year end's when the statement runs past it", () => {
    expect(run({ text }).statementBalance).toEqual({ date: "2026-03-31", balance: 110 });
  });
  it("is the statement's own closing balance inside the year, and none for a statement after it", () => {
    const [head, inYear, after] = text.split("\n");
    expect(run({ text: [head, inYear].join("\n") }).statementBalance).toEqual({ date: "2026-03-30", balance: 110 });
    expect(run({ text: [head, after].join("\n") }, { dateOrder: "dmy" }).statementBalance).toBeUndefined();
  });
});

describe("a statement in another currency", () => {
  const REFUSED = "The statement is in EUR, and a DIYA-GL book is kept in pounds. Its lines are not added";

  it.each([
    ["OFX", { text: OFX.replace("<CURDEF>GBP", "<CURDEF>EUR") }],
    ["MT940", { text: ":20:X\n:25:1\n:28C:1\n:60F:C260327EUR100,00\n:61:2603280328C10,00NTRFA\n:86:A\n:62F:C260328EUR110,00\n" }],
    ["CSV with a currency column", { text: "Date,Details,Amount,Currency\n28/03/2026,A,10.00,GBP\n29/03/2026,B,10.00,EUR" }],
  ])("is refused with the currency's name (%s)", (_, input) => {
    expect(() => run(input, { openingBalance: 0, closingBalance: 20 })).toThrow(REFUSED);
  });

  it("reads one whose currency column says pounds", () => {
    const text = "Date,Details,Amount,Currency\n28/03/2026,A,10.00,GBP";
    expect(run({ text }, { openingBalance: 0, closingBalance: 10 }).accepted).toBe(true);
  });
});

describe("the order of a file's dates", () => {
  const csv = (...dates) => ["Date,Details,Amount", ...dates.map((date, index) => `${date},Payment ${index + 1},10.00`)].join("\n");
  const read = (text, options) => run({ text }, { openingBalance: 0, closingBalance: 20, ...options });
  const datesOf = (result) => result.statement.rows.map((row) => row.date);

  it("is one for the whole file: a date real in one order alone decides it for every line", () => {
    expect(datesOf(read(csv("06/02/2026", "06/13/2026")))).toEqual(["2026-06-02", "2026-06-13"]);
    expect(datesOf(read(csv("02/06/2026", "13/06/2026")))).toEqual(["2026-06-02", "2026-06-13"]);
  });

  it("is asked when every date reads both ways, with one of the file's own dates shown each way", () => {
    const asked = read(csv("02/06/2026", "03/06/2026"));
    expect(asked).toMatchObject({ accepted: false, lines: [], proposedLines: [], book });
    expect(asked.questions).toEqual([
      {
        name: "dateOrder",
        example: "02/06/2026",
        line: 2,
        choices: [
          { dateOrder: "dmy", date: "2026-06-02" },
          { dateOrder: "mdy", date: "2026-02-06" },
        ],
      },
    ]);
    expect(asked.refusal).toBe(
      "No lines were added. The statement's dates can be read day first or month first: 02/06/2026 is 2026-06-02 or 2026-02-06. Say which it is.",
    );
    expect(datesOf(read(csv("02/06/2026", "03/06/2026"), { dateOrder: "dmy" }))).toEqual(["2026-06-02", "2026-06-03"]);
    expect(datesOf(read(csv("02/06/2026", "03/06/2026"), { dateOrder: "mdy" }))).toEqual(["2026-02-06", "2026-03-06"]);
  });

  it("is not asked when each date is the same day both ways, or the bank's own export states it", () => {
    expect(datesOf(read(csv("05/05/2026", "06/06/2026")))).toEqual(["2026-05-05", "2026-06-06"]);
    const lloyds = [
      "Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance",
      "02/03/2026,FPI,'30-00-00,12345678,SOMEBODY,,10.00,10.00",
    ].join("\n");
    expect(datesOf(run({ text: lloyds }))).toEqual(["2026-03-02"]);
    expect(datesOf(run({ text: lloyds.replace("02/03/2026", "03/28/2026") }))).toEqual(["2026-03-28"]);
  });

  it("refuses a file that holds both orders, with the number of the line, blank lines and quoted breaks counted", () => {
    const text = 'Date,Details,Amount\n\n28/03/2026,"Two\nlines",10.00\n04/28/2026,Payment,10.00\n';
    expect(() => read(text)).toThrow(
      "The file holds dates in two orders: line 3 (28/03/2026) is day first and line 5 (04/28/2026) is month first. Correct line 5 in the file, or download the statement again",
    );
  });

  it("refuses the order given when a date of the file does not fit it", () => {
    expect(() => read(csv("02/06/2026", "28/06/2026"), { dateOrder: "mdy" })).toThrow(
      "Line 3 (28/06/2026) is no date with the month first",
    );
  });

  it("is settled the same way in a QIF file, an Excel sheet and a page's text", () => {
    const qif = (...dates) => ["!Type:Bank", ...dates.flatMap((date) => [`D${date}`, "T10.00", "PPayment", "^"])].join("\n");
    expect(read(qif("02/06'2026", "03/06'2026")).questions[0]).toMatchObject({ name: "dateOrder", example: "02/06/2026", line: 2 });
    expect(datesOf(read(qif("06/02/2026", "06/13/2026")))).toEqual(["2026-06-02", "2026-06-13"]);
    const sheet = [
      ["Date", "Details", "Amount"],
      ["06/02/2026", "A", 10],
      ["06/13/2026", "B", 10],
    ];
    expect(datesOf(run({ rows: sheet }, { openingBalance: 0, closingBalance: 20 }))).toEqual(["2026-06-02", "2026-06-13"]);
    const page = (first, second) => [
      [
        ...["Date", "Details", "Paid out", "Paid in", "Balance"].map((str, index) => item(str, 40 + index * 100, 40)),
        ...[first, "ONE", "10.00", "10.00"].map((str, index) => item(str, [40, 140, 340, 440][index], 60)),
        ...[second, "TWO", "10.00", "20.00"].map((str, index) => item(str, [40, 140, 340, 440][index], 80)),
      ],
    ];
    expect(parseStatementText(page("06/02/2026", "06/13/2026")).rows.map((row) => row.date)).toEqual(["2026-06-02", "2026-06-13"]);
    expect(run({ pages: page("02/06/2026", "03/06/2026") }).questions[0].name).toBe("dateOrder");
  });
});

describe("the checks on their own", () => {
  it("counts a second identical payment on one day as new when the book holds only one", () => {
    const { detailComment } = lines.find((line) => line.entryNumber === "TXN-0709");
    const payment = { date: "2026-03-31", amount: -30000, description: detailComment.toUpperCase() };
    expect(statementOverlap([payment, payment], lines, ACCOUNT)).toEqual({
      alreadyInBook: [{ row: 0, entryNumber: "TXN-0709", reason: `The book's TXN-0709, ${detailComment}, is £300.00 out on 2026-03-31.` }],
      possiblyInBook: [],
      newRows: [1],
    });
    const without = lines.filter((line) => line.entryNumber !== "TXN-0709");
    expect(statementOverlap([payment, payment], without, ACCOUNT).newRows).toEqual([0, 1]);
  });

  it("holds July's payment of a standing order to be new, whatever name it carries", () => {
    const june = { ...result0(), amount: 50, documentReference: "1", detailComment: "Mill Lane Rent", postingDate: "2026-06-02" };
    const july = [{ date: "2026-07-02", amount: -5000, reference: "1", description: "Mill Lane Holdings" }];
    expect(statementOverlap(july, [june], ACCOUNT)).toEqual({ alreadyInBook: [], possiblyInBook: [], newRows: [0] });
  });

  it("gives a line to the row that carries its reference before one of the same day and amount", () => {
    const bob = { ...result0(), amount: 10, documentReference: "B2", detailComment: "Bob, renamed", postingDate: "2026-06-02" };
    const rows = [
      { date: "2026-06-02", amount: -1000, reference: "A1", description: "Ann" },
      { date: "2026-06-02", amount: -1000, reference: "B2", description: "Bob" },
    ];
    expect(statementOverlap(rows, [bob], ACCOUNT)).toMatchObject({ possiblyInBook: [{ row: 1, entryNumber: "TXN-9001" }], newRows: [0] });
  });

  it("asks about a line that the person changed after an import, when the same file is read again", () => {
    const first = run({ text: LLOYDS_CSV });
    const shell = first.lines.find((line) => line.amount === 62.4);
    for (const change of [{ amount: 64.2 }, { postingDate: "2026-03-10" }]) {
      const changed = first.bookLines.map((line) => (line === shell ? { ...line, ...change } : line));
      const again = importStatement(first.book, changed, { text: LLOYDS_CSV }, { bankAccountID: ACCOUNT });
      expect(again.overlap.newRows).toEqual([]);
      expect(again.questions.map((question) => question.entryNumber)).toEqual([shell.entryNumber]);
    }
  });

  it("asks about a line typed by hand the day before, and not about another customer's from an earlier statement", () => {
    const typed = { ...result0(), amount: 10, detailComment: "Yard", documentReference: "", postingDate: "2026-06-01" };
    const rows = [{ date: "2026-06-02", amount: -1000, description: "TIMBER YARD" }];
    expect(statementOverlap(rows, [typed], ACCOUNT, { imported: new Set() }).possiblyInBook).toHaveLength(1);
    expect(statementOverlap(rows, [typed], ACCOUNT, { imported: new Set(["TXN-9001"]) }).newRows).toEqual([0]);
  });

  it("leaves a certain line to its own row when a close row comes before it", () => {
    const { detailComment } = lines.find((line) => line.entryNumber === "TXN-0709");
    const rows = [
      { date: "2026-03-31", amount: -30000, description: "SOMEBODY ELSE" },
      { date: "2026-03-31", amount: -30000, description: detailComment },
    ];
    expect(statementOverlap(rows, lines, ACCOUNT)).toMatchObject({ alreadyInBook: [{ row: 1 }], possiblyInBook: [], newRows: [0] });
  });

  it("calls a payment of the same day and amount with another description close, not held", () => {
    const rows = [{ date: "2026-03-31", amount: -30000, description: "SOMEBODY ELSE" }];
    expect(statementOverlap(rows, lines, ACCOUNT)).toMatchObject({
      alreadyInBook: [],
      possiblyInBook: [{ row: 0, entryNumber: "TXN-0709" }],
      newRows: [],
    });
  });

  it("does not count a line carrying the row's reference with another amount as already held", () => {
    const rows = [{ date: "2026-03-30", amount: -1250, reference: "DD" }];
    const held = [...lines, { ...result0(), documentReference: "DD", postingDate: "2026-02-28" }];
    expect(statementOverlap(rows, held, ACCOUNT)).toEqual({ alreadyInBook: [], possiblyInBook: [], newRows: [0] });
  });

  it("does not count a line on another bank account or a cancelled line as already held", () => {
    const rows = [{ date: "2026-03-31", amount: -30000 }];
    const others = lines.map((line) => (line.entryNumber === "TXN-0709" ? { ...line, postingStatus: "cancelled" } : line));
    expect(statementOverlap(rows, others, ACCOUNT).newRows).toEqual([0]);
    expect(statementOverlap(rows, lines, "savings-account").newRows).toEqual([0]);
  });

  it("says which balance is missing", () => {
    expect(statementBalanceCheck({ rows: [{ date: "2026-03-28", amount: 100 }], openingBalance: 0 })).toMatchObject({
      state: "unknown",
      message: "The statement does not give its closing balance. Enter it from the statement to check the lines before they are added.",
    });
  });

  it("refuses an account the book does not declare and a statement it cannot read", () => {
    expect(() => importStatement(book, lines, { text: LLOYDS_CSV }, { bankAccountID: "1299" })).toThrow(
      /^importStatement expects a bankAccountID declared in the book's own chart, got "1299"\. The accounts table of the book lists the accounts it has\.$/,
    );
    expect(() => run({ text: "nothing" })).toThrow(/format was not recognised/);
  });
});
