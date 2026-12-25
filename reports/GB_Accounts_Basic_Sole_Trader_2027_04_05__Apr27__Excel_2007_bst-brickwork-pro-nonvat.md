<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Reconciliation Report: GB Accounts Basic Sole Trader 2027-04-05 (Apr27) Excel 2007

Scenario: bst-brickwork-pro-nonvat
Status: RECONCILES

Construction sole trader under the VAT registration threshold, on the Basic Sole Trader package. Sub-contract labour is bought in as a direct cost, the labourer's wage is an employee cost, and there is no bank journal. The VAT twin of this scenario scales the trade 1.5 times but buys the same van at the same £12,000 net cost, so net purchases across the pair do not scale by 1.5.

Trade: Bricklaying, plastering and general building

## Compliance Checks

| Check | Expected | Actual | Diff | Result |
|-------|----------|--------|------|--------|
| Total Sales | 75000 | 75000 | 0 | PASS |
| Gross Profit | 39500 | 39500 | 0 | PASS |
| Net Profit | 15530 | 15530 | 0 | PASS |
| Gen Admin | 720 | 720 | 0 | PASS |
| Legal & Professional | 1000 | 1000 | 0 | PASS |
| P&L: Gross = Sales - CoS - Direct | 39500 | 39500 | 0 | PASS |
| P&L: Net = Gross - Expenses | 15530 | 15530 | 0 | PASS |
| P&L: Total Sales = sum of monthly Sales sheets | 75000 | 75000 | 0 | PASS |
| P&L: Expense lines sum = Total | 23970 | 23970 | 0 | PASS |
| Purchases: cash journal total = expenses + direct costs + stock purchases + capitalised assets | 70970 | 70970 | 0 | PASS |
| Opening Stock | 3000 | 3000 | 0 | PASS |
| Closing Stock | 2500 | 2500 | 0 | PASS |
| Stock: cost of sales = stock purchases + stock movement | 15500 | 15500 | 0 | PASS |
| Debtors & Creditors: owed by customers at the start of the year = the opening balance declared | 6600 | 6600 | 0 | PASS |
| Debtors & Creditors: Apr sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: May sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Jun sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Jul sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Aug sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Sep sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Oct sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Nov sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Dec sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Jan sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Feb sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: Mar sales not yet received = that month's sales with no receipt recorded | 0 | 0 | 0 | PASS |
| Debtors & Creditors: amount owed by customers = the opening figure plus every month not yet received | 6600 | 6600 | 0 | PASS |
| Debtors & Creditors: owed to suppliers at the start of the year = the opening balance declared | 1510 | 1510 | 0 | PASS |
| Debtors & Creditors: Apr purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: May purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Jun purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Jul purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Aug purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Sep purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Oct purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Nov purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Dec purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Jan purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Feb purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: Mar purchases still to be paid = that month's purchases with no payment recorded | 1500 | 1500 | 0 | PASS |
| Debtors & Creditors: amount owed to suppliers = the opening figure plus every month still to be paid | 19510 | 19510 | 0 | PASS |
| Fixed Assets: schedule total cost = asset additions | 12000 | 12000 | 0 | PASS |
| Fixed Assets: first addition recorded | 12000 | 12000 | 0 | PASS |
| Fixed Assets: AIA claimed = schedule cost x Admin AIA rate | 12000 | 12000 | 0 | PASS |
| Fixed Assets: Schedule capital allowance total = P&L Capital Allowances | 12000 | 12000 | 0 | PASS |
| P&L: Taxable Profit = Net Profit - Capital Allowances | 3530 | 3530 | 0 | PASS |
| Admin: Personal Allowance = tax data | 12570 | 12570 | 0 | PASS |
| Admin: Personal Allowance Taper Threshold = tax data | 100000 | 100000 | 0 | PASS |
| Admin: Basic Rate = tax data | 0.2 | 0.2 | 0 | PASS |
| Admin: Higher Rate = tax data | 0.4 | 0.4 | 0 | PASS |
| Admin: Additional Rate = tax data | 0.45 | 0.45 | 0 | PASS |
| Admin: Basic Band End = tax data | 37700 | 37700 | 0 | PASS |
| Admin: Higher Band Start = tax data | 37701 | 37701 | 0 | PASS |
| Admin: Higher Band End = tax data | 125140 | 125140 | 0 | PASS |
| Admin: NI Class 2 Rate = tax data | 3.65 | 3.65 | 0 | PASS |
| Admin: NI Class 2 Small Profits Threshold = tax data | 7105 | 7105 | 0 | PASS |
| Admin: NI Class 4 Lower Rate = tax data | 0.06 | 0.06 | 0 | PASS |
| Admin: NI Class 4 Lower Limit = tax data | 12570 | 12570 | 0 | PASS |
| Admin: NI Class 4 Upper Rate = tax data | 0.02 | 0.02 | 0 | PASS |
| Admin: NI Class 4 Upper Limit = tax data | 50270 | 50270 | 0 | PASS |
| Admin: AIA Rate = tax data | 1 | 1 | 0 | PASS |
| Admin: WDA Rate = tax data | 0.14 | 0.14 | 0 | PASS |
| Admin: Mileage Higher Rate Limit = tax data | 10000 | 10000 | 0 | PASS |
| Admin: Mileage Higher Rate Pence = tax data | 0.55 | 0.55 | 0 | PASS |
| Admin: Mileage Lower Rate Start = tax data | 10001 | 10001 | 0 | PASS |
| Admin: Mileage Lower Rate Pence = tax data | 0.25 | 0.25 | 0 | PASS |
| Admin: VAT Registration Threshold = tax data | 90000 | 90000 | 0 | PASS |
| Income Tax | 0 | 0 | 0 | PASS |
| NI Class 4 (lower) | 0 | 0 | 0 | PASS |
| Total Tax + NI, less the CIS already deducted | 0 | 0 | 0 | PASS |
| Tax: Personal allowance after taper | 12570 | 12570 | 0 | PASS |
| Tax: sheet applies the basic rate to the lower band | 0.2 | 0.2 | 0 | PASS |
| Tax: sheet applies the higher rate above the band | 0.4 | 0.4 | 0 | PASS |
| Tax: sheet applies the additional rate above the higher band | 0.45 | 0.45 | 0 | PASS |
| Tax: sheet splits the basic and higher bands at the basic band end | 37700 | 37700 | 0 | PASS |
| Tax: sheet splits the higher and additional bands at the higher band end | 125140 | 125140 | 0 | PASS |
| Tax at basic rate | 0 | 0 | 0 | PASS |
| P&L: tax charged = Income Tax sheet total less CIS deducted | 0 | 0 | 0 | PASS |
| Tax at higher rate | 0 | 0 | 0 | PASS |
| Tax at additional rate | 0 | 0 | 0 | PASS |
| Tax: Taxable = Profit - Allowance | 0 | 0 | 0 | PASS |
| Tax: IT = Basic + Higher + Additional | 0 | 0 | 0 | PASS |
| Tax: Total = IT + CIS deduction line + NI | 0 | 0 | 0 | PASS |
| SA103S: Turnover = P&L Sales | 75000 | 75000 | 0 | PASS |
| SA103S: Net profit close to P&L Net | 15530 | 15530 | 0 | PASS |
| SA103S: Profit for tax = Income Tax E5 | 3530 | 3530 | 0 | PASS |
| P&L: Capital Allowances = SE Short chain | 12000 | 12000 | 0 | PASS |
| Accounting profit to tax profit bridge closes to zero | 0 | 0 | 0 | PASS |

## Accounting profit to tax profit bridge

| Line | Cell | Amount |
|------|------|-------:|
| Net profit per the profit and loss account | Profit & Loss Acc!C24 | 15,530 |
| Add other business income (box 10) | SE Short!O38 | 0 |
| Less annual investment allowance (box 23) | SE Short!D80 | -12,000 |
| Less small-balance allowance (box 24) | SE Short!D85 | 0 |
| Less other capital allowances (box 25) | SE Short!O80 | 0 |
| Add balancing charges (box 26) | SE Short!O85 | 0 |
| Add goods and services for own use (box 27) | SE Short!D94 | 0 |
| Add back the year's loss, carried forward (box 32) | SE Short!O106 | 0 |
| Add other business income (box 30) | SE Short!O99 | 0 |
| Less loss brought forward (box 29) | SE Short!O94 | 0 |
| **Tax profit the bridge computes** | | **3,530** |
| Tax profit the sheet carries | Income Tax!E5 | 3,530 |
| **Residue** | | **0** |

## Business Details

| | Amount |
|---|------:|
| Business Name | BrickWork Pro Trading |
| Description of business | Bricklaying, plastering and general building |
| Postcode | S1 2AB |
| UTR | 9876543210 |

## Profit & Loss Account

| | Amount |
|---|------:|
| Sales Turnover | 75,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cost of Sales (stock + direct) | 15,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Direct Costs | 20,000 |
| **Gross Profit** | 39,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Employee Costs | 18,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Premises Costs | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Repairs & Maintenance | 350 |
| &nbsp;&nbsp;&nbsp;&nbsp;General Admin | 720 |
| &nbsp;&nbsp;&nbsp;&nbsp;Motor Expenses | 2,400 |
| &nbsp;&nbsp;&nbsp;&nbsp;Travel & Subsistence | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Advertising | 300 |
| &nbsp;&nbsp;&nbsp;&nbsp;Legal & Professional | 1,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bad Debts | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Interest & Finance | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Expenses | 1,200 |
| Total Expenses | 23,970 |
| **Net Profit** | 15,530 |
| &nbsp;&nbsp;&nbsp;&nbsp;Capital Allowances | 12,000 |
| Taxable Profit | 3,530 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Income received | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Income Tax less CIS deducted | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;NI Class 4 | 0 |
| Net Income After Tax | 3,530 |

## Monthly Sales

| | Amount |
|---|------:|
| Apr | 6,500 |
| May | 6,000 |
| Jun | 6,200 |
| Jul | 5,800 |
| Aug | 6,500 |
| Sep | 6,300 |
| Oct | 6,800 |
| Nov | 6,200 |
| Dec | 5,500 |
| Jan | 6,000 |
| Feb | 6,500 |
| Mar | 6,700 |

## Income Tax Calculation

| | Amount |
|---|------:|
| Profit from Self Employment | 3,530 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less: Personal Allowance | 12,570 |
| Taxable Income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Basic rate the sheet applies | 0.2 |
| &nbsp;&nbsp;&nbsp;&nbsp;Basic band ceiling the sheet applies | 37,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Higher rate the sheet applies | 0.4 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at Basic Rate | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at Higher Rate | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additional rate threshold the sheet applies | 125,140 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additional rate the sheet applies | 0.45 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at Additional Rate | 0 |
| **Total Income Tax** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less: CIS Deducted | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;NI Class 4 (lower band) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;NI Class 4 (upper band) | 0 |
| **Total Tax + NI** | 0 |

## Self Assessment (SA103S)

| | Amount |
|---|------:|
| Turnover | 75,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cost of goods | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Motor & travel expenses | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Employee costs | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Premises costs | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Repairs & maintenance | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business income (box 10) | — |
| **Net profit/loss** | 15,530 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net loss (box 22) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Capital allowances | 12,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;AIA / WDA claimed | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;WDA + Capital Allowance claimed | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Balancing Charge | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other tax adjustments | 0 |
| **Net business profit (box 28)** | 3,530 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss brought forward (box 29) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business income (box 30) | 0 |
| **Net profit for tax calc (box 31)** | 3,530 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net business loss for tax purposes (box 32) | 0 |

## Stock

| | Amount |
|---|------:|
| Opening Stock | 3,000 |
| Stock at Cost | 3,000 |
| Closing Stock | 2,500 |

## Debtors & Creditors

| | Amount |
|---|------:|
| Owed by customers at start of year | 6,600 |
| &nbsp;&nbsp;&nbsp;&nbsp;Apr sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;May sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Jun sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Jul sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Aug sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Sep sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Oct sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Nov sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Dec sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Jan sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Feb sales not yet received | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Mar sales not yet received | — |
| **Amount owed by customers** | 6,600 |
| Owed to suppliers at start of year | 1,510 |
| &nbsp;&nbsp;&nbsp;&nbsp;Apr purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;May purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Jun purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Jul purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Aug purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Sep purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Oct purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Nov purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Dec purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Jan purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Feb purchases still to be paid | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Mar purchases still to be paid | 1,500 |
| **Amount owed to suppliers** | 19,510 |

## Purchase Analysis

| | Amount |
|---|------:|
| Purchases capitalised as fixed assets | 12,000 |
| Business miles for the year | 0 |
| Mileage claimed for the year | 0 |

## Fixed Assets

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;New Asset Cost (Plant & Machinery) | 12,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;New Van Cost (Vans & Lorries) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Van 2 Cost (Vans & Lorries) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Van 3 Cost (Vans & Lorries) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Van 4 Cost (Vans & Lorries) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Van 5 Cost (Vans & Lorries) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 1 Cost (Motor Vehicles - Cars) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 1 Writing Down Allowance | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 1 Written Down Tax Value | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 2 Cost (Motor Vehicles - Cars) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 2 Writing Down Allowance | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 2 Written Down Tax Value | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 3 Cost (Motor Vehicles - Cars) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 3 Writing Down Allowance | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 3 Written Down Tax Value | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 4 Cost (Motor Vehicles - Cars) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 4 Writing Down Allowance | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 4 Written Down Tax Value | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 5 Cost (Motor Vehicles - Cars) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 5 Writing Down Allowance | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Car 5 Written Down Tax Value | — |
| Total Original Cost | 12,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total First Year Allowance / AIA | 12,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total Writing Down Allowance | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total Written Down Tax Value | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total Capital Allowance on Disposal | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total Balancing Charge | 0 |

## Admin (Generator Injected)

| | Amount |
|---|------:|
| Personal Allowance | 12,570 |
| Personal Allowance Taper Threshold | 100,000 |
| Basic Rate | 0.2 |
| Higher Rate | 0.4 |
| Additional Rate | 0.45 |
| Basic Band End | 37,700 |
| Higher Band Start | 37,701 |
| Higher Band End | 125,140 |
| NI Class 2 Rate | 3.65 |
| NI Class 2 Small Profits Threshold | 7,105 |
| NI Class 4 Lower Rate | 0.06 |
| NI Class 4 Lower Limit | 12,570 |
| NI Class 4 Upper Rate | 0.02 |
| NI Class 4 Upper Limit | 50,270 |
| Annual Investment Allowance Rate | 1 |
| Writing Down Allowance Rate | 0.14 |
| Mileage Higher Rate Limit | 10,000 |
| Mileage Higher Rate Pence | 0.55 |
| Mileage Lower Rate Start | 10,001 |
| Mileage Lower Rate Pence | 0.25 |
| VAT Registration Threshold | 90,000 |

---

## Appendix: Cell Values

### Business Details

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C5 | Business Name | BrickWork Pro Trading | entityInformation.organizationIdentifier |
| C8 | Description of business | Bricklaying, plastering and general building | entityInformation.organizationDescription |
| C17 | Postcode | S1 2AB | entityInformation.organizationPostcode |
| O5 | UTR | 9876543210 | entityInformation.taxRegistrationNumber |

### Profit & Loss Acc

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C4 | Sales Turnover | 75000 | gl-cor:amount (salesTurnover) |
| C6 | Cost of Sales (stock + direct) | 15500 | gl-cor:amount (costOfSales) |
| C7 | Direct Costs | 20000 | gl-cor:amount (directCosts) |
| C9 | **Gross Profit** | 39500 | gl-cor:amount (grossProfit) |
| C11 | Employee Costs | 18000 | accounts.purchases.employee-costs |
| C12 | Premises Costs | 0 | accounts.purchases.premises-costs |
| C13 | Repairs & Maintenance | 350 | accounts.purchases.repairs-and-maintenance |
| C14 | General Admin | 720 | accounts.purchases.general-admin |
| C15 | Motor Expenses | 2400 | accounts.purchases.motor-expenses |
| C16 | Travel & Subsistence | 0 | accounts.purchases.travel-and-hotels |
| C17 | Advertising | 300 | accounts.purchases.advertising |
| C18 | Legal & Professional | 1000 | accounts.purchases.legal-and-professional |
| C19 | Bad Debts | 0 | accounts.purchases.bad-debts-expense (badDebts) |
| C20 | Interest & Finance | 0 | accounts.purchases.interest-payable |
| C21 | Other Expenses | 1200 | accounts.purchases (other) |
| C22 | Total Expenses | 23970 | gl-cor:amount (totalExpenses) |
| C24 | **Net Profit** | 15530 | gl-cor:amount (netProfit) |
| C26 | Capital Allowances | 12000 | tax.capitalAllowances |
| C28 | Taxable Profit | 3530 | gl-cor:amount (taxableProfit) |
| C30 | Other Income received | 0 | gl-cor:amount (otherIncomeReceived) |
| C32 | Income Tax less CIS deducted | 0 | tax.incomeTax (net of CIS) |
| C33 | NI Class 4 | 0 | tax.nationalInsurance.class4 |
| C35 | Net Income After Tax | 3530 | gl-cor:amount (netIncome) |
| D4 | Apr | 6500 | gl-cor:amount (monthlySales.apr) |
| E4 | May | 6000 | gl-cor:amount (monthlySales.may) |
| F4 | Jun | 6200 | gl-cor:amount (monthlySales.jun) |
| G4 | Jul | 5800 | gl-cor:amount (monthlySales.jul) |
| H4 | Aug | 6500 | gl-cor:amount (monthlySales.aug) |
| I4 | Sep | 6300 | gl-cor:amount (monthlySales.sep) |
| J4 | Oct | 6800 | gl-cor:amount (monthlySales.oct) |
| K4 | Nov | 6200 | gl-cor:amount (monthlySales.nov) |
| L4 | Dec | 5500 | gl-cor:amount (monthlySales.dec) |
| M4 | Jan | 6000 | gl-cor:amount (monthlySales.jan) |
| N4 | Feb | 6500 | gl-cor:amount (monthlySales.feb) |
| O4 | Mar | 6700 | gl-cor:amount (monthlySales.mar) |

### Income Tax

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E5 | Profit from Self Employment | 3530 | gl-cor:amount (profitSE) |
| E6 | Less: Personal Allowance | 12570 | tax.incomeTax.personalAllowance |
| E7 | Taxable Income | 0 | gl-cor:amount (taxableIncome) |
| D8 | Basic rate the sheet applies | 0.2 | tax.incomeTax.basicRate (applied) |
| C9 | Basic band ceiling the sheet applies | 37700 | tax.incomeTax.basicRateLimit (applied) |
| D9 | Higher rate the sheet applies | 0.4 | tax.incomeTax.higherRate (applied) |
| E8 | Tax at Basic Rate | 0 | tax.incomeTax.basicRate |
| E9 | Tax at Higher Rate | 0 | tax.incomeTax.higherRate |
| C10 | Additional rate threshold the sheet applies | 125140 | tax.incomeTax.higherRateThreshold (applied) |
| D10 | Additional rate the sheet applies | 0.45 | tax.incomeTax.additionalRate (applied) |
| E10 | Tax at Additional Rate | 0 | tax.incomeTax.additionalRate |
| E11 | **Total Income Tax** | 0 | tax.incomeTax (total) |
| E12 | Less: CIS Deducted | 0 | diya-gl:cisDeduction (total) |
| E15 | NI Class 4 (lower band) | 0 | tax.nationalInsurance.class4MainRate |
| E16 | NI Class 4 (upper band) | 0 | tax.nationalInsurance.class4UpperRate |
| E18 | **Total Tax + NI** | 0 | gl-cor:taxAmount (totalTaxNI) |

### SE Short

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| D38 | Turnover | 75000 | gl-cor:amount (sa103s.turnover) |
| D71 | **Net profit/loss** | 15530 | gl-cor:amount (sa103s.netProfit) |
| O71 | Net loss (box 22) | 0 | gl-cor:amount (sa103s.netLoss) |
| D80 | Capital allowances | 12000 | tax.capitalAllowances (sa103s) |
| D85 | AIA / WDA claimed | 0 | tax.capitalAllowances.aia (sa103s) |
| O80 | WDA + Capital Allowance claimed | 0 | tax.capitalAllowances.wda (sa103s) |
| O85 | Balancing Charge | 0 | tax.capitalAllowances.balancingCharge (sa103s) |
| D94 | Other tax adjustments | 0 | gl-cor:amount (sa103s.otherAdjust) |
| D99 | **Net business profit (box 28)** | 3530 | gl-cor:amount (sa103s.taxableProfit) |
| O94 | Loss brought forward (box 29) | 0 | gl-cor:amount (sa103s.lossBroughtForward) |
| O99 | Other business income (box 30) | 0 | gl-cor:amount (sa103s.otherBusinessIncome) |
| D106 | **Net profit for tax calc (box 31)** | 3530 | gl-cor:amount (sa103s.profitForTax) |
| O106 | Net business loss for tax purposes (box 32) | 0 | gl-cor:amount (sa103s.lossForTax) |

### PurchasesStock

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| D5 | Opening Stock | 3000 | stock.openingValue |
| D7 | Stock at Cost | 3000 | stock.openingValue (carried) |
| D30 | Closing Stock | 2500 | stock.closingValue |

### Debtors & Creditors

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C3 | Owed by customers at start of year | 6600 | openingBalances.tradeDebtors |
| C29 | **Amount owed by customers** | 6600 | gl-cor:amount (debtors, year end) |
| F3 | Owed to suppliers at start of year | 1510 | openingBalances.tradeCreditors |
| F5 | Apr purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, apr) |
| F7 | May purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, may) |
| F9 | Jun purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, jun) |
| F11 | Jul purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, jul) |
| F13 | Aug purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, aug) |
| F15 | Sep purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, sep) |
| F17 | Oct purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, oct) |
| F19 | Nov purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, nov) |
| F21 | Dec purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, dec) |
| F23 | Jan purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, jan) |
| F25 | Feb purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, feb) |
| F27 | Mar purchases still to be paid | 1500 | gl-cor:amount (purchases unpaid, mar) |
| F29 | **Amount owed to suppliers** | 19510 | gl-cor:amount (creditors, year end) |

### PurchasesMar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| X1 | Purchases capitalised as fixed assets | 12000 | fixedAssets (purchased, year total) |
| C1 | Business miles for the year | 0 | gl-bus:measurableQuantity (miles) |
| A1 | Mileage claimed for the year | 0 | tax.mileage (claim) |

### Fixed Assets

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E67 | New Asset Cost (Plant & Machinery) | 12000 | fixedAssets[0].cost |
| E1 | Total Original Cost | 12000 | fixedAssets (totalCost) |
| K1 | Total First Year Allowance / AIA | 12000 | tax.capitalAllowances.aia (schedule) |
| L1 | Total Writing Down Allowance | 0 | tax.capitalAllowances.wda (schedule) |
| M1 | Total Written Down Tax Value | 0 | tax.capitalAllowances.writtenDownValue (schedule) |
| Q1 | Total Capital Allowance on Disposal | 0 | tax.capitalAllowances.disposals (schedule) |
| R1 | Total Balancing Charge | 0 | tax.capitalAllowances.balancingCharge (schedule) |

### Admin

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| N4 | Personal Allowance | 12570 | tax.incomeTax.personalAllowance |
| N5 | Personal Allowance Taper Threshold | 100000 | tax.incomeTax.personalAllowanceTaperThreshold |
| N7 | Basic Rate | 0.2 | tax.incomeTax.basicRate |
| N8 | Higher Rate | 0.4 | tax.incomeTax.higherRate |
| N9 | Additional Rate | 0.45 | tax.incomeTax.additionalRate |
| M12 | Basic Band End | 37700 | tax.incomeTax.basicRateLimit |
| N13 | Higher Band Start | 37701 | tax.incomeTax.basicRateLimit (+1) |
| N14 | Higher Band End | 125140 | tax.incomeTax.additionalRateThreshold |
| L17 | NI Class 2 Rate | 3.65 | tax.nationalInsurance.class2WeeklyRate |
| N17 | NI Class 2 Small Profits Threshold | 7105 | tax.nationalInsurance.class2SmallProfitsThreshold |
| L20 | NI Class 4 Lower Rate | 0.06 | tax.nationalInsurance.class4MainRate |
| N20 | NI Class 4 Lower Limit | 12570 | tax.nationalInsurance.class4LowerProfits |
| L23 | NI Class 4 Upper Rate | 0.02 | tax.nationalInsurance.class4UpperRate |
| N23 | NI Class 4 Upper Limit | 50270 | tax.nationalInsurance.class4UpperProfits |
| G4 | Annual Investment Allowance Rate | 1 | tax.capitalAllowances.annualInvestmentAllowance |
| G5 | Writing Down Allowance Rate | 0.14 | tax.capitalAllowances.mainRateWDA |
| F21 | Mileage Higher Rate Limit | 10000 | tax.mileage.higherRateLimit |
| G21 | Mileage Higher Rate Pence | 0.55 | tax.mileage.carFirst10000 |
| F22 | Mileage Lower Rate Start | 10001 | tax.mileage.lowerRateStart |
| G22 | Mileage Lower Rate Pence | 0.25 | tax.mileage.carOver10000 |
| F26 | VAT Registration Threshold | 90000 | tax.vat.registrationThreshold |
