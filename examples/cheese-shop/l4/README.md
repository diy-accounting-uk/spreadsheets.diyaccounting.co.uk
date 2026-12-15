<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L4: Self Employed with an employee

The shop takes on Megan Lowther as a shop assistant from 2026-06-08. Rosa Curdwell registers as an employer, Megan Lowther completes the starter checklist (statement A) and is paid monthly on tax code 1257L through the Payslips workbook. The Wages Interface carries each pay run into the accounts.

The accounts run from 1 April 2026 to 31 March 2027. HMRC treats an accounting year that ends on 31 March as ending on 5 April, so this is the 2026-27 tax year (https://www.gov.uk/guidance/basis-period-reform).

Every step covers the same tax year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the shop at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.

The business and every name in it are made up: Curdwell Cheese Shop, Rosa Curdwell, Big Cheese Wholesale, Ostler Row Estates, Lantern Tea Room, Brackwater Wines, Hearth and Ladle, Tillcraft Systems, Penfold and Ash, Market Traders Mutual, Dalesway Dairy, Dan Okafor, Megan Lowther. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## The opening position, from L3's closing figures

| Figure | Where | Amount |
|---|---|---:|
| Stock | Financialaccounts.xlsx | 7,400 |
| Owed by customers | debtors register | 780 |
| Owed to suppliers | creditors register | 3,700 |
| Current account | Bank.xlsx | 41,437.20 |
| Cash in the till | Cash.xlsx | 150 |

Fixed assets brought forward:

- Shop till and card reader: cost 1,200, depreciation to date 240, tax written down value 0.
- Shop computer: cost 900, depreciation to date 387, tax written down value 0.
- Used delivery van: cost 7,500, depreciation to date 5,625, tax written down value 0.

## Payroll

Each month's payslip, worked out from HMRC's rates and thresholds for employers 2026 to 2027 (https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027):

| Gross pay | Income Tax | Employee NI | Employer NI | Net pay |
|---:|---:|---:|---:|---:|
| 1,450 | 80.20 | 32.16 | 154.95 | 1,337.64 |

The shop claims the Employment Allowance on its first Employer Payment Summary (tax month 3), so it pays no employer NI to HMRC this year (https://www.gov.uk/claim-employment-allowance). Each month's PAYE, the Income Tax and the employee's NI, is paid on the 22nd of the next month. March's falls due after the year end.

## VAT returns

| Quarter to | Due | Box 1 | Box 4 | Box 5 | Box 6 | Box 7 |
|---|---|---:|---:|---:|---:|---:|
| 2026-06-30 | 2026-08-07 | 910 | 859.80 | 50.20 | 31,390 | 21,719 |
| 2026-09-30 | 2026-11-07 | 915 | 859.80 | 55.20 | 31,635 | 21,289 |
| 2026-12-31 | 2027-02-07 | 920 | 859.80 | 60.20 | 36,040 | 23,599 |
| 2027-03-31 | 2027-05-07 | 925 | 955.80 | -30.80 | 31,395 | 20,849 |

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | Profit & Loss Account | 130,460 |
| Cost of sales | Profit & Loss Account | 74,260 |
| Gross profit | Profit & Loss Account | 56,200 |
| Wages and salaries | Profit & Loss Account | 16,049.50 |
| Depreciation | Profit & Loss Account | 2,292 |
| Profit before tax | Profit & Loss Account | 25,162.50 |
| Taxable profit | Income Tax | 27,454.50 |
| Income Tax | Income Tax sheet | 2,976.90 |
| Class 4 NI | Income Tax sheet | 893.07 |
| Income Tax and Class 4 NI | Income Tax sheet | 3,869.97 |
| Each payment on account, 31 January 2028 and 31 July 2028 | half the bill above | 1,934.99 |

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l4 --output-dir "target/cheese-shop/l4/GB Accounts Self Employed 2027-04-05 (Apr27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l4 --packages-dir target/cheese-shop/l4
```
