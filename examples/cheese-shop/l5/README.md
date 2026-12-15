<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L5: Company

Rosa Curdwell incorporates the shop as Curdwell Cheese Ltd. The company issues 100 ordinary shares of 1 pound to her and takes over the sole trader's closing position from L4 on its first day. What the business is worth above the share capital is credited to her director's loan account. She is the company's director and its only employee, paid monthly through the Payslips workbook, and the company pays her a final dividend at the year end.

The company's year runs from 1 April 2026 to 31 March 2027 on the newest Company package with a 31 March year end, so its month tabs run Apr to Mar. The whole year falls in the financial year 2026 for Corporation Tax.

Every step covers the same year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the business at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.

The company and every name in it are made up: Curdwell Cheese Ltd, Rosa Curdwell, Owen Garsdale, Big Cheese Wholesale, Ostler Row Estates, Lantern Tea Room, Brackwater Wines, Hearth and Ladle, Tillcraft Systems, Penfold and Ash, Market Traders Mutual, Dalesway Dairy, Dan Okafor, Megan Lowther, Coldline Shopfitters, Wenning Vale Motors. Company number 29999999 is one Companies House has not issued. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## The opening position, from L4's closing figures

| Figure | Where | Amount |
|---|---|---:|
| Stock | OpenAccounts | 7,900 |
| Owed by customers | debtors register | 780 |
| Owed to suppliers | creditors register | 4,260 |
| Current account | Currentaccount.xlsx | 61,013.56 |
| Cash in the till | Cashaccount.xlsx | 150 |
| Owed to the director, director's loan account | OpenAccounts | 66,539.56 |
| Share capital | OpenAccounts | 100 |

Fixed assets brought forward:

- Shop till and card reader: cost 1,200, depreciation to date 360, tax written down value 0.
- Shop computer: cost 900, depreciation to date 684, tax written down value 0.
- Used delivery van: cost 7,500, depreciation to date 7,500, tax written down value 0.

The fixed assets keep their cost, depreciation and tax written down value: the trade passes between connected persons, who can elect to transfer the plant at its tax written down value (CAA 2001 s.266, https://www.legislation.gov.uk/ukpga/2001/2/section/266). L4's VAT registration and the shop assistant's employment end with the sole trade; this step trades below the VAT threshold with the director as the only employee.

## What the year holds

- The shop's takings, the cafe's invoices and the stock orders, as in L4 but without VAT.
- Rosa Curdwell's salary of 1,048 a month, at the primary threshold, on the alternative arrangements for director's NI. A company whose only employee is a director cannot claim the Employment Allowance (https://www.gov.uk/claim-employment-allowance), so the company pays employer's NI.
- The director's loan account repaid to her in twelve instalments, so it closes at nil.
- A final dividend of 4,000 on 2027-03-15, with its board minute and voucher.
- Stock at the year end: 6,200.

## Payroll

| Pay day | Gross pay | Income Tax | Employee NI | Employer NI | Net pay |
|---|---:|---:|---:|---:|---:|
| Each month | 1,048 | 0 | 0 | 94.65 | 1,048 |

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | published profit and loss account | 89,950 |
| Cost of sales | published profit and loss account | 49,350 |
| Gross profit | published profit and loss account | 40,600 |
| Administrative expenses | published profit and loss account | 26,743.80 |
| Profit before tax | published profit and loss account | 13,856.20 |
| Capital allowances | Corporation Tax working sheet | 0 |
| Profit chargeable to Corporation Tax, CT600 box 335 | CT600 | 14,192.20 |
| Corporation Tax, CT600 box 440 | CT600 | 2,696.52 |
| Profit after tax | published profit and loss account | 11,159.68 |
| Dividends | published profit and loss account | 4,000 |
| Fixed assets, net book value | published balance sheet | 720 |
| Net assets | published balance sheet | 7,259.68 |

The accounts are due at Companies House nine months after the year end, by 31 December 2027, and the Corporation Tax nine months and a day after it, by 1 January 2028 (https://www.gov.uk/pay-corporation-tax).

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l5 --output-dir "target/cheese-shop/l5/GB Accounts Company 2027-03-31 (Mar27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l5 --packages-dir target/cheese-shop/l5
```
