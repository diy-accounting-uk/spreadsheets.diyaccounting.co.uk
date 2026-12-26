<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# @diy-accounting-uk/diya-gl

Run a UK sole trader's or company's accounts from the command line. A DIYA-GL™ book is a
book.toml and a lines.jsonl file, usually a few kilobytes, that hold a year of transactions
and the chart of accounts they post to. This package recalculates one, reads one out of an
Excel workbook, writes one back into a workbook, and serves one over MCP, all through the
same engine the [DIY Accounting Spreadsheets™ site](https://spreadsheets.diyaccounting.co.uk)
reconciles in CI.

Four products: Basic Sole Trader, Taxi Driver, Self Employed, Limited Company.

## Try it in a minute

Download the sample Basic Sole Trader workbook, a year of entries for an example business:

```
curl -LO https://raw.githubusercontent.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/main/examples/bst-latest/GB_Accounts_Basic_Sole_Trader.xlsx
```

Read the DIYA-GL book out of it:

```
npx -p @diy-accounting-uk/diya-gl diya-gl read-workbook --file GB_Accounts_Basic_Sole_Trader.xlsx --output-dir book
```

```
=== export.js ===
File:       /home/you/GB_Accounts_Basic_Sole_Trader.xlsx
Output:     /home/you/book
Package:    bst
  lines.jsonl: 528 entries
  book.toml: 7 tables
  report.json: 331 values
  overtyped.json: 0 cells typed over a template formula
  bookchecks.json: 25 rules, 0 failing

Exported 528 transactions to /home/you/book
```

`book/` now holds the DIYA-GL book: `book.toml` (the business, the period, the chart of accounts),
`lines.jsonl` (one transaction a line), `report.json` (the figures the workbook shows) and
`bookchecks.json` (the book checks, here all 25 pass).

Recalculate your records from the DIYA-GL book alone, with no workbook:

```
npx -p @diy-accounting-uk/diya-gl diya-gl recalc --package bst --data book --output-dir reports
```

```
=== report.js (diya-gl mode) ===
Package:    bst
Data:       /home/you/book
Output:     reports
Tax data:   extracted from book.toml (use --years for precise rates)
  Written: business-details.md
  Written: profit-loss-account.md
  ...
13 report files written to /home/you/reports
```

`reports/profit-loss-account.md` opens with Sales Turnover 409,180 and ends at Net Profit
264,651 and the Income Tax and Class 4 NI on it. A workbook with no entries yet, such as a
free blank download, stops `read-workbook` with one line that says so and exit code 3.

## Install

```
npm install -g @diy-accounting-uk/diya-gl
```

With Homebrew:

```
brew tap diy-accounting-uk/diya-gl
brew install diy-accounting-uk/diya-gl/diya-gl
```

Or run the image straight from GHCR, no install:

```
docker run --rm -v "$PWD":/data ghcr.io/diy-accounting-uk/diya-gl:latest \
  recalc --package bst --data /data/my-book --years se-2025-2026 --output-dir /data/out
```

## Use

```
diya-gl recalc --package bst --data my-book --years se-2025-2026 --output-dir out
diya-gl read-workbook --file my-workbook.xlsx --output-dir out
diya-gl write-workbook --data my-book --output-dir out
diya-gl link my-book
diya-gl new-book --product se --name "Lark Lane" --year-end 2027-04-05 --output-dir lark-lane
diya-gl roll-forward --data my-book --output-dir next-year
diya-gl edit my-book --edit removeLine --params '{"entryNumber":"TXN-0014"}' --by "Sam Ledger" --reason "Invoice raised twice"
diya-gl view my-book
diya-gl mcp
```

Each subcommand is also its own command, if you only want one on your `PATH`:
`diya-gl-recalc`, `diya-gl-read-workbook`, `diya-gl-write-workbook`, `diya-gl-link`, `diya-gl-new-book`,
`diya-gl-roll-forward`, `diya-gl-edit`, `diya-gl-view`, `diya-gl-mcp`.

- **recalc** takes a diya-gl book (`--data`) or a populated workbook (`--source-dir`,
  `--mode saved|recalculate`) and writes `report.json`: every figure, report section and
  compliance check the engine computes.
- **read-workbook** takes an `.xlsx`, a package zip, or a diya-gl zip or JSON file
  (`--file`), and writes `book.toml`, `lines.jsonl`, `report.json` and `bookchecks.json`.
- **write-workbook** takes a diya-gl book (`--data` or `--file`) and writes the Excel
  package its product composes onto its template — the same client-side path the DIYA-GL
  pages use, so it never needs LibreOffice. Add `--zip` for the package as one zip.
- **link** takes a book (a directory with `book.toml` and `lines.jsonl`, a diya-gl zip or a
  diya-gl JSON file) and prints the `https://diya-gl.co.uk/<product>.html#book=<data>` link that
  opens it, the whole book carried in the fragment so nothing is uploaded. `--base <url>`
  replaces the origin. The fragment length goes to stderr, with a warning past 64 KB (about
  2,000 lines), where chat, email and QR codes start to cut links off.
- **new-book** starts an empty book for a new business: `--product` (`bst`, `se`, `taxi` or
  `ltd`), `--name` and `--year-end` (YYYY-MM-DD), plus `--vat` for a VAT-registered Self
  Employed or Company book. It writes `book.toml` (the product's starting chart of accounts,
  the twelve months to the year end and that tax year's rates), an empty `lines.jsonl`,
  `report.json` and `bookchecks.json` into `--output-dir`, the current directory by default.
  It answers: how do I start bookkeeping for a new business, what accounts does a new sole trader
  or company book start with, and which tax rates apply to the first year?
- **roll-forward** takes a book (`--data`, the same sources as **link**) and writes the next
  year's into `--output-dir`: the year end a year on with that year's tax rates, the closing
  balances as opening ones, and lines holding only the opening entries (a Company's opening
  journal and one brought-forward line per bank account; a Self Employed book's bank lines).
  Beside `book.toml`, `lines.jsonl`, `report.json` and `bookchecks.json` it writes
  `rollchecks.json`, each opening figure the new year prints against the closing figure the old
  year printed, and exits 1 when one disagrees. It answers: how do I start next year's book,
  what do I bring forward from last year, and does my opening balance sheet agree with last
  year's closing one?
- **edit** makes one named edit (`--edit`, any edit `edit_lines` takes, with its `--params` as
  JSON) to a book folder holding `book.toml` and `lines.jsonl`, and writes both back. The edit is
  recorded in the book's history with `--by`, which is required, the route `cli` and `--reason`,
  which `removeLine`, `reverseEntry`, `closePeriod` and `reopenPeriod` need. In a git folder,
  commit the two files after each edit with the event's reason as the message, so the commit and
  the event tell the same story. A change made to the files by hand writes no event; git records
  it. It answers: how do I change a line from the command line, and how is it recorded who
  changed my book and why?
- **attach** copies a source document (`--file`) beside a book folder under `documents/`, named
  by the first twelve characters of its SHA-256 and its own name, and lists it on the line
  (`--entry`) in `diya-gl:documents`, recorded in the history with `--by`. `--kind` is invoice,
  receipt, statement, contract or other. `--list` prints the documents by entry and names any
  file the folder is missing or holds with other bytes, exiting 1 when one is. `--folder <folder>`
  copies every file in a folder beside the book, reads each one's supplier, day, total, VAT and
  invoice number from its text or file name, and attaches each one that matches a sale or purchase
  line; it prints the ones that match none. It answers: how do I keep a receipt with its entry,
  how do I attach a folder of invoices, and which entries have their documents?
- **history** moves a book's saved versions between the one versions file an account gives and
  takes (downloaded from and uploaded to the Submit records page) and this computer, with no
  sign-in. `history export <versions file> --to <dir> --git` makes a new git repository with one
  commit for each version, its saver as the author, its time as the date and the reasons of its
  history events as the message; without `--git` it writes the book as the latest version and
  every version under `.diya-gl-history/`. `history import <dir> --out <versions file>` reads either
  back (`--git` for a repository), the same bytes for a book nobody changed; a folder changed by
  hand since its last version gets one more version, saved by `--by`. `history record <dir> --by
  <name>` keeps a folder's current book as its next version in `.diya-gl-history/`. It answers:
  how do I keep my book's versions in git, and how do I move a book and its history between my
  account and my computer?
- **view** takes the same book sources as **link**, serves the full diya-gl pages on
  `127.0.0.1` (`--port <number>`, default a free port) and opens the book in your default
  browser (`--no-open` prints the address only). The pages are not in this package: the local
  server fetches each file from https://diya-gl.co.uk on first use and caches it under the
  system temporary directory, one directory per package version. Later requests ask the site
  whether a cached file changed and take the new one when it did; with no network, the cached
  copy serves, so only the first run needs the network. `--origin <url>` fetches from
  another site. The book stays in the browser (the part of the address after `#` is never sent
  anywhere). The server stays up until Ctrl-C. The workbook templates come from
  diya-gl.co.uk too, the first time a page action needs one.
- **mcp** runs a stdio [MCP](https://modelcontextprotocol.io) server with twenty-eight tools:
  `extract_book`, `new_book` (the empty book **new-book** writes; a Self Employed book can be a
  partnership's or an LLP's, whose `report` adds the SA800 figures, the partnership statement and
  the partners' accounts), `new_book_from_register`
  (a company's next book from what Companies House holds), `roll_forward` (the next year
  **roll-forward** writes), `report`, `edit_lines` (each edit recorded in the book's history), `save_workbook`, `history`
  (who changed what, when and why, and the year-end adjustments with their workings),
  `attach_document` (a source document attached to a line and kept under `documents/`),
  `import_documents` (a folder of invoices and receipts kept under `documents/`, each attached
  to the line it matches),
  `documents` (the documents listed by entry), `reconciliation` (each bank account against its
  statement with its open items, a Company's VAT control account and control accounts), `pack` (the
  compliance, accountant, lender, insurer and due diligence packs, each a view over the book), and ten that read every
  detail of the loaded book: `lines` (filter and group every transaction, e.g. best customer or
  spend on fuel in June), `chart` (the accounts and the report rows each feeds), `book` (the
  business, period, tax settings and registers), `checks` (every book check with the
  entryNumbers behind it), `trial_balance` (a Company book's trial balance over the year, a
  month, a VAT quarter or a date range, with one account's lines on request), `ledger` (an
  account's nominal ledger with a running balance, the day books and cash book, customer and
  supplier statements, top customers and suppliers, spend by category, aged debtors and creditors, and the cost of each project, cash flow and runway, key figures, and budget against actual), `cis_returns` (the
  CIS deducted from subcontractors by tax month, with each statement), `p11d` (the P11D and
  P11D(b) figures for the employees' benefits in kind), `directors_loan` (a Company book's
  directors' loan account statement with its s455 charge and beneficial loan benefit) and
  `dividend_reserves` (each dividend against the distributable reserves on the day it was
  declared). `connect_source` and `pull_source` read
  Stripe, PayPal and a Gmail mailbox for a period into the loaded book, with the credential taken
  from the environment or from the file `DIYA_GL_CREDENTIALS` names, outside the book's folder. `match_lines` matches payments to the invoices they settle,
  payouts and transfers between the book's accounts, and lines entered twice; `suggest_labels`
  labels imported bank lines from the book's rules and history and saves the rules it learns. `month_end_status` says whether a month is ready to close: a statement
  missing, a reconciliation difference, provisional lines to refresh. Point an MCP client at `diya-gl-mcp` (or `diya-gl mcp`) with no arguments.

## API

The package root exports the functions that turn a book into the figures HMRC takes: seven for its
MTD APIs and one for the company tax return. Each takes the parsed book, its lines and a
parameters object. The four property functions return their answer directly; the others return a
promise. Nothing is sent anywhere: the answer holds the figures to send, plus what fed them.

Load a book first:

```js
import { readFileSync } from "node:fs";
import { parse } from "smol-toml";

function loadBook(dir) {
  const book = parse(readFileSync(`${dir}/book.toml`, "utf8"));
  const lines = readFileSync(`${dir}/lines.jsonl`, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { book, lines };
}
```

### `deriveVatReturn(book, lines, { periodEnd, periodStart?, periodKey? })`

The nine VAT return boxes for the three-month period ending `periodEnd` (YYYY-MM-DD), from a
Self Employed or Limited Company book that declares `diya-gl:vatRegistered = true`. A Basic Sole
Trader or Taxi Driver book is refused. `periodStart`, when given, is the period's first day: a first
VAT period opens on the day of registration, inside the quarter or in an earlier month of the book.
`periodKey` is echoed back. The answer carries `boxes` (box1 to box9),
`hmrc` (the same figures under HMRC's field names, boxes 1 to 5 to the penny and 6 to 9 in
whole pounds), `hmrcExact` (boxes 6 to 9 before the rounding, for a caller that adds the returns of
several books and rounds the sum), `months`, `dueDate`, `scheme`, `notes`, and `lines`: the journal lines behind
boxes 1, 4, 6 and 7, each with its tax code and what it contributes. A book whose trade lines do
not reconcile with its VAT interface is refused.

Each line's VAT follows its `taxCode` and `taxRate`, by VAT Notice 700/12: S at the standard rate
and R at the reduced rate of the book's tax data, unless the line states its own `taxRate`; Z, E, OS
and NA carry no VAT. Box 6 counts zero-rated, exempt, outside the scope and reverse charge sales;
box 7 leaves out purchases coded OS or NA. A reverse charge purchase (RC) puts the VAT on its amount
in boxes 1 and 4 and its amount in box 7, and in box 6 too unless it is on the sub-contractors
account or carries CIS fields (the domestic reverse charge for construction). A line with no
`taxCode` is taken at the standard rate, and `notes` counts such lines. `workbookBoxes` holds the
spreadsheet package's own VAT return, which takes each line's own VAT off it. When a quarter has a line that
is not standard rated, is on a property account or is on an account that the workbook has no column
for, `followsTaxCodes` is true and `workbookDifference` states each box that differs from the
package's.

VAT follows the supply and not the account, so a line on an account that the workbook has no column
for fills the boxes by its tax code. One with no code, rate or VAT amount is in no box, because its
account does not say one. `leftOut` names each of those, and each one that is no supply, with its
`entryNumber`, `date`, `account`, `amount` and `reason`.

A bank or a journal line that states VAT (`taxAmount`) fills no box. `leftOut` names it, with the VAT
as its `amount`, and says to enter it as a purchase or a sale.

A line that states a `taxPointDate` counts in the quarter of that day, and any other line in the
quarter of its `postingDate`. The spreadsheet package goes by `postingDate` alone, so
`workbookDifference` says how many lines the tax point moves.

A sale is a credit and a purchase is a debit. A sale that states `debitCreditCode` D, or a purchase
that states C, can be a refund, or an ordinary line marked with the bank's side. The boxes count it as
a sale or a purchase, and `sideUnclear` names it in the shape of `leftOut`. Ask before you file: a
refund is a `credit-note`, and any other line has no need of the side.

A mileage claim fills no box, because no supplier charged VAT on it, unless its line states the VAT on
the fuel. The Self Employed package adds the claim to its own box 7, so `workbookDifference` says so.

The boxes count each invoice on its date, paid or not, and `countsByInvoiceDate` is `true` to say so. They
are not for a business on the VAT Cash Accounting Scheme. `periodStart` is the first day that the
boxes count: the quarter's own, or a later one that you give. A first VAT period opens on the day of
registration, so give that day. The notes say both in words.

`notCovered` names the days of the quarter that are outside the book's year, as `{ from, to, lines }`,
with how many of the quarter's lines the book holds for them. It is empty for a quarter inside the
year. A line of the next year that goes on this quarter's return names its period end with
`diya-gl:vatPeriodEnd`. Ask before you file a quarter with days that are not covered, because their
sales and purchases can be in another book.

A person has one VAT registration for a trade and for property, so the boxes of a Self Employed
book take the lines on its property accounts too, each by its tax code. Give a residential rent the
code E, because a line with no `taxCode` is standard rated. The spreadsheet package has no place
for property, so `workbookBoxes` leaves those lines out. Tax taken off rent (`uk-property-tax-taken-off-rent`,
`foreign-property-foreign-tax-taken-off-or-paid` and `foreign-property-uk-tax-taken-off-rent`), the
private use adjustment and the balancing charge are not supplies and fill no box.

```js
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";

const { book, lines } = loadBook("my-company-book");
const answer = await deriveVatReturn(book, lines, { periodStart: "2025-07-01", periodEnd: "2025-09-30" });
console.log(answer.hmrc); // { vatDueSales, vatDueAcquisitions, totalVatDue, ..., totalAcquisitionsExVAT }
```

### `VAT_RETURN_BOXES`, `vatReturnBox(box)`, `formatVatBox(box, value)`

The nine boxes as `{ box, name, label, wholePounds }`: the number, the key in `boxes`, the words
beside the number, and whether the box takes whole pounds. `vatReturnBox` finds one by its number
or key. `formatVatBox` prints a figure with a pound sign and commas, with pence for boxes 1 to 5
(£3,690.00) and none for boxes 6 to 9 (£21,092).

### `deriveCompanyTax(book, lines, { lossesBroughtForward?, claimLossAgainstTotalProfits?, tradeCeased?, associatedCompanies? })`

The Corporation Tax computation of a Limited Company book, for the company tax return and the
accounts to share. Any other book is refused. `companyTaxFromResults(book, lines, taxData, results, params)`
is the same answer from calculated results that you already hold.

The parameters are what a person answers and no book holds. All are optional.

| Parameter | Without it | What it does |
|---|---|---|
| `lossesBroughtForward` | 0 | Trading losses of earlier years, set against the trading profit (box 160) |
| `claimLossAgainstTotalProfits` | none | How much of each accounting period's trading loss is claimed against its other profits, such as interest (box 275): a list with one amount for each period |
| `tradeCeased` | `false` | The trade ended in the last period, so what is left in each pool is a balancing allowance once every asset is sold or valued, and no trading loss goes on |
| `marketValues` | none | With `tradeCeased`: what each asset still owned was worth when the trade ended, as `{ [assetID]: amount }` |
| `associatedCompanies` | the book's own count | The number of associated companies in each accounting period that share the limits (box 326): a list with one count for each period |
| `resources` | reads the package's files | The loader that the tax data reads through |

The answer:

| Field | What it holds |
|---|---|
| `periodStart`, `periodEnd` | The book's period of account |
| `accountingPeriods` | One entry for each accounting period: twelve months at most, then what is left |
| `tax` | The Corporation Tax of all the periods |
| `lossesCarriedForward`, `poolsCarriedForward` | What the next year starts with; the pools are `mainPool` and `specialRatePool` |
| `accounts` | Each figure of the accounts that the tax reaches, as `{ workbook, amount, difference }`: `corporationTaxCharge`, `taxOnProfit`, `profitAfterTax`, `retainedProfitForTheYear`, `corporationTaxCreditor`, `creditorsWithinOneYear`, `netCurrentAssets`, `totalAssetsLessCurrentLiabilities`, `deferredTaxProvision`, `provisionsForLiabilities`, `netAssets`, `reserves`, `shareholdersFunds` |
| `assetsToValue` | With `tradeCeased`: each asset still owned that `marketValues` gives no value for, as `{ assetID, description, cost }`. Its pool gives no balancing allowance until it has one |
| `couldClaimMore` | What the company can perhaps claim and this computation does not, in words: full expensing or the 50% allowance on new plant above the annual investment allowance, and 100% of a new car with no emissions. A book does not say what was new |
| `soldAboveCost` | Assets sold for more than they cost, as `{ description, cost, proceeds }`. A chargeable gain can arise on one, and this computation does not work it out |
| `workbookDifferences` | Each figure that parts from the Company workbook's own, as `{ figure, workbook, amount, reason }`; empty when none does |
| `sideUnclear` | Each sale entered as a debit and each purchase entered as a credit, in the shape of `leftOut`. The figures count it as a sale or a purchase, and it can be a refund |

An accounting period holds:

| Field | What it holds |
|---|---|
| `start`, `end`, `days`, `associatedCompanies` | The period |
| `profitInTheAccounts`, `operatingProfit` | Before tax, with interest and without it |
| `adjustments` | Added back: `amortisationOfGoodwill`, `depreciation`, `entertaining`, `lossOnAssetsSold` (under nil for a gain) and `qualifyingDonations` |
| `adjustedProfit` | The operating profit with the adjustments, before capital allowances |
| `capitalAllowances` | `annualInvestmentAllowance`; `mainPool` and `specialRatePool`, each with its part of that allowance as `annualInvestmentAllowance`, `broughtForward`, `additions` (without that allowance), `disposalReceipts`, `writingDownPercent`, `writingDownAllowance`, `balancingAllowance`, `balancingCharge` and `carriedForward`; and `allowances`, `balancingCharges` and `net` |
| `profits` | `tradingProfit` (under nil for a loss), `netTradingProfit`, `interestReceived`, `totalProfits`, `qualifyingDonations`, `taxableTotalProfits`, `frankedInvestmentIncome` |
| `losses` | `broughtForward`, `broughtForwardUsed`, `lossOfThePeriod`, `setAgainstTotalProfits`, `carriedForward`, and `endedWithTheTrade`: what no later period can take, because the trade has ended |
| `charge` | `financialYears` (each `{ year, profit, ratePercent, tax }`), `taxBeforeRelief`, `marginalRelief`, `tax` |
| `boxes` | The CT600 boxes these figures fill, by number, to the penny: 155 to 170, 235, 275 to 315, 326 to 345 (327 and 328 in place of 326 where the limits changed inside the period, on 1 April 2023), 380 to 395, 430 to 440, 620, 690 to 710 and 780. A box that would say nil is left out, except a total and the number of associated companies. The form's whole pounds are yours to round |

Losses brought forward are set against the trading profit alone. A claim to set them against interest
or other profits (box 285) is not worked out.

The assets of each pool are one pool. A sale takes its proceeds off the pool, up to what the asset
cost, and the rest writes down; a balancing allowance is given only when the trade ends. The Company
workbook does the same while the trade goes on, but takes off all that a sale brought. An asset
with `capitalAllowancePool = "special"` goes in the special rate pool. The annual investment
allowance takes special rate assets first, and boxes 695 and 705 hold it with the rest of each pool's
allowances, as HMRC's guide to the return asks. Each pool claims its writing-down allowance at the
pool's rate, also a pool of £1,000 or less, which a company may claim in full. A period under twelve months takes its part of the
limits and of the allowances, by days. A period of account over twelve months makes two accounting
periods: the trade's profit and the interest are shared by days, and an asset or a donation counts in
the period in which it was bought, sold or made. `adjustments.qualifyingDonations` puts back what a
period's share of the profit held, and `profits.qualifyingDonations` takes off what was given in it.

```js
import { deriveCompanyTax } from "@diy-accounting-uk/diya-gl";

const { book, lines } = loadBook("my-company-book");
const answer = await deriveCompanyTax(book, lines, { lossesBroughtForward: 4000 });
const [period] = answer.accountingPeriods;
console.log(period.boxes[155], period.boxes[315], period.boxes[440]);
for (const { figure, workbook, amount, reason } of answer.workbookDifferences) console.log(figure, workbook, amount, reason);
```

### `deriveItsaQuarterlyUpdate(book, lines, { periodEndDate?, quarterlyPeriodType?, taxYear? })`

One period of HMRC's Self Employment Business API from a Self Employed, Basic Sole Trader or Taxi
Driver book. In 2023-24 and
2024-25 each period carries its own figures; from 2025-26 each carries the running total from
6 April. `periodEndDate` picks the period among the year's four; without it every period is
answered. `quarterlyPeriodType` is `standard` (6 April quarters, the default) or `calendar`.
`taxYear` (as `2025-26`) overrides the year the book's dates imply. Each period lists the fields
the book cannot source under `omitted`; those are left out of the body, never sent as zero.

A book with `consolidatedExpenses = true` under `[tax.selfEmployment]` answers one total of its
allowable expenses, `periodExpenses.consolidatedExpenses`, and no single expense. HMRC takes that
only when the year's turnover is under the VAT registration threshold (£90,000 from 2024-25).
From the threshold up the call throws an error that names the turnover and says what to change in the book.
The turnover is that of the tax year's lines. Depreciation, and the loss or profit on an asset sold, are
in no part of the total.

A book can state the share of each expense that is not allowable, under the same
table (`carVanTravelExpenses = 0.2` for a fifth of it). The answer then carries that part of each
expense in `periodDisallowableExpenses`. Business entertainment (`business-entertainment`) is inside
`advertisingCosts`, and all of it is inside `advertisingCostsDisallowable`, with the share of the
rest of advertising. The workbook's VitalTax sheet takes that share of the entertainment too, and the
Basic Sole Trader and Taxi Driver packages have no such column: `workbookDifferences` says so.

Each line counts by its own date, a mileage log's miles too, at the rates of the year's miles so far.
Figures are in pennies, and a running total is rounded once. The Basic Sole Trader and Taxi Driver
workbooks print the year in whole pounds, and `workbookDifferences` names the pennies. `calendar` quarters run from 1 April to 31 March; HMRC opens the
first one of 2025-26 on 6 April. A calendar year from 2026-27 opens on 1 April, so a book that opens
on 6 April gets a warning that names the days before it. A book whose year ends on another day than 31 March to 5 April
answers the updates that its dates cover in full. The others are in `notAnswered`, each with its
`periodDates` and `reason`, and a call that names one of them throws the reason. So does an update
with turnover or other income below nil, which HMRC does not take. A partnership's or an LLP's book
is refused.

A period can carry three lists. `leftOut` names each line that no figure holds, with its
`entryNumber`, `date`, `account`, `amount` and `reason`: a line dated outside the year, or other
business income that goes in the annual submission. `sideUnclear` names each sale entered as a debit
and each purchase entered as a credit, which the figures count as they stand. `workbookDifferences`
names each `field` whose `figure` is not the `workbookFigure`, with the entries and the reason under
`causes`; rounding has no entries.

```js
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";

const { book, lines } = loadBook("my-self-employed-book");
const answer = await deriveItsaQuarterlyUpdate(book, lines, { periodEndDate: "2025-10-05" });
const [period] = answer.periods; // { periodDates, periodIncome, periodExpenses, ..., omitted, covers }
```

### `deriveItsaAnnualSubmission(book, lines, { taxYear? })`

The year's allowances and adjustments for the same API's annual submission, from a Self
Employed, Basic Sole Trader or Taxi Driver book, restricted to the fields HMRC accepts for that
tax year. A book with no capital additions and no adjustments answers its computed allowances
and adjustments at nil. `taxYear` (as
`2025-26`) overrides the year the book's dates imply. The answer carries `allowances`,
`adjustments`, `omitted` and `warnings`.

```js
import { deriveItsaAnnualSubmission } from "@diy-accounting-uk/diya-gl";

const { book, lines } = loadBook("my-self-employed-book");
const answer = await deriveItsaAnnualSubmission(book, lines, { taxYear: "2025-26" });
console.log(answer.allowances.annualInvestmentAllowance);
```

### `deriveUkPropertyPeriod(book, lines, { periodStartDate, periodEndDate, residentialFinancialCostsCarriedForward? })`

One period of HMRC's Property Business API (UK property) from a sole trader book. The property
accounts are those whose long code starts `uk-property-`, in the sales and the purchases journals, and the
book's chart names the HMRC field each one feeds with `diya-gl:ukPropertyField` (for example
`"income.periodAmount"` on `uk-property-total-rent`, `"expenses.repairsAndMaintenance"` on
`uk-property-repairs-and-maintenance`). No trade figure reads
these accounts, so one book can hold a trade and property. A book with the field on any other
account is refused, because the trade's figures would count the same lines.

A period inside one tax year is answered, and a period over two is refused. A book whose year ends on
31 March stands for the tax year, as HMRC lets a landlord treat it. The update that opens or closes
the year takes each line of the book's year, also one between 31 March and 5 April that the dates
asked for leave out, and a warning names it.

The function sums the sales and purchases postings on those accounts between the two dates
inclusive, with a credit note taking from its field. A book that is VAT registered counts each line
without its VAT, by the line's own tax code, rate and stated VAT; a book that is not counts the whole
amount. It leaves out proposed and cancelled
lines, and rounds each field once, on its total. The answer carries `income`,
`expenses`, `omitted` (the fields with no figure; they are left out of the body, never sent as
zero), `lines` and `warnings`, and the two below.

A line that would put a wrong amount in the figures stops the answer, with its entry number: a rent in the
purchases journal or a cost in the sales journal, an entry that names a foreign property, and a total under
nil where HMRC takes none (an income, a residential finance cost, an adjustment, an allowance, and any
expense up to 2023-24). An account of the property range with no HMRC field is named in `warnings` with the
amount on it.

- `heldToYearEnd`: the expense lines of a jointly let property that wait for the fourth update. A
  property in `diya-gl:properties` with `jointlyLet` and `expensesAtYearEnd` keeps its expenses out
  of each period but the one that ends on 5 April (31 March for calendar periods). That period
  takes the whole year's, also when it starts on 6 January.
- `oneTotal`: `{ offered, incomeForYear, incomeLimit }`. A landlord can send one total of expenses
  (`expenses.consolidatedExpenses`, account `uk-property-expenses-as-one-total`) when the UK property income of the tax year is
  under £90,000. At the limit `offered` is false, and a line on that account adds a warning.

`residentialFinancialCostsCarriedForward` is the residential finance costs brought forward from last
year. The book does not hold it, so the caller gives it. HMRC takes the one total beside this
figure, beside `residentialFinancialCost` (account `uk-property-residential-finance-costs`) and beside both. The function refuses it
beside any other single expense.

```js
import { deriveUkPropertyPeriod } from "@diy-accounting-uk/diya-gl";

const { book, lines } = loadBook("my-landlord-book");
const answer = deriveUkPropertyPeriod(book, lines, { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" });
console.log(answer.income.periodAmount, answer.expenses.repairsAndMaintenance);
```

### `deriveUkPropertyAnnual(book, lines, { taxYear? })`

The year's adjustments (`balancingCharge`, `privateUseAdjustment`,
`businessPremisesRenovationAllowanceBalancingCharges`) and allowances (`annualInvestmentAllowance`,
`businessPremisesRenovationAllowance`, `otherCapitalAllowance`, `costOfReplacingDomesticItems`,
`zeroEmissionsCarAllowance`) from the postings on the UK property accounts (in the chart of a new book,
`uk-property-private-use-adjustment`, `uk-property-balancing-charge`, `uk-property-replacing-domestic-items`,
`uk-property-plant-and-machinery` and `uk-property-zero-emission-cars`), for the tax year `taxYear` (as `2025-26`; the default is the year
the book's period end falls in). A book whose year ends on 31 March takes 1 April to 31 March. The
property income allowance, `nonResidentLandlord` and
`rentARoom.jointlyLet` are choices and facts about the landlord, not ledger figures; the answer
lists them under `leftToPage`.

### `deriveForeignPropertyPeriod(book, lines, { periodStartDate, periodEndDate, oneTotalOfExpenses?, residentialFinancialCostsBroughtForward? })`

One period of HMRC's Property Business API (foreign property) from a sole trader book. The
book's chart names the HMRC field each foreign property account feeds with
`diya-gl:foreignPropertyField`. Each line on those accounts names its property with
`diya-gl:propertyRef`, and the book lists its properties under `diya-gl:properties`.

HMRC takes a list of entries, and the tax year the period ends in decides their kind:

- Up to 2025-26, one entry for each country, under `countryCode`.
- From 2026-27, one entry for each property, under `propertyId`, which is the property's `hmrcPropertyId`.

The answer carries `entries` (each with `income` and `expenses` in HMRC's names), `entryKey`,
`omitted`, `leftToPage` (whether foreign tax credit relief is claimed), `lines` and `warnings`. A
line that names no property, a property the book does not list, or a UK property is refused, and so
is a property with no HMRC property ID from 2026-27. The message names the entries and what to do.

HMRC takes a property's expenses as single figures or as one total, and one kind for every entry.
`oneTotalOfExpenses: true` adds the single expenses of each entry up to `consolidatedExpenses`. HMRC's
£90,000 limit on the one total is for UK property alone, so `oneTotal` is always `offered` here, with the
`incomeForYear` and an `incomeLimit` of null. A period that holds both a total and single expenses is refused unless one total is asked for. The residential finance costs
stay beside the total, on their own.

The residential finance costs brought forward from last year have no account, so the caller gives
them, by country code up to 2025-26 and by HMRC property ID from 2026-27. A jointly let property
marked `expensesAtYearEnd` keeps its expenses back until the period that ends the year, which takes the
whole year's, and a warning names them. The days of a period and of the year are the ones of
`deriveUkPropertyPeriod`.

```js
import { deriveForeignPropertyPeriod } from "@diy-accounting-uk/diya-gl";

const { book, lines } = loadBook("my-landlord-book");
const { entries } = deriveForeignPropertyPeriod(book, lines, {
  periodStartDate: "2025-04-06",
  periodEndDate: "2025-07-05",
  residentialFinancialCostsBroughtForward: { FRA: 846.13 },
});
console.log(entries[0].countryCode, entries[0].income.rentIncome.rentAmount);
```

### `deriveForeignPropertyAnnual(book, lines, { taxYear? })`

The year's cost of replacing domestic items for each country or property, in the same `entries`,
for the tax year `taxYear` (as `2025-26`; the default is the year the book's period end falls in).
The property income allowance is the landlord's choice, and the foreign property accounts hold no
adjustment and no capital allowance; the answer lists them under `leftToPage`.

### `accountsFacts(results)`

Exported from `@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-engine.js`, beside
`calculateFromDiyaGl`, whose output for a Company book it takes. It returns the lines of the
filed accounts for the year: `frs105`, the micro-entity balance sheet with turnover and profit,
and `frs102`, the Section 1A balance sheet sub-lines and the Format 1 profit and loss account.
Each line is `{ value, concept }`, with `dimension` and `member` where the FRC taxonomy concept
takes one. The values are the published sheets' own, unrounded. An overdrawn directors' loan
account is a current asset (`amountsOwedByDirectors`), not a negative creditor. Rounding to whole
pounds is the filing's to do.

A Company book's `report.json` carries the statement ties among its checks: that the trial
balance builds from the lines (it fails naming the first line the posting rules cannot post, and
the ties do not run), each balance sheet line against the trial balance of the accounts that feed
it, the profit for the year against income less expense, and the closing profit and loss reserve
against the opening reserve, the profit and the dividends declared. `rollchecks.json` from **roll-forward** adds
`openingJournal.retained-earnings`, the retained earnings the new year's opening journal brings forward
against that closing reserve.

## The engine for a browser

`dist/browser/` holds the engine the books page at diya-gl.co.uk runs, for a site that copies it
from a pinned version of this package and does not build the bundle itself:

- `diya-gl-engine.js`, the engine as one ES module, with the schema validators compiled in. It exports the
  filing functions of [the API](#api) too: the VAT return, the two self-employment answers and the four property answers.
- `diya-gl-validators.js`, the same validators as a module of their own: `validateBookV2` to
  `validateBookV5` and `validateLinesV2` to `validateLinesV5`, each checking one book or one line.
- `assets/data/`, the tax year, form layout and filing data the engine reads.
- `schema/`, the published book and lines schemas.

The engine reads its files through a resource loader with `readText(path)` and
`readBinary(path)`. A path that starts with `schema/` is a file under `schema/`, and any other
path is a file under `assets/`. Hand the loader to `loadSchemasFrom(resources)` and
`loadTaxDataForBook(book, { resources })`. Workbook templates are not included. A save that
needs one fetches it from diya-gl.co.uk.

## The format

A diya-gl book's fields are drawn from the XBRL Global Ledger Taxonomy Framework 2015 and
map onto HMRC's SA103S boxes. The two schemas that validate a book are published at
[`/schema/diya-gl-book-v5.schema.json`](https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-book-v5.schema.json)
and
[`/schema/diya-gl-lines-v5.schema.json`](https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-lines-v5.schema.json).
The full field mapping, the check catalogue and the reconciliation evidence behind them are
on the [format spec page](https://diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk/spec.html).

Every XBRL GL name a schema description gives is an element of the 2015 Recommendation; a field
the framework has no element for says `diya-gl:` instead. The English and Welsh standard labels
of every concept in the FRC 2026 taxonomy suite ship in `app/data/frc-concept-labels.json`, keyed
by concept local name. The starting charts' Welsh account names are `STANDARD_CHART_WELSH_NAMES`
in `app/lib/account-classes.js`; a book's own account name stays `accountMainDescription`.

## Provenance

Every book this package writes carries five stamps: the format version, this package's own
version and commit, a hash over the tax-year data applied, and each product's template hash
and reconciliation scorecard. Recalculating an old book either reproduces its `report.json`
byte for byte or names the stamp that differs. Every published release is cut from a commit
whose reconciliation checks passed; the scorecards are on the
[reconciled releases page](https://spreadsheets.diyaccounting.co.uk/reconciliation/releases.html).

## Licence

This package is licensed under the Apache License 2.0. Embed it, ship it, change it. See `LICENSE`
and `NOTICE`.

The diya-gl format itself is an open specification. The two JSON Schemas are Apache-2.0 and the
format text is CC BY 4.0, so you can implement the format in anything with attribution.

The workbook templates are not part of this package. `write-workbook` and the MCP `save_workbook`
tool fetch the template they need from
[diya-gl.co.uk](https://diya-gl.co.uk) the first time they run,
print the terms, and cache it for later runs of the same version. Each later run asks the site
whether the template changed and takes the new one when it did; with no network, the cached copy
serves. The templates are the company's
own work, under the PolyForm Internal Use License 1.0.0 with an additional grant: use them for your
own accounts, or for your clients' accounts if you are an accountant or a bookkeeper, and do not
redistribute them.

This repository does not accept contributions.

Copyright (C) 2006-2026 DIY Accounting Limited.

## Fields added to format version 4

The published schemas allow no field they do not name, so a version of this package refuses a book that holds a field added after it.

- `diya-gl:vatFlatRatePeriods` (in `entityInformation`): the VAT Flat Rate Scheme percentage from each day it changes, for a business that
  joins or leaves the scheme in the period or whose first-year discount ends in it. It stands in place of `diya-gl:vatFlatRatePercent`.
  Versions 1.2.121 and earlier refuse a book that holds it.
- `diya-gl:properties`, `diya-gl:propertyRef` (on a line) and `diya-gl:foreignPropertyField` (on an account): the properties a person
  lets, the property a line belongs to, and the HMRC foreign property field an account feeds. `diya-gl:ukPropertyField` also takes
  `income.rentARoom.rentsReceived`. Versions 1.2.122 and earlier refuse a book that holds any of these.
- `consolidatedExpenses` (in `tax.selfEmployment`): whether the business sends its self-employment expenses to HMRC as
  one total, which needs a turnover under the VAT registration threshold. Versions 1.2.122 and earlier refuse a book that holds it.

## Format version 5: accounts by long code

This package writes every book as `diya-gl/5`, which names each account by a long code: `trade-debtors` in
place of a company's 1300, `fuel` in place of a taxi driver's 5100. A long code means the same thing in every
product. `accountMainDescription` holds the person's own name for the account.
[Section 9.5 of the format document](https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-docs.md) lists
every old number with its long code.

```jsonl
{"entryNumber":"TXN-0001","sourceJournalID":"sales","postingDate":"2025-04-14","accountMainID":"sales-product-a","amount":240,"documentReference":"INV-001","detailComment":"Harbour Cafe"}
```

A book saved by an earlier version is checked against the schema of the version it was saved as, and then
becomes `diya-gl/5`: each account number takes its long code, and no figure changes. An account the product's
chart does not have keeps its number. A book saved before v3 first takes v3's changes: each account states its
class (`diya-gl:accountClass`) and, for a company, the filed accounts concept it feeds
(`diya-gl:summaryConcept`), and the posting status words `draft` and `voided` read as `proposed` and
`cancelled`.

A book in a format later than the ones a version reads is refused with a message that names the format and the
latest one it reads.

## Journal entries and reversal

### `addJournalEntry(book, lines, { lines, documentReference, reason, entryType, reverseOn? })`

Adds one journal entry: two or more journal lines under one document reference whose debits equal
their credits to the penny. The journal lines sharing a reference are one entry, so it refuses a
reference a journal line of the book already carries. The reason is required and is written to each line's `detailComment`.
`entryType` is one of `standard`, `adjusting`, `recurring`, `reclassifying` or `other`. An accrual
or prepayment that is to reverse names the day in `reverseOn`, after the entry's date, and every
line carries it as `diya-gl:reverseOn`.

In a company's book an in-year journal line posts its own debit or credit to its own account, in
the month of its date, and reaches the trial balance, the profit and loss account and the balance
sheet. Prepayments go to `prepayments-and-accrued-income` and accruals to
`accruals-and-deferred-income`. `addJournalEntry` refuses a line on an account a register gives its
figure: the fixed asset accounts, `fixed-asset-purchases` and `fixed-asset-sales` (the asset schedule),
`stock` (the stock count), the bank accounts, `corporation-tax-liability` (the computation), and
`share-capital` and `share-capital-not-paid` (the share register). Such an entry already in a book is listed apart in the trial balance, and the
warning `book-journal-account-takes-journals` names it.

A package written from the book carries the same lines on the Journals sheet of
`Financialaccounts.xlsx`, one row a line from row 19. Column C names the account by a short code:
`PA` is `prepayments-and-accrued-income`, `AC` is `accruals-and-deferred-income`. Each code has
a column of its own, and the workbook's trial balance takes that column's total for each month. A
package that names the accounts by number reads back too. `app/lib/journal-codes.js` holds every code
with its account and its name.

### `reverseEntry(book, lines, { entryNumber, reason })`

Corrects an entry by reversing it rather than editing it. Each line of the entry gets a mirror line
in the same journal with the opposite sign: a sale or purchase becomes a credit note, a journal or
bank line takes the other debit or credit code. Each mirror names the entry it reverses in
`diya-gl:reversesEntry` and carries the reason. The reports and the trial balance go back to their
values before the entry. It refuses an opening balance line, a bad debt written off (`bad-debts-written-off`), a bank
line under any code but DR or CR, a purchase of a fixed asset, and a payroll line.

### `enteredEdit(edit, book, lines, params, { author, today? })`

Runs any line edit and stamps each line it adds or changes with `enteredDate` (today) and
`enteredBy` (the author). The books page passes the signed-in account, or "books page"; the MCP
`edit_lines` tool takes an optional `author`.

### `recordedEdit(edit, book, lines, params, { by, via, reason?, tool?, at? })`

Runs any edit, line or book, and records it as one event at the end of the book's history,
`diya-gl:history`: `seq`, `at` (UTC), `by`, `via` (`books-page`, `mcp`, `cli` or
`hosted:<client>`), `op` (the edit's name), `tool`, `reason`, and the lines added, changed or
removed and the book fields changed, before and after. A line edit's lines are stamped as
`enteredEdit` stamps them. `recordChange({ before, after, op, by, via, ... })` records a change
made some other way, such as an undo (`op` `restore`). `historyOf(book, { from, to, entryNumber,
op })` reads the events back; the MCP `history` tool gives them, or with `kind` `adjustments`
`yearEndAdjustments(book, lines)`: each adjusting journal entry with its workings and approval.

`removeLine` needs a reason and keeps the record: a posted line is reversed and stays, and only a
proposed line, or one with no opposite form such as a payroll line, is taken out.
`closePeriod(book, lines, { periodStart, periodEnd, closedDate, reason })` locks a period's lines
as a filing does, until `reopenPeriod`. `approveEntry(book, lines, { entryNumber, approver })`
marks a line or its whole journal entry approved; a change to its figures takes the mark off, and
the book check `book-large-unapproved` warns on a journal entry or payment at or above
`diya-gl:controls.approvalThreshold` with no mark. `setEntryWorkings` and `addJournalEntry`'s
`workings` keep the calculation behind an adjustment.
`lastChange(book)` names the change Undo would put back, and `undoLastChange(book, lines, { by,
via })` puts it back from the history alone and records the undo; `edit_lines` runs it as the
edit `undoLastChange`, and `history` with `kind` `last` gives the change.
`addReceiptLine` adds a purchase read from a receipt photo, proposed, with its cost kind and a
confidence for each field read, and `confirmReceiptLine` posts it with the person's corrections.
`attachDocument(book, lines, { entryNumber, document })` lists a source document on a line in
`diya-gl:documents`, `detachDocument` takes it off, and `documentsByEntry(lines)` lists them by
entry (`app/lib/diya-gl-documents.js`). `documentFromBytes`, `readDocumentFiles`,
`writeDocumentFiles` and `verifyDocuments` in `app/lib/diya-gl-documents-files.js` build the
reference from the file's bytes and keep the files under `documents/` beside the book.
`bankReconciliation(book, lines, { account, date, statementBalance })` sets a bank account against
its statement with the open items between them; `markCleared` marks the lines a statement shows,
and `signOffBankReconciliation` records a month's reconciliation and closes the month.
`vatControlAccount` and `controlAccounts` read a Company's VAT account and control accounts
(`app/lib/diya-gl-reconcile.js`).

### `recordFiling(book, lines, { kind, periodStart, periodEnd, filedDate, reference?, figures?, revises? })`

Records a filing in the book's register, `diya-gl:filings`, and returns the new book. `kind` is
`vat`, `accounts` or `ct600`; a VAT filing's `figures` are `box1` to `box9`, and an accounts
filing's are the lines of the regime filed, which `accountsFilingFigures(accountsFacts(results),
"frs105" | "frs102")` gives. It refuses a second filing of the same kind whose period overlaps one
already recorded, except revised accounts or an amended Company Tax Return for the same period
whose `revises` (`{ filedDate, reference? }`) names the current filing it revises. `filingsOf`
answers each period's current filing, and `filingHistoryOf` every filing recorded. The MCP
`edit_lines` tool takes it as a book edit.

A filing locks the lines it was made from. A VAT filing locks the sales and purchases lines its
return reads; an accounts filing locks every line dated in its period. Every edit refuses to change
or remove a locked line, or to add a line in a locked period, and names the filing. The correction
is `reverseEntry` with `postingDate` set to a day in a period still open, then the replacement
entry in that period. The books page offers the reversal when an edit is refused.

Two warnings read the filed VAT returns: `book-vat-filed-return-changed` re-derives each one and
names each box the book no longer gives, and `book-vat-control-differs-from-filed` ties the VAT
control account (`vat-liability`) at the end of the latest filed period to the opening balance, plus box 5 of
each filed return, less the payments to HMRC coded RV, within a penny per return. The second runs
only when the filed returns cover every quarter from the book's first day.

### Validation of a book marked `diya-gl/3` or later

`validateBook` and `validateLines` hold a book marked `diya-gl/3` or later to two more rules: a Company
book's journal entries (the journal lines sharing a `documentReference`) balance to the penny, and
the book's `defaultCurrency` and each line's `amountCurrency` are `GBP`. Each error names the entry,
the line or the field. A book saved as v2 is checked as before. `reverseEntry` on a journal line
reverses every line of its entry, and `postingDate` dates the mirror lines.

### Recording a filing on the books page

A company's books page records a filing two ways, each through `recordFiling` once the customer
confirms. A link whose fragment is `#filing=<base64url of UTF-8 JSON>` carries
`{ kind, period: { periodStart, periodEnd }, filedDate, reference, figures }`, a VAT filing's
figures being `box1` to `box9`; the page shows the filing, and for a VAT return each box that
differs from the return the book derives for that period, before the customer records or declines
it. The fragment never reaches a server, and the page reads it by the rules of the Submit handoff:
32 KB at most, text cut at 200 characters, numbers only in the figures. The Book tab's "Record a
filing made elsewhere" form takes the kind, period, filed date, reference and, for a VAT return,
the nine boxes.

## Lines that are not posted, and bank statement balances

A line whose `postingStatus` is `proposed` or `cancelled` stays in the book and leaves every total:
the report, the VAT return and the trial balance read the book without it, and the book check
`book-posting-status-counted` names it.

### `setStatementBalance(book, lines, { account, date, balance })`

Records the balance a bank statement shows for a bank account at the end of a day, in the book's
`diya-gl:statementBalances`. In a Company book the warning `book-bank-statement-differs` names each
statement balance that differs from the books by a penny or more. The MCP `edit_lines` tool offers it.

## Payroll: the pay-run fields, the registers and the payroll accounts

A payroll line may carry the pay-run fields of a Full Payment Submission, each optional and
refused on any other line: the tax period (`diya-gl:taxMonth` or `diya-gl:taxWeek`,
`diya-gl:earningsPeriods`), the tax code operated and its basis (`diya-gl:taxCode`,
`diya-gl:taxCodeBasis`), the NI category letter (`diya-gl:niCategory`), the student and
postgraduate loans, both pension contributions, salary sacrifice, the seven statutory pay
fields, payrolled benefits and their Class 1A NI, other deductions, and `diya-gl:yearToDate`, the
year-to-date figures as filed. Net pay is gross pay less income tax, employee NI, both loans, the
employee's pension contribution and other deductions. The employees register adds the fields a
submission needs: the employee's identity (`nationalInsuranceNumber` in HMRC's format,
`dateOfBirth`, `address` and `gender`), leaving date, student loan plan, postgraduate loan,
pension, director's NI method and appointment, hours band, irregular payment, starter declaration
and the tax year to date. The book adds `employerPaymentSummaries`, one item per Employer Payment
Summary sent. The warning `book-employee-identity-for-rti` names each employee paid through RTI
(a payroll line names them with its `diya-gl:taxMonth` or `diya-gl:taxWeek`) whose identity is
incomplete. A book that holds the identity fields carries that personal data in every copy.

Six more warnings read the pay runs: `book-payroll-line-balances` (gross pay is net pay plus every
deduction), `book-payroll-statutory-within-gross`, `book-payroll-tax-period` (the tax month or week
the payment date falls in, of the kind the pay frequency uses), `book-payroll-year-to-date-agrees`
(the filed year to date against the tax year's lines), `book-payroll-register-complete` (the loan
plan, pension, director's NI method and leaving date a line needs) and `book-payroll-eps-matches`
(each summary's reclaim, Employment Allowance and CIS suffered against the book).

In a company's book a payroll line debits wages, the employer's NI and Class 1A, and the employer's
pension (`employers-pension`), and credits PAYE (`paye-and-ni-liability`) with income tax, both NI figures, Class 1A
and both loans, `pension-contributions-due` with both pension contributions, `wage-deductions-due`
with other deductions, and `net-wages-due` with net pay. Each Employer Payment
Summary posts its increase over the one before it: statutory pay recovered against PAYE and
`statutory-pay-recovered`, CIS deductions suffered against PAYE and CIS (`cis-liability`), and, once a
summary claims the Employment Allowance, each tax month's employer NI against PAYE until the
year's allowance is spent. The loans fill the student loan column of the Payslips workbook.

### `changePayrollLine(book, lines, { entryNumber, grossPay?, incomeTax?, employeeNI?, employerNI?, employeeID?, ... })`

Changes one payroll line. It also takes every pay-run field, named without the `diya-gl:` prefix;
a field named as `null` comes off the line. Net pay is recomputed from what the line ends up with.
