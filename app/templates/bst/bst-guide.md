---
title: DIY Accounting Basic Sole Trader User Guide
product: bst
taxData: se
docs: Basic Sole Trader User Guide
videos: {}
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# DIY Accounting Basic Sole Trader User Guide {#bst-user-guide}

The Basic Sole Trader workbook keeps the accounts of a self-employed business for one tax year, 6 April to 5 April. You enter two lists: sales on the twelve sales sheets and purchases on the twelve purchase sheets. The workbook works out the monthly profit and loss account, the money owed to and by the business, the capital allowances, the figures for the self-employment (short) pages of the tax return, and an estimate of the Income Tax and Class 4 National Insurance on the profit.

A first-year walk-through on a worked example, the Curdwell Cheese Shop, is the companion guide [Basic Sole Trader - Getting Started](https://spreadsheets.diyaccounting.co.uk/guides/bst-getting-started.html). The package holds it as a PDF. Each section below gives the job, the sheet and cells, what to type, the cell that shows it worked, and the rule with its source.

## Contents {#bst-contents}

- [Getting Started](#bst-getting-started)
- [Preparing to Get Started](#bst-preparing-to-get-started)
- [Protection and Parameters](#bst-protection-and-parameters)
- [Sales Sheets](#bst-sales-spreadsheet)
- [Purchase Sheets](#bst-purchases-spreadsheet)
- [Stock](#bst-stock)
- [Bank Account Transactions](#bst-bank-account-transactions)
- [Financial Accounts](#bst-financial-accounts)
- [The Year End](#bst-year-end)
- [Taxation](#bst-taxation)
- [Making Tax Digital for Income Tax](#bst-making-tax-digital)
- [What the Workbook Does Not Do](#bst-what-the-workbook-does-not-do)
- [Where to Enter Each Figure](#bst-cell-map)
- [Contact Information](#bst-contact-information)
- [Glossary: Purchase Column Headings](#bst-glossary-purchase-column-headings)

## Getting Started {#bst-getting-started}

### Download and Install {#bst-download-and-install}

1. Go to the download page, https://spreadsheets.diyaccounting.co.uk/download.html. The packages are free to download.
2. Choose Basic Sole Trader and the tax year, then download the zip file.
3. Save the zip file in your Documents folder.
4. Right click the zip file and choose Extract All.
5. Open the extracted folder. It holds the workbook, this guide and the Getting Started guide. The workbook's name carries the last day of the tax year: `Financialaccountsto050427.xlsx` is the 2026-27 workbook, which ends on 5 April 2027.

### Open the Workbook {#bst-open-the-spreadsheet}

1. Open the workbook in Excel.
2. If Excel shows Protected View, choose Enable Editing.
3. The **Home** sheet links to every sheet. Click a link to go to the first entry cell of that sheet.
4. To come back, click the **Home** tab at the bottom of the window.

![Home sheet: one link for each sheet, in the four groups Preparation, Sales, Purchases and Results](screenshots/home.png)

| Preparation | Sales | Purchases | Results |
|-------------|-------|-----------|---------|
| Business Details | SalesApr to SalesMar | PurchasesApr to PurchasesMar | SE Short |
| Fixed Assets | | | Profit & Loss Acc |
| Debtors & Creditors | | | Income Tax |
| PurchasesStock | | | |

### First Sales and Purchases {#bst-first-sales-and-purchases}

1. Click **SalesApr** on the Home sheet. The first entry row is row 4, `SalesApr!A4`.
2. Enter the month's sales, one row each, as in [Sales Sheets](#bst-sales-spreadsheet).
3. Click **PurchasesApr**. The first entry row is row 5, `PurchasesApr!A5`. Row 4 is the mileage claim and takes no entry.
4. Enter the month's purchases, one row each, as in [Purchase Sheets](#bst-purchases-spreadsheet).
5. Check: `Profit & Loss Acc!D4` shows April's sales total and `PurchasesApr!E1` is blank. A figure in `PurchasesApr!E1` is the value of purchases with no expense code.

### First Stocktake {#bst-first-stocktake}

If the business sells goods from stock, click **PurchasesStock** on the Home sheet and enter the value of the stock held at the start of the year in `PurchasesStock!D5`. A new business with no stock enters 0. See [Stock](#bst-stock).

### Month End {#bst-month-end}

At the end of each month:

1. Check the bank statements against the month's sales and purchases, and add anything missing (bank charges, interest, direct debits). See [Bank Account Transactions](#bst-bank-account-transactions).
2. Enter the payment method on every sale and purchase paid during the month.
3. Check **Debtors & Creditors**: the month's row shows the sales still to be received and the purchases still to be paid.
4. Check the month's column on **Profit & Loss Acc**.
5. If you want to stop accidental changes to a finished month, protect its sheets with Review > Protect Sheet.

## Preparing to Get Started {#bst-preparing-to-get-started}

Before the first entry, enter the business details and the position at the start of the year: the stock held, the money owed to and by the business, and the assets brought forward.

### Business Details {#bst-business-details}

The job: give the business details that the tax return pages print.

- Where: **Business Details**.
- Do: enter your name in `Business Details!C5`, the description of the business in `Business Details!C8` (box 1, under its label in C7) and the postcode in `Business Details!C17` (box 2). Use `Business Details!C10` and `Business Details!C12` when the description needs more lines. The sheet has no box for the address.
- Check: **SE Short** shows the name in `SE Short!C8`, the description in `SE Short!C13` and the postcode in `SE Short!C22`.

The start and end dates of the year and the date the accounts are made up to come from the Admin sheet.

![Business Details sheet of the Curdwell Cheese Shop: its name, its tax reference, the description of the business and the postcode BD24 9ZZ](screenshots/business-details.png)

### Money Owed at the Start of the Year {#bst-opening-debtors-and-creditors}

The job: record the money customers owed the business and the money the business owed suppliers on the first day of the year.

- Where: **Debtors & Creditors**, row 3.
- Do: enter the total owed by customers in `Debtors & Creditors!C3` and the total owed to suppliers in `Debtors & Creditors!F3`. In the first year of a new business, enter 0 in both.
- Check: `Debtors & Creditors!C29` and `Debtors & Creditors!F29` include the two figures.

The two cells hold the figures for the whole year. When an amount owed at the start is paid during the year, do not enter it on a sales or purchase sheet: it belongs to last year's accounts. `Debtors & Creditors!C29` and `Debtors & Creditors!F29` add the start figures to the months still unpaid, so at the year end they still include them.

### Fixed Assets {#bst-opening-fixed-assets}

The job: bring forward the assets on which capital allowances were claimed in earlier years.

- Where: **Fixed Assets**, the first section, EXISTING FIXED ASSETS, rows 6 to 57. It has one block for each kind of asset. Cars bought earlier go in rows 38 to 42 or 44 to 48, and vans in rows 50 to 54.
- Do: on one row for each asset, enter the date bought in column B, the description in column C, the purchase reference in column D and the written down value in column I, as in last year's workbook (column M of last year's row). For an asset also used privately, enter the private use share in column G, for example 0.25 for 25%.
- Check: `Fixed Assets!I57` shows the total written down value brought forward, and column L shows this year's writing down allowance on each row.

The written down value is the cost less the capital allowances already claimed. It is not the value after depreciation in the accounts.

## Protection and Parameters {#bst-protection-and-parameters}

### Worksheet Protection {#bst-worksheet-protection}

The sheets are not protected. A typed entry in a cell that holds a formula replaces the formula, so type only in the entry columns this guide names. Keep a copy of the workbook as downloaded: if a formula is overwritten, copy the cell back from it.

The **Admin** sheet holds the dates and the tax rates for the year: the capital allowance rates in `Admin!G4` and `Admin!G5`, the mileage rates in `Admin!G21` and `Admin!G22`, the Income Tax allowance and bands from `Admin!N4` to `Admin!N14`, the Class 4 National Insurance rates and limits in `Admin!L20`, `Admin!L23`, `Admin!N20` and `Admin!N23`, and the VAT registration threshold in `Admin!F26`. It takes no entries.

### Formulae Parameters {#bst-formulae-parameters}

The row formulas on the sales and purchase sheets run to row 204: about 200 entries a month. For more, copy the formula cells of row 204 down. Select the formula cells of row 204, drag the small square at the bottom right corner of the selection down to the rows you need, and release. Copy down only: dragging a formula across the columns changes what it adds up.

### Column Totals {#bst-column-totals}

Row 1 of each sales and purchase sheet totals its column to row 300. For example `SalesApr!F1` adds `SalesApr!F4` to `SalesApr!F300`, and `PurchasesApr!G1` adds row 4 to row 300. Rows 205 to 300 count in the totals but have no row formulas until you copy them down.

### Printing Parameters {#bst-printing-parameters}

The print area of each sales and purchase sheet is its first 68 rows. To print more rows, select the rows to print, then choose Page Layout > Print Area > Set Print Area.

## Sales Sheets {#bst-sales-spreadsheet}

Record each sale on the sheet of the month it happened, from April to March. Sales from 1 to 5 April at the end of the tax year go on **SalesMar**.

![SalesApr sheet: four weeks of shop takings from row 4, each with its date, customer, reference, payment method and value, and the month's total of 4,320.00 in row 1](screenshots/sales-apr.png)

### Entering a Sale {#bst-sales-entry}

The job: record each sale, on its own row from row 4.

| Column | What to enter |
|--------|---------------|
| A | The date of the sale |
| B | The customer, or the source of the sale (for example "Shop takings") |
| C | Your invoice number or reference |
| D | How the customer paid (Cash, Bank, Card), entered once the money is received. Leave it blank until then. |
| E | Business miles driven for this sale, if you claim mileage. See [Mileage Allowances](#bst-mileage-allowances). |
| F | The value of the sale |
| G | Other business income that is not a sale, for example a start-up grant. Do not put it in column F as well. |
| J | Construction subcontractors only: the tax a contractor deducted, from the CIS statement |
| K | Construction subcontractors only: the CIS statement reference |

Check: `SalesApr!F1` shows the month's sales and `Profit & Loss Acc!D4` shows the same figure.

### What the Sales Sheet Fills In {#bst-sales-formula-columns}

- **Column H** shows the value of a sale while column D is blank: a sale not yet paid for.
- **Column I** shows how many days the sale has been unpaid, counted to the date in `SalesApr!I1`.

### What Happens to a Sale {#bst-sales-what-happens-next}

Row 1 totals each column to row 300. **Profit & Loss Acc** reads each month's total into its sales row, **SE Short** reads the year's sales into box 9, and **Debtors & Creditors** reads the month's unpaid sales from column H. Miles in column E join the purchase sheet's miles in the mileage claim.

## Purchase Sheets {#bst-purchases-spreadsheet}

Record each purchase on the sheet of the month it happened, from April to March. Purchases from 1 to 5 April at the end of the tax year go on **PurchasesMar**.

![PurchasesApr sheet: five purchases from row 5, each with its date, supplier, reference, payment method, expense code and value, and the month's total of 3,383.00 in row 1](screenshots/purchases-apr.png)

### Entering a Purchase {#bst-purchases-entry}

The job: record each purchase, on its own row from row 5.

| Column | What to enter |
|--------|---------------|
| A | The date of the purchase |
| B | The supplier |
| C | The supplier's invoice number or your reference |
| D | How you paid (Bank, Cash, Card, a cheque number), entered once it is paid. Leave it blank until then. |
| E | The expense code letter, from the [Glossary](#bst-glossary-purchase-column-headings). The cell offers the letters in a drop-down list. |
| F | Business miles for this purchase or journey, if you claim mileage |
| G | The value of the purchase, including any VAT you paid |
| X | For a fixed asset (code F) only: a description. For a vehicle, give the make, model, date first registered and registration mark. |
| Y | Construction contractors only: the tax deducted from a subcontractor's payment |
| Z | Construction contractors only: the CIS certificate or verification number |

Check: `PurchasesApr!G1` shows the month's purchases and `PurchasesApr!E1` is blank.

The workbook's messages when an entry is wrong:

- **Enter Letter** in column E: the row has a value in column G and no expense code.
- A figure in `PurchasesApr!E1`: the total of the month's purchases that have no expense code. Row 3 of **Profit & Loss Acc** then shows "Purchase analysis errors" with the same total.
- **FIXED ASSETS requires updating with new additions** in `PurchasesApr!X2`: the fixed assets bought to date on the purchase sheets (`PurchasesApr!X1`) exceed the additions on the **Fixed Assets** sheet (`Fixed Assets!E110`). Enter the new asset on the Fixed Assets sheet, as in [Entering an Asset on the Fixed Assets Sheet](#bst-fixed-assets-sheet-entry).

### What the Purchase Sheet Fills In {#bst-purchases-formula-columns}

- **Column H** shows the value of a purchase while column D is blank: a purchase not yet paid.
- **Column I** shows how many days the purchase has been unpaid.
- **Columns J to W** split each purchase into its expense heading by the letter in column E.
- **Cell X1** totals the fixed assets bought so far this year, and **cell X2** shows the message above when the Fixed Assets sheet is behind.

### Mileage Claim {#bst-purchases-mileage-allowances}

Row 4 of each purchase sheet holds the month's mileage claim, under Motor Expenses (code M). It takes no entry. The sheet adds the miles in column F of the purchase sheet and column E of the sales sheet to the miles of the months before, and claims the approved rate on them: the rate for the first 10,000 business miles in `Admin!G21` and the rate after that in `Admin!G22`, each for its own tax year.[^REF199][^REF200]

{{rates mileage}}

You cannot claim the mileage rate for a vehicle whose running costs or capital allowances you claim, and once you use the mileage rate for a vehicle you keep using it for as long as the business uses that vehicle.[^REF400][^REF658]

## Stock {#bst-stock}

The job: adjust the purchases of stock to the cost of the goods sold, using the stock held at each end of the year.

![PurchasesStock sheet at the start of the year: opening stock of 4,000 on 6 April 2026, repeated at the end of April](screenshots/purchases-stock.png)

![PurchasesStock sheet at the end of the year: closing stock of 5,200 on 5 April 2027, with January and February still at the opening 4,000](screenshots/purchases-stock-closing.png)

- Where: **PurchasesStock**.
- Do: enter the value of the stock held on the first day of the year in `PurchasesStock!D5`, and the value of the stock held on the last day in `PurchasesStock!D30`. Value stock at what it cost you.
- Check: `Profit & Loss Acc!C6` shows the cost of sales: opening stock plus the stock purchases (code S) less closing stock.

The month-end cells `PurchasesStock!D7` to `PurchasesStock!D27` repeat the opening stock. A stock count at a month end, typed in that month's cell, makes the monthly profit more accurate. The year's profit uses `PurchasesStock!D5` and `PurchasesStock!D30`.

Under the cash basis there is no stock adjustment: see [Cash Basis or Traditional Accounting](#bst-cash-basis).

## Bank Account Transactions {#bst-bank-account-transactions}

The workbook works with or without a separate business bank account. Each month, go through every account the business uses, business or personal:

1. Enter on the month's purchase sheet every business payment not yet entered: bank charges, interest, direct debits with no invoice. Bank and card charges and interest are code I.[^REF262]
2. Enter on the month's sales sheet every business receipt not yet entered, including bank interest on a business account.
3. Fill in column D on every sale and purchase paid during the month, so Debtors & Creditors shows only what is still owed.

Keep the records of all business income and spending, with receipts, for at least 5 years after the 31 January deadline of the tax year.[^REF371][^REF220]

## Financial Accounts {#bst-financial-accounts}

### Fixed Assets and Capital Allowances {#bst-fixed-assets}

A fixed asset is something the business keeps and uses, such as equipment or a vehicle. Its cost is not an expense in the profit and loss account. Instead the business claims capital allowances on it, and depreciation in the accounts is not allowed for tax.[^REF193]

![Fixed Assets sheet: a used van bought on 12 May 2026 for 7,500.00 on the Vans & Lorries rows, with an allowance of 7,500.00 and nothing left to carry forward](screenshots/fixed-assets.png)

Items you would normally use for less than 2 years are expenses, not fixed assets. Equipment you keep for the business is a capital allowance under traditional accounting.[^REF675] The heading of purchase column W, "items over £100", is the workbook's suggestion for small items, not an HMRC limit: choose a policy and keep to it.

The Annual Investment Allowance claims the whole cost of equipment, machinery and vans in the year of purchase, up to £1,000,000 a year. The workbook holds the share it claims in `Admin!G4`.[^REF618] Cars do not qualify for the Annual Investment Allowance.[^REF626] A car claims the main rate of writing down allowance each year, held in `Admin!G5`, on the cost less the allowances already claimed.[^REF010]

{{rates capital-allowances}}

When an asset is also used privately, enter the private use share in column G of its row, and the workbook reduces its allowances by that share.[^REF676] The written down value in column M still falls by the whole allowance.

#### Where a Car Goes {#bst-where-a-car-goes}

The section headed NEW FIXED ASSETS Bought AFTER, from row 59 of the Fixed Assets sheet, has one block for each kind of asset:

| Asset bought in the year | Block on the Fixed Assets sheet | Rows |
|--------------------------|---------------------------------|------|
| Land and property | Land & Property | 61 to 63 |
| Plant and machinery | Plant & Machinery | 67 to 71 |
| Fixtures and fittings | Fixtures & Fittings | 75 to 79 |
| Computers | Computers | 83 to 87 |
| Car costing over the amount beside the heading | Motor Vehicles - costing over | 91 to 95 |
| Car costing under that amount | Motor Vehicles - costing under | 97 to 101 |
| Van or lorry | Motor Vehicles - Vans & Lorries | 103 to 107 |

A car goes on the Cars rows, the two Motor Vehicles blocks that carry a cost heading. A car never goes on a Plant row: a Plant row claims the Annual Investment Allowance, and cars do not qualify for it.[^REF626] A van or a lorry is not a car, and nor is a motorcycle bought from 6 April 2009. Put a van or a lorry on the Vans & Lorries rows, where it claims the Annual Investment Allowance.[^REF634][^REF660] In a DIYA-GL book, state a van as a van, and the workbook written from your records puts it on these rows.

The Cars rows claim the main rate of writing down allowance on the cost of the car: 14% for Income Tax from 6 April 2026, 18% before. Column G, the private use share, reduces the claim by the same share, and column M still falls by the whole allowance.[^REF010][^REF676]

The rate for a car depends on its CO2 emissions. Check the figure for your car, then find the case:

| Car bought from April 2021 | Allowance on GOV.UK | What the workbook does |
|----------------------------|---------------------|------------------------|
| New or second hand, CO2 emissions 50g/km or less, or a second hand electric car | Main rate | Claims the main rate. Type nothing more. |
| New or second hand, CO2 emissions over 50g/km | 6% special rate | Claims the main rate. |
| New and unused, CO2 emissions 0g/km or electric, bought before April 2027 | 100% first-year allowance | Claims the main rate. Add the rest as shown below. |

Source: [GOV.UK: business cars](https://www.gov.uk/capital-allowances/business-cars) and [GOV.UK: 100% first-year allowances](https://www.gov.uk/capital-allowances/first-year-allowances).

**A car over 50g/km (6%).** GOV.UK puts a car with CO2 emissions over 50g/km in the special rate pool, which has a writing down allowance of 6% ([GOV.UK: rates and pools](https://www.gov.uk/work-out-capital-allowances/rates-and-pools)). The Cars rows claim the main rate.

**A new zero-emission car (100%).** The Cars rows have no first-year allowance column. Add the rest of the cost to the capital allowances on your Self Assessment return.[^REF629] Next year, enter 0 as the written down value in column I of the car's row in the existing section.

**A period that includes 6 April 2026.** GOV.UK says to work out a hybrid rate for an accounting period that includes the day the rate changed ([GOV.UK: rates and pools](https://www.gov.uk/work-out-capital-allowances/rates-and-pools)). The workbook holds one main rate.

If an earlier year has a car on a Plant row, see [where does a car go in the fixed assets workbook](https://spreadsheets.diyaccounting.co.uk/articles/where-does-a-car-go-in-the-fixed-assets-workbook.html).

#### Buying an Asset: the Purchase Sheet {#bst-fixed-assets-purchases-entry}

The job: record what the asset cost and how it was paid.

- Where: the purchase sheet of the month it was bought.
- Do: enter the purchase on its own row with expense code F, and describe the asset in column X of the same row.
- Check: column W of the row shows the cost, and the sheet's cell X2 shows **FIXED ASSETS requires updating with new additions** until the asset is on the Fixed Assets sheet.

#### Entering an Asset on the Fixed Assets Sheet {#bst-fixed-assets-sheet-entry}

The job: put the asset on the row that claims the right allowance.

- Where: **Fixed Assets**, the block for the kind of asset in [Where a Car Goes](#bst-where-a-car-goes).
- Do: on the block's first free row, enter the date bought in column B, the description in column C, the purchase reference in column D and the cost in column E. For an asset also used privately, enter the private use share in column G.
- Check: the row's allowance shows in column K (Annual Investment Allowance) or column L (writing down allowance), `Fixed Assets!E110` includes the cost, and cell X2 on the purchase sheet shows its column heading again.

When an asset is sold or scrapped, enter the money received on the sales sheet. On the asset's row of the Fixed Assets sheet, enter the date sold in column O and the amount received in column P.

#### What the Fixed Assets Sheet Fills In {#bst-fixed-assets-formula-columns}

- **Column J** shows the Annual Investment Allowance share, from `Admin!G4`.
- **Column K** works out the Annual Investment Allowance on an asset bought in the year.
- **Column L** works out the writing down allowance on a car, and on the written down value brought forward.
- **Column M** works out the written down value carried to next year.
- **Column Q** works out a balancing allowance when an asset is sold for less than its written down value, and **column R** a balancing charge when it is sold for more.[^REF017][^REF264]
- Row 1 totals each column for the whole sheet, and **SE Short** reads the totals into the capital allowance boxes.

### Profit and Loss Account {#bst-profit-and-loss-account}

No entries. The sheet adds up the sales and purchase sheets month by month and for the year.

![Profit & Loss Acc sheet: the year, April and March, from sales turnover of 63,000 to a net profit of 26,097 and a net income after tax of 17,030](screenshots/profit-loss.png)

| Row | What it shows |
|-----|---------------|
| 3 | Purchase analysis errors: purchases with no expense code, when there are any |
| 4 | Sales turnover, from the sales sheets |
| 6 | Cost of sales: stock purchases adjusted for the stock at each end of the year |
| 9 | Gross profit: sales less cost of sales |
| 11 to 21 | Expenses by heading, from the purchase sheets |
| 22 | Total expenses |
| 24 | Net profit or loss: gross profit less total expenses |
| 26 | Capital allowances, from SE Short |
| 28 | Net taxable profit |
| 32 and 33 | The estimated Income Tax and Class 4 National Insurance, from the Income Tax sheet |
| 35 | Net income after tax |

Column C is the year, and columns D to O are April to March.

### Debtors & Creditors {#bst-debtors-and-creditors}

No entries apart from row 3 (see [Money Owed at the Start of the Year](#bst-opening-debtors-and-creditors)). Each month's row shows the month's sales still unpaid (column C) and purchases still to be paid (column F), read from column H of the month's sales and purchase sheets. The figures are right only when column D is kept up to date.

![Debtors & Creditors sheet at the year end: 940.00 owed by customers and 3,840.00 owed to suppliers, each with the amount owed at the start of the year and March's unpaid items](screenshots/debtors-creditors.png)

`Debtors & Creditors!C29` is the total owed by customers and `Debtors & Creditors!F29` the total owed to suppliers, both including the amounts owed at the start.

### Self Employment Tax Return (Short) {#bst-self-employment-tax-return-short}

No entries. **SE Short** lays out the figures for the self-employment (short) pages of the tax return, SA103S, with the same box numbers.[^REF221]

![SE Short sheet, boxes 9 to 22: turnover of 63,000, total allowable expenses of 36,903 in box 20 alone, and a net profit of 26,097](screenshots/se-short.png)

![SE Short sheet, boxes 23 to 32: an Annual Investment Allowance of 7,500 and total taxable profits of 18,597](screenshots/se-short-2.png)

| Box | What it holds | Cell |
|-----|---------------|------|
| 9 | Turnover | `SE Short!D38` |
| 11 to 19 | Expenses by heading, filled in when turnover is at or over the VAT registration threshold | `SE Short!D46` to `SE Short!O60` |
| 20 | Total allowable expenses | `SE Short!O64` |
| 21 | Net profit | `SE Short!D71` |
| 22 | Net loss | `SE Short!O71` |
| 23 | Annual Investment Allowance | `SE Short!D80` |
| 25 | Other capital allowances | `SE Short!O80` |
| 26 | Balancing charges | `SE Short!O85` |
| 28 | Net business profit for tax purposes | `SE Short!D99` |
| 31 | Total taxable profits from this business | `SE Short!D106` |

When turnover is under the VAT registration threshold in `Admin!F26`, the form lets you give the total expenses in box 20 alone, and the sheet leaves boxes 11 to 19 blank.[^REF222] The [Glossary](#bst-glossary-purchase-column-headings) shows which box each expense code reaches.

The box numbers match the SA103S for 2025-26, the latest form HMRC has published. That form also has boxes the sheet does not fill: 10.1 (the trading income allowance), 24.1 (the zero-emission car allowance), 25.1 and 25.2 (structures and buildings allowances).[^REF677] Check each box against the SA103S for your own tax year before you copy it.

### Draft Tax Calculation {#bst-draft-tax-calculation}

The **Income Tax** sheet estimates the Income Tax and Class 4 National Insurance on the business profit alone. The tax you pay also depends on your other income and allowances.

![Income Tax sheet: a profit of 18,597.00, Income Tax of 1,205.40, Class 4 National Insurance of 361.62, a total of 1,567.02 and two payments on account of 783.51](screenshots/income-tax.png)

| Cell | What it shows | Rate or limit read from |
|------|---------------|-------------------------|
| `Income Tax!E5` | The taxable profit, from SE Short box 31 | |
| `Income Tax!E6` | The Personal Allowance, reduced when the profit is over the taper threshold | `Admin!N4`, `Admin!N5` |
| `Income Tax!E8` to `Income Tax!E10` | Income Tax at the basic, higher and additional rates | `Admin!N7` to `Admin!N9`, `Admin!M12`, `Admin!N14` |
| `Income Tax!E15` and `Income Tax!E16` | Class 4 National Insurance between the lower and upper profits limits, and above the upper limit | `Admin!L20`, `Admin!L23`, `Admin!N20`, `Admin!N23` |
| `Income Tax!E18` | The total of Income Tax and Class 4 National Insurance | |
| `Income Tax!E26` and `Income Tax!E27` | The two payments on account towards next year's bill, due 31 January and 31 July | `Admin!B21`, `Admin!B22` |

For 2026-27 the Personal Allowance is £12,570, Income Tax is 20% at the basic rate and 40% at the higher rate, and Class 4 National Insurance is 6% on profits between £12,570 and £50,270 and 2% above.[^REF359][^REF021][^REF360]

Each payment on account is half of the year's bill. They are not due when the bill was under £1,000, or when more than 80% of your tax was paid outside Self Assessment, for example through a tax code.[^REF023][^REF671] The sheet's note on payments on account says the same and links to GOV.UK, and its State Pension note links to the GOV.UK service that checks your National Insurance record.

## The Year End {#bst-year-end}

At the end of the tax year:

1. Count the stock and enter its value in `PurchasesStock!D30`.
2. Make sure every sale and purchase up to 5 April is entered, and that column D is filled in on everything paid.
3. Check **Debtors & Creditors**: `Debtors & Creditors!C29` and `Debtors & Creditors!F29` are what customers owe and what you owe at the year end, plus the amounts owed at the start.
4. Bring the Fixed Assets sheet up to date: every purchase with code F is on a row, and no purchase sheet shows the message in cell X2.
5. Read the year's figures on **Profit & Loss Acc** column C, the boxes on **SE Short** and the estimate on **Income Tax**.
6. Send the Self Assessment return online by 31 January after the end of the tax year, and pay the balance of the tax and the first payment on account by the same day.[^REF020][^REF022][^REF023]
7. Download next year's Basic Sole Trader workbook. Enter this year's closing stock as next year's opening stock in `PurchasesStock!D5`, this year's unpaid sales and purchases in `Debtors & Creditors!C3` and `Debtors & Creditors!F3`, and each asset's written down value from column M in the existing section of next year's Fixed Assets sheet.

## Taxation {#bst-taxation}

### Cash Basis or Traditional Accounting {#bst-cash-basis}

The workbook works out the profit by traditional accounting: a sale counts in the month of the sale whether or not it has been paid, stock is adjusted at each end of the year, and equipment and vehicles claim capital allowances. Cash basis is the standard method for a sole trader, and traditional accounting is a choice you state on the tax return.[^REF674]

If you use the cash basis:

- Enter each sale in the month the money arrives, and each purchase in the month you pay it.
- Leave `PurchasesStock!D5` and `PurchasesStock!D30` at 0.
- Equipment and vans are expenses under the cash basis, and cars stay capital allowances.[^REF675] A van on the Vans & Lorries rows claims its whole cost through the Annual Investment Allowance in the year of purchase, the same deduction in that year.

### Expense Guidance Notes {#bst-expense-guidance-notes}

An expense is allowable when it is for the business. A cost that is partly private is allowable only for its business part.[^REF229][^REF230] Private spending is never an expense.[^REF189]

#### Keeping Records HMRC Accepts {#bst-to-comply-with-hmrc-criteria}

- Keep a receipt or invoice for every expense, and a record of every sale.[^REF371]
- Keep a mileage log: the date, the reason for the journey and the miles.
- Claim only the business part of a phone, broadband or household bill.
- Do not claim costs of a different business, or of anyone who is not in the business.

### Mileage Allowances {#bst-mileage-allowances}

Instead of the running costs of a car or van, you can claim the approved mileage rate on the business miles, at the rates in the table under [Mileage Claim](#bst-purchases-mileage-allowances). The workbook reads them from `Admin!G21` and `Admin!G22` for its own tax year.[^REF199][^REF200] You cannot claim both for the same vehicle.[^REF400]

Enter the miles of each journey in column E of a sale or column F of a purchase. For a journey with no sale or purchase, enter a row on the purchase sheet with the date, the reason for the journey in column B, code M and the miles in column F, and no value. The claim shows on row 4 of the purchase sheet.

### Travel & Subsistence {#bst-travel-and-subsistence-allowances}

Travel costs for business journeys are allowable: fares, hotel rooms, and meals on overnight business trips. Travel between home and your usual place of work is not.[^REF310] Enter them with code T, at what they cost. HMRC has set no scale rate for staying with friends or family.[^REF203]

### Household Expenses {#bst-household-expenses}

If you work from home, you can claim a share of heating, electricity, Council Tax, mortgage interest or rent, and internet and phone. Divide the costs by a reasonable method, for example the number of rooms used for business or the hours worked there.[^REF672] Enter the share with code P. Instead, you can claim a flat monthly amount by the hours you work at home.[^REF659]

### Wages for a Partner or Relative {#bst-partner-assistance}

Wages paid to your husband, wife, partner or another relative are allowable when they are paid for work done for the business and the amount is what you would pay someone else for that work.[^REF673] Pay them through the bank so the payment can be shown, keep a record of the work, and enter the wages with code E.

## Making Tax Digital for Income Tax {#bst-making-tax-digital}

Making Tax Digital for Income Tax applies to a sole trader whose qualifying income is over £50,000 from 6 April 2026, over £30,000 from 6 April 2027 and over £20,000 from 6 April 2028.[^REF606] Those in it keep digital records and send a quarterly update of the income and expense totals, by 7 August, 7 November, 7 February and 7 May.[^REF602][^REF603]

Records kept in a spreadsheet can be sent with bridging software.[^REF613] The workbook names the cells a bridging tool reads: each quarter and the year have a named range for each income and expense total, for example `Q1_ConsolidatedExpenses`. DIY Accounting Submit does not send Income Tax updates today.

## What the Workbook Does Not Do {#bst-what-the-workbook-does-not-do}

- It sends nothing to HMRC. You copy the SE Short figures to your tax return.
- It works out Income Tax at the rates for England, Wales and Northern Ireland. It holds no Scottish rates.
- It estimates the tax on the business profit alone, with no other income, student loan or Class 2 National Insurance.
- It has no payroll: wages go on the purchase sheets with code E. A business with employees uses a payroll package.
- It claims the main rate on every car and holds one main rate for the year, as in [Where a Car Goes](#bst-where-a-car-goes).

## Where to Enter Each Figure {#bst-cell-map}

| Sheet | Cells | What to enter | Shows it worked |
|-------|-------|---------------|-----------------|
| Business Details | `Business Details!C5`, `Business Details!C8`, `Business Details!C10`, `Business Details!C12`, `Business Details!C17` | Name, the description (three lines), postcode | `SE Short!C8`, `SE Short!C13`, `SE Short!C22` |
| PurchasesStock | `PurchasesStock!D5` | Stock at the start of the year | `Profit & Loss Acc!C6` |
| PurchasesStock | `PurchasesStock!D30` | Stock at the end of the year | `Profit & Loss Acc!C6` |
| Debtors & Creditors | `Debtors & Creditors!C3`, `Debtors & Creditors!F3` | Owed by customers and to suppliers at the start | `Debtors & Creditors!C29`, `Debtors & Creditors!F29` |
| SalesApr to SalesMar | Columns A to G from row 4 (J and K for CIS) | Each sale | Row 1 totals, `Profit & Loss Acc!C4` |
| PurchasesApr to PurchasesMar | Columns A to G and X from row 5 (Y and Z for CIS) | Each purchase | Row 1 totals, `PurchasesApr!E1` blank |
| Fixed Assets | Columns B to D, G and I of the existing rows 6 to 57 | Assets brought forward, with the written down value in column I | `Fixed Assets!I57` |
| Fixed Assets | Columns B to E and G of the new rows 59 to 110 | Assets bought in the year | `Fixed Assets!E110`, cell X2 on the purchase sheets |
| Fixed Assets | Columns O and P of an asset's row | The date sold and the money received | Columns Q and R |

## Contact Information {#bst-contact-information}

The website is the first place to look: https://spreadsheets.diyaccounting.co.uk/

These spreadsheets are free to use, and the source is available to read. Use them for your own accounts, or for your clients' accounts if you are an accountant or bookkeeper. Please do not redistribute them. Point people at the download page instead. Copyright (C) 2006-2026 DIY Accounting Limited. Licensed under the PolyForm Internal Use License 1.0.0 with an additional grant for accountants. Downloads: https://spreadsheets.diyaccounting.co.uk/. Source: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk.

Ask a question in the discussion forum: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/discussions

Donate to help keep the packages updated: https://www.paypal.com/donate/?hosted_button_id=XTEQ73HM52QQW

## Glossary: Purchase Column Headings {#bst-glossary-purchase-column-headings}

| Category | Expense Code | Purchases Column | SE Short box | Description |
|----------|-------------|-----------------|--------------|-------------|
| Stock purchases | S | J | 11 | Goods bought for resale, and raw materials used to make goods for resale. |
| Other direct costs | D | K | 11 | Discounts allowed, commission payable, carriage. In manufacturing, production costs, direct labour, machine hire, small tools and consumables. |
| Employee costs | E | L | 13 | Wages, salaries and bonuses of staff. Not your own drawings or your own National Insurance. |
| Premises costs | P | M | 14 | Rent, business rates, water rates, light, heat, power, property insurance and security, and the business share of household costs. |
| Repairs and maintenance | R | N | 15 | Repairs and renewals of business premises and equipment. |
| General administrative expenses | G | O | 18 | Phone, postage, stationery, printing and office costs. |
| Motor expenses | M | P | 12 | Fuel, repairs and servicing, insurance, vehicle tax, hire and leasing, parking, breakdown cover. The mileage claim on row 4. |
| Travel and subsistence | T | Q | 12 | Fares, hotel rooms and meals on overnight business trips. Not motor expenses. |
| Advertising and promotion | A | R | 19 | Advertising, promotions and mail shots. Client entertaining is not allowable. |
| Legal and professional | L | S | 16 | Accountants, solicitors, surveyors, architects, professional indemnity insurance. |
| Bad debts | B | T | 19 | A sale included in turnover that you know at the year end will never be paid. |
| Bank interest and other finance charges | I | U | 17 | Interest and charges on bank accounts, loans, overdrafts, credit cards and hire purchase, not the repayment of the loan itself. |
| Other expenses | O | V | 19 | Business expenses with no other heading. |
| Fixed assets | F | W | 23 to 25 | Equipment, vehicles, fixtures and computers the business keeps and uses for more than 2 years. Enter each on the Fixed Assets sheet as well. |
