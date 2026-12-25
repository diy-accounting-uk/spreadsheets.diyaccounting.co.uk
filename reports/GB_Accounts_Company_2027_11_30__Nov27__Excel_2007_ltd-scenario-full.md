<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Reconciliation Report: GB Accounts Company 2027-11-30 (Nov27) Excel 2007

Scenario: ltd-scenario-full
Status: RECONCILES

Full Ltd-scoped extract from Precision Code Ltd master data. All journals, all accounts.

Trade: IT consultancy and software development

## Compliance Checks

| Check | Expected | Actual | Diff | Result |
|-------|----------|--------|------|--------|
| Total Sales | 341700 | 341700 | 0 | PASS |
| Trial Balance: audit accuracy (EJ91) | 0 | 0 | 0 | PASS |
| Published balance sheet: net assets (F33) = shareholders' funds (F39) | 303789.656666666 | 303789.656666667 | +1.0477378964424133e-9 | PASS |
| Opening balance sheet: accuracy check (E37) | 0 | 0 | 0 | PASS |
| Trial Balance: opening balances audit check (D91) | 0 | 0 | 0 | PASS |
| Trial Balance opening: fixed asset cost | 233000 | 233000 | 0 | PASS |
| Trial Balance opening: accumulated depreciation | -50098 | -50098 | 0 | PASS |
| Trial Balance opening: stock | 10000 | 10000 | 0 | PASS |
| Trial Balance opening: trade debtors | 11160 | 11160 | 0 | PASS |
| Trial Balance opening: bank current account | 25000 | 25000 | 0 | PASS |
| Trial Balance opening: bank savings account | 5000 | 5000 | 0 | PASS |
| Trial Balance opening: credit card account | 0 | 0 | 0 | PASS |
| Trial Balance opening: cash account | 500 | 500 | 0 | PASS |
| Trial Balance opening: trade creditors | -2400 | -2400 | 0 | PASS |
| Trial Balance opening: HMRC VAT creditor | -1500 | -1500 | 0 | PASS |
| Trial Balance opening: HMRC corporation tax creditor | -4500 | -4500 | 0 | PASS |
| Trial Balance opening: directors loan | -20000 | -20000 | 0 | PASS |
| Trial Balance opening: creditors due after more than one year | -25000 | -25000 | 0 | PASS |
| Trial Balance opening: share capital | -100 | -100 | 0 | PASS |
| Trial Balance opening: revenue reserve | -181062 | -181062 | 0 | PASS |
| Trial Balance: directors loan final = opening + movement | -13000 | -13000 | 0 | PASS |
| P&L: Gross = Turnover - CoS | 322913.3333333333 | 322913.333333333 | -2.9103830456733704e-10 | PASS |
| P&L: Operating = Gross - Admin | 169288.01666666602 | 169288.016666666 | -2.9103830456733704e-11 | PASS |
| P&L: PBT = Operating + Interest | 169563.016666666 | 169563.016666666 | 0 | PASS |
| P&L: Admin lines sum = Total | 153625.31666666665 | 153625.316666667 | +3.4924596548080444e-10 | PASS |
| Premises | 12000 | 12000 | 0 | PASS |
| Legal & Professional | 4550 | 4550 | 0 | PASS |
| Bad Debts written off | 300 | 300 | 0 | PASS |
| Stock: opening carried in from the opening balance sheet | 10000 | 10000 | 0 | PASS |
| Stock: physical count at the year end | 6000 | 6000 | 0 | PASS |
| Stock: loss adjustment = count - calculated | -102.00000000002001 | -102.000000000015 | +5.002220859751105e-12 | PASS |
| Published balance sheet: stock = year-end stock | 6000 | 6000 | 0 | PASS |
| Stock: calculated stock = opening + materials bought - materials sold | 6102 | 6102.00000000002 | +2.000888343900442e-11 | PASS |
| Published balance sheet: trade debtors = closing debtors | 7540 | 7540 | 0 | PASS |
| Published balance sheet: trade debtors = opening debtors plus invoices less customer receipts and the CIS suffered | 7540 | 7540 | 0 | PASS |
| VAT: Q1-Q4 box 1 = Sales VAT | 70280.00000000004 | 70280 | -4.3655745685100555e-11 | PASS |
| VAT: Q1-Q4 box 4 = Purchases VAT | 20479.666666666664 | 20479.66666666666 | -3.637978807091713e-12 | PASS |
| VAT Q1: box 5 = box 3 - box 4 | 11208.16666666667 | 11208.1666666667 | +3.092281986027956e-11 | PASS |
| VAT Q2: box 5 = box 3 - box 4 | 12998.16666666667 | 12998.1666666667 | +3.092281986027956e-11 | PASS |
| VAT Q3: box 5 = box 3 - box 4 | 10917.5 | 10917.5 | 0 | PASS |
| VAT Q4: box 5 = box 3 - box 4 | 14676.5 | 14676.5 | 0 | PASS |
| VAT: annual output VAT = the sales journal at the book's rate | 70280.03999999998 | 70280.00000000004 | -0.039999999935389496 | PASS |
| VAT: annual input VAT = the purchase journal at the book's rate | 20479.66 | 20479.666666666664 | +0.006666666664386867 | PASS |
| Sales.xlsx Dec: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Dec: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Jan: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Jan: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Feb: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Feb: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Mar: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Mar: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Apr: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Apr: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx May: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx May: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Jun: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Jun: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Jul: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Jul: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Aug: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Aug: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Sep: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Sep: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Oct: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Oct: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Sales.xlsx Nov: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Purchases.xlsx Nov: VAT rate charged (G2) | 20 | 20 | 0 | PASS |
| Vatinterface D6: Dec sales net = Sales.xlsx Dec | 27833.3333333333 | 27833.3333333333 | 0 | PASS |
| Vatinterface F6: Dec output VAT = Sales.xlsx Dec | 5566.66666666667 | 5566.66666666667 | 0 | PASS |
| Vatinterface H6: Dec purchases net = Purchases.xlsx Dec | 4505.75 | 4505.75 | 0 | PASS |
| Vatinterface J6: Dec input VAT = Purchases.xlsx Dec | 605.5 | 605.5 | 0 | PASS |
| Vatinterface D7: Jan sales net = Sales.xlsx Jan | 27433.3333333333 | 27433.3333333333 | 0 | PASS |
| Vatinterface F7: Jan output VAT = Sales.xlsx Jan | 5486.66666666667 | 5486.66666666667 | 0 | PASS |
| Vatinterface H7: Jan purchases net = Purchases.xlsx Jan | 5321.5 | 5321.5 | 0 | PASS |
| Vatinterface J7: Jan input VAT = Purchases.xlsx Jan | 1053.5 | 1053.5 | 0 | PASS |
| Vatinterface D8: Feb sales net = Sales.xlsx Feb | 29333.3333333333 | 29333.3333333333 | 0 | PASS |
| Vatinterface F8: Feb output VAT = Sales.xlsx Feb | 5866.66666666667 | 5866.66666666667 | 0 | PASS |
| Vatinterface H8: Feb purchases net = Purchases.xlsx Feb | 20604.1666666667 | 20604.1666666667 | 0 | PASS |
| Vatinterface J8: Feb input VAT = Purchases.xlsx Feb | 4052.83333333333 | 4052.83333333333 | 0 | PASS |
| Vatinterface D9: Mar sales net = Sales.xlsx Mar | 28133.3333333333 | 28133.3333333333 | 0 | PASS |
| Vatinterface F9: Mar output VAT = Sales.xlsx Mar | 5626.66666666667 | 5626.66666666667 | 0 | PASS |
| Vatinterface H9: Mar purchases net = Purchases.xlsx Mar | 8052.75 | 8052.75 | 0 | PASS |
| Vatinterface J9: Mar input VAT = Purchases.xlsx Mar | 1006.5 | 1006.5 | 0 | PASS |
| Vatinterface D10: Apr sales net = Sales.xlsx Apr | 30433.3333333333 | 30433.3333333333 | 0 | PASS |
| Vatinterface F10: Apr output VAT = Sales.xlsx Apr | 5586.66666666667 | 5586.66666666667 | 0 | PASS |
| Vatinterface H10: Apr purchases net = Purchases.xlsx Apr | 4102.41666666667 | 4102.41666666667 | 0 | PASS |
| Vatinterface J10: Apr input VAT = Purchases.xlsx Apr | 652.833333333333 | 652.833333333333 | 0 | PASS |
| Vatinterface D11: May sales net = Sales.xlsx May | 28133.3333333333 | 28133.3333333333 | 0 | PASS |
| Vatinterface F11: May output VAT = Sales.xlsx May | 5626.66666666667 | 5626.66666666667 | 0 | PASS |
| Vatinterface H11: May purchases net = Purchases.xlsx May | 11192.5 | 11192.5 | 0 | PASS |
| Vatinterface J11: May input VAT = Purchases.xlsx May | 2182.5 | 2182.5 | 0 | PASS |
| Vatinterface D12: Jun sales net = Sales.xlsx Jun | 42133.3333333333 | 42133.3333333333 | 0 | PASS |
| Vatinterface F12: Jun output VAT = Sales.xlsx Jun | 8426.66666666667 | 8426.66666666667 | 0 | PASS |
| Vatinterface H12: Jun purchases net = Purchases.xlsx Jun | 35905.25 | 35905.25 | 0 | PASS |
| Vatinterface J12: Jun input VAT = Purchases.xlsx Jun | 7100.5 | 7100.5 | 0 | PASS |
| Vatinterface D13: Jul sales net = Sales.xlsx Jul | 29433.3333333333 | 29433.3333333333 | 0 | PASS |
| Vatinterface F13: Jul output VAT = Sales.xlsx Jul | 5886.66666666667 | 5886.66666666667 | 0 | PASS |
| Vatinterface H13: Jul purchases net = Purchases.xlsx Jul | 5778.5 | 5778.5 | 0 | PASS |
| Vatinterface J13: Jul input VAT = Purchases.xlsx Jul | 1139.5 | 1139.5 | 0 | PASS |
| Vatinterface D14: Aug sales net = Sales.xlsx Aug | 27333.3333333333 | 27333.3333333333 | 0 | PASS |
| Vatinterface F14: Aug output VAT = Sales.xlsx Aug | 5466.66666666667 | 5466.66666666667 | 0 | PASS |
| Vatinterface H14: Aug purchases net = Purchases.xlsx Aug | 8829 | 8829 | 0 | PASS |
| Vatinterface J14: Aug input VAT = Purchases.xlsx Aug | 622.5 | 622.5 | 0 | PASS |
| Vatinterface D15: Sep sales net = Sales.xlsx Sep | 29533.3333333333 | 29533.3333333333 | 0 | PASS |
| Vatinterface F15: Sep output VAT = Sales.xlsx Sep | 5906.66666666667 | 5906.66666666667 | 0 | PASS |
| Vatinterface H15: Sep purchases net = Purchases.xlsx Sep | 3765.75 | 3765.75 | 0 | PASS |
| Vatinterface J15: Sep input VAT = Purchases.xlsx Sep | 745.5 | 745.5 | 0 | PASS |
| Vatinterface D16: Oct sales net = Sales.xlsx Oct | 28633.3333333333 | 28633.3333333333 | 0 | PASS |
| Vatinterface F16: Oct output VAT = Sales.xlsx Oct | 5726.66666666667 | 5726.66666666667 | 0 | PASS |
| Vatinterface H16: Oct purchases net = Purchases.xlsx Oct | 3669 | 3669 | 0 | PASS |
| Vatinterface J16: Oct input VAT = Purchases.xlsx Oct | 727.5 | 727.5 | 0 | PASS |
| Vatinterface D17: Nov sales net = Sales.xlsx Nov | 25533.3333333333 | 25533.3333333333 | 0 | PASS |
| Vatinterface F17: Nov output VAT = Sales.xlsx Nov | 5106.66666666667 | 5106.66666666667 | 0 | PASS |
| Vatinterface H17: Nov purchases net = Purchases.xlsx Nov | 3136 | 3136 | 0 | PASS |
| Vatinterface J17: Nov input VAT = Purchases.xlsx Nov | 590.5 | 590.5 | 0 | PASS |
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
| VAT Q1: payment due date (G7) = Vatinterface final date for payment (C8) | 46484 | 46484 | 0 | PASS |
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
| VAT Q2: payment due date (G7) = Vatinterface final date for payment (C11) | 46575 | 46575 | 0 | PASS |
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
| VAT Q3: payment due date (G7) = Vatinterface final date for payment (C14) | 46667 | 46667 | 0 | PASS |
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
| VAT Q4: payment due date (G7) = Vatinterface final date for payment (C17) | 46759 | 46759 | 0 | PASS |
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
| VAT Q5: payment due date (G7) = Vatinterface final date for payment (C20) | 46850 | 46850 | 0 | PASS |
| VAT: the five returns end on five different periods | 5 | 5 | 0 | PASS |
| VAT: Q2 ends a quarter after Q1 | 3 | 3 | 0 | PASS |
| VAT: Q3 ends a quarter after Q2 | 3 | 3 | 0 | PASS |
| VAT: Q4 ends a quarter after Q3 | 3 | 3 | 0 | PASS |
| VAT: Q5 ends a quarter after Q4 | 3 | 3 | 0 | PASS |
| VAT: Q1-Q4 cover every month of the accounting year | 12 | 12 | 0 | PASS |
| VAT: Q5 ends on the last period the Vatinterface carries | 20 | 20 | 0 | PASS |
| VAT: periods more than one of the five returns declares | 0 | 0 | 0 | PASS |
| VAT: output VAT declared on more than one of the five returns | 0 | 0 | 0 | PASS |
| Fixed assets: closing NBV = cost less disposals, less depreciation carried forward less depreciation on disposals | 208990 | 208990 | 0 | PASS |
| Schedule: motor vehicle sale leaves the opening tax value less disposal proceeds in the pool | 11500 | 11500 | 0 | PASS |
| Schedule: motor vehicle WDA = opening tax value less disposal proceeds, x the year's WDA rate | 1457.0500000000002 | 1457.05 | -2.2737367544323206e-13 | PASS |
| Schedule: motor vehicle pool carried forward = opening tax value less disposal proceeds and WDA | 10042.949999999999 | 10042.95 | +1.8189894035458565e-12 | PASS |
| Fixed asset note (land): cost brought forward = Schedule | 200000 | 200000 | 0 | PASS |
| Fixed asset note (land): additions = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (land): disposals at cost = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (land): cost carried forward | 200000 | 200000 | 0 | PASS |
| Fixed asset note (land): depreciation brought forward = Schedule | 40000 | 40000 | 0 | PASS |
| Fixed asset note (land): charge for the year = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (land): depreciation on disposals = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (land): depreciation carried forward | 40000 | 40000 | 0 | PASS |
| Fixed asset note (land): net book value = cost less depreciation | 160000 | 160000 | 0 | PASS |
| Fixed asset note (plant): cost brought forward = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (plant): additions = Schedule | 52500 | 52500 | 0 | PASS |
| Fixed asset note (plant): disposals at cost = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (plant): cost carried forward | 52500 | 52500 | 0 | PASS |
| Fixed asset note (plant): depreciation brought forward = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (plant): charge for the year = Schedule | 5250 | 5250 | 0 | PASS |
| Fixed asset note (plant): depreciation on disposals = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (plant): depreciation carried forward | 5250 | 5250 | 0 | PASS |
| Fixed asset note (plant): net book value = cost less depreciation | 47250 | 47250 | 0 | PASS |
| Fixed asset note (fixtures): cost brought forward = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): additions = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): disposals at cost = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): cost carried forward | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): depreciation brought forward = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): charge for the year = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): depreciation on disposals = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): depreciation carried forward | 0 | 0 | 0 | PASS |
| Fixed asset note (fixtures): net book value = cost less depreciation | 0 | 0 | 0 | PASS |
| Fixed asset note (computer): cost brought forward = Schedule | 3000 | 3000 | 0 | PASS |
| Fixed asset note (computer): additions = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (computer): disposals at cost = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (computer): cost carried forward | 3000 | 3000 | 0 | PASS |
| Fixed asset note (computer): depreciation brought forward = Schedule | 270 | 270 | 0 | PASS |
| Fixed asset note (computer): charge for the year = Schedule | 990 | 990 | 0 | PASS |
| Fixed asset note (computer): depreciation on disposals = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (computer): depreciation carried forward | 1260 | 1260 | 0 | PASS |
| Fixed asset note (computer): net book value = cost less depreciation | 1740 | 1740 | 0 | PASS |
| Fixed asset note (motor): cost brought forward = Schedule | 30000 | 30000 | 0 | PASS |
| Fixed asset note (motor): additions = Schedule | 0 | 0 | 0 | PASS |
| Fixed asset note (motor): disposals at cost = Schedule | 30000 | 30000 | 0 | PASS |
| Fixed asset note (motor): cost carried forward | 0 | 0 | 0 | PASS |
| Fixed asset note (motor): depreciation brought forward = Schedule | 9828 | 9828 | 0 | PASS |
| Fixed asset note (motor): charge for the year = Schedule | 7500 | 7500 | 0 | PASS |
| Fixed asset note (motor): depreciation on disposals = Schedule | 17328 | 17328 | 0 | PASS |
| Fixed asset note (motor): depreciation carried forward | 0 | 0 | 0 | PASS |
| Fixed asset note (motor): net book value = cost less depreciation | 0 | 0 | 0 | PASS |
| Fixed asset note: total cost brought forward = Schedule existing assets | 233000 | 233000 | 0 | PASS |
| Fixed asset note: total additions = Schedule new assets | 52500 | 52500 | 0 | PASS |
| Fixed asset note: total charge for the year = Schedule | 13740 | 13740 | 0 | PASS |
| Fixed asset note: total disposals at cost = Schedule | 30000 | 30000 | 0 | PASS |
| Fixed asset note: total depreciation on disposals = Schedule | 17328 | 17328 | 0 | PASS |
| Fixed asset note: total net book value = the asset class columns | 208990 | 208990 | 0 | PASS |
| Fixed asset schedule (land): opening cost and depreciation agree with the opening balance sheet | an Existing ... heading | Existing Land & Property |  | PASS |
| Fixed asset schedule (plant): opening cost and depreciation agree with the opening balance sheet | an Existing ... heading | Existing Plant & Machinery |  | PASS |
| Fixed asset schedule (fixtures): opening cost and depreciation agree with the opening balance sheet | an Existing ... heading | Existing Fixtures & Fittings |  | PASS |
| Fixed asset schedule (computer): opening cost and depreciation agree with the opening balance sheet | an Existing ... heading | Existing Computers |  | PASS |
| Fixed asset schedule (motor): opening cost and depreciation agree with the opening balance sheet | an Existing ... heading | Existing Motor Vehicles |  | PASS |
| Published balance sheet: fixed assets = fixed asset note net book value | 208990 | 208990 | 0 | PASS |
| Fixed assets: no leased asset without allowances, so the Schedule's AF1 and AG1 are nil | 0 | 0 | 0 | PASS |
| Schedule: net book value claiming no allowances = land and buildings carried forward plus leased assets without allowances | 160000 | 160000 | 0 | PASS |
| CT: deferred tax timing difference = net book value less the assets claiming no allowances, less the pool | 38947.05 | 38947.05 | 0 | PASS |
| RegisterofMembers: nominal value x shares issued = PubBalSht share capital | 100 | 100 | 0 | PASS |
| Directors' report: sales turnover = published P&L turnover | 341700 | 341700 | 0 | PASS |
| Directors' report: last year's turnover = published P&L prior year column | 0 | 0 | 0 | PASS |
| Directors' report: trading margin = published gross profit over turnover | 0.94501999804897 | 0.945019998048971 | +9.992007221626409e-16 | PASS |
| Directors' report: last year's trading margin = published prior year gross profit over turnover | blank, there being no turnover to divide by |  |  | PASS |
| Published P&L: turnover = management P&L turnover | 341700 | 341700 | 0 | PASS |
| Published P&L: prior year closing stock while no comparatives are entered | 0 | 0 | 0 | PASS |
| Published P&L: prior year stock movement while no comparatives are entered | 0 | 0 | 0 | PASS |
| Published P&L: prior year retained profit while no comparatives are entered | 0 | 0 | 0 | PASS |
| Directors' report: year end = published balance sheet date | 46721 | 46721 | 0 | PASS |
| Directors' report: ordinary shares issued = register of members total | 100 | 100 | 0 | PASS |
| Directors' report: first member's holding = register of members | 60 | 60 | 0 | PASS |
| Directors' report: second member's holding = register of members | 25 | 25 | 0 | PASS |
| Register of members: row 3 names Carol Smith | Carol Smith | Carol Smith |  | PASS |
| Register of members: row 3 holds Carol Smith's shares | 60 | 60 | 0 | PASS |
| Register of members: row 3 prices Carol Smith's shares | 1 | 1 | 0 | PASS |
| Register of members: row 4 names David Brown | David Brown | David Brown |  | PASS |
| Register of members: row 4 holds David Brown's shares | 25 | 25 | 0 | PASS |
| Register of members: row 4 prices David Brown's shares | 1 | 1 | 0 | PASS |
| Register of members: row 5 names Emma Wilson | Emma Wilson | Emma Wilson |  | PASS |
| Register of members: row 5 holds Emma Wilson's shares | 15 | 15 | 0 | PASS |
| Register of members: row 5 prices Emma Wilson's shares | 1 | 1 | 0 | PASS |
| Directors' report: first shareholder named | Carol Smith | Carol Smith |  | PASS |
| Directors' report: second shareholder named | David Brown | David Brown |  | PASS |
| Directors&Secretary: row 2 names Carol Smith | Carol Smith | Carol Smith |  | PASS |
| Directors&Secretary: row 2 appoints Carol Smith as Director | Director | Director |  | PASS |
| DirectorsInterests: row 2 names Carol Smith | Carol Smith | Carol Smith |  | PASS |
| DirectorsInterests: row 2 registers Carol Smith's shareholding on the date the register of members carries | 43831 | 43831 | 0 | PASS |
| Directors' report: dividend declared = the board minute | 15000 | 15000 | 0 | PASS |
| Board minute: dividend declared = the scenario's declaration | 15000 | 15000 | 0 | PASS |
| Board minute: meeting date = the scenario's board meeting | 46721 | 46721 | 0 | PASS |
| Published P&L: dividends appropriated = the dividend the board declared | 15000 | 15000 | 0 | PASS |
| Trial Balance: dividends creditor = opening plus declared less paid | 0 | 0 | 0 | PASS |
| Published balance sheet: creditors due after more than one year = the secured loan, hire purchase and leases, less the parts due within one year | 33650 | 33650 | 0 | PASS |
| Charges register: the balance sheet carries a creditor falling due after more than one year | more than 0 and no more than the 50000 the directors valued the charged assets and the hire purchase agreements finance | 33650 |  | PASS |
| Trial Balance: trade creditors = opening plus purchases, less creditor payments, CIS withheld and the amounts financed | 11182.25 | 11182.25 | 0 | PASS |
| Trial Balance: PAYE creditor = the year's payroll deductions less the payments coded RP | 0 | 0 | 0 | PASS |
| Trial Balance: VAT creditor = opening plus output VAT, less input VAT and the payments coded RV | 10618.160000000003 | 10618.1633333334 | +0.0033333333958580624 | PASS |
| Trial Balance: CIS creditor = the tax withheld from sub-contractors less the CIS suffered and the remittances paid under RC | 0 | 0 | 0 | PASS |
| Trial Balance: corporation tax creditor = opening plus the year's charge, less the interest tax credit and the payments coded RT | 31935.36 | 31935.36 | 0 | PASS |
| Fixed assets: Schedule additions = Purchases.xlsx fixed asset total | 52500 | 52500 | 0 | PASS |
| Fixed assets: Schedule disposals = Sales.xlsx fixed asset sales total | 12500 | 12500 | 0 | PASS |
| Fixed assets: Schedule additions = fixed asset purchases net of VAT | 52500 | 52500 | 0 | PASS |
| Fixed assets: Schedule disposal proceeds = fixed asset sales net of VAT | 12500 | 12500 | 0 | PASS |
| Fixed assets: the purchases reconciliation reads nil | 0 | 0 | 0 | PASS |
| Fixed assets: the sales reconciliation reads nil | 0 | 0 | 0 | PASS |
| P&L: depreciation = fixed asset note charge for the year | 13740 | 13740 | 0 | PASS |
| P&L: loss on disposal = Schedule cost less depreciation less proceeds | 172 | 172 | 0 | PASS |
| HP: first agreement monthly payment = the amount financed with charges over its term | 750 | 750 | 0 | PASS |
| HP: first agreement capital and interest split sums to the monthly payment | 750 | 750 | 0 | PASS |
| HP: first agreement capital repayments over its term = the amount financed | 13000 | 13000 | 0 | PASS |
| HP: second agreement monthly payment computes | 405 | 405 | 0 | PASS |
| HP: second agreement capital and interest split sums to the monthly payment | 405 | 405 | 0 | PASS |
| HP: second agreement capital repayments over its term = the amount financed | 7000 | 7000 | 0 | PASS |
| HP: long term creditors = the agreements' amounts financed | 20000 | 20000 | 0 | PASS |
| P&L: HP interest and charges reach the Bank Charges line (B36) | 3935 | 3935 | 0 | PASS |
| Currentaccount.xlsx: closing balance = opening + receipts - payments | 181215.43 | 181215.43 | 0 | PASS |
| Savingaccount.xlsx: closing balance = opening + receipts - payments | 10275 | 10275 | 0 | PASS |
| Cashaccount.xlsx: closing balance = opening + receipts - payments | 480 | 480 | 0 | PASS |
| Creditcardaccount.xlsx: closing balance = opening + receipts - payments | 1025 | 1025 | 0 | PASS |
| Trial Balance: Currentaccount.xlsx closing balance echo (EJ22) | 181215.43 | 181215.43 | 0 | PASS |
| Trial Balance: Savingaccount.xlsx closing balance echo (EJ23) | 10275 | 10275 | 0 | PASS |
| Trial Balance: Cashaccount.xlsx closing balance echo (EJ25) | 480 | 480 | 0 | PASS |
| Trial Balance: Creditcardaccount.xlsx closing balance echo (EJ24) | 1025 | 1025 | 0 | PASS |
| Published balance sheet: cash at bank = Trial Balance bank account aggregate | 192995.43 | 192995.43 | 0 | PASS |
| Published balance sheet: bank loans and overdraft = overdrawn statement accounts plus loans and finance leases due within one year | 11350 | 11350 | 0 | PASS |
| P&L Dec C4 = Sales.xlsx "a" net | 25333.33 | 25333.3333333333 | +0.0033333332976326346 | PASS |
| P&L Dec C5 = Sales.xlsx "b" net | 1800 | 1800 | 0 | PASS |
| P&L Dec C6 = Sales.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Dec C7 = Sales.xlsx "d" net | 700 | 700 | 0 | PASS |
| P&L Dec C8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Dec C34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Jan D4 = Sales.xlsx "a" net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L Jan D5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Jan D6 = Sales.xlsx "c" net | 1000 | 1000 | 0 | PASS |
| P&L Jan D7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Jan D8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Jan D34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Feb E4 = Sales.xlsx "a" net | 26533.33 | 26533.3333333333 | +0.0033333332976326346 | PASS |
| P&L Feb E5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Feb E6 = Sales.xlsx "c" net | 2000 | 2000 | 0 | PASS |
| P&L Feb E7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Feb E8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Feb E34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Mar F4 = Sales.xlsx "a" net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L Mar F5 = Sales.xlsx "b" net | 1800 | 1800 | 0 | PASS |
| P&L Mar F6 = Sales.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Mar F7 = Sales.xlsx "d" net | 700 | 700 | 0 | PASS |
| P&L Mar F8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Mar F34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Apr G4 = Sales.xlsx "a" net | 27133.33 | 27133.3333333333 | +0.0033333332976326346 | PASS |
| P&L Apr G5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Apr G6 = Sales.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Apr G7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Apr G8 = Sales.xlsx "g" net | 2500 | 2500 | 0 | PASS |
| P&L Apr G34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L May H4 = Sales.xlsx "a" net | 25033.33 | 25033.3333333333 | +0.0033333332976326346 | PASS |
| P&L May H5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L May H6 = Sales.xlsx "c" net | 1800 | 1800 | 0 | PASS |
| P&L May H7 = Sales.xlsx "d" net | 500 | 500 | 0 | PASS |
| P&L May H8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L May H34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Jun I4 = Sales.xlsx "a" net | 27133.33 | 27133.3333333333 | +0.0033333332976326346 | PASS |
| P&L Jun I5 = Sales.xlsx "b" net | 1800 | 1800 | 0 | PASS |
| P&L Jun I6 = Sales.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Jun I7 = Sales.xlsx "d" net | 700 | 700 | 0 | PASS |
| P&L Jun I8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Jun I34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Jul J4 = Sales.xlsx "a" net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L Jul J5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Jul J6 = Sales.xlsx "c" net | 3000 | 3000 | 0 | PASS |
| P&L Jul J7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Jul J8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Jul J34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Aug K4 = Sales.xlsx "a" net | 26533.33 | 26533.3333333333 | +0.0033333332976326346 | PASS |
| P&L Aug K5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Aug K6 = Sales.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Aug K7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Aug K8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Aug K34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Sep L4 = Sales.xlsx "a" net | 25633.33 | 25633.3333333333 | +0.0033333332976326346 | PASS |
| P&L Sep L5 = Sales.xlsx "b" net | 1800 | 1800 | 0 | PASS |
| P&L Sep L6 = Sales.xlsx "c" net | 1000 | 1000 | 0 | PASS |
| P&L Sep L7 = Sales.xlsx "d" net | 1100 | 1100 | 0 | PASS |
| P&L Sep L8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Sep L34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Oct M4 = Sales.xlsx "a" net | 26333.33 | 26333.3333333333 | +0.0033333332976326346 | PASS |
| P&L Oct M5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Oct M6 = Sales.xlsx "c" net | 1500 | 1500 | 0 | PASS |
| P&L Oct M7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Oct M8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Oct M34 = negated Sales.xlsx "o" net | 0 | 0 | 0 | PASS |
| P&L Nov N4 = Sales.xlsx "a" net | 25033.33 | 25033.3333333333 | +0.0033333332976326346 | PASS |
| P&L Nov N5 = Sales.xlsx "b" net | 800 | 800 | 0 | PASS |
| P&L Nov N6 = Sales.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Nov N7 = Sales.xlsx "d" net | 0 | 0 | 0 | PASS |
| P&L Nov N8 = Sales.xlsx "g" net | 0 | 0 | 0 | PASS |
| P&L Nov N34 = negated Sales.xlsx "o" net | 300 | 300 | 0 | PASS |
| P&L Dec C12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Dec C13 = Purchases.xlsx "o" net | 237.5 | 237.5 | 0 | PASS |
| P&L Dec C21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Dec C22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Dec C23 = Purchases.xlsx "t" net | 0 | 0 | 0 | PASS |
| P&L Dec C24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Dec C25 = Purchases.xlsx "m" net | 100 | 100 | 0 | PASS |
| P&L Dec C26 = Purchases.xlsx "u" net | 130.83 | 130.833333333333 | +0.003333333332989241 | PASS |
| P&L Dec C27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L Dec C28 = Purchases.xlsx "g" net | 112.5 | 112.5 | 0 | PASS |
| P&L Dec C29 = Purchases.xlsx "h" net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L Dec C30 = Purchases.xlsx "v" net | 508.25 | 508.25 | 0 | PASS |
| P&L Dec C31 = Purchases.xlsx "n" net | 1440 | 1440 | 0 | PASS |
| P&L Dec C32 = Purchases.xlsx "f" net | 150 | 150 | 0 | PASS |
| P&L Dec C33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Dec C37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Dec C38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Jan D12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Jan D13 = Purchases.xlsx "o" net | 207.5 | 207.5 | 0 | PASS |
| P&L Jan D21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Jan D22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Jan D23 = Purchases.xlsx "t" net | 150 | 150 | 0 | PASS |
| P&L Jan D24 = Purchases.xlsx "q" net | 200 | 200 | 0 | PASS |
| P&L Jan D25 = Purchases.xlsx "m" net | 0 | 0 | 0 | PASS |
| P&L Jan D26 = Purchases.xlsx "u" net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L Jan D27 = Purchases.xlsx "a" and "e" net | 500 | 500 | 0 | PASS |
| P&L Jan D28 = Purchases.xlsx "g" net | 127.5 | 127.5 | 0 | PASS |
| P&L Jan D29 = Purchases.xlsx "h" net | 126.67 | 126.666666666667 | -0.003333333333003452 | PASS |
| P&L Jan D30 = Purchases.xlsx "v" net | 564 | 564 | 0 | PASS |
| P&L Jan D31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Jan D32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Jan D33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Jan D37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Jan D38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Feb E12 = Purchases.xlsx "c" net | 4166.67 | 4166.66666666667 | -0.003333333330374444 | PASS |
| P&L Feb E13 = Purchases.xlsx "o" net | 237.5 | 237.5 | 0 | PASS |
| P&L Feb E21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Feb E22 = Purchases.xlsx "p" net | 300 | 300 | 0 | PASS |
| P&L Feb E23 = Purchases.xlsx "t" net | 0 | 0 | 0 | PASS |
| P&L Feb E24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Feb E25 = Purchases.xlsx "m" net | 0 | 0 | 0 | PASS |
| P&L Feb E26 = Purchases.xlsx "u" net | 120.83 | 120.833333333333 | +0.003333333333003452 | PASS |
| P&L Feb E27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L Feb E28 = Purchases.xlsx "g" net | 192.5 | 192.5 | 0 | PASS |
| P&L Feb E29 = Purchases.xlsx "h" net | 226.67 | 226.666666666667 | -0.003333333332989241 | PASS |
| P&L Feb E30 = Purchases.xlsx "v" net | 560 | 560 | 0 | PASS |
| P&L Feb E31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Feb E32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Feb E33 = Purchases.xlsx "l" net | 500 | 500 | 0 | PASS |
| P&L Feb E37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Feb E38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Mar F12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Mar F13 = Purchases.xlsx "o" net | 207.5 | 207.5 | 0 | PASS |
| P&L Mar F21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Mar F22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Mar F23 = Purchases.xlsx "t" net | 100 | 100 | 0 | PASS |
| P&L Mar F24 = Purchases.xlsx "q" net | 400 | 400 | 0 | PASS |
| P&L Mar F25 = Purchases.xlsx "m" net | 150 | 150 | 0 | PASS |
| P&L Mar F26 = Purchases.xlsx "u" net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L Mar F27 = Purchases.xlsx "a" and "e" net | 400 | 400 | 0 | PASS |
| P&L Mar F28 = Purchases.xlsx "g" net | 132.5 | 132.5 | 0 | PASS |
| P&L Mar F29 = Purchases.xlsx "h" net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L Mar F30 = Purchases.xlsx "v" net | 490.25 | 490.25 | 0 | PASS |
| P&L Mar F31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Mar F32 = Purchases.xlsx "f" net | 150 | 150 | 0 | PASS |
| P&L Mar F33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Mar F37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Mar F38 = Purchases.xlsx "z" net | 3000 | 3000 | 0 | PASS |
| P&L Apr G12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Apr G13 = Purchases.xlsx "o" net | 237.5 | 237.5 | 0 | PASS |
| P&L Apr G21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Apr G22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Apr G23 = Purchases.xlsx "t" net | 0 | 0 | 0 | PASS |
| P&L Apr G24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Apr G25 = Purchases.xlsx "m" net | 200 | 200 | 0 | PASS |
| P&L Apr G26 = Purchases.xlsx "u" net | 135.83 | 135.833333333333 | +0.003333333332989241 | PASS |
| P&L Apr G27 = Purchases.xlsx "a" and "e" net | 291.67 | 291.666666666667 | -0.003333333332989241 | PASS |
| P&L Apr G28 = Purchases.xlsx "g" net | 112.5 | 112.5 | 0 | PASS |
| P&L Apr G29 = Purchases.xlsx "h" net | 116.67 | 116.666666666667 | -0.003333333333003452 | PASS |
| P&L Apr G30 = Purchases.xlsx "v" net | 508.25 | 508.25 | 0 | PASS |
| P&L Apr G31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Apr G32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Apr G33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Apr G37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Apr G38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L May H12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L May H13 = Purchases.xlsx "o" net | 207.5 | 207.5 | 0 | PASS |
| P&L May H21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L May H22 = Purchases.xlsx "p" net | 250 | 250 | 0 | PASS |
| P&L May H23 = Purchases.xlsx "t" net | 80 | 80 | 0 | PASS |
| P&L May H24 = Purchases.xlsx "q" net | 300 | 300 | 0 | PASS |
| P&L May H25 = Purchases.xlsx "m" net | 0 | 0 | 0 | PASS |
| P&L May H26 = Purchases.xlsx "u" net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L May H27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L May H28 = Purchases.xlsx "g" net | 122.5 | 122.5 | 0 | PASS |
| P&L May H29 = Purchases.xlsx "h" net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L May H30 = Purchases.xlsx "v" net | 602 | 602 | 0 | PASS |
| P&L May H31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L May H32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L May H33 = Purchases.xlsx "l" net | 1258 | 1258 | 0 | PASS |
| P&L May H37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L May H38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Jun I12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Jun I13 = Purchases.xlsx "o" net | 237.5 | 237.5 | 0 | PASS |
| P&L Jun I21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Jun I22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Jun I23 = Purchases.xlsx "t" net | 0 | 0 | 0 | PASS |
| P&L Jun I24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Jun I25 = Purchases.xlsx "m" net | 80 | 80 | 0 | PASS |
| P&L Jun I26 = Purchases.xlsx "u" net | 125.83 | 125.833333333333 | +0.003333333333003452 | PASS |
| P&L Jun I27 = Purchases.xlsx "a" and "e" net | 2500 | 2500 | 0 | PASS |
| P&L Jun I28 = Purchases.xlsx "g" net | 112.5 | 112.5 | 0 | PASS |
| P&L Jun I29 = Purchases.xlsx "h" net | 176.67 | 176.666666666667 | -0.003333333332989241 | PASS |
| P&L Jun I30 = Purchases.xlsx "v" net | 512.75 | 512.75 | 0 | PASS |
| P&L Jun I31 = Purchases.xlsx "n" net | 360 | 360 | 0 | PASS |
| P&L Jun I32 = Purchases.xlsx "f" net | 150 | 150 | 0 | PASS |
| P&L Jun I33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Jun I37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Jun I38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Jul J12 = Purchases.xlsx "c" net | 2500 | 2500 | 0 | PASS |
| P&L Jul J13 = Purchases.xlsx "o" net | 207.5 | 207.5 | 0 | PASS |
| P&L Jul J21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Jul J22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Jul J23 = Purchases.xlsx "t" net | 200 | 200 | 0 | PASS |
| P&L Jul J24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Jul J25 = Purchases.xlsx "m" net | 0 | 0 | 0 | PASS |
| P&L Jul J26 = Purchases.xlsx "u" net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L Jul J27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L Jul J28 = Purchases.xlsx "g" net | 137.5 | 137.5 | 0 | PASS |
| P&L Jul J29 = Purchases.xlsx "h" net | 136.67 | 136.666666666667 | -0.003333333332989241 | PASS |
| P&L Jul J30 = Purchases.xlsx "v" net | 551 | 551 | 0 | PASS |
| P&L Jul J31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Jul J32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Jul J33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Jul J37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Jul J38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Aug K12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Aug K13 = Purchases.xlsx "o" net | 237.5 | 237.5 | 0 | PASS |
| P&L Aug K21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Aug K22 = Purchases.xlsx "p" net | 350 | 350 | 0 | PASS |
| P&L Aug K23 = Purchases.xlsx "t" net | 0 | 0 | 0 | PASS |
| P&L Aug K24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Aug K25 = Purchases.xlsx "m" net | 0 | 0 | 0 | PASS |
| P&L Aug K26 = Purchases.xlsx "u" net | 115.83 | 115.833333333333 | +0.003333333333003452 | PASS |
| P&L Aug K27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L Aug K28 = Purchases.xlsx "g" net | 212.5 | 212.5 | 0 | PASS |
| P&L Aug K29 = Purchases.xlsx "h" net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L Aug K30 = Purchases.xlsx "v" net | 519.5 | 519.5 | 0 | PASS |
| P&L Aug K31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Aug K32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Aug K33 = Purchases.xlsx "l" net | 417 | 417 | 0 | PASS |
| P&L Aug K37 = Purchases.xlsx "y" net | 500 | 500 | 0 | PASS |
| P&L Aug K38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Sep L12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Sep L13 = Purchases.xlsx "o" net | 207.5 | 207.5 | 0 | PASS |
| P&L Sep L21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Sep L22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Sep L23 = Purchases.xlsx "t" net | 150 | 150 | 0 | PASS |
| P&L Sep L24 = Purchases.xlsx "q" net | 150 | 150 | 0 | PASS |
| P&L Sep L25 = Purchases.xlsx "m" net | 120 | 120 | 0 | PASS |
| P&L Sep L26 = Purchases.xlsx "u" net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L Sep L27 = Purchases.xlsx "a" and "e" net | 400 | 400 | 0 | PASS |
| P&L Sep L28 = Purchases.xlsx "g" net | 127.5 | 127.5 | 0 | PASS |
| P&L Sep L29 = Purchases.xlsx "h" net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L Sep L30 = Purchases.xlsx "v" net | 538.25 | 538.25 | 0 | PASS |
| P&L Sep L31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Sep L32 = Purchases.xlsx "f" net | 150 | 150 | 0 | PASS |
| P&L Sep L33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Sep L37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Sep L38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Oct M12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Oct M13 = Purchases.xlsx "o" net | 237.5 | 237.5 | 0 | PASS |
| P&L Oct M21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Oct M22 = Purchases.xlsx "p" net | 0 | 0 | 0 | PASS |
| P&L Oct M23 = Purchases.xlsx "t" net | 0 | 0 | 0 | PASS |
| P&L Oct M24 = Purchases.xlsx "q" net | 300 | 300 | 0 | PASS |
| P&L Oct M25 = Purchases.xlsx "m" net | 300 | 300 | 0 | PASS |
| P&L Oct M26 = Purchases.xlsx "u" net | 110.83 | 110.833333333333 | +0.003333333333003452 | PASS |
| P&L Oct M27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L Oct M28 = Purchases.xlsx "g" net | 112.5 | 112.5 | 0 | PASS |
| P&L Oct M29 = Purchases.xlsx "h" net | 306.67 | 306.666666666667 | -0.003333333332989241 | PASS |
| P&L Oct M30 = Purchases.xlsx "v" net | 501.5 | 501.5 | 0 | PASS |
| P&L Oct M31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Oct M32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Oct M33 = Purchases.xlsx "l" net | 250 | 250 | 0 | PASS |
| P&L Oct M37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Oct M38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Nov N12 = Purchases.xlsx "c" net | 0 | 0 | 0 | PASS |
| P&L Nov N13 = Purchases.xlsx "o" net | 207.5 | 207.5 | 0 | PASS |
| P&L Nov N21 = Purchases.xlsx "r" net | 1000 | 1000 | 0 | PASS |
| P&L Nov N22 = Purchases.xlsx "p" net | 300 | 300 | 0 | PASS |
| P&L Nov N23 = Purchases.xlsx "t" net | 120 | 120 | 0 | PASS |
| P&L Nov N24 = Purchases.xlsx "q" net | 0 | 0 | 0 | PASS |
| P&L Nov N25 = Purchases.xlsx "m" net | 0 | 0 | 0 | PASS |
| P&L Nov N26 = Purchases.xlsx "u" net | 95.83 | 95.8333333333333 | +0.00333333333330188 | PASS |
| P&L Nov N27 = Purchases.xlsx "a" and "e" net | 0 | 0 | 0 | PASS |
| P&L Nov N28 = Purchases.xlsx "g" net | 132.5 | 132.5 | 0 | PASS |
| P&L Nov N29 = Purchases.xlsx "h" net | 76.67 | 76.6666666666667 | -0.00333333333330188 | PASS |
| P&L Nov N30 = Purchases.xlsx "v" net | 578.5 | 578.5 | 0 | PASS |
| P&L Nov N31 = Purchases.xlsx "n" net | 0 | 0 | 0 | PASS |
| P&L Nov N32 = Purchases.xlsx "f" net | 0 | 0 | 0 | PASS |
| P&L Nov N33 = Purchases.xlsx "l" net | 375 | 375 | 0 | PASS |
| P&L Nov N37 = Purchases.xlsx "y" net | 0 | 0 | 0 | PASS |
| P&L Nov N38 = Purchases.xlsx "z" net | 0 | 0 | 0 | PASS |
| P&L Dec turnover = Sales.xlsx Dec net less bad debts and asset sales | 27833.3333333333 | 27833.3333333333 | 0 | PASS |
| P&L Dec expense lines = Purchases.xlsx Dec net less materials, wages and asset purchases | 4005.75 | 4005.75 | 0 | PASS |
| P&L Jan turnover = Sales.xlsx Jan net less bad debts and asset sales | 27433.3333333333 | 27433.3333333333 | 0 | PASS |
| P&L Jan expense lines = Purchases.xlsx Jan net less materials, wages and asset purchases | 3221.5 | 3221.5 | 0 | PASS |
| P&L Feb turnover = Sales.xlsx Feb net less bad debts and asset sales | 29333.3333333333 | 29333.3333333333 | 0 | PASS |
| P&L Feb expense lines = Purchases.xlsx Feb net less materials, wages and asset purchases | 7304.166666666701 | 7304.16666666667 | -3.092281986027956e-11 | PASS |
| P&L Mar turnover = Sales.xlsx Mar net less bad debts and asset sales | 28133.3333333333 | 28133.3333333333 | 0 | PASS |
| P&L Mar expense lines = Purchases.xlsx Mar net less materials, wages and asset purchases | 6452.75 | 6452.75 | 0 | PASS |
| P&L Apr turnover = Sales.xlsx Apr net less bad debts and asset sales | 30433.3333333333 | 30433.3333333333 | 0 | PASS |
| P&L Apr expense lines = Purchases.xlsx Apr net less materials, wages and asset purchases | 2852.4166666666697 | 2852.416666666667 | -2.7284841053187847e-12 | PASS |
| P&L May turnover = Sales.xlsx May net less bad debts and asset sales | 28133.3333333333 | 28133.3333333333 | 0 | PASS |
| P&L May expense lines = Purchases.xlsx May net less materials, wages and asset purchases | 3992.5 | 3992.4999999999995 | -4.547473508864641e-13 | PASS |
| P&L Jun turnover = Sales.xlsx Jun net less bad debts and asset sales | 29633.3333333333 | 29633.3333333333 | 0 | PASS |
| P&L Jun expense lines = Purchases.xlsx Jun net less materials, wages and asset purchases | 5505.25 | 5505.25 | 0 | PASS |
| P&L Jul turnover = Sales.xlsx Jul net less bad debts and asset sales | 29433.3333333333 | 29433.3333333333 | 0 | PASS |
| P&L Jul expense lines = Purchases.xlsx Jul net less materials, wages and asset purchases | 5078.5 | 5078.500000000001 | +9.094947017729282e-13 | PASS |
| P&L Aug turnover = Sales.xlsx Aug net less bad debts and asset sales | 27333.3333333333 | 27333.3333333333 | 0 | PASS |
| P&L Aug expense lines = Purchases.xlsx Aug net less materials, wages and asset purchases | 3429 | 3429 | 0 | PASS |
| P&L Sep turnover = Sales.xlsx Sep net less bad debts and asset sales | 29533.3333333333 | 29533.3333333333 | 0 | PASS |
| P&L Sep expense lines = Purchases.xlsx Sep net less materials, wages and asset purchases | 3265.75 | 3265.7499999999995 | -4.547473508864641e-13 | PASS |
| P&L Oct turnover = Sales.xlsx Oct net less bad debts and asset sales | 28633.3333333333 | 28633.3333333333 | 0 | PASS |
| P&L Oct expense lines = Purchases.xlsx Oct net less materials, wages and asset purchases | 3119 | 3119 | 0 | PASS |
| P&L Nov turnover = Sales.xlsx Nov net less bad debts and asset sales | 25833.3333333333 | 25833.3333333333 | 0 | PASS |
| P&L Nov expense lines = Purchases.xlsx Nov net less materials, wages and asset purchases | 2886 | 2886 | 0 | PASS |
| Journals: each code's year total agrees with its months and with the trial balance (row 16, from column L) | 0 | 0 | 0 | PASS |
| Journals: every line's code has a column (J16) | 0 | 0 | 0 | PASS |
| Payslips calendar: the payroll year opens on 6 April | 6 April | 6 April 2027 |  | PASS |
| Payslips calendar: payroll month 1 opens on the first day of tax week 1 | 46483 | 46483 | 0 | PASS |
| Payslips calendar: payroll month 1 opens tax week 1 | 1 | 1 | 0 | PASS |
| Payslips calendar: payroll month 1 names the Dec tab | Dec | Dec |  | PASS |
| Payslips calendar: payroll month 2 opens on the first day of tax week 5 | 46509 | 46509 | 0 | PASS |
| Payslips calendar: payroll month 2 opens tax week 5 | 5 | 5 | 0 | PASS |
| Payslips calendar: payroll month 2 names the Jan tab | Jan | Jan |  | PASS |
| Payslips calendar: payroll month 3 opens on the first day of tax week 9 | 46537 | 46537 | 0 | PASS |
| Payslips calendar: payroll month 3 opens tax week 9 | 9 | 9 | 0 | PASS |
| Payslips calendar: payroll month 3 names the Feb tab | Feb | Feb |  | PASS |
| Payslips calendar: payroll month 4 opens on the first day of tax week 14 | 46572 | 46572 | 0 | PASS |
| Payslips calendar: payroll month 4 opens tax week 14 | 14 | 14 | 0 | PASS |
| Payslips calendar: payroll month 4 names the Mar tab | Mar | Mar |  | PASS |
| Payslips calendar: payroll month 5 opens on the first day of tax week 18 | 46600 | 46600 | 0 | PASS |
| Payslips calendar: payroll month 5 opens tax week 18 | 18 | 18 | 0 | PASS |
| Payslips calendar: payroll month 5 names the Apr tab | Apr | Apr |  | PASS |
| Payslips calendar: payroll month 6 opens on the first day of tax week 22 | 46628 | 46628 | 0 | PASS |
| Payslips calendar: payroll month 6 opens tax week 22 | 22 | 22 | 0 | PASS |
| Payslips calendar: payroll month 6 names the May tab | May | May |  | PASS |
| Payslips calendar: payroll month 7 opens on the first day of tax week 27 | 46663 | 46663 | 0 | PASS |
| Payslips calendar: payroll month 7 opens tax week 27 | 27 | 27 | 0 | PASS |
| Payslips calendar: payroll month 7 names the Jun tab | Jun | Jun |  | PASS |
| Payslips calendar: payroll month 8 opens on the first day of tax week 31 | 46691 | 46691 | 0 | PASS |
| Payslips calendar: payroll month 8 opens tax week 31 | 31 | 31 | 0 | PASS |
| Payslips calendar: payroll month 8 names the Jul tab | Jul | Jul |  | PASS |
| Payslips calendar: payroll month 9 opens on the first day of tax week 35 | 46719 | 46719 | 0 | PASS |
| Payslips calendar: payroll month 9 opens tax week 35 | 35 | 35 | 0 | PASS |
| Payslips calendar: payroll month 9 names the Aug tab | Aug | Aug |  | PASS |
| Payslips calendar: payroll month 10 opens on the first day of tax week 40 | 46754 | 46754 | 0 | PASS |
| Payslips calendar: payroll month 10 opens tax week 40 | 40 | 40 | 0 | PASS |
| Payslips calendar: payroll month 10 names the Sep tab | Sep | Sep |  | PASS |
| Payslips calendar: payroll month 11 opens on the first day of tax week 44 | 46782 | 46782 | 0 | PASS |
| Payslips calendar: payroll month 11 opens tax week 44 | 44 | 44 | 0 | PASS |
| Payslips calendar: payroll month 11 names the Oct tab | Oct | Oct |  | PASS |
| Payslips calendar: payroll month 12 opens on the first day of tax week 48 | 46810 | 46810 | 0 | PASS |
| Payslips calendar: payroll month 12 opens tax week 48 | 48 | 48 | 0 | PASS |
| Payslips calendar: payroll month 12 names the Nov tab | Nov | Nov |  | PASS |
| Payslips calendar: the payroll months are numbered one to twelve in order | 0 | 0 | 0 | PASS |
| Payslips calendar: every payroll month opens on its own first week | 12 | 12 | 0 | PASS |
| Payslips!Payment B4 tax month 1 ends on the last day of Apr | 46507 | 46507 | 0 | PASS |
| Payslips!Payment C4 tax month 1 is due on the 22nd after it | 46529 | 46529 | 0 | PASS |
| Payslips!Payment B5 tax month 2 ends on the last day of May | 46538 | 46538 | 0 | PASS |
| Payslips!Payment C5 tax month 2 is due on the 22nd after it | 46560 | 46560 | 0 | PASS |
| Payslips!Payment B6 tax month 3 ends on the last day of Jun | 46568 | 46568 | 0 | PASS |
| Payslips!Payment C6 tax month 3 is due on the 22nd after it | 46590 | 46590 | 0 | PASS |
| Payslips!Payment B7 tax month 4 ends on the last day of Jul | 46599 | 46599 | 0 | PASS |
| Payslips!Payment C7 tax month 4 is due on the 22nd after it | 46621 | 46621 | 0 | PASS |
| Payslips!Payment B8 tax month 5 ends on the last day of Aug | 46630 | 46630 | 0 | PASS |
| Payslips!Payment C8 tax month 5 is due on the 22nd after it | 46652 | 46652 | 0 | PASS |
| Payslips!Payment B9 tax month 6 ends on the last day of Sep | 46660 | 46660 | 0 | PASS |
| Payslips!Payment C9 tax month 6 is due on the 22nd after it | 46682 | 46682 | 0 | PASS |
| Payslips!Payment B10 tax month 7 ends on the last day of Oct | 46691 | 46691 | 0 | PASS |
| Payslips!Payment C10 tax month 7 is due on the 22nd after it | 46713 | 46713 | 0 | PASS |
| Payslips!Payment B11 tax month 8 ends on the last day of Nov | 46721 | 46721 | 0 | PASS |
| Payslips!Payment C11 tax month 8 is due on the 22nd after it | 46743 | 46743 | 0 | PASS |
| Payslips!Payment B12 tax month 9 ends on the last day of Dec | 46752 | 46752 | 0 | PASS |
| Payslips!Payment C12 tax month 9 is due on the 22nd after it | 46774 | 46774 | 0 | PASS |
| Payslips!Payment B13 tax month 10 ends on the last day of Jan | 46783 | 46783 | 0 | PASS |
| Payslips!Payment C13 tax month 10 is due on the 22nd after it | 46805 | 46805 | 0 | PASS |
| Payslips!Payment B14 tax month 11 ends on the last day of Feb | 46812 | 46812 | 0 | PASS |
| Payslips!Payment C14 tax month 11 is due on the 22nd after it | 46834 | 46834 | 0 | PASS |
| Payslips!Payment B15 tax month 12 ends on the last day of Mar | 46843 | 46843 | 0 | PASS |
| Payslips!Payment C15 tax month 12 is due on the 22nd after it | 46865 | 46865 | 0 | PASS |
| Payslips!Dec K49 the monthly payroll opens in the accounting period's Dec | 46357 | 46357 | 0 | PASS |
| Payslips!Jan K49 the monthly payroll opens in the accounting period's Jan | 46388 | 46388 | 0 | PASS |
| Payslips!Feb K59 the monthly payroll opens in the accounting period's Feb | 46419 | 46419 | 0 | PASS |
| Payslips!Mar K49 the monthly payroll opens in the accounting period's Mar | 46447 | 46447 | 0 | PASS |
| Payslips!Apr K49 the monthly payroll opens in the accounting period's Apr | 46478 | 46478 | 0 | PASS |
| Payslips!May K59 the monthly payroll opens in the accounting period's May | 46508 | 46508 | 0 | PASS |
| Payslips!Jun K49 the monthly payroll opens in the accounting period's Jun | 46539 | 46539 | 0 | PASS |
| Payslips!Jul K49 the monthly payroll opens in the accounting period's Jul | 46569 | 46569 | 0 | PASS |
| Payslips!Aug K59 the monthly payroll opens in the accounting period's Aug | 46600 | 46600 | 0 | PASS |
| Payslips!Sep K49 the monthly payroll opens in the accounting period's Sep | 46631 | 46631 | 0 | PASS |
| Payslips!Oct K49 the monthly payroll opens in the accounting period's Oct | 46661 | 46661 | 0 | PASS |
| Payslips!Nov K69 the monthly payroll opens in the accounting period's Nov | 46692 | 46692 | 0 | PASS |
| WagesInterface employees Dec C4 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Dec D4 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Dec E4 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Dec H4 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Dec C17 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Dec D17 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Dec E17 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Dec H17 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Dec D12 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Dec E12 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Dec I12 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D12 NI due is the Dec tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E12 income tax due is the Dec tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I12 total payable is the Dec tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Jan C5 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Jan D5 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Jan E5 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Jan H5 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Jan C18 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Jan D18 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Jan E18 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Jan H18 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Jan D13 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Jan E13 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Jan I13 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D13 NI due is the Jan tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E13 income tax due is the Jan tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I13 total payable is the Jan tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Feb C6 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Feb D6 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Feb E6 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Feb H6 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Feb C19 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Feb D19 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Feb E19 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Feb H19 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Feb D14 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Feb E14 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Feb I14 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D14 NI due is the Feb tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E14 income tax due is the Feb tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I14 total payable is the Feb tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Mar C7 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Mar D7 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Mar E7 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Mar H7 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Mar C20 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Mar D20 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Mar E20 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Mar H20 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Mar D15 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Mar E15 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Mar I15 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D15 NI due is the Mar tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E15 income tax due is the Mar tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I15 total payable is the Mar tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Apr C8 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Apr D8 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Apr E8 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Apr H8 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Apr C21 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Apr D21 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Apr E21 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Apr H21 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Apr D4 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Apr E4 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Apr I4 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D4 NI due is the Apr tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E4 income tax due is the Apr tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I4 total payable is the Apr tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees May C9 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees May D9 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees May E9 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees May H9 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors May C22 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors May D22 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors May E22 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors May H22 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment May D5 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment May E5 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment May I5 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D5 NI due is the May tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E5 income tax due is the May tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I5 total payable is the May tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Jun C10 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Jun D10 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Jun E10 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Jun H10 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Jun C23 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Jun D23 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Jun E23 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Jun H23 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Jun D6 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Jun E6 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Jun I6 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D6 NI due is the Jun tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E6 income tax due is the Jun tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I6 total payable is the Jun tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Jul C11 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Jul D11 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Jul E11 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Jul H11 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Jul C24 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Jul D24 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Jul E24 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Jul H24 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Jul D7 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Jul E7 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Jul I7 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D7 NI due is the Jul tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E7 income tax due is the Jul tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I7 total payable is the Jul tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Aug C12 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Aug D12 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Aug E12 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Aug H12 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Aug C25 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Aug D25 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Aug E25 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Aug H25 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Aug D8 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Aug E8 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Aug I8 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D8 NI due is the Aug tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E8 income tax due is the Aug tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I8 total payable is the Aug tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Sep C13 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Sep D13 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Sep E13 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Sep H13 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Sep C26 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Sep D26 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Sep E26 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Sep H26 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Sep D9 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Sep E9 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Sep I9 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D9 NI due is the Sep tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E9 income tax due is the Sep tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I9 total payable is the Sep tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Oct C14 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Oct D14 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Oct E14 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Oct H14 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Oct C27 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Oct D27 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Oct E27 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Oct H27 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Oct D10 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Oct E10 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Oct I10 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D10 NI due is the Oct tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E10 income tax due is the Oct tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I10 total payable is the Oct tab's own | 1673.2 | 1673.2 | 0 | PASS |
| WagesInterface employees Nov C15 gross pay | 5700 | 5700 | 0 | PASS |
| WagesInterface employees Nov D15 income tax | 800 | 800 | 0 | PASS |
| WagesInterface employees Nov E15 employee NI | 296 | 296 | 0 | PASS |
| WagesInterface employees Nov H15 employer NI | 570 | 570 | 0 | PASS |
| WagesInterface directors Nov C28 gross pay | 1048 | 1048 | 0 | PASS |
| WagesInterface directors Nov D28 income tax | 0 | 0 | 0 | PASS |
| WagesInterface directors Nov E28 employee NI | 0 | 0 | 0 | PASS |
| WagesInterface directors Nov H28 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Payment Nov D11 NI due | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment Nov E11 income tax due | 800 | 800 | 0 | PASS |
| Payslips!Payment Nov I11 total amount payable | 1673.2 | 1673.2 | 0 | PASS |
| Payslips!Payment D11 NI due is the Nov tab's own | 873.2 | 873.2 | 0 | PASS |
| Payslips!Payment E11 income tax due is the Nov tab's own | 800 | 800 | 0 | PASS |
| Payslips!Payment I11 total payable is the Nov tab's own | 1673.2 | 1673.2 | 0 | PASS |
| Payslips print: the page reads the Jan tab | Jan | Jan |  | PASS |
| Payslips print: the block the page reads is a monthly payroll | MONTHLY PAYROLL | MONTHLY PAYROLL |  | PASS |
| Payslips print: the period printed is payroll month 2 | 2 | 2 | 0 | PASS |
| Payslips print: the period ends the day the scenario paid that month's wages | 46418 | 46418 | 0 | PASS |
| Payslips print: the page's join to the employee's line carries their payroll number | 1 | 1 | 0 | PASS |
| Payslips print: gross pay is the pay the scenario recorded | 3500 | 3500 | 0 | PASS |
| Payslips print: income tax is the tax the scenario recorded | 530 | 530 | 0 | PASS |
| Payslips print: national insurance is the employee NI the scenario recorded | 200 | 200 | 0 | PASS |
| Payslips print: net pay is the net pay the scenario recorded | 2770 | 2770 | 0 | PASS |
| Payslips print: gross pay to date is every month printed so far | 7000 | 7000 | 0 | PASS |
| Payslips print: income tax to date is every month printed so far | 1060 | 1060 | 0 | PASS |
| Payslips print: national insurance to date is every month printed so far | 400 | 400 | 0 | PASS |
| Payslips print: net pay to date is every month printed so far | 5540 | 5540 | 0 | PASS |
| Payslips print: the payment date is the day the scenario paid that month's wages | 46418 | 46418 | 0 | PASS |
| Payslips!Mar F51 employee name | Alice Johnson | Alice Johnson |  | PASS |
| Payslips!Mar M51 gross pay | 3500 | 3500 | 0 | PASS |
| Payslips!Mar N51 income tax | 530 | 530 | 0 | PASS |
| Payslips!Mar O51 employee NI | 200 | 200 | 0 | PASS |
| Payslips!Mar R51 net pay | 2770 | 2770 | 0 | PASS |
| Payslips!Mar T51 employer NI | 382.5 | 382.5 | 0 | PASS |
| Payslips!Mar S51 reference | PAY-EMP001-2025-07 | PAY-EMP001-2025-07 |  | PASS |
| Payslips!Mar F52 employee name | Bob Williams | Bob Williams |  | PASS |
| Payslips!Mar M52 gross pay | 2200 | 2200 | 0 | PASS |
| Payslips!Mar N52 income tax | 270 | 270 | 0 | PASS |
| Payslips!Mar O52 employee NI | 96 | 96 | 0 | PASS |
| Payslips!Mar R52 net pay | 1834 | 1834 | 0 | PASS |
| Payslips!Mar T52 employer NI | 187.5 | 187.5 | 0 | PASS |
| Payslips!Mar S52 reference | PAY-EMP002-2025-07 | PAY-EMP002-2025-07 |  | PASS |
| Payslips!Mar F53 employee name | Carol Smith | Carol Smith |  | PASS |
| Payslips!Mar M53 gross pay | 1048 | 1048 | 0 | PASS |
| Payslips!Mar N53 income tax | 0 | 0 | 0 | PASS |
| Payslips!Mar O53 employee NI | 0 | 0 | 0 | PASS |
| Payslips!Mar R53 net pay | 1048 | 1048 | 0 | PASS |
| Payslips!Mar T53 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Mar S53 reference | PAY-EMP003-2025-07 | PAY-EMP003-2025-07 |  | PASS |
| Payslips!Mar M49 wages paid date | 46477 | 46477 | 0 | PASS |
| Payslips!Apr F51 employee name | Alice Johnson | Alice Johnson |  | PASS |
| Payslips!Apr M51 gross pay | 3500 | 3500 | 0 | PASS |
| Payslips!Apr N51 income tax | 530 | 530 | 0 | PASS |
| Payslips!Apr O51 employee NI | 200 | 200 | 0 | PASS |
| Payslips!Apr R51 net pay | 2770 | 2770 | 0 | PASS |
| Payslips!Apr T51 employer NI | 382.5 | 382.5 | 0 | PASS |
| Payslips!Apr S51 reference | PAY-EMP001-2025-08 | PAY-EMP001-2025-08 |  | PASS |
| Payslips!Apr F52 employee name | Bob Williams | Bob Williams |  | PASS |
| Payslips!Apr M52 gross pay | 2200 | 2200 | 0 | PASS |
| Payslips!Apr N52 income tax | 270 | 270 | 0 | PASS |
| Payslips!Apr O52 employee NI | 96 | 96 | 0 | PASS |
| Payslips!Apr R52 net pay | 1834 | 1834 | 0 | PASS |
| Payslips!Apr T52 employer NI | 187.5 | 187.5 | 0 | PASS |
| Payslips!Apr S52 reference | PAY-EMP002-2025-08 | PAY-EMP002-2025-08 |  | PASS |
| Payslips!Apr F53 employee name | Carol Smith | Carol Smith |  | PASS |
| Payslips!Apr M53 gross pay | 1048 | 1048 | 0 | PASS |
| Payslips!Apr N53 income tax | 0 | 0 | 0 | PASS |
| Payslips!Apr O53 employee NI | 0 | 0 | 0 | PASS |
| Payslips!Apr R53 net pay | 1048 | 1048 | 0 | PASS |
| Payslips!Apr T53 employer NI | 7.2 | 7.2 | 0 | PASS |
| Payslips!Apr S53 reference | PAY-EMP003-2025-08 | PAY-EMP003-2025-08 |  | PASS |
| Payslips!Apr M49 wages paid date | 46507 | 46507 | 0 | PASS |
| Payslips!Mar F11 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Mar F12 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Mar F13 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Mar F14 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Mar F15 weekly employee line (every employee here pays monthly) |  |  |  | PASS |
| Payslips!Mar T41 period total (no weekly employer NI to bring forward) | 0 | 0 | 0 | PASS |
| Payslips!Apr H11 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr I11 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr J11 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr L11 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr M11 brought forward (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Apr H12 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr I12 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr J12 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr L12 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr K12 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr M12 brought forward (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Apr H13 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr I13 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr J13 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr L13 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr K13 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr M13 brought forward (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Apr H14 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr I14 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr J14 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr L14 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr K14 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr M14 brought forward (no weekly cycle carried over) |  |  |  | PASS |
| Payslips!Apr H15 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr I15 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr J15 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr L15 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr K15 brought forward (no weekly cycle carried over) | 0 | 0 | 0 | PASS |
| Payslips!Apr M15 brought forward (no weekly cycle carried over) |  |  |  | PASS |
| MnthP&L: PAYE Wages + Non-PAYE Employee (B18) = employees' gross pay + Purchases w-coded net | 69200 | 69200 | 0 | PASS |
| MnthP&L: Directors Wages (B19) = directors' gross pay + Purchases d-coded net | 17576 | 17576 | 0 | PASS |
| MnthP&L: Employers National Insurance (B20) = payroll employer NI | 6926.399999999999 | 6926.4 | +9.094947017729282e-13 | PASS |
| Trial Balance: PAYE/NI creditor first-month movement (L34) = that month's payroll tax due | -1673.2 | -1673.2 | 0 | PASS |
| Admin G5: annual investment allowance | 100 | 100 | 0 | PASS |
| Admin G7: annual investment allowance (new assets) | 100 | 100 | 0 | PASS |
| Admin G6: writing down allowance | 12.67 | 12.67 | 0 | PASS |
| Admin G8: writing down allowance (new assets) | 12.67 | 12.67 | 0 | PASS |
| Admin G15: depreciation rate, land and property | 0 | 0 | 0 | PASS |
| Admin G16: depreciation rate, plant and machinery | 0.1 | 0.1 | 0 | PASS |
| Admin G17: depreciation rate, fixtures and fittings | 0.2 | 0.2 | 0 | PASS |
| Admin G18: depreciation rate, computer equipment | 0.33 | 0.33 | 0 | PASS |
| Admin G19: depreciation rate, motor vehicles | 0.25 | 0.25 | 0 | PASS |
| Admin N16: mileage higher rate limit | 10000 | 10000 | 0 | PASS |
| Admin O16: mileage higher rate pence | 0.55 | 0.55 | 0 | PASS |
| Admin N17: mileage lower rate start | 10001 | 10001 | 0 | PASS |
| Admin O17: mileage lower rate pence | 0.25 | 0.25 | 0 | PASS |
| Admin M19: standard VAT rate | 20 | 20 | 0 | PASS |
| Admin M21: standard VAT rate (second period) | 20 | 20 | 0 | PASS |
| Admin P14: number of associated companies | 0 | 0 | 0 | PASS |
| Opening accounts: franked investment income = the distributions the scenario received | 20000 | 20000 | 0 | PASS |
| Admin: year-end seed = the package's own year end | 46721 | 46721 | 0 | PASS |
| Admin: year-end seed drives the accounting period anchor | 46721 | 46721 | 0 | PASS |
| Published P&L: year end = Admin year-end seed | 46721 | 46721 | 0 | PASS |
| Published balance sheet: date = Admin year-end seed | 46721 | 46721 | 0 | PASS |
| Fixed asset note: year end = Admin year-end seed | 46721 | 46721 | 0 | PASS |
| Admin: accounting period is twelve months | 365 | 365 | 0 | PASS |
| Admin: first financial year row starts at the accounting period start | 46357 | 46357 | 0 | PASS |
| Admin: second financial year row starts the day the first one ends | 46478 | 46478 | 0 | PASS |
| Admin: second financial year row ends at the year end | 46721 | 46721 | 0 | PASS |
| CT: working sheet heading starts at the accounting period start | 46357 | 46357 | 0 | PASS |
| CT: working sheet heading ends at the year end | 46721 | 46721 | 0 | PASS |
| CT: the two tax rows span the accounting period | 365 | 365 | 0 | PASS |
| CT600: return period starts at the accounting period start | 46357 | 46357 | 0 | PASS |
| CT600: return period ends at the year end | 46721 | 46721 | 0 | PASS |
| Expenses form Month 01: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 02: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 03: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 04: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 05: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 06: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 07: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 08: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 09: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 10: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 11: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Expenses form Month 12: mileage rate = tax data | 0.55 | 0.55 | 0 | PASS |
| Fixed asset note: depreciation rate, land and property | 0 | 0 | 0 | PASS |
| Fixed asset note: depreciation rate, plant and machinery | 0.1 | 0.1 | 0 | PASS |
| Fixed asset note: depreciation rate, fixtures and fittings | 0.2 | 0.2 | 0 | PASS |
| Fixed asset note: depreciation rate, computer equipment | 0.33 | 0.33 | 0 | PASS |
| Fixed asset note: depreciation rate, motor vehicles | 0.25 | 0.25 | 0 | PASS |
| Published P&L: operating profit = management P&L operating profit | 169288.016666666 | 169288.016666666 | 0 | PASS |
| CT: operating profit = published P&L operating profit | 169288.016666666 | 169288.016666666 | 0 | PASS |
| CT: depreciation add-back = P&L depreciation less that of leased assets without allowances | 13740 | 13740 | 0 | PASS |
| CT: goodwill add-back = P&L goodwill written off less the amortisation of other intangibles | 3000 | 3000 | 0 | PASS |
| CT: entertainment add-back = Purchases.xlsx "e" net | 291.6666666666667 | 291.666666666667 | +3.410605131648481e-13 | PASS |
| Trial balance: business entertainment = Purchases.xlsx "e" net | 291.6666666666667 | 291.666666666667 | +3.410605131648481e-13 | PASS |
| CT: add-backs = result of disposals + depreciation + goodwill + entertainment | 17203.666666666668 | 17203.6666666667 | +3.2741809263825417e-11 | PASS |
| CT: profit plus add-backs | 186491.6833333327 | 186491.683333333 | +2.9103830456733704e-10 | PASS |
| CT: annual investment allowance = Schedule annual investment allowance | 52500 | 52500 | 0 | PASS |
| CT: writing down allowances = Schedule writing down allowances | 1457.05 | 1457.05 | 0 | PASS |
| CT: balancing charge is within what the sales take above their assets' tax value | 0 | 0 | 0 | PASS |
| CT: result of disposals taken out of the profit = Schedule cost less depreciation less proceeds | 172 | 172 | 0 | PASS |
| CT: capital allowances = the allowance lines | 53957.05 | 53957.05 | 0 | PASS |
| CT: profit after capital allowances | 132534.633333333 | 132534.633333333 | 0 | PASS |
| CT: chargeable profit = profit after allowances + interest - losses brought forward | 132809.633333333 | 132809.633333333 | 0 | PASS |
| CT: chargeable profit = operating profit + add-backs - capital allowances + interest - losses | 132809.63333333272 | 132809.633333333 | +2.9103830456733704e-10 | PASS |
| CT600: turnover = published P&L turnover | 341700 | 341700 | 0 | PASS |
| CT600: trading profits = CT profit after capital allowances | 132534.633333333 | 132534.633333333 | 0 | PASS |
| CT600: losses brought forward = CT losses brought forward, up to the trading profit | 0 | 0 | 0 | PASS |
| CT600: trading loss arising = the loss on the working sheet | 0 | 0 | 0 | PASS |
| CT600: net trading profits = trading profits - losses brought forward | 132534.633333333 | 132534.633333333 | 0 | PASS |
| CT600: interest received = CT interest received | 275 | 275 | 0 | PASS |
| CT600: profits before deductions = trading profits + interest | 132809.633333333 | 132809.633333333 | 0 | PASS |
| CT600: profits chargeable = CT chargeable profit | 132809.633333333 | 132809.633333333 | 0 | PASS |
| CT600: financial year = first tax row financial year | 2026 | 2026 | 0 | PASS |
| CT600: amount of profit = first tax row profit | 44027.3031050227 | 44027.3031050227 | 0 | PASS |
| CT600: tax rate = first tax row rate | 25 | 25 | 0 | PASS |
| CT600: corporation tax = first tax row gross tax | 11006.8257762557 | 11006.8257762557 | 0 | PASS |
| CT600: second financial year tax = second tax row gross tax | 22195.5825570776 | 22195.5825570776 | 0 | PASS |
| CT600: second financial year = second tax row financial year | 2027 | 2027 | 0 | PASS |
| CT600: second financial year profit = second tax row profit | 88782.3302283103 | 88782.3302283103 | 0 | PASS |
| CT600: second financial year rate = second tax row rate | 25 | 25 | 0 | PASS |
| CT600: franked investment income = the working sheet's figure | 20000 | 20000 | 0 | PASS |
| CT600: associated companies, first financial year = Admin P14 | 0 | 0 | 0 | PASS |
| CT600: associated companies, second financial year = Admin P14 | 0 | 0 | 0 | PASS |
| CT600: tax payable = tax chargeable | 33202.4083333333 | 33202.4083333332 | -9.458744898438454e-11 | PASS |
| CT600: marginal rate relief = the working sheet's relief | 1267.048746760843 | 1267.04874676084 | -2.9558577807620168e-12 | PASS |
| CT600: tax net of marginal relief = the working sheet's charge | 31935.36 | 31935.36 | 0 | PASS |
| CT600: corporation tax chargeable = tax net of marginal relief | 31935.36 | 31935.36 | 0 | PASS |
| CT600: underlying rate of corporation tax = the tax it bears over the profits chargeable | 24.045966545097563 | 24.0459665450976 | +3.552713678800501e-14 | PASS |
| CT600: tax outstanding | 31935.36 | 31935.36 | 0 | PASS |
| Fixed asset note: corporation tax for the year = CT charge | 31935.36 | 31935.36 | 0 | PASS |
| Fixed asset note: directors emoluments = trial balance directors wages | 17576 | 17576 | 0 | PASS |
| CT: franked investment income = the exempt distributions entered on the opening accounts | 20000 | 20000 | 0 | PASS |
| CT: augmented profits = the chargeable profit and the franked investment income | 152809.633333333 | 152809.633333333 | 0 | PASS |
| CT: the two tax rows together span the days the charge is spread over | 365 | 365 | 0 | PASS |
| CT: first tax row profit = chargeable profit by its share of those days | 44027.30310502272 | 44027.3031050227 | -2.1827872842550278e-11 | PASS |
| CT: second tax row profit = chargeable profit by its share of those days | 88782.33022831028 | 88782.3302283103 | +1.4551915228366852e-11 | PASS |
| CT: first tax row gross tax = its profit at its rate | 11006.825776255675 | 11006.8257762557 | +2.546585164964199e-11 | PASS |
| CT: second tax row gross tax = its profit at its rate | 22195.582557077574 | 22195.5825570776 | +2.546585164964199e-11 | PASS |
| CT: first tax row tax = its gross tax less its marginal relief | 10586.790438288408 | 10586.7904382884 | -7.275957614183426e-12 | PASS |
| CT: second tax row tax = its gross tax less its marginal relief | 21348.56914828405 | 21348.569148284 | -4.729372449219227e-11 | PASS |
| CT: charge for the year = the two tax rows | 31935.359586572402 | 31935.36 | +0.00041342759868712164 | PASS |
| CT: first tax row rate = the rate its share of the augmented profits falls in | 25 | 25 | 0 | PASS |
| CT: second tax row rate = the rate its share of the augmented profits falls in | 25 | 25 | 0 | PASS |
| CT: first tax row marginal relief = its share of the augmented profits against its share of the limits | 420.03533796729283 | 420.035337967293 | +1.7053025658242404e-13 | PASS |
| CT: second tax row marginal relief = its share of the augmented profits against its share of the limits | 847.0134087935497 | 847.01340879355 | +2.2737367544323206e-13 | PASS |
| CT: first tax row small profits rate = what its own financial year charged | 19 | 19 | 0 | PASS |
| CT: first tax row main rate = what its own financial year charged | 25 | 25 | 0 | PASS |
| CT: first tax row marginal relief fraction = what its own financial year charged | 0.015 | 0.015 | 0 | PASS |
| CT: first tax row marginal relief lower limit = what its own financial year charged | 50000 | 50000 | 0 | PASS |
| CT: first tax row marginal relief upper limit = what its own financial year charged | 250000 | 250000 | 0 | PASS |
| CT: second tax row small profits rate = what its own financial year charged | 19 | 19 | 0 | PASS |
| CT: second tax row main rate = what its own financial year charged | 25 | 25 | 0 | PASS |
| CT: second tax row marginal relief fraction = what its own financial year charged | 0.015 | 0.015 | 0 | PASS |
| CT: second tax row marginal relief lower limit = what its own financial year charged | 50000 | 50000 | 0 | PASS |
| CT: second tax row marginal relief upper limit = what its own financial year charged | 250000 | 250000 | 0 | PASS |
| CT: charge for the year = the statutory computation with marginal relief | 31935.359586572413 | 31935.36 | +0.0004134275877731852 | PASS |
| CT: Tax outstanding = CT less tax deducted at source | 31935.36 | 31935.36 | 0 | PASS |
| Accounting profit to tax profit bridge closes to zero | 0 | -3.4924596548080444e-10 | -3.4924596548080444e-10 | PASS |
| Category netting: Sales Product A (sales a) net reaches MnthP&L!B4 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Sales Product B (sales b) net reaches MnthP&L!B5 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Sales Product C (sales c) net reaches MnthP&L!B6 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Other Income (sales d) net reaches MnthP&L!B7 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Investment Grants received (sales g) net reaches MnthP&L!B8 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Bad Debts written off (sales o) net reaches MnthP&L!B34 negated with no residue | 0 | 0 | 0 | PASS |
| Category netting: Sub contractors (purchases c) net reaches MnthP&L!B12 with no residue | 0 | -2.7284841053187847e-12 | -2.7284841053187847e-12 | PASS |
| Category netting: Other Direct Cost of Sales (purchases o) net reaches MnthP&L!B13 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Premises Rent & Rates (purchases r) net reaches MnthP&L!B21 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Premises Light & Heating (purchases p) net reaches MnthP&L!B22 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Distribution Transport Costs (purchases t) net reaches MnthP&L!B23 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Equipment Tools & Plant Hire (purchases q) net reaches MnthP&L!B24 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Repairs & Maintenance (purchases m) net reaches MnthP&L!B25 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Consumable Materials (purchases u) net reaches MnthP&L!B26 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Advertising, Promotion & Entertainment (purchases a) net reaches MnthP&L!B27 with no residue | 0 | -3.637978807091713e-12 | -3.637978807091713e-12 | PASS |
| Category netting: Telephone Postage & Stationery (purchases g) net reaches MnthP&L!B28 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Travel & Hotel Expenses (purchases h) net reaches MnthP&L!B29 with no residue | 0 | 2.2737367544323206e-13 | +2.2737367544323206e-13 | PASS |
| Category netting: Motor Vehicle Expenses (purchases v) net reaches MnthP&L!B30 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Insurance Costs (purchases n) net reaches MnthP&L!B31 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Leasing Charges (purchases f) net reaches MnthP&L!B32 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Legal & Professional Fees (purchases l) net reaches MnthP&L!B33 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Charitable Donations (purchases y) net reaches MnthP&L!B37 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Goodwill written off (purchases z) net reaches MnthP&L!B38 with no residue | 0 | 0 | 0 | PASS |
| Category netting: Wages and Salaries, less the employees' own gross pay (purchases w) net reaches MnthP&L!B18 less the employees' gross pay with no residue | 0 | 0 | 0 | PASS |
| Category netting: Directors Wages, less the directors' own gross pay (purchases d) net reaches MnthP&L!B19 less the directors' gross pay with no residue | 0 | 0 | 0 | PASS |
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
| Profit before tax per the management profit and loss account | MnthP&L!B45 | 169,563.02 |
| Less bank interest received, net of tax deducted at source | MnthP&L!B44 | -275 |
| Add back loss, or take out gain, on assets disposed of | CorporationTax!I6 | 172 |
| Add back goodwill written off | CorporationTax!I7 | 3,000 |
| Add back depreciation charged in the year | CorporationTax!I8 | 13,740 |
| Add back business entertainment | CorporationTax!I9 | 291.67 |
| Less capital allowances | CorporationTax!K20 | -53,957.05 |
| Add gross bank interest received | CorporationTax!K24 | 275 |
| Less losses brought forward | CorporationTax!K26 | 0 |
| **Tax profit the bridge computes** | | **132,809.63** |
| Tax profit the sheet carries | CorporationTax!K28 | 132,809.63 |
| **Residue** | | **0** |

## Journal category VAT netting

Journal amounts include VAT at 20%.

| Journal category | Gross per the journal | VAT stripped | Net | Where the net lands | Figure there | Residue |
|------------------|----------------------:|-------------:|----:|---------------------|-------------:|--------:|
| Sales Product A (sales a) | 373,920 | 62,320 | 311,600 | MnthP&L!B4 | 311,600 | 0 |
| Sales Product B (sales b) | 16,320 | 2,720 | 13,600 | MnthP&L!B5 | 13,600 | 0 |
| Sales Product C (sales c) | 12,360 | 2,060 | 10,300 | MnthP&L!B6 | 10,300 | 0 |
| Other Income (sales d) | 4,440 | 740 | 3,700 | MnthP&L!B7 | 3,700 | 0 |
| Investment Grants received (sales g) | 2,500 | 0 | 2,500 | MnthP&L!B8 | 2,500 | 0 |
| Bad Debts written off (sales o) | -360 | -60 | -300 | MnthP&L!B34 negated | -300 | 0 |
| Sub contractors (purchases c) | 8,000 | 1,333.33 | 6,666.67 | MnthP&L!B12 | 6,666.67 | 0 |
| Other Direct Cost of Sales (purchases o) | 3,204 | 534 | 2,670 | MnthP&L!B13 | 2,670 | 0 |
| Premises Rent & Rates (purchases r) | 14,400 | 2,400 | 12,000 | MnthP&L!B21 | 12,000 | 0 |
| Premises Light & Heating (purchases p) | 1,440 | 240 | 1,200 | MnthP&L!B22 | 1,200 | 0 |
| Distribution Transport Costs (purchases t) | 960 | 160 | 800 | MnthP&L!B23 | 800 | 0 |
| Equipment Tools & Plant Hire (purchases q) | 1,620 | 270 | 1,350 | MnthP&L!B24 | 1,350 | 0 |
| Repairs & Maintenance (purchases m) | 1,140 | 190 | 950 | MnthP&L!B25 | 950 | 0 |
| Consumable Materials (purchases u) | 1,578 | 263 | 1,315 | MnthP&L!B26 | 1,315 | 0 |
| Advertising, Promotion & Entertainment (purchases a) | 4,910 | 818.33 | 4,091.67 | MnthP&L!B27 | 4,091.67 | 0 |
| Telephone Postage & Stationery (purchases g) | 1,962 | 327 | 1,635 | MnthP&L!B28 | 1,635 | 0 |
| Travel & Hotel Expenses (purchases h) | 1,860 | 310 | 1,550 | MnthP&L!B29 | 1,550 | 0 |
| Motor Vehicle Expenses (purchases v) | 7,598.25 | 1,164 | 6,434.25 | MnthP&L!B30 | 6,434.25 | 0 |
| Insurance Costs (purchases n) | 1,800 | 0 | 1,800 | MnthP&L!B31 | 1,800 | 0 |
| Leasing Charges (purchases f) | 720 | 120 | 600 | MnthP&L!B32 | 600 | 0 |
| Legal & Professional Fees (purchases l) | 5,310 | 760 | 4,550 | MnthP&L!B33 | 4,550 | 0 |
| Charitable Donations (purchases y) | 500 | 0 | 500 | MnthP&L!B37 | 500 | 0 |
| Goodwill written off (purchases z) | 3,000 | 0 | 3,000 | MnthP&L!B38 | 3,000 | 0 |
| Wages and Salaries, less the employees' own gross pay (purchases w) | 800 | 0 | 800 | MnthP&L!B18 less the employees' gross pay | 800 | 0 |
| Directors Wages, less the directors' own gross pay (purchases d) | 5,000 | 0 | 5,000 | MnthP&L!B19 less the directors' gross pay | 5,000 | 0 |
| Capitalised fixed asset spend (purchases fa) | 63,000 | 10,500 | 52,500 | Fixedassets.xlsx!FAreconciliation!E11 | 52,500 | 0 |
| Fixed asset disposal proceeds (sales fs) | 15,000 | 2,500 | 12,500 | Fixedassets.xlsx!FAreconciliation!K11 | 12,500 | 0 |

## Business Details

| | Amount |
|---|------:|
| Company Name (including Limited) | Precision Code Ltd |
| Company registration number | 12345678 |
| Telephone number | 0161 555 0100 |
| First Director's Name | Carol Smith |
| Principal activity | IT consultancy and software development |
| Registered Office Address | 123 High Street |
| Registered Office Town | Manchester |
| Postcode | M1 1AA |
| Tax Reference per CT603 Notice | 1234567890 |
| &nbsp;&nbsp;&nbsp;&nbsp;Franked investment income | 20,000 |

## Opening Balance Sheet

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Tangible assets (net book value) | 182,902 |
| &nbsp;&nbsp;&nbsp;&nbsp;Stock at cost | 10,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Trade Debtors | 11,160 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cash and Bank Balances | 30,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Trade Creditors | 2,400 |
| &nbsp;&nbsp;&nbsp;&nbsp;Corporation Tax | 4,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Taxation and Social Security | 1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Directors Loan Account | 20,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loans due within 1 year | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Called up share capital | 100 |
| &nbsp;&nbsp;&nbsp;&nbsp;Retained Profit and Loss account | 181,062 |
| **Accuracy Check** | 0 |

## Profit & Loss Account

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Product A sales (code a) | 311,600 |
| &nbsp;&nbsp;&nbsp;&nbsp;Product B sales (code b) | 13,600 |
| &nbsp;&nbsp;&nbsp;&nbsp;Product C sales (code c) | 10,300 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Direct Income (code d) | 3,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Grants Received (code g) | 2,500 |
| **Sales Turnover** | 341,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Materials / Stock (code s) | 9,450 |
| &nbsp;&nbsp;&nbsp;&nbsp;Sub-Contractors (code c) | 6,666.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Direct Costs (code o) | 2,670 |
| Cost of Sales | 18,786.67 |
| **Gross Profit** | 322,913.33 |
| &nbsp;&nbsp;&nbsp;&nbsp;PAYE Wages + Non-PAYE Employee | 69,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Directors Wages + Non-PAYE (code d) | 17,576 |
| &nbsp;&nbsp;&nbsp;&nbsp;Employers National Insurance | 6,926.4 |
| &nbsp;&nbsp;&nbsp;&nbsp;Premises (code r) | 12,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Light, Heat, Power (code p) | 1,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Distribution (code t) | 800 |
| &nbsp;&nbsp;&nbsp;&nbsp;Equipment Hire (code q) | 1,350 |
| &nbsp;&nbsp;&nbsp;&nbsp;Repairs & Maintenance (code m) | 950 |
| &nbsp;&nbsp;&nbsp;&nbsp;Consumables (code u) | 1,315 |
| &nbsp;&nbsp;&nbsp;&nbsp;Advertising & Entertainment (codes a, e) | 4,091.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Telephone, Postage & Stationery (code g) | 1,635 |
| &nbsp;&nbsp;&nbsp;&nbsp;Travel & Hotel (code h) | 1,550 |
| &nbsp;&nbsp;&nbsp;&nbsp;Motor Vehicle (code v) | 6,434.25 |
| &nbsp;&nbsp;&nbsp;&nbsp;Insurance (code n) | 1,800 |
| &nbsp;&nbsp;&nbsp;&nbsp;Leasing (code f) | 600 |
| &nbsp;&nbsp;&nbsp;&nbsp;Legal & Professional (code l) | 4,550 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bad Debts (from Sales) | 300 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bank Interest Paid | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bank Charges | 3,935 |
| &nbsp;&nbsp;&nbsp;&nbsp;Charitable Donations (code y) | 500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Goodwill written off (code z) | 3,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Loss on disposal of assets | 172 |
| &nbsp;&nbsp;&nbsp;&nbsp;Depreciation | 13,740 |
| Total Admin Expenses | 153,625.32 |
| **Operating Profit** | 169,288.02 |
| &nbsp;&nbsp;&nbsp;&nbsp;Interest Received | 275 |
| **Profit Before Tax** | 169,563.02 |

## Corporation Tax working sheet

| | Amount |
|---|------:|
| Operating Profit | 169,288.02 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add back: Result of disposals | 172 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add back: Goodwill | 3,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add back: Depreciation | 13,740 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add back: Business entertainment | 291.67 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add back: total | 17,203.67 |
| Operational profit chargeable | 186,491.68 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less: Capital Allowances | 53,957.05 |
| Profit after capital allowances | 132,534.63 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add: gross bank interest | 275 |
| &nbsp;&nbsp;&nbsp;&nbsp;Less: losses brought forward | 0 |
| **Profit Chargeable to CT** | 132,809.63 |
| &nbsp;&nbsp;&nbsp;&nbsp;Add: franked investment income | 20,000 |
| **Augmented profits** | 152,809.63 |
| **Corporation Tax** | 31,935.36 |
| Tax Outstanding | 31,935.36 |
| &nbsp;&nbsp;&nbsp;&nbsp;Deferred tax: timing difference | 38,947.05 |
| &nbsp;&nbsp;&nbsp;&nbsp;Deferred tax: rate | 0.24 |
| Deferred tax provision | 0 |

## CT600 as filed

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Box 330: financial year | 2,026 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 335: amount of profit | 44,027.3 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 340: rate of tax | 25 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 345: tax | 11,006.83 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 380: financial year | 2,027 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 385: amount of profit | 88,782.33 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 390: rate of tax | 25 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 395: tax | 22,195.58 |
| **Box 430: corporation tax** | 33,202.41 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 435: marginal rate relief | 1,267.05 |
| **Box 440: corporation tax net of marginal rate relief** | 31,935.36 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 327: associated companies, first financial year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 328: associated companies, second financial year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 780: trading loss arising | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Box 620: franked investment income | 20,000 |

## Published P&L

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Sales Turnover | 339,200 |
| &nbsp;&nbsp;&nbsp;&nbsp;Investment Grants | 2,500 |
| **Total Sales Turnover** | 341,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cost of Sales | 18,786.67 |
| **Gross Profit** | 322,913.33 |
| &nbsp;&nbsp;&nbsp;&nbsp;Administrative Expenses | 153,625.32 |
| **Operating Profit** | 169,288.02 |
| **Profit Before Tax** | 169,563.02 |
| &nbsp;&nbsp;&nbsp;&nbsp;Tax on profit | 31,935.36 |
| **Profit after Tax** | 137,627.66 |
| &nbsp;&nbsp;&nbsp;&nbsp;Dividends | 15,000 |
| **Retained Profit for the year** | 122,627.66 |

## Published Balance Sheet

| | Amount |
|---|------:|
| Fixed Assets (NBV) | 208,990 |
| &nbsp;&nbsp;&nbsp;&nbsp;Intangible assets (NBV) | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Stock | 6,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Trade Debtors | 7,540 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cash at bank and in hand | 192,995.43 |
| Current Assets | 206,535.43 |
| &nbsp;&nbsp;&nbsp;&nbsp;Prepayments and accrued income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Trade Creditors | 11,182.25 |
| &nbsp;&nbsp;&nbsp;&nbsp;Corporation Tax | 31,935.36 |
| &nbsp;&nbsp;&nbsp;&nbsp;Taxation and Social Security | 10,618.16 |
| &nbsp;&nbsp;&nbsp;&nbsp;Bank Overdraft | 11,350 |
| &nbsp;&nbsp;&nbsp;&nbsp;Current Liabilities | 65,085.77 |
| **Net Current Assets** | 141,449.66 |
| &nbsp;&nbsp;&nbsp;&nbsp;Called up share capital not paid | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Debtors due after more than one year | 0 |
| **Total Assets less CL** | 350,439.66 |
| &nbsp;&nbsp;&nbsp;&nbsp;Provisions for liabilities | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Directors Loan | 13,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Creditors due after more than one year | 33,650 |
| &nbsp;&nbsp;&nbsp;&nbsp;Other Creditors | 46,650 |
| &nbsp;&nbsp;&nbsp;&nbsp;Accruals and deferred income | 0 |
| **Net Assets** | 303,789.66 |
| &nbsp;&nbsp;&nbsp;&nbsp;Called up share capital | 100 |
| **Shareholders' Funds** | 303,789.66 |

## Fixed Asset Note

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Original cost brought forward | 233,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additions | 52,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Disposals | 30,000 |
| **Original cost carried forward** | 255,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Depreciation brought forward | 50,098 |
| &nbsp;&nbsp;&nbsp;&nbsp;Charge for the year | 13,740 |
| &nbsp;&nbsp;&nbsp;&nbsp;On disposals | 17,328 |
| **Depreciation carried forward** | 46,510 |
| **Net book value** | 208,990 |
| &nbsp;&nbsp;&nbsp;&nbsp;Directors emoluments | 17,576 |
| &nbsp;&nbsp;&nbsp;&nbsp;Corporation tax for the year | 31,935.36 |

## Provisions for Liabilities Note

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Provisions | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Deferred tax | 0 |
| **Provisions for liabilities** | 0 |

## Intangible Assets Note

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Cost at start of year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Additions | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Disposals | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Cost at end of year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Amortisation at start of year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Charge for the year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;On disposals | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Amortisation at end of year | 0 |
| **Net book value** | 0 |

## Directors' Report

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Sales turnover in the year | 341,700 |
| &nbsp;&nbsp;&nbsp;&nbsp;Sales turnover last year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Trading margin | 0.95 |
| &nbsp;&nbsp;&nbsp;&nbsp;Trading margin last year | — |
| &nbsp;&nbsp;&nbsp;&nbsp;Dividend declared | 15,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Ordinary shares issued | 100 |

## Stock

| | Amount |
|---|------:|
| Opening Stock | 10,000 |
| Closing Stock (physical count) | 6,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Closing Stock (calculated) | 6,102 |
| &nbsp;&nbsp;&nbsp;&nbsp;Stock loss adjustment | -102 |
| &nbsp;&nbsp;&nbsp;&nbsp;Write-down to estimated selling price | 0 |

## Trial Balance

| | Amount |
|---|------:|
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Intangible Assets Cost | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Intangible Assets Amortisation | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Fixed Asset Land & Property | 200,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Fixed Asset Plant & Machinery | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Fixed Asset Fixtures & Fittings | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Fixed Asset Computers | 3,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Fixed Asset Motor Vehicles | 30,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Acc Depreciation Land & Property | -40,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Acc Depreciation Plant & Machinery | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Acc Depreciation Fixtures | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Acc Depreciation Computers | -270 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Acc Depreciation Motor Vehicles | -9,828 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Stock | 10,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Trade Debtors | 11,160 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Prepayments & Accrued Income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Bank Current Account | 25,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Bank Savings Account | 5,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Credit Card Account | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Cash Account | 500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Accruals & Deferred Income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Trade Creditors | -2,400 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Net Wages Creditor | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Other Deductions from Wages | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Dividends Creditor | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Creditor HMRC CIS | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Creditor HMRC Vat | -1,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Creditor HMRC Paye | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Creditor HMRC Corporation Tax | -4,500 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Called Up Share Capital Not Paid | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Provisions for Liabilities | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Directors Loan Account | -20,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Creditor Long Term | -25,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Loans and Finance Leases Within One Year | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Share Capital | -100 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Revenue Reserve P&L Account | -181,062 |
| &nbsp;&nbsp;&nbsp;&nbsp;Opening: Deferred Tax | 0 |
| **Opening Balances Audit Check** | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Intangible Assets Cost | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Intangible Assets Amortisation | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Trade Debtors | 7,540 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Prepayments & Accrued Income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Bank Current Account | 181,215.43 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Bank Savings Account | 10,275 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Credit Card Account | 1,025 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Cash Account | 480 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Intra Cash & Bank Transfers | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Accruals & Deferred Income | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Net Wages Creditor | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Other Deductions from Wages | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Dividends Creditor | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Called Up Share Capital Not Paid | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Provisions for Liabilities | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Directors Loan Account | -13,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Creditor Long Term | -33,650 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Loans and Finance Leases Within One Year | -11,350 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Deferred Tax | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Dividends declared | 15,000 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Deferred Tax Charge | 0 |
| &nbsp;&nbsp;&nbsp;&nbsp;Final: Business Entertainment (code e) | 291.67 |
| **Audit Accuracy Check** | 0 |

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
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 covers the periods ending | 31 December 2026, 31 January 2027, 28 February 2027 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 covers the periods ending | 31 March 2027, 30 April 2027, 31 May 2027 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 covers the periods ending | 30 June 2027, 31 July 2027, 31 August 2027 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 covers the periods ending | 30 September 2027, 31 October 2027, 30 November 2027 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 covers the periods ending | 31 December 2027, 31 January 2028, 29 February 2028 |
| The returns above also cover the periods ending 31 December 2027, 31 January 2028, 29 February 2028, which fall outside the accounting year. |  |
| &nbsp;&nbsp;&nbsp;&nbsp;Output VAT on those | 1,100 |
| &nbsp;&nbsp;&nbsp;&nbsp;Input VAT on those | 180 |
| **The return forms as the package fills them in** |  |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 (period ending 28 February 2027) box 1: VAT due on sales | 16,920 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 (period ending 28 February 2027) box 4: VAT reclaimed on purchases | 5,711.83 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q1 (period ending 28 February 2027) box 5: net VAT due | 11,208.17 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 (period ending 31 May 2027) box 1: VAT due on sales | 16,840 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 (period ending 31 May 2027) box 4: VAT reclaimed on purchases | 3,841.83 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q2 (period ending 31 May 2027) box 5: net VAT due | 12,998.17 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 (period ending 31 August 2027) box 1: VAT due on sales | 19,780 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 (period ending 31 August 2027) box 4: VAT reclaimed on purchases | 8,862.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q3 (period ending 31 August 2027) box 5: net VAT due | 10,917.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 (period ending 30 November 2027) box 1: VAT due on sales | 16,740 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 (period ending 30 November 2027) box 4: VAT reclaimed on purchases | 2,063.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q4 (period ending 30 November 2027) box 5: net VAT due | 14,676.5 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 (period ending 29 February 2028) box 1: VAT due on sales | 1,100 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 (period ending 29 February 2028) box 4: VAT reclaimed on purchases | 180 |
| &nbsp;&nbsp;&nbsp;&nbsp;Q5 (period ending 29 February 2028) box 5: net VAT due | 920 |

---

## Appendix: Cell Values

### OpenAccounts

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E2 | Company Name (including Limited) | Precision Code Ltd | entityInformation.organizationIdentifier |
| E3 | Company registration number | 12345678 | diya-gl:companyNumber |
| E4 | Telephone number | 0161 555 0100 | gl-bus:organizationTelephone |
| E5 | First Director's Name | Carol Smith | diya-gl:directorName |
| E8 | Principal activity | IT consultancy and software development | gl-bus:organizationDescription |
| J3 | Registered Office Address | 123 High Street | gl-bus:organizationAddress |
| J4 | Registered Office Town | Manchester | gl-bus:organizationAddress |
| N6 | Postcode | M1 1AA | gl-bus:organizationAddress |
| O3 | Tax Reference per CT603 Notice | 1234567890 | gl-taf:taxRegistrationNumber |
| Q6 | Franked investment income | 20000 | gl-cor:amount (ct600.box620) |
| E13 | Tangible assets (net book value) | 182902 | gl-cor:amount (opening.fixedAssets) |
| E15 | Stock at cost | 10000 | accounts.assets.stock (opening) |
| E16 | Trade Debtors | 11160 | accounts.assets.trade-debtors (opening) |
| E18 | Cash and Bank Balances | 30500 | gl-cor:amount (opening.bank) |
| E20 | Trade Creditors | 2400 | accounts.liabilities.trade-creditors (opening) |
| E24 | Corporation Tax | 4500 | accounts.liabilities.corporation-tax-liability (opening) |
| E26 | Taxation and Social Security | 1500 | gl-cor:amount (opening.taxAndSocial) |
| E30 | Directors Loan Account | 20000 | accounts.liabilities.directors-loan-account (opening) |
| E33 | Called up share capital | 100 | accounts.capital.share-capital (opening) |
| E34 | Retained Profit and Loss account | 181062 | accounts.capital.retained-earnings (opening) |
| E37 | **Accuracy Check** | 0 | gl-cor:amount (openingBalanceCheck) |
| E48 |  | 0 |  |

### MnthP&L

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B4 | Product A sales (code a) | 311600 | accounts.sales.sales-product-a |
| B5 | Product B sales (code b) | 13600 | accounts.sales.sales-product-b |
| B6 | Product C sales (code c) | 10300 | accounts.sales.sales-product-c |
| B7 | Other Direct Income (code d) | 3700 | accounts.sales.other-income |
| B8 | Grants Received (code g) | 2500 | accounts.sales.investment-grants-received |
| B9 | **Sales Turnover** | 341700 | gl-cor:amount (salesTurnover) |
| B11 | Materials / Stock (code s) | 9450 | accounts.purchases.stock-and-materials |
| B12 | Sub-Contractors (code c) | 6666.66666666667 | accounts.purchases.subcontractors |
| B13 | Other Direct Costs (code o) | 2670 | accounts.purchases.other-direct-costs |
| B14 | Cost of Sales | 18786.6666666667 | gl-cor:amount (costOfSales) |
| B16 | **Gross Profit** | 322913.333333333 | gl-cor:amount (grossProfit) |
| B18 | PAYE Wages + Non-PAYE Employee | 69200 | dpl:WagesAndSalaries (combined) |
| B19 | Directors Wages + Non-PAYE (code d) | 17576 | accounts.purchases.directors-wages |
| B20 | Employers National Insurance | 6926.4 | dpl:SocialSecurityCosts |
| B21 | Premises (code r) | 12000 | accounts.purchases.rent-and-rates |
| B22 | Light, Heat, Power (code p) | 1200 | accounts.purchases.light-and-heat |
| B23 | Distribution (code t) | 800 | accounts.purchases.distribution-and-transport |
| B24 | Equipment Hire (code q) | 1350 | accounts.purchases.equipment-hire |
| B25 | Repairs & Maintenance (code m) | 950 | accounts.purchases.repairs-and-maintenance |
| B26 | Consumables (code u) | 1315 | accounts.purchases.consumable-materials |
| B27 | Advertising & Entertainment (codes a, e) | 4091.66666666667 | accounts.purchases.advertising + business-entertainment |
| B28 | Telephone, Postage & Stationery (code g) | 1635 | accounts.purchases.telephone-postage-and-stationery |
| B29 | Travel & Hotel (code h) | 1550 | accounts.purchases.travel-and-hotels |
| B30 | Motor Vehicle (code v) | 6434.25 | accounts.purchases.motor-expenses |
| B31 | Insurance (code n) | 1800 | accounts.purchases.insurance |
| B32 | Leasing (code f) | 600 | accounts.purchases.leasing-charges |
| B33 | Legal & Professional (code l) | 4550 | accounts.purchases.legal-and-professional |
| B34 | Bad Debts (from Sales) | 300 | accounts.sales.bad-debts-written-off |
| B35 | Bank Interest Paid | 0 | accounts.purchases.interest-payable |
| B36 | Bank Charges | 3935 |  |
| B37 | Charitable Donations (code y) | 500 | accounts.purchases.charitable-donations |
| B38 | Goodwill written off (code z) | 3000 | accounts.purchases.goodwill-written-off |
| B39 | Loss on disposal of assets | 172 | gl-cor:amount (lossOnDisposal) |
| B40 | Depreciation | 13740 | gl-cor:amount (depreciation) |
| B41 | Total Admin Expenses | 153625.316666667 | gl-cor:amount (totalAdmin) |
| B43 | **Operating Profit** | 169288.016666666 | gl-cor:amount (operatingProfit) |
| B44 | Interest Received | 275 | gl-cor:amount (interestReceived) |
| B45 | **Profit Before Tax** | 169563.016666666 | gl-cor:amount (profitBeforeTax) |
| C4 |  | 25333.3333333333 |  |
| D4 |  | 25633.3333333333 |  |
| E4 |  | 26533.3333333333 |  |
| F4 |  | 25633.3333333333 |  |
| G4 |  | 27133.3333333333 |  |
| H4 |  | 25033.3333333333 |  |
| I4 |  | 27133.3333333333 |  |
| J4 |  | 25633.3333333333 |  |
| K4 |  | 26533.3333333333 |  |
| L4 |  | 25633.3333333333 |  |
| M4 |  | 26333.3333333333 |  |
| N4 |  | 25033.3333333333 |  |
| C5 |  | 1800 |  |
| D5 |  | 800 |  |
| E5 |  | 800 |  |
| F5 |  | 1800 |  |
| G5 |  | 800 |  |
| H5 |  | 800 |  |
| I5 |  | 1800 |  |
| J5 |  | 800 |  |
| K5 |  | 800 |  |
| L5 |  | 1800 |  |
| M5 |  | 800 |  |
| N5 |  | 800 |  |
| C6 |  | 0 |  |
| D6 |  | 1000 |  |
| E6 |  | 2000 |  |
| F6 |  | 0 |  |
| G6 |  | 0 |  |
| H6 |  | 1800 |  |
| I6 |  | 0 |  |
| J6 |  | 3000 |  |
| K6 |  | 0 |  |
| L6 |  | 1000 |  |
| M6 |  | 1500 |  |
| N6 |  | 0 |  |
| C7 |  | 700 |  |
| D7 |  | 0 |  |
| E7 |  | 0 |  |
| F7 |  | 700 |  |
| G7 |  | 0 |  |
| H7 |  | 500 |  |
| I7 |  | 700 |  |
| J7 |  | 0 |  |
| K7 |  | 0 |  |
| L7 |  | 1100 |  |
| M7 |  | 0 |  |
| N7 |  | 0 |  |
| C8 |  | 0 |  |
| D8 |  | 0 |  |
| E8 |  | 0 |  |
| F8 |  | 0 |  |
| G8 |  | 2500 |  |
| H8 |  | 0 |  |
| I8 |  | 0 |  |
| J8 |  | 0 |  |
| K8 |  | 0 |  |
| L8 |  | 0 |  |
| M8 |  | 0 |  |
| N8 |  | 0 |  |
| C34 |  | 0 |  |
| D34 |  | 0 |  |
| E34 |  | 0 |  |
| F34 |  | 0 |  |
| G34 |  | 0 |  |
| H34 |  | 0 |  |
| I34 |  | 0 |  |
| J34 |  | 0 |  |
| K34 |  | 0 |  |
| L34 |  | 0 |  |
| M34 |  | 0 |  |
| N34 |  | 300 |  |
| C12 |  | 0 |  |
| D12 |  | 0 |  |
| E12 |  | 4166.66666666667 |  |
| F12 |  | 0 |  |
| G12 |  | 0 |  |
| H12 |  | 0 |  |
| I12 |  | 0 |  |
| J12 |  | 2500 |  |
| K12 |  | 0 |  |
| L12 |  | 0 |  |
| M12 |  | 0 |  |
| N12 |  | 0 |  |
| C13 |  | 237.5 |  |
| D13 |  | 207.5 |  |
| E13 |  | 237.5 |  |
| F13 |  | 207.5 |  |
| G13 |  | 237.5 |  |
| H13 |  | 207.5 |  |
| I13 |  | 237.5 |  |
| J13 |  | 207.5 |  |
| K13 |  | 237.5 |  |
| L13 |  | 207.5 |  |
| M13 |  | 237.5 |  |
| N13 |  | 207.5 |  |
| C21 |  | 1000 |  |
| D21 |  | 1000 |  |
| E21 |  | 1000 |  |
| F21 |  | 1000 |  |
| G21 |  | 1000 |  |
| H21 |  | 1000 |  |
| I21 |  | 1000 |  |
| J21 |  | 1000 |  |
| K21 |  | 1000 |  |
| L21 |  | 1000 |  |
| M21 |  | 1000 |  |
| N21 |  | 1000 |  |
| C22 |  | 0 |  |
| D22 |  | 0 |  |
| E22 |  | 300 |  |
| F22 |  | 0 |  |
| G22 |  | 0 |  |
| H22 |  | 250 |  |
| I22 |  | 0 |  |
| J22 |  | 0 |  |
| K22 |  | 350 |  |
| L22 |  | 0 |  |
| M22 |  | 0 |  |
| N22 |  | 300 |  |
| C23 |  | 0 |  |
| D23 |  | 150 |  |
| E23 |  | 0 |  |
| F23 |  | 100 |  |
| G23 |  | 0 |  |
| H23 |  | 80 |  |
| I23 |  | 0 |  |
| J23 |  | 200 |  |
| K23 |  | 0 |  |
| L23 |  | 150 |  |
| M23 |  | 0 |  |
| N23 |  | 120 |  |
| C24 |  | 0 |  |
| D24 |  | 200 |  |
| E24 |  | 0 |  |
| F24 |  | 400 |  |
| G24 |  | 0 |  |
| H24 |  | 300 |  |
| I24 |  | 0 |  |
| J24 |  | 0 |  |
| K24 |  | 0 |  |
| L24 |  | 150 |  |
| M24 |  | 300 |  |
| N24 |  | 0 |  |
| C25 |  | 100 |  |
| D25 |  | 0 |  |
| E25 |  | 0 |  |
| F25 |  | 150 |  |
| G25 |  | 200 |  |
| H25 |  | 0 |  |
| I25 |  | 80 |  |
| J25 |  | 0 |  |
| K25 |  | 0 |  |
| L25 |  | 120 |  |
| M25 |  | 300 |  |
| N25 |  | 0 |  |
| C26 |  | 130.833333333333 |  |
| D26 |  | 95.8333333333333 |  |
| E26 |  | 120.833333333333 |  |
| F26 |  | 95.8333333333333 |  |
| G26 |  | 135.833333333333 |  |
| H26 |  | 95.8333333333333 |  |
| I26 |  | 125.833333333333 |  |
| J26 |  | 95.8333333333333 |  |
| K26 |  | 115.833333333333 |  |
| L26 |  | 95.8333333333333 |  |
| M26 |  | 110.833333333333 |  |
| N26 |  | 95.8333333333333 |  |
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
| C28 |  | 112.5 |  |
| D28 |  | 127.5 |  |
| E28 |  | 192.5 |  |
| F28 |  | 132.5 |  |
| G28 |  | 112.5 |  |
| H28 |  | 122.5 |  |
| I28 |  | 112.5 |  |
| J28 |  | 137.5 |  |
| K28 |  | 212.5 |  |
| L28 |  | 127.5 |  |
| M28 |  | 112.5 |  |
| N28 |  | 132.5 |  |
| C29 |  | 76.6666666666667 |  |
| D29 |  | 126.666666666667 |  |
| E29 |  | 226.666666666667 |  |
| F29 |  | 76.6666666666667 |  |
| G29 |  | 116.666666666667 |  |
| H29 |  | 76.6666666666667 |  |
| I29 |  | 176.666666666667 |  |
| J29 |  | 136.666666666667 |  |
| K29 |  | 76.6666666666667 |  |
| L29 |  | 76.6666666666667 |  |
| M29 |  | 306.666666666667 |  |
| N29 |  | 76.6666666666667 |  |
| C30 |  | 508.25 |  |
| D30 |  | 564 |  |
| E30 |  | 560 |  |
| F30 |  | 490.25 |  |
| G30 |  | 508.25 |  |
| H30 |  | 602 |  |
| I30 |  | 512.75 |  |
| J30 |  | 551 |  |
| K30 |  | 519.5 |  |
| L30 |  | 538.25 |  |
| M30 |  | 501.5 |  |
| N30 |  | 578.5 |  |
| C31 |  | 1440 |  |
| D31 |  | 0 |  |
| E31 |  | 0 |  |
| F31 |  | 0 |  |
| G31 |  | 0 |  |
| H31 |  | 0 |  |
| I31 |  | 360 |  |
| J31 |  | 0 |  |
| K31 |  | 0 |  |
| L31 |  | 0 |  |
| M31 |  | 0 |  |
| N31 |  | 0 |  |
| C32 |  | 150 |  |
| D32 |  | 0 |  |
| E32 |  | 0 |  |
| F32 |  | 150 |  |
| G32 |  | 0 |  |
| H32 |  | 0 |  |
| I32 |  | 150 |  |
| J32 |  | 0 |  |
| K32 |  | 0 |  |
| L32 |  | 150 |  |
| M32 |  | 0 |  |
| N32 |  | 0 |  |
| C33 |  | 250 |  |
| D33 |  | 250 |  |
| E33 |  | 500 |  |
| F33 |  | 250 |  |
| G33 |  | 250 |  |
| H33 |  | 1258 |  |
| I33 |  | 250 |  |
| J33 |  | 250 |  |
| K33 |  | 417 |  |
| L33 |  | 250 |  |
| M33 |  | 250 |  |
| N33 |  | 375 |  |
| C37 |  | 0 |  |
| D37 |  | 0 |  |
| E37 |  | 0 |  |
| F37 |  | 0 |  |
| G37 |  | 0 |  |
| H37 |  | 0 |  |
| I37 |  | 0 |  |
| J37 |  | 0 |  |
| K37 |  | 500 |  |
| L37 |  | 0 |  |
| M37 |  | 0 |  |
| N37 |  | 0 |  |
| C38 |  | 0 |  |
| D38 |  | 0 |  |
| E38 |  | 0 |  |
| F38 |  | 3000 |  |
| G38 |  | 0 |  |
| H38 |  | 0 |  |
| I38 |  | 0 |  |
| J38 |  | 0 |  |
| K38 |  | 0 |  |
| L38 |  | 0 |  |
| M38 |  | 0 |  |
| N38 |  | 0 |  |
| C9 |  | 27833.3333333333 |  |
| D9 |  | 27433.3333333333 |  |
| E9 |  | 29333.3333333333 |  |
| F9 |  | 28133.3333333333 |  |
| G9 |  | 30433.3333333333 |  |
| H9 |  | 28133.3333333333 |  |
| I9 |  | 29633.3333333333 |  |
| J9 |  | 29433.3333333333 |  |
| K9 |  | 27333.3333333333 |  |
| L9 |  | 29533.3333333333 |  |
| M9 |  | 28633.3333333333 |  |
| N9 |  | 25833.3333333333 |  |
| C39 |  | 14.3333333333333 |  |
| D39 |  | 14.3333333333333 |  |
| E39 |  | 14.3333333333333 |  |
| F39 |  | 14.3333333333333 |  |
| G39 |  | 14.3333333333333 |  |
| H39 |  | 14.3333333333333 |  |
| I39 |  | 14.3333333333333 |  |
| J39 |  | 14.3333333333333 |  |
| K39 |  | 14.3333333333333 |  |
| L39 |  | 14.3333333333333 |  |
| M39 |  | 14.3333333333333 |  |
| N39 |  | 14.3333333333333 |  |
| C40 |  | 1145 |  |
| D40 |  | 1145 |  |
| E40 |  | 1145 |  |
| F40 |  | 1145 |  |
| G40 |  | 1145 |  |
| H40 |  | 1145 |  |
| I40 |  | 1145 |  |
| J40 |  | 1145 |  |
| K40 |  | 1145 |  |
| L40 |  | 1145 |  |
| M40 |  | 1145 |  |
| N40 |  | 1145 |  |
| C11 |  | 759.999999999999 |  |
| D11 |  | 768.999999999999 |  |
| E11 |  | 795.999999999999 |  |
| F11 |  | 768.999999999999 |  |
| G11 |  | 813.999999999999 |  |
| H11 |  | 750.999999999999 |  |
| I11 |  | 813.999999999999 |  |
| J11 |  | 768.999999999999 |  |
| K11 |  | 795.999999999999 |  |
| L11 |  | 768.999999999999 |  |
| M11 |  | 789.999999999998 |  |
| N11 |  | 853.000000000015 |  |
| C14 |  | 997.499999999999 |  |
| D14 |  | 976.499999999999 |  |
| E14 |  | 5200.16666666667 |  |
| F14 |  | 976.499999999999 |  |
| G14 |  | 1051.5 |  |
| H14 |  | 958.499999999999 |  |
| I14 |  | 1051.5 |  |
| J14 |  | 3476.5 |  |
| K14 |  | 1033.5 |  |
| L14 |  | 976.499999999999 |  |
| M14 |  | 1027.5 |  |
| N14 |  | 1060.50000000001 |  |
| C16 |  | 26835.8333333333 |  |
| D16 |  | 26456.8333333333 |  |
| E16 |  | 24133.1666666666 |  |
| F16 |  | 27156.8333333333 |  |
| G16 |  | 29381.8333333333 |  |
| H16 |  | 27174.8333333333 |  |
| I16 |  | 28581.8333333333 |  |
| J16 |  | 25956.8333333333 |  |
| K16 |  | 26299.8333333333 |  |
| L16 |  | 28556.8333333333 |  |
| M16 |  | 27605.8333333333 |  |
| N16 |  | 24772.8333333333 |  |
| C18 |  | 5700 |  |
| D18 |  | 5700 |  |
| E18 |  | 5700 |  |
| F18 |  | 5700 |  |
| G18 |  | 6500 |  |
| H18 |  | 5700 |  |
| I18 |  | 5700 |  |
| J18 |  | 5700 |  |
| K18 |  | 5700 |  |
| L18 |  | 5700 |  |
| M18 |  | 5700 |  |
| N18 |  | 5700 |  |
| C19 |  | 1048 |  |
| D19 |  | 1048 |  |
| E19 |  | 1048 |  |
| F19 |  | 1048 |  |
| G19 |  | 1048 |  |
| H19 |  | 1048 |  |
| I19 |  | 1048 |  |
| J19 |  | 1048 |  |
| K19 |  | 6048 |  |
| L19 |  | 1048 |  |
| M19 |  | 1048 |  |
| N19 |  | 1048 |  |
| C20 |  | 577.2 |  |
| D20 |  | 577.2 |  |
| E20 |  | 577.2 |  |
| F20 |  | 577.2 |  |
| G20 |  | 577.2 |  |
| H20 |  | 577.2 |  |
| I20 |  | 577.2 |  |
| J20 |  | 577.2 |  |
| K20 |  | 577.2 |  |
| L20 |  | 577.2 |  |
| M20 |  | 577.2 |  |
| N20 |  | 577.2 |  |
| C35 |  | 0 |  |
| D35 |  | 0 |  |
| E35 |  | 0 |  |
| F35 |  | 0 |  |
| G35 |  | 0 |  |
| H35 |  | 0 |  |
| I35 |  | 0 |  |
| J35 |  | 0 |  |
| K35 |  | 0 |  |
| L35 |  | 0 |  |
| M35 |  | 0 |  |
| N35 |  | 0 |  |
| C36 |  | 0 |  |
| D36 |  | 60 |  |
| E36 |  | 2250 |  |
| F36 |  | 0 |  |
| G36 |  | 0 |  |
| H36 |  | 1308 |  |
| I36 |  | 0 |  |
| J36 |  | 25 |  |
| K36 |  | 167 |  |
| L36 |  | 0 |  |
| M36 |  | 0 |  |
| N36 |  | 125 |  |
| C41 |  | 12252.7833333333 |  |
| D41 |  | 11558.5333333333 |  |
| E41 |  | 13634.5333333333 |  |
| F41 |  | 14729.7833333333 |  |
| G41 |  | 11899.45 |  |
| H41 |  | 13577.5333333333 |  |
| I41 |  | 13752.2833333333 |  |
| J41 |  | 10880.5333333333 |  |
| K41 |  | 16843.0333333333 |  |
| L41 |  | 11542.7833333333 |  |
| M41 |  | 11366.0333333333 |  |
| N41 |  | 11588.0333333333 |  |
| C43 |  | 14583.05 |  |
| D43 |  | 14898.3 |  |
| E43 |  | 10498.6333333333 |  |
| F43 |  | 12427.05 |  |
| G43 |  | 17482.3833333333 |  |
| H43 |  | 13597.3 |  |
| I43 |  | 14829.55 |  |
| J43 |  | 15076.3 |  |
| K43 |  | 9456.79999999998 |  |
| L43 |  | 17014.05 |  |
| M43 |  | 16239.8 |  |
| N43 |  | 13184.8 |  |
| C44 |  | 0 |  |
| D44 |  | 0 |  |
| E44 |  | 0 |  |
| F44 |  | 0 |  |
| G44 |  | 0 |  |
| H44 |  | 125 |  |
| I44 |  | 0 |  |
| J44 |  | 0 |  |
| K44 |  | 0 |  |
| L44 |  | 0 |  |
| M44 |  | 0 |  |
| N44 |  | 150 |  |
| C45 |  | 14583.05 |  |
| D45 |  | 14898.3 |  |
| E45 |  | 10498.6333333333 |  |
| F45 |  | 12427.05 |  |
| G45 |  | 17482.3833333333 |  |
| H45 |  | 13722.3 |  |
| I45 |  | 14829.55 |  |
| J45 |  | 15076.3 |  |
| K45 |  | 9456.79999999998 |  |
| L45 |  | 17014.05 |  |
| M45 |  | 16239.8 |  |
| N45 |  | 13334.8 |  |

### CorporationTax

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K5 | Operating Profit | 169288.016666666 | gl-cor:amount (ct600.box145) |
| I6 | Add back: Result of disposals | 172 | gl-cor:amount (ct600.addBackDisposals) |
| I7 | Add back: Goodwill | 3000 | gl-cor:amount (ct600.addBackGoodwill) |
| I8 | Add back: Depreciation | 13740 | gl-cor:amount (ct600.addBackDepreciation) |
| I9 | Add back: Business entertainment | 291.666666666667 | gl-cor:amount (ct600.addBackEntertaining) |
| K10 | Add back: total | 17203.6666666667 | gl-cor:amount (ct600.addBack) |
| K12 | Operational profit chargeable | 186491.683333333 | gl-cor:amount (ct600.adjustedProfit) |
| K20 | Less: Capital Allowances | 53957.05 | tax.capitalAllowances (ct600) |
| K22 | Profit after capital allowances | 132534.633333333 | gl-cor:amount (ct600.afterAllowances) |
| K24 | Add: gross bank interest | 275 | gl-cor:amount (ct600.interest) |
| K26 | Less: losses brought forward | 0 | gl-cor:amount (ct600.lossesBf) |
| K28 | **Profit Chargeable to CT** | 132809.633333333 | gl-cor:amount (ct600.box315) |
| K29 | Add: franked investment income | 20000 | gl-cor:amount (ct600.box620) |
| K30 | **Augmented profits** | 152809.633333333 | gl-cor:amount (ct600.augmentedProfits) |
| K35 | **Corporation Tax** | 31935.36 | gl-cor:taxAmount (ct600.box430) |
| K39 | Tax Outstanding | 31935.36 | gl-cor:taxAmount (ct600.box600) |
| K41 | Deferred tax: timing difference | 38947.05 | gl-cor:amount (deferredTax.timingDifference) |
| K42 | Deferred tax: rate | 0.240459665450976 | gl-cor:amount (deferredTax.rate) |
| K43 | Deferred tax provision | 0 | accounts.liabilities.deferred-tax (final) |
| E5 |  | 46357 |  |
| H5 |  | 46721 |  |
| I15 |  | 52500 |  |
| I16 |  | 0 |  |
| I17 |  | 1457.05 |  |
| I18 |  | 0 |  |
| A33 |  | 121 |  |
| A34 |  | 244 |  |
| A35 |  | 365 |  |
| E33 |  | 2026 |  |
| E34 |  | 2027 |  |
| F33 |  | 44027.3031050227 |  |
| F34 |  | 88782.3302283103 |  |
| G33 |  | 25 |  |
| G34 |  | 25 |  |
| J33 |  | 11006.8257762557 |  |
| J34 |  | 22195.5825570776 |  |
| L33 |  | 420.035337967293 |  |
| L34 |  | 847.01340879355 |  |
| I33 |  | 10586.7904382884 |  |
| I34 |  | 21348.569148284 |  |
| K37 |  | 0 |  |

### CT600

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C126 | Box 330: financial year | 2026 | gl-cor:period (ct600.box330) |
| N126 | Box 335: amount of profit | 44027.3031050227 | gl-cor:amount (ct600.box335) |
| AA126 | Box 340: rate of tax | 25 | gl-cor:rate (ct600.box340) |
| AJ126 | Box 345: tax | 11006.8257762557 | gl-cor:taxAmount (ct600.box345) |
| C128 | Box 380: financial year | 2027 | gl-cor:period (ct600.box380) |
| N128 | Box 385: amount of profit | 88782.3302283103 | gl-cor:amount (ct600.box385) |
| AA128 | Box 390: rate of tax | 25 | gl-cor:rate (ct600.box390) |
| AJ128 | Box 395: tax | 22195.5825570776 | gl-cor:taxAmount (ct600.box395) |
| AJ131 | **Box 430: corporation tax** | 33202.4083333332 | gl-cor:taxAmount (ct600.box430) |
| Y133 | Box 435: marginal rate relief | 1267.04874676084 | gl-cor:taxAmount (ct600.box435) |
| Y135 | **Box 440: corporation tax net of marginal rate relief** | 31935.36 | gl-cor:taxAmount (ct600.box440) |
| Y118 | Box 327: associated companies, first financial year | 0 | gl-cor:count (ct600.box327) |
| Y120 | Box 328: associated companies, second financial year | 0 | gl-cor:count (ct600.box328) |
| Z114 | Box 620: franked investment income | 20000 | gl-cor:amount (ct600.box620) |
| B33 |  | 46357 |  |
| M33 |  | 46721 |  |
| W137 |  | 24.0459665450976 |  |
| AK66 |  | 341700 |  |
| Z70 |  | 132534.633333333 |  |
| AJ74 |  | 132534.633333333 |  |
| AJ76 |  | 275 |  |
| AJ92 |  | 132809.633333333 |  |
| AJ110 |  | 132809.633333333 |  |
| AJ145 |  | 31935.36 |  |
| AJ154 |  | 0 |  |
| AJ159 |  | 31935.36 |  |
| AJ166 |  | 31935.36 |  |

### PubP&L

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| F7 | Sales Turnover | 339200 | gl-cor:amount (pubPL.salesTurnover) |
| F8 | Investment Grants | 2500 | gl-cor:amount (pubPL.grants) |
| F9 | **Total Sales Turnover** | 341700 | gl-cor:amount (pubPL.totalTurnover) |
| F16 | Cost of Sales | 18786.6666666667 | gl-cor:amount (pubPL.cos) |
| F18 | **Gross Profit** | 322913.333333333 | gl-cor:amount (pubPL.gross) |
| F44 | Administrative Expenses | 153625.316666667 | gl-cor:amount (pubPL.admin) |
| F46 | **Operating Profit** | 169288.016666666 | gl-cor:amount (pubPL.operating) |
| F49 | **Profit Before Tax** | 169563.016666666 | gl-cor:amount (pubPL.pbt) |
| F50 | Tax on profit | 31935.36 | gl-cor:taxAmount (pubPL.tax) |
| F51 | **Profit after Tax** | 137627.656666666 | gl-cor:amount (pubPL.pat) |
| F52 | Dividends | 15000 | gl-cor:amount (pubPL.dividends) |
| F54 | **Retained Profit for the year** | 122627.656666666 | gl-cor:amount (pubPL.retained) |
| D3 |  | 46721 |  |
| B9 |  | 0 |  |
| B14 |  | 0 |  |
| B16 |  | 0 |  |
| B18 |  | 0 |  |
| B44 |  | 0 |  |
| B46 |  | 0 |  |
| B49 |  | 0 |  |
| B50 |  | 0 |  |
| B51 |  | 0 |  |
| B52 |  | 0 |  |
| B54 |  | 0 |  |
| E5 |  | 46721 |  |

### PubBalSht

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| F6 | Fixed Assets (NBV) | 208990 | gl-cor:amount (pubBS.fixedAssets) |
| F8 | Intangible assets (NBV) | 0 | accounts.assets.intangible-assets (pubBS) |
| E10 | Stock | 6000 | accounts.assets.stock (pubBS) |
| E11 | Trade Debtors | 7540 | accounts.assets.trade-debtors (pubBS) |
| E12 | Cash at bank and in hand | 192995.43 | gl-cor:amount (pubBS.bankCash) |
| E13 | Current Assets | 206535.43 | gl-cor:amount (pubBS.currentAssets) |
| E14 | Prepayments and accrued income | 0 | accounts.assets.prepayments-and-accrued-income (pubBS) |
| E16 | Trade Creditors | 11182.25 | accounts.liabilities.trade-creditors (pubBS) |
| E17 | Corporation Tax | 31935.36 | accounts.liabilities.corporation-tax-liability (pubBS) |
| E18 | Taxation and Social Security | 10618.1633333334 | gl-cor:amount (pubBS.taxAndSocial) |
| E19 | Bank Overdraft | 11350 | gl-cor:amount (pubBS.bankOverdraft) |
| E20 | Current Liabilities | 65085.7733333334 | gl-cor:amount (pubBS.creditors) |
| F22 | **Net Current Assets** | 141449.656666667 | gl-cor:amount (pubBS.netCurrent) |
| F5 | Called up share capital not paid | 0 | accounts.assets.share-capital-not-paid (pubBS) |
| F24 | Debtors due after more than one year | 0 | accounts.assets.long-term-debtors (pubBS) |
| F26 | **Total Assets less CL** | 350439.656666667 | gl-cor:amount (pubBS.totalAssetsLessCL) |
| F27 | Provisions for liabilities | 0 | accounts.liabilities.provisions-for-liabilities (pubBS) |
| E29 | Directors Loan | 13000 | accounts.liabilities.directors-loan-account (pubBS) |
| E30 | Creditors due after more than one year | 33650 | accounts.liabilities.long-term-creditors (pubBS) |
| F31 | Other Creditors | 46650 | gl-cor:amount (pubBS.otherCred) |
| F32 | Accruals and deferred income | 0 | accounts.liabilities.accruals-and-deferred-income (pubBS) |
| F33 | **Net Assets** | 303789.656666667 | gl-cor:amount (pubBS.netAssets) |
| F36 | Called up share capital | 100 | accounts.capital.share-capital (pubBS) |
| F39 | **Shareholders' Funds** | 303789.656666666 | gl-cor:amount (pubBS.equity) |
| D2 |  | 46721 |  |

### PubNotes

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G8 | Original cost brought forward | 233000 | gl-cor:amount (note1.costBf) |
| G9 | Additions | 52500 | gl-cor:amount (note1.additions) |
| G10 | Disposals | 30000 | gl-cor:amount (note1.disposals) |
| G11 | **Original cost carried forward** | 255500 | gl-cor:amount (note1.costCf) |
| G14 | Depreciation brought forward | 50098 | gl-cor:amount (note1.depBf) |
| G15 | Charge for the year | 13740 | gl-cor:amount (note1.charge) |
| G16 | On disposals | 17328 | gl-cor:amount (note1.depDisposals) |
| G17 | **Depreciation carried forward** | 46510 | gl-cor:amount (note1.depCf) |
| G20 | **Net book value** | 208990 | gl-cor:amount (note1.nbv) |
| D35 | Directors emoluments | 17576 | gl-cor:amount (note2.emoluments) |
| D41 | Corporation tax for the year | 31935.36 | gl-cor:taxAmount (note4.ct) |
| D56 | Provisions | 0 | accounts.liabilities.provisions-for-liabilities (note6) |
| D57 | Deferred tax | 0 | accounts.liabilities.deferred-tax (note6) |
| D58 | **Provisions for liabilities** | 0 | gl-cor:amount (note6.total) |
| D44 | Cost at start of year | 0 | accounts.assets.intangible-assets (note5.costAtStart) |
| D45 | Additions | 0 | accounts.assets.intangible-assets (note5.additions) |
| D46 | Disposals | 0 | accounts.assets.intangible-assets (note5.disposals) |
| D47 | Cost at end of year | 0 | accounts.assets.intangible-assets (note5.costAtEnd) |
| D48 | Amortisation at start of year | 0 | accounts.assets.intangible-assets-amortisation (note5.atStart) |
| D49 | Charge for the year | 0 | accounts.assets.intangible-assets-amortisation (note5.charge) |
| D50 | On disposals | 0 | accounts.assets.intangible-assets-amortisation (note5.disposals) |
| D51 | Amortisation at end of year | 0 | accounts.assets.intangible-assets-amortisation (note5.atEnd) |
| D52 | **Net book value** | 0 | gl-cor:amount (note5.netBookValue) |
| B8 |  | 200000 |  |
| B9 |  | 0 |  |
| B10 |  | 0 |  |
| B11 |  | 200000 |  |
| B14 |  | 40000 |  |
| B15 |  | 0 |  |
| B16 |  | 0 |  |
| B17 |  | 40000 |  |
| B20 |  | 160000 |  |
| C8 |  | 0 |  |
| C9 |  | 52500 |  |
| C10 |  | 0 |  |
| C11 |  | 52500 |  |
| C14 |  | 0 |  |
| C15 |  | 5250 |  |
| C16 |  | 0 |  |
| C17 |  | 5250 |  |
| C20 |  | 47250 |  |
| D8 |  | 0 |  |
| D9 |  | 0 |  |
| D10 |  | 0 |  |
| D11 |  | 0 |  |
| D14 |  | 0 |  |
| D15 |  | 0 |  |
| D16 |  | 0 |  |
| D17 |  | 0 |  |
| D20 |  | 0 |  |
| E8 |  | 3000 |  |
| E9 |  | 0 |  |
| E10 |  | 0 |  |
| E11 |  | 3000 |  |
| E14 |  | 270 |  |
| E15 |  | 990 |  |
| E16 |  | 0 |  |
| E17 |  | 1260 |  |
| E20 |  | 1740 |  |
| F8 |  | 30000 |  |
| F9 |  | 0 |  |
| F10 |  | 30000 |  |
| F11 |  | 0 |  |
| F14 |  | 9828 |  |
| F15 |  | 7500 |  |
| F16 |  | 17328 |  |
| F17 |  | 0 |  |
| F20 |  | 0 |  |
| B27 |  | 0 |  |
| B28 |  | 0.1 |  |
| B29 |  | 0.2 |  |
| B30 |  | 0.33 |  |
| B31 |  | 0.25 |  |
| A11 |  | 46721 |  |

### Report

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E87 | Sales turnover in the year | 341700 | gl-cor:amount (report.turnover) |
| H87 | Sales turnover last year | 0 | gl-cor:amount (report.priorTurnover) |
| D89 | Trading margin | 0.945019998048971 | gl-cor:percentage (report.margin) |
| D94 | Dividend declared | 15000 | gl-cor:amount (report.dividend) |
| I95 | Ordinary shares issued | 100 | gl-cor:quantity (report.sharesIssued) |
| F22 |  | 46721 |  |
| A97 |  | Carol Smith |  |
| F97 |  | 60 |  |
| A98 |  | David Brown |  |
| F98 |  | 25 |  |

### Stock

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| D6 | Opening Stock | 10000 | accounts.assets.stock (opening) |
| AB30 | Closing Stock (physical count) | 6000 | accounts.assets.stock (closing) |
| D30 | Closing Stock (calculated) | 6102.00000000002 | accounts.assets.stock (calculated) |
| Z30 | Stock loss adjustment | -102.000000000015 | accounts.assets.stock (lossAdjustment) |
| Z32 | Write-down to estimated selling price | 0 | accounts.assets.stock (writeDown) |

### TrialBalance

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| D4 | Opening: Intangible Assets Cost | 0 | accounts.assets.intangible-assets (opening cost) |
| D5 | Opening: Intangible Assets Amortisation | 0 | accounts.assets.intangible-assets (opening amortisation) |
| D6 | Opening: Fixed Asset Land & Property | 200000 | accounts.assets (opening cost) |
| D7 | Opening: Fixed Asset Plant & Machinery | 0 | accounts.assets.plant-and-machinery (opening cost) |
| D8 | Opening: Fixed Asset Fixtures & Fittings | 0 | accounts.assets.fixtures-and-fittings (opening cost) |
| D9 | Opening: Fixed Asset Computers | 3000 | accounts.assets.computer-equipment (opening cost) |
| D10 | Opening: Fixed Asset Motor Vehicles | 30000 | accounts.assets.motor-vehicles (opening cost) |
| D11 | Opening: Acc Depreciation Land & Property | -40000 | accounts.assets (opening dep) |
| D12 | Opening: Acc Depreciation Plant & Machinery | 0 | accounts.assets.plant-and-machinery (opening dep) |
| D13 | Opening: Acc Depreciation Fixtures | 0 | accounts.assets.fixtures-and-fittings (opening dep) |
| D14 | Opening: Acc Depreciation Computers | -270 | accounts.assets.computer-equipment (opening dep) |
| D15 | Opening: Acc Depreciation Motor Vehicles | -9828 | accounts.assets.motor-vehicles (opening dep) |
| D19 | Opening: Stock | 10000 | accounts.assets.stock (opening) |
| D20 | Opening: Trade Debtors | 11160 | accounts.assets.trade-debtors (opening) |
| D21 | Opening: Prepayments & Accrued Income | 0 | accounts.assets.prepayments-and-accrued-income (opening) |
| D22 | Opening: Bank Current Account | 25000 | accounts.assets.current-account (opening) |
| D23 | Opening: Bank Savings Account | 5000 | accounts.assets.savings-account (opening) |
| D24 | Opening: Credit Card Account | 0 | accounts.assets.credit-card-account (opening) |
| D25 | Opening: Cash Account | 500 | accounts.assets.cash-account (opening) |
| D27 | Opening: Accruals & Deferred Income | 0 | accounts.liabilities.accruals-and-deferred-income (opening) |
| D28 | Opening: Trade Creditors | -2400 | accounts.liabilities.trade-creditors (opening) |
| D29 | Opening: Net Wages Creditor | 0 | openingBalance.net_wages_due |
| D30 | Opening: Other Deductions from Wages | 0 | openingBalance.wage_deductions_due |
| D31 | Opening: Dividends Creditor | 0 | accounts.capital.dividends (opening) |
| D32 | Opening: Creditor HMRC CIS | 0 | openingBalance.cis_due |
| D33 | Opening: Creditor HMRC Vat | -1500 | accounts.liabilities.vat-liability (opening) |
| D34 | Opening: Creditor HMRC Paye | 0 | openingBalance.paye_due |
| D35 | Opening: Creditor HMRC Corporation Tax | -4500 | accounts.liabilities.corporation-tax-liability (opening) |
| D36 | Opening: Called Up Share Capital Not Paid | 0 | accounts.assets.share-capital-not-paid (opening) |
| D38 | Opening: Provisions for Liabilities | 0 | accounts.liabilities.provisions-for-liabilities (opening) |
| D39 | Opening: Directors Loan Account | -20000 | accounts.liabilities.directors-loan-account (opening) |
| D40 | Opening: Creditor Long Term | -25000 | accounts.liabilities.long-term-creditors (opening) |
| D41 | Opening: Loans and Finance Leases Within One Year | 0 | accounts.liabilities.loans-due-within-one-year (opening) |
| D42 | Opening: Share Capital | -100 | accounts.capital.share-capital (opening) |
| D43 | Opening: Revenue Reserve P&L Account | -181062 | accounts.capital.retained-earnings (opening) |
| D45 | Opening: Deferred Tax | 0 | accounts.liabilities.deferred-tax (opening) |
| D91 | **Opening Balances Audit Check** | 0 | gl-cor:amount (openingColumnCheck) |
| EJ4 | Final: Intangible Assets Cost | 0 | accounts.assets.intangible-assets (final) |
| EJ5 | Final: Intangible Assets Amortisation | 0 | accounts.assets.intangible-assets-amortisation (final) |
| EJ20 | Final: Trade Debtors | 7540 | accounts.assets.trade-debtors (final) |
| EJ21 | Final: Prepayments & Accrued Income | 0 | accounts.assets.prepayments-and-accrued-income (final) |
| EJ22 | Final: Bank Current Account | 181215.43 | accounts.assets.current-account (final) |
| EJ23 | Final: Bank Savings Account | 10275 | accounts.assets.savings-account (final) |
| EJ24 | Final: Credit Card Account | 1025 | accounts.assets.credit-card-account (final) |
| EJ25 | Final: Cash Account | 480 | accounts.assets.cash-account (final) |
| EJ26 | Final: Intra Cash & Bank Transfers | 0 | gl-cor:amount (intraTransfers) |
| EJ27 | Final: Accruals & Deferred Income | 0 | accounts.liabilities.accruals-and-deferred-income (final) |
| EJ29 | Final: Net Wages Creditor | 0 | openingBalance.net_wages_due (final) |
| EJ30 | Final: Other Deductions from Wages | 0 | openingBalance.wage_deductions_due (final) |
| EJ31 | Final: Dividends Creditor | 0 | accounts.capital.dividends (final) |
| EJ36 | Final: Called Up Share Capital Not Paid | 0 | accounts.assets.share-capital-not-paid (final) |
| EJ38 | Final: Provisions for Liabilities | 0 | accounts.liabilities.provisions-for-liabilities (final) |
| EJ39 | Final: Directors Loan Account | -13000 | accounts.liabilities.directors-loan-account (final) |
| EJ40 | Final: Creditor Long Term | -33650 | accounts.liabilities.long-term-creditors (final) |
| EJ41 | Final: Loans and Finance Leases Within One Year | -11350 | accounts.liabilities.loans-due-within-one-year (final) |
| EJ45 | Final: Deferred Tax | 0 | accounts.liabilities.deferred-tax (final) |
| EJ48 | Final: Dividends declared | 15000 | gl-cor:amount (dividendsDeclared) |
| EJ50 | Final: Deferred Tax Charge | 0 | gl-cor:amount (deferredTaxCharge) |
| EJ90 | Final: Business Entertainment (code e) | 291.666666666667 | accounts.purchases.business-entertainment (final) |
| EJ91 | **Audit Accuracy Check** | 0 | gl-cor:amount (trialBalanceCheck) |
| EJ66 |  | 17576 |  |
| EJ28 |  | -11182.25 |  |
| EJ32 |  | 0 |  |
| EJ33 |  | -10618.1633333334 |  |
| EJ34 |  | 0 |  |
| EJ35 |  | -31935.36 |  |
| EH35 |  | 0 |  |
| L34 |  | -1673.2 |  |

### Admin

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 100 |  |
| G7 |  | 100 |  |
| G6 |  | 12.67 |  |
| G8 |  | 12.67 |  |
| G15 |  | 0 |  |
| G16 |  | 0.1 |  |
| G17 |  | 0.2 |  |
| G18 |  | 0.33 |  |
| G19 |  | 0.25 |  |
| N16 |  | 10000 |  |
| O16 |  | 0.55 |  |
| N17 |  | 10001 |  |
| O17 |  | 0.25 |  |
| M19 |  | 20 |  |
| M21 |  | 20 |  |
| P6 |  | 19 |  |
| R6 |  | 25 |  |
| S6 |  | 0.015 |  |
| T6 |  | 50000 |  |
| U6 |  | 250000 |  |
| P7 |  | 19 |  |
| R7 |  | 25 |  |
| S7 |  | 0.015 |  |
| T7 |  | 50000 |  |
| U7 |  | 250000 |  |
| P14 |  | 0 |  |
| F21 |  | 46721 |  |
| B9 |  | 46357 |  |
| B32 |  | 46721 |  |
| K6 |  | 2026 |  |
| L6 |  | 46357 |  |
| N6 |  | 46477 |  |
| K7 |  | 2027 |  |
| L7 |  | 46478 |  |
| N7 |  | 46721 |  |

### Journals

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| J16 | Lines under no journal code, check | 0 |  |
| L15 | Trade debtors (DR), year total | 0 |  |
| L16 | Trade debtors (DR), check | 0 |  |
| M15 | Doubtful debts provision (DDP), year total | 0 |  |
| M16 | Doubtful debts provision (DDP), check | 0 |  |
| N15 | Prepayments and accrued income (PA), year total | 0 |  |
| N16 | Prepayments and accrued income (PA), check | 0 |  |
| O15 | Accruals and deferred income (AC), year total | 0 |  |
| O16 | Accruals and deferred income (AC), check | 0 |  |
| P15 | Trade creditors (CR), year total | 0 |  |
| P16 | Trade creditors (CR), check | 0 |  |
| Q15 | Net wages due (NW), year total | 0 |  |
| Q16 | Net wages due (NW), check | 0 |  |
| R15 | Deductions from wages due (WD), year total | 0 |  |
| R16 | Deductions from wages due (WD), check | 0 |  |
| S15 | Pension contributions due (PN), year total | 0 |  |
| S16 | Pension contributions due (PN), check | 0 |  |
| T15 | Dividends (DV), year total | 0 |  |
| T16 | Dividends (DV), check | 0 |  |
| U15 | CIS liability (RC), year total | 0 |  |
| U16 | CIS liability (RC), check | 0 |  |
| V15 | VAT liability (RV), year total | 0 |  |
| V16 | VAT liability (RV), check | 0 |  |
| W15 | PAYE and NI liability (RP), year total | 0 |  |
| W16 | PAYE and NI liability (RP), check | 0 |  |
| X15 | Long term debtors (LDR), year total | 0 |  |
| X16 | Long term debtors (LDR), check | 0 |  |
| Y15 | Provisions for liabilities (PRV), year total | 0 |  |
| Y16 | Provisions for liabilities (PRV), check | 0 |  |
| Z15 | Directors loan account (DL), year total | 0 |  |
| Z16 | Directors loan account (DL), check | 0 |  |
| AA15 | Long term creditors (LCR), year total | 0 |  |
| AA16 | Long term creditors (LCR), check | 0 |  |
| AB15 | Loans due within one year (LN), year total | 0 |  |
| AB16 | Loans due within one year (LN), check | 0 |  |
| AC15 | Retained earnings (RE), year total | 0 |  |
| AC16 | Retained earnings (RE), check | 0 |  |
| AD15 | Capital reserves (CAP), year total | 0 |  |
| AD16 | Capital reserves (CAP), check | 0 |  |
| AE15 | Sales product A (SA), year total | 0 |  |
| AE16 | Sales product A (SA), check | 0 |  |
| AF15 | Sales product B (SB), year total | 0 |  |
| AF16 | Sales product B (SB), check | 0 |  |
| AG15 | Sales product C (SC), year total | 0 |  |
| AG16 | Sales product C (SC), check | 0 |  |
| AH15 | Other income (OI), year total | 0 |  |
| AH16 | Other income (OI), check | 0 |  |
| AI15 | Investment grants received (IG), year total | 0 |  |
| AI16 | Investment grants received (IG), check | 0 |  |
| AJ15 | Purchases of stock and materials (STK), year total | 0 |  |
| AJ16 | Purchases of stock and materials (STK), check | 0 |  |
| AK15 | Subcontractors (SUB), year total | 0 |  |
| AK16 | Subcontractors (SUB), check | 0 |  |
| AL15 | Other direct costs (ODC), year total | 0 |  |
| AL16 | Other direct costs (ODC), check | 0 |  |
| AM15 | Exchange gains and losses (FX), year total | 0 |  |
| AM16 | Exchange gains and losses (FX), check | 0 |  |
| AN15 | Casual wages (non-PAYE) (CW), year total | 0 |  |
| AN16 | Casual wages (non-PAYE) (CW), check | 0 |  |
| AO15 | Directors wages (DW), year total | 0 |  |
| AO16 | Directors wages (DW), check | 0 |  |
| AP15 | Rent and rates (RR), year total | 0 |  |
| AP16 | Rent and rates (RR), check | 0 |  |
| AQ15 | Light and heat (LH), year total | 0 |  |
| AQ16 | Light and heat (LH), check | 0 |  |
| AR15 | Distribution and transport (TR), year total | 0 |  |
| AR16 | Distribution and transport (TR), check | 0 |  |
| AS15 | Equipment, tools and plant hire (EH), year total | 0 |  |
| AS16 | Equipment, tools and plant hire (EH), check | 0 |  |
| AT15 | Repairs and maintenance (RM), year total | 0 |  |
| AT16 | Repairs and maintenance (RM), check | 0 |  |
| AU15 | Consumable materials (CM), year total | 0 |  |
| AU16 | Consumable materials (CM), check | 0 |  |
| AV15 | Advertising and promotion (AD), year total | 0 |  |
| AV16 | Advertising and promotion (AD), check | 0 |  |
| AW15 | Telephone, postage and stationery (TPS), year total | 0 |  |
| AW16 | Telephone, postage and stationery (TPS), check | 0 |  |
| AX15 | Travel and hotels (TH), year total | 0 |  |
| AX16 | Travel and hotels (TH), check | 0 |  |
| AY15 | Motor vehicle expenses (MV), year total | 0 |  |
| AY16 | Motor vehicle expenses (MV), check | 0 |  |
| AZ15 | Insurance (IN), year total | 0 |  |
| AZ16 | Insurance (IN), check | 0 |  |
| BA15 | Leasing charges (LE), year total | 0 |  |
| BA16 | Leasing charges (LE), check | 0 |  |
| BB15 | Legal and professional fees (LP), year total | 0 |  |
| BB16 | Legal and professional fees (LP), check | 0 |  |
| BC15 | Interest payable (INT), year total | 0 |  |
| BC16 | Interest payable (INT), check | 0 |  |
| BD15 | Bad debts written off (BW), year total | 0 |  |
| BD16 | Bad debts written off (BW), check | 0 |  |
| BE15 | Bank interest paid (J), year total | 0 |  |
| BE16 | Bank interest paid (J), check | 0 |  |
| BF15 | Charitable donations (DON), year total | 0 |  |
| BF16 | Charitable donations (DON), check | 0 |  |
| BG15 | Goodwill written off (GW), year total | 0 |  |
| BG16 | Goodwill written off (GW), check | 0 |  |
| BH15 | Business entertainment (ENT), year total | 0 |  |
| BH16 | Business entertainment (ENT), check | 0 |  |

### WagesInterface

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C4 |  | 5700 |  |
| D4 |  | 800 |  |
| E4 |  | 296 |  |
| F4 |  | 0 |  |
| G4 |  | 4604 |  |
| H4 |  | 570 |  |
| I4 |  | 0 |  |
| M4 |  | 0 |  |
| N4 |  | 0 |  |
| O4 |  | 0 |  |
| P4 |  | 0 |  |
| Q4 |  | 0 |  |
| C5 |  | 5700 |  |
| D5 |  | 800 |  |
| E5 |  | 296 |  |
| F5 |  | 0 |  |
| G5 |  | 4604 |  |
| H5 |  | 570 |  |
| I5 |  | 0 |  |
| M5 |  | 0 |  |
| N5 |  | 0 |  |
| O5 |  | 0 |  |
| P5 |  | 0 |  |
| Q5 |  | 0 |  |
| C6 |  | 5700 |  |
| D6 |  | 800 |  |
| E6 |  | 296 |  |
| F6 |  | 0 |  |
| G6 |  | 4604 |  |
| H6 |  | 570 |  |
| I6 |  | 0 |  |
| M6 |  | 0 |  |
| N6 |  | 0 |  |
| O6 |  | 0 |  |
| P6 |  | 0 |  |
| Q6 |  | 0 |  |
| C7 |  | 5700 |  |
| D7 |  | 800 |  |
| E7 |  | 296 |  |
| F7 |  | 0 |  |
| G7 |  | 4604 |  |
| H7 |  | 570 |  |
| I7 |  | 0 |  |
| M7 |  | 0 |  |
| N7 |  | 0 |  |
| O7 |  | 0 |  |
| P7 |  | 0 |  |
| Q7 |  | 0 |  |
| C8 |  | 5700 |  |
| D8 |  | 800 |  |
| E8 |  | 296 |  |
| F8 |  | 0 |  |
| G8 |  | 4604 |  |
| H8 |  | 570 |  |
| I8 |  | 0 |  |
| M8 |  | 0 |  |
| N8 |  | 0 |  |
| O8 |  | 0 |  |
| P8 |  | 0 |  |
| Q8 |  | 0 |  |
| C9 |  | 5700 |  |
| D9 |  | 800 |  |
| E9 |  | 296 |  |
| F9 |  | 0 |  |
| G9 |  | 4604 |  |
| H9 |  | 570 |  |
| I9 |  | 0 |  |
| M9 |  | 0 |  |
| N9 |  | 0 |  |
| O9 |  | 0 |  |
| P9 |  | 0 |  |
| Q9 |  | 0 |  |
| C10 |  | 5700 |  |
| D10 |  | 800 |  |
| E10 |  | 296 |  |
| F10 |  | 0 |  |
| G10 |  | 4604 |  |
| H10 |  | 570 |  |
| I10 |  | 0 |  |
| M10 |  | 0 |  |
| N10 |  | 0 |  |
| O10 |  | 0 |  |
| P10 |  | 0 |  |
| Q10 |  | 0 |  |
| C11 |  | 5700 |  |
| D11 |  | 800 |  |
| E11 |  | 296 |  |
| F11 |  | 0 |  |
| G11 |  | 4604 |  |
| H11 |  | 570 |  |
| I11 |  | 0 |  |
| M11 |  | 0 |  |
| N11 |  | 0 |  |
| O11 |  | 0 |  |
| P11 |  | 0 |  |
| Q11 |  | 0 |  |
| C12 |  | 5700 |  |
| D12 |  | 800 |  |
| E12 |  | 296 |  |
| F12 |  | 0 |  |
| G12 |  | 4604 |  |
| H12 |  | 570 |  |
| I12 |  | 0 |  |
| M12 |  | 0 |  |
| N12 |  | 0 |  |
| O12 |  | 0 |  |
| P12 |  | 0 |  |
| Q12 |  | 0 |  |
| C13 |  | 5700 |  |
| D13 |  | 800 |  |
| E13 |  | 296 |  |
| F13 |  | 0 |  |
| G13 |  | 4604 |  |
| H13 |  | 570 |  |
| I13 |  | 0 |  |
| M13 |  | 0 |  |
| N13 |  | 0 |  |
| O13 |  | 0 |  |
| P13 |  | 0 |  |
| Q13 |  | 0 |  |
| C14 |  | 5700 |  |
| D14 |  | 800 |  |
| E14 |  | 296 |  |
| F14 |  | 0 |  |
| G14 |  | 4604 |  |
| H14 |  | 570 |  |
| I14 |  | 0 |  |
| M14 |  | 0 |  |
| N14 |  | 0 |  |
| O14 |  | 0 |  |
| P14 |  | 0 |  |
| Q14 |  | 0 |  |
| C15 |  | 5700 |  |
| D15 |  | 800 |  |
| E15 |  | 296 |  |
| F15 |  | 0 |  |
| G15 |  | 4604 |  |
| H15 |  | 570 |  |
| I15 |  | 0 |  |
| M15 |  | 0 |  |
| N15 |  | 0 |  |
| O15 |  | 0 |  |
| P15 |  | 0 |  |
| Q15 |  | 0 |  |
| C17 |  | 1048 |  |
| D17 |  | 0 |  |
| E17 |  | 0 |  |
| F17 |  | 0 |  |
| G17 |  | 1048 |  |
| H17 |  | 7.2 |  |
| M17 |  | 0 |  |
| N17 |  | 0 |  |
| C18 |  | 1048 |  |
| D18 |  | 0 |  |
| E18 |  | 0 |  |
| F18 |  | 0 |  |
| G18 |  | 1048 |  |
| H18 |  | 7.2 |  |
| M18 |  | 0 |  |
| N18 |  | 0 |  |
| C19 |  | 1048 |  |
| D19 |  | 0 |  |
| E19 |  | 0 |  |
| F19 |  | 0 |  |
| G19 |  | 1048 |  |
| H19 |  | 7.2 |  |
| M19 |  | 0 |  |
| N19 |  | 0 |  |
| C20 |  | 1048 |  |
| D20 |  | 0 |  |
| E20 |  | 0 |  |
| F20 |  | 0 |  |
| G20 |  | 1048 |  |
| H20 |  | 7.2 |  |
| M20 |  | 0 |  |
| N20 |  | 0 |  |
| C21 |  | 1048 |  |
| D21 |  | 0 |  |
| E21 |  | 0 |  |
| F21 |  | 0 |  |
| G21 |  | 1048 |  |
| H21 |  | 7.2 |  |
| M21 |  | 0 |  |
| N21 |  | 0 |  |
| C22 |  | 1048 |  |
| D22 |  | 0 |  |
| E22 |  | 0 |  |
| F22 |  | 0 |  |
| G22 |  | 1048 |  |
| H22 |  | 7.2 |  |
| M22 |  | 0 |  |
| N22 |  | 0 |  |
| C23 |  | 1048 |  |
| D23 |  | 0 |  |
| E23 |  | 0 |  |
| F23 |  | 0 |  |
| G23 |  | 1048 |  |
| H23 |  | 7.2 |  |
| M23 |  | 0 |  |
| N23 |  | 0 |  |
| C24 |  | 1048 |  |
| D24 |  | 0 |  |
| E24 |  | 0 |  |
| F24 |  | 0 |  |
| G24 |  | 1048 |  |
| H24 |  | 7.2 |  |
| M24 |  | 0 |  |
| N24 |  | 0 |  |
| C25 |  | 1048 |  |
| D25 |  | 0 |  |
| E25 |  | 0 |  |
| F25 |  | 0 |  |
| G25 |  | 1048 |  |
| H25 |  | 7.2 |  |
| M25 |  | 0 |  |
| N25 |  | 0 |  |
| C26 |  | 1048 |  |
| D26 |  | 0 |  |
| E26 |  | 0 |  |
| F26 |  | 0 |  |
| G26 |  | 1048 |  |
| H26 |  | 7.2 |  |
| M26 |  | 0 |  |
| N26 |  | 0 |  |
| C27 |  | 1048 |  |
| D27 |  | 0 |  |
| E27 |  | 0 |  |
| F27 |  | 0 |  |
| G27 |  | 1048 |  |
| H27 |  | 7.2 |  |
| M27 |  | 0 |  |
| N27 |  | 0 |  |
| C28 |  | 1048 |  |
| D28 |  | 0 |  |
| E28 |  | 0 |  |
| F28 |  | 0 |  |
| G28 |  | 1048 |  |
| H28 |  | 7.2 |  |
| M28 |  | 0 |  |
| N28 |  | 0 |  |

### Sales.xlsx!Dec

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5566.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 27833.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Jan

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5486.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 27433.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Feb

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5866.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 29333.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5626.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 28133.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Apr

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5586.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 30433.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!May

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5626.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 28133.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Jun

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 8426.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 42133.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 12500 |  |

### Sales.xlsx!Jul

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5886.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 29433.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Aug

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5466.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 27333.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Sep

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5906.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 29533.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Oct

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5726.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 28633.3333333333 |  |
| T1 |  | 0 |  |
| U1 |  | 0 |  |

### Sales.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 5106.66666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 25533.3333333333 |  |
| T1 |  | -300 |  |
| U1 |  | 0 |  |

### Purchases.xlsx!Dec

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 605.5 |  |
| I1 |  | 3027.5 |  |
| G2 |  | 20 |  |
| H1 |  | 4505.75 |  |
| O1 |  | 500 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 0 |  |

### Purchases.xlsx!Jan

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 1053.5 |  |
| I1 |  | 5267.5 |  |
| G2 |  | 20 |  |
| H1 |  | 5321.5 |  |
| O1 |  | 600 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 1500 |  |

### Purchases.xlsx!Feb

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 4052.83333333333 |  |
| I1 |  | 20264.1666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 20604.1666666667 |  |
| O1 |  | 300 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 13000 |  |

### Purchases.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 1006.5 |  |
| I1 |  | 5032.5 |  |
| G2 |  | 20 |  |
| H1 |  | 8052.75 |  |
| O1 |  | 600 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 1000 |  |

### Purchases.xlsx!Apr

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 652.833333333333 |  |
| I1 |  | 3264.16666666667 |  |
| G2 |  | 20 |  |
| H1 |  | 4102.41666666667 |  |
| O1 |  | 450 |  |
| R1 |  | 0 |  |
| S1 |  | 800 |  |
| AI1 |  | 0 |  |

### Purchases.xlsx!May

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 2182.5 |  |
| I1 |  | 10912.5 |  |
| G2 |  | 20 |  |
| H1 |  | 11192.5 |  |
| O1 |  | 200 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 7000 |  |

### Purchases.xlsx!Jun

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 7100.5 |  |
| I1 |  | 35502.5 |  |
| G2 |  | 20 |  |
| H1 |  | 35905.25 |  |
| O1 |  | 400 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 30000 |  |

### Purchases.xlsx!Jul

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 1139.5 |  |
| I1 |  | 5697.5 |  |
| G2 |  | 20 |  |
| H1 |  | 5778.5 |  |
| O1 |  | 700 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 0 |  |

### Purchases.xlsx!Aug

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 622.5 |  |
| I1 |  | 3112.5 |  |
| G2 |  | 20 |  |
| H1 |  | 8829 |  |
| O1 |  | 400 |  |
| R1 |  | 5000 |  |
| S1 |  | 0 |  |
| AI1 |  | 0 |  |

### Purchases.xlsx!Sep

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 745.5 |  |
| I1 |  | 3727.5 |  |
| G2 |  | 20 |  |
| H1 |  | 3765.75 |  |
| O1 |  | 500 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 0 |  |

### Purchases.xlsx!Oct

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 727.5 |  |
| I1 |  | 3637.5 |  |
| G2 |  | 20 |  |
| H1 |  | 3669 |  |
| O1 |  | 550 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 0 |  |

### Purchases.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G1 |  | 590.5 |  |
| I1 |  | 2952.5 |  |
| G2 |  | 20 |  |
| H1 |  | 3136 |  |
| O1 |  | 250 |  |
| R1 |  | 0 |  |
| S1 |  | 0 |  |
| AI1 |  | 0 |  |

### Vatreturns.xlsx!VATQtr1

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 46446 |  |
| G7 |  | 46484 |  |
| G9 |  | 16920 |  |
| G13 |  | 16920 |  |
| G15 |  | 5711.83333333333 |  |
| G17 |  | 11208.1666666667 |  |
| G21 |  | 84599.9999999999 |  |
| G23 |  | 30431.4166666667 |  |

### Vatreturns.xlsx!VATQtr2

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 46538 |  |
| G7 |  | 46575 |  |
| G9 |  | 16840 |  |
| G13 |  | 16840 |  |
| G15 |  | 3841.83333333333 |  |
| G17 |  | 12998.1666666667 |  |
| G21 |  | 86699.9999999999 |  |
| G23 |  | 23347.6666666667 |  |

### Vatreturns.xlsx!VATQtr3

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 46630 |  |
| G7 |  | 46667 |  |
| G9 |  | 19780 |  |
| G13 |  | 19780 |  |
| G15 |  | 8862.5 |  |
| G17 |  | 10917.5 |  |
| G21 |  | 98899.9999999999 |  |
| G23 |  | 50512.75 |  |

### Vatreturns.xlsx!VATQtr4

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 46721 |  |
| G7 |  | 46759 |  |
| G9 |  | 16740 |  |
| G13 |  | 16740 |  |
| G15 |  | 2063.5 |  |
| G17 |  | 14676.5 |  |
| G21 |  | 83699.9999999999 |  |
| G23 |  | 10570.75 |  |

### Vatreturns.xlsx!VATQtr5

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| G5 |  | 46812 |  |
| G7 |  | 46850 |  |
| G9 |  | 1100 |  |
| G13 |  | 1100 |  |
| G15 |  | 180 |  |
| G17 |  | 920 |  |
| G21 |  | 5500 |  |
| G23 |  | 900 |  |

### Vatreturns.xlsx!Vatinterface

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B4 |  | 46326 |  |
| C4 |  | 46363 |  |
| D4 |  | 4000 |  |
| F4 |  | 800 |  |
| H4 |  | 600 |  |
| J4 |  | 120 |  |
| M4 |  | 0 |  |
| N4 |  | 600 |  |
| B5 |  | 46356 |  |
| C5 |  | 46394 |  |
| D5 |  | 2000 |  |
| F5 |  | 400 |  |
| H5 |  | 1000 |  |
| J5 |  | 200 |  |
| M5 |  | 0 |  |
| N5 |  | 1000 |  |
| B6 |  | 46387 |  |
| C6 |  | 46425 |  |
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
| B7 |  | 46418 |  |
| C7 |  | 46453 |  |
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
| B8 |  | 46446 |  |
| C8 |  | 46484 |  |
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
| B9 |  | 46477 |  |
| C9 |  | 46514 |  |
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
| B10 |  | 46507 |  |
| C10 |  | 46545 |  |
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
| B11 |  | 46538 |  |
| C11 |  | 46575 |  |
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
| B12 |  | 46568 |  |
| C12 |  | 46606 |  |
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
| B13 |  | 46599 |  |
| C13 |  | 46637 |  |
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
| B14 |  | 46630 |  |
| C14 |  | 46667 |  |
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
| B15 |  | 46660 |  |
| C15 |  | 46698 |  |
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
| B16 |  | 46691 |  |
| C16 |  | 46728 |  |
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
| B17 |  | 46721 |  |
| C17 |  | 46759 |  |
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
| B18 |  | 46752 |  |
| C18 |  | 46790 |  |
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
| B19 |  | 46783 |  |
| C19 |  | 46819 |  |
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
| B20 |  | 46812 |  |
| C20 |  | 46850 |  |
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
| E1 | Total cost of every asset on the schedule, assets sold in the year included | 285500 |  |
| F1 | Total accumulated depreciation brought forward | 50098 |  |
| G1 | Total net book value brought forward (cost less depreciation brought forward) | 182902 |  |
| I1 | Total depreciation charged for the year | 13740 |  |
| J1 | Total accumulated depreciation carried forward (brought forward plus the charge) | 63838 |  |
| K1 | Total net book value carried forward, disposals removed | 208990 |  |
| Q1 | Total annual investment allowance claimed | 52500 |  |
| R1 | Total writing down allowance claimed | 1457.05 |  |
| S1 |  | 10042.95 |  |
| V1 | Sale proceeds of the assets sold in the year, net of VAT | 12500 |  |
| W1 | Cost of the assets sold in the year | 30000 |  |
| X1 | Accumulated depreciation on the assets sold in the year | 17328 |  |
| Y1 | Tax value that the disposals leave in the pools | 11500 |  |
| Z1 | Disposal proceeds above the tax value of the assets sold | 0 |  |
| AB1 |  | 0 |  |
| AF1 |  | 0 |  |
| AG1 |  | 0 |  |
| AI1 |  | 160000 |  |
| E57 | Cost of the assets owned at the start of the year | 233000 |  |
| E110 | Cost of the assets bought during the year | 52500 |  |
| E11 |  | 200000 |  |
| F11 |  | 40000 |  |
| I11 |  | 0 |  |
| W11 |  | 0 |  |
| X11 |  | 0 |  |
| E64 |  | 0 |  |
| F64 |  | 0 |  |
| I64 |  | 0 |  |
| W64 |  | 0 |  |
| X64 |  | 0 |  |
| B11 |  | Existing Land & Property |  |
| AB11 |  | 0 |  |
| H7 |  | 0 |  |
| E22 |  | 0 |  |
| F22 |  | 0 |  |
| I22 |  | 0 |  |
| W22 |  | 0 |  |
| X22 |  | 0 |  |
| E75 |  | 52500 |  |
| F75 |  | 0 |  |
| I75 |  | 5250 |  |
| W75 |  | 0 |  |
| X75 |  | 0 |  |
| B22 |  | Existing Plant & Machinery |  |
| AB22 |  | 0 |  |
| H13 |  | 0.1 |  |
| E30 |  | 0 |  |
| F30 |  | 0 |  |
| I30 |  | 0 |  |
| W30 |  | 0 |  |
| X30 |  | 0 |  |
| E83 |  | 0 |  |
| F83 |  | 0 |  |
| I83 |  | 0 |  |
| W83 |  | 0 |  |
| X83 |  | 0 |  |
| B30 |  | Existing Fixtures & Fittings |  |
| AB30 |  | 0 |  |
| H24 |  | 0.2 |  |
| E41 |  | 3000 |  |
| F41 |  | 270 |  |
| I41 |  | 990 |  |
| W41 |  | 0 |  |
| X41 |  | 0 |  |
| E94 |  | 0 |  |
| F94 |  | 0 |  |
| I94 |  | 0 |  |
| W94 |  | 0 |  |
| X94 |  | 0 |  |
| B41 |  | Existing Computers |  |
| AB41 |  | 0 |  |
| H32 |  | 0.33 |  |
| E55 |  | 30000 |  |
| F55 |  | 9828 |  |
| I55 |  | 7500 |  |
| W55 |  | 30000 |  |
| X55 |  | 17328 |  |
| E108 |  | 0 |  |
| F108 |  | 0 |  |
| I108 |  | 0 |  |
| W108 |  | 0 |  |
| X108 |  | 0 |  |
| B55 |  | Existing Motor Vehicles |  |
| AB55 |  | 0 |  |
| H43 |  | 0.25 |  |
| O50 |  | 24000 |  |
| V50 |  | 12500 |  |
| R50 |  | 1457.05 |  |
| S50 |  | 10042.95 |  |
| Y50 |  | 11500 |  |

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
| J8 |  | 650 |  |
| K8 |  | 100 |  |
| I10 |  | 405 |  |
| J10 |  | 350 |  |
| K10 |  | 55 |  |
| M2 |  | 11350 |  |
| M8 |  | 7150 |  |
| M10 |  | 4200 |  |
| N2 |  | 0 |  |
| N8 |  | 0 |  |
| N10 |  | 0 |  |

### Fixedassets.xlsx!Intangibles

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E1 |  | 46357 |  |
| G1 |  | 46721 |  |
| G15 |  | 0 |  |
| H15 |  | 0 |  |
| J15 |  | 0 |  |
| K15 |  | 0 |  |
| L15 |  | 0 |  |
| N15 |  | 0 |  |
| O15 |  | 0 |  |
| P15 |  | 0 |  |
| Q15 |  | 0 |  |
| R15 |  | 0 |  |
| S15 |  | 0 |  |
| T15 |  | 0 |  |

### Fixedassets.xlsx!Leases

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| E1 |  | 46357 |  |
| G1 |  | 46721 |  |
| O15 |  | 0 |  |
| P15 |  | 0 |  |
| V15 |  | 0 |  |
| W15 |  | 0 |  |
| X15 |  | 0 |  |
| Y15 |  | 0 |  |
| Z15 |  | 0 |  |
| AA15 |  | 0 |  |
| AB15 |  | 0 |  |
| AC15 |  | 0 |  |
| AD15 |  | 0 |  |
| AE15 |  | 0 |  |
| AH15 |  | 0 |  |
| AI15 |  | 0 |  |
| AJ15 |  | 0 |  |
| AK15 |  | 0 |  |
| AL15 |  | 0 |  |
| AM15 |  | 0 |  |
| AN15 |  | 0 |  |
| AO15 |  | 0 |  |
| AP15 |  | 0 |  |
| AQ15 |  | 0 |  |
| AR15 |  | 0 |  |
| AS15 |  | 0 |  |
| AT15 |  | 0 |  |

### Payslips.xlsx!Payment

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B4 |  | 46507 |  |
| C4 |  | 46529 |  |
| D4 |  | 873.2 |  |
| E4 |  | 800 |  |
| I4 |  | 1673.2 |  |
| B5 |  | 46538 |  |
| C5 |  | 46560 |  |
| D5 |  | 873.2 |  |
| E5 |  | 800 |  |
| I5 |  | 1673.2 |  |
| B6 |  | 46568 |  |
| C6 |  | 46590 |  |
| D6 |  | 873.2 |  |
| E6 |  | 800 |  |
| I6 |  | 1673.2 |  |
| B7 |  | 46599 |  |
| C7 |  | 46621 |  |
| D7 |  | 873.2 |  |
| E7 |  | 800 |  |
| I7 |  | 1673.2 |  |
| B8 |  | 46630 |  |
| C8 |  | 46652 |  |
| D8 |  | 873.2 |  |
| E8 |  | 800 |  |
| I8 |  | 1673.2 |  |
| B9 |  | 46660 |  |
| C9 |  | 46682 |  |
| D9 |  | 873.2 |  |
| E9 |  | 800 |  |
| I9 |  | 1673.2 |  |
| B10 |  | 46691 |  |
| C10 |  | 46713 |  |
| D10 |  | 873.2 |  |
| E10 |  | 800 |  |
| I10 |  | 1673.2 |  |
| B11 |  | 46721 |  |
| C11 |  | 46743 |  |
| D11 |  | 873.2 |  |
| E11 |  | 800 |  |
| I11 |  | 1673.2 |  |
| B12 |  | 46752 |  |
| C12 |  | 46774 |  |
| D12 |  | 873.2 |  |
| E12 |  | 800 |  |
| I12 |  | 1673.2 |  |
| B13 |  | 46783 |  |
| C13 |  | 46805 |  |
| D13 |  | 873.2 |  |
| E13 |  | 800 |  |
| I13 |  | 1673.2 |  |
| B14 |  | 46812 |  |
| C14 |  | 46834 |  |
| D14 |  | 873.2 |  |
| E14 |  | 800 |  |
| I14 |  | 1673.2 |  |
| B15 |  | 46843 |  |
| C15 |  | 46865 |  |
| D15 |  | 873.2 |  |
| E15 |  | 800 |  |
| I15 |  | 1673.2 |  |

### Payslips.xlsx!Payslips

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| H3 |  | Jan |  |
| H4 |  | 48 |  |
| L7 |  | MONTHLY PAYROLL |  |
| I9 |  | 46418 |  |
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
| M18 |  | 46418 |  |

### Payslips.xlsx!Admin

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| B2 |  | 46483 |  |
| A2 |  | Dec |  |
| C2 |  | 1 |  |
| D2 |  | 1 |  |
| F2 |  | 1 |  |
| A28 |  | Jan |  |
| B28 |  | 46509 |  |
| C28 |  | 5 |  |
| D28 |  | 2 |  |
| F28 |  | 1 |  |
| A56 |  | Feb |  |
| B56 |  | 46537 |  |
| C56 |  | 9 |  |
| D56 |  | 3 |  |
| F56 |  | 1 |  |
| A91 |  | Mar |  |
| B91 |  | 46572 |  |
| C91 |  | 14 |  |
| D91 |  | 4 |  |
| F91 |  | 1 |  |
| A119 |  | Apr |  |
| B119 |  | 46600 |  |
| C119 |  | 18 |  |
| D119 |  | 5 |  |
| F119 |  | 1 |  |
| A147 |  | May |  |
| B147 |  | 46628 |  |
| C147 |  | 22 |  |
| D147 |  | 6 |  |
| F147 |  | 1 |  |
| A182 |  | Jun |  |
| B182 |  | 46663 |  |
| C182 |  | 27 |  |
| D182 |  | 7 |  |
| F182 |  | 1 |  |
| A210 |  | Jul |  |
| B210 |  | 46691 |  |
| C210 |  | 31 |  |
| D210 |  | 8 |  |
| F210 |  | 1 |  |
| A238 |  | Aug |  |
| B238 |  | 46719 |  |
| C238 |  | 35 |  |
| D238 |  | 9 |  |
| F238 |  | 1 |  |
| A273 |  | Sep |  |
| B273 |  | 46754 |  |
| C273 |  | 40 |  |
| D273 |  | 10 |  |
| F273 |  | 1 |  |
| A301 |  | Oct |  |
| B301 |  | 46782 |  |
| C301 |  | 44 |  |
| D301 |  | 11 |  |
| F301 |  | 1 |  |
| A329 |  | Nov |  |
| B329 |  | 46810 |  |
| C329 |  | 48 |  |
| D329 |  | 12 |  |
| F329 |  | 1 |  |

### Payslips.xlsx!Dec

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46357 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Jan

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46388 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Feb

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K59 |  | 46419 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Mar

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46447 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |
| T41 |  | 0 |  |
| M49 |  | 46477 |  |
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

### Payslips.xlsx!Apr

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46478 |  |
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
| M49 |  | 46507 |  |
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

### Payslips.xlsx!May

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K59 |  | 46508 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Jun

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46539 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Jul

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46569 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Aug

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K59 |  | 46600 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Sep

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46631 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Oct

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K49 |  | 46661 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Payslips.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| K69 |  | 46692 |  |
| T1 |  | 577.2 |  |
| O1 |  | 296 |  |
| N1 |  | 800 |  |
| P1 |  | 0 |  |

### Companysecretary.xlsx!RegisterofMembers

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| F1 |  | 1 |  |
| G1 |  | 100 |  |
| H1 |  | 0 |  |
| A3 |  | Carol Smith |  |
| F3 |  | 1 |  |
| G3 |  | 60 |  |
| A4 |  | David Brown |  |
| F4 |  | 1 |  |
| G4 |  | 25 |  |
| A5 |  | Emma Wilson |  |
| F5 |  | 1 |  |
| G5 |  | 15 |  |

### Companysecretary.xlsx!Boardmeeting

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| F2 |  | 46721 |  |
| E4 |  | 15000 |  |

### Companysecretary.xlsx!Charges&Debentures

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C2 |  | 30000 |  |

### Companysecretary.xlsx!Directors&Secretary

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A2 |  | Carol Smith |  |
| B2 |  | 123 High Street, Manchester, M1 1AA |  |
| D2 |  | Director |  |
| D3 |  | Company Secretary |  |

### Companysecretary.xlsx!DirectorsInterests

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A2 |  | Carol Smith |  |
| B2 |  | 123 High Street, Manchester, M1 1AA |  |
| C2 |  | 43831 |  |

### expensesform.xlsx!Month 01

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 02

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 03

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 04

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 05

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 06

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 07

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 08

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 09

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 10

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 11

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

### expensesform.xlsx!Month 12

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| C30 |  | 0.55 |  |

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

### Currentaccount.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 183505.63 |  |
| A2 |  | 181215.43 |  |

### Savingaccount.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 5125 |  |
| A2 |  | 10275 |  |

### Cashaccount.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 492 |  |
| A2 |  | 480 |  |

### Creditcardaccount.xlsx!Nov

| Cell | DIY Label | Value | diya-gl mapping |
|------|-----------|-------|-----------------|
| A1 |  | 1025 |  |
| A2 |  | 1025 |  |
