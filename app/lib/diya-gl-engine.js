// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-engine.js — the engine surface the books page runs against.
//
// One re-export list, no logic. The bundle build (scripts/build-diya-gl-bundle.mjs)
// takes this as its entry point, so what the page can reach is exactly what is
// named here and nothing else is pulled into the bundle by accident.
//
// Every module below is imported as it stands. Nothing here is a browser fork.

// Reading a populated workbook back into diya-gl data. extractLines is the
// one entry point that reads any product's lines off a workbook set -- a
// single workbook for Basic Sole Trader and Taxi Driver, the whole set of
// journals, bank books and payroll for Self Employed and Company -- so a
// page-side upload for a multi-file product calls this rather than
// extractMultiFileTransactions, which alone would leave out the bank,
// payroll and journal-entry lines extractLines also collects.
export {
  extractBstTransactions,
  extractTaxiTransactions,
  extractLines,
  extractBook,
  extractMetadata,
  bstExtractionMap,
  bookFieldCells,
  isBstInputCell,
  normaliseLine,
  taxTablesForPackage,
  productIdOf,
  STOCK_CELLS,
} from "./xlsx-exporter.js";

// The anchor guard: the runner, BST's own table and its two-line wrapper,
// and the one error class every product's table throws.
export { validateAnchors, AnchorError } from "./anchors/run.js";
export { validateBstAnchors, BST_ANCHORS } from "./anchors/bst.js";
export { validateTaxiAnchors, TAXI_ANCHORS } from "./anchors/taxi.js";
export { SE_ANCHORS } from "./anchors/se.js";

// Loading a book that is already diya-gl, and turning it into a scenario.
export { parseDiyaGlData, diyaGlToScenario, applyOffset } from "./diya-gl-loader.js";
export { BST_SALES_ACCOUNTS, BST_PURCHASE_CODE_MAP, bstPurchaseCodeMapOf, TAXI_PURCHASE_CODE_MAP } from "./scenario-extractor.js";

// Validating it.
export { validateBook, validateLines, useSchemas, loadSchemasFrom } from "./diya-gl-schema.js";

// Writing D in its canonical, comparison form -- book.toml and lines.jsonl
// text, or one JSON file, or a diya-gl zip. This module keeps its own
// schema state, separate from diya-gl-schema.js's validator cache above (no
// shared cache to alias between them), so its loader carries its own name:
// a caller with no file system supplies the same parsed schemas to both,
// once each, at startup.
export {
  canonicalBookToml,
  canonicalLinesJsonl,
  orderedBookTopLevel,
  orderedLine,
  lineOrderOf,
  useSchemas as useCanonicalSchemas,
  loadSchemasFrom as loadCanonicalSchemasFrom,
} from "./diya-gl-canonical.js";

// R's own serialisation, so a browser export and a CLI export of the same
// book write the same report.json bytes.
export { buildReportDocument, serializeReportDocument, slug, canonicalValue } from "./report-serializer.js";

// The rounding a reconciliation run compares a figure at (money pre-rounded
// at a working precision to absorb float noise, then to the penny; a rate
// to 6 dp), so the page can format a value the same way rather than handing
// the raw double to Intl.NumberFormat.
export { canonicalForUnit } from "./canonical-report-value.js";

// overtypedCells (overtype-sidecar.js) is deliberately NOT re-exported here:
// that module resolves its template path from import.meta.url at the top
// level, outside any function, so merely importing it throws under the
// bundle's browser stubs for path/url. Its own callers (export.js,
// diya-gl-interchange.js, the MCP tools) reach it directly and stay off this
// entry point, which is Node-only pipeline code with nothing bundle-side
// depending on it yet.

// Sniffing and reading any of the six kinds a byte array can be, and
// writing D back out as a diya-gl zip or a single JSON file.
export {
  detectBookSource,
  sniffProduct,
  readBookSource,
  writeBookJson,
  writeDiyaGlZip,
  UnknownBookSourceError,
  PackagePartError,
  XlsBookSourceError,
  InvalidDiyaGlBookError,
  InvalidDiyaGlJsonError,
} from "./diya-gl-interchange.js";

// Computing the reports, without a spreadsheet application.
export {
  calculateFromDiyaGl,
  calculateLinkCells,
  aggregateByAccountAndMonth,
  annualTotal,
  sumValues,
  aggregateByCode,
} from "./diya-gl-calculator.js";

// The link caches a multi-file package carries, and the reader that fills
// them from the calculator's own results.
export {
  refreshLinkCaches,
  resultsReader,
  linkCacheValues,
  linkAddressedCells,
  packageLinkCaches,
  classifyLinkCell,
  LINK_ORDER,
  HUB_FILE,
} from "./link-caches.js";

// The Taxi Sales tabs' own week grid: the layout the takings view groups a
// book's fares through, and the one the writer lays them out on.
export { generateTaxYearWeeks, groupWeeksIntoMonths } from "./generator.js";

// The checks and the report shape.
export { unitOfCheck } from "./check-units.js";
export {
  reportSections,
  checkCompliance,
  cellLabels,
  profitBridge,
  standardReads,
  CELL_MAP,
  HEADLINES,
  TAX_SHEET,
  PRODUCT,
} from "../products/bst.js";
export { calculateExpectedTax } from "./tax/income-tax.js";

// The product map: every product module diya-gl carries, and the lookup
// export.js, generate.js and the MCP tools select one through.
export { PRODUCTS, productModule } from "./products.js";

export { NEW_BOOK_CHARTS, newBookChart, buildNewBook, periodFromYearEnd } from "./diya-gl-new-book.js";

// A sample book for a tutorial, a test or a demo, marked diya-gl:sample.
export { SAMPLE_FIELD, SAMPLE_SCENARIOS, sampleBook } from "./diya-gl-sample-book.js";

// Tutorials over the sample books: the definitions and the checks of a step.
export { TUTORIALS, tutorialOf, stepOf, tutorialProblems, startTutorialStep, stepEntries, checkStep } from "./diya-gl-tutorials.js";
export { COURSE, COURSE_UNITS, COURSE_LESSONS, manualAnchorUrl } from "./diya-gl-course-definitions.js";

// The book of a company's next period from what Companies House holds.
export { buildBookFromRegister, RegisterBookError } from "./diya-gl-register-book.js";

// A filed iXBRL accounts document mapped to the figures the register book rolls forward.
export { mapIxbrlAccounts, IxbrlError } from "./ixbrl-accounts.js";

// Editing it.
export {
  addSaleLine,
  addPurchaseLine,
  addBankLine,
  addPayrollLine,
  changeLineAmount,
  changeLineVat,
  removeLine,
  changeLinePostingDate,
  changeLineAccount,
  changeLineBankAccount,
  changeLineBankCode,
  setLinePayment,
  setLineReference,
  changeLineDetail,
  changeLineQuantity,
  addJournalEntry,
  reverseEntry,
  enteredEdit,
  settleLineSide,
  approveEntry,
  setEntryWorkings,
} from "./diya-gl-edits.js";
export { changePayrollLine } from "./diya-gl-edits-ltd.js";

// The filings register and the lock a filing puts on the lines it was made from.
export {
  recordFiling,
  filingsOf,
  filingHistoryOf,
  accountsFilingFigures,
  lockingFiling,
  firstOpenDayFor,
  LockedPeriodError,
  closePeriod,
  reopenPeriod,
  periodClosesOf,
  locksOf,
} from "./diya-gl-filings.js";

// Every deadline of the business with its status, and the register of tax payments made.
export { deadlinesOf, amountDueOn, recordPayment, paymentsOf, vatDueDate, PAYMENT_KINDS, STATUSES } from "./diya-gl-deadlines.js";

// The book's audit history: an event for every recorded change, and the
// year-end adjustments with their workings and approvals.
export { recordChange, recordedEdit, historyOf, yearEndAdjustments, HISTORY_FIELD, REASON_REQUIRED_OPS } from "./diya-gl-history.js";

// The Ltd bank workbook's own analysis-column list, for a bank add row's
// code-letter picker.
export { bankLayout, isLtdBookOpeningBankLine, BANK_SHEET_LINES } from "./ltd-layout.js";

// The book checks and warnings over D itself, and their fix-it helpers.
export {
  runBookChecks,
  bookChecksJson,
  previewHelper,
  applyHelper,
  previewBookHelper,
  applyBookHelper,
  settlementSuggestions,
  applySettlement,
  answerCheck,
} from "./book-checks.js";
// The owner's answers to the checks that do not pass.
export { checksAsking, withdrawCheckAnswer, CHECK_ANSWERS_FIELD } from "./check-answers.js";
export { bankBalancesByMonth } from "./book-checks/se.js";

// The lines behind a figure of R, and the part of it no line makes.
export { figureLines } from "./figure-lines.js";
export { vatInSheetOf } from "./sheet-vat.js";
export { withRegisterInStep } from "./register-in-step.js";

// The year-at-a-glance headline figures, derived from R.
export { headlinesFromReport } from "./headlines.js";

// The postings each Company line stands for, the year-end postings from the
// registers, and the trial balance they sum to over a date range.
export { POSTING_RULES, POSTING_ACCOUNTS, postingsOf, yearEndPostings, reasonApart, exchangeDifferenceEntries } from "./posting-rules.js";
export { trialBalance, trialBalancePeriods, trialBalanceRange, trialBalanceReport, trialBalanceAccountLines } from "./book-queries.js";

// The nominal ledger, day books, statements, top customers and suppliers, spend by category, aged debtors and creditors, the cost of each project, cash flow, key figures and budget against actual.
export {
  nominalLedger,
  dayBook,
  statement,
  statements,
  topCounterparties,
  spendByCategory,
  agedBalances,
  projectCosts,
  ledgerReport,
} from "./ledger-reports.js";

// The PAYE each tax month owes HMRC against the payments made to HMRC PAYE.
export { payeReport, payeByTaxMonth, taxMonthOf, payeDueDay } from "./paye-report.js";

// The CIS a contractor deducts from its subcontractors, by tax month, with
// each subcontractor's payment and deduction statement.
export { cisReport, cisDeductedByTaxMonth, cisReturnDueDay, taxMonthEndDay } from "./cis-report.js";

// The P11D figures for the benefits in kind the employees register holds,
// and the P11D(b) Class 1A totals.
export { p11dReport, taxYearOf, P11D_SECTIONS } from "./p11d-report.js";

// A bank statement read into proposed bank lines, after the balance check
// and the overlap check.
export {
  importStatement,
  detectStatementFormat,
  statementBalanceCheck,
  statementOverlap,
  statementDateOrder,
  StatementDateOrderError,
  parseCsvStatement,
  parseXlsxStatement,
  xlsxStatementRows,
  parseOfxStatement,
  parseQifStatement,
  parseCamt053Statement,
  parseMt940Statement,
  parseStatementText,
  pdfTextItems,
  ocrTextItems,
  parseStatementDate,
  parseStatementAmount,
  bankStatementPreset,
  BANK_STATEMENT_PRESETS,
  STATEMENT_FORMATS,
} from "./statement-import.js";

// A payroll provider's journal or summary CSV read into proposed payroll
// lines, after the net pay check.
export {
  importPayrollJournal,
  parsePayrollJournal,
  payrollNetPayCheck,
  confirmPayrollLines,
  payrollJournalPreset,
  PAYROLL_JOURNAL_PRESETS,
  PAYROLL_JOURNAL_FIELD,
} from "./payroll-journal-import.js";

// Stripe, PayPal and a mailbox read for a period: the first two through the
// statement importer, the mailbox's bills kept as source files.
export { connectSource, pullSource, localCredential, SOURCE_NAMES, SOURCES_DIRECTORY } from "./source-connectors.js";

// Matching over a whole book, the labels suggested for imported bank lines,
// and the rules learned from confirmed matches.
export { matchLines, suggestLabels, learnRules, transferCodeOf } from "./diya-gl-matching.js";
export { MATCH_FIELD } from "./diya-gl-match.js";
export { IMPORT_LOG_FIELD } from "./diya-gl-import-log.js";
export { setMatch } from "./diya-gl-edits.js";
export { setStatementBalance } from "./diya-gl-edits-ltd.js";

// The accounts of a Company book that a register gives their figure, which a journal may not post to.
export { REGISTER_OWNED_ACCOUNTS } from "./journal-accounts.js";

// The bank lines a book expects after its last statement, and their total,
// which no figure takes.
export { provisionalLines, lastStatementDay, matchProvisional, PROVISIONAL, PROVISIONAL_FIELD } from "./provisional-lines.js";
export { provisionalTotal } from "./posting-status.js";
export { asReadFromWorkbook, isReadFromWorkbook, linesOutsideYear } from "./year-lines.js";

// Whether a book is ready to close a month: statements, reconciliation and
// provisional lines, account by account.
export { monthEndStatus, statementReach, takesStatement, NO_STATEMENT_FIELD, MONTH_END_KINDS } from "./month-end-checks.js";
// The book as it stands on a day, with the provisional lines up to it
// counted and marked.
export { bookAsAt, markProvisionalFigures, provisionalByAccount } from "./book-as-at.js";
export {
  invoiceFieldsFromText,
  invoiceFieldsFromName,
  readInvoiceFields,
  documentText,
  matchInvoice,
  planDocumentImport,
  applyDocumentImport,
  documentOfFile,
  attachDocumentFile,
} from "./document-import.js";

// What kind of account each account of a product's chart is, and for a
// Company account the filed concept it feeds.
export { accountClasses } from "./account-classes.js";

// The account of a long code on a product's chart, so that a page names an account and holds no number.
export { accountOfLongCode } from "./account-codes.js";
export { migrateToV5 } from "./diya-gl-v5.js";

// The order of a book's accounts, for a list of them.
export { accountOrderOf, withAccountsInKeyOrder } from "./account-codes.js";

// The filed accounts' lines by concept, from the published statements.
export { accountsFacts, averageEmployees } from "./accounts-facts.js";

// Saving it back out as a workbook or the package zip.
export {
  saveWorkbook,
  saveWorkbookFiles,
  savePackageZip,
  productOf,
  taxYearFileName,
  loadTaxDataForBook,
  isTwelveWholeMonths,
  BookFieldError,
  SingleFileOnlyError,
} from "./product-workbook.js";

// The resource-loader contract a caller has to satisfy.
export {
  nodeResourceLoader,
  resourceRoot,
  resourcePathWithinRoot,
  SCHEMA_VERSIONS,
  SCHEMA_RESOURCES,
  schemaVersionOf,
  ResourceUnavailableError,
} from "./app-resources.js";

// The filing figures a book answers, and the engine build that derived them, for the page's handoff to Submit.
export {
  deriveVatReturn,
  deriveCompanyTax,
  companyTaxFromResults,
  deriveItsaQuarterlyUpdate,
  deriveItsaAnnualSubmission,
  deriveUkPropertyPeriod,
  deriveUkPropertyAnnual,
  deriveForeignPropertyPeriod,
  deriveForeignPropertyAnnual,
  VAT_RETURN_BOXES,
  vatReturnBox,
  formatVatBox,
} from "./derivations/index.js";
export { quarterlyUpdateTaxYears } from "./derivations/itsa.js";

// The VAT periods a return can be worked out for, and the Flat Rate Scheme a book declares, for the page's quick entry.
export { vatPeriodFault, vatQuarterEnding } from "./derivations/vat-return.js";
export { flatRateSchemeOf, leavesSchemeUnsaid } from "./flat-rate-scheme.js";

export { PROVENANCE_DATA } from "./provenance-data.js";

// What Submit charges, for the page's filing dialog.
export { SUBMIT_PRICE } from "./submit-step.js";
