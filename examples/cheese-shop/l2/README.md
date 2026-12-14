<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L2: Self Employed

The shop moves onto the Self Employed workbook: a current account and a till, monthly invoices to Lantern Tea Room, a till and a computer bought under the Annual Investment Allowance, and Dan Okafor, a self-employed delivery driver who invoices the shop each Friday.

The accounts run from 1 April 2026 to 31 March 2027. HMRC treats an accounting year that ends on 31 March as ending on 5 April, so this is the 2026-27 tax year (https://www.gov.uk/guidance/basis-period-reform).

Every step covers the same tax year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the shop at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.

The business and every name in it are made up: Curdwell Cheese Shop, Rosa Curdwell, Big Cheese Wholesale, Ostler Row Estates, Lantern Tea Room, Brackwater Wines, Hearth and Ladle, Tillcraft Systems, Penfold and Ash, Market Traders Mutual, Dalesway Dairy, Dan Okafor, Megan Lowther. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## The opening position, from L1's closing figures

| Figure | Where | Amount |
|---|---|---:|
| Stock | Financialaccounts.xlsx | 5,200 |
| Owed by customers | debtors register | 640 |
| Owed to suppliers | creditors register | 3,700 |
| Current account | Bank.xlsx | 7,500 |
| Cash in the till | Cash.xlsx | 150 |

Fixed assets brought forward:

- Used delivery van: cost 7,500, depreciation to date 1,875, tax written down value 0.

L1's Basic Sole Trader workbook keeps no bank account, so the current account and the till open on the balances Rosa Curdwell counts on the first day.

## What the year holds

- Weekly takings by card into the current account and in cash into the till; the month's cash is paid into the bank at the month end, leaving a float.
- A monthly invoice to Lantern Tea Room; March's is unpaid at the year end.
- Monthly orders from Big Cheese Wholesale; March's is unpaid at the year end.
- Dan Okafor's weekly delivery invoice of 120, on Sub contractors.
- A till and card reader (1,200) and a computer (900) from Tillcraft Systems.
- Drawings of 1,100 a month.

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | Profit & Loss Account | 89,950 |
| Cost of sales | Profit & Loss Account | 47,250 |
| Gross profit | Profit & Loss Account | 42,700 |
| Wages and salaries | Profit & Loss Account | 0 |
| Depreciation | Profit & Loss Account | 2,085 |
| Profit before tax | Profit & Loss Account | 27,919 |
| Taxable profit | Income Tax | 27,904 |
| Income Tax | Income Tax sheet | 3,066.80 |
| Class 4 NI | Income Tax sheet | 920.04 |
| Income Tax and Class 4 NI | Income Tax sheet | 3,986.84 |
| Each payment on account, 31 January 2028 and 31 July 2028 | half the bill above | 1,993.42 |

Turnover stays under the 90,000 VAT registration threshold.

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l2 --output-dir "target/cheese-shop/l2/GB Accounts Self Employed 2027-04-05 (Apr27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l2 --packages-dir target/cheese-shop/l2
```
