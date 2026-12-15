<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Curdwell Cheese Shop, step L8: the delivery driver on the Taxi Driver workbook

Dan Okafor is the self-employed driver who delivers Curdwell Cheese Ltd's orders. He trades as Okafor Courier, owns the van, and keeps his records on the Taxi Driver workbook as it ships. Each Friday he invoices the company 120 for the week's deliveries, and each Tuesday he drives a collection round for Dalesway Dairy.

His year is the tax year, 2026-04-06 to 2027-04-05. The workbook's month tabs run from April to March, so his entries end on 31 March. It is his own business, so it opens on his own figures: the workbook carries no balance sheet, and he buys his van in April. The step is the shop at a later stage, dated into this year.

The business and every name in it are made up: Okafor Courier, Dan Okafor, Curdwell Cheese Ltd, Dalesway Dairy, Penfold and Ash, Kingsdale Van Insurance, Settle Garage, Wenning Vale Motors. A search of the Companies House register on 14 December 2026 found no company with any of the business names.

## What the year holds

- 51 weekly delivery invoices to Curdwell Cheese Ltd, each 120, on the Fridays from 2026-04-10 to 2027-03-26. They carry the company's own numbers (DO-002 onwards) and equal, line for line, the delivery lines in L7's purchases on the dates both books cover.
- A weekly round for Dalesway Dairy.
- The business miles of each round on its sales line: 9,810 miles in the year.
- His van, a used small panel van bought on 2026-04-20 for 11,400, on the Fixed Assets sheet's commercial block.
- Fuel each week, the van's insurance and road tax in April, a service in October, parking while he loads the shop's orders, his phone, bank charges and his accountant.

## Mileage or actual costs

A van is a goods vehicle, so it takes the Annual Investment Allowance on the commercial block. The Taxi Driver workbook compares two ways of claiming the vehicle's costs: the approved mileage rates on the year's business miles (55p a mile for the first 10,000 in 2026-27, 25p after), or the running costs and the capital allowances.

| Route | Amount |
|---|---:|
| Mileage at the approved rates | 5,395.50 |
| Running costs: fuel, insurance and road tax, repairs | 4,735 |
| Annual Investment Allowance on the van | 11,400 |

Measured on running costs alone, mileage would win. The rule that binds the choice: once a vehicle has claimed capital allowances, simplified expenses cannot be used for it, and once a vehicle uses them, it stays on them (https://www.gov.uk/simpler-income-tax-simplified-expenses/vehicles-). Dan Okafor claims the allowance on the van, so the commercial block marks it with a T in column R, which keeps the Profit & Loss account on the actual costs for as long as he uses this van. Parking is allowed on either route, so it stays under other expenses.

## Expected figures

| Figure | Where | Amount |
|---|---|---:|
| Turnover | Profit & Loss Acc B5 | 23,800 |
| Vehicle running costs | PurchasesMar I2 | 4,735 |
| Capital allowances | Profit & Loss Acc B10 | 11,400 |
| Mileage allowance charged | Profit & Loss Acc B11 | 0 |
| General expenses | Profit & Loss Acc B22 | 1,002 |
| Net profit | Profit & Loss Acc B23 | 6,663 |
| Net business profit, SA103S box 28 | SE Short | 6,663 |
| Income Tax and Class 4 NI | Draft Tax calculation | 0 |

His profit is within his personal allowance and under the Class 4 lower profits limit, so he owes no Income Tax or Class 4 NI for the year. It is also under the small profits threshold, so Class 2 NI is voluntary for him.

Write the workbook from this DIYA-GL book, then check every figure it computes against the engine:

```bash
node app/bin/write-workbook.js --data examples/cheese-shop/l8 --output-dir "target/cheese-shop/l8/GB Accounts Taxi Driver 2027-04-05 (Apr27) Excel 2007"
```

```bash
node app/bin/reconcile.js --book examples/cheese-shop/l8 --packages-dir target/cheese-shop/l8
```
