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
import { migrateToV4 } from "../lib/diya-gl-v4.js";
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
const migrated = migrateToV4(example.book, example.lines);
const book = {
  ...migrated.book,
  [MATCH_RULES_FIELD]: [{ ruleID: "R1", contains: "SHELL", direction: "out", costKind: "Travel and fuel" }],
};
const { lines } = migrated;
const ACCOUNT = "1200";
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

  it("finds a line already in the book by the bank's reference, whatever its date", () => {
    const held = [...lines, { ...result0(), documentReference: "FIT-0002", postingDate: "2026-03-30" }];
    const result = importStatement(book, held, { text: OFX }, { bankAccountID: ACCOUNT, openingBalance: 20000 });
    expect(result.overlap.alreadyInBook).toEqual([
      { row: 1, entryNumber: "TXN-9001", reason: "The book's TXN-9001 carries the bank's reference FIT-0002." },
    ]);
    expect(result.lines).toHaveLength(1);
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

describe("the checks on their own", () => {
  it("counts a second identical payment on one day as new when the book holds only one", () => {
    const rows = [
      { date: "2026-03-31", amount: -30000 },
      { date: "2026-03-31", amount: -30000 },
    ];
    expect(statementOverlap(rows, lines, ACCOUNT)).toEqual({
      alreadyInBook: [{ row: 0, entryNumber: "TXN-0709", reason: "The book's TXN-0709 is £300.00 out on 2026-03-31." }],
      newRows: [1],
    });
  });

  it("does not count a line carrying the row's reference with another amount as already held", () => {
    const rows = [{ date: "2026-03-30", amount: -1250, reference: "DD" }];
    const held = [...lines, { ...result0(), documentReference: "DD", postingDate: "2026-02-28" }];
    expect(statementOverlap(rows, held, ACCOUNT)).toEqual({ alreadyInBook: [], newRows: [0] });
  });

  it("does not count a line on another bank account or a cancelled line as already held", () => {
    const rows = [{ date: "2026-03-31", amount: -30000 }];
    const others = lines.map((line) => (line.entryNumber === "TXN-0709" ? { ...line, postingStatus: "cancelled" } : line));
    expect(statementOverlap(rows, others, ACCOUNT).newRows).toEqual([0]);
    expect(statementOverlap(rows, lines, "1210").newRows).toEqual([0]);
  });

  it("says which balance is missing", () => {
    expect(statementBalanceCheck({ rows: [{ date: "2026-03-28", amount: 100 }], openingBalance: 0 })).toMatchObject({
      state: "unknown",
      message: "The statement does not give its closing balance. Enter it from the statement to check the lines before they are added.",
    });
  });

  it("refuses an account the book does not declare and a statement it cannot read", () => {
    expect(() => importStatement(book, lines, { text: LLOYDS_CSV }, { bankAccountID: "1299" })).toThrow(
      /^importStatement expects a bankAccountID declared in the book's own chart, got "1299"$/,
    );
    expect(() => run({ text: "nothing" })).toThrow(/format was not recognised/);
  });
});
