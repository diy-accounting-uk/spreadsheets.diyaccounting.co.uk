---
title: DIY Accounting Company Accounts User Guide
product: ltd
taxData: ltd
docs: Company Accounts User Guide
videos:
  ltd-filing-vat: vat-from-excel-company
  ltd-filing-accounts: accounts-and-tax-from-excel-company
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# DIY Accounting Company Accounts User Guide {#ltd-user-guide}

The Company package keeps the records of a UK limited company in linked Excel workbooks. You enter sales, purchases and bank lines. The workbooks post the double entries, and produce monthly profit and loss accounts, debtor and creditor lists, quarterly VAT returns, the published accounts, the Corporation Tax computation and the figures for the Company Tax Return.

Corporation Tax is worked out at the small profits rate, the main rate, or the main rate less marginal relief, whichever the company's profits call for (see [Corporation Tax](#ltd-corporation-tax)).

## Contents {#ltd-contents}

- [The worked example](#ltd-worked-example)
- [Before you start](#ltd-before-you-start)
- [Set up the company](#ltd-company-setup)
- [VAT](#ltd-vat)
- [Sales](#ltd-sales)
- [Purchases](#ltd-purchases)
- [Expenses claim form](#ltd-expenses-claim-form)
- [Cash and bank](#ltd-cash-and-bank)
- [Payroll](#ltd-payroll)
- [Directors](#ltd-directors)
- [Fixed assets](#ltd-fixed-assets)
- [Year end](#ltd-year-end)
- [The accounts](#ltd-financial-accounts)
- [Corporation Tax](#ltd-corporation-tax)
- [The Company Tax Return (CT600)](#ltd-ct600)
- [Filing](#ltd-filing)
- [Start Next Year's Workbook](#ltd-next-year)
- [Sales invoices](#ltd-sales-invoice)
- [What the workbooks do not do](#ltd-scope)
- [Contact Information](#ltd-contact-information)

## The worked example {#ltd-worked-example}

The examples in this guide follow Curdwell Cheese Ltd, a cheese shop in Settle that sells to the public over the counter and delivers to cafes. The company and every name in it are made up. Its year runs from 1 April 2026 to 31 March 2027, on the Company package for a 31 March 2027 year end, so its month tabs run `Apr` to `Mar`. The example grows in three steps:

| Step | What the company does | Turnover | Profit before tax | Corporation Tax |
|---|---|---:|---:|---:|
| L5 | Incorporates. One director, paid through payroll. Not registered for VAT. A final dividend. | 89,950 | 13,856.20 | 2,696.52 |
| L6 | Registers for VAT. Sells zero-rated cheese and standard-rated wine and kitchenware. | 117,140 | 24,372.20 | 4,653.52 |
| L7 | Takes on a second director and a shop assistant, fits out the shop, buys a van and a car, sells the old van, and closes with year-end journals. | 179,500 | 16,518 | 871.72 |

Each step opens on the closing figures of the step before. Download a step's workbooks, filled in for the whole year, and open them beside this guide. The README in each download lists the figures to expect. The same step opens as a DIYA-GL book on diya-gl.co.uk:

| Step | Workbooks | DIYA-GL book |
|---|---|---|
| L5 | [Filled workbooks of L5](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l5.zip) | [L5 on diya-gl.co.uk](https://diya-gl.co.uk/ltd.html?example=cheese-shop-l5) |
| L6 | [Filled workbooks of L6](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l6.zip) | [L6 on diya-gl.co.uk](https://diya-gl.co.uk/ltd.html?example=cheese-shop-l6) |
| L7 | [Filled workbooks of L7](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l7.zip) | [L7 on diya-gl.co.uk](https://diya-gl.co.uk/ltd.html?example=cheese-shop-l7) |

## Before you start {#ltd-before-you-start}

### Package contents {#ltd-package-contents}

| File | What it holds |
|---|---|
| `Financialaccounts.xlsx` | The opening balance sheet, trial balance, monthly and published accounts, Corporation Tax, CT600, wages, stock, journals and the Admin settings |
| `Sales.xlsx` | A tab for each month's sales, with the opening and closing debtors |
| `Purchases.xlsx` | A tab for each month's purchases, with the opening and closing creditors |
| `Currentaccount.xlsx`, `Savingaccount.xlsx`, `Creditcardaccount.xlsx`, `Cashaccount.xlsx` | A tab for each month's receipts and payments in each account |
| `Vatreturns.xlsx` | Five quarterly VAT returns |
| `Payslips.xlsx` | Payslips for the employees and directors |
| `Fixedassets.xlsx` | The fixed asset schedule, depreciation and capital allowances, hire purchase, intangible assets, leases and loans |
| `Companysecretary.xlsx` | Board minutes and the statutory registers |
| `Salesinvoice.xlsx` | A sales invoice template |
| `expensesform.xlsx` | Twelve monthly expense claim forms |
| `Dividend Voucher.docx` | A dividend voucher to complete for each shareholder |
| `Company Accounts User Guide.pdf` | This guide |
| `Payslip User Guide.pdf` | The guide to the Payslips workbook |

### Keep the files together {#ltd-linked-files}

The workbooks read each other's figures through 22 links. Keep all of them in one folder, with the names they came with. Rename none of them. To move the folder, close Excel first and move the folder as a whole. A workbook opened from another folder shows the last figures it read and stops following your changes.

### Choose the package and its dates {#ltd-dates}

Download the package whose name carries your company's year end, for example `GB Accounts Company 2027-03-31 (Mar27)`. Every package works the same way. Only the month names and the dates change.

The first month tab of `Sales.xlsx`, `Purchases.xlsx`, the four bank workbooks and `Payslips.xlsx` is the month after the year end. A 31 March year end runs `Apr` to `Mar`. A 30 June year end runs `Jul` to `Jun`. The expenses claim form numbers the same twelve months from `Month 01` to `Month 12`, so `Month 01` is always the first month of the year.

The year end also sets when the accounts, the Corporation Tax and the Company Tax Return are due[^REF343][^REF793][^REF616]:

{{table ltd-year-ends}}

A company's first accounts are due 21 months after it was registered, if that falls later than the date above[^REF342]. A VAT return is due one calendar month and seven days after its quarter ends; `VATQtr1!G7` shows the date for the quarter you select[^REF120].

For Curdwell Cheese Ltd, with a year end of 31 March 2027, the accounts are due at Companies House by 31 December 2027, the Corporation Tax by 1 January 2028 and the Company Tax Return by 31 March 2028.

### Which cells take input {#ltd-protection-and-parameters}

No sheet is protected. Type only in the cells this guide names. Every other cell holds a formula that the workbooks need.

- Enter dates as DD/MM/YY. Excel does not read dd.mm.yy as a date.
- Sales and purchases take 296 lines a month, rows 5 to 300. Each bank and cash tab takes 195 lines a month, rows 6 to 200. A line below the last row is left out of the totals.
- The Admin sheet of `Financialaccounts.xlsx` holds the year end (`Admin!F21`), the accounts framework (`Admin!F23`), the VAT rate (`Admin!M19`, `Admin!M21`), the number of associated companies (`Admin!P14`) and the mileage rates (`Admin!O16`, `Admin!O17`). The package sets them for its year end. Change only the ones this guide tells you to.

### Back up {#ltd-back-up}

Copy the whole folder somewhere else at least once a week: another drive, a cloud folder, or an email to yourself.

### Month end {#ltd-month-end}

At the end of each month, work through this list. It names April's cells: every month's tab has the same ones.

1. Enter every line of each bank, savings, credit card and cash statement on the month's tab. See [Cash and bank](#ltd-cash-and-bank).
2. Type each statement's closing balance in cell A3 of its tab. `Apr!A4` must read 0.
3. Check that `Apr!A1` reads 0 on the month's tabs of `Sales.xlsx` and `Purchases.xlsx`. Another figure means that a line has no code letter.
4. Read the amounts still unpaid: column L of both tabs. Ask for the late payments.
5. Run the payroll, and pay HMRC the month's PAYE and NI. See [Payroll](#ltd-payroll).
6. If a VAT quarter ends, read the return and file it. See [VAT returns by spreadsheet drop](#ltd-filing-vat).
7. Check the [director's loan account](#ltd-directors-loan), `TrialBalance!EJ39`. A plus figure means that the director owes the company money.
8. Check that `TrialBalance!EJ91` reads 0, and read the month's column on `MnthP&L`. Then back up the folder.

## Set up the company {#ltd-company-setup}

### Corporate details {#ltd-corporate-details}

The workbooks print the company's details on the accounts, the CT600 and the payslips.

Where: `Financialaccounts.xlsx`, tab `OpenAccounts`.

Do:

1. Type the company name in `OpenAccounts!E2`: Curdwell Cheese Ltd.
2. Type the company number in `OpenAccounts!E3`: 29999999.
3. Type the telephone number in `OpenAccounts!E4` and the directors' names in `OpenAccounts!E5` and `OpenAccounts!E6`: Rosa Curdwell.
4. Type the registered office in `OpenAccounts!J3` to `OpenAccounts!J5` and its postcode in `OpenAccounts!N6`: 4 Tanners Yard, Market Place, Settle, BD24 9ZZ.
5. Type the Corporation Tax reference from HMRC's CT603 notice in `OpenAccounts!O3`: 2345678901.
6. Type the company's principal activity in `OpenAccounts!E8`.

![OpenAccounts tab in step L5: the company's name, number, telephone number, director, registered office, tax reference and principal activity](screenshots/open-accounts.png)

Check: the company name shows at the top of `CorporationTax` and `CT600`.

### Opening balance sheet {#ltd-opening-balance-sheet}

The opening balance sheet carries last year's closing balances into this year. A new company starts from its share capital alone. Curdwell Cheese Ltd took over the sole trader's shop on its first day, so it starts from the shop's closing figures.

Where: `OpenAccounts`, column E, with the analysis in columns G to R.

Do, with the L5 figures:

1. Type the cost of the fixed assets by class in `OpenAccounts!G13` to `OpenAccounts!L13` and their depreciation to date in `OpenAccounts!M13` to `OpenAccounts!R13`: plant 1,200 and 360, computers 900 and 684, motor vehicles 7,500 and 7,500. Type the net book value in `OpenAccounts!E13`: 1,056.
2. Type the stock in `OpenAccounts!E15` (7,900) and the trade debtors in `OpenAccounts!E16` (780). Prepayments and accrued income go in `OpenAccounts!E17`.
3. Type each bank balance in row 18, `OpenAccounts!G18` to `OpenAccounts!J18` (current account 62,673.56, cash 150), and their total in `OpenAccounts!E18` (62,823.56). Type an overdrawn account as a negative number.
4. Type the trade creditors in `OpenAccounts!E20` (4,260), and any Corporation Tax owed in `OpenAccounts!E24`, pension contributions due in `OpenAccounts!E25`, PAYE, VAT and CIS owed in `OpenAccounts!G26` to `OpenAccounts!I26` with their total in `OpenAccounts!E26`, and accruals and deferred income in `OpenAccounts!E27`.
5. Type the director's loan account in `OpenAccounts!E30`, as a positive number when the company owes the director (68,199.56) and a negative number when the director owes the company.
6. Type the share capital in `OpenAccounts!E33` (100) and the retained profit in `OpenAccounts!E34`.
7. Type last year's profit and loss account in rows 43 to 84. The published accounts print it as the comparative year. L5 is the company's first year, so it leaves them empty.

![OpenAccounts tab in step L5: the opening balance sheet, with the fixed assets by class, the two bank balances, the director's loan account and an accuracy check of 0.00](screenshots/open-accounts-balance-sheet.png)

Check: `OpenAccounts!E37` reads 0. `OpenAccounts!B13`, `OpenAccounts!B18` and `OpenAccounts!B26` read 0 when the analysis in columns G to R adds up to column E.

When `OpenAccounts!E37` is not 0, the balance sheet does not balance: the figure is the difference to find.

**From this year's workbooks to next year's.** [Start Next Year's Workbook](#ltd-next-year) gives the closing cell behind each opening cell.

**From the accounts filed at Companies House.** When last year's accounts are on the public register, the download page can fill in this sheet:

1. Open the [download page](https://spreadsheets.diyaccounting.co.uk/download.html?product=Company) with the product Company.
2. Type the company's name or number under "Find your company to see its year ends" and select "Find company".
3. Select your company, then the period to keep records for.
4. Select the button that starts with "Generate". Choose a donation, or "Download without donating".

The package holds the company's name, number and registered office, its directors, and the opening balance sheet from the last filed accounts. The page lists what to check. When it cannot read the filed accounts it says so, and you type the sheet as above. Check each opening figure against your own records. The filed accounts name no unpaid invoice and no fixed asset, so list those yourself.

### Opening fixed assets {#ltd-opening-fixed-assets}

Where: `Fixedassets.xlsx`, tab `Schedule`, the section headed EXISTING FIXED ASSETS.

Do: for each asset, type its date, description, cost, depreciation to date and tax written down value on a row of its class. L5 puts the till on the Plant & Machinery rows (14 to 21), the computer on the Computers rows (33 to 40) and the van on the Vans & Lorries rows (50 to 54).

| Class | Rows |
|---|---|
| Land & Property | 8 to 10 |
| Plant & Machinery | 14 to 21 |
| Fixtures & Fittings | 25 to 29 |
| Computers | 33 to 40 |
| Motor Vehicles - Cars | 44 to 48 |
| Motor Vehicles - Vans & Lorries | 50 to 54 |

Check: the total row of each class names the class, at `Schedule!B11`, `Schedule!B22`, `Schedule!B30`, `Schedule!B41` and `Schedule!B55`. It reads "Check Opening Balance Sheet figures agree" when the class's cost less depreciation differs from its figures in `OpenAccounts!G13` to `OpenAccounts!R13`.

### Opening debtors and creditors {#ltd-opening-debtors-creditors}

Where: `Sales.xlsx`, tab `OpeningDebtors`; `Purchases.xlsx`, tab `OpeningCreditors`.

Do: list each invoice still unpaid at the start of the year, one a row from row 5, with the date, the name and the amount. Record its payment on the month tab of the bank workbook that received or paid it, with code DR or CR.

Check: `OpeningDebtors!F1` equals `OpeningDebtors!C1`, which reads the trade debtors from `OpenAccounts!E16`. `OpeningCreditors!F1` equals `OpeningCreditors!C1`, which reads the creditors from the opening balance sheet.

### Accounts framework {#ltd-accounts-framework}

A small company files either micro-entity accounts or small company accounts. `Admin!F23` holds the choice: FRS 105 for micro-entity accounts, or FRS 102 Section 1A for small company accounts. The package starts on FRS 105. With FRS 102 Section 1A, `CorporationTax!K43` adds a provision for deferred tax and the published accounts carry it. A company is small if it has any two of a turnover of £15 million or less, £7.5 million or less on its balance sheet, and 50 employees or less[^REF653]. The filing for each choice is in [Accounts to Companies House](#ltd-filing-accounts).

### Interest received {#ltd-interest-received}

Banks pay interest without deducting tax[^REF797], so the workbook taxes interest as it is received. Record it on the bank tab with code K. Only interest received after tax was taken off it needs an X in `OpenAccounts!P8`: the workbook then grosses it up for Corporation Tax and deducts the tax already paid.

### Associated companies, franked income and losses {#ltd-associated-companies}

- Type the number of companies associated with yours in `Admin!P14`. Each one lowers the limits at which marginal relief starts and ends[^REF795].
- Type dividends received from other UK companies, franked investment income, in `OpenAccounts!Q6`. They are not taxed, but `CorporationTax!K30` adds them to the profits to test the marginal relief limits.
- Type trading losses brought forward from earlier years in `OpenAccounts!Q5`. `CorporationTax!K26` sets them against this year's profit.

Curdwell Cheese Ltd has none of the three.

## VAT {#ltd-vat}

### VAT settings {#ltd-vat-settings}

Where: `Admin!M19` holds the VAT rate for the first part of the year and `Admin!M21` the rest; the package sets both to 20. The first month's `Apr!G2` in `Sales.xlsx` reads it, and `Purchases.xlsx` follows.

Do:

- A company that is not registered for VAT types 0 in `Admin!M19` and `Admin!M21`. L5 does this: its sales and purchases are entered at their full value with no VAT.
- A VAT registered company leaves them at 20. L6 registers from the start of its year.
- A zero-rated or exempt line carries no VAT. Type 0 over the formula in column G of that line. Cheese is food, which is zero-rated; wine and kitchenware are standard-rated[^REF799]. In L6, the week's cheese takings on 4 April, 1,480 coded A, have 0 in `Apr!G5`; the same week's wine, 240 coded B, keeps the formula in `Apr!G6`, which works out 40.

Check: the VAT return for the quarter shows the VAT on the standard-rated lines only. For L6's quarter to 30 June 2026, box 1 is 910 on sales of 28,200.

### Flat Rate Scheme {#ltd-vat-flat-rate}

A company whose VAT taxable turnover, before VAT, is expected to be £150,000 or less can join the Flat Rate Scheme[^REF012]. It pays HMRC a fixed percentage of its gross turnover and reclaims no VAT on purchases.

Do: type the flat rate percentage in `Apr!G4` of `Sales.xlsx`, on the first month tab. The other months follow, and `Purchases.xlsx` stops taking input VAT.

The scheme still lets a company reclaim the VAT on a single capital purchase of £2,000 or more including VAT[^REF084]. The workbook has no place for that claim: add it to box 4 of the VAT return yourself.

### VAT cash accounting {#ltd-vat-cash-accounting}

A company with VAT taxable turnover of £1.35 million or less can account for VAT when it is paid, not when it is invoiced[^REF026].

Do: during the year, enter each sale and purchase in the month it is paid. At the year end, enter every invoice still unpaid on the last month's tab, so the accounts include all the year's sales and purchases. Those invoices then fall into the next VAT quarter after they are paid, not this one: take their VAT out of the last return of the year yourself.

## Sales {#ltd-sales}

Record every sale and other income on the month tab of `Sales.xlsx`, except bank interest, which goes on the bank tab.

![Sales Apr tab in step L5: five sales from row 5, each with its date, customer, reference, description, code letter A, value and the amount received](screenshots/sales-apr.png)

Where: `Sales.xlsx`, the month's tab, one line a sale from row 5.

| Column | Entry |
|---|---|
| A | Date of the sale |
| B | Customer |
| C | Invoice number or reference |
| D | Description |
| E | Code letter, from the drop-down |
| F | Value including VAT |
| G | VAT: worked out. Type 0 over it for a zero-rated or exempt line |
| H | Value before VAT: worked out |
| J | How it was paid, for your own information |
| K | Amount received, when the sale was paid on the day |
| V, W | CIS tax deducted by the customer, and its certificate reference, for a subcontractor |

| Code | Meaning |
|---|---|
| A | Sales of product A |
| B | Sales of product B |
| C | Sales of product C |
| D | Other income |
| G | Investment grants |
| O | A bad debt written off |
| FS | A fixed asset sold |

Do, with L5's first line: on `Apr`, type 04/04/26, Shop takings, TILL-01, Week's cheese sales over the counter, code A, 1,330 in column F and 1,330 in column K.

Check: `Apr!A1` reads 0. A figure there means a line has no code letter, or a code the sheet does not know: the cell's message says to check the code letters.

A sale paid later stays in column L, Sales Value not yet received, until its payment is entered on the bank tab with code DR. At the year end, list the sales still unpaid on the `ClosingDebtors` tab.

## Purchases {#ltd-purchases}

Record every purchase and expense on the month tab of `Purchases.xlsx`, except bank interest and charges, which go on the bank tab.

![Purchases Apr tab in step L6: five purchases from row 5, each with its date, supplier, reference, description, code letter, value, VAT and the amount paid. Only the wine carries VAT](screenshots/purchases-apr.png)

Where: `Purchases.xlsx`, the month's tab, one line a purchase from row 5. Columns A to K are as on the sales tabs.

| Code | Meaning |
|---|---|
| S | Materials and goods for resale |
| C | Subcontractors |
| O | Other direct costs |
| D | Directors' pay not through PAYE |
| W | Employees' pay not through PAYE |
| R | Rent and rates |
| P | Light and heat |
| T | Distribution and transport |
| Q | Equipment, tools and plant hire |
| M | Repairs and maintenance |
| U | Consumable materials |
| A | Advertising and promotion |
| G | Telephone, postage and stationery |
| H | Travel and hotels |
| V | Motor vehicle expenses |
| N | Insurance |
| F | Leasing charges |
| L | Legal and professional fees |
| Y | Charitable donations |
| Z | Goodwill |
| FA | A fixed asset bought |
| E | Business entertainment |

Every code is in the drop-down of column E, entertainment included. The Corporation Tax computation adds entertainment back to the profit, because it is not allowed for tax (`CorporationTax!K10`).

Column AK, Contractors, takes the CIS tax a contractor deducted from your company's invoice, with the certificate number in column AL.

Do, with two of L6's lines on `Apr`: 03/04/26, Dan Okafor, DO-001, Week's deliveries, code C, 120, with 0 in column G because he is not registered for VAT; 10/04/26, Brackwater Wines, BW-301, Wine for resale, code S, 1,080, which keeps the formula in column G and works out 180 of VAT.

Check: `Apr!A1` of `Purchases.xlsx` reads 0.

## Expenses claim form {#ltd-expenses-claim-form}

`expensesform.xlsx` holds one claim form a month, `Month 01` to `Month 12`, for the expenses a director or an employee paid personally. Enter each expense with its type and VAT, and the business miles driven in their own car or van. The form pays the miles at the approved mileage rate in `Month 01!C30`, and each later month takes the rate of the month before[^REF199][^REF200]:

{{rates ltd-mileage}}

The rate rose from 45p to 55p on 6 April 2026. The workbook uses one rate for the whole period, set by the financial year in which the period ends. To claim the months that end before 6 April 2026 at 45p, type 0.45 in cell C30 on sheet Month 01, then type 0.55 in cell C30 on the sheet of the first month from April 2026. The table in [Choose the package and its dates](#ltd-dates) gives that month as `Month nn` for each year end. The note under the mileage line on each sheet names both sheets. Business miles driven on 1 to 5 April 2026 belong to the April 2026 sheet, which claims 55p, but the rate on those five days was 45p: reduce that month's claim by 10p for each of those miles. This applies to every period that holds April 2026, including a year that starts on 1 April 2026.

Pay the claim from the bank, and enter the payment on the purchases tab under the expense codes the form shows.

## Cash and bank {#ltd-cash-and-bank}

![Current account, Apr tab in step L5: the opening balance of 62,673.56 and three receipts from row 6, before the statement's balance is typed in A3](screenshots/bank-current.png)

![Current account, Apr tab in step L5: four payments from row 6, each with its date, payee, reference, code letter and amount](screenshots/bank-current-payments.png)

Each of the four account workbooks has a tab a month. Receipts go on the left, from column A; payments on the right, from column S of the bank workbooks and column P of the cash workbook. One line a statement entry, from row 6.

### Bank reconciliation {#ltd-bank-reconciliation}

| Cell | Entry |
|---|---|
| A1 | The opening balance. Type it on the first month only; later months carry it forward |
| A2 | The closing balance, worked out |
| A3 | The balance on the bank statement at the month end |
| A4 | The difference, worked out |

![Current account, Apr tab in step L7: the closing balance and the statement's balance are both 13,647.84, so the difference is 0.00](screenshots/bank-reconciliation.png)

Check: `Apr!A4` reads 0 and `Apr!B4` says the bank and the statement balance. For L5's current account the year opens at 62,673.56.

### Code letters {#ltd-bank-codes}

A transfer between the company's own accounts takes the code of the other account: BB for the current account, BS for savings, BD for the credit card and BC for cash. Enter it on both accounts.

| Workbook | Receipt codes | Payment codes |
|---|---|---|
| Currentaccount | BS BD BC DR K LDR LCR RV RC DL X | BS BD BC CR W B J LDR LCR RP RV RC RT DV DL X PN |
| Savingaccount | BB BD BC DR K LDR LCR RV RC DL X | BB BD BC CR W B J LDR LCR RP RV RC RT DV DL X PN |
| Creditcardaccount | BB BS BC DR K LDR LCR RV RC DL X | BB BS BC CR W B J LDR LCR RP RV RC RT DV DL X PN |
| Cashaccount | BB BS BD DR K LDR LCR DL | BB BS BD CR W B J LDR LCR RP RV RC RT DV DL PN |

| Code | Receipt | Payment |
|---|---|---|
| DR | From a customer for a sale on the sales tabs | |
| CR | | To a supplier for a purchase on the purchases tabs |
| K | Interest received | |
| J | | Interest paid |
| B | | Bank charges |
| W | | Net wages paid |
| LDR | A long-term debtor repaying | A long-term loan made |
| LCR | A long-term loan received | A long-term loan repaid |
| RV | A VAT repayment from HMRC | VAT paid to HMRC |
| RC | A CIS repayment from HMRC | CIS paid to HMRC |
| RP | | PAYE and NI paid to HMRC |
| RT | | Corporation Tax paid |
| DV | | A dividend paid |
| DL | Money a director puts into the company | Money a director takes out |
| X | A contra: a receipt and a payment that cancel in the month | |
| PN | | Pension contributions paid to the pension scheme |

Check: `Apr!E1` and `Apr!W1` of a bank workbook read 0. A figure there means a receipt or a payment has no code letter, or one the account does not take. The cash workbook's payment check is `Apr!T1`.

## Payroll {#ltd-payroll}

`Payslips.xlsx` works out each payslip and passes the totals to `Financialaccounts.xlsx` through the WagesInterface sheet. Its tabs are `Employee` for each person's details, a tab a month, `Payslips` to print, `Payment` and `Admin`. The `Payslip User Guide.pdf` in the package explains them. Keep `Payslips.xlsx` in the same folder as the other workbooks.

A company that runs payroll elsewhere types each month's totals on the WagesInterface sheet instead:

| Column | Entry |
|---|---|
| C | Gross pay |
| D | Income Tax deducted |
| E | Employees' NI deducted |
| F | Other deductions: the employee's pension and anything paid to a third party |
| G | Net pay, worked out |
| H | Employer's NI |
| I | Statutory pay recovered from HMRC |
| M | Student and postgraduate loans deducted |
| N | Employer's pension contributions |
| O | Employer's Class 1A NI |
| P | Employment Allowance used |
| Q | CIS deductions suffered, set off against PAYE |

Rows 4 to 15 are the employees and rows 17 to 28 the directors. Pay the net wages from the bank with code W, and PAYE, NI, student loans and Class 1A to HMRC with code RP. Both pensions stay owed to the pension scheme until a payment coded PN clears them.

In L5, Rosa Curdwell is the only employee: 1,048 a month, with employer's NI of 94.65. A company whose one director is its only employee cannot claim the Employment Allowance[^REF800]. In L7 the company employs a shop assistant too, so it claims the allowance and pays no employer's NI to HMRC that year. Owen Garsdale, the second director, has his NI worked out on his earnings for the year to date, whatever his pay period[^REF352].

## Directors {#ltd-directors}

### Dividends {#ltd-dividends}

A company pays dividends out of its profits available for distribution: the retained profits less any losses. It must not pay more[^REF056]. The directors declare a dividend at a board meeting, minute it, and give each shareholder a voucher[^REF143].

Where: `Companysecretary.xlsx`, tab `Boardmeeting`; the bank tab; `Dividend Voucher.docx`.

Do, with L5's final dividend of 4,000:

1. Type the date of the meeting in `Boardmeeting!F2` (15/03/27) and the dividend in `Boardmeeting!E4` (4,000).
2. Enter the payment on the bank tab of the day it is paid, `Mar` of `Currentaccount.xlsx`, with code DV.
3. Complete a voucher for each shareholder from `Dividend Voucher.docx`: the company's name, the shareholder's name and shares, the date of the meeting, the date paid and the amount. A voucher shows no tax credit: dividend tax credits ended on 6 April 2016[^REF141].

Check: the published profit and loss account shows dividends of 4,000, and the profit after tax less the dividend is the retained profit for the year. The DIYA-GL book's `dividend_reserves` check sets each dividend against the reserves on the day it was declared.

### Director's loan account {#ltd-directors-loan}

Money a director takes out of the company that is neither pay nor a dividend is a loan from the company. Money a director puts in, or pays on the company's behalf, is a loan to it.

Do: enter each on the bank tab with code DL: a receipt when the director pays in, a payment when the director takes out. Type the opening balance in `OpenAccounts!E30`.

In L5, the company owes Rosa Curdwell 68,199.56 at the start, the value of the shop she brought in. It repays her in twelve payments coded DL, so the account closes at nil. In L7 she draws 300 a month, coded DL, and the account closes with her owing the company 3,600.

The rule: when a director still owes the company money nine months after the year end, the company pays tax on the loan at the dividend upper rate for the tax year it was made, 35.75% from 6 April 2026, reported on the supplementary page CT600A[^REF796]. The company reclaims the tax once the loan is repaid. A loan over £10,000 at any time in the tax year is also a benefit in kind for the director[^REF212]. For L7, unless 3,600 is repaid by 1 January 2028, the tax is 1,287.

The CT600 sheet does not work out this tax: its box for it, `CT600!AJ149`, is empty. Add the tax to the Company Tax Return yourself, or file through Submit, which takes it from the DIYA-GL book. The published balance sheet prints an overdrawn account as a negative figure on its Directors Loan Account line among the creditors due after more than one year. The money is owed to the company: in the accounts you file it belongs among the debtors.

### Statutory registers {#ltd-statutory-registers}

`Companysecretary.xlsx` keeps the company's registers. Keep each one up to date as things change.

| Sheet | What it records |
|---|---|
| `Boardmeeting` | The minute of the year's dividend and of any shares issued. When you type shares issued in `Boardmeeting!F8`, `Boardmeeting!B8` reminds you to update the register of members. |
| `Directors&Secretary` | Each director and secretary: address, date appointed, capacity and date resigned |
| `RegisterofMembers` | Each shareholder: shares bought, certificate number, class, nominal value and any sale |
| `DirectorsInterests` | Each director's other directorships and significant interests |
| `Charges&Debentures` | Each mortgage or charge over the company's assets |

## Fixed assets {#ltd-fixed-assets}

![Schedule tab at the end of step L7: the assets owned at the start of the year and the four bought in it, each with its cost, its rate, the year's depreciation and its book value](screenshots/fixed-assets.png)

### Depreciation {#ltd-depreciation}

Depreciation spreads an asset's cost over its life in the accounts. The rates are the company's accounting policy, not a tax rule, and the Corporation Tax computation adds depreciation back (`CorporationTax!K10`). The package uses these rates, on the reducing balance:

| Class | Rate |
|---|---|
| Land & Property | 0% |
| Plant & Machinery | 10% |
| Fixtures & Fittings | 20% |
| Computers | 33% |
| Motor vehicles | 25% |

### Assets bought in the year {#ltd-fixed-asset-additions}

Where: the purchases tab of the month, with code FA; then `Fixedassets.xlsx`, tab `Schedule`, from the heading NEW FIXED ASSETS at `Schedule!B59`.

Do: enter the purchase on the purchases tab with code FA. Then enter the date, description and cost before VAT on a row of its block on the Schedule:

| Asset bought in the year | Block on the Schedule | Rows |
|---|---|---|
| Land and property | Land & Property | 61 to 63 |
| Plant and machinery | Plant & Machinery | 67 to 74 |
| Fixtures and fittings | Fixtures & Fittings | 78 to 82 |
| Computers | Computers | 86 to 93 |
| Car | Motor Vehicles - Cars | 97 to 101 |
| Van, lorry or motorcycle | Motor Vehicles - Vans & Lorries | 103 to 107 |

In L7:

| Asset | Bought | Cost | Row |
|---|---|---:|---|
| Refrigerated cheese counter and cold room | 12/05/26 | 4,200 | Plant & Machinery, `Schedule!E67` |
| Shop shelving and serving counter | 15/06/26 | 3,000 | Fixtures & Fittings, `Schedule!E78` |
| Used diesel van | 01/10/26 | 7,500 | Vans & Lorries, `Schedule!E103` |
| Used electric car for the director | 01/02/27 | 9,500 | Cars, `Schedule!E97` |

The car was bought under the second-hand margin scheme, so its invoice carries no VAT: the purchase line has 0 in column G and its cost is its full price.

Column M takes the private use share of a vehicle used by a sole trader or a partner. For a car or van the company provides to a director or an employee, leave column M at 0: the company claims on the full cost[^REF633], and the private use is a benefit in kind on the director's P11D instead.

Check: `FAreconciliation!E15` reads 0, so the assets on the Schedule equal the purchases coded FA. `FAreconciliation!K15` reads 0, so the assets sold equal the sales coded FS.

### Capital allowances {#ltd-capital-allowances}

Capital allowances give tax relief on the cost of assets in place of depreciation. The Schedule works them out from the rates on the Admin sheet:

{{rates ltd-capital-allowances}}

- Plant and machinery, fixtures, computers, vans and lorries, and motorcycles bought after 6 April 2009 take the Annual Investment Allowance: the whole cost in the year it is bought[^REF679]. In L7 that is 4,200 + 3,000 + 7,500 = 14,700.
- The allowance is capped at £1 million a year[^REF618]. The Schedule does not apply the cap: above it, move the excess to the writing down allowance in the Company Tax Return yourself.
- Cars never take the Annual Investment Allowance[^REF626]. The Cars rows claim the writing down allowance at the main rate in `Admin!G6`.
- A car with CO2 emissions over 50g/km belongs in the special rate pool at 6%[^REF630]. The Cars rows still claim the main rate: change the claim in the Company Tax Return.
- A new and unused electric car, or one with zero CO2 emissions, bought before April 2027 takes a 100% first-year allowance[^REF629]. The Cars rows have no column for it. Add the rest of the cost to the capital allowances in the Company Tax Return, and next year enter 0 as its tax written down value in column O of its row in the existing section. L7's car is used, so it takes the main rate only.
- A company can claim full expensing, 100% of the cost, on new and unused plant and machinery. The Schedule claims the Annual Investment Allowance on the same rows, which gives the same result up to £1 million.

**A period that includes 1 April 2026.** The main rate of writing down allowance fell from 18% to 14% for Corporation Tax on that day. A period that includes it uses a hybrid rate: the days before 1 April 2026 over the days in the period times 18, plus the days from 1 April 2026 over the days in the period times 14, rounded up to 2 decimal places. `Admin!G6` holds the rate for the package's own period, so a year to 30 June 2026 holds 17.01 and a year to 31 December 2026 holds 14.99. The cell shows a whole number, and holds the decimals that the claims use.

If an earlier year has a car on a Plant row, see [where does a car go in the fixed assets workbook](https://spreadsheets.diyaccounting.co.uk/articles/where-does-a-car-go-in-the-fixed-assets-workbook.html).

### Assets sold {#ltd-fixed-asset-disposals}

Do: enter the sale on the sales tab with code FS. Then, on the asset's row of the Schedule, type the date sold in column U and the sale price before VAT in column V.

In L7, the old van is sold on 01/10/26 for 1,500 plus VAT: 1,800 on `Oct` of `Sales.xlsx` with code FS, then 01/10/26 in `Schedule!U50` and 1,500 in `Schedule!V50`. The van was fully depreciated and had no tax value left, so the sale is a profit of 1,500 in the accounts. For Corporation Tax the profit is taken out, and the 1,500 comes off the main pool, which the car is in.

### Other fixed asset sheets {#ltd-other-fixed-asset-sheets}

| Sheet | What it takes |
|---|---|
| `FAreconciliation` | Nothing. It checks the Schedule against the purchases and sales tabs |
| `HPfinance` | Each hire purchase agreement: the date, the finance company, its reference, the amount financed, the admin charges, the interest and the number of months. It works out the monthly payment, its capital and interest, and the capital due within a year |
| `Intangibles` | Goodwill and other intangible assets: the kind, date acquired, useful life in years, cost and amortisation brought forward, and any disposal. A life left blank is ten years |
| `Leases` | Each lease: the description, asset class, start date, term, payment, payments a year, whether paid in advance, the discount rate and whether it goes on the balance sheet. It works out the liability at the start and end of the year |
| `Loans` | Each loan to the company: lender, principal, arrangement fees, start date, term, rate, repayment type and payments a year. The year-end journals on the Journals sheet are worked out from it |

## Year end {#ltd-year-end}

### Stock {#ltd-stock}

Where: `Financialaccounts.xlsx`, tab `Stock`.

Do: count the stock on the last day of the year and type its value at cost in `Stock!AB30`. In L5 that is 6,200.

During the year the sheet can estimate the stock each month from the share of each product's sales that is materials. Type that percentage in `Stock!H4` for product A, `Stock!N4` for B and `Stock!T4` for C. At 0 the sheet makes no estimate.

### Journals {#ltd-journals}

Where: `Financialaccounts.xlsx`, tab `Journals`, from row 19. There is room for 300 rows.

![Journals tab in step L7: six rows from row 19, each with its date, reference, code, debit or credit, reason and the date it reverses on. The code cell has a drop-down list](screenshots/journals.png)

Do: enter each year-end adjustment as two or more rows, one for each account. Each entry's debits must equal its credits.

| Column | What to enter |
|---|---|
| A | The date, inside the year |
| B | A reference, the same on every row of one entry |
| C | The account's code, picked from the drop-down list |
| D | The debit, or leave it empty |
| E | The credit, or leave it empty |
| F | The reason |
| G | The date the entry reverses on, if it does |

The sheet works out the rest. Each code has its own column to the right of your entries, and each amount appears in the column of its code. Above the entries, row 17 gives the name of each code's account and row 15 its total for the year. Rows 3 to 14 hold the total of each month and are closed: click the plus sign at the left of the sheet to open them. The trial balance takes each account's total month by month.

![Journals tab in step L7, columns I to O: the year totals of 540.00 for prepayments and -1,854.00 for accruals, the checks of 0.00 below them, and each amount in the column of its code](screenshots/journals-codes.png)

Use code PA for a prepayment (an expense paid ahead, such as insurance for next year) and AC for an accrual (a cost you have had but not yet been invoiced for, such as the accountant's fee). The published balance sheet shows prepayments and accrued income on its own line under current assets, and accruals and deferred income on their own line after the creditors due after more than one year.

L7 closes its year with three journals, JNL-ACC-001, JNL-ACC-002 and JNL-PRE-001, two rows each from `Journals!A19`. Each is dated 31/03/27 and reversed on 01/04/27:

| Code | Debit | Credit | Reason |
|---|---:|---:|---|
| LP | 1,500 | | Accountant's fee, invoiced next year |
| AC | | 1,500 | Accountant's fee, invoiced next year |
| DW | 354 | | Class 1A NI on the car and the van |
| AC | | 354 | Class 1A NI on the car and the van |
| PA | 540 | | Van insurance for next year |
| IN | | 540 | Van insurance for next year |

These are the codes in the list. They belong to the Journals sheet: the sales and purchases tabs have codes of their own, and net wages due is NW here and W in the bank workbooks.

| Code | Account |
|---|---|
| DR | Trade debtors |
| DDP | Doubtful debts provision |
| PA | Prepayments and accrued income |
| AC | Accruals and deferred income |
| CR | Trade creditors |
| NW | Net wages due |
| WD | Deductions from wages due |
| PN | Pension contributions due |
| DV | Dividends |
| RC | CIS liability |
| RV | VAT liability |
| RP | PAYE and NI liability |
| LDR | Long term debtors |
| PRV | Provisions for liabilities |
| DL | Directors loan account |
| LCR | Long term creditors |
| LN | Loans due within one year |
| RE | Retained earnings |
| CAP | Capital reserves |
| SA | Sales product A |
| SB | Sales product B |
| SC | Sales product C |
| OI | Other income |
| IG | Investment grants received |
| STK | Purchases of stock and materials |
| SUB | Subcontractors |
| ODC | Other direct costs |
| FX | Exchange gains and losses |
| CW | Casual wages (non-PAYE) |
| DW | Directors wages |
| RR | Rent and rates |
| LH | Light and heat |
| TR | Distribution and transport |
| EH | Equipment, tools and plant hire |
| RM | Repairs and maintenance |
| CM | Consumable materials |
| AD | Advertising and promotion |
| TPS | Telephone, postage and stationery |
| TH | Travel and hotels |
| MV | Motor vehicle expenses |
| IN | Insurance |
| LE | Leasing charges |
| LP | Legal and professional fees |
| INT | Interest payable |
| BW | Bad debts written off |
| J | Bank interest paid |
| DON | Charitable donations |
| GW | Goodwill written off |
| ENT | Business entertainment |

Check: row 16 reads 0 in every column. A figure in `Journals!J16` comes from rows with no code, or with a code that is not in the list, such as one pasted in from elsewhere. It adds their debits and credits together, so an entry of 900 with both codes wrong shows 1,800. Those rows reach no column, so the trial balance leaves them out: pick each code from the list.

The Year column reads "Outside the year" for a row dated before the first day or after the last day of the year: move it into the year, or enter it in the year it belongs to.

### Closing debtors and creditors {#ltd-closing-debtors-creditors}

On the `ClosingDebtors` tab of `Sales.xlsx` and the `ClosingCreditors` tab of `Purchases.xlsx`, list each invoice still unpaid at the year end. Next year's package takes them as its opening debtors and creditors: see [Start Next Year's Workbook](#ltd-next-year).

### The trial balance check {#ltd-trial-balance}

Where: `TrialBalance`. No entries.

Check: `TrialBalance!EJ91` reads 0. Every entry the workbooks post has two sides, so the trial balance adds to nothing. When it does not, look for a sales, purchases or bank tab whose check cell is not 0, and for a journal whose debits and credits differ.

## The accounts {#ltd-financial-accounts}

No sheet below takes input, except the director's signature.

| Sheet | What it shows |
|---|---|
| `MnthP&L` | The profit and loss account month by month, for managing the business |
| `PubP&L` | The published profit and loss account, with last year beside it |
| `PubBalSht` | The published balance sheet. A director signs it at `PubBalSht!A55` before it is filed |
| `PubNotes` | The notes: fixed assets, directors' pay, dividends and Corporation Tax |
| `Report` | The title page and the client certificate |

Check, for L7: turnover 179,500, cost of sales 98,450, gross profit 81,050, administrative expenses 64,532, profit before tax 16,518, Corporation Tax 871.72, profit after tax 15,646.28, dividends 3,000, fixed assets 19,410 and net assets 31,624.64.

## Corporation Tax {#ltd-corporation-tax}

Where: `Financialaccounts.xlsx`, tab `CorporationTax`. No entries, except the settings in [Associated companies, franked income and losses](#ltd-associated-companies).

How the sheet works:

1. `CorporationTax!K5` takes the profit before tax from the published profit and loss account.
2. `CorporationTax!K10` adds back depreciation, goodwill written off and entertainment, which the tax rules do not allow.
3. `CorporationTax!K20` deducts the capital allowances from the Schedule and adds the balancing charges.
4. `CorporationTax!K24` adds interest received, and `CorporationTax!K26` deducts losses brought forward. `CorporationTax!K28` is the profit chargeable to Corporation Tax.
5. `CorporationTax!K30` adds franked investment income to give the augmented profits, which set the rate.
6. Rows 33 and 34 split the period at 31 March. A period that crosses 1 April charges each part at the rates of its own financial year: `CorporationTax!A33` and `CorporationTax!A34` hold the days in each.
7. Each row charges 19% when the augmented profits are at or below the lower limit, 25% when they are at or above the upper limit, and 25% less marginal relief between the two (`CorporationTax!G33`, `CorporationTax!L33`). Both limits are reduced for a period shorter than a year and divided by one more than the number of associated companies[^REF139][^REF795].
8. `CorporationTax!K35` is the Corporation Tax for the period, and `CorporationTax!K39` the tax still to pay.

{{rates ltd-corporation-tax}}

For L7, the profit before tax of 16,518 becomes 4,588 chargeable: depreciation of 5,390 is added back, the profit of 1,500 on the old van is taken out, and 15,820 of capital allowances is deducted (the Annual Investment Allowance of 14,700, and a writing down allowance of 1,120 on the car's 9,500 less the 1,500 for the van). The profit is below £50,000, so the rate is 19% and the Corporation Tax 871.72. In L5 it is 2,696.52 on 14,192.20; in L6 4,653.52 on 24,492.20.

Pay the tax with code RT on the bank tab by the date in [Choose the package and its dates](#ltd-dates)[^REF793]. L6 pays L5's 2,696.52 on 1 January 2027.

## The Company Tax Return (CT600) {#ltd-ct600}

Every company files a Company Tax Return for each accounting period, with its accounts and its tax computation, by 12 months after the period ends[^REF616]. HMRC's own online service closed on 31 March 2026: a company now files through commercial software[^REF614].

The CT600 sheet of `Financialaccounts.xlsx` sets out the return's figures from the Corporation Tax sheet. It takes no entries. Its layout is that of the 2008 paper form, so the box numbers printed on it are not today's. This table gives the box of today's form for each cell the sheet fills:

{{table ltd-ct600-boxes}}

For L7: box 145 turnover 179,500; box 155 trading profits 4,588; box 315 profits chargeable 4,588; boxes 330 to 345 financial year 2026, 4,588 at 19%, 871.72; box 440 Corporation Tax chargeable 871.72.

What the sheet does not fill:

- The capital allowance boxes of today's form. The Annual Investment Allowance goes in box 690 and the main pool's allowances and balancing charges in boxes 705 and 710: take them from `CorporationTax!K20` and its notes.
- The tax on a director's loan still owed nine months after the year end, box 480, and the supplementary page CT600A (see [Director's loan account](#ltd-directors-loan)).

To file, see [Company Tax Return to HMRC](#ltd-filing-company-tax-return).

## Filing {#ltd-filing}

The workbooks prepare the figures. They send nothing to HMRC or Companies House. DIY Accounting Submit files the VAT return, the accounts and the Company Tax Return from them[^REF652].

### VAT returns by spreadsheet drop {#ltd-filing-vat}

![VATQtr1 tab in step L6, quarter to 30 June 2026: VAT due on sales 910.00, VAT reclaimed on purchases 859.80, and 50.20 to pay to HMRC](screenshots/vat-return.png)

Where: `Vatreturns.xlsx`, tabs `VATQtr1` to `VATQtr5`. The video [File a company VAT return from an Excel spreadsheet](https://submit.diyaccounting.co.uk/watch/vat-from-excel-company) shows each step.

Do:

1. Click `VATQtr1!G5` and choose the quarter's end date from the drop-down. L6's first quarter ends on 30/06/26.
2. Check the nine boxes:

| Box | Cell | L6, quarter to 30 June 2026 |
|---|---|---:|
| 1 VAT due on sales | `VATQtr1!G9` | 910 |
| 2 VAT due on acquisitions from the EU | `VATQtr1!G11` | 0 |
| 3 Total VAT due | `VATQtr1!G13` | 910 |
| 4 VAT reclaimed on purchases | `VATQtr1!G15` | 859.80 |
| 5 Net VAT to pay or reclaim | `VATQtr1!G17` | 50.20 |
| 6 Sales before VAT | `VATQtr1!G21` | 28,200 |
| 7 Purchases before VAT | `VATQtr1!G23` | 20,029 |
| 8 Goods supplied to the EU | `VATQtr1!G34` | 0 |
| 9 Goods acquired from the EU | `VATQtr1!G36` | 0 |

3. Save and close every workbook, then zip the package folder.
4. Open Submit's VAT return form, <https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html>. Enter the company's VAT registration number and the period of the return.
5. Drop the zip file on the box that says "Drop a file here". Submit fills in the nine boxes from `Vatreturns.xlsx`.
6. Check the nine boxes against the sheet. You cannot type in them: to change a figure, correct the workbook and drop a new zip file. Then tick the declaration and file.
7. Pay HMRC by the due date in `VATQtr1!G7`. From a UK bank account, pay HMRC VAT, account 11963155, sort code 08 32 00, with your 9-digit VAT registration number, without spaces, as the reference.[^REF808][^REF809] GOV.UK lists the other ways to pay and the details for a payment from abroad: <https://www.gov.uk/pay-vat/pay-using-another-payment-method>. Enter the payment, or HMRC's repayment, on the bank tab with code RV.

Dropping the workbook keeps the digital link Making Tax Digital asks for. Copying the figures by hand into another form does not: HMRC does not accept copy and paste as a digital link[^REF798].

### Accounts to Companies House {#ltd-filing-accounts}

Every company files accounts with Companies House each year, by nine months after the year end[^REF343]. Late accounts cost £150 up to a month late, £375 up to three months, £750 up to six months and £1,500 after that[^REF344].

| `Admin!F23` | Accounts | Submit page |
|---|---|---|
| FRS 105 | Micro-entity accounts | <https://submit.diyaccounting.co.uk/micro-entity-accounts.html> |
| FRS 102 Section 1A | Small company accounts | <https://submit.diyaccounting.co.uk/small-company-accounts.html> |

A company that has not traded files dormant company accounts: <https://submit.diyaccounting.co.uk/dormant-company-accounts.html>.

The video [File company accounts and the CT600 from an Excel spreadsheet](https://submit.diyaccounting.co.uk/watch/accounts-and-tax-from-excel-company) shows one filing from the package's zip file: the accounts go to Companies House, then the Company Tax Return goes to HMRC.

Submit takes the figures of `PubBalSht`, `PubP&L` and `PubNotes`.

### Company Tax Return to HMRC {#ltd-filing-company-tax-return}

The Company Tax Return goes to HMRC, with the accounts and the tax computation in iXBRL. Submit files it, with the supplementary page CT600A for loans to participators: <https://submit.diyaccounting.co.uk/hmrc-company-tax-return-service-closed.html>. Check every box against the CT600 sheet before you file.

A late return costs £200, and another £200 at three months late. At six months late HMRC estimates the tax and adds 10% of the unpaid tax, and another 10% at twelve months[^REF794].

### Confirmation statement {#ltd-filing-confirmation-statement}

Once a year a company confirms its details at Companies House: its registered office, directors, shareholders and people with significant control. Submit files it: <https://submit.diyaccounting.co.uk/confirmation-statement.html>. The company number it asks for is in `OpenAccounts!E3`.

### With an AI assistant {#ltd-filing-assistant}

An AI assistant connected to Submit works from your DIYA-GL book. It fills in the form, and nothing is filed until you file it yourself.

| Filing | The assistant calls |
|---|---|
| A quarter's nine VAT boxes | `derive_vat_return` |
| The VAT return form | `prepare_vat_return` |
| Micro-entity accounts | `prepare_micro_entity_accounts` |
| Small company accounts | `prepare_small_company_accounts` |
| The Company Tax Return | `prepare_company_tax_return` |

## Start Next Year's Workbook {#ltd-next-year}

The job: open next year's workbooks on this year's closing balance sheet.

Before you start, finish the [year end](#ltd-year-end). `TrialBalance!EJ91` must read 0, and `Mar!A4` must read 0 on each bank workbook. The cells below are those of a 31 March year end, whose last month tab is `Mar` and first is `Apr`.

1. Download the Company package for next year's end from the [download page](https://spreadsheets.diyaccounting.co.uk/download.html?product=Company). Extract it to a new folder. Do not copy this year's workbooks into it.
2. Type the [corporate details](#ltd-corporate-details) again, and the employees and directors on the `Employee` tab of `Payslips.xlsx`.
3. Type this year's closing figures in next year's cells, from the table.
4. Check the VAT rate, the accounts framework and the associated companies on the Admin sheet.

Column EJ of `TrialBalance` holds the final balances. It shows depreciation, creditors, share capital and retained profit with a minus sign. Type each of those without the minus. When one of them has no minus sign, type it with one: VAT to be repaid, a loan account the director owes, or an accumulated loss.

The example carries L5's closing figures to L6. A cell with no file name is in `Financialaccounts.xlsx`.

| Figure | This year's cell | Next year's cell | L5 to L6 |
|---|---|---|---:|
| Cost: land, plant, fixtures, computers, vehicles | `TrialBalance!EJ6` to `TrialBalance!EJ10` | `OpenAccounts!G13` to `OpenAccounts!K13` | 0; 1,200; 0; 900; 7,500 |
| Depreciation: the same five classes | `TrialBalance!EJ11` to `TrialBalance!EJ15` | `OpenAccounts!M13` to `OpenAccounts!Q13` | 0; 480; 0; 900; 7,500 |
| Net book value of the fixed assets | `PubBalSht!F6` | `OpenAccounts!E13` | 720 |
| Stock | `Stock!AB30` | `OpenAccounts!E15` | 6,200 |
| Trade debtors | `TrialBalance!EJ20` | `OpenAccounts!E16` | 780 |
| Prepayments and accrued income | `TrialBalance!EJ21` | `OpenAccounts!E17` | 0 |
| Current, savings, credit card and cash accounts | `TrialBalance!EJ22` to `TrialBalance!EJ25` | `OpenAccounts!G18` to `OpenAccounts!J18` | 5,530.85; 0; 0; 150 |
| Total of the four accounts | `PubBalSht!E12` | `OpenAccounts!E18` | 5,680.85 |
| Trade creditors | `TrialBalance!EJ28` | `OpenAccounts!E20` | 3,330 |
| Corporation Tax owed | `TrialBalance!EJ35` | `OpenAccounts!E24` | 2,696.52 |
| PAYE and NI owed | `TrialBalance!EJ34` | `OpenAccounts!G26` | 94.65 |
| VAT owed | `TrialBalance!EJ33` | `OpenAccounts!H26` | 0 |
| CIS owed | `TrialBalance!EJ32` | `OpenAccounts!I26` | 0 |
| Total of PAYE, VAT and CIS | `PubBalSht!E18` | `OpenAccounts!E26` | 94.65 |
| Accruals and deferred income | `TrialBalance!EJ27` | `OpenAccounts!E27` | 0 |
| Director's loan account | `TrialBalance!EJ39` | `OpenAccounts!E30` | 0 |
| Share capital | `TrialBalance!EJ42` | `OpenAccounts!E33` | 100 |
| Retained profit | `TrialBalance!EJ43` | `OpenAccounts!E34` | 7,159.68 |
| Last year's turnover | `PubP&L!F7` | `OpenAccounts!E43` | 89,950 |
| Last year's opening stock | `PubP&L!E12` | `OpenAccounts!E46` | 7,900 |
| Last year's purchases | `PubP&L!E13` | `OpenAccounts!E47` | 41,410 |
| Last year's subcontractors | `PubP&L!F15` | `OpenAccounts!E49` | 6,240 |
| Last year's expenses, line by line | `PubP&L!E21` to `PubP&L!E43` | `OpenAccounts!E54` to `OpenAccounts!E76` | 26,743.80 in all |
| Last year's Corporation Tax | `PubP&L!F50` | `OpenAccounts!E82` | 2,696.52 |
| Last year's dividends | `PubP&L!F52` | `OpenAccounts!E84` | 4,000 |
| Current account | `Currentaccount.xlsx`, `Mar!A2` | `Currentaccount.xlsx`, `Apr!A1` | 5,530.85 |
| Cash account | `Cashaccount.xlsx`, `Mar!A2` | `Cashaccount.xlsx`, `Apr!A1` | 150 |
| Each unpaid sale | `Sales.xlsx`, `ClosingDebtors!F5` and down | `Sales.xlsx`, `OpeningDebtors!F5` and down | 780 |
| Each unpaid purchase | `Purchases.xlsx`, `ClosingCreditors!F5` and down | `Purchases.xlsx`, `OpeningCreditors!F5` and down | 3,330 |
| The till's cost | `Fixedassets.xlsx`, `Schedule!E14` | `Fixedassets.xlsx`, `Schedule!E14` | 1,200 |
| The till's depreciation to date | `Fixedassets.xlsx`, `Schedule!J14` | `Fixedassets.xlsx`, `Schedule!F14` | 480 |
| The till's tax written down value | `Fixedassets.xlsx`, `Schedule!S14` | `Fixedassets.xlsx`, `Schedule!O14` | 0 |
| The computer's cost | `Fixedassets.xlsx`, `Schedule!E33` | `Fixedassets.xlsx`, `Schedule!E33` | 900 |
| The computer's depreciation to date | `Fixedassets.xlsx`, `Schedule!J33` | `Fixedassets.xlsx`, `Schedule!F33` | 900 |
| The computer's tax written down value | `Fixedassets.xlsx`, `Schedule!S33` | `Fixedassets.xlsx`, `Schedule!O33` | 0 |
| The van's cost | `Fixedassets.xlsx`, `Schedule!E50` | `Fixedassets.xlsx`, `Schedule!E50` | 7,500 |
| The van's depreciation to date | `Fixedassets.xlsx`, `Schedule!J50` | `Fixedassets.xlsx`, `Schedule!F50` | 7,500 |
| The van's tax written down value | `Fixedassets.xlsx`, `Schedule!S50` | `Fixedassets.xlsx`, `Schedule!O50` | 0 |

For each unpaid invoice, copy the date, the name and the reference too. For an asset bought this year, read its row in the NEW FIXED ASSETS section, and type it in the [existing section](#ltd-opening-fixed-assets) of its class. An empty column S means 0. Leave out an asset that you sold.

Do not type in `OpenAccounts!E48`, last year's closing stock. It reads `OpenAccounts!E15`.

These lines are nil in the example. Carry each one that your company has:

| Figure | This year's cell | Next year's cell |
|---|---|---|
| Intangible assets: cost | `TrialBalance!EJ4` | `OpenAccounts!L13` |
| Intangible assets: amortisation | `TrialBalance!EJ5` | `OpenAccounts!R13` |
| Net wages not yet paid | `TrialBalance!EJ29` | `OpenAccounts!E21` |
| Pension contributions not yet paid | `TrialBalance!EJ30` | `OpenAccounts!E25` |
| Dividends declared and not yet paid | `TrialBalance!EJ31` | `OpenAccounts!E23` |
| Debtors due after more than one year | `TrialBalance!EJ37` | `OpenAccounts!E28` |
| Loans, hire purchase and leases | `TrialBalance!EJ40` plus `TrialBalance!EJ41` | `OpenAccounts!E31`, with the part due within one year in `OpenAccounts!G31` |
| Capital reserves | `TrialBalance!EJ44` | `OpenAccounts!E35` |
| Provisions for liabilities | `TrialBalance!EJ38` | `OpenAccounts!E36` |
| Deferred tax | `TrialBalance!EJ45` | `OpenAccounts!E38` |
| Share capital not paid | `TrialBalance!EJ36` | `OpenAccounts!E39` |
| Last year's investment grants | `PubP&L!F8` | `OpenAccounts!E44` |
| Last year's other income | `PubP&L!F48` | `OpenAccounts!E80` |

Copy each hire purchase agreement, intangible asset, lease and loan that still runs to its own tab of `Fixedassets.xlsx`. Type a trading loss still to use in `OpenAccounts!Q5`.

Check: `OpenAccounts!E37` reads 0. `OpenAccounts!B13`, `OpenAccounts!B18` and `OpenAccounts!B26` read 0. `OpenAccounts!G85` equals this year's `PubP&L!F54`, 7,159.68. On the opening debtors and creditors tabs, F1 equals C1.

Then pay what the company owed on the bank tab of the day: the PAYE with code RP, the VAT with code RV and the Corporation Tax with code RT. L6 pays L5's PAYE of 94.65 on 22 April and its Corporation Tax on 1 January 2027.

## Sales invoices {#ltd-sales-invoice}

`Salesinvoice.xlsx` stands apart from the other workbooks. Fill in `Business Details`, `Customer Details` and `Product Details`, then use `Invoice Database` to make each invoice and `Invoice Template` to print it. Enter each invoice on the sales tab as well.

## What the workbooks do not do {#ltd-scope}

- Send anything to HMRC or Companies House. Submit files the returns and accounts.
- Run payroll calculations outside `Payslips.xlsx`, or file the payroll returns (the Full Payment Submission and the Employer Payment Summary) with HMRC.
- Work out the tax on a director's loan, the 100% first-year allowance on a new zero-emission car, the special rate pool for cars over 50g/km, or the cap on the Annual Investment Allowance. Each is a step in the Company Tax Return.
- Work out benefits in kind or the P11D.
- Keep groups of companies, or accounts in a currency other than pounds.

## Contact Information {#ltd-contact-information}

Our website: https://diyaccounting.co.uk/

These spreadsheets are free to use, and the source is available to read. Use them for your own accounts, or for your clients' accounts if you are an accountant or bookkeeper. Please do not redistribute them. Point people at the download page instead. Copyright (C) 2006-2026 DIY Accounting Limited. Licensed under the PolyForm Internal Use License 1.0.0 with an additional grant for accountants. Downloads: https://spreadsheets.diyaccounting.co.uk/. Source: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk.

Discussion forum: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/discussions

Donate: https://www.paypal.com/donate/?hosted_button_id=XTEQ73HM52QQW
