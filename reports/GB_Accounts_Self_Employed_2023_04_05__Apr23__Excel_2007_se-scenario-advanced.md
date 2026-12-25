<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Reconciliation Report: GB Accounts Self Employed 2023-04-05 (Apr23) Excel 2007

Scenario: se-scenario-advanced
Status: RECONCILES (with warnings)

SE-scoped extract from Precision Code Ltd master data. Sales + purchases + bank + payroll, with VAT.

Trade: IT consultancy and software development

## Compliance Checks

| Check | Expected | Actual | Diff | Result |
|-------|----------|--------|------|--------|
| Sales.xlsx Apr: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Apr: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx May: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx May: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Jun: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Jun: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Jul: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Jul: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Aug: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Aug: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Sep: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Sep: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Oct: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Oct: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Nov: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Nov: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Dec: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Dec: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Jan: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Jan: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Feb: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Feb: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Mar: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Mar: VAT rate charged (H2) | 20 | 20 | 0 | PASS |
| Total Sales | 339200 | 339200 | 0 | PASS |
| P&L: Gross = Turnover + Grants - CoS | 321563.3333333333 | 321563.333333333 | -2.9103830456733704e-10 | PASS |
| P&L: Operating = Gross - Admin | 162198.01666666602 | 162198.016666666 | -2.9103830456733704e-11 | PASS |
| P&L: PBT = Operating | 162198.016666666 | 162198.016666666 | 0 | PASS |
| P&L: Admin lines sum = Total | 159365.31666666665 | 159365.316666667 | +3.4924596548080444e-10 | PASS |
| VitalTax: annual product sales = P&L Products A+B+C | 335500 | 335500 | 0 | PASS |
| VitalTax: annual direct costs = P&L Materials + Other Direct Costs | 13470 | 13470 | 0 | PASS |
| Motor Expenses | 6434.25 | 6434.25 | 0 | PASS |
| Legal & Professional | 7550 | 7550 | 0 | PASS |
| Bad Debts written off | 300 | 300 | 0 | PASS |
| Purchases: business miles pooled for the year | 1365 | 1365 | 0 | PASS |
| Purchases: mileage claimed = those miles at the tax year's approved rates | 614.25 | 614.25 | 0 | PASS |
| P&L: Motor Expenses = motoring paid for + the mileage claimed | 6434.25 | 6434.25 | 0 | PASS |
| Stock: opening count | 10000 | 10000 | 0 | PASS |
| Stock: count at the year end | 6000 | 6000 | 0 | PASS |
| P&L: materials = stock purchases net + the year's stock movement | 9450 | 9450 | 0 | PASS |
| Opening Debtors total | 11160 | 11160 | 0 | PASS |
| Closing Debtors total | 7540 | 7540 | 0 | PASS |
| Opening Creditors total | 2220 | 2220 | 0 | PASS |
| Closing Creditors total | 1710 | 1710 | 0 | PASS |
| Income Tax | 40710.790579452005 | 40710.7905794518 | -2.0372681319713593e-10 | PASS |
| Income Tax on transition profit (box 73.3) | 399.9999999999927 | 400 | +7.275957614183426e-12 | PASS |
| NI Class 4 (lower) | 3732.6225999999997 | 3732.6226 | +4.547473508864641e-13 | PASS |
| NI Class 4 (upper) | 1989.1139713650662 | 1989.11397136506 | -6.139089236967266e-12 | PASS |
| Total Tax + NI, less the CIS already deducted | 46832.52715081706 | 46832.5271508169 | -1.6007106751203537e-10 | PASS |
| Tax: Personal allowance after taper | 1504.3411837899985 | 1504.34118379016 | +1.6143530956469476e-10 | PASS |
| Tax at additional rate | 0 | 0 | 0 | PASS |
| Tax: sheet splits the basic and higher bands at the basic band end | 37700 | 37700 | 0 | PASS |
| Tax: sheet splits the higher and additional bands at the higher band end | 150000 | 150000 | 0 | PASS |
| Tax: sheet applies the additional rate above the higher band | 0.45 | 0.45 | 0 | PASS |
| Tax: Taxable = Profit - Allowance | 120626.97644862984 | 120626.97644863 | +1.6007106751203537e-10 | PASS |
| Tax: IT = Basic + Higher + Additional | 40710.7905794518 | 40710.7905794518 | 0 | PASS |
| Tax: Total = IT + transition profit tax + CIS deduction line + NI | 46832.527150816866 | 46832.5271508169 | +3.637978807091713e-11 | PASS |
| SA103S: Turnover = P&L Sales | 339200 | 339200 | 0 | PASS |
| SA103S: total expenses = cost of sales + admin expenses less depreciation | 149076.02483333368 | 149076.024833333 | -6.693881005048752e-10 | PASS |
| SA103S: net profit = turnover + other business income - total expenses | 190123.975166667 | 190123.975166666 | -9.89530235528946e-10 | PASS |
| SA103S: net loss = total expenses - turnover - other business income | 0 | 0 | 0 | PASS |
| SA103S: Profit for tax (D106) less the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62 plus boxes 68 and 71 = Income Tax E5 | 122131.31763242 | 122131.31763241942 | -5.820766091346741e-10 | PASS |
| SA103S: Capital allowances (AIA/FYA) = Schedule Q1 | 52500 | 52500 | 0 | PASS |
| Forecast: months of actual trade = P&L months with turnover | 12 | 12 | 0 | PASS |
| Forecast: turnover = P&L turnover | 339200 | 339200 | 0 | PASS |
| Forecast: investment grants = P&L investment grants | 2500 | 2500 | 0 | PASS |
| Forecast: cost of sales = P&L cost of sales | 20136.6666666667 | 20136.6666666667 | 0 | PASS |
| Forecast: general expenses = P&L administrative expenses | 159365.316666667 | 159365.316666667 | 0 | PASS |
| Forecast: interest received = P&L interest received | 0 | 0 | 0 | PASS |
| Forecast: profit before tax = P&L profit before tax | 162198.016666666 | 162198.016666666 | 0 | PASS |
| Forecast: depreciation added back = P&L disposal loss + depreciation | 21037 | 21037 | 0 | PASS |
| Forecast: capital allowances = the fixed asset schedule | 65548 | 65548 | 0 | PASS |
| Forecast: taxable profit = profit + depreciation - capital allowances | 117687.016666666 | 117687.016666666 | 0 | PASS |
| Forecast: personal allowance after taper | 3726.4916666670033 | 3726.49166666687 | -1.3324097380973399e-10 | PASS |
| Forecast: tax at standard rate | 7540 | 7540 | 0 | PASS |
| Forecast: tax at higher rate | 30504.2099999996 | 30504.2099999998 | +2.000888343900442e-10 | PASS |
| Forecast: tax at additional rate | 0 | 0 | 0 | PASS |
| Forecast: National Insurance | 5573.1071549999815 | 5573.10715499999 | +8.185452315956354e-12 | PASS |
| Forecast: tax and NI liability | 43617.31715499958 | 43617.3171549998 | +2.1827872842550278e-10 | PASS |
| SA103F box 15 turnover (D55) = the profit and loss account | 339200 | 339200 | 0 | PASS |
| SA103F box 16 other business income (O55) = the profit and loss account | 0 | 0 | 0 | PASS |
| SA103F box 17 goods bought for resale (D66) = the profit and loss account | 13470 | 13470 | 0 | PASS |
| SA103F box 18 subcontractor payments (D70) = the profit and loss account | 6666.66666666667 | 6666.66666666667 | 0 | PASS |
| SA103F box 19 wages, salaries and staff costs (D74) = the profit and loss account | 93702.4 | 93702.4 | 0 | PASS |
| SA103F box 20 car, van and travel expenses (D78) = the profit and loss account | 7984.25 | 7984.25 | 0 | PASS |
| SA103F box 21 rent, rates, power and insurance (D82) = the profit and loss account | 13200 | 13200 | 0 | PASS |
| SA103F box 22 repairs and maintenance (D86) = the profit and loss account | 950 | 950 | 0 | PASS |
| SA103F box 23 phone, stationery and office costs (D90) = the profit and loss account | 3035 | 3035 | 0 | PASS |
| SA103F box 24 advertising and entertainment (D94) = the profit and loss account | 4091.66666666667 | 4091.66666666667 | 0 | PASS |
| SA103F box 25 interest on bank and other loans (D98) = the profit and loss account | 0 | 0 | 0 | PASS |
| SA103F box 26 bank, credit card and finance charges (D102) = the profit and loss account | 3900 | 3900 | 0 | PASS |
| SA103F box 27 irrecoverable debts written off (D106) = the profit and loss account | 300 | 300 | 0 | PASS |
| SA103F box 28 accountancy, legal and professional fees (D110) = the profit and loss account | 7550 | 7550 | 0 | PASS |
| SA103F box 29 depreciation and loss on sale of assets (D114) = the profit and loss account | 21037 | 21037 | 0 | PASS |
| SA103F box 30 other business expenses (D118) = the profit and loss account | 3615 | 3615 | 0 | PASS |
| SA103F box 31 total expenses (D122) = the profit and loss account | 179501.9833333337 | 179501.983333333 | -6.984919309616089e-10 | PASS |
| SA103F box 44 disallowable depreciation (O114) = the profit and loss account | 20865 | 20865 | 0 | PASS |
| SA103F box 75 other business income (O204) = the profit and loss account | 2500 | 2500 | 0 | PASS |
| SA103F box 46 total disallowable expenses (O122) = boxes 32 to 45 | 30425.9585 | 30425.9585 | 0 | PASS |
| SA103F box 44 disallowable depreciation (O114) leaves the loss on disposal (row 33) out of the disallowable total that box 29 (D114) carries | 21037 | 20865 | -172 | **WARNING** |
| VitalTax annual sales (G5) excludes the Other Income sales that SA103F box 15 (D55) includes | 339200 | 335500 | -3700 | **WARNING** |
| VitalTax other income (rows 8, 11 and 38 folded together) treats Investment Grants as ordinary other income, while SA103F reports them apart at box 75 (O204) rather than box 16 (O55) | 3700 | 6200 | +2500 | **WARNING** |
| SA103F box 57 total capital allowances (O154) = boxes 49 to 56 | 70872.65753424658 | 70872.6575342466 | +1.4551915228366852e-11 | PASS |
| SA103F box 47 net profit (D129) = boxes 15 and 16 less box 31 | 159698.016666667 | 159698.016666666 | -1.0186340659856796e-9 | PASS |
| SA103F box 48 net loss (O129) = box 31 less boxes 15 and 16 | 0 | 0 | 0 | PASS |
| SA103F box 61 total additions to net profit (D174) = boxes 46, 59 and 60 | 31065.9585 | 31065.9585 | 0 | PASS |
| SA103F box 63 total deductions from net profit (O169) = boxes 57 and 62 | 71222.6575342466 | 71222.6575342466 | 0 | PASS |
| SA103F box 64 net business profit for tax purposes (O174) = box 47 or box 48, plus box 61, less box 63 | 119541.3176324194 | 119541.31763242 | +5.966285243630409e-10 | PASS |
| SA103F box 65 net business loss for tax purposes (O179) = box 48 or box 47, plus box 63, less box 61 | 0 | 0 | 0 | PASS |
| SA103F box 73 adjusted profit (O194) = box 64 less box 65 plus box 68, floored at nil, plus box 71 | 119631.31763242 | 119631.31763242 | 0 | PASS |
| SA103F box 77 adjusted loss (D219) = box 65 less boxes 64 and 68, floored at nil | 0 | 0 | 0 | PASS |
| SA103F box 74 loss brought forward set against this year (O199) = the losses the book states, up to box 73 | 0 | 0 | 0 | PASS |
| SA103F box 80 loss to carry forward (O224) = box 77 plus the losses brought forward that box 74 does not use | 0 | 0 | 0 | PASS |
| SA103F box 76 total taxable profits (O210) = box 73 less box 74 plus box 75 | 122131.31763242 | 122131.31763242 | 0 | PASS |
| Business Details!D59 overlap profit brought forward = the fixture's own figure | 2400 | 2400 | 0 | PASS |
| Business Details!O59 transition profit not yet treated as arising = the fixture's own figure | 6000 | 6000 | 0 | PASS |
| Business Details!O69 additional transition profit elected this year = the fixture's own figure | 1000 | 1000 | 0 | PASS |
| Business Details!D74 following period's profit = the fixture's own figure | 0 | 0 | 0 | PASS |
| Business Details!D64 overlap relief used this year = the 2023-24 return uses it in full, else nil | 0 | 0 | 0 | PASS |
| Business Details!D69 overlap profit carried forward = box 69's input less box 69's relief used | 2400 | 2400 | 0 | PASS |
| Business Details!O64 transition profit treated as arising this year, before election = the fixture's balance divided by the years left | 0 | 0 | 0 | PASS |
| Business Details!O74 transition profit carried forward = the fixture's balance less what this year and the election take | 5000 | 5000 | 0 | PASS |
| Business Details!O69 election does not exceed the untaxed transition balance (para 73(3)) | 0 | 0 | 0 | PASS |
| SA103F box 73.3 spread of the transition profit treated as arising (D201) = box O64 plus box O69 | 1000 | 1000 | 0 | PASS |
| SA103F box 68 adjustment where the accounting period was not 12 months long (D197) = the s.7A apportionment | 0 | 0 | 0 | PASS |
| SA103F box 49 annual investment allowance (D139) = Schedule Q1 | 52500 | 52500 | 0 | PASS |
| SA103F box 50 capital allowances at 18% (D144) = Schedule R1 | 5328 | 5328 | 0 | PASS |
| SA103F box 51 capital allowances at 6% (D147) = Schedule AC1 | 540 | 540 | 0 | PASS |
| SA103F box 55 100% and other enhanced capital allowances (O144) = each pool's Schedule written-down value (AH1, AI1) while that pool's balance is under £1,000 | 0 | 0 | 0 | PASS |
| SA103F box 56 allowances on sale or cessation (O149) = Schedule Y1 | 7180 | 7180 | 0 | PASS |
| SA103F box 59 balancing charge (O160) = Schedule Z1 | 0 | 0 | 0 | PASS |
| SA103F box 53 Structures and Buildings Allowance (D156) = Schedule K120 | 1800 | 1800 | 0 | PASS |
| SA103F box 53.1 Freeport and Investment Zone Structures and Buildings Allowance (D160) = Schedule K121 | 1024.65753424658 | 1024.65753424658 | 0 | PASS |
| SA103F box 50 capital allowances at 18% (D144) = the scenario's opening tax written-down values at the year's writing down rate, less private use | 5328 | 5328 | 0 | PASS |
| SA103F box 51 capital allowances at 6% (D147) = the scenario's special rate pool tax written-down values at the year's special rate, less private use | 540 | 540 | 0 | PASS |
| SA103F box 55 100% and other enhanced capital allowances (O144) = the small pools write-off computed per pool from the scenario's own pooled assets | 0 | 0 | 0 | PASS |
| SA103F box 52 zero-emission goods vehicle allowance (D150) = the figure the book states | 0 | 0 | 0 | PASS |
| SA103F box 52.1 zero-emission car allowance (D152) = the figure the book states | 2500 | 2500 | 0 | PASS |
| SA103F box 54 electric charge-point allowance (O139) = the figure the book states | 0 | 0 | 0 | PASS |
| SA103F box 62 income included but not taxable as business profits (D179) = the figure the book states | 350 | 350 | 0 | PASS |
| SA103F box 71 adjustment for change of accounting practice (D210) = the figure the book states | 90 | 90 | 0 | PASS |
| SA103F box 53 Structures and Buildings Allowance (D156) = the fixture's own claims at the year's rate | 1800 | 1800 | 0 | PASS |
| SA103F box 53.1 Freeport and Investment Zone Structures and Buildings Allowance (D160) = the fixture's own claims at the year's enhanced rate | 1024.6575342465753 | 1024.65753424658 | +4.774847184307873e-12 | PASS |
| SA103F box 60 goods and services for own use (D169) = the figure the book states on Business Details!O50 | 640 | 640 | 0 | PASS |
| Business Details!O50 goods and services for own use = the figure the book states | 640 | 640 | 0 | PASS |
| SA103F box 57 total capital allowances (O154) less the schedule-fed boxes 49, 50, 51, 53, 53.1, 55 and 56 = the allowances the book states (boxes 52, 52.1 and 54) | 2500 | 2500.0000000000146 | +1.4551915228366852e-11 | PASS |
| SA103F box 63 total deductions from net profit (O169) less box 57 = the box 62 figure the book states | 350 | 350 | 0 | PASS |
| SA103F box 61 total additions to net profit (D174) less boxes 46 and 59 = the box 60 figure the book states | 640 | 640 | 0 | PASS |
| SA103F box 73 adjusted profit (O194) = box 64 less box 65 plus the box 68 the book states, floored at nil, plus the box 71 it states | 119631.31763242 | 119631.31763242 | 0 | PASS |
| SA103F box 77 adjusted loss (D219) = box 65 less box 64 and the box 68 the book states, floored at nil | 0 | 0 | 0 | PASS |
| SA103S box 29 loss brought forward set against this year (O94) = the losses the book states, up to box 28 | 0 | 0 | 0 | PASS |
| SA103F box 64 net business profit for tax purposes: full return (O174) = short return (D99) less the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62 | 119541.31763241942 | 119541.31763242 | +5.820766091346741e-10 | PASS |
| SA103F box 65 net business loss for tax purposes: full return (O179) = short return (O106) plus the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62 | 0 | 0 | 0 | PASS |
| SA103F box 76 total taxable profits: full return (O210) = short return (D106) less the SE Full-only boxes 52, 52.1, 53, 53.1, 54 and 62 plus boxes 68 and 71, with each return's own loss set-off | 122131.31763241942 | 122131.31763242 | +5.820766091346741e-10 | PASS |
| SA103S box 28 net business profit for tax purposes (D99) leaves out the allowances and box 62 adjustment the trader states on SE Full alone | 119541.31763242 | 125215.975166666 | +5674.657534245998 | **WARNING** |
| SA103F box 15 turnover: full return (D55) = short return (D38) | 339200 | 339200 | 0 | PASS |
| SA103F box 16 other business income: full return (O55) = short return (O38) | 0 | 0 | 0 | PASS |
| SA103F box 49 annual investment allowance: full return (D139) = short return (D80) | 52500 | 52500 | 0 | PASS |
| SA103F box 55 100% and other enhanced capital allowances: full return (O144) = short return (D85) | 0 | 0 | 0 | PASS |
| SA103F box 59 balancing charge: full return (O160) = short return (O85) | 0 | 0 | 0 | PASS |
| SA103F box 60 goods and services for own use: full return (D169) = short return (D94) | 640 | 640 | 0 | PASS |
| SA103F box 75 other business income: full return (O204) = short return (O99) | 2500 | 2500 | 0 | PASS |
| SA103F box 81 contractor deductions taken off: full return (D231) = short return (O124) | 0 | 0 | 0 | PASS |
| SA103F box 19 wages, salaries and staff costs: short return (D55) = full return (D74) less its own disallowable share (O74) | 89954.30399999999 | 89954.304 | +1.4551915228366852e-11 | PASS |
| SA103F box 20 car, van and travel expenses: short return (D51) = full return (D78) less its own disallowable share (O78) | 5988.1875 | 5988.1875 | 0 | PASS |
| SA103F box 21 rent, rates, power and insurance: short return (D60) = full return (D82) less its own disallowable share (O82) | 12540 | 12540 | 0 | PASS |
| SA103F box 22 repairs and maintenance: short return (D64) = full return (D86) less its own disallowable share (O86) | 893 | 893 | 0 | PASS |
| SA103F box 23 phone, stationery and office costs: short return (O55) = full return (D90) less its own disallowable share (O90) | 2822.55 | 2822.55 | 0 | PASS |
| SA103F box 28 accountancy, legal and professional fees: short return (O46) = full return (D110) less its own disallowable share (O110) | 6644 | 6644 | 0 | PASS |
| SA103F box 31 total expenses (D122) = the short return's total expenses with box 46 disallowable depreciation added back | 179501.98333333302 | 179501.983333333 | -2.9103830456733704e-11 | PASS |
| SA103F box 47 net profit less box 48 net loss (D129, O129) = the short return's own, less box 46 disallowable depreciation | 159698.016666666 | 159698.016666666 | 0 | PASS |
| SA103F box 57 total capital allowances (O154) = the short return's allowance boxes 23, 24 and 25 plus the SE Full-only boxes 52, 52.1, 53, 53.1 and 54 | 70872.65753424658 | 70872.6575342466 | +1.4551915228366852e-11 | PASS |
| SA103S box 25 other capital allowances (O80) leaves out the allowances the trader states or claims on SE Full alone (boxes 52, 52.1, 53, 53.1 and 54) | 18372.657534246595 | 13048 | -5324.657534246595 | **WARNING** |
| SA103F: the period the return covers starts on the Admin tax year start (Q2 = B4) | 44657 | 44657 | 0 | PASS |
| SA103F: the period the return covers ends on the Admin tax year end (V2 = B17) | 45021 | 45021 | 0 | PASS |
| SA103F: the writing down allowance rate the return prints (G141) = the Admin rate (G5) | 0.18 | 0.18 | 0 | PASS |
| SA103F: the Class 4 threshold the return prints (J280) = the Admin Class 4 lower limit (N20) | 11908 | 11908 | 0 | PASS |
| SA103F: the online filing deadline banner (G1) names 31 January the year after the tax year ends | COPY DETAILS TO HMRC FORM          Submit HMRC RETURN ONLINE                   by 31st January 2024 | COPY DETAILS TO HMRC FORM          Submit HMRC RETURN ONLINE                   by 31st January 2024 |  | PASS |
| Fixed assets: Schedule new-asset additions = Purchases.xlsx fixed asset total | 52500 | 52500 | 0 | PASS |
| Fixed assets: Schedule disposals = Sales.xlsx fixed asset sales total | 12500 | 12500 | 0 | PASS |
| Fixed assets: Schedule new-asset additions (FAreconciliation E11) = scenario fa-coded net total | 52500 | 52500 | 0 | PASS |
| Fixed assets: Schedule disposals (FAreconciliation K11) = scenario fs-coded net total | 12500 | 12500 | 0 | PASS |
| Fixed assets: closing NBV = cost less disposals, less depreciation carried forward less depreciation on disposals | 61365 | 61365 | 0 | PASS |
| Fixed assets: Schedule total cost = existing assets plus assets bought in the year | 114000 | 114000 | 0 | PASS |
| Fixed assets: Schedule special rate (AC4) = Admin special rate WDA | 0.06 | 0.06 | 0 | PASS |
| Fixed assets: Schedule special rate pool allowance (AC1) = the scenario's special rate assets at the year's special rate, less private use | 540 | 540 | 0 | PASS |
| Fixed assets: Schedule main pool written down value (AH1) = the scenario's pooled main rate assets' tax written-down values less this year's allowance, plus additions less their annual investment allowance | 19680 | 19680 | 0 | PASS |
| Fixed assets: Schedule special rate pool written down value (AI1) = the scenario's pooled special rate assets' tax written-down values less this year's allowance | 8460 | 8460 | 0 | PASS |
| Fixed assets: main pool balance before this year's allowance (R1 - AE1 + AH1) = the scenario's pooled main rate assets' tax written-down values plus additions less their annual investment allowance | 24000 | 24000 | 0 | PASS |
| Fixed assets: special rate pool balance before this year's allowance (AC1 - AF1 + AI1) = the scenario's pooled special rate assets' tax written-down values | 9000 | 9000 | 0 | PASS |
| Fixed assets: Schedule single asset pool main rate allowance (AE1) = the scenario's single asset pool main rate assets at the year's rate, less private use | 1007.9999999999999 | 1008 | +1.1368683772161603e-13 | PASS |
| Fixed assets: Schedule single asset pool special rate allowance (AF1) = the scenario's single asset pool special rate assets at the year's special rate, less private use | 0 | 0 | 0 | PASS |
| Fixed assets: Schedule single asset pool written down value (AG1) = the scenario's single asset pool assets' tax written-down values less this year's allowance | 6560 | 6560 | 0 | PASS |
| Fixed assets: Schedule single asset pool marker (AD40) = P for the scenario's motor asset 3 | P | P |  | PASS |
| Fixed assets: Schedule private use share (M40) = the scenario's motor asset 3 private use | 0.3 | 0.3 | 0 | PASS |
| P&L: Depreciation (row 34, summed) = Schedule I1 | 20865 | 20865 | 0 | PASS |
| P&L: Loss on disposal (row 33, summed) = Schedule -(V1-W1+X1) | 172 | 171.99999999999966 | -3.410605131648481e-13 | PASS |
| HP: first agreement monthly payment = the amount financed with charges over its term | 750 | 750 | 0 | PASS |
| HP: first agreement capital and interest split sums to the monthly payment | 750 | 750 | 0 | PASS |
| HP: second agreement monthly payment computes | 405 | 405 | 0 | PASS |
| HP: second agreement capital and interest split sums to the monthly payment | 405 | 405 | 0 | PASS |
| HP: long term creditors = the agreements' amounts financed | 20000 | 20000 | 0 | PASS |
| P&L: HP interest and charges reach the finance line (B31) | 3900 | 3900 | 0 | PASS |
| Bank.xlsx closing balance (Mar!A2) | 181215.43 | 181215.43 | 0 | PASS |
| Cash.xlsx closing balance (Mar!A2) | 480 | 480 | 0 | PASS |
| P&L apr col C5 = Sales.xlsx a-coded net | 25333.33 | 25333.3333333333 | +0.0033333332976326346 | PASS |
| P&L apr col C6 = Sales.xlsx b-coded net | 1800 | 1800 | 0 | PASS |
| P&L apr col C7 = Sales.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L apr col C8 = Sales.xlsx d-coded net | 700 | 700 | 0 | PASS |
| P&L apr col C11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L apr col C29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L may col D5 = Sales.xlsx a-coded net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L may col D6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L may col D7 = Sales.xlsx c-coded net | 1000 | 1000 | 0 | PASS |
| P&L may col D8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L may col D11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L may col D29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L jun col E5 = Sales.xlsx a-coded net | 26533.33 | 26533.3333333333 | +0.0033333332976326346 | PASS |
| P&L jun col E6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L jun col E7 = Sales.xlsx c-coded net | 2000 | 2000 | 0 | PASS |
| P&L jun col E8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L jun col E11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L jun col E29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L jul col F5 = Sales.xlsx a-coded net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L jul col F6 = Sales.xlsx b-coded net | 1800 | 1800 | 0 | PASS |
| P&L jul col F7 = Sales.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L jul col F8 = Sales.xlsx d-coded net | 700 | 700 | 0 | PASS |
| P&L jul col F11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L jul col F29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L aug col G5 = Sales.xlsx a-coded net | 27133.33 | 27133.3333333333 | +0.0033333332976326346 | PASS |
| P&L aug col G6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L aug col G7 = Sales.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L aug col G8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L aug col G11 = Sales.xlsx g-coded net | 2500 | 2500 | 0 | PASS |
| P&L aug col G29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L sep col H5 = Sales.xlsx a-coded net | 25033.33 | 25033.3333333333 | +0.0033333332976326346 | PASS |
| P&L sep col H6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L sep col H7 = Sales.xlsx c-coded net | 1800 | 1800 | 0 | PASS |
| P&L sep col H8 = Sales.xlsx d-coded net | 500 | 500 | 0 | PASS |
| P&L sep col H11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L sep col H29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L oct col I5 = Sales.xlsx a-coded net | 27133.33 | 27133.3333333333 | +0.0033333332976326346 | PASS |
| P&L oct col I6 = Sales.xlsx b-coded net | 1800 | 1800 | 0 | PASS |
| P&L oct col I7 = Sales.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L oct col I8 = Sales.xlsx d-coded net | 700 | 700 | 0 | PASS |
| P&L oct col I11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L oct col I29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L nov col J5 = Sales.xlsx a-coded net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L nov col J6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L nov col J7 = Sales.xlsx c-coded net | 3000 | 3000 | 0 | PASS |
| P&L nov col J8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L nov col J11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L nov col J29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L dec col K5 = Sales.xlsx a-coded net | 26533.33 | 26533.3333333333 | +0.0033333332976326346 | PASS |
| P&L dec col K6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L dec col K7 = Sales.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L jan col L5 = Sales.xlsx a-coded net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L jan col L6 = Sales.xlsx b-coded net | 1800 | 1800 | 0 | PASS |
| P&L jan col L7 = Sales.xlsx c-coded net | 1000 | 1000 | 0 | PASS |
| P&L jan col L8 = Sales.xlsx d-coded net | 1100 | 1100 | 0 | PASS |
| P&L jan col L11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L jan col L29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L feb col M5 = Sales.xlsx a-coded net | 26333.33 | 26333.3333333333 | +0.0033333332976326346 | PASS |
| P&L feb col M6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L feb col M7 = Sales.xlsx c-coded net | 1500 | 1500 | 0 | PASS |
| P&L feb col M8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L feb col M11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L feb col M29 = -(Sales.xlsx o-coded net) | 0 | 0 | 0 | PASS |
| P&L mar col N5 = Sales.xlsx a-coded net | 25033.33 | 25033.3333333333 | +0.0033333332976326346 | PASS |
| P&L mar col N6 = Sales.xlsx b-coded net | 800 | 800 | 0 | PASS |
| P&L mar col N7 = Sales.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N8 = Sales.xlsx d-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N11 = Sales.xlsx g-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N29 = -(Sales.xlsx o-coded net) | 300 | 300 | 0 | PASS |
| P&L apr col C15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L apr col C16 = Purchases.xlsx o-coded net | 237.5 | 237.5 | 0 | PASS |
| P&L apr col C22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L apr col C23 = Purchases.xlsx m-coded net | 100 | 100 | 0 | PASS |
| P&L apr col C24 = Purchases.xlsx g-coded net | 262.5 | 262.5 | 0 | PASS |
| P&L apr col C25 = Purchases.xlsx v-coded net | 508.25 | 508.25 | 0 | PASS |
| P&L apr col C26 = Purchases.xlsx h-coded net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L apr col C27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L apr col C28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L apr col C32 = Purchases.xlsx y-coded net | 1570.83 | 1570.83333333333 | +0.0033333333301470702 | PASS |
| P&L apr col C49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L may col D15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L may col D16 = Purchases.xlsx o-coded net | 407.5 | 407.5 | 0 | PASS |
| P&L may col D22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L may col D23 = Purchases.xlsx m-coded net | 0 | 0 | 0 | PASS |
| P&L may col D24 = Purchases.xlsx g-coded net | 277.5 | 277.5 | 0 | PASS |
| P&L may col D25 = Purchases.xlsx v-coded net | 564 | 564 | 0 | PASS |
| P&L may col D26 = Purchases.xlsx h-coded net | 126.67 | 126.666666666667 | -0.003333333333003452 | PASS |
| P&L may col D27 = Purchases.xlsx a-coded net | 500 | 500 | 0 | PASS |
| P&L may col D28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L may col D32 = Purchases.xlsx y-coded net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L may col D49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L jun col E15 = Purchases.xlsx c-coded net | 4166.67 | 4166.66666666667 | -0.003333333330374444 | PASS |
| P&L jun col E16 = Purchases.xlsx o-coded net | 237.5 | 237.5 | 0 | PASS |
| P&L jun col E22 = Purchases.xlsx p-coded net | 1300 | 1300 | 0 | PASS |
| P&L jun col E23 = Purchases.xlsx m-coded net | 0 | 0 | 0 | PASS |
| P&L jun col E24 = Purchases.xlsx g-coded net | 192.5 | 192.5 | 0 | PASS |
| P&L jun col E25 = Purchases.xlsx v-coded net | 560 | 560 | 0 | PASS |
| P&L jun col E26 = Purchases.xlsx h-coded net | 226.67 | 226.666666666667 | -0.003333333332989241 | PASS |
| P&L jun col E27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L jun col E28 = Purchases.xlsx l-coded net | 500 | 500 | 0 | PASS |
| P&L jun col E32 = Purchases.xlsx y-coded net | 120.83 | 120.833333333333 | +0.003333333333003452 | PASS |
| P&L jun col E49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L jul col F15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L jul col F16 = Purchases.xlsx o-coded net | 607.5 | 607.5 | 0 | PASS |
| P&L jul col F22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L jul col F23 = Purchases.xlsx m-coded net | 150 | 150 | 0 | PASS |
| P&L jul col F24 = Purchases.xlsx g-coded net | 382.5 | 382.5 | 0 | PASS |
| P&L jul col F25 = Purchases.xlsx v-coded net | 490.25 | 490.25 | 0 | PASS |
| P&L jul col F26 = Purchases.xlsx h-coded net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L jul col F27 = Purchases.xlsx a-coded net | 400 | 400 | 0 | PASS |
| P&L jul col F28 = Purchases.xlsx l-coded net | 3250 | 3250 | 0 | PASS |
| P&L jul col F32 = Purchases.xlsx y-coded net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L jul col F49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L aug col G15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L aug col G16 = Purchases.xlsx o-coded net | 237.5 | 237.5 | 0 | PASS |
| P&L aug col G22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L aug col G23 = Purchases.xlsx m-coded net | 200 | 200 | 0 | PASS |
| P&L aug col G24 = Purchases.xlsx g-coded net | 112.5 | 112.5 | 0 | PASS |
| P&L aug col G25 = Purchases.xlsx v-coded net | 508.25 | 508.25 | 0 | PASS |
| P&L aug col G26 = Purchases.xlsx h-coded net | 116.67 | 116.666666666667 | -0.003333333333003452 | PASS |
| P&L aug col G27 = Purchases.xlsx a-coded net | 291.67 | 291.666666666667 | -0.003333333332989241 | PASS |
| P&L aug col G28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L aug col G32 = Purchases.xlsx y-coded net | 135.83 | 135.833333333333 | +0.003333333332989241 | PASS |
| P&L aug col G49 = Purchases.xlsx e-coded net | 291.67 | 291.666666666667 | -0.003333333332989241 | PASS |
| P&L sep col H15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L sep col H16 = Purchases.xlsx o-coded net | 507.5 | 507.5 | 0 | PASS |
| P&L sep col H22 = Purchases.xlsx p-coded net | 1250 | 1250 | 0 | PASS |
| P&L sep col H23 = Purchases.xlsx m-coded net | 0 | 0 | 0 | PASS |
| P&L sep col H24 = Purchases.xlsx g-coded net | 202.5 | 202.5 | 0 | PASS |
| P&L sep col H25 = Purchases.xlsx v-coded net | 602 | 602 | 0 | PASS |
| P&L sep col H26 = Purchases.xlsx h-coded net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L sep col H27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L sep col H28 = Purchases.xlsx l-coded net | 1258 | 1258 | 0 | PASS |
| P&L sep col H32 = Purchases.xlsx y-coded net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L sep col H49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L oct col I15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L oct col I16 = Purchases.xlsx o-coded net | 237.5 | 237.5 | 0 | PASS |
| P&L oct col I22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L oct col I23 = Purchases.xlsx m-coded net | 80 | 80 | 0 | PASS |
| P&L oct col I24 = Purchases.xlsx g-coded net | 262.5 | 262.5 | 0 | PASS |
| P&L oct col I25 = Purchases.xlsx v-coded net | 512.75 | 512.75 | 0 | PASS |
| P&L oct col I26 = Purchases.xlsx h-coded net | 176.67 | 176.666666666667 | -0.003333333332989241 | PASS |
| P&L oct col I27 = Purchases.xlsx a-coded net | 2500 | 2500 | 0 | PASS |
| P&L oct col I28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L oct col I32 = Purchases.xlsx y-coded net | 485.83 | 485.833333333333 | +0.003333333332989241 | PASS |
| P&L oct col I49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L nov col J15 = Purchases.xlsx c-coded net | 2500 | 2500 | 0 | PASS |
| P&L nov col J16 = Purchases.xlsx o-coded net | 207.5 | 207.5 | 0 | PASS |
| P&L nov col J22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L nov col J23 = Purchases.xlsx m-coded net | 0 | 0 | 0 | PASS |
| P&L nov col J24 = Purchases.xlsx g-coded net | 337.5 | 337.5 | 0 | PASS |
| P&L nov col J25 = Purchases.xlsx v-coded net | 551 | 551 | 0 | PASS |
| P&L nov col J26 = Purchases.xlsx h-coded net | 136.67 | 136.666666666667 | -0.003333333332989241 | PASS |
| P&L nov col J27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L nov col J28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L nov col J32 = Purchases.xlsx y-coded net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L nov col J49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K16 = Purchases.xlsx o-coded net | 237.5 | 237.5 | 0 | PASS |
| P&L dec col K22 = Purchases.xlsx p-coded net | 1350 | 1350 | 0 | PASS |
| P&L dec col K23 = Purchases.xlsx m-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K24 = Purchases.xlsx g-coded net | 212.5 | 212.5 | 0 | PASS |
| P&L dec col K25 = Purchases.xlsx v-coded net | 519.5 | 519.5 | 0 | PASS |
| P&L dec col K26 = Purchases.xlsx h-coded net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L dec col K27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L dec col K28 = Purchases.xlsx l-coded net | 417 | 417 | 0 | PASS |
| P&L dec col K32 = Purchases.xlsx y-coded net | 615.83 | 615.833333333333 | +0.003333333332989241 | PASS |
| P&L dec col K49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L jan col L15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L jan col L16 = Purchases.xlsx o-coded net | 357.5 | 357.5 | 0 | PASS |
| P&L jan col L22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L jan col L23 = Purchases.xlsx m-coded net | 120 | 120 | 0 | PASS |
| P&L jan col L24 = Purchases.xlsx g-coded net | 427.5 | 427.5 | 0 | PASS |
| P&L jan col L25 = Purchases.xlsx v-coded net | 538.25 | 538.25 | 0 | PASS |
| P&L jan col L26 = Purchases.xlsx h-coded net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L jan col L27 = Purchases.xlsx a-coded net | 400 | 400 | 0 | PASS |
| P&L jan col L28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L jan col L32 = Purchases.xlsx y-coded net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L jan col L49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L feb col M15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L feb col M16 = Purchases.xlsx o-coded net | 537.5 | 537.5 | 0 | PASS |
| P&L feb col M22 = Purchases.xlsx p-coded net | 1000 | 1000 | 0 | PASS |
| P&L feb col M23 = Purchases.xlsx m-coded net | 300 | 300 | 0 | PASS |
| P&L feb col M24 = Purchases.xlsx g-coded net | 112.5 | 112.5 | 0 | PASS |
| P&L feb col M25 = Purchases.xlsx v-coded net | 501.5 | 501.5 | 0 | PASS |
| P&L feb col M26 = Purchases.xlsx h-coded net | 306.67 | 306.666666666667 | -0.003333333332989241 | PASS |
| P&L feb col M27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L feb col M28 = Purchases.xlsx l-coded net | 250 | 250 | 0 | PASS |
| P&L feb col M32 = Purchases.xlsx y-coded net | 110.83 | 110.833333333333 | +0.003333333333003452 | PASS |
| P&L feb col M49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N15 = Purchases.xlsx c-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N16 = Purchases.xlsx o-coded net | 207.5 | 207.5 | 0 | PASS |
| P&L mar col N22 = Purchases.xlsx p-coded net | 1300 | 1300 | 0 | PASS |
| P&L mar col N23 = Purchases.xlsx m-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N24 = Purchases.xlsx g-coded net | 252.5 | 252.5 | 0 | PASS |
| P&L mar col N25 = Purchases.xlsx v-coded net | 578.5 | 578.5 | 0 | PASS |
| P&L mar col N26 = Purchases.xlsx h-coded net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L mar col N27 = Purchases.xlsx a-coded net | 0 | 0 | 0 | PASS |
| P&L mar col N28 = Purchases.xlsx l-coded net | 375 | 375 | 0 | PASS |
| P&L mar col N32 = Purchases.xlsx y-coded net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L mar col N49 = Purchases.xlsx e-coded net | 0 | 0 | 0 | PASS |
| Purchases.xlsx Apr: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Apr: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx May: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx May: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Jun: CIS tax withheld reaches the certificates column (AD1) | 1000 | 1000 | 0 | PASS |
| Purchases.xlsx Jun: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Jul: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Jul: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Aug: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Aug: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Sep: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Sep: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Oct: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Oct: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Nov: CIS tax withheld reaches the certificates column (AD1) | 600 | 600 | 0 | PASS |
| Purchases.xlsx Nov: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Dec: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Dec: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Jan: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Jan: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Feb: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Feb: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Mar: CIS tax withheld reaches the certificates column (AD1) | 0 | 0 | 0 | PASS |
| Purchases.xlsx Mar: the month's expense analysis balances (A1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Apr: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Apr: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx May: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx May: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Jun: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Jun: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Jul: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Jul: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Aug: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Aug: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Sep: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Sep: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Oct: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Oct: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Nov: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Nov: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Dec: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Dec: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Jan: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Jan: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Feb: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Feb: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Mar: CIS suffered reaches the sub-contractor column (W1) | 0 | 0 | 0 | PASS |
| Sales.xlsx Mar: CIS suffered for the year to date (X1) | 0 | 0 | 0 | PASS |
| Tax: CIS deducted (E12) = the year's CIS suffered on the sales journal | 0 | 0 | 0 | PASS |
| SA103F box 81 contractor deductions taken off (D231) = the year's CIS suffered on the sales journal | 0 | 0 | 0 | PASS |
| Wagesinterface apr C4 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface apr D4 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface apr E4 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface apr H4 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment apr D4 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment apr E4 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment apr I4 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D4 NI due is the apr tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E4 income tax due is the apr tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I4 total payable is the apr tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface may C5 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface may D5 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface may E5 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface may H5 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment may D5 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment may E5 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment may I5 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D5 NI due is the may tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E5 income tax due is the may tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I5 total payable is the may tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface jun C6 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface jun D6 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface jun E6 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface jun H6 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment jun D6 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment jun E6 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment jun I6 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D6 NI due is the jun tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E6 income tax due is the jun tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I6 total payable is the jun tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface jul C7 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface jul D7 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface jul E7 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface jul H7 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment jul D7 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment jul E7 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment jul I7 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D7 NI due is the jul tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E7 income tax due is the jul tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I7 total payable is the jul tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface aug C8 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface aug D8 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface aug E8 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface aug H8 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment aug D8 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment aug E8 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment aug I8 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D8 NI due is the aug tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E8 income tax due is the aug tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I8 total payable is the aug tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface sep C9 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface sep D9 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface sep E9 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface sep H9 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment sep D9 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment sep E9 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment sep I9 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D9 NI due is the sep tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E9 income tax due is the sep tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I9 total payable is the sep tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface oct C10 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface oct D10 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface oct E10 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface oct H10 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment oct D10 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment oct E10 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment oct I10 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D10 NI due is the oct tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E10 income tax due is the oct tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I10 total payable is the oct tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface nov C11 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface nov D11 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface nov E11 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface nov H11 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment nov D11 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment nov E11 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment nov I11 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D11 NI due is the nov tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E11 income tax due is the nov tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I11 total payable is the nov tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface dec C12 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface dec D12 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface dec E12 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface dec H12 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment dec D12 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment dec E12 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment dec I12 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D12 NI due is the dec tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E12 income tax due is the dec tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I12 total payable is the dec tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface jan C13 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface jan D13 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface jan E13 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface jan H13 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment jan D13 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment jan E13 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment jan I13 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D13 NI due is the jan tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E13 income tax due is the jan tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I13 total payable is the jan tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface feb C14 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface feb D14 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface feb E14 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface feb H14 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment feb D14 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment feb E14 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment feb I14 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D14 NI due is the feb tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E14 income tax due is the feb tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I14 total payable is the feb tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Wagesinterface mar C15 gross pay | 6748 | 6748 | 0 | PASS |
| Wagesinterface mar D15 income tax | 800 | 800 | 0 | PASS |
| Wagesinterface mar E15 employee NI | 296 | 296 | 0 | PASS |
| Wagesinterface mar H15 employer NI | 577.2 | 577.2 | 0 | PASS |
| Payslips!Payment mar D15 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment mar E15 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment mar I15 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D15 NI due is the mar tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E15 income tax due is the mar tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I15 total payable is the mar tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Payslips print: the page reads the May tab | May | May |  | PASS |
| Payslips print: the block the page reads is a monthly payroll | MONTHLY PAYROLL | MONTHLY PAYROLL |  | PASS |
| Payslips print: the period printed is payroll month 2 | 2 | 2 | 0 | PASS |
| Payslips print: the period ends the day the scenario paid that month's wages | 44712 | 44712 | 0 | PASS |
| Payslips print: the page's join to the employee's line carries their payroll number | 1 | 1 | 0 | PASS |
| Payslips print: gross pay is the pay the scenario recorded | 3500 | 3500 | 0 | PASS |
| Payslips print: income tax is the tax the scenario recorded | 530 | 530 | 0 | PASS |
| Payslips print: national insurance is the employee NI the scenario recorded | 200 | 200 | 0 | PASS |
| Payslips print: net pay is the net pay the scenario recorded | 2770 | 2770 | 0 | PASS |
| Payslips print: gross pay to date is every month printed so far | 7000 | 7000 | 0 | PASS |
| Payslips print: income tax to date is every month printed so far | 1060 | 1060 | 0 | PASS |
| Payslips print: national insurance to date is every month printed so far | 400 | 400 | 0 | PASS |
| Payslips print: net pay to date is every month printed so far | 5540 | 5540 | 0 | PASS |
| Payslips print: the payment date is the day the scenario paid that month's wages | 44712 | 44712 | 0 | PASS |
| P&L: Wages & Salaries (B21) = Purchases w-coded net + payroll gross + employer NI | 93702.4 | 93702.4 | 0 | PASS |
| Payslips!Jul F51 employee name | Alice Johnson | Alice Johnson |  | PASS |
| Payslips!Jul M51 gross pay | 3500 | 3500 | 0 | PASS |
| Payslips!Jul N51 income tax | 530 | 530 | 0 | PASS |
| Payslips!Jul O51 employee NI | 200 | 200 | 0 | PASS |
| Payslips!Jul R51 net pay | 2770 | 2770 | 0 | PASS |
| Payslips!Jul T51 employer NI | 382.5 | 382.5 | 0 | PASS |
| Payslips!Jul S51 reference | PAY-EMP001-2025-07 | PAY-EMP001-2025-07 |  | PASS |
| Payslips!Jul F52 employee name | Bob Williams | Bob Williams |  | PASS |
| Payslips!Jul M52 gross pay | 2200 | 2200 | 0 | PASS |
| Payslips!Jul N52 income tax | 270 | 270 | 0 | PASS |
| Payslips!Jul O52 employee NI | 96 | 96 | 0 | PASS |
| Payslips!Jul R52 net pay | 1834 | 1834 | 0 | PASS |
| Payslips!Jul T52 employer NI | 187.5 | 187.5 | 0 | PASS |
| Payslips!Jul S52 reference | PAY-EMP002-2025-07 | PAY-EMP002-2025-07 |  | PASS |
| Payslips!Jul F53 employee name | Carol Smith | Carol Smith |  | PASS |
| Payslips!Jul M53 gross pay | 1048 | 1048 | 0 | PASS |
| Payslips!Jul N53 income tax | 0 | 0 | 0 | PASS |
| Payslips!Jul O53 employee NI | 0 | 0 | 0 | PASS |
| Payslips!Jul R53 net pay | 1048 | 1048 | 0 | PASS |
| Payslips!Jul T53 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Jul S53 reference | PAY-EMP003-2025-07 | PAY-EMP003-2025-07 |  | PASS |
| Payslips!Jul M49 wages paid date | 44773 | 44773 | 0 | PASS |
| Payslips!Aug F51 employee name | Alice Johnson | Alice Johnson |  | PASS |
| Payslips!Aug M51 gross pay | 3500 | 3500 | 0 | PASS |
| Payslips!Aug N51 income tax | 530 | 530 | 0 | PASS |
| Payslips!Aug O51 employee NI | 200 | 200 | 0 | PASS |
| Payslips!Aug R51 net pay | 2770 | 2770 | 0 | PASS |
| Payslips!Aug T51 employer NI | 382.5 | 382.5 | 0 | PASS |
| Payslips!Aug S51 reference | PAY-EMP001-2025-08 | PAY-EMP001-2025-08 |  | PASS |
| Payslips!Aug F52 employee name | Bob Williams | Bob Williams |  | PASS |
| Payslips!Aug M52 gross pay | 2200 | 2200 | 0 | PASS |
| Payslips!Aug N52 income tax | 270 | 270 | 0 | PASS |
| Payslips!Aug O52 employee NI | 96 | 96 | 0 | PASS |
| Payslips!Aug R52 net pay | 1834 | 1834 | 0 | PASS |
| Payslips!Aug T52 employer NI | 187.5 | 187.5 | 0 | PASS |
| Payslips!Aug S52 reference | PAY-EMP002-2025-08 | PAY-EMP002-2025-08 |  | PASS |
| Payslips!Aug F53 employee name | Carol Smith | Carol Smith |  | PASS |
| Payslips!Aug M53 gross pay | 1048 | 1048 | 0 | PASS |
| Payslips!Aug N53 income tax | 0 | 0 | 0 | PASS |
| Payslips!Aug O53 employee NI | 0 | 0 | 0 | PASS |
| Payslips!Aug R53 net pay | 1048 | 1048 | 0 | PASS |
| Payslips!Aug T53 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Aug S53 reference | PAY-EMP003-2025-08 | PAY-EMP003-2025-08 |  | PASS |
| Payslips!Aug M49 wages paid date | 44804 | 44804 | 0 | PASS |
| Payslips!Jul F11 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Jul F12 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Jul F13 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Jul F14 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Jul F15 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Jul T41 period total (no weekly employer NI to bring forward) | 0 | 0 | 0 | PASS |
| Payslips!Aug H11 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug I11 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug J11 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug L11 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug M11 brought forward from Jul (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Aug H12 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug I12 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug J12 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug L12 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug K12 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug M12 brought forward from Jul (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Aug H13 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug I13 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug J13 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug L13 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug K13 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug M13 brought forward from Jul (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Aug H14 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug I14 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug J14 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug L14 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug K14 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug M14 brought forward from Jul (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Aug H15 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug I15 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug J15 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug L15 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug K15 brought forward from Jul (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Aug M15 brought forward from Jul (no weekly cycle carried over) |  |  |  | PASS |
| VAT Q1: box 3 total (G13) = box 1 (G9) + EU acquisitions (G11) | 16920 | 16920 | 0 | PASS |
| VAT Q1: box 5 net due (G17) = box 3 (G13) - box 4 (G15) | 11208.16666666667 | 11208.1666666667 | +3.092281986027956e-11 | PASS |
| VAT Q1: payment due date (G7) falls after the quarter end (G5) | 1 | 1 | 0 | PASS |
| VAT Q1: box 1/3 output VAT (G9) = scenario sales VAT for the quarter | 16919.999999999993 | 16920 | +7.275957614183426e-12 | PASS |
| VAT Q1: box 4 input VAT (G15) = scenario purchases VAT for the quarter | 5711.833333333333 | 5711.83333333333 | -2.7284841053187847e-12 | PASS |
| VAT Q1: box 7 net purchases (G23) = scenario purchases net for the quarter | 30431.416666666664 | 30431.4166666667 | +3.637978807091713e-11 | PASS |
| VAT Q2: box 3 total (G13) = box 1 (G9) + EU acquisitions (G11) | 16840 | 16840 | 0 | PASS |
| VAT Q2: box 5 net due (G17) = box 3 (G13) - box 4 (G15) | 12998.16666666667 | 12998.1666666667 | +3.092281986027956e-11 | PASS |
| VAT Q2: payment due date (G7) falls after the quarter end (G5) | 1 | 1 | 0 | PASS |
| VAT Q2: box 1/3 output VAT (G9) = scenario sales VAT for the quarter | 16839.999999999993 | 16840 | +7.275957614183426e-12 | PASS |
| VAT Q2: box 4 input VAT (G15) = scenario purchases VAT for the quarter | 3841.8333333333335 | 3841.83333333333 | -3.637978807091713e-12 | PASS |
| VAT Q2: box 7 net purchases (G23) = scenario purchases net for the quarter | 23347.666666666664 | 23347.6666666667 | +3.637978807091713e-11 | PASS |
| VAT Q3: box 3 total (G13) = box 1 (G9) + EU acquisitions (G11) | 19780 | 19780 | 0 | PASS |
| VAT Q3: box 5 net due (G17) = box 3 (G13) - box 4 (G15) | 10917.5 | 10917.5 | 0 | PASS |
| VAT Q3: payment due date (G7) falls after the quarter end (G5) | 1 | 1 | 0 | PASS |
| VAT Q3: box 1/3 output VAT (G9) = scenario sales VAT for the quarter | 19779.999999999993 | 19780 | +7.275957614183426e-12 | PASS |
| VAT Q3: box 4 input VAT (G15) = scenario purchases VAT for the quarter | 8862.5 | 8862.5 | 0 | PASS |
| VAT Q3: box 7 net purchases (G23) = scenario purchases net for the quarter | 50512.75 | 50512.75 | 0 | PASS |
| VAT Q4: box 3 total (G13) = box 1 (G9) + EU acquisitions (G11) | 16740 | 16740 | 0 | PASS |
| VAT Q4: box 5 net due (G17) = box 3 (G13) - box 4 (G15) | 14676.5 | 14676.5 | 0 | PASS |
| VAT Q4: payment due date (G7) falls after the quarter end (G5) | 1 | 1 | 0 | PASS |
| VAT Q4: box 1/3 output VAT (G9) = scenario sales VAT for the quarter | 16739.999999999993 | 16740 | +7.275957614183426e-12 | PASS |
| VAT Q4: box 4 input VAT (G15) = scenario purchases VAT for the quarter | 2063.5 | 2063.5 | 0 | PASS |
| VAT Q4: box 7 net purchases (G23) = scenario purchases net for the quarter | 10570.75 | 10570.75 | 0 | PASS |
| VAT Q5: box 3 total (G13) = box 1 (G9) + EU acquisitions (G11) | 1100 | 1100 | 0 | PASS |
| VAT Q5: box 5 net due (G17) = box 3 (G13) - box 4 (G15) | 920 | 920 | 0 | PASS |
| VAT Q5: payment due date (G7) falls after the quarter end (G5) | 1 | 1 | 0 | PASS |
| VAT Q5: box 1/3 output VAT (G9) = scenario sales VAT for the quarter | 1100 | 1100 | 0 | PASS |
| VAT Q5: box 4 input VAT (G15) = scenario purchases VAT for the quarter | 180 | 180 | 0 | PASS |
| VAT Q5: box 7 net purchases (G23) = scenario purchases net for the quarter | 900 | 900 | 0 | PASS |
| Vatinterface D6: Apr sales net = Sales.xlsx Apr | 27833.3333333333 | 27833.3333333333 | 0 | PASS |
| Vatinterface F6: Apr output VAT = Sales.xlsx Apr | 5566.66666666667 | 5566.66666666667 | 0 | PASS |
| Vatinterface H6: Apr purchases net = Purchases.xlsx Apr | 4505.75 | 4505.75 | 0 | PASS |
| Vatinterface J6: Apr input VAT = Purchases.xlsx Apr | 605.5 | 605.5 | 0 | PASS |
| Vatinterface D7: May sales net = Sales.xlsx May | 27433.3333333333 | 27433.3333333333 | 0 | PASS |
| Vatinterface F7: May output VAT = Sales.xlsx May | 5486.66666666667 | 5486.66666666667 | 0 | PASS |
| Vatinterface H7: May purchases net = Purchases.xlsx May | 5321.5 | 5321.5 | 0 | PASS |
| Vatinterface J7: May input VAT = Purchases.xlsx May | 1053.5 | 1053.5 | 0 | PASS |
| Vatinterface D8: Jun sales net = Sales.xlsx Jun | 29333.3333333333 | 29333.3333333333 | 0 | PASS |
| Vatinterface F8: Jun output VAT = Sales.xlsx Jun | 5866.66666666667 | 5866.66666666667 | 0 | PASS |
| Vatinterface H8: Jun purchases net = Purchases.xlsx Jun | 20604.1666666667 | 20604.1666666667 | 0 | PASS |
| Vatinterface J8: Jun input VAT = Purchases.xlsx Jun | 4052.83333333333 | 4052.83333333333 | 0 | PASS |
| Vatinterface D9: Jul sales net = Sales.xlsx Jul | 28133.3333333333 | 28133.3333333333 | 0 | PASS |
| Vatinterface F9: Jul output VAT = Sales.xlsx Jul | 5626.66666666667 | 5626.66666666667 | 0 | PASS |
| Vatinterface H9: Jul purchases net = Purchases.xlsx Jul | 8052.75 | 8052.75 | 0 | PASS |
| Vatinterface J9: Jul input VAT = Purchases.xlsx Jul | 1006.5 | 1006.5 | 0 | PASS |
| Vatinterface D10: Aug sales net = Sales.xlsx Aug | 30433.3333333333 | 30433.3333333333 | 0 | PASS |
| Vatinterface F10: Aug output VAT = Sales.xlsx Aug | 5586.66666666667 | 5586.66666666667 | 0 | PASS |
| Vatinterface H10: Aug purchases net = Purchases.xlsx Aug | 4102.41666666667 | 4102.41666666667 | 0 | PASS |
| Vatinterface J10: Aug input VAT = Purchases.xlsx Aug | 652.833333333333 | 652.833333333333 | 0 | PASS |
| Vatinterface D11: Sep sales net = Sales.xlsx Sep | 28133.3333333333 | 28133.3333333333 | 0 | PASS |
| Vatinterface F11: Sep output VAT = Sales.xlsx Sep | 5626.66666666667 | 5626.66666666667 | 0 | PASS |
| Vatinterface H11: Sep purchases net = Purchases.xlsx Sep | 11192.5 | 11192.5 | 0 | PASS |
| Vatinterface J11: Sep input VAT = Purchases.xlsx Sep | 2182.5 | 2182.5 | 0 | PASS |
| Vatinterface D12: Oct sales net = Sales.xlsx Oct | 42133.3333333333 | 42133.3333333333 | 0 | PASS |
| Vatinterface F12: Oct output VAT = Sales.xlsx Oct | 8426.66666666667 | 8426.66666666667 | 0 | PASS |
| Vatinterface H12: Oct purchases net = Purchases.xlsx Oct | 35905.25 | 35905.25 | 0 | PASS |
| Vatinterface J12: Oct input VAT = Purchases.xlsx Oct | 7100.5 | 7100.5 | 0 | PASS |
| Vatinterface D13: Nov sales net = Sales.xlsx Nov | 29433.3333333333 | 29433.3333333333 | 0 | PASS |
| Vatinterface F13: Nov output VAT = Sales.xlsx Nov | 5886.66666666667 | 5886.66666666667 | 0 | PASS |
| Vatinterface H13: Nov purchases net = Purchases.xlsx Nov | 5778.5 | 5778.5 | 0 | PASS |
| Vatinterface J13: Nov input VAT = Purchases.xlsx Nov | 1139.5 | 1139.5 | 0 | PASS |
| Vatinterface D14: Dec sales net = Sales.xlsx Dec | 27333.3333333333 | 27333.3333333333 | 0 | PASS |
| Vatinterface F14: Dec output VAT = Sales.xlsx Dec | 5466.66666666667 | 5466.66666666667 | 0 | PASS |
| Vatinterface H14: Dec purchases net = Purchases.xlsx Dec | 8829 | 8829 | 0 | PASS |
| Vatinterface J14: Dec input VAT = Purchases.xlsx Dec | 622.5 | 622.5 | 0 | PASS |
| Vatinterface D15: Jan sales net = Sales.xlsx Jan | 29533.3333333333 | 29533.3333333333 | 0 | PASS |
| Vatinterface F15: Jan output VAT = Sales.xlsx Jan | 5906.66666666667 | 5906.66666666667 | 0 | PASS |
| Vatinterface H15: Jan purchases net = Purchases.xlsx Jan | 3765.75 | 3765.75 | 0 | PASS |
| Vatinterface J15: Jan input VAT = Purchases.xlsx Jan | 745.5 | 745.5 | 0 | PASS |
| Vatinterface D16: Feb sales net = Sales.xlsx Feb | 28633.3333333333 | 28633.3333333333 | 0 | PASS |
| Vatinterface F16: Feb output VAT = Sales.xlsx Feb | 5726.66666666667 | 5726.66666666667 | 0 | PASS |
| Vatinterface H16: Feb purchases net = Purchases.xlsx Feb | 3669 | 3669 | 0 | PASS |
| Vatinterface J16: Feb input VAT = Purchases.xlsx Feb | 727.5 | 727.5 | 0 | PASS |
| Vatinterface D17: Mar sales net = Sales.xlsx Mar | 25533.3333333333 | 25533.3333333333 | 0 | PASS |
| Vatinterface F17: Mar output VAT = Sales.xlsx Mar | 5106.66666666667 | 5106.66666666667 | 0 | PASS |
| Vatinterface H17: Mar purchases net = Purchases.xlsx Mar | 3136 | 3136 | 0 | PASS |
| Vatinterface J17: Mar input VAT = Purchases.xlsx Mar | 590.5 | 590.5 | 0 | PASS |
| Vatinterface D4: 02Y1 sales net = the straddling sales entered for that period | 4000 | 4000 | 0 | PASS |
| Vatinterface F4: 02Y1 output VAT = the straddling sales entered for that period | 800 | 800 | 0 | PASS |
| Vatinterface H4: 02Y1 purchases net = the straddling purchases entered for that period | 600 | 600 | 0 | PASS |
| Vatinterface J4: 02Y1 input VAT = the straddling purchases entered for that period | 120 | 120 | 0 | PASS |
| Vatinterface D5: 03Y1 sales net = the straddling sales entered for that period | 2000 | 2000 | 0 | PASS |
| Vatinterface F5: 03Y1 output VAT = the straddling sales entered for that period | 400 | 400 | 0 | PASS |
| Vatinterface H5: 03Y1 purchases net = the straddling purchases entered for that period | 1000 | 1000 | 0 | PASS |
| Vatinterface J5: 03Y1 input VAT = the straddling purchases entered for that period | 200 | 200 | 0 | PASS |
| Vatinterface D18: 04Y2 sales net = the straddling sales entered for that period | 3000 | 3000 | 0 | PASS |
| Vatinterface F18: 04Y2 output VAT = the straddling sales entered for that period | 600 | 600 | 0 | PASS |
| Vatinterface H18: 04Y2 purchases net = the straddling purchases entered for that period | 200 | 200 | 0 | PASS |
| Vatinterface J18: 04Y2 input VAT = the straddling purchases entered for that period | 40 | 40 | 0 | PASS |
| Vatinterface D19: 05Y2 sales net = the straddling sales entered for that period | 1500 | 1500 | 0 | PASS |
| Vatinterface F19: 05Y2 output VAT = the straddling sales entered for that period | 300 | 300 | 0 | PASS |
| Vatinterface H19: 05Y2 purchases net = the straddling purchases entered for that period | 300 | 300 | 0 | PASS |
| Vatinterface J19: 05Y2 input VAT = the straddling purchases entered for that period | 60 | 60 | 0 | PASS |
| Vatinterface D20: 06Y2 sales net = the straddling sales entered for that period | 1000 | 1000 | 0 | PASS |
| Vatinterface F20: 06Y2 output VAT = the straddling sales entered for that period | 200 | 200 | 0 | PASS |
| Vatinterface H20: 06Y2 purchases net = the straddling purchases entered for that period | 400 | 400 | 0 | PASS |
| Vatinterface J20: 06Y2 input VAT = the straddling purchases entered for that period | 80 | 80 | 0 | PASS |
| VAT Q1: quarter end date is one of the Vatinterface periods | 1 | 1 | 0 | PASS |
| Vatinterface E8: quarter sales net = its three period rows | 84599.9999999999 | 84599.9999999999 | 0 | PASS |
| Vatinterface G8: quarter output VAT = its three period rows | 16920.000000000007 | 16920 | -7.275957614183426e-12 | PASS |
| Vatinterface I8: quarter purchases net = its three period rows | 30431.4166666667 | 30431.4166666667 | 0 | PASS |
| Vatinterface K8: quarter input VAT = its three period rows | 5711.83333333333 | 5711.83333333333 | 0 | PASS |
| Vatinterface O8: quarter capital goods = its three period rows | 28559.1666666667 | 28559.1666666667 | 0 | PASS |
| VAT Q1: box 1 (G9) = Vatinterface quarter VAT due (G8) | 16920 | 16920 | 0 | PASS |
| VAT Q1: box 4 (G15) = Vatinterface quarter VAT reclaimed (K8) | 5711.83333333333 | 5711.83333333333 | 0 | PASS |
| VAT Q1: box 7 (G23) = Vatinterface quarter purchases net (I8) | 30431.4166666667 | 30431.4166666667 | 0 | PASS |
| VAT Q1: box 6 (G21) = Vatinterface quarter sales net of VAT | 84599.9999999999 | 84599.9999999999 | 0 | PASS |
| VAT Q1: payment due date (G7) = Vatinterface final date for payment (C8) | 44780 | 44780 | 0 | PASS |
| VAT Q2: quarter end date is one of the Vatinterface periods | 1 | 1 | 0 | PASS |
| Vatinterface E11: quarter sales net = its three period rows | 86699.9999999999 | 86699.9999999999 | 0 | PASS |
| Vatinterface G11: quarter output VAT = its three period rows | 16840.000000000007 | 16840 | -7.275957614183426e-12 | PASS |
| Vatinterface I11: quarter purchases net = its three period rows | 23347.66666666667 | 23347.6666666667 | +2.9103830456733704e-11 | PASS |
| Vatinterface K11: quarter input VAT = its three period rows | 3841.833333333333 | 3841.83333333333 | -3.183231456205249e-12 | PASS |
| Vatinterface O11: quarter capital goods = its three period rows | 19209.16666666667 | 19209.1666666667 | +2.9103830456733704e-11 | PASS |
| VAT Q2: box 1 (G9) = Vatinterface quarter VAT due (G11) | 16840 | 16840 | 0 | PASS |
| VAT Q2: box 4 (G15) = Vatinterface quarter VAT reclaimed (K11) | 3841.83333333333 | 3841.83333333333 | 0 | PASS |
| VAT Q2: box 7 (G23) = Vatinterface quarter purchases net (I11) | 23347.6666666667 | 23347.6666666667 | 0 | PASS |
| VAT Q2: box 6 (G21) = Vatinterface quarter sales net of VAT | 86699.9999999999 | 86699.9999999999 | 0 | PASS |
| VAT Q2: payment due date (G7) = Vatinterface final date for payment (C11) | 44872 | 44872 | 0 | PASS |
| VAT Q3: quarter end date is one of the Vatinterface periods | 1 | 1 | 0 | PASS |
| Vatinterface E14: quarter sales net = its three period rows | 98899.9999999999 | 98899.9999999999 | 0 | PASS |
| Vatinterface G14: quarter output VAT = its three period rows | 19780.000000000007 | 19780 | -7.275957614183426e-12 | PASS |
| Vatinterface I14: quarter purchases net = its three period rows | 50512.75 | 50512.75 | 0 | PASS |
| Vatinterface K14: quarter input VAT = its three period rows | 8862.5 | 8862.5 | 0 | PASS |
| Vatinterface O14: quarter capital goods = its three period rows | 44312.5 | 44312.5 | 0 | PASS |
| VAT Q3: box 1 (G9) = Vatinterface quarter VAT due (G14) | 19780 | 19780 | 0 | PASS |
| VAT Q3: box 4 (G15) = Vatinterface quarter VAT reclaimed (K14) | 8862.5 | 8862.5 | 0 | PASS |
| VAT Q3: box 7 (G23) = Vatinterface quarter purchases net (I14) | 50512.75 | 50512.75 | 0 | PASS |
| VAT Q3: box 6 (G21) = Vatinterface quarter sales net of VAT | 98899.9999999999 | 98899.9999999999 | 0 | PASS |
| VAT Q3: payment due date (G7) = Vatinterface final date for payment (C14) | 44964 | 44964 | 0 | PASS |
| VAT Q4: quarter end date is one of the Vatinterface periods | 1 | 1 | 0 | PASS |
| Vatinterface E17: quarter sales net = its three period rows | 83699.9999999999 | 83699.9999999999 | 0 | PASS |
| Vatinterface G17: quarter output VAT = its three period rows | 16740.000000000007 | 16740 | -7.275957614183426e-12 | PASS |
| Vatinterface I17: quarter purchases net = its three period rows | 10570.75 | 10570.75 | 0 | PASS |
| Vatinterface K17: quarter input VAT = its three period rows | 2063.5 | 2063.5 | 0 | PASS |
| Vatinterface O17: quarter capital goods = its three period rows | 10317.5 | 10317.5 | 0 | PASS |
| VAT Q4: box 1 (G9) = Vatinterface quarter VAT due (G17) | 16740 | 16740 | 0 | PASS |
| VAT Q4: box 4 (G15) = Vatinterface quarter VAT reclaimed (K17) | 2063.5 | 2063.5 | 0 | PASS |
| VAT Q4: box 7 (G23) = Vatinterface quarter purchases net (I17) | 10570.75 | 10570.75 | 0 | PASS |
| VAT Q4: box 6 (G21) = Vatinterface quarter sales net of VAT | 83699.9999999999 | 83699.9999999999 | 0 | PASS |
| VAT Q4: payment due date (G7) = Vatinterface final date for payment (C17) | 45053 | 45053 | 0 | PASS |
| VAT Q5: quarter end date is one of the Vatinterface periods | 1 | 1 | 0 | PASS |
| Vatinterface E20: quarter sales net = its three period rows | 5500 | 5500 | 0 | PASS |
| Vatinterface G20: quarter output VAT = its three period rows | 1100 | 1100 | 0 | PASS |
| Vatinterface I20: quarter purchases net = its three period rows | 900 | 900 | 0 | PASS |
| Vatinterface K20: quarter input VAT = its three period rows | 180 | 180 | 0 | PASS |
| Vatinterface O20: quarter capital goods = its three period rows | 900 | 900 | 0 | PASS |
| VAT Q5: box 1 (G9) = Vatinterface quarter VAT due (G20) | 1100 | 1100 | 0 | PASS |
| VAT Q5: box 4 (G15) = Vatinterface quarter VAT reclaimed (K20) | 180 | 180 | 0 | PASS |
| VAT Q5: box 7 (G23) = Vatinterface quarter purchases net (I20) | 900 | 900 | 0 | PASS |
| VAT Q5: box 6 (G21) = Vatinterface quarter sales net of VAT | 5500 | 5500 | 0 | PASS |
| VAT Q5: payment due date (G7) = Vatinterface final date for payment (C20) | 45145 | 45145 | 0 | PASS |
| VAT: the five returns end on five different periods | 5 | 5 | 0 | PASS |
| VAT: Q2 ends a quarter after Q1 | 3 | 3 | 0 | PASS |
| VAT: Q3 ends a quarter after Q2 | 3 | 3 | 0 | PASS |
| VAT: Q4 ends a quarter after Q3 | 3 | 3 | 0 | PASS |
| VAT: Q5 ends a quarter after Q4 | 3 | 3 | 0 | PASS |
| VAT: Q1-Q4 cover every month of the accounting year | 12 | 12 | 0 | PASS |
| VAT: Q5 ends on the last period the Vatinterface carries | 20 | 20 | 0 | PASS |
| VAT: periods more than one of the five returns declares | 0 | 0 | 0 | PASS |
| VAT: output VAT declared on more than one of the five returns | 0 | 0 | 0 | PASS |
| Admin: Personal Allowance = tax data | 12570 | 12570 | 0 | PASS |
| Admin: Personal Allowance Taper Threshold = tax data | 100000 | 100000 | 0 | PASS |
| Admin: Basic Rate = tax data | 0.2 | 0.2 | 0 | PASS |
| Admin: Higher Rate = tax data | 0.4 | 0.4 | 0 | PASS |
| Admin: Additional Rate = tax data | 0.45 | 0.45 | 0 | PASS |
| Admin: Basic Band End = tax data | 37700 | 37700 | 0 | PASS |
| Admin: Higher Band Start = tax data | 37701 | 37701 | 0 | PASS |
| Admin: Higher Band End = tax data | 150000 | 150000 | 0 | PASS |
| Admin: NI Class 2 Weekly Rate = tax data | 3.15 | 3.15 | 0 | PASS |
| Admin: NI Class 2 Small Profits Threshold = tax data | 6725 | 6725 | 0 | PASS |
| Admin: NI Class 4 Lower Rate = tax data | 0.0973 | 0.0973 | 0 | PASS |
| Admin: NI Class 4 Lower Limit = tax data | 11908 | 11908 | 0 | PASS |
| Admin: NI Class 4 Upper Rate = tax data | 0.0273 | 0.0273 | 0 | PASS |
| Admin: NI Class 4 Upper Limit = tax data | 50270 | 50270 | 0 | PASS |
| Admin: AIA Rate = tax data | 1 | 1 | 0 | PASS |
| Admin: WDA Rate = tax data | 0.18 | 0.18 | 0 | PASS |
| Admin: special rate WDA = tax data | 0.06 | 0.06 | 0 | PASS |
| Admin: Mileage Higher Rate Limit = tax data | 10000 | 10000 | 0 | PASS |
| Admin: Mileage Higher Rate Pence = tax data | 0.45 | 0.45 | 0 | PASS |
| Admin: Mileage Lower Rate Start = tax data | 10001 | 10001 | 0 | PASS |
| Admin: Mileage Lower Rate Pence = tax data | 0.25 | 0.25 | 0 | PASS |
| Admin: VAT Registration Threshold = tax data | 85000 | 85000 | 0 | PASS |
| Admin: VAT Standard Rate = tax data | 0.2 | 0.2 | 0 | PASS |
| Admin: Amounts Payable By date (B21) = 31 January the year after the tax year ends | 45322 | 45322 | 0 | PASS |
| Payslips calendar: the payroll year starts on the accounts tax year start (B2 = Admin B4) | 44657 | 44657 | 0 | PASS |
| Payslips calendar: the year the calendar runs to (I1) = the accounts tax year end (Admin B17) | 45021 | 45021 | 0 | PASS |
| Payslips calendar: the tax year the payslips print (N1) = the tax year the package was generated for | 2022-23 | 2022-23 |  | PASS |
| Payslips calendar row 2: the date runs on unbroken from the tax year start | 44657 | 44657 | 0 | PASS |
| Payslips calendar row 2: the month name is its payroll month counted from the tax year start | Apr | Apr |  | PASS |
| Payslips calendar row 33: the date runs on unbroken from the tax year start | 44688 | 44688 | 0 | PASS |
| Payslips calendar row 33: the month name is its payroll month counted from the tax year start | May | May |  | PASS |
| Payslips calendar row 64: the date runs on unbroken from the tax year start | 44719 | 44719 | 0 | PASS |
| Payslips calendar row 64: the month name is its payroll month counted from the tax year start | Jun | Jun |  | PASS |
| Payslips calendar row 95: the date runs on unbroken from the tax year start | 44750 | 44750 | 0 | PASS |
| Payslips calendar row 95: the month name is its payroll month counted from the tax year start | Jul | Jul |  | PASS |
| Payslips calendar row 126: the date runs on unbroken from the tax year start | 44781 | 44781 | 0 | PASS |
| Payslips calendar row 126: the month name is its payroll month counted from the tax year start | Aug | Aug |  | PASS |
| Payslips calendar row 157: the date runs on unbroken from the tax year start | 44812 | 44812 | 0 | PASS |
| Payslips calendar row 157: the month name is its payroll month counted from the tax year start | Sep | Sep |  | PASS |
| Payslips calendar row 188: the date runs on unbroken from the tax year start | 44843 | 44843 | 0 | PASS |
| Payslips calendar row 188: the month name is its payroll month counted from the tax year start | Oct | Oct |  | PASS |
| Payslips calendar row 219: the date runs on unbroken from the tax year start | 44874 | 44874 | 0 | PASS |
| Payslips calendar row 219: the month name is its payroll month counted from the tax year start | Nov | Nov |  | PASS |
| Payslips calendar row 250: the date runs on unbroken from the tax year start | 44905 | 44905 | 0 | PASS |
| Payslips calendar row 250: the month name is its payroll month counted from the tax year start | Dec | Dec |  | PASS |
| Payslips calendar row 281: the date runs on unbroken from the tax year start | 44936 | 44936 | 0 | PASS |
| Payslips calendar row 281: the month name is its payroll month counted from the tax year start | Jan | Jan |  | PASS |
| Payslips calendar row 312: the date runs on unbroken from the tax year start | 44967 | 44967 | 0 | PASS |
| Payslips calendar row 312: the month name is its payroll month counted from the tax year start | Feb | Feb |  | PASS |
| Payslips calendar row 343: the date runs on unbroken from the tax year start | 44998 | 44998 | 0 | PASS |
| Payslips calendar row 343: the month name is its payroll month counted from the tax year start | Mar | Mar |  | PASS |
| Payslips calendar row 366: the date runs on unbroken from the tax year start | 45021 | 45021 | 0 | PASS |
| Payslips calendar row 366: the month name is its payroll month counted from the tax year start | Mar | Mar |  | PASS |
| Payslips calendar row 381: the date runs on unbroken from the tax year start | 45036 | 45036 | 0 | PASS |
| Payslips calendar row 381: the month name is its payroll month counted from the tax year start | Mar | Mar |  | PASS |
| Payslips!Payment B4 tax month 1 ends on the last day of Apr | 44681 | 44681 | 0 | PASS |
| Payslips!Payment C4 tax month 1 is due on the 22nd after it | 44703 | 44703 | 0 | PASS |
| Payslips!Payment B5 tax month 2 ends on the last day of May | 44712 | 44712 | 0 | PASS |
| Payslips!Payment C5 tax month 2 is due on the 22nd after it | 44734 | 44734 | 0 | PASS |
| Payslips!Payment B6 tax month 3 ends on the last day of Jun | 44742 | 44742 | 0 | PASS |
| Payslips!Payment C6 tax month 3 is due on the 22nd after it | 44764 | 44764 | 0 | PASS |
| Payslips!Payment B7 tax month 4 ends on the last day of Jul | 44773 | 44773 | 0 | PASS |
| Payslips!Payment C7 tax month 4 is due on the 22nd after it | 44795 | 44795 | 0 | PASS |
| Payslips!Payment B8 tax month 5 ends on the last day of Aug | 44804 | 44804 | 0 | PASS |
| Payslips!Payment C8 tax month 5 is due on the 22nd after it | 44826 | 44826 | 0 | PASS |
| Payslips!Payment B9 tax month 6 ends on the last day of Sep | 44834 | 44834 | 0 | PASS |
| Payslips!Payment C9 tax month 6 is due on the 22nd after it | 44856 | 44856 | 0 | PASS |
| Payslips!Payment B10 tax month 7 ends on the last day of Oct | 44865 | 44865 | 0 | PASS |
| Payslips!Payment C10 tax month 7 is due on the 22nd after it | 44887 | 44887 | 0 | PASS |
| Payslips!Payment B11 tax month 8 ends on the last day of Nov | 44895 | 44895 | 0 | PASS |
| Payslips!Payment C11 tax month 8 is due on the 22nd after it | 44917 | 44917 | 0 | PASS |
| Payslips!Payment B12 tax month 9 ends on the last day of Dec | 44926 | 44926 | 0 | PASS |
| Payslips!Payment C12 tax month 9 is due on the 22nd after it | 44948 | 44948 | 0 | PASS |
| Payslips!Payment B13 tax month 10 ends on the last day of Jan | 44957 | 44957 | 0 | PASS |
| Payslips!Payment C13 tax month 10 is due on the 22nd after it | 44979 | 44979 | 0 | PASS |
| Payslips!Payment B14 tax month 11 ends on the last day of Feb | 44985 | 44985 | 0 | PASS |
| Payslips!Payment C14 tax month 11 is due on the 22nd after it | 45007 | 45007 | 0 | PASS |
| Payslips!Payment B15 tax month 12 ends on the last day of Mar | 45016 | 45016 | 0 | PASS |
| Payslips!Payment C15 tax month 12 is due on the 22nd after it | 45038 | 45038 | 0 | PASS |
| Accounting profit to tax profit bridge closes to zero | 0 | -5.820766091346741e-10 | -5.820766091346741e-10 | PASS |
| Category netting: Sales Product A (sales a) net reaches Profit & Loss Account!B5 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Sales Product B (sales b) net reaches Profit & Loss Account!B6 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Sales Product C (sales c) net reaches Profit & Loss Account!B7 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Other Income (sales d) net reaches Profit & Loss Account!B8 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Investment Grants received (sales g) net reaches Profit & Loss Account!B11 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Bad Debts written off (sales o) net reaches Profit & Loss Account!B29 negated with no residue | 0 | 0 | 0 | PASS |
| Category netting: Sub contractors (purchases c) net reaches Profit & Loss Account!B15 with no residue | 0 | -2.7284841053187847e-12 | -2.7284841053187847e-12 | PASS |
| Category netting: Other Direct Cost of Sales (purchases o) net reaches Profit & Loss Account!B16 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Premises Rent Rates Power (purchases p) net reaches Profit & Loss Account!B22 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Repairs & Maintenance (purchases m) net reaches Profit & Loss Account!B23 with no residue | 0 | 0 | 0 | PASS |
| Category netting: General Administrative Expenses (purchases g) net reaches Profit & Loss Account!B24 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Motor Expenses (purchases v) net reaches Profit & Loss Account!B25 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Travel Hotel & Subsistence (purchases h) net reaches Profit & Loss Account!B26 with no residue | 0 | 2.2737367544323206e-13 | +2.2737367544323206e-13 | PASS |
| Category netting: Advertising Promotion & Entertainment (purchases a) net reaches Profit & Loss Account!B27 with no residue | 0 | -3.637978807091713e-12 | -3.637978807091713e-12 | PASS |
| Category netting: Legal & Professional Fees (purchases l) net reaches Profit & Loss Account!B28 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Other Expenses (purchases y) net reaches Profit & Loss Account!B32 with no residue | 0 | 4.547473508864641e-13 | +4.547473508864641e-13 | PASS |
| Category netting: Business Entertainment (memo) (purchases e) net reaches Profit & Loss Account!B49 with no residue | 0 | -3.410605131648481e-13 | -3.410605131648481e-13 | PASS |
| Category netting: Purchases after stock adjustment, less the year's stock movement (purchases s) net reaches Profit & Loss Account!B14 less the stock movement with no residue | 0 | 0 | 0 | PASS |
| Category netting: Capitalised fixed asset spend (purchases fa) net reaches Fixedassets.xlsx!FAreconciliation!E11 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Fixed asset disposal proceeds (sales fs) net reaches Fixedassets.xlsx!FAreconciliation!K11 with no residue | 0 | 0 | 0 | PASS |
| Salesinvoice Product Details: VAT Rate = the tax year's standard rate | 20 | 20 | 0 | PASS |
| Salesinvoice: line VAT = price x quantity x the tax year's standard rate | 240 | 240 | 0 | PASS |
| Salesinvoice: net total = the invoice's one line | 1200 | 1200 | 0 | PASS |
| Salesinvoice: carriage charge lands on the invoice | 37.5 | 37.5 | 0 | PASS |
| Salesinvoice: VAT total = line VAT plus carriage VAT at the tax year's standard rate | 247.5 | 247.5 | 0 | PASS |
| Salesinvoice: amount payable = net plus carriage plus VAT | 1485 | 1485 | 0 | PASS |

## Accounting profit to tax profit bridge

| Line | Cell | Amount |
|------|------|-------:|
| Profit before tax per the profit and loss account | Profit & Loss Account!B39 | 162,198.02 |
| Add disallowable expenses added back (box 46) | SE Full!O122 | 30,425.96 |
| Less grants, taxed as other business income below | Profit & Loss Account!B11 | -2,500 |
| Less annual investment allowance (box 23) | SE Short!D80 | -52,500 |
| Less small-balance allowance (box 24) | SE Short!D85 | 0 |
| Less other capital allowances (box 25) | SE Short!O80 | -13,048 |
| Add balancing charges (box 26) | SE Short!O85 | 0 |
| Add goods and services for own use (box 27) | SE Short!D94 | 640 |
| Less the full return's own zero-emission goods vehicle allowance (box 52) | SE Full!D150 | 0 |
| Less the full return's own zero-emission car allowance (box 52.1) | SE Full!D152 | -2,500 |
| Less the full return's own Structures and Buildings Allowance (box 53) | SE Full!D156 | -1,800 |
| Less the full return's own Freeport and Investment Zone Structures and Buildings Allowance (box 53.1) | SE Full!D160 | -1,024.66 |
| Less the full return's own electric charge-point allowance (box 54) | SE Full!O139 | 0 |
| Less the full return's own box 62 adjustment | SE Full!D179 | -350 |
| Add the full return's own box 68 adjustment where the accounting period was not 12 months long | SE Full!D197 | 0 |
| Add the full return's own box 71 adjustment for change of accounting practice | SE Full!D210 | 90 |
| Add back the year's loss, carried forward rather than reducing tax below nil | SE Full!D219 | 0 |
| Less loss brought forward (box 74) | SE Full!O199 | 0 |
| Add grants as other business income (box 30) | SE Short!O99 | 2,500 |
| **Tax profit the bridge computes** | | **122,131.32** |
| Tax profit the sheet carries | Income Tax!E5 | 122,131.32 |
| **Residue** | | **0** |

## Journal category VAT netting

Journal amounts include VAT at 20%.

| Journal category | Gross per the journal | VAT stripped | Net | Where the net lands | Figure there | Residue |
|------------------|----------------------:|-------------:|----:|---------------------|-------------:|--------:|
| Sales Product A (sales a) | 373,920 | 62,320 | 311,600 | Profit & Loss Account!B5 | 311,600 | 0 |
| Sales Product B (sales b) | 16,320 | 2,720 | 13,600 | Profit & Loss Account!B6 | 13,600 | 0 |
| Sales Product C (sales c) | 12,360 | 2,060 | 10,300 | Profit & Loss Account!B7 | 10,300 | 0 |
| Other Income (sales d) | 4,440 | 740 | 3,700 | Profit & Loss Account!B8 | 3,700 | 0 |
| Investment Grants received (sales g) | 2,500 | 0 | 2,500 | Profit & Loss Account!B11 | 2,500 | 0 |
| Bad Debts written off (sales o) | -360 | -60 | -300 | Profit & Loss Account!B29 negated | -300 | 0 |
| Sub contractors (purchases c) | 8,000 | 1,333.33 | 6,666.67 | Profit & Loss Account!B15 | 6,666.67 | 0 |
| Other Direct Cost of Sales (purchases o) | 4,824 | 804 | 4,020 | Profit & Loss Account!B16 | 4,020 | 0 |
| Premises Rent Rates Power (purchases p) | 15,840 | 2,640 | 13,200 | Profit & Loss Account!B22 | 13,200 | 0 |
| Repairs & Maintenance (purchases m) | 1,140 | 190 | 950 | Profit & Loss Account!B23 | 950 | 0 |
| General Administrative Expenses (purchases g) | 3,642 | 607 | 3,035 | Profit & Loss Account!B24 | 3,035 | 0 |
| Motor Expenses (purchases v) | 7,598.25 | 1,164 | 6,434.25 | Profit & Loss Account!B25 | 6,434.25 | 0 |
| Travel Hotel & Subsistence (purchases h) | 1,860 | 310 | 1,550 | Profit & Loss Account!B26 | 1,550 | 0 |
| Advertising Promotion & Entertainment (purchases a) | 4,910 | 818.33 | 4,091.67 | Profit & Loss Account!B27 | 4,091.67 | 0 |
| Legal & Professional Fees (purchases l) | 8,310 | 760 | 7,550 | Profit & Loss Account!B28 | 7,550 | 0 |
| Other Expenses (purchases y) | 3,878 | 263 | 3,615 | Profit & Loss Account!B32 | 3,615 | 0 |
| Business Entertainment (memo) (purchases e) | 350 | 58.33 | 291.67 | Profit & Loss Account!B49 | 291.67 | 0 |
| Purchases after stock adjustment, less the year's stock movement (purchases s) | 6,540 | 1,090 | 5,450 | Profit & Loss Account!B14 less the stock movement | 5,450 | 0 |
| Capitalised fixed asset spend (purchases fa) | 63,000 | 10,500 | 52,500 | Fixedassets.xlsx!FAreconciliation!E11 | 52,500 | 0 |
| Fixed asset disposal proceeds (sales fs) | 15,000 | 2,500 | 12,500 | Fixedassets.xlsx!FAreconciliation!K11 | 12,500 | 0 |

## Business Details

| | Amount |
|---|------:|
| Business Name | Precision Code Trading |
| &nbsp;&nbsp;&nbsp;&nbsp;Value of goods and services for own use (box 24) | 640 |
| &nbsp;&nbsp;&nbsp;&nbsp;Losses brought forward from earlier years (feeds box 74) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss used this year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss carried forward to future years (box 80) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Accounting period start date (box 8) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Accounting period end date (box 9) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Overlap profit brought forward (feeds box 69) | 2,400 |
| &nbsp;&nbsp;&nbsp;&nbsp;Overlap relief used this year (box 69) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Overlap profit carried forward | 2,400 |
| &nbsp;&nbsp;&nbsp;&nbsp;Following period's profit (feeds box 68) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Transition profit not yet treated as arising | 6,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Transition profit treated as arising this year, before election (feeds box 73.3) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additional transition profit elected this year (feeds box 73.3) | 1,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Transition profit carried forward to next year | 5,000 |

## Profit & Loss Account

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Product A sales (code a) | 311,600 |
| &nbsp;&nbsp;&nbsp;&nbsp;Product B sales (code b) | 13,600 |
| &nbsp;&nbsp;&nbsp;&nbsp;Product C sales (code c) | 10,300 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Income | 3,700 |
| **Sales Turnover** | 339,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Grants Received | 2,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Materials / Stock | 9,450 |
| &nbsp;&nbsp;&nbsp;&nbsp;Sub-Contractors | 6,666.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Direct Costs | 4,020 |
| Cost of Sales | 20,136.67 |
| **Gross Profit** | 321,563.33 |
| &nbsp;&nbsp;&nbsp;&nbsp;Wages & Salaries | 93,702.4 |
| &nbsp;&nbsp;&nbsp;&nbsp;Premises Rent Rates Power | 13,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Repairs & Maintenance | 950 |
| &nbsp;&nbsp;&nbsp;&nbsp;General Admin | 3,035 |
| &nbsp;&nbsp;&nbsp;&nbsp;Motor Expenses | 6,434.25 |
| &nbsp;&nbsp;&nbsp;&nbsp;Travel & Subsistence | 1,550 |
| &nbsp;&nbsp;&nbsp;&nbsp;Advertising | 4,091.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Legal & Professional | 7,550 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bad Debts | 300 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bank Interest Paid | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;HP Interest, Lease, Bank Charges | 3,900 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Expenses | 3,615 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss (Profit) on Disposal of Assets | 172 |
| &nbsp;&nbsp;&nbsp;&nbsp;Depreciation | 20,865 |
| Total Admin Expenses | 159,365.32 |
| **Operating Profit** | 162,198.02 |
| **Profit Before Tax** | 162,198.02 |

## Income Tax Calculation

| | Amount |
|---|------:|
| Profit from Self Employment | 122,131.32 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less: Personal Allowance | 1,504.34 |
| Taxable Income | 120,626.98 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at Basic Rate (20%) | 7,540 |
| &nbsp;&nbsp;&nbsp;&nbsp;Basic band ceiling the sheet applies | 37,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at Higher Rate (40%) | 33,170.79 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additional rate threshold the sheet applies | 150,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additional rate the sheet applies | 0.45 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at Additional Rate (45%) | 0 |
| **Total Income Tax** | 40,710.79 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less: CIS Deducted | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Income Tax on transition profit (box 73.3), top-sliced | 400 |
| &nbsp;&nbsp;&nbsp;&nbsp;NI Class 4 (lower band) | 3,732.62 |
| &nbsp;&nbsp;&nbsp;&nbsp;NI Class 4 (upper band) | 1,989.11 |
| **Total Tax + NI** | 46,832.53 |

## Profit Forecast

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Months of actual trade | 12 |
| &nbsp;&nbsp;&nbsp;&nbsp;Forecast Sales Turnover | 339,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Forecast Investment Grants | 2,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Forecast Cost of Sales | 20,136.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Forecast General Expenses | 159,365.32 |
| &nbsp;&nbsp;&nbsp;&nbsp;Forecast Interest Received | 0 |
| **Forecast Profit before Tax** | 162,198.02 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add Depreciation | 21,037 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less Capital Allowances | 65,548 |
| &nbsp;&nbsp;&nbsp;&nbsp;Profit before Tax | 117,687.02 |
| &nbsp;&nbsp;&nbsp;&nbsp;Personal Allowance | 3,726.49 |
| &nbsp;&nbsp;&nbsp;&nbsp;Profit after Allowance | 113,960.53 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at standard rate | 7,540 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at higher rate | 30,504.21 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax at additional rate | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;National Insurance | 5,573.11 |
| **Forecast Tax & NI Liability** | 43,617.32 |

## Self Assessment (SA103S)

| | Amount |
|---|------:|
| Business name | Precision Code Trading |
| Accounting date | 44,657 |
| Turnover | 339,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cost of sales | 19,667.27 |
| &nbsp;&nbsp;&nbsp;&nbsp;Car, van and travel | 5,988.19 |
| &nbsp;&nbsp;&nbsp;&nbsp;Employee costs | 89,954.3 |
| &nbsp;&nbsp;&nbsp;&nbsp;Premises costs | 12,540 |
| &nbsp;&nbsp;&nbsp;&nbsp;Repairs and renewals | 893 |
| &nbsp;&nbsp;&nbsp;&nbsp;Accountancy, legal and professional | 6,644 |
| &nbsp;&nbsp;&nbsp;&nbsp;Interest and bank charges | 3,510 |
| &nbsp;&nbsp;&nbsp;&nbsp;Phone, stationery and office costs | 2,822.55 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business expenses | 7,056.72 |
| **Total expenses** | 149,076.02 |
| **Net profit/loss** | 190,123.98 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net loss (box 22) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Capital allowances | 52,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;AIA / WDA claimed | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other capital allowances (box 25) | 13,048 |
| &nbsp;&nbsp;&nbsp;&nbsp;Balancing charges (box 26) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other tax adjustments | 640 |
| **Net business profit (box 28)** | 125,215.98 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss brought forward (box 29) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Grants as other business income (box 30) | 2,500 |
| Turnover note | SELF-EMPLOYMENT FULL RETURN REQUIRED AS TURNOVER EXCEEDS £85000 VAT threshold |
| **Net profit for tax calc (box 31)** | 127,715.98 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net loss for tax calc | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total loss to carry forward (box 35) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Deductions by contractors (box 38) | 0 |

## Self Assessment (SA103F)

| | Amount |
|---|------:|
| Turnover (box 15) | 339,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business income (box 16) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Goods bought for resale (box 17) | 13,470 |
| &nbsp;&nbsp;&nbsp;&nbsp;Subcontractor payments (box 18) | 6,666.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Wages, salaries and staff costs (box 19) | 93,702.4 |
| &nbsp;&nbsp;&nbsp;&nbsp;Car, van and travel expenses (box 20) | 7,984.25 |
| &nbsp;&nbsp;&nbsp;&nbsp;Rent, rates, power and insurance (box 21) | 13,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Repairs and maintenance (box 22) | 950 |
| &nbsp;&nbsp;&nbsp;&nbsp;Phone, stationery and office costs (box 23) | 3,035 |
| &nbsp;&nbsp;&nbsp;&nbsp;Advertising and entertainment (box 24) | 4,091.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Interest on bank and other loans (box 25) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bank, credit card and finance charges (box 26) | 3,900 |
| &nbsp;&nbsp;&nbsp;&nbsp;Irrecoverable debts written off (box 27) | 300 |
| &nbsp;&nbsp;&nbsp;&nbsp;Accountancy, legal and professional fees (box 28) | 7,550 |
| &nbsp;&nbsp;&nbsp;&nbsp;Depreciation and loss on sale of assets (box 29) | 21,037 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business expenses (box 30) | 3,615 |
| **Total expenses (box 31)** | 179,501.98 |
| &nbsp;&nbsp;&nbsp;&nbsp;Disallowable depreciation (box 44) | 20,865 |
| **Total disallowable expenses (box 46)** | 30,425.96 |
| **Net profit (box 47)** | 159,698.02 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net loss (box 48) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Annual investment allowance (box 49) | 52,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Capital allowances at 18% (box 50) | 5,328 |
| &nbsp;&nbsp;&nbsp;&nbsp;Capital allowances at 6% (box 51) | 540 |
| &nbsp;&nbsp;&nbsp;&nbsp;Zero-emission goods vehicle allowance (box 52) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Zero-emission car allowance (box 52.1) | 2,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Structures and Buildings Allowance (box 53) | 1,800 |
| &nbsp;&nbsp;&nbsp;&nbsp;Freeport and Investment Zones Structures and Buildings Allowance (box 53.1) | 1,024.66 |
| &nbsp;&nbsp;&nbsp;&nbsp;Electric charge-point allowance (box 54) | — |
| &nbsp;&nbsp;&nbsp;&nbsp;100% and other enhanced capital allowances (box 55) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Allowances on sale or cessation (box 56) | 7,180 |
| **Total capital allowances (box 57)** | 70,872.66 |
| &nbsp;&nbsp;&nbsp;&nbsp;Balancing charge (box 59) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Goods and services for own use (box 60) | 640 |
| **Total additions to net profit (box 61)** | 31,065.96 |
| &nbsp;&nbsp;&nbsp;&nbsp;Income included but not taxable as business profits (box 62) | 350 |
| **Total deductions from net profit (box 63)** | 71,222.66 |
| **Net business profit for tax purposes (box 64)** | 119,541.32 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net business loss for tax purposes (box 65) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Adjustment where accounting period was not 12 months long (box 68) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Adjustment for change of accounting practice (box 71) | 90 |
| **Adjusted profit (box 73)** | 119,631.32 |
| &nbsp;&nbsp;&nbsp;&nbsp;Spread of the transition profit treated as arising this year (box 73.3) | 1,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss brought forward set against this year (box 74) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other business income not in boxes 15, 16 or 60 (box 75) | 2,500 |
| **Total taxable profits from this business (box 76)** | 122,131.32 |
| &nbsp;&nbsp;&nbsp;&nbsp;Adjusted loss (box 77) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Total loss to carry forward (box 80) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Contractor deductions taken off (box 81) | 0 |

## Payroll Summary

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Apr Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;May Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Jun Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Jul Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Aug Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Sep Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Oct Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Nov Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Dec Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Jan Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Feb Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Mar Gross Pay | 6,748 |
| &nbsp;&nbsp;&nbsp;&nbsp;Apr PAYE | 800 |
| &nbsp;&nbsp;&nbsp;&nbsp;Apr Employer NI | 577.2 |

## Quarterly Summary

| | Amount |
|---|------:|
| Sales here are the three product lines only (Profit & Loss Account rows 5 to 7), and expenses are the direct cost lines only (Materials and Other Direct Cost of Sales). |  |
| Grants, other income and every administrative expense are outside this summary and appear in the profit and loss account and on the SA103S. |  |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 Sales | 83,900 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 Sales | 83,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 Sales | 85,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 Sales | 82,900 |
| **Annual Sales** | 335,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 Expenses | 2,282.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 Expenses | 2,602.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 Expenses | 2,182.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 Expenses | 6,402.5 |
| **Annual Expenses** | 13,470 |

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
| Higher Band End | 150,000 |
| NI Class 2 Weekly Rate | 3.15 |
| NI Class 2 Small Profits Threshold | 6,725 |
| NI Class 4 Lower Rate | 0.1 |
| NI Class 4 Lower Limit | 11,908 |
| NI Class 4 Upper Rate | 0.03 |
| NI Class 4 Upper Limit | 50,270 |
| Annual Investment Allowance Rate | 1 |
| Writing Down Allowance Rate | 0.18 |
| Special Rate Writing Down Allowance Rate | 0.06 |
| Structures and Buildings Allowance Rate | 0.03 |
| Freeport and Investment Zone SBA Rate | 0.1 |
| Mileage Higher Rate Limit | 10,000 |
| Mileage Higher Rate Pence | 0.45 |
| Mileage Lower Rate Start | 10,001 |
| Mileage Lower Rate Pence | 0.25 |
| VAT Registration Threshold | 85,000 |
| VAT Standard Rate | 0.2 |

## Fixed Asset Schedule

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Cost brought forward (Schedule E57) | 61,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additions in the year (Schedule E110) | 52,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cost of the assets sold in the year (Schedule W1) | 30,000 |
| **Cost carried forward, disposals removed** | 84,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Accumulated depreciation brought forward (Schedule F1) | 19,098 |
| &nbsp;&nbsp;&nbsp;&nbsp;Depreciation charged for the year (Schedule I1) | 20,865 |
| &nbsp;&nbsp;&nbsp;&nbsp;Accumulated depreciation on the assets sold (Schedule X1) | 17,328 |
| **Accumulated depreciation carried forward, disposals removed** | 22,635 |
| **Net book value at the year end (Schedule K1)** | 61,365 |
| | |
| &nbsp;&nbsp;&nbsp;&nbsp;Sale proceeds of the assets sold, net of VAT (Schedule V1) | 12,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Net book value of the assets sold at the date of sale | 12,672 |

## VAT Returns

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Sales invoiced including VAT | 424,180 |
| &nbsp;&nbsp;&nbsp;&nbsp;VAT charged on sales | 70,280 |
| &nbsp;&nbsp;&nbsp;&nbsp;Sales net of VAT | 353,900 |
| &nbsp;&nbsp;&nbsp;&nbsp;Purchases invoiced including VAT | 135,342.25 |
| &nbsp;&nbsp;&nbsp;&nbsp;VAT reclaimed on purchases | 20,479.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Purchases net of VAT | 114,862.58 |
| **VAT due for the year** | 49,800.33 |
| **How the return periods line up with the accounting year** |  |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 covers the periods ending | 30 April 2022, 31 May 2022, 30 June 2022 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 covers the periods ending | 31 July 2022, 31 August 2022, 30 September 2022 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 covers the periods ending | 31 October 2022, 30 November 2022, 31 December 2022 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 covers the periods ending | 31 January 2023, 28 February 2023, 31 March 2023 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 covers the periods ending | 30 April 2023, 31 May 2023, 30 June 2023 |
| The returns above also cover the periods ending 30 April 2023, 31 May 2023, 30 June 2023, which fall outside the accounting year. |  |
| &nbsp;&nbsp;&nbsp;&nbsp;Output VAT on those | 1,100 |
| &nbsp;&nbsp;&nbsp;&nbsp;Input VAT on those | 180 |
| **The return forms as the package fills them in** |  |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 (period ending 30 June 2022) box 1: VAT due on sales | 16,920 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 (period ending 30 June 2022) box 4: VAT reclaimed on purchases | 5,711.83 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 (period ending 30 June 2022) box 5: net VAT due | 11,208.17 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 (period ending 30 September 2022) box 1: VAT due on sales | 16,840 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 (period ending 30 September 2022) box 4: VAT reclaimed on purchases | 3,841.83 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 (period ending 30 September 2022) box 5: net VAT due | 12,998.17 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 (period ending 31 December 2022) box 1: VAT due on sales | 19,780 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 (period ending 31 December 2022) box 4: VAT reclaimed on purchases | 8,862.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 (period ending 31 December 2022) box 5: net VAT due | 10,917.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 (period ending 31 March 2023) box 1: VAT due on sales | 16,740 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 (period ending 31 March 2023) box 4: VAT reclaimed on purchases | 2,063.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 (period ending 31 March 2023) box 5: net VAT due | 14,676.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 (period ending 30 June 2023) box 1: VAT due on sales | 1,100 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 (period ending 30 June 2023) box 4: VAT reclaimed on purchases | 180 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 (period ending 30 June 2023) box 5: net VAT due | 920 |

---

## Appendix: Cell Values

### Business Details

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C5 | Business Name | Precision Code Trading | entityInformation.organizationIdentifier |
| O50 | Value of goods and services for own use (box 24) | 640 | tax.selfEmployment.adjustments.goodsAndServicesOwnUse |
| D50 | Losses brought forward from earlier years (feeds box 74) | 0 | tax.selfEmployment.lossesBroughtForward |
| D55 | Loss used this year | 0 | gl-cor:amount (lossUsed) |
| O55 | Loss carried forward to future years (box 80) | 0 | gl-cor:amount (lossCarriedForward) |
| D59 | Overlap profit brought forward (feeds box 69) | 2400 | tax.selfEmployment.basisPeriod.overlapProfitBroughtForward |
| D64 | Overlap relief used this year (box 69) | 0 | gl-cor:amount (basisPeriod.overlapReliefUsed) |
| D69 | Overlap profit carried forward | 2400 | gl-cor:amount (basisPeriod.overlapCarriedForward) |
| O59 | Transition profit not yet treated as arising | 6000 | tax.selfEmployment.basisPeriod.transitionProfitBroughtForward |
| O64 | Transition profit treated as arising this year, before election (feeds box 73.3) | 0 | gl-cor:amount (basisPeriod.transitionArisingBeforeElection) |
| O69 | Additional transition profit elected this year (feeds box 73.3) | 1000 | tax.selfEmployment.basisPeriod.transitionProfitAccelerationAmount |
| O74 | Transition profit carried forward to next year | 5000 | gl-cor:amount (basisPeriod.transitionCarriedForward) |

### Profit & Loss Account

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B5 | Product A sales (code a) | 311600 | accounts.sales.sales-product-a |
| B6 | Product B sales (code b) | 13600 | accounts.sales.sales-product-b |
| B7 | Product C sales (code c) | 10300 | accounts.sales.sales-product-c |
| B8 | Other Income | 3700 | accounts.sales.other-income |
| B9 | **Sales Turnover** | 339200 | gl-cor:amount (salesTurnover) |
| B11 | Grants Received | 2500 | accounts.sales.investment-grants-received |
| B14 | Materials / Stock | 9450 | accounts.purchases.stock-and-materials |
| B15 | Sub-Contractors | 6666.66666666667 | accounts.purchases.subcontractors |
| B16 | Other Direct Costs | 4020 | accounts.purchases.other-direct-costs |
| B17 | Cost of Sales | 20136.6666666667 | gl-cor:amount (costOfSales) |
| B19 | **Gross Profit** | 321563.333333333 | gl-cor:amount (grossProfit) |
| B21 | Wages & Salaries | 93702.4 | accounts.purchases.wages-and-salaries |
| B22 | Premises Rent Rates Power | 13200 | accounts.purchases.premises-costs |
| B23 | Repairs & Maintenance | 950 | accounts.purchases.repairs-and-maintenance |
| B24 | General Admin | 3035 | accounts.purchases.general-admin |
| B25 | Motor Expenses | 6434.25 | accounts.purchases.motor-expenses |
| B26 | Travel & Subsistence | 1550 | accounts.purchases.travel-and-hotels |
| B27 | Advertising | 4091.66666666667 | accounts.purchases.advertising |
| B28 | Legal & Professional | 7550 | accounts.purchases.legal-and-professional |
| B29 | Bad Debts | 300 | accounts.sales.bad-debts-written-off |
| B30 | Bank Interest Paid | 0 | accounts.purchases.interest-payable |
| B31 | HP Interest, Lease, Bank Charges | 3900 |  |
| B32 | Other Expenses | 3615 | accounts.purchases (other) |
| B33 | Loss (Profit) on Disposal of Assets | 172 | gl-cor:amount (lossOnDisposal) |
| B34 | Depreciation | 20865 | gl-cor:amount (depreciation) |
| B35 | Total Admin Expenses | 159365.316666667 | gl-cor:amount (totalAdmin) |
| B37 | **Operating Profit** | 162198.016666666 | gl-cor:amount (operatingProfit) |
| B39 | **Profit Before Tax** | 162198.016666666 | gl-cor:amount (profitBeforeTax) |
| C5 |  | 25333.3333333333 |  |
| D5 |  | 25633.3333333333 |  |
| E5 |  | 26533.3333333333 |  |
| F5 |  | 25633.3333333333 |  |
| G5 |  | 27133.3333333333 |  |
| H5 |  | 25033.3333333333 |  |
| I5 |  | 27133.3333333333 |  |
| J5 |  | 25633.3333333333 |  |
| K5 |  | 26533.3333333333 |  |
| L5 |  | 25633.3333333333 |  |
| M5 |  | 26333.3333333333 |  |
| N5 |  | 25033.3333333333 |  |
| C6 |  | 1800 |  |
| D6 |  | 800 |  |
| E6 |  | 800 |  |
| F6 |  | 1800 |  |
| G6 |  | 800 |  |
| H6 |  | 800 |  |
| I6 |  | 1800 |  |
| J6 |  | 800 |  |
| K6 |  | 800 |  |
| L6 |  | 1800 |  |
| M6 |  | 800 |  |
| N6 |  | 800 |  |
| C7 |  | 0 |  |
| D7 |  | 1000 |  |
| E7 |  | 2000 |  |
| F7 |  | 0 |  |
| G7 |  | 0 |  |
| H7 |  | 1800 |  |
| I7 |  | 0 |  |
| J7 |  | 3000 |  |
| K7 |  | 0 |  |
| L7 |  | 1000 |  |
| M7 |  | 1500 |  |
| N7 |  | 0 |  |
| C8 |  | 700 |  |
| D8 |  | 0 |  |
| E8 |  | 0 |  |
| F8 |  | 700 |  |
| G8 |  | 0 |  |
| H8 |  | 500 |  |
| I8 |  | 700 |  |
| J8 |  | 0 |  |
| K8 |  | 0 |  |
| L8 |  | 1100 |  |
| M8 |  | 0 |  |
| N8 |  | 0 |  |
| C11 |  | 0 |  |
| D11 |  | 0 |  |
| E11 |  | 0 |  |
| F11 |  | 0 |  |
| G11 |  | 2500 |  |
| H11 |  | 0 |  |
| I11 |  | 0 |  |
| J11 |  | 0 |  |
| K11 |  | 0 |  |
| L11 |  | 0 |  |
| M11 |  | 0 |  |
| N11 |  | 0 |  |
| C29 |  | 0 |  |
| D29 |  | 0 |  |
| E29 |  | 0 |  |
| F29 |  | 0 |  |
| G29 |  | 0 |  |
| H29 |  | 0 |  |
| I29 |  | 0 |  |
| J29 |  | 0 |  |
| K29 |  | 0 |  |
| L29 |  | 0 |  |
| M29 |  | 0 |  |
| N29 |  | 300 |  |
| C15 |  | 0 |  |
| D15 |  | 0 |  |
| E15 |  | 4166.66666666667 |  |
| F15 |  | 0 |  |
| G15 |  | 0 |  |
| H15 |  | 0 |  |
| I15 |  | 0 |  |
| J15 |  | 2500 |  |
| K15 |  | 0 |  |
| L15 |  | 0 |  |
| M15 |  | 0 |  |
| N15 |  | 0 |  |
| C16 |  | 237.5 |  |
| D16 |  | 407.5 |  |
| E16 |  | 237.5 |  |
| F16 |  | 607.5 |  |
| G16 |  | 237.5 |  |
| H16 |  | 507.5 |  |
| I16 |  | 237.5 |  |
| J16 |  | 207.5 |  |
| K16 |  | 237.5 |  |
| L16 |  | 357.5 |  |
| M16 |  | 537.5 |  |
| N16 |  | 207.5 |  |
| C22 |  | 1000 |  |
| D22 |  | 1000 |  |
| E22 |  | 1300 |  |
| F22 |  | 1000 |  |
| G22 |  | 1000 |  |
| H22 |  | 1250 |  |
| I22 |  | 1000 |  |
| J22 |  | 1000 |  |
| K22 |  | 1350 |  |
| L22 |  | 1000 |  |
| M22 |  | 1000 |  |
| N22 |  | 1300 |  |
| C23 |  | 100 |  |
| D23 |  | 0 |  |
| E23 |  | 0 |  |
| F23 |  | 150 |  |
| G23 |  | 200 |  |
| H23 |  | 0 |  |
| I23 |  | 80 |  |
| J23 |  | 0 |  |
| K23 |  | 0 |  |
| L23 |  | 120 |  |
| M23 |  | 300 |  |
| N23 |  | 0 |  |
| C24 |  | 262.5 |  |
| D24 |  | 277.5 |  |
| E24 |  | 192.5 |  |
| F24 |  | 382.5 |  |
| G24 |  | 112.5 |  |
| H24 |  | 202.5 |  |
| I24 |  | 262.5 |  |
| J24 |  | 337.5 |  |
| K24 |  | 212.5 |  |
| L24 |  | 427.5 |  |
| M24 |  | 112.5 |  |
| N24 |  | 252.5 |  |
| C25 |  | 508.25 |  |
| D25 |  | 564 |  |
| E25 |  | 560 |  |
| F25 |  | 490.25 |  |
| G25 |  | 508.25 |  |
| H25 |  | 602 |  |
| I25 |  | 512.75 |  |
| J25 |  | 551 |  |
| K25 |  | 519.5 |  |
| L25 |  | 538.25 |  |
| M25 |  | 501.5 |  |
| N25 |  | 578.5 |  |
| C26 |  | 76.6666666666667 |  |
| D26 |  | 126.666666666667 |  |
| E26 |  | 226.666666666667 |  |
| F26 |  | 76.6666666666667 |  |
| G26 |  | 116.666666666667 |  |
| H26 |  | 76.6666666666667 |  |
| I26 |  | 176.666666666667 |  |
| J26 |  | 136.666666666667 |  |
| K26 |  | 76.6666666666667 |  |
| L26 |  | 76.6666666666667 |  |
| M26 |  | 306.666666666667 |  |
| N26 |  | 76.6666666666667 |  |
| C27 |  | 0 |  |
| D27 |  | 500 |  |
| E27 |  | 0 |  |
| F27 |  | 400 |  |
| G27 |  | 291.666666666667 |  |
| H27 |  | 0 |  |
| I27 |  | 2500 |  |
| J27 |  | 0 |  |
| K27 |  | 0 |  |
| L27 |  | 400 |  |
| M27 |  | 0 |  |
| N27 |  | 0 |  |
| C28 |  | 250 |  |
| D28 |  | 250 |  |
| E28 |  | 500 |  |
| F28 |  | 3250 |  |
| G28 |  | 250 |  |
| H28 |  | 1258 |  |
| I28 |  | 250 |  |
| J28 |  | 250 |  |
| K28 |  | 417 |  |
| L28 |  | 250 |  |
| M28 |  | 250 |  |
| N28 |  | 375 |  |
| C32 |  | 1570.83333333333 |  |
| D32 |  | 95.8333333333333 |  |
| E32 |  | 120.833333333333 |  |
| F32 |  | 95.8333333333333 |  |
| G32 |  | 135.833333333333 |  |
| H32 |  | 95.8333333333333 |  |
| I32 |  | 485.833333333333 |  |
| J32 |  | 95.8333333333333 |  |
| K32 |  | 615.833333333333 |  |
| L32 |  | 95.8333333333333 |  |
| M32 |  | 110.833333333333 |  |
| N32 |  | 95.8333333333333 |  |
| B49 |  | 291.666666666667 |  |
| C49 |  | 0 |  |
| D49 |  | 0 |  |
| E49 |  | 0 |  |
| F49 |  | 0 |  |
| G49 |  | 291.666666666667 |  |
| H49 |  | 0 |  |
| I49 |  | 0 |  |
| J49 |  | 0 |  |
| K49 |  | 0 |  |
| L49 |  | 0 |  |
| M49 |  | 0 |  |
| N49 |  | 0 |  |
| C33 |  | 14.3333333333333 |  |
| D33 |  | 14.3333333333333 |  |
| E33 |  | 14.3333333333333 |  |
| F33 |  | 14.3333333333333 |  |
| G33 |  | 14.3333333333333 |  |
| H33 |  | 14.3333333333333 |  |
| I33 |  | 14.3333333333333 |  |
| J33 |  | 14.3333333333333 |  |
| K33 |  | 14.3333333333333 |  |
| L33 |  | 14.3333333333333 |  |
| M33 |  | 14.3333333333333 |  |
| N33 |  | 14.3333333333333 |  |
| C34 |  | 1738.75 |  |
| D34 |  | 1738.75 |  |
| E34 |  | 1738.75 |  |
| F34 |  | 1738.75 |  |
| G34 |  | 1738.75 |  |
| H34 |  | 1738.75 |  |
| I34 |  | 1738.75 |  |
| J34 |  | 1738.75 |  |
| K34 |  | 1738.75 |  |
| L34 |  | 1738.75 |  |
| M34 |  | 1738.75 |  |
| N34 |  | 1738.75 |  |
| C9 |  | 27833.3333333333 |  |
| D9 |  | 27433.3333333333 |  |
| E9 |  | 29333.3333333333 |  |
| F9 |  | 28133.3333333333 |  |
| G9 |  | 27933.3333333333 |  |
| H9 |  | 28133.3333333333 |  |
| I9 |  | 29633.3333333333 |  |
| J9 |  | 29433.3333333333 |  |
| K9 |  | 27333.3333333333 |  |
| L9 |  | 29533.3333333333 |  |
| M9 |  | 28633.3333333333 |  |
| N9 |  | 25833.3333333333 |  |
| B38 |  | 0 |  |
| C38 |  | 0 |  |
| D38 |  | 0 |  |
| E38 |  | 0 |  |
| F38 |  | 0 |  |
| G38 |  | 0 |  |
| H38 |  | 0 |  |
| I38 |  | 0 |  |
| J38 |  | 0 |  |
| K38 |  | 0 |  |
| L38 |  | 0 |  |
| M38 |  | 0 |  |
| N38 |  | 0 |  |
| C14 |  | 500 |  |
| D14 |  | 600 |  |
| E14 |  | 300 |  |
| F14 |  | 600 |  |
| G14 |  | 450 |  |
| H14 |  | 200 |  |
| I14 |  | 400 |  |
| J14 |  | 700 |  |
| K14 |  | 400 |  |
| L14 |  | 500 |  |
| M14 |  | 550 |  |
| N14 |  | 4250 |  |
| C21 |  | 7325.2 |  |
| D21 |  | 7325.2 |  |
| E21 |  | 7325.2 |  |
| F21 |  | 7325.2 |  |
| G21 |  | 8125.2 |  |
| H21 |  | 7325.2 |  |
| I21 |  | 7325.2 |  |
| J21 |  | 7325.2 |  |
| K21 |  | 12325.2 |  |
| L21 |  | 7325.2 |  |
| M21 |  | 7325.2 |  |
| N21 |  | 7325.2 |  |
| C30 |  | 0 |  |
| D30 |  | 0 |  |
| E30 |  | 0 |  |
| F30 |  | 0 |  |
| G30 |  | 0 |  |
| H30 |  | 0 |  |
| I30 |  | 0 |  |
| J30 |  | 0 |  |
| K30 |  | 0 |  |
| L30 |  | 0 |  |
| M30 |  | 0 |  |
| N30 |  | 0 |  |
| C31 |  | 0 |  |
| D31 |  | 25 |  |
| E31 |  | 2250 |  |
| F31 |  | 0 |  |
| G31 |  | 0 |  |
| H31 |  | 1308 |  |
| I31 |  | 0 |  |
| J31 |  | 25 |  |
| K31 |  | 167 |  |
| L31 |  | 0 |  |
| M31 |  | 0 |  |
| N31 |  | 125 |  |

### Income Tax

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E5 | Profit from Self Employment | 122131.31763242 | gl-cor:amount (profitSE) |
| E6 | Less: Personal Allowance | 1504.34118379016 | tax.incomeTax.personalAllowance |
| E7 | Taxable Income | 120626.97644863 | gl-cor:amount (taxableIncome) |
| E8 | Tax at Basic Rate (20%) | 7540 | tax.incomeTax.basicRate |
| C9 | Basic band ceiling the sheet applies | 37700 | tax.incomeTax.basicBandEnd (applied) |
| E9 | Tax at Higher Rate (40%) | 33170.7905794518 | tax.incomeTax.higherRate |
| C10 | Additional rate threshold the sheet applies | 150000 | tax.incomeTax.higherBandEnd (applied) |
| D10 | Additional rate the sheet applies | 0.45 | tax.incomeTax.additionalRate (applied) |
| E10 | Tax at Additional Rate (45%) | 0 | tax.incomeTax.additionalRate |
| E11 | **Total Income Tax** | 40710.7905794518 | tax.incomeTax (total) |
| E12 | Less: CIS Deducted | 0 | diya-gl:cisDeduction (total) |
| E14 | Income Tax on transition profit (box 73.3), top-sliced | 400 | gl-cor:amount (transitionProfitTax) |
| E15 | NI Class 4 (lower band) | 3732.6226 | tax.nationalInsurance.class4MainRate |
| E16 | NI Class 4 (upper band) | 1989.11397136506 | tax.nationalInsurance.class4UpperRate |
| E18 | **Total Tax + NI** | 46832.5271508169 | gl-cor:taxAmount (totalTaxNI) |

### Profit Forecast

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C21 | Months of actual trade | 12 | gl-cor:amount (forecast.monthsTraded) |
| C22 | Forecast Sales Turnover | 339200 | gl-cor:amount (forecast.turnover) |
| C24 | Forecast Investment Grants | 2500 | gl-cor:amount (forecast.grants) |
| C26 | Forecast Cost of Sales | 20136.6666666667 | gl-cor:amount (forecast.costOfSales) |
| C30 | Forecast General Expenses | 159365.316666667 | gl-cor:amount (forecast.expenses) |
| C33 | Forecast Interest Received | 0 | gl-cor:amount (forecast.interest) |
| C34 | **Forecast Profit before Tax** | 162198.016666666 | gl-cor:amount (forecast.profit) |
| C37 | Add Depreciation | 21037 | gl-cor:amount (depreciation) |
| C38 | Less Capital Allowances | 65548 | tax.capitalAllowances (schedule) |
| C39 | Profit before Tax | 117687.016666666 | gl-cor:amount (forecast.taxableProfit) |
| C40 | Personal Allowance | 3726.49166666687 | tax.incomeTax.personalAllowance |
| C41 | Profit after Allowance | 113960.524999999 | gl-cor:amount (forecast.taxableIncome) |
| C42 | Tax at standard rate | 7540 | tax.incomeTax.basicRate |
| C43 | Tax at higher rate | 30504.2099999998 | tax.incomeTax.higherRate |
| C44 | Tax at additional rate | 0 | tax.incomeTax.additionalRate |
| C45 | National Insurance | 5573.10715499999 | tax.nationalInsurance.class4 |
| C46 | **Forecast Tax & NI Liability** | 43617.3171549998 | gl-cor:taxAmount (forecast.totalTaxNI) |

### SE Short

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C8 | Business name | Precision Code Trading | entityInformation.organizationIdentifier |
| S17 | Accounting date | 44657 | documentInfo.periodCoveredEnd |
| D38 | Turnover | 339200 | gl-cor:amount (sa103s.turnover) |
| O38 | Other business income | 0 | gl-cor:amount (sa103s.otherIncome) |
| D46 | Cost of sales | 19667.2666666667 | gl-cor:amount (sa103s.costOfSales) |
| D51 | Car, van and travel | 5988.1875 | gl-cor:amount (sa103s.travel) |
| D55 | Employee costs | 89954.304 | gl-cor:amount (sa103s.employeeCosts) |
| D60 | Premises costs | 12540 | gl-cor:amount (sa103s.premises) |
| D64 | Repairs and renewals | 893 | gl-cor:amount (sa103s.repairs) |
| O46 | Accountancy, legal and professional | 6644 | gl-cor:amount (sa103s.legal) |
| O51 | Interest and bank charges | 3510 | gl-cor:amount (sa103s.interest) |
| O55 | Phone, stationery and office costs | 2822.55 | gl-cor:amount (sa103s.office) |
| O60 | Other business expenses | 7056.71666666666 | gl-cor:amount (sa103s.otherExpenses) |
| O64 | **Total expenses** | 149076.024833333 | gl-cor:amount (sa103s.totalExpenses) |
| D71 | **Net profit/loss** | 190123.975166666 | gl-cor:amount (sa103s.netProfit) |
| O71 | Net loss (box 22) | 0 | gl-cor:amount (sa103s.netLoss) |
| D80 | Capital allowances | 52500 | tax.capitalAllowances (sa103s) |
| D85 | AIA / WDA claimed | 0 | tax.capitalAllowances.aia (sa103s) |
| O80 | Other capital allowances (box 25) | 13048 | tax.capitalAllowances.wda (sa103s) |
| O85 | Balancing charges (box 26) | 0 | tax.capitalAllowances.balancingCharge (sa103s) |
| D94 | Other tax adjustments | 640 | gl-cor:amount (sa103s.otherAdjust) |
| D99 | **Net business profit (box 28)** | 125215.975166666 | gl-cor:amount (sa103s.taxableProfit) |
| O94 | Loss brought forward (box 29) | 0 | gl-cor:amount (sa103s.lossBroughtForward) |
| O99 | Grants as other business income (box 30) | 2500 | gl-cor:amount (sa103s.otherBusinessIncome) |
| A33 | Turnover note | SELF-EMPLOYMENT FULL RETURN REQUIRED AS TURNOVER EXCEEDS £85000 VAT threshold | gl-cor:detailComment (sa103s.notes) |
| D106 | **Net profit for tax calc (box 31)** | 127715.975166666 | gl-cor:amount (sa103s.profitForTax) |
| O106 | Net loss for tax calc | 0 | gl-cor:amount (sa103s.lossForTax) |
| D124 | Total loss to carry forward (box 35) | 0 | gl-cor:amount (sa103s.lossCarriedForward) |
| O124 | Deductions by contractors (box 38) | 0 | diya-gl:cisDeduction (sa103s) |

### SE Full

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| D55 | Turnover (box 15) | 339200 | gl-cor:amount (sa103f.turnover) |
| O55 | Other business income (box 16) | 0 | gl-cor:amount (sa103f.otherIncome) |
| D66 | Goods bought for resale (box 17) | 13470 | gl-cor:amount (sa103f.costOfGoods) |
| D70 | Subcontractor payments (box 18) | 6666.66666666667 | gl-cor:amount (sa103f.subcontractors) |
| D74 | Wages, salaries and staff costs (box 19) | 93702.4 | gl-cor:amount (sa103f.staffCosts) |
| D78 | Car, van and travel expenses (box 20) | 7984.25 | gl-cor:amount (sa103f.travel) |
| D82 | Rent, rates, power and insurance (box 21) | 13200 | gl-cor:amount (sa103f.premises) |
| D86 | Repairs and maintenance (box 22) | 950 | gl-cor:amount (sa103f.repairs) |
| D90 | Phone, stationery and office costs (box 23) | 3035 | gl-cor:amount (sa103f.office) |
| D94 | Advertising and entertainment (box 24) | 4091.66666666667 | gl-cor:amount (sa103f.advertising) |
| D98 | Interest on bank and other loans (box 25) | 0 | gl-cor:amount (sa103f.interest) |
| D102 | Bank, credit card and finance charges (box 26) | 3900 | gl-cor:amount (sa103f.bankCharges) |
| D106 | Irrecoverable debts written off (box 27) | 300 | gl-cor:amount (sa103f.badDebts) |
| D110 | Accountancy, legal and professional fees (box 28) | 7550 | gl-cor:amount (sa103f.legal) |
| D114 | Depreciation and loss on sale of assets (box 29) | 21037 | gl-cor:amount (sa103f.depreciation) |
| D118 | Other business expenses (box 30) | 3615 | gl-cor:amount (sa103f.otherExpenses) |
| D122 | **Total expenses (box 31)** | 179501.983333333 | gl-cor:amount (sa103f.totalExpenses) |
| O114 | Disallowable depreciation (box 44) | 20865 | gl-cor:amount (sa103f.disallowableDepreciation) |
| O122 | **Total disallowable expenses (box 46)** | 30425.9585 | gl-cor:amount (sa103f.totalDisallowable) |
| D129 | **Net profit (box 47)** | 159698.016666666 | gl-cor:amount (sa103f.netProfit) |
| O129 | Net loss (box 48) | 0 | gl-cor:amount (sa103f.netLoss) |
| D139 | Annual investment allowance (box 49) | 52500 | tax.capitalAllowances.aia (sa103f) |
| D144 | Capital allowances at 18% (box 50) | 5328 | tax.capitalAllowances.wda (sa103f) |
| D147 | Capital allowances at 6% (box 51) | 540 | tax.capitalAllowances.specialRateWDA (sa103f) |
| D152 | Zero-emission car allowance (box 52.1) | 2500 | tax.selfEmployment.allowances.zeroEmissionsCarAllowance |
| D156 | Structures and Buildings Allowance (box 53) | 1800 | tax.capitalAllowances.structuresAndBuildingsAllowance (sa103f) |
| D160 | Freeport and Investment Zones Structures and Buildings Allowance (box 53.1) | 1024.65753424658 | tax.capitalAllowances.structuresAndBuildingsAllowanceEnhanced (sa103f) |
| O144 | 100% and other enhanced capital allowances (box 55) | 0 | tax.capitalAllowances.enhanced (sa103f) |
| O149 | Allowances on sale or cessation (box 56) | 7180 | tax.capitalAllowances.balancingAllowance (sa103f) |
| O154 | **Total capital allowances (box 57)** | 70872.6575342466 | tax.capitalAllowances (sa103f) |
| O160 | Balancing charge (box 59) | 0 | tax.capitalAllowances.balancingCharge (sa103f) |
| D169 | Goods and services for own use (box 60) | 640 | gl-cor:amount (sa103f.ownUse) |
| D174 | **Total additions to net profit (box 61)** | 31065.9585 | gl-cor:amount (sa103f.totalAdditions) |
| D179 | Income included but not taxable as business profits (box 62) | 350 | tax.selfEmployment.adjustments.includedNonTaxableProfits |
| O169 | **Total deductions from net profit (box 63)** | 71222.6575342466 | gl-cor:amount (sa103f.totalDeductions) |
| O174 | **Net business profit for tax purposes (box 64)** | 119541.31763242 | gl-cor:amount (sa103f.taxableProfit) |
| O179 | Net business loss for tax purposes (box 65) | 0 | gl-cor:amount (sa103f.taxableLoss) |
| D197 | Adjustment where accounting period was not 12 months long (box 68) | 0 | gl-cor:amount (sa103f.basisAdjustment) |
| D210 | Adjustment for change of accounting practice (box 71) | 90 | tax.selfEmployment.adjustments.accountingAdjustment |
| O194 | **Adjusted profit (box 73)** | 119631.31763242 | gl-cor:amount (sa103f.adjustedProfit) |
| D201 | Spread of the transition profit treated as arising this year (box 73.3) | 1000 | gl-cor:amount (sa103f.transitionProfitSpread) |
| O199 | Loss brought forward set against this year (box 74) | 0 | gl-cor:amount (sa103f.lossBroughtForward) |
| O204 | Other business income not in boxes 15, 16 or 60 (box 75) | 2500 | gl-cor:amount (sa103f.otherBusinessIncome) |
| O210 | **Total taxable profits from this business (box 76)** | 122131.31763242 | gl-cor:amount (sa103f.profitForTax) |
| D219 | Adjusted loss (box 77) | 0 | gl-cor:amount (sa103f.adjustedLoss) |
| O224 | Total loss to carry forward (box 80) | 0 | gl-cor:amount (sa103f.lossCarriedForward) |
| D231 | Contractor deductions taken off (box 81) | 0 | diya-gl:cisDeduction (sa103f) |
| G1 |  | COPY DETAILS TO HMRC FORM          Submit HMRC RETURN ONLINE                   by 31st January 2024 |  |
| Q2 |  | 44657 |  |
| V2 |  | 45021 |  |
| G141 |  | 0.18 |  |
| J280 |  | 11908 |  |
| O66 |  | 269.4 |  |
| O70 |  | 200 |  |
| O74 |  | 3748.096 |  |
| O78 |  | 1996.0625 |  |
| O82 |  | 660 |  |
| O86 |  | 57 |  |
| O90 |  | 212.45 |  |
| O94 |  | 619.000000000001 |  |
| O98 |  | 0 |  |
| O102 |  | 390 |  |
| O106 |  | 33 |  |
| O110 |  | 906 |  |
| O118 |  | 469.949999999999 |  |

### Wagesinterface

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C4 | Apr Gross Pay | 6748 | diya-gl:grossPay (apr) |
| C5 | May Gross Pay | 6748 | diya-gl:grossPay (may) |
| C6 | Jun Gross Pay | 6748 | diya-gl:grossPay (jun) |
| C7 | Jul Gross Pay | 6748 | diya-gl:grossPay (jul) |
| C8 | Aug Gross Pay | 6748 | diya-gl:grossPay (aug) |
| C9 | Sep Gross Pay | 6748 | diya-gl:grossPay (sep) |
| C10 | Oct Gross Pay | 6748 | diya-gl:grossPay (oct) |
| C11 | Nov Gross Pay | 6748 | diya-gl:grossPay (nov) |
| C12 | Dec Gross Pay | 6748 | diya-gl:grossPay (dec) |
| C13 | Jan Gross Pay | 6748 | diya-gl:grossPay (jan) |
| C14 | Feb Gross Pay | 6748 | diya-gl:grossPay (feb) |
| C15 | Mar Gross Pay | 6748 | diya-gl:grossPay (mar) |
| D4 | Apr PAYE | 800 | diya-gl:incomeTax (apr) |
| H4 | Apr Employer NI | 577.2 | diya-gl:employerNI (apr) |
| E4 |  | 296 |  |
| J4 |  | 0 |  |
| D5 |  | 800 |  |
| E5 |  | 296 |  |
| H5 |  | 577.2 |  |
| J5 |  | 0 |  |
| D6 |  | 800 |  |
| E6 |  | 296 |  |
| H6 |  | 577.2 |  |
| J6 |  | 0 |  |
| D7 |  | 800 |  |
| E7 |  | 296 |  |
| H7 |  | 577.2 |  |
| J7 |  | 0 |  |
| D8 |  | 800 |  |
| E8 |  | 296 |  |
| H8 |  | 577.2 |  |
| J8 |  | 0 |  |
| D9 |  | 800 |  |
| E9 |  | 296 |  |
| H9 |  | 577.2 |  |
| J9 |  | 0 |  |
| D10 |  | 800 |  |
| E10 |  | 296 |  |
| H10 |  | 577.2 |  |
| J10 |  | 0 |  |
| D11 |  | 800 |  |
| E11 |  | 296 |  |
| H11 |  | 577.2 |  |
| J11 |  | 0 |  |
| D12 |  | 800 |  |
| E12 |  | 296 |  |
| H12 |  | 577.2 |  |
| J12 |  | 0 |  |
| D13 |  | 800 |  |
| E13 |  | 296 |  |
| H13 |  | 577.2 |  |
| J13 |  | 0 |  |
| D14 |  | 800 |  |
| E14 |  | 296 |  |
| H14 |  | 577.2 |  |
| J14 |  | 0 |  |
| D15 |  | 800 |  |
| E15 |  | 296 |  |
| H15 |  | 577.2 |  |
| J15 |  | 0 |  |

### VitalTax

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C5 | Q1 Sales | 83899.9999999999 | gl-cor:amount (vitalTax.q1Sales) |
| D5 | Q2 Sales | 82999.9999999999 | gl-cor:amount (vitalTax.q2Sales) |
| E5 | Q3 Sales | 85699.9999999999 | gl-cor:amount (vitalTax.q3Sales) |
| F5 | Q4 Sales | 82899.9999999999 | gl-cor:amount (vitalTax.q4Sales) |
| G5 | **Annual Sales** | 335500 | gl-cor:amount (vitalTax.annualSales) |
| C7 | Q1 Expenses | 2282.5 | gl-cor:amount (vitalTax.q1Exp) |
| D7 | Q2 Expenses | 2602.5 | gl-cor:amount (vitalTax.q2Exp) |
| E7 | Q3 Expenses | 2182.5 | gl-cor:amount (vitalTax.q3Exp) |
| F7 | Q4 Expenses | 6402.5 | gl-cor:amount (vitalTax.q4Exp) |
| G7 | **Annual Expenses** | 13470 | gl-cor:amount (vitalTax.annualExp) |
| I36 |  | 0.02 |  |
| I37 |  | 0.03 |  |
| I38 |  | 0.04 |  |
| I39 |  | 0.25 |  |
| I40 |  | 0.05 |  |
| I41 |  | 0.06 |  |
| I42 |  | 0.07 |  |
| I43 |  | 0.08 |  |
| I45 |  | 0.09 |  |
| I46 |  | 0.1 |  |
| I47 |  | 0.11 |  |
| I48 |  | 0.12 |  |
| I50 |  | 0.13 |  |

### Admin

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| N4 | Personal Allowance | 12570 | tax.incomeTax.personalAllowance |
| N5 | Personal Allowance Taper Threshold | 100000 | tax.incomeTax.personalAllowanceTaperThreshold |
| N6 | Basic Rate | 0.2 | tax.incomeTax.basicRate |
| N7 | Higher Rate | 0.4 | tax.incomeTax.higherRate |
| N8 | Additional Rate | 0.45 | tax.incomeTax.additionalRate |
| M11 | Basic Band End | 37700 | tax.incomeTax.basicRateLimit |
| N12 | Higher Band Start | 37701 |  |
| N13 | Higher Band End | 150000 | tax.incomeTax.additionalRateThreshold |
| L16 | NI Class 2 Weekly Rate | 3.15 | tax.nationalInsurance.class2WeeklyRate |
| N16 | NI Class 2 Small Profits Threshold | 6725 | tax.nationalInsurance.class2SmallProfitsThreshold |
| L20 | NI Class 4 Lower Rate | 0.0973 | tax.nationalInsurance.class4MainRate |
| N20 | NI Class 4 Lower Limit | 11908 | tax.nationalInsurance.class4LowerProfits |
| L23 | NI Class 4 Upper Rate | 0.0273 | tax.nationalInsurance.class4UpperRate |
| N23 | NI Class 4 Upper Limit | 50270 | tax.nationalInsurance.class4UpperProfits |
| G4 | Annual Investment Allowance Rate | 1 |  |
| G5 | Writing Down Allowance Rate | 0.18 | tax.capitalAllowances.mainRateWDA |
| G6 | Special Rate Writing Down Allowance Rate | 0.06 | tax.capitalAllowances.specialRateWDA |
| G9 | Structures and Buildings Allowance Rate | 0.03 | tax.capitalAllowances.structuresAndBuildingsAllowance |
| G10 | Freeport and Investment Zone SBA Rate | 0.1 | tax.capitalAllowances.structuresAndBuildingsAllowanceEnhanced |
| F21 | Mileage Higher Rate Limit | 10000 |  |
| G21 | Mileage Higher Rate Pence | 0.45 | tax.mileage.carFirst10000 |
| F22 | Mileage Lower Rate Start | 10001 |  |
| G22 | Mileage Lower Rate Pence | 0.25 | tax.mileage.carOver10000 |
| F26 | VAT Registration Threshold | 85000 | tax.vat.registrationThreshold |
| F27 | VAT Standard Rate | 0.2 | tax.vat.standardRate |
| B4 |  | 44657 |  |
| B17 |  | 45021 |  |
| B21 |  | 45322 |  |

### StockControl

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| AB6 |  | 10000 |  |
| AB30 |  | 6000 |  |

### Bank.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 183505.63 |  |
| A2 |  | 181215.43 |  |

### Cash.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 492 |  |
| A2 |  | 480 |  |

### Sales.xlsx!OpeningDebtors

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 11160 |  |

### Sales.xlsx!ClosingDebtors

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 7540 |  |

### Sales.xlsx!Apr

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5566.66666666667 |  |
| I1 |  | 27833.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!May

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5486.66666666667 |  |
| I1 |  | 27433.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Jun

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5866.66666666667 |  |
| I1 |  | 29333.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Jul

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5626.66666666667 |  |
| I1 |  | 28133.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Aug

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5586.66666666667 |  |
| I1 |  | 30433.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Sep

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5626.66666666667 |  |
| I1 |  | 28133.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Oct

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 8426.66666666667 |  |
| I1 |  | 42133.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5886.66666666667 |  |
| I1 |  | 29433.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Dec

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5466.66666666667 |  |
| I1 |  | 27333.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Jan

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5906.66666666667 |  |
| I1 |  | 29533.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Feb

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5726.66666666667 |  |
| I1 |  | 28633.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Sales.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H1 |  | 5106.66666666667 |  |
| I1 |  | 25533.3333333333 |  |
| H2 |  | 20 |  |
| W1 |  | 0 |  |
| X1 |  | 0 |  |

### Purchases.xlsx!OpeningCreditors

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 2220 |  |

### Purchases.xlsx!ClosingCreditors

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 1710 |  |

### Purchases.xlsx!Apr

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 38.25 |  |
| C2 |  | 85 |  |
| G2 |  | 38.25 |  |
| H1 |  | 605.5 |  |
| I1 |  | 4505.75 |  |
| J1 |  | 3027.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!May

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 92.25 |  |
| C2 |  | 205 |  |
| G2 |  | 54 |  |
| H1 |  | 1053.5 |  |
| I1 |  | 5321.5 |  |
| J1 |  | 5267.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Jun

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 182.25 |  |
| C2 |  | 405 |  |
| G2 |  | 90 |  |
| H1 |  | 4052.83333333333 |  |
| I1 |  | 20604.1666666667 |  |
| J1 |  | 20264.1666666667 |  |
| H2 |  | 20 |  |
| AD1 |  | 1000 |  |

### Purchases.xlsx!Jul

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 202.5 |  |
| C2 |  | 450 |  |
| G2 |  | 20.25 |  |
| H1 |  | 1006.5 |  |
| I1 |  | 8052.75 |  |
| J1 |  | 5032.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Aug

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 240.75 |  |
| C2 |  | 535 |  |
| G2 |  | 38.25 |  |
| H1 |  | 652.833333333333 |  |
| I1 |  | 4102.41666666667 |  |
| J1 |  | 3264.16666666667 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Sep

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 312.75 |  |
| C2 |  | 695 |  |
| G2 |  | 72 |  |
| H1 |  | 2182.5 |  |
| I1 |  | 11192.5 |  |
| J1 |  | 10912.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Oct

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 355.5 |  |
| C2 |  | 790 |  |
| G2 |  | 42.75 |  |
| H1 |  | 7100.5 |  |
| I1 |  | 35905.25 |  |
| J1 |  | 35502.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 436.5 |  |
| C2 |  | 970 |  |
| G2 |  | 81 |  |
| H1 |  | 1139.5 |  |
| I1 |  | 5778.5 |  |
| J1 |  | 5697.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 600 |  |

### Purchases.xlsx!Dec

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 486 |  |
| C2 |  | 1080 |  |
| G2 |  | 49.5 |  |
| H1 |  | 622.5 |  |
| I1 |  | 8829 |  |
| J1 |  | 3112.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Jan

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 524.25 |  |
| C2 |  | 1165 |  |
| G2 |  | 38.25 |  |
| H1 |  | 745.5 |  |
| I1 |  | 3765.75 |  |
| J1 |  | 3727.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Feb

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 555.75 |  |
| C2 |  | 1235 |  |
| G2 |  | 31.5 |  |
| H1 |  | 727.5 |  |
| I1 |  | 3669 |  |
| J1 |  | 3637.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Purchases.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 0 |  |
| A2 |  | 614.25 |  |
| C2 |  | 1365 |  |
| G2 |  | 58.5 |  |
| H1 |  | 590.5 |  |
| I1 |  | 3136 |  |
| J1 |  | 2952.5 |  |
| H2 |  | 20 |  |
| AD1 |  | 0 |  |

### Vat.xlsx!VATQtr1

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 44742 |  |
| G7 |  | 44780 |  |
| G9 |  | 16920 |  |
| G11 |  | 0 |  |
| G13 |  | 16920 |  |
| G15 |  | 5711.83333333333 |  |
| G17 |  | 11208.1666666667 |  |
| G21 |  | 84599.9999999999 |  |
| G23 |  | 30431.4166666667 |  |

### Vat.xlsx!VATQtr2

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 44834 |  |
| G7 |  | 44872 |  |
| G9 |  | 16840 |  |
| G11 |  | 0 |  |
| G13 |  | 16840 |  |
| G15 |  | 3841.83333333333 |  |
| G17 |  | 12998.1666666667 |  |
| G21 |  | 86699.9999999999 |  |
| G23 |  | 23347.6666666667 |  |

### Vat.xlsx!VATQtr3

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 44926 |  |
| G7 |  | 44964 |  |
| G9 |  | 19780 |  |
| G11 |  | 0 |  |
| G13 |  | 19780 |  |
| G15 |  | 8862.5 |  |
| G17 |  | 10917.5 |  |
| G21 |  | 98899.9999999999 |  |
| G23 |  | 50512.75 |  |

### Vat.xlsx!VATQtr4

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 45016 |  |
| G7 |  | 45053 |  |
| G9 |  | 16740 |  |
| G11 |  | 0 |  |
| G13 |  | 16740 |  |
| G15 |  | 2063.5 |  |
| G17 |  | 14676.5 |  |
| G21 |  | 83699.9999999999 |  |
| G23 |  | 10570.75 |  |

### Vat.xlsx!VATQtr5

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 45107 |  |
| G7 |  | 45145 |  |
| G9 |  | 1100 |  |
| G11 |  | 0 |  |
| G13 |  | 1100 |  |
| G15 |  | 180 |  |
| G17 |  | 920 |  |
| G21 |  | 5500 |  |
| G23 |  | 900 |  |

### Vat.xlsx!Vatinterface

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B4 |  | 44620 |  |
| C4 |  | 44658 |  |
| D4 |  | 4000 |  |
| F4 |  | 800 |  |
| H4 |  | 600 |  |
| J4 |  | 120 |  |
| M4 |  | 0 |  |
| N4 |  | 600 |  |
| B5 |  | 44651 |  |
| C5 |  | 44688 |  |
| D5 |  | 2000 |  |
| F5 |  | 400 |  |
| H5 |  | 1000 |  |
| J5 |  | 200 |  |
| M5 |  | 0 |  |
| N5 |  | 1000 |  |
| B6 |  | 44681 |  |
| C6 |  | 44719 |  |
| D6 |  | 27833.3333333333 |  |
| E6 |  | 33833.3333333333 |  |
| F6 |  | 5566.66666666667 |  |
| G6 |  | 6766.66666666667 |  |
| H6 |  | 4505.75 |  |
| I6 |  | 6105.75 |  |
| J6 |  | 605.5 |  |
| K6 |  | 925.5 |  |
| M6 |  | 0 |  |
| N6 |  | 3027.5 |  |
| O6 |  | 4627.5 |  |
| B7 |  | 44712 |  |
| C7 |  | 44749 |  |
| D7 |  | 27433.3333333333 |  |
| E7 |  | 57266.6666666666 |  |
| F7 |  | 5486.66666666667 |  |
| G7 |  | 11453.3333333333 |  |
| H7 |  | 5321.5 |  |
| I7 |  | 10827.25 |  |
| J7 |  | 1053.5 |  |
| K7 |  | 1859 |  |
| M7 |  | 0 |  |
| N7 |  | 5267.5 |  |
| O7 |  | 9295 |  |
| B8 |  | 44742 |  |
| C8 |  | 44780 |  |
| D8 |  | 29333.3333333333 |  |
| E8 |  | 84599.9999999999 |  |
| F8 |  | 5866.66666666667 |  |
| G8 |  | 16920 |  |
| H8 |  | 20604.1666666667 |  |
| I8 |  | 30431.4166666667 |  |
| J8 |  | 4052.83333333333 |  |
| K8 |  | 5711.83333333333 |  |
| M8 |  | 0 |  |
| N8 |  | 20264.1666666667 |  |
| O8 |  | 28559.1666666667 |  |
| B9 |  | 44773 |  |
| C9 |  | 44811 |  |
| D9 |  | 28133.3333333333 |  |
| E9 |  | 84899.9999999999 |  |
| F9 |  | 5626.66666666667 |  |
| G9 |  | 16980 |  |
| H9 |  | 8052.75 |  |
| I9 |  | 33978.4166666667 |  |
| J9 |  | 1006.5 |  |
| K9 |  | 6112.83333333333 |  |
| M9 |  | 0 |  |
| N9 |  | 5032.5 |  |
| O9 |  | 30564.1666666667 |  |
| B10 |  | 44804 |  |
| C10 |  | 44841 |  |
| D10 |  | 30433.3333333333 |  |
| E10 |  | 87899.9999999999 |  |
| F10 |  | 5586.66666666667 |  |
| G10 |  | 17080 |  |
| H10 |  | 4102.41666666667 |  |
| I10 |  | 32759.3333333334 |  |
| J10 |  | 652.833333333333 |  |
| K10 |  | 5712.16666666666 |  |
| M10 |  | 0 |  |
| N10 |  | 3264.16666666667 |  |
| O10 |  | 28560.8333333334 |  |
| B11 |  | 44834 |  |
| C11 |  | 44872 |  |
| D11 |  | 28133.3333333333 |  |
| E11 |  | 86699.9999999999 |  |
| F11 |  | 5626.66666666667 |  |
| G11 |  | 16840 |  |
| H11 |  | 11192.5 |  |
| I11 |  | 23347.6666666667 |  |
| J11 |  | 2182.5 |  |
| K11 |  | 3841.83333333333 |  |
| M11 |  | 0 |  |
| N11 |  | 10912.5 |  |
| O11 |  | 19209.1666666667 |  |
| B12 |  | 44865 |  |
| C12 |  | 44902 |  |
| D12 |  | 42133.3333333333 |  |
| E12 |  | 100700 |  |
| F12 |  | 8426.66666666667 |  |
| G12 |  | 19640 |  |
| H12 |  | 35905.25 |  |
| I12 |  | 51200.1666666667 |  |
| J12 |  | 7100.5 |  |
| K12 |  | 9935.83333333333 |  |
| M12 |  | 0 |  |
| N12 |  | 35502.5 |  |
| O12 |  | 49679.1666666667 |  |
| B13 |  | 44895 |  |
| C13 |  | 44933 |  |
| D13 |  | 29433.3333333333 |  |
| E13 |  | 99699.9999999999 |  |
| F13 |  | 5886.66666666667 |  |
| G13 |  | 19940 |  |
| H13 |  | 5778.5 |  |
| I13 |  | 52876.25 |  |
| J13 |  | 1139.5 |  |
| K13 |  | 10422.5 |  |
| M13 |  | 0 |  |
| N13 |  | 5697.5 |  |
| O13 |  | 52112.5 |  |
| B14 |  | 44926 |  |
| C14 |  | 44964 |  |
| D14 |  | 27333.3333333333 |  |
| E14 |  | 98899.9999999999 |  |
| F14 |  | 5466.66666666667 |  |
| G14 |  | 19780 |  |
| H14 |  | 8829 |  |
| I14 |  | 50512.75 |  |
| J14 |  | 622.5 |  |
| K14 |  | 8862.5 |  |
| M14 |  | 0 |  |
| N14 |  | 3112.5 |  |
| O14 |  | 44312.5 |  |
| B15 |  | 44957 |  |
| C15 |  | 44992 |  |
| D15 |  | 29533.3333333333 |  |
| E15 |  | 86299.9999999999 |  |
| F15 |  | 5906.66666666667 |  |
| G15 |  | 17260 |  |
| H15 |  | 3765.75 |  |
| I15 |  | 18373.25 |  |
| J15 |  | 745.5 |  |
| K15 |  | 2507.5 |  |
| M15 |  | 0 |  |
| N15 |  | 3727.5 |  |
| O15 |  | 12537.5 |  |
| B16 |  | 44985 |  |
| C16 |  | 45023 |  |
| D16 |  | 28633.3333333333 |  |
| E16 |  | 85499.9999999999 |  |
| F16 |  | 5726.66666666667 |  |
| G16 |  | 17100 |  |
| H16 |  | 3669 |  |
| I16 |  | 16263.75 |  |
| J16 |  | 727.5 |  |
| K16 |  | 2095.5 |  |
| M16 |  | 0 |  |
| N16 |  | 3637.5 |  |
| O16 |  | 10477.5 |  |
| B17 |  | 45016 |  |
| C17 |  | 45053 |  |
| D17 |  | 25533.3333333333 |  |
| E17 |  | 83699.9999999999 |  |
| F17 |  | 5106.66666666667 |  |
| G17 |  | 16740 |  |
| H17 |  | 3136 |  |
| I17 |  | 10570.75 |  |
| J17 |  | 590.5 |  |
| K17 |  | 2063.5 |  |
| M17 |  | 0 |  |
| N17 |  | 2952.5 |  |
| O17 |  | 10317.5 |  |
| B18 |  | 45046 |  |
| C18 |  | 45084 |  |
| D18 |  | 3000 |  |
| E18 |  | 57166.6666666666 |  |
| F18 |  | 600 |  |
| G18 |  | 11433.3333333333 |  |
| H18 |  | 200 |  |
| I18 |  | 7005 |  |
| J18 |  | 40 |  |
| K18 |  | 1358 |  |
| M18 |  | 0 |  |
| N18 |  | 200 |  |
| O18 |  | 6790 |  |
| B19 |  | 45077 |  |
| C19 |  | 45114 |  |
| D19 |  | 1500 |  |
| E19 |  | 30033.3333333333 |  |
| F19 |  | 300 |  |
| G19 |  | 6006.66666666667 |  |
| H19 |  | 300 |  |
| I19 |  | 3636 |  |
| J19 |  | 60 |  |
| K19 |  | 690.5 |  |
| M19 |  | 0 |  |
| N19 |  | 300 |  |
| O19 |  | 3452.5 |  |
| B20 |  | 45107 |  |
| C20 |  | 45145 |  |
| D20 |  | 1000 |  |
| E20 |  | 5500 |  |
| F20 |  | 200 |  |
| G20 |  | 1100 |  |
| H20 |  | 400 |  |
| I20 |  | 900 |  |
| J20 |  | 80 |  |
| K20 |  | 180 |  |
| M20 |  | 0 |  |
| N20 |  | 400 |  |
| O20 |  | 900 |  |

### Fixedassets.xlsx!Schedule

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E1 | Total cost of every asset on the schedule, assets sold in the year included | 114000 |  |
| F1 | Total accumulated depreciation brought forward | 19098 |  |
| G1 | Total net book value brought forward (cost less depreciation brought forward) | 42402 |  |
| I1 | Total depreciation charged for the year | 20865 |  |
| J1 | Total accumulated depreciation carried forward (brought forward plus the charge) | 39963 |  |
| K1 | Total net book value carried forward, disposals removed | 61365 |  |
| Q1 | Total annual investment allowance claimed | 52500 |  |
| R1 | Total writing down allowance claimed | 5328 |  |
| S1 | Total tax written down value carried forward | 34700 |  |
| V1 | Sale proceeds of the assets sold in the year, net of VAT | 12500 |  |
| W1 | Cost of the assets sold in the year | 30000 |  |
| X1 | Accumulated depreciation on the assets sold in the year | 17328 |  |
| Y1 | Balancing allowance on the disposals | 7180 |  |
| Z1 | Balancing charge on the disposals | 0 |  |
| AC1 | Total special rate writing down allowance claimed (the rows marked S in column AB) | 540 |  |
| AC4 | Special rate writing down allowance rate, read from Admin | 0.06 |  |
| AE1 | Single asset pool writing down allowance at the main rate (the rows marked P in column AD) | 1008 |  |
| AF1 | Single asset pool writing down allowance at the special rate (the rows marked P and S) | 0 |  |
| AG1 | Single asset pool tax written down value carried forward | 6560 |  |
| AH1 | Main pool tax written down value carried forward, single asset pool rows left out | 19680 |  |
| AI1 | Special rate pool tax written down value carried forward (the rows marked S), single asset pool rows left out | 8460 |  |
| E57 | Cost of the assets owned at the start of the year | 61500 |  |
| E110 | Cost of the assets bought during the year | 52500 |  |
| M40 | Private use share of the third motor vehicle brought forward | 0.3 |  |
| AD40 | Single asset pool marker on the third motor vehicle brought forward (P) | P |  |
| AE40 | Single asset pool main rate allowance on the third motor vehicle brought forward | 1008 |  |
| AG40 | Single asset pool tax written down value on the third motor vehicle brought forward | 6560 |  |
| B115 | Date first in qualifying use, the fixture's standard-rate SBA claim | 44105 |  |
| C115 | Building name, the fixture's standard-rate SBA claim | Unit 4 Trafford Park |  |
| E115 | Qualifying expenditure, the fixture's standard-rate SBA claim | 60000 |  |
| F115 | Postcode, the fixture's standard-rate SBA claim | M17 1AA |  |
| H115 | Structures and Buildings Allowance rate applied to the standard-rate claim | 0.03 |  |
| J115 | Days claimed this year, the fixture's standard-rate SBA claim | 365 |  |
| K115 | Structures and Buildings Allowance claimed this year, the fixture's standard-rate claim | 1800 |  |
| B116 | Date first in qualifying use, the fixture's Freeport SBA claim | 44835 |  |
| D116 | Building number, the fixture's Freeport SBA claim | 7 |  |
| E116 | Qualifying expenditure, the fixture's Freeport SBA claim | 20000 |  |
| F116 | Postcode, the fixture's Freeport SBA claim | L24 9AA |  |
| G116 | Tax site marker, the fixture's Freeport SBA claim (F) | F |  |
| H116 | Structures and Buildings Allowance rate applied to the Freeport claim | 0.1 |  |
| J116 | Days claimed this year, the fixture's Freeport SBA claim | 187 |  |
| K116 | Structures and Buildings Allowance claimed this year, the fixture's Freeport claim | 1024.65753424658 |  |
| K120 | Structures and Buildings Allowance (SA103F box 53), the non-Freeport claims summed | 1800 |  |
| K121 | Freeport and Investment Zone Structures and Buildings Allowance (SA103F box 53.1), the Freeport claims summed | 1024.65753424658 |  |

### Fixedassets.xlsx!FAreconciliation

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E11 | Additions the schedule lists, net of VAT | 52500 |  |
| E13 | Fixed asset purchases the purchase journal carries, net of VAT | 52500 |  |
| E15 | Purchases less schedule additions | 0 |  |
| K11 | Disposal proceeds the schedule lists, net of VAT | 12500 |  |
| K13 | Fixed asset sales the sales journal carries, net of VAT | 12500 |  |
| K15 | Sales less schedule disposals | 0 |  |

### Fixedassets.xlsx!HPfinance

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E2 |  | 20000 |  |
| I8 |  | 750 |  |
| J8 |  | 660 |  |
| K8 |  | 90 |  |
| I10 |  | 405 |  |
| J10 |  | 355 |  |
| K10 |  | 50 |  |

### Payslips.xlsx!Apr

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!May

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Jun

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Jul

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |
| T41 |  | 0 |  |
| M49 |  | 44773 |  |
| D51 |  | 1257L |  |
| F51 |  | Alice Johnson |  |
| M51 |  | 3500 |  |
| N51 |  | 530 |  |
| O51 |  | 200 |  |
| R51 |  | 2770 |  |
| S51 |  | PAY-EMP001-2025-07 |  |
| T51 |  | 382.5 |  |
| D52 |  | 1257L |  |
| F52 |  | Bob Williams |  |
| M52 |  | 2200 |  |
| N52 |  | 270 |  |
| O52 |  | 96 |  |
| R52 |  | 1834 |  |
| S52 |  | PAY-EMP002-2025-07 |  |
| T52 |  | 187.5 |  |
| D53 |  | 1257L |  |
| F53 |  | Carol Smith |  |
| M53 |  | 1048 |  |
| N53 |  | 0 |  |
| O53 |  | 0 |  |
| R53 |  | 1048 |  |
| S53 |  | PAY-EMP003-2025-07 |  |
| T53 |  | 7.2 |  |
| N54 |  | 0 |  |
| O54 |  | 0 |  |
| T54 |  | 0 |  |
| N55 |  | 0 |  |
| O55 |  | 0 |  |
| T55 |  | 0 |  |

### Payslips.xlsx!Aug

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |
| H11 |  | 0 |  |
| I11 |  | 0 |  |
| J11 |  | 0 |  |
| L11 |  | 0 |  |
| H12 |  | 0 |  |
| I12 |  | 0 |  |
| J12 |  | 0 |  |
| L12 |  | 0 |  |
| K12 |  | 0 |  |
| H13 |  | 0 |  |
| I13 |  | 0 |  |
| J13 |  | 0 |  |
| L13 |  | 0 |  |
| K13 |  | 0 |  |
| H14 |  | 0 |  |
| I14 |  | 0 |  |
| J14 |  | 0 |  |
| L14 |  | 0 |  |
| K14 |  | 0 |  |
| H15 |  | 0 |  |
| I15 |  | 0 |  |
| J15 |  | 0 |  |
| L15 |  | 0 |  |
| K15 |  | 0 |  |
| M49 |  | 44804 |  |
| D51 |  | 1257L |  |
| F51 |  | Alice Johnson |  |
| M51 |  | 3500 |  |
| N51 |  | 530 |  |
| O51 |  | 200 |  |
| R51 |  | 2770 |  |
| S51 |  | PAY-EMP001-2025-08 |  |
| T51 |  | 382.5 |  |
| D52 |  | 1257L |  |
| F52 |  | Bob Williams |  |
| M52 |  | 2200 |  |
| N52 |  | 270 |  |
| O52 |  | 96 |  |
| R52 |  | 1834 |  |
| S52 |  | PAY-EMP002-2025-08 |  |
| T52 |  | 187.5 |  |
| D53 |  | 1257L |  |
| F53 |  | Carol Smith |  |
| M53 |  | 1048 |  |
| N53 |  | 0 |  |
| O53 |  | 0 |  |
| R53 |  | 1048 |  |
| S53 |  | PAY-EMP003-2025-08 |  |
| T53 |  | 7.2 |  |
| N54 |  | 0 |  |
| O54 |  | 0 |  |
| T54 |  | 0 |  |
| N55 |  | 0 |  |
| O55 |  | 0 |  |
| T55 |  | 0 |  |

### Payslips.xlsx!Sep

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Oct

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Dec

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Jan

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Feb

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Payment

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B4 |  | 44681 |  |
| C4 |  | 44703 |  |
| D4 |  | 873.2 |  |
| E4 |  | 800 |  |
| I4 |  | 1673.2 |  |
| B5 |  | 44712 |  |
| C5 |  | 44734 |  |
| D5 |  | 873.2 |  |
| E5 |  | 800 |  |
| I5 |  | 1673.2 |  |
| B6 |  | 44742 |  |
| C6 |  | 44764 |  |
| D6 |  | 873.2 |  |
| E6 |  | 800 |  |
| I6 |  | 1673.2 |  |
| B7 |  | 44773 |  |
| C7 |  | 44795 |  |
| D7 |  | 873.2 |  |
| E7 |  | 800 |  |
| I7 |  | 1673.2 |  |
| B8 |  | 44804 |  |
| C8 |  | 44826 |  |
| D8 |  | 873.2 |  |
| E8 |  | 800 |  |
| I8 |  | 1673.2 |  |
| B9 |  | 44834 |  |
| C9 |  | 44856 |  |
| D9 |  | 873.2 |  |
| E9 |  | 800 |  |
| I9 |  | 1673.2 |  |
| B10 |  | 44865 |  |
| C10 |  | 44887 |  |
| D10 |  | 873.2 |  |
| E10 |  | 800 |  |
| I10 |  | 1673.2 |  |
| B11 |  | 44895 |  |
| C11 |  | 44917 |  |
| D11 |  | 873.2 |  |
| E11 |  | 800 |  |
| I11 |  | 1673.2 |  |
| B12 |  | 44926 |  |
| C12 |  | 44948 |  |
| D12 |  | 873.2 |  |
| E12 |  | 800 |  |
| I12 |  | 1673.2 |  |
| B13 |  | 44957 |  |
| C13 |  | 44979 |  |
| D13 |  | 873.2 |  |
| E13 |  | 800 |  |
| I13 |  | 1673.2 |  |
| B14 |  | 44985 |  |
| C14 |  | 45007 |  |
| D14 |  | 873.2 |  |
| E14 |  | 800 |  |
| I14 |  | 1673.2 |  |
| B15 |  | 45016 |  |
| C15 |  | 45038 |  |
| D15 |  | 873.2 |  |
| E15 |  | 800 |  |
| I15 |  | 1673.2 |  |

### Payslips.xlsx!Payslips

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H3 |  | May |  |
| H4 |  | 48 |  |
| L7 |  | MONTHLY PAYROLL |  |
| I9 |  | 44712 |  |
| I10 |  | 2 |  |
| M8 |  | 1 |  |
| G14 |  | 3500 |  |
| H14 |  | 530 |  |
| I14 |  | 200 |  |
| M14 |  | 2770 |  |
| G16 |  | 7000 |  |
| H16 |  | 1060 |  |
| I16 |  | 400 |  |
| M16 |  | 5540 |  |
| M18 |  | 44712 |  |

### Payslips.xlsx!Admin

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B2 |  | 44657 |  |
| I1 |  | 45021 |  |
| N1 |  | 2022-23 |  |
| A2 |  | Apr |  |
| D2 |  | 1 |  |
| A33 |  | May |  |
| B33 |  | 44688 |  |
| D33 |  | 2 |  |
| A64 |  | Jun |  |
| B64 |  | 44719 |  |
| D64 |  | 3 |  |
| A95 |  | Jul |  |
| B95 |  | 44750 |  |
| D95 |  | 4 |  |
| A126 |  | Aug |  |
| B126 |  | 44781 |  |
| D126 |  | 5 |  |
| A157 |  | Sep |  |
| B157 |  | 44812 |  |
| D157 |  | 6 |  |
| A188 |  | Oct |  |
| B188 |  | 44843 |  |
| D188 |  | 7 |  |
| A219 |  | Nov |  |
| B219 |  | 44874 |  |
| D219 |  | 8 |  |
| A250 |  | Dec |  |
| B250 |  | 44905 |  |
| D250 |  | 9 |  |
| A281 |  | Jan |  |
| B281 |  | 44936 |  |
| D281 |  | 10 |  |
| A312 |  | Feb |  |
| B312 |  | 44967 |  |
| D312 |  | 11 |  |
| A343 |  | Mar |  |
| B343 |  | 44998 |  |
| D343 |  | 12 |  |
| A366 |  | Mar |  |
| B366 |  | 45021 |  |
| D366 |  | 12 |  |
| A381 |  | Mar |  |
| B381 |  | 45036 |  |
| D381 |  | 12 |  |

### Salesinvoice.xlsx!Product Details

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| D2 |  | 20 |  |

### Salesinvoice.xlsx!Invoice Template

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| P58 |  | 1200 |  |
| P60 |  | 37.5 |  |
| P62 |  | 247.5 |  |
| P64 |  | 1485 |  |
| J38 |  | 1200 |  |
| L38 |  | 1 |  |
| P38 |  | 1200 |  |
| V38 |  | 240 |  |
