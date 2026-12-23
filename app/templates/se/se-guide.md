---
title: DIY Accounting Self Employed User Guide
product: se
taxData: se
docs: Self Employed User Guide
videos:
  se-vat-filing: vat-from-excel-self-employed
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DIY Accounting Self Employed User Guide {#se-user-guide}

The Self Employed package keeps the accounts of a sole trader in nine linked Excel workbooks. You enter your records in four lists:

- sales on the **Sales** workbook;
- purchases on the **Purchases** workbook;
- money in and out of the bank on the **Bank** workbook;
- money in and out of the till or cash box on the **Cash** workbook.

From these lists the package works out the monthly profit and loss account, the VAT returns, stock, capital allowances, the Self Assessment self-employment pages, Income Tax and Class 4 National Insurance. The Payslips workbook runs a monthly payroll and passes each month's wages to the accounts.

Each task in this guide has the same parts: the job, where to enter it (file, tab and cells), what to do, the cell that shows it worked, the rule with its source, and the message the workbook shows when an entry is wrong. The values come from the worked example, the Curdwell Cheese Shop.

## Contents {#se-contents}

- [Getting Started](#se-getting-started)
- [The Worked Example](#se-worked-example)
- [Preparing to Get Started](#se-preparing-to-get-started)
- [Protection and Parameters](#se-protection-and-parameters)
- [Sales Spreadsheet](#se-sales-spreadsheet)
- [Purchases Spreadsheet](#se-purchases-spreadsheet)
- [Cash and Bank Spreadsheets](#se-cash-and-bank)
- [Stock Control](#se-stock-control)
- [Fixed Assets](#se-fixed-assets)
- [Value Added Tax](#se-value-added-tax)
- [Employees and Payroll](#se-employees-and-payroll)
- [Financial Accounts](#se-financial-accounts)
- [The Year End](#se-year-end)
- [Making Tax Digital for Income Tax](#se-making-tax-digital)
- [Start Next Year's Workbook](#se-next-year)
- [Sales Invoice](#se-sales-invoice)
- [What the Workbooks Do Not Do](#se-scope)
- [Contact Information](#se-contact-information)

## Getting Started {#se-getting-started}

### Download and Install {#se-download-and-install}

1. Go to the download page on the DIY Accounting website.
2. Download the package for your tax year.
3. Save the zip file in a new folder, for example in your Documents folder.
4. Right click the zip file and select "Extract All".
5. Open the extracted folder. It holds the nine workbooks and this guide.

Keep the nine workbooks together in one folder. Do not open a workbook from inside the zip file. A workbook opened from the zip file links to a temporary copy of the others.

### Package Contents {#se-package-contents}

| File | Tabs | Purpose |
|------|------|---------|
| **Sales.xlsx** | `OpeningDebtors`, `Apr` to `Mar`, `ClosingDebtors` | Sales, one tab a month |
| **Purchases.xlsx** | `OpeningCreditors`, `Apr` to `Mar`, `ClosingCreditors` | Purchases, one tab a month |
| **Bank.xlsx** | `Apr` to `Mar` | Bank receipts and payments, and the bank reconciliation |
| **Cash.xlsx** | `Apr` to `Mar` | Cash receipts and payments, and the cash count |
| **Financialaccounts.xlsx** | `Business Details`, `SE Short`, `SE Full`, `Profit & Loss Account`, `VitalTax`, `Income Tax`, `Wagesinterface`, `StockControl`, `Profit Forecast`, `Admin` | The accounts, the tax return pages and the tax calculation |
| **Vat.xlsx** | `VATQtr1` to `VATQtr5`, `Vatinterface`, six tabs for months outside the year | The VAT returns |
| **Payslips.xlsx** | `Employee`, `Apr` to `Mar`, `Payslips`, `Payment`, `Admin` | The payroll |
| **Fixedassets.xlsx** | `Schedule`, `FAreconciliation`, `HPfinance` | Fixed assets, depreciation, capital allowances and hire purchase |
| **Salesinvoice.xlsx** | `Invoice Template`, `Invoice Database`, `Customer Details`, `Product Details`, `Business Details` | Sales invoices. It does not link to the accounts |

The month tabs run from April to March. The rates of the tax year sit on the `Admin` tab of Financialaccounts.xlsx.

![Business Details tab of the Curdwell Cheese Shop: its name, the description of the business, the first line of its address and its postcode](screenshots/business-details.png)

### How the Workbooks Link {#se-workbook-links}

Financialaccounts.xlsx, Vat.xlsx and Fixedassets.xlsx read their figures from the other workbooks through external links. Excel updates a link when both workbooks are open, or when you open the reading workbook and allow it to update its links.

When a total on Financialaccounts.xlsx does not change after you enter a sale or a purchase:

1. Save and close every workbook of the package.
2. Open Sales.xlsx, Purchases.xlsx, Bank.xlsx, Cash.xlsx, Payslips.xlsx and Fixedassets.xlsx.
3. Open Financialaccounts.xlsx and Vat.xlsx last.
4. If Excel asks, select "Enable Content" and "Update".
5. If a total still does not change, select Data > Edit Links, select every source and select "Update Values".

Check: the month's total on `Profit & Loss Account` equals the row 1 totals of the month's Sales and Purchases tabs.

A workbook that was renamed or moved out of the folder breaks its links. Edit Links then shows the source as not found. Select "Change Source" and select the workbook in the package folder.

### Back Up {#se-back-up}

Copy the package folder to a second place each week, for example a USB drive or a cloud folder. HMRC asks a sole trader to keep records for at least 5 years after the 31 January submission deadline of the tax year.[^REF220]

### Month End {#se-month-end}

At the end of each month, work through this list. It names April's cells: every month's tab has the same ones.

1. Enter every line of the bank statement on the month's Bank tab, and the till's receipts and payments on the Cash tab. See [Record Bank Receipts and Payments](#se-bank-entry).
2. Type the statement's closing balance in cell A3 of the Bank tab, and the cash you counted in cell A3 of the Cash tab. `Apr!A4` must read 0 on both.
3. Check that `Apr!A1` reads 0 on the month's Sales and Purchases tabs. Another figure means that a row has no code letter.
4. Read column M of both tabs: the sales not yet received and the purchases not yet paid. Ask for the late payments.
5. If you have employees, enter the month's pay and pay HMRC. See [Employment Allowance and Paying HMRC](#se-payroll-paye).
6. If a VAT quarter ends, read the return and file it. See [File the Return](#se-vat-filing).
7. Check the month's column on `Profit & Loss Account`, then back up the package folder.

## The Worked Example {#se-worked-example}

The Curdwell Cheese Shop is a made-up business. Rosa Curdwell sells cheese, wine and kitchenware from a shop and delivers to cafes. Three steps of its year show the Self Employed workbook:

| Step | What it adds |
|------|--------------|
| L2 | Bank and cash, stock, monthly invoices to the Lantern Tea Room, a till and a computer under the Annual Investment Allowance, a self-employed delivery driver |
| L3 | VAT registration: cheese is zero-rated, wine and kitchenware are standard-rated, four quarterly VAT returns |
| L4 | A shop assistant on the payroll from 8 June 2026, the Employment Allowance, PAYE paid on the 22nd |

Each step's accounts run from 1 April 2026 to 31 March 2027, the 2026-27 tax year. Each download holds the step's workbooks, filled in for the whole year, and a README with the figures to expect. Open them beside this guide. The same step opens as a DIYA-GL book on diya-gl.co.uk:

| Step | Workbooks | DIYA-GL book |
|------|-----------|--------------|
| L2 | [Filled workbooks of L2](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l2.zip) | [L2 on diya-gl.co.uk](https://diya-gl.co.uk/se.html?example=cheese-shop-l2) |
| L3 | [Filled workbooks of L3](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l3.zip) | [L3 on diya-gl.co.uk](https://diya-gl.co.uk/se.html?example=cheese-shop-l3) |
| L4 | [Filled workbooks of L4](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l4.zip) | [L4 on diya-gl.co.uk](https://diya-gl.co.uk/se.html?example=cheese-shop-l4) |

The year-end figures of each step:

| Figure | Where | L2 | L3 | L4 |
|--------|-------|---:|---:|---:|
| Turnover | `Profit & Loss Account!B9` | 89,950 | 117,140 | 130,460 |
| Cost of sales | `Profit & Loss Account!B17` | 47,250 | 66,040 | 74,260 |
| Gross profit | `Profit & Loss Account!B19` | 42,700 | 51,100 | 56,200 |
| Wages and salaries | `Profit & Loss Account!B21` | 0 | 0 | 16,049.50 |
| Depreciation | `Profit & Loss Account!B34` | 2,085 | 2,292 | 2,292 |
| Profit before tax | `Profit & Loss Account!B39` | 27,919 | 36,112 | 25,162.50 |
| Taxable profit | `Income Tax!E5` | 27,904 | 38,404 | 27,454.50 |
| Income Tax and Class 4 NI | `Income Tax!E18` | 3,986.84 | 6,716.84 | 3,869.97 |

## Preparing to Get Started {#se-preparing-to-get-started}

### Business Details {#se-business-details}

The `Business Details` tab of Financialaccounts.xlsx holds your name, the business name, the description of the business, the business address and postcode. The self-employment pages (`SE Short` and `SE Full`) read them.

1. Open Financialaccounts.xlsx, tab `Business Details`.
2. Type each detail in the box below its label: your name, the business name (box 1), the description of the business (box 2), the first line of the address (box 3) and the postcode (box 4).
3. Type the start and end dates of your accounts in boxes 8 and 9. Example: 01/04/2026 and 31/03/2027.

Check: tab `SE Short` shows the same name and business name.

### Opening Balances {#se-opening-balances}

A sole trader does not have to draw up a balance sheet. Enter the opening balances that the workbooks use:

| Opening figure | Where | Example (L2) |
|----------------|-------|-------------:|
| Bank balance on the first day | Bank.xlsx, tab `Apr`, `Apr!A1` | 7,500 |
| Cash in the till on the first day | Cash.xlsx, tab `Apr`, `Apr!A1` | 150 |
| Opening stock | Financialaccounts.xlsx, `StockControl!AB6` | 5,200 |
| Invoices your customers still owe | Sales.xlsx, tab `OpeningDebtors` | 640 |
| Invoices you still owe your suppliers | Purchases.xlsx, tab `OpeningCreditors` | 2,040 |
| Fixed assets owned at the start | Fixedassets.xlsx, tab `Schedule`, EXISTING FIXED ASSETS section | The van: cost 7,500, depreciation to date 1,875 |

Enter the fixed assets you owned at the start of the year. The capital allowances of this year use their tax written down values. Enter opening stock in `StockControl!AB6` only. `StockControl!D6` is a formula that reads it.

## Protection and Parameters {#se-protection-and-parameters}

### Worksheet Protection {#se-worksheet-protection}

| Level | What it means | Workbooks |
|-------|---------------|-----------|
| Unprotected | An entry in a formula cell replaces the formula | Sales, Purchases, Bank, Cash, Fixedassets, Financialaccounts `Wagesinterface` |
| Protected | Excel refuses entries in formula cells | Vat, Financialaccounts `StockControl` |
| Password protected | No entries | Financialaccounts `SE Short` and `SE Full` |

### Row One Totals {#se-row-one-totals}

Row 1 of each month tab totals its columns. The other workbooks read these totals.

| Workbook | Rows totalled |
|----------|---------------|
| Sales, tabs `Apr` to `Mar` | 5 to 300 |
| Purchases, tabs `Apr` to `Mar` | 5 to 300, and the mileage line in row 2 |
| Bank and Cash, tabs `Apr` to `Mar` | 6 to 200 |

An entry below row 300 (Sales and Purchases) or row 200 (Bank and Cash) is not in the totals. Start a new month tab for the next month, or add rows above the last row so that the sums grow with them.

### Cells That Hold Formulas {#se-formula-cells}

Some cells look empty or hold a value but contain a formula or a link. An entry in one of them replaces the formula and breaks the figures that follow from it. Do not type in:

- Sales and Purchases columns H and I, unless the row is zero-rated or exempt (see [Zero-Rated and Exempt Lines](#se-vat-zero-rated));
- Purchases `Apr!H2` and the H2 cell of every other month: they read the VAT rate from Sales;
- Purchases row 2, the mileage line;
- `StockControl!D6`, which reads `StockControl!AB6`;
- `Wagesinterface` columns C to I when you use the Payslips workbook: they read it;
- every cell of `Income Tax`, `Profit Forecast`, `Profit & Loss Account` and the VAT returns.

If you replaced a formula by mistake, copy the same cell from the next month's tab, or take the cell from a fresh copy of the package.

## Sales Spreadsheet {#se-sales-spreadsheet}

Record every sale and every other business income, except bank interest, on the Sales workbook. Enter a credit note or a bad debt written off as a negative amount.

![Sales Apr tab in step L2: five sales from row 5, each with its date, customer, reference, description, code letter A and value, and a check total of 0.00](screenshots/sales-apr.png)

### Record a Sale {#se-sales-entry}

The job: enter one sale in the month it was made.

Where: Sales.xlsx, the month's tab, the first empty row from row 5, columns A to L.

| Column | Entry | Example: `Apr` row 5 (L2) |
|--------|-------|---------------------------|
| **A** | Date of the sale | 04/04/2026 |
| **B** | Customer, or the source of the sale | Shop takings |
| **C** | Invoice number or reference | TILL-01 |
| **D** | Mileage for the sale (optional, see [The Mileage Line](#se-mileage-line)) | |
| **E** | Description (optional) | Week's cheese sales over the counter |
| **F** | Income code letter (see below) | A |
| **G** | Total amount, VAT included | 1,330.00 |
| **H** | No entry: the VAT the formula takes from G | 0.00 |
| **I** | No entry: G less H | 1,330.00 |
| **K** | How it was paid, for your information | |
| **L** | Amount received (optional) | |

Do:

1. Type the date in column A.
2. Type the customer in column B and the reference in column C.
3. Type the code letter in column F.
4. Type the total, VAT included, in column G.

Check: `Apr!A1` shows 0. `Apr!A1` is the check total: column G less the VAT in column H less the analysis columns P to V. A figure other than 0 means a row has no code letter, or a code letter the tab does not know.

The message: column F shows "Enter Letter" on a row with an amount in G and no code letter.

### Sales Code Letters {#se-sales-code-letters}

Type the letter in column F, in capitals or lower case. The heading cell `Apr!F1` reads "Enter Income Code Letter".

| Code | Column | Meaning | Example (L2 to L4) |
|------|--------|---------|--------------------|
| **A** | P | Sales of product A | Cheese |
| **B** | Q | Sales of product B | Wine (from L3) |
| **C** | R | Sales of product C | Kitchenware (from L3) |
| **D** | S | Other income | |
| **G** | T | Investment grants and government incentive schemes | |
| **O** | U | Bad debt written off: enter a negative amount | |
| **FS** | V | Sale of a fixed asset (see [Sell a Fixed Asset](#se-asset-sales)) | |

### Construction Industry Scheme Deductions {#se-sales-cis}

The job: record the tax a contractor deducted from your payment when you work as a subcontractor under the Construction Industry Scheme (CIS).

Where: Sales.xlsx, the month's tab, the sale's row, column W ("CIS Tax Deducted") and column X ("CIS Certificate reference").

Do:

1. Enter the sale in columns A to G at its full amount before the deduction.
2. Type the tax deducted in column W.
3. Type the reference of the contractor's statement in column X.

Check: `Mar!X1` totals the year's deductions. `Income Tax!E12` takes them off the tax bill.

The rule: a CIS deduction counts as an advance payment towards your tax and National Insurance.[^REF131]

### Opening and Closing Debtors {#se-debtors}

Tab `OpeningDebtors` lists the invoices your customers still owed at the start of the year. Enter each one with its date, customer, reference and amount. When a customer pays one, enter the receipt on the Bank or Cash workbook with code DR.

At the year end, copy the rows of each month that are still unpaid to tab `ClosingDebtors`. Column M of each month shows the amount not yet received. Next year's workbook takes them as its opening debtors: see [Start Next Year's Workbook](#se-next-year).

## Purchases Spreadsheet {#se-purchases-spreadsheet}

Record every business expense, except bank interest and bank charges, on the Purchases workbook. Enter a credit note as a negative amount.

![Purchases Apr tab in step L2: five purchases from row 5, each with its date, supplier, reference, description, code letter and value, and a check total of 0.00](screenshots/purchases-apr.png)

### Record a Purchase {#se-purchases-entry}

The job: enter one purchase in the month it was made.

Where: Purchases.xlsx, the month's tab, the first empty row from row 5, columns A to L.

| Column | Entry | Example: `Apr` row 5 (L2) |
|--------|-------|---------------------------|
| **A** | Date of the purchase | 03/04/2026 |
| **B** | Supplier | Dan Okafor |
| **C** | Supplier's invoice number or reference | DO-001 |
| **D** | Business miles you drove for this purchase (optional) | |
| **E** | Description (optional) | Week's deliveries to cafes and customers |
| **F** | Expense code letter (see below) | C |
| **G** | Total amount, VAT included | 120.00 |
| **H** | No entry: the VAT the formula takes from G | 0.00 |
| **I** | No entry: G less H | 120.00 |
| **K** | How it was paid, for your information | |
| **L** | Amount paid (optional) | |

Do:

1. Type the date, the supplier and the reference in columns A to C.
2. Type the code letter in column F.
3. Type the total, VAT included, in column G.

Check: `Apr!A1` shows 0. It is the check total of the Purchases tab, built as on the Sales tab.

The message: column F shows "Enter Letter" on a row with an amount in G and no code letter.

The rule: keep a receipt or an invoice for every expense.[^REF371]

### Purchase Code Letters {#se-purchase-code-letters}

| Code | Column | Meaning | Example (L2) |
|------|--------|---------|--------------|
| **S** | P | Direct materials, stock for resale | Cheese from Big Cheese Wholesale |
| **C** | Q | Subcontractors whose work you resell | Dan Okafor's deliveries |
| **O** | R | Other direct costs of sales | |
| **W** | S | Wages of employees not on the payroll | |
| **P** | T | Premises: rent, rates, light and heat | Shop rent to Ostler Row Estates |
| **M** | U | Repairs and maintenance | |
| **G** | V | Administration: telephone, postage, stationery | |
| **V** | W | Motor vehicle: fuel, tax, insurance, repairs | |
| **H** | X | Travel, hotels and subsistence | |
| **A** | Y | Advertising, promotion and entertainment | |
| **L** | Z | Legal and professional fees | |
| **Y** | AA | Other expenses | Shop insurance |
| **FA** | AB | Fixed asset purchases (see [Fixed Assets](#se-fixed-assets)) | The till and the computer |
| **E** | AC | Business entertainment | |

Business entertainment (code E) is shown on `Profit & Loss Account!A49` as a memo. It is not an allowable expense for tax.

### The Mileage Line {#se-mileage-line}

The job: claim business mileage at the approved rates in place of the running costs of a car or van.

Where: row 2 of each Purchases month tab. You do not enter row 2. `Apr!C2` adds the miles in column D of the Sales and Purchases tabs of the month. `Apr!G2` prices them at the rates on the `Admin` tab: `Admin!G21` a mile up to `Admin!F21` miles, and `Admin!G22` a mile after that.

Do:

1. On the Sales or Purchases row of a business journey, type the miles in column D.
2. Keep a log of each journey: the date, the reason and the miles.

Check: `Apr!G2` of Purchases shows the month's mileage allowance, on code V (motor vehicle).

{{rates mileage}}

The rule: the approved rate for cars and vans is 55p a mile for the first 10,000 business miles from 6 April 2026, and 25p a mile after that.[^REF199][^REF200] If you claim mileage for a vehicle, do not also enter its fuel, insurance or repairs on code V. A vehicle for which you claimed capital allowances or its running costs cannot change to mileage.[^REF400] Once you use the flat rate for a vehicle, you keep it as long as you use that vehicle in the business.[^REF658]

### Subcontractors under the Construction Industry Scheme {#se-purchases-cis}

The job: record the tax you deducted from a subcontractor when you are a contractor under CIS.

Where: Purchases.xlsx, the month's tab, the subcontractor's row, column AD ("Tax Paid") and column AE ("Certificate No").

Do:

1. Enter the subcontractor's invoice in columns A to G at the full amount, with code C.
2. Type the tax you deducted in column AD.
3. Type the reference of the statement you gave the subcontractor in column AE.

The rule: a contractor deducts money from a subcontractor's payment and passes it to HMRC.[^REF129] The workbook keeps the record. It does not send the monthly CIS return.

### Household Costs, Travel and Your Own Pay {#se-tax-hints}

| Cost | What to enter |
|------|---------------|
| Telephone and broadband | The business part of each bill only, on code G |
| Household bills when you work from home | The business share of each bill on code P, or the flat rate for the hours you work at home[^REF261][^REF659] |
| Hotels and meals on an overnight business trip | Code H. Travel between home and your normal place of work is not an expense[^REF735] |
| Hire purchase interest and leasing | Bank payment code B (see [Hire Purchase Agreements](#se-hire-purchase)), allowable as a finance cost[^REF262] |
| Wages of a family member who works in the business | Through Payslips, or on code W when they are not on the payroll[^REF229] |
| Your own pay and drawings | Not an expense. Enter them on Bank or Cash with code DL[^REF190] |

### Opening and Closing Creditors {#se-creditors}

Tab `OpeningCreditors` lists the invoices you still owed your suppliers at the start of the year. When you pay one, enter the payment on the Bank or Cash workbook with code CR. At the year end, copy the rows of each month that are still unpaid to tab `ClosingCreditors`. Column M of each month shows the amount not yet paid.

## Cash and Bank Spreadsheets {#se-cash-and-bank}

Sales and purchases go on the Sales and Purchases workbooks. The Bank and Cash workbooks record the money that moves: customers paying you, you paying suppliers, drawings and transfers. They show your bank and cash balances and check them against the bank statement and the till.

### Record Bank Receipts and Payments {#se-bank-entry}

The job: enter each line of the bank statement once.

Where: Bank.xlsx, the month's tab, from row 6. Receipts in columns A to F, payments in columns O to T.

| Receipts | Payments | Entry |
|----------|----------|-------|
| **A** | **O** | Date |
| **B** | **P** | Who paid you, or who you paid |
| **C** | **Q** | Sales invoice, or purchase invoice |
| **D** | **R** | Deposit reference, or cheque number, direct debit or other reference |
| **E** | **S** | Code letter (see below) |
| **F** | **T** | Amount |

Do, for the example's April statement (L2):

1. On row 6, type 20/04/2026, Lantern Tea Room, CCS-012, code DR and 640.00 in columns A to F.
2. On row 6, type 10/04/2026, Big Cheese Wholesale, BCW-4112, code CR and 2,040.00 in columns O to T.
3. On row 8, type 28/04/2026, Rosa Curdwell, code DL and 1,100.00 in columns O to T.

Check: `Apr!E1` and `Apr!S1` show 0. They are the receipts and payments less their analysis columns.

The messages: `Apr!O2` shows "Check all Receipts Code Letters entered" and `Apr!O1` shows "Check all payment code letters entered" when a row has no code or a code the tab does not know. Column E or S shows "Enter Code" on the row.

### Bank Code Letters {#se-bank-code-letters}

| Code | Receipt (column E) | Code | Payment (column S) |
|------|--------------------|------|--------------------|
| **BC** | Cash paid into the bank | **BC** | Cash withdrawn from the bank |
| **DR** | Received from a customer | **DR** | Paid to a customer (a refund) |
| **CR** | Received from a supplier (a refund) | **CR** | Paid to a supplier |
| **K** | Bank interest received | **W** | Net wages paid |
| **RV** | HMRC refund | **B** | Hire purchase interest, leasing and bank charges |
| **DL** | Capital you put into the business | **J** | Bank loan and overdraft interest |
| **X** | Contra: a movement between your own accounts | **RP** | Payment to HMRC |
| | | **DL** | Drawings |
| | | **X** | Contra: a movement between your own accounts |

Bank interest received (code K) and bank charges and interest paid (codes B and J) reach the `Profit & Loss Account` from the Bank workbook. Do not enter them on Sales or Purchases.

### Reconcile the Bank {#se-bank-reconciliation}

The job: prove that the bank tab agrees with the bank statement at the month end.

Where: Bank.xlsx, the month's tab, `Apr!A1` to `Apr!A4`.

| Cell | Entry |
|------|-------|
| `Apr!A1` | The opening bank balance (April only; later months read the month before) |
| `Apr!A2` | No entry: the opening balance plus receipts less payments |
| `Apr!A3` | The closing balance on the bank statement |
| `Apr!A4` | No entry: `Apr!A2` less `Apr!A3` |

Do: type the statement's closing balance in `Apr!A3`.

Check: `Apr!A4` shows 0 and `Apr!B4` reads "Bank Balances with Statement".

The message: `Apr!B4` reads "Check Bank Entries With Statement" while `Apr!A4` is not 0. Look for a missing line, a line entered twice or a wrong amount.

### The Cash Book {#se-cash}

Cash.xlsx works as Bank.xlsx does, for the till or cash box. Receipts go in columns A to F and payments in columns L to Q.

| Code | Receipt (column E) | Code | Payment (column P) |
|------|--------------------|------|--------------------|
| **BB** | Cash drawn from the bank | **BB** | Cash paid into the bank |
| **DR** | Received from a customer | **CR** | Paid to a supplier |
| **CR** | Received from a supplier | **DR** | Paid to a customer |
| **DL** | Capital you put in | **W** | Net wages paid |
| | | **J** | Hire purchase interest and leasing |
| | | **RP** | Payment to HMRC |
| | | **DL** | Drawings |

Example (L2, April): row 6 receives the month's cash takings of 2,770.00 with code DR, and pays 2,770.00 into the bank with code BB.

Check: count the cash and type the count in `Apr!A3`. `Apr!A4` shows 0 and `Apr!B4` reads "Cash Balanced". In the example the till keeps its float of 150.00.

The message: `Apr!B4` reads "Check Cash Entries With Count" while `Apr!A4` is not 0.

## Stock Control {#se-stock-control}

The job: carry the value of goods for resale from the start of the year to its end, so that cost of sales counts only the stock you sold.

Where: Financialaccounts.xlsx, tab `StockControl`.

Do:

1. Type the opening stock value in `StockControl!AB6`. Example (L2): 5,200.
2. At the year end, count the stock and type its value at cost in `StockControl!AB30`. Example (L2): 5,600.
3. To estimate the stock each month, type in `StockControl!H4` the average cost of materials as a percentage of the sales of product A, and in `StockControl!N4` and `StockControl!T4` the same for products B and C. With 0 in all three, the tab gives no monthly estimate and the year's cost of sales uses the two counted values.

Check: `Profit & Loss Account!B14`, purchases after stock adjustment, is the purchases on code S plus the opening stock less the closing stock. The cost of sales on `Profit & Loss Account!B17` adds the subcontractors and other direct costs. Example (L2): 47,250.

`StockControl!D6` is a formula that reads `StockControl!AB6`. Do not type in it.

## Fixed Assets {#se-fixed-assets}

A fixed asset is an item the business keeps and uses for more than one year, not for resale: a till, a computer, a van.

![Schedule tab at the end of step L2: the van owned at the start of the year, and the till and the computer bought on 2 June 2026, each with its cost, its rate, the year's depreciation and its book value](screenshots/fixed-assets.png)

### Depreciation Rates {#se-depreciation-rates}

The workbook depreciates each kind of asset on its cost at the rate on the `Admin` tab:

| Category | Rate | Cell |
|----------|-----:|------|
| Land and property | 0% | `Admin!G13` |
| Plant and machinery | 10% | `Admin!G14` |
| Fixtures and fittings | 20% | `Admin!G15` |
| Computer equipment | 33% | `Admin!G16` |
| Motor vehicles | 25% | `Admin!G17` |

These rates are the package's accounting policy. HMRC sets no depreciation rate, and depreciation is not allowed for tax: the self-employment pages add it back and deduct capital allowances in its place.[^REF008] You can change a rate on the `Admin` tab.

### Record a Fixed Asset {#se-fixed-asset-additions}

The job: enter an asset you bought in the year, so that the workbook depreciates it and claims its capital allowance.

Where: Purchases.xlsx with code FA, then Fixedassets.xlsx, tab `Schedule`, the NEW FIXED ASSETS section from row 59.

| Asset bought in the year | Block on `Schedule` | Rows |
|--------------------------|---------------------|------|
| Land and property | Land & Property | 61 to 63 |
| Plant and machinery | Plant & Machinery | 67 to 71 |
| Fixtures and fittings | Fixtures & Fittings | 75 to 79 |
| Computers | Computers | 83 to 87 |
| Car costing over the amount beside the heading | Motor Vehicles - costing over | 91 to 95 |
| Car costing under that amount | Motor Vehicles - costing under | 97 to 101 |
| Van or lorry | Motor Vehicles - Vans & Lorries | 103 to 107 |

Do, for the example's till (L2):

1. On Purchases tab `Jun`, enter 02/06/2026, Tillcraft Systems, code FA, 1,200.00.
2. On Fixedassets.xlsx tab `Schedule`, row 67, type the date in column B, the description in column C and the cost in column E.

Check: `FAreconciliation!E15` shows 0 and `FAreconciliation!B15` reads "Purchases reconcile with Fixed asset Schedule". On row 67, `Schedule!Q67` claims the Annual Investment Allowance of 1,200 and `Schedule!I67` charges depreciation of 120.

The message: `FAreconciliation!B15` reads "Purchases exceed Assets listed on Schedule" when an FA purchase is not on the `Schedule`, and "Assets listed on Schedule exceed Purchase values" when an asset on the `Schedule` has no FA purchase.

In the example both the till (1,200) and the computer (900) are on the Plant & Machinery rows, 67 and 68.

### Cars, Vans and Lorries {#se-cars-vans}

A car goes on the Cars rows, the two Motor Vehicles blocks that carry a cost heading. A car never goes on a Plant row. A Plant row claims 100% of the cost in the year of purchase as the Annual Investment Allowance. Cars do not qualify for that allowance.[^REF626] A car owned before the start of the year goes in the EXISTING FIXED ASSETS section, in rows 38 to 42 or 44 to 48.

A van or a lorry is not a car for capital allowances, and nor is a motorcycle bought from 6 April 2009.[^REF635] Put a van or a lorry on the Vans & Lorries rows. A van qualifies for the Annual Investment Allowance.[^REF660]

The rate for a car depends on its CO2 emissions. Check the figure for your car, then find the case:

| Car bought from April 2021 | Allowance | What the workbook does |
|----------------------------|-----------|------------------------|
| CO2 emissions 50g/km or less, or a second hand electric car | Main rate[^REF630] | Claims the main rate. Type nothing more. |
| CO2 emissions over 50g/km | 6% special rate[^REF628] | Claims the main rate until you type S in column AB. |
| New and unused, CO2 emissions 0g/km or electric, bought before April 2027 | 100% first-year allowance[^REF629] | Claims the main rate. Add the rest as shown below. |

**A car over 50g/km (6%).** Type S in column AB of the car's row, for example `Schedule!AB91`. The workbook then claims the special rate on the cost, `Admin!G6`, in column AC. Column R stays empty for that row. Next year, type S in column AB of the car's row in the existing section.

**A new zero-emission car (100%).** The Cars rows have no first-year allowance column. Add the rest of the cost to the capital allowances on your Self Assessment return. Next year, enter 0 as the tax written down value in column O of the car's row in the existing section.

**Private use.** If you use a car, a van or another asset both for business and privately, type the private share in column M of its row, for example 0.25 for 25% in `Schedule!M91`. The claim falls by the same share. The written down value in column S still falls by the whole allowance.[^REF676]

If an earlier year has a car on a Plant row, see [where does a car go in the fixed assets workbook](https://spreadsheets.diyaccounting.co.uk/articles/where-does-a-car-go-in-the-fixed-assets-workbook.html).

### Capital Allowances {#se-capital-allowances}

The workbook works out the Annual Investment Allowance, the writing down allowances and the balancing charges from the rates on the `Admin` tab: the Annual Investment Allowance in `Admin!G4`, the main rate in `Admin!G5` and the special rate in `Admin!G6`.

{{rates capital-allowances}}

The rule: the main rate of writing down allowance is 14% from April 2026, and 18% before. The special rate is 6%.[^REF010] An accounting period that includes 6 April 2026 needs a hybrid main rate.[^REF632] The workbook holds one main rate, the rate of its own tax year.

### Sell a Fixed Asset {#se-asset-sales}

The job: record an asset you sold or scrapped.

Do:

1. On Sales.xlsx, enter the sale proceeds with code FS.
2. On Fixedassets.xlsx tab `Schedule`, on the asset's row, type the date of sale in column U and the proceeds in column V.

Check: the asset's balancing allowance shows in column Y, or its balancing charge in column Z. `FAreconciliation!G15` reads "Sales reconcile with Fixed asset Schedule".

The rule: proceeds below the tax written down value give a balancing allowance; proceeds above it give a balancing charge.[^REF017][^REF264]

### Hire Purchase Agreements {#se-hire-purchase}

The job: record an asset bought on hire purchase, so that the year end shows what is still owed.

Where: Fixedassets.xlsx, tab `HPfinance`, from row 8.

Do:

1. Enter the supplier's invoice, VAT included, on Purchases with code FA, and the asset on `Schedule`, as for any asset.
2. Enter the agreement's admin charges on Purchases with code Y. Do not enter the interest on Purchases.
3. On `HPfinance`, type the agreement date (column B), the finance company (C), the reference (D), the amount financed without admin and interest (E), the admin charges (F), the total interest (G) and the number of months (H).
4. Each month, enter the payment on the Bank workbook. The part in `HPfinance!K8` is interest: enter it with code B. The rest, `HPfinance!J8`, repays the capital: enter it with code CR.

Check: `HPfinance!I8` shows the monthly payment. `HPfinance!E2` shows what is owed after the year end.

## Value Added Tax {#se-value-added-tax}

### VAT Status {#se-vat-status}

The job: tell the workbook whether the business is registered for VAT.

Where: Sales.xlsx, tab `Apr`, `Apr!H2`.

The workbook starts with VAT on, at the standard rate: `Apr!H2` holds 20. The H2 cell of each later month reads the month before, so one entry in `Apr!H2` sets the whole year. The H2 cell of each Purchases month reads the same Sales cell. Do not type in a Purchases H2 cell.

Do:

1. If the business is not registered for VAT, type 0 in Sales `Apr!H2`. The workbook then takes no VAT off any sale or purchase. Example: L2.
2. If the business is registered for the whole year, leave 20 in `Apr!H2`. Example: L3.
3. If the business registers during the year, type 0 in `Apr!H2`, then type 20 in the H2 cell of the month the registration takes effect.

Check: column H of each sale and purchase shows its VAT, and column I its value without VAT.

{{rates vat-registration}}

The rule: a business must register when its taxable turnover for the last 12 months goes over £90,000, and must apply within 30 days of the end of the month when it went over.[^REF608][^REF622] A business can register voluntarily below the threshold.[^REF609] The standard rate is 20%.[^REF024] The workbook holds the threshold in `Admin!F26` and the standard rate in `Admin!F27`. In the example the shop's turnover in L2 is 89,950, under the threshold. In L3 it adds wine and kitchenware, goes over and registers.

### Zero-Rated and Exempt Lines {#se-vat-zero-rated}

The job: enter a sale or a purchase that carries no VAT in a VAT-registered business.

Where: the sale's or purchase's row, column H.

Do:

1. Enter the row as usual, with the total in column G.
2. Type 0 in column H of that row. This replaces the row's VAT formula.

Check: column I equals column G on that row.

Example (L3, Sales tab `Apr`): row 5 is the week's cheese, 1,480.00, code A, with 0 typed in `Apr!H5`. Row 6 is the week's wine, 240.00, code B. Its VAT formula leaves 40.00 in `Apr!H6` and 200.00 in `Apr!I6`. On the Purchases tab `Apr`, the cheese from Big Cheese Wholesale (3,600.00) has 0 in `Apr!H7`. The wine from Brackwater Wines (1,080.00) carries VAT of 180.00 in `Apr!H8`. Rent, insurance and Dan Okafor's invoices have 0 in column H: they carry no VAT.

The rule: most food for people to eat is zero-rated.[^REF731] Every drink that contains alcohol is standard-rated.[^REF732] VAT Notice 701/14 lists the foods that are standard-rated, for example confectionery and crisps.

In a DIYA-GL book each line carries its VAT code: S for standard-rated, Z for zero-rated, E for exempt or outside the scope of VAT. The workbook written from the DIYA-GL book has 0 in column H of each Z and E line.

### Flat Rate Scheme {#se-vat-flat-rate}

The job: work out VAT under the Flat Rate Scheme.

Where: Sales.xlsx, tab `Apr`, `Apr!H4`.

Do: type the flat rate percentage for your trade in `Apr!H4`, for example 8.5.

Check: column H of each sale shows the gross sale times the flat rate. The Purchases H2 cells show 0, so no input VAT is taken off a purchase. The VAT return shows "FLAT RATE SCHEME APPLIED" and box 6 includes the VAT.

The rule: a business can join the scheme when it expects its VAT taxable turnover in the next 12 months to be £150,000 or less, excluding VAT.[^REF012] The rate depends on the trade.[^REF085] A business on the scheme reclaims no VAT on purchases, except on some capital assets over £2,000.[^REF269][^REF084]

### Read a VAT Return {#se-vat-return}

The job: read the nine boxes for a quarter.

Where: Vat.xlsx, tabs `VATQtr1` to `VATQtr5`, one for each possible quarter of the year. There are five so that quarters which do not start in April are covered.

![VATQtr1 tab in step L3, quarter to 30 June 2026: VAT due on sales 910.00, VAT reclaimed on purchases 859.80, and 50.20 to pay to HMRC](screenshots/vat-return.png)

Do:

1. Open Vat.xlsx, tab `VATQtr1`.
2. Select `VATQtr1!G5` and select the arrow beside it.
3. Select the last day of the quarter. Example (L3): 30/06/2026.

Check, for the example's first quarter (L3):

| Box | Cell | Example |
|-----|------|--------:|
| Due date | `VATQtr1!G7` | 07/08/2026 |
| 1, VAT due on sales | `VATQtr1!G9` | 910.00 |
| 2, VAT due on acquisitions | `VATQtr1!G11` | 0.00 |
| 3, total VAT due | `VATQtr1!G13` | 910.00 |
| 4, VAT reclaimed on purchases | `VATQtr1!G15` | 859.80 |
| 5, net VAT to pay | `VATQtr1!G17` | 50.20 |
| 6, sales without VAT | `VATQtr1!G21` | 28,200 |
| 7, purchases without VAT | `VATQtr1!G23` | 20,029 |

The rule: the return and the payment are due one calendar month and 7 days after the end of the quarter.[^REF079] Box 2 holds 0. The tab has no boxes 8 and 9: a business that needs them works them out by hand.

### File the Return {#se-vat-filing}

The job: send the nine boxes to HMRC.

The rule: a VAT-registered business files its return through software that is compatible with Making Tax Digital, and keeps its VAT records digitally.[^REF074][^REF075] Spreadsheets need bridging software to reach HMRC.[^REF077] The workbook does not send anything to HMRC.

DIY Accounting Submit reads the nine boxes from your workbooks and files the return. The video [File a VAT return from an Excel spreadsheet, self employed](https://submit.diyaccounting.co.uk/watch/vat-from-excel-self-employed) shows each step.

1. On Vat.xlsx, select the quarter's last day in `VATQtr1!G5`, as in [Read a VAT Return](#se-vat-return). Save and close every workbook.
2. Zip the package folder, so that one zip file holds all nine workbooks.
3. Open Submit's VAT return form, <https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html>. Enter your VAT registration number and the period of the return.
4. Drop the zip file on the box that says "Drop a file here". Submit fills in the nine boxes from Vat.xlsx.
5. Check the nine boxes against `VATQtr1`. You cannot type in them: to change a figure, correct the workbook and drop a new zip file.
6. Tick the declaration and select "Submit VAT return". Sign in to HMRC when it asks. Keep the form bundle number from the receipt.
7. Pay HMRC by the due date in `VATQtr1!G7`. From a UK bank account, pay HMRC VAT, account 11963155, sort code 08 32 00, with your 9-digit VAT registration number, without spaces, as the reference.[^REF808][^REF809] GOV.UK lists the other ways to pay and the details for a payment from abroad: <https://www.gov.uk/pay-vat/pay-using-another-payment-method>.

The zip file keeps the digital link that Making Tax Digital asks for. HMRC does not accept copy and paste as a digital link.[^REF798]

The four quarters of the example (L3):

| Quarter to | Due | Box 1 | Box 4 | Box 5 | Box 6 | Box 7 |
|---|---|---:|---:|---:|---:|---:|
| 30/06/2026 | 07/08/2026 | 910.00 | 859.80 | 50.20 | 28,200 | 20,029 |
| 30/09/2026 | 07/11/2026 | 915.00 | 859.80 | 55.20 | 28,445 | 19,609 |
| 31/12/2026 | 07/02/2027 | 920.00 | 859.80 | 60.20 | 32,290 | 21,609 |
| 31/03/2027 | 07/05/2027 | 925.00 | 955.80 | -30.80 | 28,205 | 19,289 |

A negative box 5 is a repayment from HMRC. Enter the payment to HMRC on the Bank workbook with code RP, and a repayment with code RV.

#### With an AI Assistant {#se-vat-filing-assistant}

An AI assistant connected to Submit can prepare the same return from a DIYA-GL book of your records:

1. Ask the assistant for the quarter's VAT return. It calls `derive_vat_return` with the quarter's end date. `derive_vat_return` works out the nine boxes, line by line from each line's VAT code. It also names any box that differs from the workbook's return.
2. Ask the assistant to prepare the return. It calls `prepare_vat_return`, which opens Submit's VAT return form with the nine boxes filled in.
3. Check the boxes against `VATQtr1`, tick the declaration and file. Nothing is filed until you file it yourself.

For the quarter to 30 June 2026 of the example (L3), `derive_vat_return` answers box 1 910.00, box 4 859.80, box 5 50.20, box 6 28,200 and box 7 20,029, the same as `VATQtr1`.

### The VAT Audit Trail {#se-vat-audit-trail}

Tab `Vatinterface` shows each month's figures that make up the boxes: sales without VAT (column D), VAT on sales (F), purchases without VAT (H) and VAT on purchases (J), with the running quarter totals in columns E, G, I and K. To trace a box to its entries, find the month on `Vatinterface`, then the month's tab on Sales or Purchases. Column H of that tab lists the VAT of each row.

### VAT Quarters That Cross the Year End {#se-vat-outside-year}

A VAT quarter can start before or end after the financial year. Vat.xlsx has six tabs for the months outside the year: `S02Y1` and `S03Y1` for the sales of the two months before the year, `S04Y2` to `S06Y2` for the sales of the three months after it, and `P02Y1` to `P06Y2` for the purchases of the same months. Enter those months' sales and purchases there with their dates, totals and VAT. They feed the VAT returns only, not the year's accounts.

### Changing VAT Status {#se-vat-changing-status}

- **Registering during the year.** Type the rate in the H2 cell of the month the registration takes effect, as in [VAT Status](#se-vat-status). The months before it keep 0.
- **Cancelling the registration.** Type 0 in the H2 cell of the first month after the registration ends. A business can ask to cancel when its taxable turnover falls below £88,000.[^REF002]
- **Joining or leaving the Flat Rate Scheme.** Type the flat rate in the H4 cell of the first month on the scheme, or 0 in the H4 cell of the first month after it.

Check the H2 and H4 cells of each month after the change: each reads the month before.

## Employees and Payroll {#se-employees-and-payroll}

### Run a Monthly Payroll {#se-payroll-run}

The job: pay an employee each month and carry the pay into the accounts.

Where: Payslips.xlsx, tab `Employee` for the employee's details, the month's tab for the pay run. The Payslip User Guide in the package explains each column.

Do, for the example's shop assistant (L4):

1. On tab `Employee`, type the business details, then Megan Lowther's details in the block EMPLOYEE DETAILS 01: her name, National Insurance number, tax code 1257L and start date 08/06/2026.
2. On tab `Jun`, enter her gross pay for June on her row of the monthly payroll: 1,450.00.
3. Repeat for each month to March.

Check: `Jun!M1` shows the gross pay, 1,450.00. On Financialaccounts.xlsx, `Wagesinterface!C6` shows the same.

The rule: a new employee gives you a P45, or completes the starter checklist.[^REF349] Megan Lowther completes it with statement A, so she is on tax code 1257L.[^REF156]

### Employment Allowance and Paying HMRC {#se-payroll-paye}

The job: pay HMRC each month's PAYE.

Where: Payslips.xlsx, tab `Payment`.

Each row is one tax month. Column C gives the date the payment is due, column I the amount. `Payment!P3` holds the Employment Allowance for the year, and column O ("Employment Allowance used") takes it off each month's payment.

Do, for June in the example (L4):

1. Type the month's employer NI in `Payment!O6`: 154.95. The allowance covers it.
2. Pay the amount in `Payment!I6` by `Payment!C6`, 22/07/2026: 112.36, the Income Tax of 80.20 and the employee's NI of 32.16.
3. Enter the payment on Bank.xlsx with code RP, and type the payment date and amount in `Payment!J6` and `Payment!L6`.

Check: `Payment!N6` shows 0 once the payment is entered. `Payment!P6` shows the allowance left.

The rule: an employer pays its PAYE bill by the 22nd of the next tax month, or the 19th by cheque.[^REF663] The Employment Allowance reduces an eligible employer's Class 1 National Insurance by up to £10,500 each tax year.[^REF733] The example claims it on its first Employer Payment Summary.

### Wages Interface {#se-wages-interface}

Tab `Wagesinterface` of Financialaccounts.xlsx carries each month's payroll into the accounts. Each row is one month.

| Column | Label on the sheet | Example: June (L4) |
|--------|--------------------|-------------------:|
| **C** | Gross Wages paid | 1,450.00 |
| **D** | Income Tax deducted | 80.20 |
| **E** | Employees National Insurance deducted | 32.16 |
| **F** | Other Deductions (student loan and other deductions on the payslip) | 0.00 |
| **G** | Net Wages Paid: no entry, C less D, E and F | 1,337.64 |
| **H** | Employers National Insurance | 154.95 |
| **I** | Recoverable Statutory Payments | 0.00 |
| **J** | Employers Pension Contributions | 0.00 |

When you use Payslips.xlsx, columns C to I read it: do not type in them. Type the employer's pension contributions in column J. When you run the payroll elsewhere, type each month's totals in columns C to F and H to J.

Check: `Profit & Loss Account!B21` shows the year's wages and employer costs. Example (L4): 16,049.50.

## Financial Accounts {#se-financial-accounts}

### Profit and Loss Account {#se-profit-and-loss}

Tab `Profit & Loss Account` shows each month in columns C to N and the year in column B. It needs no entries.

| Row | Line | Example (L2), year |
|-----|------|-------------------:|
| 9 | Sales turnover | 89,950 |
| 17 | Cost of sales | 47,250 |
| 19 | Gross profit | 42,700 |
| 34 | Depreciation | 2,085 |
| 35 | Administrative expenses | 14,781 |
| 39 | Profit before tax | 27,919 |

### Financial Health Check {#se-health-check}

Rows 41 to 46 of `Profit & Loss Account` show whether the business makes enough to pay for your drawings and your tax.

| Row | Line | Example (L2), year |
|-----|------|-------------------:|
| 42 | Self Employed Drawings: Bank and Cash code DL | 13,200 |
| 43 | CIS tax deducted | 0 |
| 44 | Income Tax and NI liability: one twelfth of the forecast each month | 3,986.84 |
| 45 | Financial Health Check: profit less drawings and tax | 10,732.16 |
| 46 | Capital introduced | 0 |

A negative figure on row 45 means that your drawings and tax take more than the business earns.

### Self Assessment Pages {#se-self-assessment}

Tabs `SE Short` and `SE Full` lay out the self-employment pages of the Self Assessment return, short and full, from the accounts. Copy the figures to your return online.[^REF361] They are password protected and need no entries.

![SE Full tab in step L4, boxes 15 to 27 and 32 to 42: turnover of 130,460, with the cost of goods, subcontractors, wages, travel, premises and office costs each in its own box](screenshots/se-full-income.png)

![SE Full tab in step L4, boxes 28 to 31 and 43 to 48: total expenses of 105,298, disallowable expenses of 2,292 and a net profit of 25,163](screenshots/se-full.png)

![SE Full tab in step L4, boxes 60 to 64: additions to net profit of 2,292 and a net business profit for tax purposes of 27,455](screenshots/se-full-tax.png)

Tab `VitalTax` gives the quarterly totals of income and expenses. See [What VitalTax Gives](#se-mtd-vitaltax).

### Income Tax {#se-income-tax}

Tab `Income Tax` estimates the Income Tax and Class 4 National Insurance on the year's profit. It is for your information. HMRC works out the bill from your return.

| Row | Line | Example (L2) |
|-----|------|-------------:|
| 5 | Profit from self-employment, after capital allowances and add-backs | 27,904.00 |
| 6 | Personal Allowance | 12,570.00 |
| 7 | Income on which tax is due | 15,334.00 |
| 11 | Income Tax | 3,066.80 |
| 12 | CIS deductions | 0.00 |
| 15 | Class 4 NI on profits between the lower and upper limits | 920.04 |
| 16 | Class 4 NI on profits over the upper limit | 0.00 |
| 18 | Total Income Tax and NI | 3,986.84 |

{{rates income-tax}}

The rule: the Personal Allowance is £12,570, the basic rate is 20% and the higher rate 40%.[^REF359][^REF021] Class 4 NI is 6% on profits between £12,570 and £50,270, and 2% above.[^REF360] The workbook reads the rates from the `Admin` tab: the Personal Allowance in `Admin!N4`, the taper threshold in `Admin!N5`, the bands from `Admin!M11` and the Class 4 rates and limits from `Admin!L20` to `Admin!N23`.

`Income Tax!E6` reduces the Personal Allowance by £1 for each £2 of profit over `Admin!N5`. The tab counts the self-employment profit only. It does not know your other income, the Marriage Allowance, pension contributions, Gift Aid or student loan repayments. When one of these applies, use the tab as a first estimate and take the bill from your return.

### Payments on Account {#se-payments-on-account}

Rows 21 to 27 of `Income Tax` show the two payments on account towards next year's bill, each half of this year's bill, due on 31 January and 31 July.[^REF023]

Example (L2): `Income Tax!E26` and `Income Tax!E27` each show 1,993.42, due on 31 January 2028 and 31 July 2028.

The notes in `Income Tax!B30` to `Income Tax!B32` read: payments on account are not due if the bill is under £1,000 or 80% was taxed at source.[^REF734] The notes in `Income Tax!B33` to `Income Tax!B35` link to the State Pension check: the full new State Pension needs 35 qualifying years of NI.

### Profit Forecast {#se-profit-forecast}

Tab `Profit Forecast` collects each month's actual profit from the `Profit & Loss Account` and projects the year end profit, tax and National Insurance. It needs no entries.

## The Year End {#se-year-end}

At the end of the year, do the month end for March, then the four jobs below in this order. The examples are L2's, for the 2026-27 tax year.

### Count the Stock {#se-year-end-stock}

The job: put a value on the goods for resale that you still hold.

1. On the last day of the year, count the goods for resale.
2. Value each item at what it cost you. When its selling price, less the costs of selling it, is lower, use that.[^REF816]
3. Type the total in `StockControl!AB30` of Financialaccounts.xlsx. Example: 5,600.

Check: `Profit & Loss Account!B17`, the cost of sales, changes. Example: 47,250.

### List the Unpaid Invoices {#se-year-end-unpaid-invoices}

The job: list what customers owe you and what you owe suppliers on the last day of the year.

1. On Sales.xlsx, copy each sale that is still unpaid to tab `ClosingDebtors`: the date, the customer, the reference and the amount, in columns A to G. Example: Lantern Tea Room, CCS-112, 780.
2. On Purchases.xlsx, copy each purchase that is still unpaid to tab `ClosingCreditors`. Example: Big Cheese Wholesale, BCW-4212, 3,330.

Check: `ClosingDebtors!M1` and `ClosingCreditors!M1` show the two totals.

Both invoices are already in the year's profit. The workbook counts a sale when you make it and a purchase when you receive the invoice. That is traditional accounting. The cash basis is the standard method for a sole trader, so your tax return must say that you used traditional accounting.[^REF674] Type X in `Business Details!C39`, and `SE Full!C42` shows it in box 10. On the short pages, put X in box 8 yourself.[^REF677]

### Bring the Fixed Assets Up to Date {#se-year-end-fixed-assets}

1. Check that each asset you bought is on the `Schedule` tab of Fixedassets.xlsx. `FAreconciliation!E15` must read 0.
2. Check that each asset you sold has its date in column U and its price in column V. `FAreconciliation!K15` must read 0.
3. Read the year's capital allowances in row 1: the Annual Investment Allowance in `Schedule!Q1` (2,100), the main rate allowance in `Schedule!R1` (0) and the special rate allowance in `Schedule!AC1` (0).

### Fill In the Tax Return {#se-year-end-tax-return}

Use the short pages when the year's turnover is below £90,000, the VAT threshold, and the full pages when it is not.[^REF221] The heading in `SE Short!A33` says when the full pages are needed. Copy each figure to the box with the same number.

| Figure | Short pages: box and cell | Full pages: box and cell | Example (L2) |
|--------|---------------------------|--------------------------|-------------:|
| Turnover | 9, `SE Short!D38` | 15, `SE Full!D55` | 89,950 |
| Net profit | 21, `SE Short!D71` | 47, `SE Full!D129` | 30,004 short, 27,919 full |
| Annual Investment Allowance | 23, `SE Short!D80` | 49, `SE Full!D139` | 2,100 |
| Net business profit for tax | 28, `SE Short!D99` | 64, `SE Full!O174` | 27,904 |
| Loss brought forward and used | 29, `SE Short!O94` | 74, `SE Full!O199` | 0 |
| Total taxable profit | 31, `SE Short!D106` | 76, `SE Full!O210` | 27,904 |

The net profit differs because the short pages leave depreciation (2,085) out of the expenses. The full pages list it in box 29 and add it back in box 44. Both give the same taxable profit.

### Dates {#se-year-end-dates}

| Date | What | Example (L2) |
|------|------|-------------:|
| 5 April 2027 | The tax year ends[^REF370] | |
| 31 October 2027 | A paper return is due[^REF019] | |
| 31 January 2028 | The online return is due, with the year's tax and the first payment on account[^REF020][^REF022][^REF023] | 3,986.84 and 1,993.42 |
| 31 July 2028 | The second payment on account is due[^REF023] | 1,993.42 |

[Payments on Account](#se-payments-on-account) says when they are not due.

## Making Tax Digital for Income Tax {#se-making-tax-digital}

Under Making Tax Digital for Income Tax a sole trader sends HMRC a quarterly update every three months, then the tax return, from compatible software.[^REF603][^REF607]

### Who Must Send Quarterly Updates {#se-mtd-who}

HMRC looks at your qualifying income: your total income from self-employment and property, before expenses.[^REF812] The tax return of an earlier year sets the start date:[^REF606]

| Tax return for | Qualifying income over | Quarterly updates start on |
|----------------|-----------------------:|----------------------------|
| 2024-25 | £50,000 | 6 April 2026 |
| 2025-26 | £30,000 | 6 April 2027 |
| 2026-27 | £20,000 | 6 April 2028 |

HMRC writes to you when your return is over the limit. You must check for yourself when no letter comes. Some people are exempt, for example a person who cannot use digital tools.[^REF813]

Example (L2): the shop's turnover for 2026-27 is 89,950, over £20,000. On that return its updates start on 6 April 2028. An earlier return over its limit starts them sooner.

### What VitalTax Gives {#se-mtd-vitaltax}

Tab `VitalTax` of Financialaccounts.xlsx groups the year's income and expenses in the categories of the tax return. Columns C to F hold the four quarters, and column G the year. It needs no entries in rows 5 to 29.

Each update covers the tax year so far, not one quarter.[^REF601] Add the columns up to the quarter you report:

| Update | Period | Columns to add | Turnover, row 5 (L2) | Deadline |
|-------:|--------|----------------|---------------------:|----------|
| 1 | 1 April to 30 June | C | 21,530 | 7 August |
| 2 | 1 April to 30 September | C and D | 43,280 | 7 November |
| 3 | 1 April to 31 December | C, D and E | 68,490 | 7 February |
| 4 | 1 April to 31 March | G | 89,950 | 7 May |

The month tabs run from 1 April to 31 March. Those are HMRC's calendar update periods. Choose them in your software before you send the first update.[^REF814]

Leave out row 26, depreciation. An update needs no accounting or tax adjustments.[^REF817] Depreciation and capital allowances go in the tax return at the year end. Example (L2): `VitalTax!G29`, the total expenses, is 62,031. Less the depreciation in `VitalTax!G26`, 2,085, it is 59,946.

When part of an expense is private, type the private percentage in column I of its row, from row 36 down. The tab then shows the part you cannot claim.

`VitalTax` sends nothing to HMRC. Bridging software connects to records kept in a spreadsheet and sends the update.[^REF613] The software must read the cells through a digital link: copy and paste is not one.[^REF815] DIY Accounting Submit does not send Income Tax updates today.

## Start Next Year's Workbook {#se-next-year}

The job: open next year's workbooks on this year's closing figures.

Before you start, `Mar!A4` must read 0 on this year's Bank and Cash workbooks, and the [year end](#se-year-end) must be done.

1. Download next year's Self Employed package from the [download page](https://spreadsheets.diyaccounting.co.uk/download.html?product=SelfEmployed). Extract it to a new folder. Do not copy this year's workbooks into it.
2. Type this year's closing figures in next year's cells, from the table.
3. Type your details again on `Business Details`, and your employees on the `Employee` tab of Payslips.xlsx.
4. Set the VAT rate in `Apr!H2` of next year's Sales.xlsx: 0 when you are not registered. Type a flat rate percentage in `Apr!H4` when you use one. See [VAT Status](#se-vat-status).

The example carries L2's closing figures to L3, the shop's next step:

| Figure | This year's cell | Next year's cell | L2 to L3 |
|--------|------------------|------------------|---------:|
| Bank balance | Bank.xlsx, `Mar!A2` | Bank.xlsx, `Apr!A1` | 22,954 |
| Cash in the till | Cash.xlsx, `Mar!A2` | Cash.xlsx, `Apr!A1` | 150 |
| Stock | Financialaccounts.xlsx, `StockControl!AB30` | Financialaccounts.xlsx, `StockControl!AB6` | 5,600 |
| Each unpaid sale | Sales.xlsx, `ClosingDebtors!G5` and down | Sales.xlsx, `OpeningDebtors!G5` and down | 780 |
| Each unpaid purchase | Purchases.xlsx, `ClosingCreditors!G5` and down | Purchases.xlsx, `OpeningCreditors!G5` and down | 3,330 |
| The van's cost | Fixedassets.xlsx, `Schedule!E50` | Fixedassets.xlsx, `Schedule!E50` | 7,500 |
| The van's depreciation to date | Fixedassets.xlsx, `Schedule!J50` | Fixedassets.xlsx, `Schedule!F50` | 3,750 |
| The van's tax written down value | Fixedassets.xlsx, `Schedule!S50` | Fixedassets.xlsx, `Schedule!O50` | 0 |
| The till's cost | Fixedassets.xlsx, `Schedule!E67` | Fixedassets.xlsx, `Schedule!E14` | 1,200 |
| The till's depreciation to date | Fixedassets.xlsx, `Schedule!J67` | Fixedassets.xlsx, `Schedule!F14` | 120 |
| The till's tax written down value | Fixedassets.xlsx, `Schedule!S67` | Fixedassets.xlsx, `Schedule!O14` | 0 |
| The computer's cost | Fixedassets.xlsx, `Schedule!E68` | Fixedassets.xlsx, `Schedule!E30` | 900 |
| The computer's depreciation to date | Fixedassets.xlsx, `Schedule!J68` | Fixedassets.xlsx, `Schedule!F30` | 90 |
| The computer's tax written down value | Fixedassets.xlsx, `Schedule!S68` | Fixedassets.xlsx, `Schedule!O30` | 0 |
| Losses still to use, when you send the full return: box 80 | Financialaccounts.xlsx, `SE Full!O224` | Financialaccounts.xlsx, `Business Details!D50` | 0 |
| Losses still to use, when you send the short return | Financialaccounts.xlsx, `Business Details!O55` | Financialaccounts.xlsx, `Business Details!D50` | 0 |

Use one of the two losses rows, for the return that you send. The two figures can differ, because the full return has boxes that the short one does not. Take away any part of the loss that you set against other income or carry back to an earlier year.

For each unpaid invoice, copy the date, the name and the reference too, in columns A to C.

For each fixed asset, take the cost from column E, the depreciation to date from column J and the tax written down value from column S. An empty column S means 0. Type them in columns E, F and O of next year's EXISTING FIXED ASSETS section, with the description in column C:

| Kind of asset | Rows in the existing section |
|---------------|------------------------------|
| Land and property | 8 to 10 |
| Plant and machinery | 14 to 18 |
| Fixtures and fittings | 22 to 26 |
| Computers | 30 to 34 |
| Cars | 38 to 42 and 44 to 48 |
| Vans and lorries | 50 to 54 |

Leave out an asset that you sold. Type the private share of an asset in column M again, and S in column AB for a car in the special rate pool. Enter an asset that is fully written off for tax too, with 0 in column O. In the year you sell it, the balancing charge in column Z shows the sale price.

Copy a hire purchase agreement that still runs to the existing agreements on tab `HPfinance`, from row 22.

Check: `FAreconciliation!E15` reads 0. Another figure means that an old asset is on the new assets' rows. `Schedule!E57` and `Schedule!F57` show this year's `Schedule!E1` and `Schedule!J1`, less the assets sold. Example: 9,600 and 3,960.

What does not carry:

- The last quarter's VAT and any tax you owe have no opening cell. Enter each payment on next year's Bank workbook on the day you pay it, with code RP. HMRC's repayment takes code RV. Example: L3's last quarter is a repayment of 30.80, so L4 enters it on 7 May with code RV.
- The business miles start again at 0.
- When a VAT quarter crosses the year end, enter the other year's months on the six extra tabs of Vat.xlsx. See [VAT Quarters That Cross the Year End](#se-vat-outside-year).

## Sales Invoice {#se-sales-invoice}

Salesinvoice.xlsx prints sales invoices. It does not link to the accounts: enter each invoice on the Sales workbook as well.

### Invoice Business Details {#se-invoice-business-details}

Where: Salesinvoice.xlsx, tab `Business Details`, column B, beside the labels in column A.

| Cell | Label in column A |
|------|-------------------|
| `Business Details!B2` | Business Logo Name |
| `Business Details!B3` | Business Name |
| `Business Details!B4` to `Business Details!B6` | Address Lines 1 to 3 |
| `Business Details!B7` | Post Code |
| `Business Details!B8` | Telephone |
| `Business Details!B9` | Fax number |
| `Business Details!B10` | Email |
| `Business Details!B11` | VAT Registration Number |
| `Business Details!B12` and `Business Details!B13` | Company Slogans 1 and 2 |
| `Business Details!B14` to `Business Details!B16` | Terms of Trade 1 to 3 |
| `Business Details!B17` and `Business Details!B18` | Footnotes 1 and 2 |

The rule: a VAT invoice shows a sequential number, the date, your name, address and VAT registration number, the customer's name and address, a description of the goods, and the VAT.[^REF389]

### Customers and Products {#se-invoice-customers-products}

- Tab `Customer Details`: one row for each customer, with an account number in column A (from 101), the credit terms in column B, the name and address in columns C to G and a delivery address from column I.
- Tab `Product Details`: one row for each product, with a product code in column A (from 1001), the description in column B, the selling price in column C and the VAT rate in column D.

### Produce an Invoice {#se-invoice-produce}

Where: tab `Invoice Database`, one row for each invoice. Row 1 gives the labels.

| Column | Label on the sheet |
|--------|--------------------|
| **A** | Enter 1 to ACTIVATE INVOICE |
| **B** | Sales Invoice Number |
| **C** | Invoice Date |
| **D** | Customer Account Number |
| **E** | Carriage Charge |
| **F**, **H**, **J**, **L**, **N** | Product Codes 1 to 5 |
| **G**, **I**, **K**, **M**, **O** | Quantity of each product |

Do:

1. Type the invoice on a new row of `Invoice Database`: number, date, customer account number, carriage, and each product code with its quantity.
2. Type 1 in column A of that row. Clear the 1 from the row of the invoice printed before.
3. Go to tab `Invoice Template` and print it.

Check: `Invoice Template` shows the customer's name and address, each product with its price and VAT, and the total.

## What the Workbooks Do Not Do {#se-scope}

The Self Employed workbooks keep the accounts and estimate the tax. Today they do not:

- send a VAT return, a Self Assessment return, a Making Tax Digital update or a payroll submission to HMRC. DIY Accounting Submit files VAT returns;
- work out Scottish or Welsh Income Tax rates;
- run a payroll calculation for HMRC: the Payslips workbook prints payslips and totals from the figures you enter or from its tables;
- know your income from outside the business;
- keep the accounts of a partnership.

## Contact Information {#se-contact-information}

Our website is the first place to look for any information: https://www.diyaccounting.co.uk/

These spreadsheets are free to use, and the source is available to read. Use them for your own accounts, or for your clients' accounts if you are an accountant or bookkeeper. Please do not redistribute them. Point people at the download page instead. Copyright (C) 2006-2026 DIY Accounting Limited. Licensed under the PolyForm Internal Use License 1.0.0 with an additional grant for accountants. Downloads: https://spreadsheets.diyaccounting.co.uk/. Source: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk.

Please raise a question in our discussion forum here: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/discussions

Or donate to help keep the packages updated here: https://www.paypal.com/donate/?hosted_button_id=XTEQ73HM52QQW
