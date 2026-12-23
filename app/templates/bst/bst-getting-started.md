---
title: DIY Accounting Basic Sole Trader - Getting Started
product: bst
page: bst-getting-started
taxData: se
docs: Basic Sole Trader - Getting Started
videos: {}
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Basic Sole Trader - Getting Started {#bst-start}

This walk-through keeps a full year of accounts for a new shop on the Basic Sole Trader workbook, from the first stock count to the tax return. Follow it on your own copy of the workbook, then do the same with your own figures. The rules behind each step, with their sources, are in the Basic Sole Trader User Guide.

The shop, its owner and every name in it are made up. Curdwell Cheese Shop is a cheese, wine and kitchenware shop in Settle, opened by Rosa Curdwell. Its accounts run from 1 April 2026 to 31 March 2027. An accounting year that ends on 31 March counts as ending on 5 April, so this is the 2026-27 tax year, kept on the 2026-27 workbook.[^REF678] The first takings, on 4 April, go on the April sheet.

Each step gives the job, where to enter it, what to type, and the cell that proves it worked with the figure you should see.

## 1. Download and Open the Workbook {#bst-start-download}

1. Go to https://spreadsheets.diyaccounting.co.uk/download.html. The packages are free to download.
2. Choose Basic Sole Trader and the year ending 5 April 2027, and download the zip file.
3. Right click the zip file and choose Extract All.
4. Open `Financialaccountsto050427.xlsx` in Excel. If Excel shows Protected View, choose Enable Editing.
5. The **Home** sheet opens. Each link on it goes to the first entry cell of a sheet. To come back, click the **Home** tab at the bottom of the window.

## 2. The Business Details {#bst-start-business-details}

Click **Business Details** on the Home sheet.

| Cell | Type |
|------|------|
| `Business Details!C5` | Curdwell Cheese Shop |
| `Business Details!C8` | Cheese, wine and kitchenware: a shop and deliveries to cafes |
| `Business Details!C17` | BD24 9ZZ |

The description goes in box 1, under its label in C7; the postcode in box 2, under its label in C15. The sheet has no box for the address: the shop's address stays in your records.

Check: **SE Short** shows the description in `SE Short!C13` and the postcode in `SE Short!C22`.

## 3. The Position on the First Day {#bst-start-opening-position}

The shop opens with stock bought before 6 April, a café that owes it money and a wholesaler it owes.

| Sheet | Cell | Type | What it is |
|-------|------|-----:|------------|
| PurchasesStock | `PurchasesStock!D5` | 4000 | The cheese, wine and kitchenware in the shop on 6 April |
| Debtors & Creditors | `Debtors & Creditors!C3` | 300 | Owed by Lantern Tea Room |
| Debtors & Creditors | `Debtors & Creditors!F3` | 1800 | Owed to Big Cheese Wholesale |

Click **PurchasesStock** on the Home sheet for the first, and **Debtors & Creditors** for the other two.

Check: `PurchasesStock!D7` to `PurchasesStock!D27` all show 4,000, the opening stock carried to each month end.

Both amounts owed are settled in April. Enter nothing for them on the April sheets: they belong to the business's position on the first day, and the two cells keep them for the whole year.

## 4. The First Month's Sales {#bst-start-first-sales}

The shop banks its takings each Saturday, by card one week and in cash the next. Click **SalesApr** on the Home sheet and enter the four weeks from row 4:

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 04/04/2026 | Shop takings | TILL-01 | Bank | 1,040 |
| 5 | 11/04/2026 | Shop takings | TILL-02 | Cash | 1,060 |
| 6 | 18/04/2026 | Shop takings | TILL-03 | Bank | 1,130 |
| 7 | 25/04/2026 | Shop takings | TILL-04 | Cash | 1,090 |

Column D is filled in because the money is in. Leave column E blank: no miles were driven for these sales.

Check: `SalesApr!F1` shows 4,320, and so does `Profit & Loss Acc!D4`.

## 5. The First Month's Purchases {#bst-start-first-purchases}

Click **PurchasesApr** on the Home sheet. Row 4 holds the mileage claim, so the entries start on row 5. Type each expense code letter in column E, or pick it from the drop-down list.

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|
| 5 | 06/04/2026 | Ostler Row Estates | OR-RENT-01 | Bank | P | 850 |
| 6 | 08/04/2026 | Big Cheese Wholesale | BCW-4101 | Bank | S | 1,980 |
| 7 | 10/04/2026 | Market Traders Mutual | MTM-26-0410 | Bank | O | 420 |
| 8 | 14/04/2026 | Diesel | FUEL-01 | Bank | M | 95 |
| 9 | 20/04/2026 | Shop phone and card machine | PHONE-01 | Bank | G | 38 |

P is premises (the rent), S is stock bought for resale (the cheese), O is other expenses (the shop's insurance), M is motor expenses (the van's fuel) and G is general administration (the phone). Each value goes into its heading's column, from J to W.

Check: `PurchasesApr!G1` shows 3,383 and `PurchasesApr!E1` is blank. If a row has a value and no code, its cell in column E shows **Enter Letter** and `PurchasesApr!E1` shows the value missing a code.

Check: `Profit & Loss Acc!D24`, April's net profit, shows 937. April's cost of sales is the 1,980 of cheese, because the stock at the end of April is taken to be the same 4,000 as at the start.

## 6. Buying the Van {#bst-start-van}

On 12 May the shop buys a used van for deliveries for 7,500. A van is not a car, so it goes on the Vans & Lorries rows of the Fixed Assets sheet, where it claims the Annual Investment Allowance: its whole cost, in the year it is bought.[^REF660]

First, the purchase. Click **PurchasesMay** and enter row 7:

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | G Value | X Description |
|----:|--------|------------|-------------|-----------|--------|--------:|---------------|
| 7 | 12/05/2026 | Settle Motor Sales | VAN-2605 | Bank | F | 7,500 | Used van for deliveries |

For a real vehicle, give its make, model, date first registered and registration mark in column X.

Check: `PurchasesMay!W1` shows 7,500, and `PurchasesMay!X2` shows **FIXED ASSETS requires updating with new additions**: the van is not on the Fixed Assets sheet yet.

Then the asset. Click **Fixed Assets** on the Home sheet and go to row 103, the first row of the Motor Vehicles - Vans & Lorries block:

| Cell | Type |
|------|------|
| `Fixed Assets!B103` | 12/05/2026 |
| `Fixed Assets!C103` | Used van for deliveries |
| `Fixed Assets!D103` | VAN-2605 |
| `Fixed Assets!E103` | 7500 |

Check: `Fixed Assets!K103` shows 7,500, the Annual Investment Allowance, `Fixed Assets!M103` shows 0, and `PurchasesMay!X2` shows its column heading again.

The van's fuel is claimed as a motor expense (code M) each month. Because the shop claims the van's running costs, it cannot use the mileage rate for the van.[^REF400]

## 7. A Business Journey in Your Own Car {#bst-start-mileage}

On 26 September Rosa Curdwell drives her own car 140 miles to a cheese fair. The shop claims nothing else for that car, so it claims the approved mileage rate on the journey. Click **PurchasesSep** and enter row 9 with miles and no value:

| Row | A Date | B Supplier | D Paid by | E Code | F Miles |
|----:|--------|------------|-----------|--------|--------:|
| 9 | 26/09/2026 | Mileage claim | Cash | M | 140 |

Check: `PurchasesSep!C1` shows 140 miles to date and `PurchasesSep!G4` shows the claim, 77: 140 miles at 55p, the 2026-27 rate in `Admin!G21`.[^REF199]

## 8. The Months to March {#bst-start-months}

Enter the other months from the lists at the end of this walk-through: the weekly takings, the rent, the monthly order from Big Cheese Wholesale, the van's fuel and the phone. After each month, check the month's totals:

| Month | Sales, row 1 | Cell | Purchases, row 1 | Cell | Net profit | Cell |
|-------|------:|------|------:|------|------:|------|
| April | 4,320 | `SalesApr!F1` | 3,383 | `PurchasesApr!G1` | 937 | `Profit & Loss Acc!D24` |
| May | 5,870 | `SalesMay!F1` | 10,523 | `PurchasesMay!G1` | 2,847 | `Profit & Loss Acc!E24` |
| June | 4,770 | `SalesJun!F1` | 3,133 | `PurchasesJun!G1` | 1,637 | `Profit & Loss Acc!F24` |
| July | 4,320 | `SalesJul!F1` | 3,073 | `PurchasesJul!G1` | 1,247 | `Profit & Loss Acc!G24` |
| August | 5,870 | `SalesAug!F1` | 3,043 | `PurchasesAug!G1` | 2,827 | `Profit & Loss Acc!H24` |
| September | 4,770 | `SalesSep!F1` | 3,070 | `PurchasesSep!G1` | 1,700 | `Profit & Loss Acc!I24` |
| October | 5,500 | `SalesOct!F1` | 3,133 | `PurchasesOct!G1` | 2,367 | `Profit & Loss Acc!J24` |
| November | 4,690 | `SalesNov!F1` | 3,293 | `PurchasesNov!G1` | 1,397 | `Profit & Loss Acc!K24` |
| December | 7,290 | `SalesDec!F1` | 3,793 | `PurchasesDec!G1` | 3,497 | `Profit & Loss Acc!L24` |
| January | 5,500 | `SalesJan!F1` | 2,803 | `PurchasesJan!G1` | 2,697 | `Profit & Loss Acc!M24` |
| February | 4,690 | `SalesFeb!F1` | 3,333 | `PurchasesFeb!G1` | 1,357 | `Profit & Loss Acc!N24` |
| March | 5,410 | `SalesMar!F1` | 3,023 | `PurchasesMar!G1` | 3,587 | `Profit & Loss Acc!O24` |

May's purchases include the van. March's net profit includes the year end stock count of step 10.

At each month end, look at **Debtors & Creditors**. Every sale and purchase up to February has been paid, so the monthly rows up to February are blank.

## 9. A Credit Sale and a Credit Purchase {#bst-start-credit}

In March two invoices stay unpaid at the year end.

On 19 March Lantern Tea Room places an order of 640 on 30 days' credit. Enter it on **SalesMar** row 6 and leave column D blank:

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 6 | 19/03/2027 | Lantern Tea Room | CCS-012 | | 640 |

Check: `SalesMar!H6` shows 640, a sale not yet paid for.

On 8 March Big Cheese Wholesale's monthly invoice of 2,040 arrives. It is still to be paid at the year end. Enter it on **PurchasesMar** row 6 and leave column D blank:

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|
| 6 | 08/03/2027 | Big Cheese Wholesale | BCW-4112 | | S | 2,040 |

Check: `PurchasesMar!H6` shows 2,040, a purchase not yet paid.

Check, on **Debtors & Creditors**: `Debtors & Creditors!C27` shows 640 and `Debtors & Creditors!F27` shows 2,040. `Debtors & Creditors!C29` shows 940 and `Debtors & Creditors!F29` shows 3,840: the March invoices plus the 300 and 1,800 owed on the first day, which the two totals keep for the whole year.

When the money for an unpaid invoice comes in or goes out, type the payment method in its column D. Its amount then leaves column H and Debtors & Creditors.

## 10. The Year End Stock Count {#bst-start-closing-stock}

On 5 April 2027 the shop counts its stock: 5,200 at cost. Enter it in `PurchasesStock!D30`.

Check: `Profit & Loss Acc!C6`, the cost of sales, shows 24,130: the opening stock of 4,000 plus the year's cheese of 25,330, less the closing stock of 5,200.

## 11. The Year's Accounts {#bst-start-accounts}

No entries. Check the year's figures in column C of **Profit & Loss Acc**:

| Cell | Figure | Amount |
|------|--------|-------:|
| `Profit & Loss Acc!C4` | Sales turnover | 63,000 |
| `Profit & Loss Acc!C6` | Cost of sales | 24,130 |
| `Profit & Loss Acc!C9` | Gross profit | 38,870 |
| `Profit & Loss Acc!C22` | Total expenses | 12,773 |
| `Profit & Loss Acc!C24` | Net profit | 26,097 |
| `Profit & Loss Acc!C26` | Capital allowances: the van | 7,500 |
| `Profit & Loss Acc!C28` | Net taxable profit | 18,597 |

The expenses are the rent (10,200), the van's fuel and the mileage claim (1,217), the phone and card machine (456), the bookkeeping review (480) and the insurance (420).

Turnover is under the VAT registration threshold of 90,000 in `Admin!F26`, so the shop does not register for VAT this year.

## 12. The Tax Return Figures {#bst-start-se-short}

No entries. **SE Short** lays out the boxes of the self-employment (short) pages of the tax return:

| Box | Cell | Amount |
|-----|------|-------:|
| 9 Turnover | `SE Short!D38` | 63,000 |
| 20 Total allowable expenses | `SE Short!O64` | 36,903 |
| 21 Net profit | `SE Short!D71` | 26,097 |
| 23 Annual Investment Allowance | `SE Short!D80` | 7,500 |
| 28 Net business profit for tax purposes | `SE Short!D99` | 18,597 |
| 31 Total taxable profits | `SE Short!D106` | 18,597 |

Box 20 includes the cost of sales. Turnover is under the VAT registration threshold, so the form lets the shop give its expenses as the one total in box 20, and the sheet leaves boxes 11 to 19 blank.[^REF222]

## 13. The Tax Estimate {#bst-start-income-tax}

No entries. The **Income Tax** sheet estimates the tax on the taxable profit, with no other income:

| Cell | Figure | Amount |
|------|--------|-------:|
| `Income Tax!E5` | Taxable profit | 18,597 |
| `Income Tax!E6` | Personal Allowance | 12,570 |
| `Income Tax!E7` | Income on which tax is due | 6,027 |
| `Income Tax!E11` | Income Tax at 20% | 1,205.40 |
| `Income Tax!E15` | Class 4 National Insurance at 6% | 361.62 |
| `Income Tax!E18` | Income Tax and Class 4 National Insurance | 1,567.02 |
| `Income Tax!E26` | Payment on account due 31 January 2028 | 783.51 |
| `Income Tax!E27` | Payment on account due 31 July 2028 | 783.51 |

The bill is over 1,000 and none of it was paid through a tax code, so payments on account start: each is half of this year's bill, towards next year's.[^REF023][^REF671]

## 14. Sending the Return and Paying {#bst-start-filing}

1. By 31 January 2028, send the Self Assessment return online, with the SE Short figures on the self-employment (short) pages.[^REF020] The workbook sends nothing to HMRC: you copy the figures.
2. By 31 January 2028, pay this year's bill of 1,567.02 and the first payment on account of 783.51: 2,350.53 in all.[^REF022]
3. By 31 July 2028, pay the second payment on account of 783.51.

The amounts HMRC asks for can differ from the estimate when you have other income or allowances.

## 15. The Next Year {#bst-start-next-year}

When the 2027-28 Basic Sole Trader workbook is on the download page, download it and carry the shop's position across:

| Next year's cell | Type | From this year's |
|------------------|-----:|------------------|
| `PurchasesStock!D5` | 5200 | Closing stock, `PurchasesStock!D30` |
| `Debtors & Creditors!C3` | 640 | Lantern Tea Room's unpaid March invoice |
| `Debtors & Creditors!F3` | 2040 | Big Cheese Wholesale's unpaid March invoice |

The van's whole cost was claimed this year, so its written down value is 0 (`Fixed Assets!M103`). Enter it in the existing section of next year's Fixed Assets sheet, on the Vans & Lorries rows (50 to 54), with its cost of 7,500 in column E and a written down value of 0 in column I. In the year you sell the van, change the 0 to 0.01 before you type the sale: the balancing charge in column R then shows the sale price. With 0, column Q shows the error `#VALUE!`.

## Every Entry of the Year {#bst-start-every-entry}

The rows to type on each month's sheets. Rows with no value in column D are unpaid at the year end.

#### April {#bst-start-lines-april}

**SalesApr**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 04/04/2026 | Shop takings | TILL-01 | Bank | 1,040 |
| 5 | 11/04/2026 | Shop takings | TILL-02 | Cash | 1,060 |
| 6 | 18/04/2026 | Shop takings | TILL-03 | Bank | 1,130 |
| 7 | 25/04/2026 | Shop takings | TILL-04 | Cash | 1,090 |

**PurchasesApr**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/04/2026 | Ostler Row Estates | OR-RENT-01 | Bank | P |  | 850 |
| 6 | 08/04/2026 | Big Cheese Wholesale | BCW-4101 | Bank | S |  | 1,980 |
| 7 | 10/04/2026 | Market Traders Mutual | MTM-26-0410 | Bank | O |  | 420 |
| 8 | 14/04/2026 | Diesel | FUEL-01 | Bank | M |  | 95 |
| 9 | 20/04/2026 | Shop phone and card machine | PHONE-01 | Bank | G |  | 38 |

#### May {#bst-start-lines-may}

**SalesMay**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 02/05/2026 | Shop takings | TILL-05 | Bank | 1,180 |
| 5 | 09/05/2026 | Shop takings | TILL-06 | Cash | 1,200 |
| 6 | 16/05/2026 | Shop takings | TILL-07 | Bank | 1,150 |
| 7 | 23/05/2026 | Shop takings | TILL-08 | Cash | 1,110 |
| 8 | 30/05/2026 | Shop takings | TILL-09 | Bank | 1,230 |

**PurchasesMay**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/05/2026 | Ostler Row Estates | OR-RENT-02 | Bank | P |  | 850 |
| 6 | 08/05/2026 | Big Cheese Wholesale | BCW-4102 | Bank | S |  | 2,040 |
| 7 | 12/05/2026 | Settle Motor Sales | VAN-2605 | Bank | F |  | 7,500 |
| 8 | 14/05/2026 | Diesel | FUEL-02 | Bank | M |  | 95 |
| 9 | 20/05/2026 | Shop phone and card machine | PHONE-02 | Bank | G |  | 38 |

#### June {#bst-start-lines-june}

**SalesJun**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 06/06/2026 | Shop takings | TILL-10 | Cash | 1,270 |
| 5 | 13/06/2026 | Shop takings | TILL-11 | Bank | 1,180 |
| 6 | 20/06/2026 | Shop takings | TILL-12 | Cash | 1,130 |
| 7 | 27/06/2026 | Shop takings | TILL-13 | Bank | 1,190 |

**PurchasesJun**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/06/2026 | Ostler Row Estates | OR-RENT-03 | Bank | P |  | 850 |
| 6 | 08/06/2026 | Big Cheese Wholesale | BCW-4103 | Bank | S |  | 2,150 |
| 7 | 14/06/2026 | Diesel | FUEL-03 | Bank | M |  | 95 |
| 8 | 20/06/2026 | Shop phone and card machine | PHONE-03 | Bank | G |  | 38 |

#### July {#bst-start-lines-july}

**SalesJul**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 04/07/2026 | Shop takings | TILL-14 | Cash | 1,040 |
| 5 | 11/07/2026 | Shop takings | TILL-15 | Bank | 1,060 |
| 6 | 18/07/2026 | Shop takings | TILL-16 | Cash | 1,130 |
| 7 | 25/07/2026 | Shop takings | TILL-17 | Bank | 1,090 |

**PurchasesJul**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/07/2026 | Ostler Row Estates | OR-RENT-04 | Bank | P |  | 850 |
| 6 | 08/07/2026 | Big Cheese Wholesale | BCW-4104 | Bank | S |  | 2,090 |
| 7 | 14/07/2026 | Diesel | FUEL-04 | Bank | M |  | 95 |
| 8 | 20/07/2026 | Shop phone and card machine | PHONE-04 | Bank | G |  | 38 |

#### August {#bst-start-lines-august}

**SalesAug**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 01/08/2026 | Shop takings | TILL-18 | Cash | 1,180 |
| 5 | 08/08/2026 | Shop takings | TILL-19 | Bank | 1,200 |
| 6 | 15/08/2026 | Shop takings | TILL-20 | Cash | 1,150 |
| 7 | 22/08/2026 | Shop takings | TILL-21 | Bank | 1,110 |
| 8 | 29/08/2026 | Shop takings | TILL-22 | Cash | 1,230 |

**PurchasesAug**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/08/2026 | Ostler Row Estates | OR-RENT-05 | Bank | P |  | 850 |
| 6 | 08/08/2026 | Big Cheese Wholesale | BCW-4105 | Bank | S |  | 2,060 |
| 7 | 14/08/2026 | Diesel | FUEL-05 | Bank | M |  | 95 |
| 8 | 20/08/2026 | Shop phone and card machine | PHONE-05 | Bank | G |  | 38 |

#### September {#bst-start-lines-september}

**SalesSep**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 05/09/2026 | Shop takings | TILL-23 | Bank | 1,270 |
| 5 | 12/09/2026 | Shop takings | TILL-24 | Cash | 1,180 |
| 6 | 19/09/2026 | Shop takings | TILL-25 | Bank | 1,130 |
| 7 | 26/09/2026 | Shop takings | TILL-26 | Cash | 1,190 |

**PurchasesSep**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/09/2026 | Ostler Row Estates | OR-RENT-06 | Bank | P |  | 850 |
| 6 | 08/09/2026 | Big Cheese Wholesale | BCW-4106 | Bank | S |  | 2,010 |
| 7 | 14/09/2026 | Diesel | FUEL-06 | Bank | M |  | 95 |
| 8 | 20/09/2026 | Shop phone and card machine | PHONE-06 | Bank | G |  | 38 |
| 9 | 26/09/2026 | Mileage claim |  | Cash | M | 140 |  |

#### October {#bst-start-lines-october}

**SalesOct**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 03/10/2026 | Shop takings | TILL-27 | Bank | 1,040 |
| 5 | 10/10/2026 | Shop takings | TILL-28 | Cash | 1,060 |
| 6 | 17/10/2026 | Shop takings | TILL-29 | Bank | 1,130 |
| 7 | 24/10/2026 | Shop takings | TILL-30 | Cash | 1,090 |
| 8 | 31/10/2026 | Shop takings | TILL-31 | Bank | 1,180 |

**PurchasesOct**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/10/2026 | Ostler Row Estates | OR-RENT-07 | Bank | P |  | 850 |
| 6 | 08/10/2026 | Big Cheese Wholesale | BCW-4107 | Bank | S |  | 2,150 |
| 7 | 14/10/2026 | Diesel | FUEL-07 | Bank | M |  | 95 |
| 8 | 20/10/2026 | Shop phone and card machine | PHONE-07 | Bank | G |  | 38 |

#### November {#bst-start-lines-november}

**SalesNov**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 07/11/2026 | Shop takings | TILL-32 | Cash | 1,200 |
| 5 | 14/11/2026 | Shop takings | TILL-33 | Bank | 1,150 |
| 6 | 21/11/2026 | Shop takings | TILL-34 | Cash | 1,110 |
| 7 | 28/11/2026 | Shop takings | TILL-35 | Bank | 1,230 |

**PurchasesNov**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/11/2026 | Ostler Row Estates | OR-RENT-08 | Bank | P |  | 850 |
| 6 | 08/11/2026 | Big Cheese Wholesale | BCW-4108 | Bank | S |  | 2,310 |
| 7 | 14/11/2026 | Diesel | FUEL-08 | Bank | M |  | 95 |
| 8 | 20/11/2026 | Shop phone and card machine | PHONE-08 | Bank | G |  | 38 |

#### December {#bst-start-lines-december}

**SalesDec**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 05/12/2026 | Shop takings | TILL-36 | Cash | 1,900 |
| 5 | 12/12/2026 | Shop takings | TILL-37 | Bank | 1,810 |
| 6 | 19/12/2026 | Shop takings | TILL-38 | Cash | 1,760 |
| 7 | 26/12/2026 | Shop takings | TILL-39 | Bank | 1,820 |

**PurchasesDec**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/12/2026 | Ostler Row Estates | OR-RENT-09 | Bank | P |  | 850 |
| 6 | 08/12/2026 | Big Cheese Wholesale | BCW-4109 | Bank | S |  | 2,810 |
| 7 | 14/12/2026 | Diesel | FUEL-09 | Bank | M |  | 95 |
| 8 | 20/12/2026 | Shop phone and card machine | PHONE-09 | Bank | G |  | 38 |

#### January {#bst-start-lines-january}

**SalesJan**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 02/01/2027 | Shop takings | TILL-40 | Cash | 1,040 |
| 5 | 09/01/2027 | Shop takings | TILL-41 | Bank | 1,060 |
| 6 | 16/01/2027 | Shop takings | TILL-42 | Cash | 1,130 |
| 7 | 23/01/2027 | Shop takings | TILL-43 | Bank | 1,090 |
| 8 | 30/01/2027 | Shop takings | TILL-44 | Cash | 1,180 |

**PurchasesJan**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/01/2027 | Ostler Row Estates | OR-RENT-10 | Bank | P |  | 850 |
| 6 | 08/01/2027 | Big Cheese Wholesale | BCW-4110 | Bank | S |  | 1,820 |
| 7 | 14/01/2027 | Diesel | FUEL-10 | Bank | M |  | 95 |
| 8 | 20/01/2027 | Shop phone and card machine | PHONE-10 | Bank | G |  | 38 |

#### February {#bst-start-lines-february}

**SalesFeb**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 06/02/2027 | Shop takings | TILL-45 | Bank | 1,200 |
| 5 | 13/02/2027 | Shop takings | TILL-46 | Cash | 1,150 |
| 6 | 20/02/2027 | Shop takings | TILL-47 | Bank | 1,110 |
| 7 | 27/02/2027 | Shop takings | TILL-48 | Cash | 1,230 |

**PurchasesFeb**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/02/2027 | Ostler Row Estates | OR-RENT-11 | Bank | P |  | 850 |
| 6 | 08/02/2027 | Big Cheese Wholesale | BCW-4111 | Bank | S |  | 1,870 |
| 7 | 14/02/2027 | Diesel | FUEL-11 | Bank | M |  | 95 |
| 8 | 15/02/2027 | Penfold and Ash | PA-2702 | Bank | L |  | 480 |
| 9 | 20/02/2027 | Shop phone and card machine | PHONE-11 | Bank | G |  | 38 |

#### March {#bst-start-lines-march}

**SalesMar**

| Row | A Date | B Customer | C Reference | D Paid by | F Value |
|----:|--------|------------|-------------|-----------|--------:|
| 4 | 06/03/2027 | Shop takings | TILL-49 | Bank | 1,270 |
| 5 | 13/03/2027 | Shop takings | TILL-50 | Cash | 1,180 |
| 6 | 19/03/2027 | Lantern Tea Room | CCS-012 |  | 640 |
| 7 | 20/03/2027 | Shop takings | TILL-51 | Bank | 1,130 |
| 8 | 27/03/2027 | Shop takings | TILL-52 | Cash | 1,190 |

**PurchasesMar**

| Row | A Date | B Supplier | C Reference | D Paid by | E Code | F Miles | G Value |
|----:|--------|------------|-------------|-----------|--------|--------:|--------:|
| 5 | 06/03/2027 | Ostler Row Estates | OR-RENT-12 | Bank | P |  | 850 |
| 6 | 08/03/2027 | Big Cheese Wholesale | BCW-4112 |  | S |  | 2,040 |
| 7 | 14/03/2027 | Diesel | FUEL-12 | Bank | M |  | 95 |
| 8 | 20/03/2027 | Shop phone and card machine | PHONE-12 | Bank | G |  | 38 |
