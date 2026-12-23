---
title: DIY Accounting Taxi Driver User Guide
product: taxi
taxData: se
docs: Taxi Driver User Guide
videos: {}
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# DIY Accounting Taxi Driver User Guide {#taxi-user-guide}

The Taxi Driver workbook keeps the records of a self-employed driver: a taxi or private hire driver, or a delivery or courier driver who owns a van. It is for a sole trader who is not registered for VAT. The workbook was called Cabsmart before, and its Profit & Loss sheet still prints that name.

You enter your records in 3 lists:

- Takings on the 12 monthly **Sales** sheets.
- Expenses on the 12 monthly **Purchases** sheets.
- Vehicles you buy and sell on the **Fixed Assets** sheet.

The workbook then makes a monthly profit and loss account, compares the mileage rates with the actual costs of your vehicle, works out a draft of your Income Tax and National Insurance, and fills a copy of the self-employment pages of the Self Assessment return (SA103S).

The examples in this guide come from two made-up businesses. One is an owner-driver's taxi, which opens as a DIYA-GL book on [diya-gl.co.uk](https://diya-gl.co.uk/taxi.html?example=taxi-scenario-basic). The other is Okafor Courier, a van driver who delivers for a cheese shop: download [the filled workbook of Okafor Courier](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l8.zip).

## Contents {#taxi-contents}

- [Getting Started](#taxi-getting-started)
- [Before the First Entry](#taxi-before-the-first-entry)
- [Formulas, Rows and Printing](#taxi-formulas-rows-and-printing)
- [Takings: the Sales Sheets](#taxi-sales-sheets)
- [Expenses: the Purchases Sheets](#taxi-purchases-sheets)
- [Vehicles and Capital Allowances](#taxi-fixed-assets)
- [Mileage or Actual Costs](#taxi-mileage-or-actual-costs)
- [Financial Accounts](#taxi-financial-accounts)
- [What the Messages Mean](#taxi-messages)
- [The Year End](#taxi-year-end)
- [Start Next Year's Workbook](#taxi-next-year)
- [Allowable Expenses](#taxi-allowable-expenses)
- [Delivery and Courier Drivers](#taxi-delivery-drivers)
- [What the Workbook Does Not Do](#taxi-scope)
- [Contact Information](#taxi-contact-information)
- [Glossary: Expense Codes](#taxi-glossary)

## Getting Started {#taxi-getting-started}

### Download and Install {#taxi-download-and-install}

1. Go to the download page on the DIY Accounting website.
2. Download the package for your tax year.
3. Save the zip file in your Documents folder.
4. Right-click the zip file and select "Extract All".
5. Open the extracted folder. It holds the workbook and this guide.

### Open the Workbook {#taxi-open-the-workbook}

The workbook file is named for the last day of its tax year. The 2026-27 package holds `Financialaccountsyearto050427.xlsx`.

1. Open the workbook.
2. If Excel shows Protected View, click "Enable Editing". The workbook has no macros.
3. Go to the **Home** sheet. It links to each sheet you enter or read.
4. Click a link to go to that sheet. Use the sheet tabs to reach **VitalTax**, **Wages Forecast** and **Admin**, which have no link on Home.

![Home sheet: links to the sheets you use, in the four groups Preparation, Taxi Receipts, Expenses and Results](screenshots/home.png)

The Home sheet puts its links in four groups:

| Preparation | Taxi Receipts | Expenses | Results |
|-------------|--------------|----------|---------|
| Business Details | SalesApr to SalesMar | PurchasesApr to PurchasesMar | SE Short |
| Fixed Assets | | | Profit & Loss Acc |
| | | | Draft Tax Calculation |

### First Entries {#taxi-first-entries}

1. Fill in the **Business Details** sheet ([Business Details](#taxi-business-details)).
2. Enter the vehicles you owned at the start of the year on the **Fixed Assets** sheet ([Vehicles You Already Own](#taxi-existing-vehicles)).
3. Enter each day's takings on **SalesApr** ([Takings](#taxi-sales-sheets)).
4. Enter each expense on **PurchasesApr** ([Expenses](#taxi-purchases-sheets)).
5. Check: `Profit & Loss Acc!C5` shows April's takings.

### Back Up {#taxi-back-up}

Keep a second copy of the workbook each week on a different drive or in a cloud folder. The workbook holds your tax reference, so keep the copy where only you can open it. A copy also lets you put back a formula that you type over by mistake.

### Month End {#taxi-month-end}

At the end of each month, work through this list. It names April's cells: every month's tab has the same ones.

1. Check the bank statement and your cash against the month's takings and expenses. Add anything missing, for example card fees and bank charges.
2. Check that each working day has its takings in column E and its business miles in column D of the Sales sheet.
3. Check that `PurchasesApr!D1` is blank on the month's Purchases sheet. An amount there has no code letter.
4. Check that `PurchasesApr!T2` does not ask for vehicle changes. When it does, enter the vehicle on the **Fixed Assets** sheet.
5. Read the month's column on **Profit & Loss Acc**. Enter the money you took out of the business in rows 28 to 31.
6. If you send quarterly updates, check the quarter on the **VitalTax** sheet. See [Making Tax Digital for Income Tax](#taxi-making-tax-digital).
7. Make a back-up copy of the workbook.

## Before the First Entry {#taxi-before-the-first-entry}

### Business Details {#taxi-business-details}

The **Business Details** sheet holds the details that the SE Short sheet copies to the return.

![Business Details sheet of Okafor Courier: the name, the tax reference, the description of the business and the postcode](screenshots/business-details.png)

| Cell | Enter | Return box |
|------|-------|------------|
| `Business Details!C5` | Your name | |
| `Business Details!O5` | Your Unique Taxpayer Reference (UTR) | |
| `Business Details!C8` | A description of your business | 1 |
| `Business Details!C17` | The postcode of your business | 2 |
| `Business Details!D29` | Losses brought forward from earlier years | 29 |
| `Business Details!O29` | Goods and services you took for your own use | 27 |

`Business Details!N25`, the date your accounts are made up to, is a formula. It shows the last day of the workbook's tax year. Do not type over it.

### Vehicles You Already Own {#taxi-existing-vehicles}

Enter each vehicle you owned at the start of the tax year in the "bought before" rows of the **Fixed Assets** sheet. [Which Block a Vehicle Goes In](#taxi-which-block) says which rows.

1. Column B: the make, model and registration mark.
2. Column C: the purchase invoice reference.
3. Column D: the original cost.
4. Column F: the private use share, based on your mileage. Type 10% for 10% private use. The allowance on every block is reduced by this share.
5. Column H: the written down value at the start of the year. This is the cost less the capital allowances you claimed before. Last year's Fixed Assets sheet shows it in column K. If you never claimed allowances on the vehicle, enter its cost.
6. Column R: S for a car in the special rate pool, T for a purpose-built taxi or a van on the commercial block. [Mileage or Actual Costs](#taxi-mileage-or-actual-costs) says what the T does.

A vehicle with a written down value has claimed capital allowances, so it cannot use the mileage rates.[^REF400]

## Formulas, Rows and Printing {#taxi-formulas-rows-and-printing}

### Formula Cells {#taxi-formula-cells}

No sheet in the workbook is protected. A value you type in a cell that holds a formula replaces the formula. Enter data only in the input columns that this guide names. When you type over a formula, copy the cell back from your back-up copy. If you keep a DIYA-GL book of your records, write a new workbook from the book.

### Rows and Totals {#taxi-rows-and-totals}

Each Purchases sheet has formulas in rows 5 to 204: room for 200 expenses a month. Row 1 totals each column from row 5 to row 204. For more expenses in a month, copy a full row of formulas down: click a formula cell, drag the + at its bottom right corner down to the row you need. Do not drag formula cells across the sheet.

Row 1 of each Sales sheet totals the month's days. Do not change the totals in row 1.

### Printing {#taxi-printing}

Each Purchases sheet prints rows 1 to 68. To print more rows, change the print area: **Page Layout > Print Area**. The Sales sheets have no print area set, so Excel prints the used rows.

## Takings: the Sales Sheets {#taxi-sales-sheets}

There are 12 Sales sheets, **SalesApr** to **SalesMar**. Each day of the tax year has its row, with its date already in column A. The days are in weeks, Monday to Sunday. The tax year runs from 6 April to 5 April.

![SalesApr sheet of Okafor Courier: the first week, a row for each day with takings and miles on the Tuesday and the Friday, and the week's subtotal of 460.00](screenshots/sales-apr.png)

### Data Entry {#taxi-sales-entry}

Where: the row of the day, columns C to F (`SalesApr!E6` is the first Tuesday in April).

| Column | Enter |
|--------|-------|
| C | The customer or the source, when you want a note of it |
| D | The business miles you drove that day |
| E | The day's takings, with tips |
| F | Income that is not takings, for example a start-up grant |

1. Find the row whose column A shows the day.
2. Type the takings in column E.
3. Type the business miles in column D.

Check: the week's subtotal row and `SalesApr!E1` go up by the amount.

Record the business miles each day, even when you claim the actual costs. Without them the workbook cannot compare the two routes. HMRC can check your mileage against MOT records and your takings, so keep a log of each journey's date, purpose and miles.[^REF371]

### Rental Due and Any Other Income {#taxi-rental-and-other-income}

Each week ends with two rows (`SalesApr!B12` and `SalesApr!B13` in the first week):

- **Rental due**: rent you receive from another driver for your vehicle. Enter it in column E of the row. It counts as takings.
- **Any other income**: income that is not takings. Enter it in column F of the row.

The subtotal row after them adds the week's columns E and F.

### What Happens to the Takings {#taxi-sales-flow}

Row 1 totals the month. The Profit & Loss sheet takes the month's takings (column E) to turnover and its other income (column F) to "Any Other Business Income" (`Profit & Loss Acc!B24`). The sales miles (column D) go to the Purchases sheet of the same month, which adds them to the purchase miles.

## Expenses: the Purchases Sheets {#taxi-purchases-sheets}

There are 12 Purchases sheets, **PurchasesApr** to **PurchasesMar**.

![PurchasesApr sheet of Okafor Courier: the van, its insurance, road tax, parking and diesel in late April, each with its date, supplier, reference, expense code and amount](screenshots/purchases-apr.png)

### Data Entry {#taxi-purchases-entry}

Where: the next empty row from row 5, columns A to F and T.

| Column | Enter |
|--------|-------|
| A | The date |
| B | The supplier |
| C | Your reference or the invoice number |
| D | The expense code letter from the [glossary](#taxi-glossary). Every amount needs a code. |
| E | Business miles of a journey that is not on a Sales sheet |
| F | The amount you paid |
| T | For a vehicle you buy (code F): its make, model, date of registration and registration mark |

1. Type the date, the supplier and the reference.
2. Type the amount in column F. Column D shows "Enter Letter".
3. Type the code letter in column D. A list of the letters opens in the cell.

Check: the amount appears in the column of its code (G to S), and `PurchasesApr!D1` is blank. `PurchasesApr!D1` shows any amount that has no code.

Example (Okafor Courier, 20 April): Kingsdale Van Insurance, KVI-26-0420, code T, 1,150.00. The amount appears in column J, "Road tax and insurance".

If you are not registered for VAT, enter the amount you paid, with its VAT. The workbook has no VAT columns. [VAT](#taxi-vat) says what to do when your turnover goes over the VAT threshold.

### Analysis Columns {#taxi-analysis-columns}

Columns G to S hold formulas. Each one takes the amounts whose code is its letter. Do not type in these columns. The [glossary](#taxi-glossary) gives each column's code and contents.

### Mileage {#taxi-purchases-mileage}

The workbook adds the sales miles and the purchase miles and prices them at the approved mileage rates of its own tax year:

- `PurchasesApr!A1` holds the business miles to date, and `PurchasesApr!A2` the mileage claim to date. Each month's sheet adds its own miles to the month before.
- `PurchasesApr!U1` holds the month's part of the claim. Its first row, `PurchasesApr!U4`, bands the miles at 10,000.
- `PurchasesMar!A1` holds the year's business miles, and `PurchasesMar!A2` the year's mileage claim.
- `Profit & Loss Acc!B11` takes the claim when the mileage route wins ([Mileage or Actual Costs](#taxi-mileage-or-actual-costs)).

The rates sit in `Admin!G21` (the first 10,000 miles) and `Admin!G22` (each mile after that). They are the flat rates for cars and goods vehicles.[^REF656]

{{rates mileage}}

## Vehicles and Capital Allowances {#taxi-fixed-assets}

The accounts do not charge depreciation on a vehicle. Depreciation is not allowable for tax.[^REF193] The workbook claims capital allowances on the Fixed Assets sheet in its place.

![Fixed Assets sheet of Okafor Courier: a used panel van bought on 20 April 2026 for 11,400.00, with an Annual Investment Allowance of 11,400.00 and nothing left to carry forward](screenshots/fixed-assets.png)

### Which Block a Vehicle Goes In {#taxi-which-block}

| Vehicle | Block | Rows bought before the year | Rows bought in the year | Column R |
|--------------|------------|--------|--------|----|
| Purpose-built taxi (hackney carriage) | Fixed Assets including Commercial vehicles | 7 to 14 | 36 to 43 | T |
| Van, lorry or other goods vehicle | Fixed Assets including Commercial vehicles | 7 to 14 | 36 to 43 | T |
| Any other taxi or car, CO2 emissions over 50g/km | Cars bought before, or Cars bought in the year | 18 to 22, 26 to 30 | 47 to 51, 55 to 59 | S |
| Any other taxi or car | Cars bought before, or Cars bought in the year | 18 to 22, 26 to 30 | 47 to 51, 55 to 59 | (blank) |

- A hackney carriage, a London black cab type of vehicle, is not a car for capital allowances.[^REF636] Any other vehicle used as a taxi or minicab is a car.[^REF637]
- A van, lorry or truck does not count as a car. It takes the Annual Investment Allowance.[^REF660]
- Most double cab pick-ups bought from 6 April 2025 are cars.[^REF662]
- A car never goes on the commercial block. If an earlier year's workbook has a car there, see [where does a car go in the fixed assets workbook](https://spreadsheets.diyaccounting.co.uk/articles/where-does-a-car-go-in-the-fixed-assets-workbook.html).

The two Cars blocks of each section use the same formulas. The second gives more rows.

### Car Rates {#taxi-car-rates}

A car takes the writing down allowance each year: a share of its value. Cars do not take the Annual Investment Allowance.[^REF626] The rate depends on the car's CO2 emissions:

| Car bought from April 2021 | Allowance | What to enter |
|----------------------------|-----------|---------------|
| CO2 emissions 50g/km or less, or a second hand electric car | Main rate, `Admin!G5` | Nothing in column R |
| CO2 emissions over 50g/km | Special rate, `Admin!G6` | S in column R |
| New and unused, zero emissions or electric, bought before April 2027 | 100% first-year allowance | Nothing in column R; see below |

The thresholds are those for a car bought from April 2021.[^REF630] A car bought before April 2021 had other thresholds: check its emissions on GOV.UK's business cars page. The special rate is 6%.[^REF628] A new zero-emission car takes a 100% first-year allowance.[^REF629]

The Fixed Assets sheet has no first-year allowance column. For a new zero-emission car, the sheet claims the main rate. Add the rest of its cost to the capital allowances on your Self Assessment return, and take the extra tax relief off the Draft Tax calculation's figure. Next year, enter 0 as the car's written down value in column H.

The Annual Investment Allowance share sits in `Admin!G4`.

{{rates capital-allowances}}

Every Taxi Driver package ends on 5 April, so the main rate of a workbook is the rate of its own tax year.

### Data Entry {#taxi-fixed-assets-entry}

For a vehicle you buy in the year, enter one row in the "bought in the year" rows of its block:

| Column | Enter |
|--------|-------|
| A | The date you bought it |
| B | The make, model and registration mark |
| C | The invoice reference |
| D | The price you paid |
| F | The private use share |
| R | S or T, from [Which Block a Vehicle Goes In](#taxi-which-block) |

Also enter the payment on the Purchases sheet with code F, so that the cash you paid is in your records. `PurchasesApr!T2` reminds you to enter the vehicle on the Fixed Assets sheet until `Fixed Assets!D62` shows it.

For a vehicle you sell in the year, enter on its row:

| Column | Enter |
|--------|-------|
| M | The date you sold it |
| N | The amount you received |

The other columns hold formulas:

| Column | Heading | What it holds |
|--------|---------|---------------|
| I | Annual Investment Allowance | The allowance on the commercial block |
| J | W Down Allowance | The writing down allowance |
| K | W Down Net Value | The value carried to next year. It falls by the whole allowance, before the private use share |
| P | Capital Allowance | The extra allowance when you sell for less than the written down value |
| Q | Balancing Charge | The allowances given back when you sell for more than the written down value |

`Profit & Loss Acc!B10` adds columns I, J and P and takes off column Q.

## Mileage or Actual Costs {#taxi-mileage-or-actual-costs}

There are two ways to claim the cost of a vehicle:

- the mileage rates on your business miles; or
- the actual costs: fuel, repairs, road tax, insurance and the capital allowances.

You cannot claim both for one vehicle. The choice binds the vehicle:

- You cannot use the mileage rates for a vehicle that has claimed capital allowances.[^REF400]
- Once you use the mileage rates for a vehicle, you must keep to them while you use that vehicle in the business.[^REF658]
- A car designed for commercial use, such as a black cab or a hackney carriage, cannot use the mileage rates.[^REF657]

Make the choice for a vehicle in its first year and keep to it.

The heading of the Profit & Loss sheet compares the two each time the workbook calculates:

| Cell | Holds |
|------|-------|
| `Profit & Loss Acc!B1` | The mileage claim for the year |
| `Profit & Loss Acc!J1` | The running costs and the capital allowances, without the commercial block |
| `Profit & Loss Acc!C1` | "MILEAGE ALLOWANCE" when the mileage claim is larger and no commercial row has a T in column R |
| `Profit & Loss Acc!I1` | "VEHICLE EXPENSES" when the actual costs are used |

The arrows of `Profit & Loss Acc!D1` point at the route the accounts use. A T in column R of a commercial row keeps the accounts on the actual costs. Use it for a hackney carriage and for a van that claims capital allowances.

The workbook makes the comparison again each year, but the rule binds the vehicle. When you changed vehicle in the year, or you claimed capital allowances on the vehicle before, check that the route the workbook shows is the one the rule allows. A vehicle with a written down value in column H has claimed capital allowances: keep it on the actual costs.

Keep entering both the running costs and the miles for the whole year. The comparison needs both.

## Financial Accounts {#taxi-financial-accounts}

### Profit and Loss Account {#taxi-profit-and-loss}

![Profit & Loss Acc sheet of Okafor Courier: the year, April and March, from sales turnover of 23,800 to a net profit of 6,663](screenshots/profit-loss.png)

The Profit & Loss sheet takes its figures from the Sales and Purchases sheets and the Fixed Assets sheet. It shows each month and the year:

| Row | Holds |
|-----|-------|
| 5 | Sales Turnover |
| 6 to 11 | Vehicle costs: fuel, car hire, repairs, road tax and insurance, capital allowances, mileage allowance |
| 12 | Cost of Sales |
| 13 | Gross Profit |
| 14 to 21 | General expenses |
| 22 | Total Expenses |
| 23 | Net Profit/Loss |
| 24 | Any Other Business Income |

Example (Okafor Courier): `Profit & Loss Acc!B5` 23,800, `Profit & Loss Acc!B10` 11,400, `Profit & Loss Acc!B23` 6,663.

Rows 27 to 33 are the Financial Health Check. Row 27 is the forecast profit. Enter the money you take out of the business each week in rows 28 to 31 of the month's column ("Drawings Week 1" to "Drawings Week 4", `Profit & Loss Acc!C28` to `Profit & Loss Acc!N31`). Row 33 (`Profit & Loss Acc!C33` for April) shows the forecast profit less the drawings and the tax: what is left in the business.

### VitalTax {#taxi-vitaltax}

No entries. The VitalTax sheet puts the year's figures in quarters: Q1 is April to June. It is a summary for you to read. It does not send anything to HMRC ([Making Tax Digital](#taxi-making-tax-digital)).

![VitalTax sheet of Okafor Courier: turnover of 23,800.00 and total allowable expenses of 17,137 for the year, with a column for each quarter](screenshots/vital-tax.png)

| Row | Label | Takes |
|-----|-------|-------|
| `VitalTax!B5` | Turnover | Profit & Loss row 5 |
| `VitalTax!B6` | Other income | Profit & Loss row 24 |
| `VitalTax!B7` | Mileage allowance | Profit & Loss row 11 |
| `VitalTax!B14` | Repairs, servicing, road tax and insurance | Profit & Loss rows 8 and 9 |
| `VitalTax!B17` | Fuel, car hire and vehicle leasing | Profit & Loss rows 6 and 7 |
| `VitalTax!B26` | Capital allowances | Profit & Loss row 10 |
| `VitalTax!B29` | Total allowable expenses | All the expense rows |

The other expense rows take the Profit & Loss rows of their names. Bad debt, CIS payments and business entertainment are not in the workbook.

### Draft Tax Calculation {#taxi-draft-tax}

No entries. The sheet works out the Income Tax and Class 4 National Insurance on the profit, at the rates on the Admin sheet for England, Wales and Northern Ireland.

![Draft Tax calculation sheet of Okafor Courier: a profit of 6,663.00 is under the Personal Allowance of 12,570, so the Income Tax and the National Insurance are 0.00](screenshots/draft-tax.png)

| Cell | Holds | Okafor Courier | The owner-driver |
|------|-------|---------------:|-----------------:|
| `Draft Tax calculation!E5` | Profit from self-employment (SE Short box 31) | 6,663 | 29,065 |
| `Draft Tax calculation!E6` | Personal Allowance, reduced above £100,000 | 12,570 | 12,570 |
| `Draft Tax calculation!E8` | Tax at the basic rate | 0 | 3,299 |
| `Draft Tax calculation!E9` | Tax at the higher rate | 0 | 0 |
| `Draft Tax calculation!E10` | Tax at the additional rate | 0 | 0 |
| `Draft Tax calculation!E14` | Class 4 at the main rate | 0 | 989.70 |
| `Draft Tax calculation!E15` | Class 4 at the upper rate | 0 | 0 |
| `Draft Tax calculation!E17` | Total Income Tax and National Insurance | 0 | 4,288.70 |
| `Draft Tax calculation!E25` | First payment on account, 31 January | 0 | 2,144.35 |
| `Draft Tax calculation!E26` | Second payment on account, 31 July | 0 | 2,144.35 |

Class 4 is 6% on profits between £12,570 and £50,270 and 2% above, for 2026 to 2027.[^REF360] The payments on account (`Draft Tax calculation!B20`) are each half of this year's bill, towards next year's. You do not make them when this year's bill is under £1,000.[^REF738] [The Year End](#taxi-year-end) gives the dates.

### Wages Forecast {#taxi-wages-forecast}

No entries. The Wages Forecast sheet takes the actual profit of each month that has entries, spreads the average over the months to come, and works out the tax and National Insurance on the forecast profit. The Profit & Loss sheet's Financial Health Check uses the forecast.

![Wages Forecast sheet of Okafor Courier: the actual and the forecast profit of 6,663 for the year, the first six months, and a forecast tax and National Insurance of 0](screenshots/wages-forecast.png)

### SE Short: the Self-Employment Return {#taxi-se-short}

No entries. The SE Short sheet lays out the boxes of the SA103S, the short self-employment pages of the Self Assessment return, with the box numbers of the form. Copy each figure to the same box when you file. `SE Short!G1` gives the online filing deadline.

![SE Short sheet of Okafor Courier, boxes 9 to 22: turnover of 23,800, total allowable expenses of 5,737 in box 20 alone, and a net profit of 18,063](screenshots/se-short.png)

![SE Short sheet of Okafor Courier, boxes 23 to 32: an Annual Investment Allowance of 11,400 and total taxable profits of 6,663](screenshots/se-short-2.png)

| Box | Cell | Holds |
|-----|------|-------|
| 9 | `SE Short!D38` | Turnover |
| 10 | `SE Short!O38` | Any other business income. The workbook leaves it blank and puts other income in box 30. |
| 11 to 19 | | The expenses by type, filled only when turnover is £90,000 or more (`Admin!F26`) |
| 20 | `SE Short!O64` | Total allowable expenses |
| 21 | `SE Short!D71` | Net profit |
| 22 | `SE Short!O71` | Net loss |
| 23 | `SE Short!D80` | Annual Investment Allowance |
| 25 | `SE Short!O80` | Other capital allowances |
| 26 | `SE Short!O85` | Balancing charges |
| 27 | `SE Short!D94` | Goods and services for your own use, from `Business Details!O29` |
| 28 | `SE Short!D99` | Net business profit for tax purposes |
| 29 | `SE Short!O94` | Losses brought forward, from `Business Details!D29` |
| 30 | `SE Short!O99` | Any other business income, from the Sales sheets' column F |
| 31 | `SE Short!D106` | Total taxable profits from this business |

Example (Okafor Courier): box 9 23,800, box 20 5,737, box 21 18,063, box 23 11,400, box 28 6,663, box 30 0, box 31 6,663.

## What the Messages Mean {#taxi-messages}

| Message | Cell | What it means | What to do |
|------------|----------|--------------------|--------------|
| Enter Letter | Column D of a Purchases row | The row has an amount and no code | Type the code letter in column D |
| An amount | `PurchasesApr!D1` (each month) | The month's amounts that have no code, or a wrong code | Find the row and correct its code |
| Purchase analysis errors | `Profit & Loss Acc!A4` | A month has amounts with no code. `Profit & Loss Acc!B4` gives their total, and row 4 of the month's column gives the month's part. | Correct the codes on that month's Purchases sheet |
| MILEAGE ALLOWANCE | `Profit & Loss Acc!C1` | The accounts claim the mileage rates | Check the vehicle may use them ([Mileage or Actual Costs](#taxi-mileage-or-actual-costs)) |
| VEHICLE EXPENSES | `Profit & Loss Acc!I1` | The accounts claim the actual costs | Nothing |
| ENTER VEHICLE CHANGES on Fixed Asset schedule | `PurchasesApr!T2` (each month) | The year's code F purchases are more than the vehicles on the Fixed Assets sheet (`Fixed Assets!D62`) | Enter the vehicle on the Fixed Assets sheet |

## The Year End {#taxi-year-end}

### Dates {#taxi-dates}

| Date | What |
|------|------|
| 5 April | The tax year ends.[^REF370] |
| 31 October after the year | The paper return is due.[^REF019] |
| 31 January after the year | The online return is due, and the tax of the year must be paid.[^REF020] [^REF022] |
| 31 January and 31 July | The two payments on account towards next year.[^REF023] |

You do not make payments on account when last year's bill was under £1,000.[^REF738]

### Allowances and Rates the Workbook Does Not Apply {#taxi-allowances-not-applied}

- **Trading allowance.** You can deduct £1,000 from your takings in place of all your expenses and capital allowances.[^REF740] It helps only when your costs are less than £1,000. The workbook always deducts the actual expenses.
- **Class 2 National Insurance.** With profits under £7,105 you pay no Class 2, but you can choose to pay it to protect your National Insurance record.[^REF739] The workbook does not work out Class 2.
- **Scottish Income Tax.** The bands are different if you live in Scotland.[^REF741] The Draft Tax calculation uses the bands for England, Wales and Northern Ireland.

### Making Tax Digital for Income Tax {#taxi-making-tax-digital}

Making Tax Digital for Income Tax applies to a sole trader whose qualifying income is over £50,000 from 6 April 2026, over £30,000 from 6 April 2027 and over £20,000 from 6 April 2028.[^REF606] A driver in it sends quarterly updates from compatible software, and the tax return at the year end.[^REF039]

The workbook does not send anything to HMRC. The VitalTax sheet shows the figures of each quarter for you to check. Software that connects to records kept in spreadsheets (bridging software) can send them.[^REF613] [DIY Accounting Submit](https://submit.diyaccounting.co.uk/) and the knowledge base article [cumulative quarterly updates](https://spreadsheets.diyaccounting.co.uk/articles/cumulative-quarterly-updates-making-tax-digital-income-tax.html) say more.

### VAT {#taxi-vat}

You must register for VAT when your taxable turnover in the last 12 months goes over £90,000.[^REF608] The workbook has no VAT columns, and the SE Short sheet fills the expense boxes 11 to 19 when turnover reaches `Admin!F26`. A driver who is registered for VAT enters each takings and each expense without its VAT, and keeps the VAT records in other software.

## Start Next Year's Workbook {#taxi-next-year}

The job: open next year's workbook on this year's closing figures. The workbook keeps no bank balance, stock or unpaid invoices, so only your details, your vehicles and any losses carry.

1. Enter every day's takings and every expense to 5 April in this year's workbook.
2. Download next year's Taxi Driver package from the [download page](https://spreadsheets.diyaccounting.co.uk/download.html?product=TaxiDriver). Extract it to a new folder.
3. Type your details again on **Business Details**.
4. Type this year's closing figures in next year's cells, from the table.

The example is Okafor Courier's van (L8), bought in the year:

| Figure | This year's cell | Next year's cell | Example (L8) |
|--------|------------------|------------------|-------------:|
| The van's description | `Fixed Assets!B36` | `Fixed Assets!B7` | Used small panel van |
| The van's cost | `Fixed Assets!D36` | `Fixed Assets!D7` | 11,400 |
| The van's written down value | `Fixed Assets!K36` | `Fixed Assets!H7` | 0 |
| The van's mark, S or T | `Fixed Assets!R36` | `Fixed Assets!R7` | T |
| Losses still to use | `Business Details!O34` | `Business Details!D29` | 0 |

Each vehicle moves from the "bought in the year" rows to the "bought before" rows of its block: a van or a purpose-built taxi to rows 7 to 14, a car to rows 18 to 22 or 26 to 30. A vehicle that was on a "bought before" row stays in that block. Type the private use share in column F again. Leave out a vehicle that you sold.

Enter the van although its written down value is 0. Its T keeps the accounts on the actual costs, as the rule asks.[^REF400] In the year you sell it, the balancing charge in column Q shows the sale price.

Check: `Fixed Assets!D62` reads 0 until you buy a vehicle in the new year. Another figure means that an old vehicle is on the new vehicles' rows. `Fixed Assets!H33` shows this year's `Fixed Assets!K1`, less any vehicle sold. Example: 0.

The business miles start again at 0 in `PurchasesApr!A1`, so the first 10,000 miles of the new year take the higher rate again.

## Allowable Expenses {#taxi-allowable-expenses}

### Records to Keep {#taxi-records-to-keep}

- Keep a receipt or an invoice for each expense, and a record of all your takings.[^REF371]
- Keep a mileage log: the date, the purpose and the miles of each business journey.
- Keep your records for at least 5 years after the 31 January deadline of the year.[^REF220]

### What You Can Claim {#taxi-what-you-can-claim}

For a vehicle, the allowable costs include fuel, servicing, insurance, the vehicle licence fee and breakdown cover.[^REF310] A taxi or private hire licence fee goes under code L. You cannot claim:

- the private share of a cost that is partly private, for example a phone you also use at home;[^REF189]
- fines and penalty charges, parking and speeding fines included;[^REF195]
- your own drawings or wages.[^REF190]

### Meals and Overnight Stays {#taxi-meals}

Your own food and drink is not an allowable expense in general. Everyone must eat.[^REF730] Reasonable costs are allowable when:

- your trade is itinerant: you travel to different places as your work, with no fixed base;
- you make an occasional journey outside your normal pattern of work; or
- a business trip keeps you away from home overnight: the hotel and the meals of the trip.

A driver who works each day from one rank or one base has a normal pattern, so the meals of a normal day are not allowable. Enter an allowable meal or stay with code O.

### Working From Home {#taxi-working-from-home}

If you do the business's work at home, for example your bookings and your records, you can claim in one of two ways:

- a flat rate a month for 25 hours or more of business use: £10, £18 or £26 by the hours;[^REF659] or
- a part of the home's costs, when part of the home is set aside for the business only: the costs shared by area and by time.[^REF737]

Enter the claim with code P.

## Delivery and Courier Drivers {#taxi-delivery-drivers}

The workbook serves a self-employed delivery or courier driver who uses one vehicle. Its labels name a taxi. This table says what each one means for a delivery driver:

| Workbook label | For a delivery driver |
|--------------|------------------------------|
| Taxi Receipts, Gross takings including tips (Sales column E) | Your delivery fees: one line for each invoice, on the day of the invoice |
| Customer Name (Sales column C) | The customer you invoice |
| Rental due | Rent another driver pays you for your vehicle. Leave it blank if nobody rents it. |
| Purpose-built taxi or van T (Fixed Assets column R) | T on the row of your van when you claim capital allowances on it |
| Council Taxi Licence Costs (code L) | An operator's licence fee, if you hold one, and your accountant |
| Road tax and insurance (code T) | Hire and reward insurance and goods in transit insurance too |

### Your Van {#taxi-delivery-van}

- A van is a goods vehicle. It goes on the commercial block, rows 36 to 43 for a van bought in the year, and takes the Annual Investment Allowance.[^REF660] [^REF635]
- A double cab pick-up bought from 6 April 2025 is most often a car.[^REF662] It goes on the Cars blocks.
- Enter the private use share of the van in column F. The allowance is reduced by it.
- Mark the van's row with T in column R when you claim the capital allowance. The accounts then stay on the actual costs for as long as you use the van.[^REF400]

### Mileage or Actual Costs for a Van {#taxi-delivery-mileage}

The mileage rates are the same for a van as for a car.[^REF656] The choice binds the van, as it binds a car ([Mileage or Actual Costs](#taxi-mileage-or-actual-costs)). Parking is allowed on either route, on top of the vehicle costs.[^REF736] Enter it with code O, so that the comparison leaves it out.

### Employment Status {#taxi-employment-status}

A driver who works for one business can be its employee for tax, whatever the contract says. Answer these questions before your first entry:

1. Do you decide how, when and where you do the work?
2. Can you send someone else in your place?
3. Do you supply your own van and pay its costs?
4. Do you invoice for the work and carry the risk of a loss?
5. Can you work for other customers?

Answers of "no" point towards employment. Self-employment indicators include no direct supervision, invoices for the work and your own responsibility for tax and National Insurance.[^REF161] HMRC's Check Employment Status for Tax (CEST) tool gives HMRC's view.[^REF162] This guide does not decide your status. When you work through your own limited company, the off-payroll working rules (IR35) apply,[^REF142] and this workbook is not for that case.

### One Customer {#taxi-one-customer}

- Send one invoice for each period, for example each week.
- Enter each invoice as one line on the Sales sheet, on its date, with its business miles in column D.
- The customer's payment and your invoice are the same figure. Check each payment against its invoice.
- A business that is your only customer is one of the facts of the status questions above.

### Worked Example: Okafor Courier {#taxi-okafor-courier}

Dan Okafor trades as Okafor Courier. He delivers the orders of Curdwell Cheese Ltd in his own van and drives a weekly collection round for Dalesway Dairy. Download [the filled workbook of the year](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l8.zip), with a README of the figures to expect, or open [Okafor Courier on diya-gl.co.uk](https://diya-gl.co.uk/taxi.html?example=cheese-shop-l8).

| Step | Sheet and cell | Enter |
|------------|----------|------------------|
| The first week's invoice to the cheese shop, Friday 10 April 2026 | **SalesApr**, the row of 10 April | C: Curdwell Cheese Ltd; D: 70; E: 120.00 |
| The dairy round, Tuesday 7 April 2026 | **SalesApr**, the row of 7 April | C: Dalesway Dairy; D: 120; E: 340.00 |
| Parking while loading, 10 April | **PurchasesApr**, next row | B: Market Place car park; D: O; F: 6.00 |
| The van, 20 April | **Fixed Assets**, row 36 | A: 20/04/2026; B: Used small panel van; D: 11,400; R: T |
| The van, 20 April | **PurchasesApr**, next row | B: Wenning Vale Motors; C: RVM-7712; D: F; F: 11,400.00; T: Used small panel van |
| Insurance, 20 April | **PurchasesApr**, next row | B: Kingsdale Van Insurance; D: T; F: 1,150.00 |

At the end of the year the workbook shows:

| Figure | Where | Amount |
|--------|-------|-------:|
| Turnover | `Profit & Loss Acc!B5` | 23,800 |
| Vehicle running costs for the year | `PurchasesMar!I2` | 4,735 |
| Mileage claim, not used | `PurchasesMar!A2` | 5,395.50 |
| Capital allowances | `Profit & Loss Acc!B10` | 11,400 |
| Mileage allowance charged | `Profit & Loss Acc!B11` | 0 |
| Net profit | `Profit & Loss Acc!B23` | 6,663 |
| Income Tax and Class 4 | `Draft Tax calculation!E17` | 0 |

The mileage claim (5,395.50) is more than the running costs alone (4,735). The van claims the Annual Investment Allowance, so the T in column R keeps the accounts on the actual costs, and the rule keeps the van there in later years. The profit is under the Personal Allowance and under the Class 2 small profits threshold, so Class 2 is voluntary for him.[^REF739]

## What the Workbook Does Not Do {#taxi-scope}

- It does not send anything to HMRC. Copy the SE Short figures to your return, or use software that connects to it.
- It does not work out VAT.
- It uses the Income Tax bands for England, Wales and Northern Ireland, not the Scottish bands.
- It does not claim the 100% first-year allowance on a new zero-emission car.
- It does not work out Class 2 National Insurance or the trading allowance.
- It does not run a payroll.

## Contact Information {#taxi-contact-information}

Our website is the first place to look for any information: https://spreadsheets.diyaccounting.co.uk/

These spreadsheets are free to use, and the source is available to read. Use them for your own accounts, or for your clients' accounts if you are an accountant or bookkeeper. Please do not redistribute them. Point people at the download page instead. Copyright (C) 2006-2026 DIY Accounting Limited. Licensed under the PolyForm Internal Use License 1.0.0 with an additional grant for accountants. Downloads: https://spreadsheets.diyaccounting.co.uk/. Source: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk.

Please raise a question in our discussion forum here: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/discussions

Or donate to help keep the packages updated here: https://www.paypal.com/donate/?hosted_button_id=XTEQ73HM52QQW

## Glossary: Expense Codes {#taxi-glossary}

| Code | Purchases column | Category | Enter |
|----|------|------------|------------------------------------------|
| D | G | Fuel & Oil Expenses | Petrol, diesel and oil |
| H | H | Car Hire & Vehicle Leasing costs | Vehicle hire and leasing payments, and the interest of a hire purchase agreement on the vehicle. The capital part of a hire purchase payment is not an expense: enter the vehicle on the Fixed Assets sheet. |
| R | I | Repairs, servicing and parts | Repairs, servicing, parts and tyres |
| T | J | Road tax and insurance | Road tax, vehicle insurance, hire and reward and goods in transit insurance, breakdown cover |
| E | K | Employee Costs | Wages of staff. Not your own drawings. |
| P | L | Premises Costs | Rent, rates, light, heat and power of business premises, and the use of your home |
| G | M | General Admin | Phone, postage, stationery, printing and radio hire |
| A | N | Advertising & Promotion | Advertising and promotion |
| L | O | Legal & Professional | Taxi, private hire or operator licence fees, accountants and solicitors. Not fines. |
| I | P | Bank Business Account Interest | Interest on bank loans and overdrafts. Not the capital you repay. |
| B | Q | Bank Charges & Other Leasing | Bank and card charges, and the leasing of equipment other than the vehicle |
| O | R | Other Expenses | Other business costs: valeting, parking, allowable meals |
| F | S | Fixed Assets Motor Vehicles | The price of a vehicle you buy. Enter it on the Fixed Assets sheet too. |

Codes D, H, R and T are the vehicle running costs (`PurchasesMar!I2`). On the mileage route the accounts leave them out and claim the mileage rates in their place, so a hire purchase interest entered with code H is also left out.
