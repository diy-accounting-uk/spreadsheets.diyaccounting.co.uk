<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L1: Basic Sole Trader

Rosa Curdwell opens a cheese shop in Settle and keeps the first year's records on the Basic Sole Trader workbook. The year has a stock count at each end, money owed by and to the shop at the start, weekly takings over the counter, a credit sale to Lantern Tea Room, a credit purchase from Big Cheese Wholesale, the shop's rent, one business journey in Rosa Curdwell's own car, and a used van for deliveries on the Vans and Lorries rows.

The accounts run from 1 April 2026 to 31 March 2027. HMRC treats an accounting year that ends on 31 March as ending on 5 April, so this is the 2026-27 tax year (https://www.gov.uk/guidance/basis-period-reform).

The business and every name in it are made up: Curdwell Cheese Shop, Rosa Curdwell, Big Cheese Wholesale, Ostler Row Estates, Lantern Tea Room, Brackwater Wines, Hearth and Ladle, Tillcraft Systems, Penfold and Ash, Market Traders Mutual, Dalesway Dairy, Dan Okafor, Megan Lowther. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## The opening position

| Figure | Where | Amount |
|---|---|---:|
| Stock at the start | PurchasesStock D5 | 4,000 |
| Owed by customers at the start (Lantern Tea Room) | Debtors & Creditors C3 | 300 |
| Owed to suppliers at the start (Big Cheese Wholesale) | Debtors & Creditors F3 | 1,800 |

## What the year holds

- 52 weeks of takings, banked on Saturdays, alternately by card and in cash.
- The 300 owed by Lantern Tea Room and the 1,800 owed to Big Cheese Wholesale at the start are settled in April.
- Lantern Tea Room's March order of 640, on 30 days' credit: no payment is recorded, so it shows on Debtors & Creditors as March sales not yet received.
- Twelve monthly orders from Big Cheese Wholesale. March's, 3,700, is still to be paid at the year end.
- Rent of 850 a month to Ostler Row Estates, van fuel, the phone and card terminal, insurance and a bookkeeping review.
- 140 business miles in Rosa Curdwell's own car to a cheese fair, claimed at the year's mileage rate: 77.
- A used van for 7,500, stated as a van, so it goes on the Vans and Lorries rows and claims the Annual Investment Allowance.
- Stock at the year end: 5,200 (PurchasesStock D30).

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | Profit & Loss Acc C4 | 89,680 |
| Cost of sales | Profit & Loss Acc C6 | 44,800 |
| Gross profit | Profit & Loss Acc C9 | 44,880 |
| Expenses | Profit & Loss Acc C22 | 12,773 |
| Net profit | Profit & Loss Acc C24 | 32,107 |
| Capital allowances (the van) | Profit & Loss Acc C26 | 7,500 |
| Taxable profit, SE Short box 28 | SE Short D99 | 24,607 |
| Amount owed by customers at the year end | Debtors & Creditors C29 | 940 |
| Amount owed to suppliers at the year end | Debtors & Creditors F29 | 5,500 |
| Income Tax | Income Tax sheet | 2,407.40 |
| Class 4 NI | Income Tax sheet | 722.22 |
| Income Tax and Class 4 NI | Income Tax sheet | 3,129.62 |
| Each payment on account, 31 January 2028 and 31 July 2028 | half the bill above | 1,564.81 |

Debtors & Creditors C29 and F29 add the amounts owed at the start to the months still unpaid, so they still count the 300 and the 1,800 settled in April. Step L2 opens on the invoices unpaid at the year end alone: 640 owed by Lantern Tea Room and 3,700 owed to Big Cheese Wholesale.

Turnover is just under the 90,000 VAT registration threshold, so the shop does not register this year.

The year's Self Assessment return is due by 31 January 2028, with the balance of the tax.

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l1 --output-dir "target/cheese-shop/l1/GB Accounts Basic Sole Trader 2027-04-05 (Apr27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l1 --packages-dir target/cheese-shop/l1
```
