<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L3: Self Employed with VAT

The shop adds wine and kitchenware, its turnover passes the 90,000 threshold, and it registers for VAT. Most of what it sells is cheese, which is zero-rated as food; wine and kitchenware are standard-rated (VAT Notice 701/14, https://www.gov.uk/guidance/food-products-and-vat-notice-70114). Its rent and insurance carry no VAT, and neither do Dan Okafor's invoices, because he is not registered.

In the DIYA-GL book each line carries its VAT code: Z for zero-rated, S for standard-rated at 20%, E for a line that carries no VAT. The workbook puts nil VAT on a Z or E line.

The accounts run from 1 April 2026 to 31 March 2027. HMRC treats an accounting year that ends on 31 March as ending on 5 April, so this is the 2026-27 tax year (https://www.gov.uk/guidance/basis-period-reform).

Every step covers the same tax year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the shop at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.

The business and every name in it are made up: Curdwell Cheese Shop, Rosa Curdwell, Big Cheese Wholesale, Ostler Row Estates, Lantern Tea Room, Brackwater Wines, Hearth and Ladle, Tillcraft Systems, Penfold and Ash, Market Traders Mutual, Dalesway Dairy, Dan Okafor, Megan Lowther. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## The opening position, from L2's closing figures

| Figure | Where | Amount |
|---|---|---:|
| Stock | Financialaccounts.xlsx | 5,600 |
| Owed by customers | debtors register | 780 |
| Owed to suppliers | creditors register | 3,330 |
| Current account | Bank.xlsx | 21,294 |
| Cash in the till | Cash.xlsx | 150 |

Fixed assets brought forward:

- Used delivery van: cost 7,500, depreciation to date 3,750, tax written down value 0.
- Shop till and card reader: cost 1,200, depreciation to date 120, tax written down value 0.
- Shop computer: cost 900, depreciation to date 90, tax written down value 0.

## VAT returns

The shop's VAT quarters end with June, September, December and March. Each return is due a month and seven days after the quarter ends, and the VAT is paid (or repaid) on that day. `derive_vat_return` answers each quarter from your records, and `prepare_vat_return` opens Submit's VAT return form with the nine boxes filled in.

| Quarter to | Due | Box 1 | Box 4 | Box 5 | Box 6 | Box 7 |
|---|---|---:|---:|---:|---:|---:|
| 2026-06-30 | 2026-08-07 | 910 | 859.80 | 50.20 | 28,200 | 20,029 |
| 2026-09-30 | 2026-11-07 | 915 | 859.80 | 55.20 | 28,445 | 19,609 |
| 2026-12-31 | 2027-02-07 | 920 | 859.80 | 60.20 | 32,290 | 21,609 |
| 2027-03-31 | 2027-05-07 | 925 | 955.80 | -30.80 | 28,205 | 19,289 |

The March quarter falls due after the year end, so step L4 settles it.

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | Profit & Loss Account | 117,140 |
| Cost of sales | Profit & Loss Account | 66,040 |
| Gross profit | Profit & Loss Account | 51,100 |
| Wages and salaries | Profit & Loss Account | 0 |
| Depreciation | Profit & Loss Account | 2,292 |
| Profit before tax | Profit & Loss Account | 36,112 |
| Taxable profit | Income Tax | 38,404 |
| Income Tax | Income Tax sheet | 5,166.80 |
| Class 4 NI | Income Tax sheet | 1,550.04 |
| Income Tax and Class 4 NI | Income Tax sheet | 6,716.84 |
| Each payment on account, 31 January 2028 and 31 July 2028 | half the bill above | 3,358.42 |

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l3 --output-dir "target/cheese-shop/l3/GB Accounts Self Employed 2027-04-05 (Apr27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l3 --packages-dir target/cheese-shop/l3
```
