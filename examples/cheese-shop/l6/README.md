<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L6: Company with VAT

Curdwell Cheese Ltd registers for VAT and sells wine and kitchenware beside the zero-rated cheese, as the sole trader did in L3. Cheese is zero-rated as food; wine and kitchenware are standard-rated (VAT Notice 701/14, https://www.gov.uk/guidance/food-products-and-vat-notice-70114). The rent, the insurance and Dan Okafor's delivery invoices carry no VAT.

The company's year runs from 1 April 2026 to 31 March 2027 on the newest Company package with a 31 March year end, so its month tabs run Apr to Mar. The whole year falls in the financial year 2026 for Corporation Tax.

Every step covers the same year, so every step uses this year's rules and the workbook a reader downloads today. A step after the first is the business at a later stage, dated into this year: it opens on the closing figures of the step before, and an asset bought in an earlier step counts as bought a year before it.

The company and every name in it are made up: Curdwell Cheese Ltd, Rosa Curdwell, Owen Garsdale, Big Cheese Wholesale, Ostler Row Estates, Lantern Tea Room, Brackwater Wines, Hearth and Ladle, Tillcraft Systems, Penfold and Ash, Market Traders Mutual, Dalesway Dairy, Dan Okafor, Megan Lowther, Coldline Shopfitters, Wenning Vale Motors. Company number 29999999 is one Companies House has not issued. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## The opening position, from L5's closing figures

| Figure | Where | Amount |
|---|---|---:|
| Stock | OpenAccounts | 6,200 |
| Owed by customers | debtors register | 780 |
| Owed to suppliers | creditors register | 3,330 |
| Current account | Currentaccount.xlsx | 5,530.85 |
| Cash in the till | Cashaccount.xlsx | 150 |
| PAYE owed to HMRC | OpenAccounts | 94.65 |
| Corporation Tax owed | OpenAccounts | 2,696.52 |
| Share capital | OpenAccounts | 100 |
| Retained profit | OpenAccounts | 7,159.68 |

Fixed assets brought forward:

- Shop till and card reader: cost 1,200, depreciation to date 480, tax written down value 0.
- Shop computer: cost 900, depreciation to date 900, tax written down value 0.
- Used delivery van: cost 7,500, depreciation to date 7,500, tax written down value 0.

L5's last month of PAYE is paid on 22 April and its Corporation Tax on 1 January 2027.

## VAT returns

The VAT quarters end with June, September, December and March. Each return is due a month and seven days after the quarter ends, and the VAT is paid, or repaid, on that day.

| Quarter to | Due | Box 1 | Box 4 | Box 5 | Box 6 | Box 7 |
|---|---|---:|---:|---:|---:|---:|
| 2026-06-30 | 2026-08-07 | 910 | 859.80 | 50.20 | 28,200 | 20,029 |
| 2026-09-30 | 2026-11-07 | 915 | 859.80 | 55.20 | 28,445 | 19,609 |
| 2026-12-31 | 2027-02-07 | 920 | 859.80 | 60.20 | 32,290 | 21,609 |
| 2027-03-31 | 2027-05-07 | 925 | 955.80 | -30.80 | 28,205 | 19,289 |

Each return is filed through Submit (https://submit.diyaccounting.co.uk): drop the Company package written from this DIYA-GL book on the VAT return page, check the nine boxes it reads from the workbook, tick the declaration and file. From an AI assistant, `derive_vat_return` answers each quarter from your records and `prepare_vat_return` opens the same form with the boxes filled in.

The March quarter falls due after the year end, so step L7 settles it.

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | published profit and loss account | 117,140 |
| Cost of sales | published profit and loss account | 66,240 |
| Gross profit | published profit and loss account | 50,900 |
| Administrative expenses | published profit and loss account | 26,527.80 |
| Profit before tax | published profit and loss account | 24,372.20 |
| Capital allowances | Corporation Tax working sheet | 0 |
| Profit chargeable to Corporation Tax, CT600 box 335 | CT600 | 24,492.20 |
| Corporation Tax, CT600 box 440 | CT600 | 4,653.52 |
| Profit after tax | published profit and loss account | 19,718.68 |
| Dividends | published profit and loss account | 8,000 |
| Fixed assets, net book value | published balance sheet | 600 |
| Net assets | published balance sheet | 18,978.36 |

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l6 --output-dir "target/cheese-shop/l6/GB Accounts Company 2027-03-31 (Mar27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l6 --packages-dir target/cheese-shop/l6
```
