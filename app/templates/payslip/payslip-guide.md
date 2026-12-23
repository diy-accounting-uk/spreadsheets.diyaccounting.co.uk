---
title: DIY Accounting Payslip User Guide
product: payslip
taxData: payroll
docs: Payslip User Guide
examples:
  - se-latest
  - ltd-latest
videos: {}
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# DIY Accounting Payslip User Guide {#payslip-user-guide}

`Payslips.xlsx` prints payslips for up to 5 employees and keeps a record of each pay run and of each payment to HMRC. You type the tax and National Insurance figures that your payroll software works out. The workbook adds them up, prints the payslip and shows what to pay HMRC each month.

The same workbook comes in three packages: Payslip 05 on its own, the Self Employed package and the Company package. In the Self Employed and Company packages the accounts read the wages from it.

## Contents {#payslip-contents}

- [What the workbook does](#payslip-what-it-does)
- [The worked example](#payslip-worked-example)
- [Save the workbook](#payslip-save)
- [Business details](#payslip-business-details)
- [Add an employee](#payslip-add-employee)
- [Starters with a P45 and tax code changes](#payslip-starters)
- [Directors](#payslip-directors)
- [A monthly pay run](#payslip-pay-run-monthly)
- [A weekly pay run](#payslip-pay-run-weekly)
- [Print a payslip](#payslip-print)
- [Statutory pay](#payslip-statutory-pay)
- [Pay HMRC](#payslip-pay-hmrc)
- [Employment Allowance](#payslip-employment-allowance)
- [Student loans, pensions and other deductions](#payslip-deductions)
- [Leavers and the new tax year](#payslip-leavers-and-new-year)
- [Link the payroll to the accounts](#payslip-link-to-accounts)
- [Protect and back up](#payslip-protect-and-back-up)
- [What the workbook does not do](#payslip-scope)
- [Contact Information](#payslip-contact-information)

## What the workbook does {#payslip-what-it-does}

The workbook:

- holds the details of up to 5 employees on the `Employee` sheet;
- records each weekly or monthly pay run on the 12 month tabs, `Apr` to `Mar`;
- prints a payslip for each employee and pay period on the `Payslips` sheet;
- shows what you owe HMRC each month, and what you paid, on the `Payment` sheet.

You work out the tax, the National Insurance and any statutory pay with payroll software, for example HMRC's free Basic PAYE Tools.[^REF667] That software also sends HMRC a Full Payment Submission (FPS) on or before each payday and an Employer Payment Summary (EPS) when you need one.[^REF664] You then type the same figures into this workbook. An employer may print its payslips with different software from its payroll software.[^REF668]

## The worked example {#payslip-worked-example}

This guide uses the Curdwell Cheese Shop, a made-up business. Two downloads hold its payroll, each in `Payslips.xlsx`: [the filled workbooks of L4](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l4.zip) and [the filled workbooks of L7](https://spreadsheets.diyaccounting.co.uk/examples/cheese-shop-l7.zip). The same steps open on diya-gl.co.uk as DIYA-GL books: [L4](https://diya-gl.co.uk/se.html?example=cheese-shop-l4) and [L7](https://diya-gl.co.uk/ltd.html?example=cheese-shop-l7). The figures come from HMRC's rates and thresholds for 2026 to 2027.

Step L4, Self Employed with an employee. Rosa Curdwell runs the shop as a sole trader. Megan Lowther starts as a shop assistant on 8 June 2026. She is paid monthly on tax code 1257L:

| Gross pay | Income Tax | Employee NI | Employer NI | Net pay |
|---:|---:|---:|---:|---:|
| 1,450.00 | 80.20 | 32.16 | 154.95 | 1,337.64 |

Step L7, Company with two directors and an employee. The shop is now Curdwell Cheese Ltd. All three are paid monthly:

| Employee | Slot | NI method | Gross pay | Income Tax | Employee NI | Employer NI |
|---|---|---|---:|---:|---:|---:|
| Rosa Curdwell, director | 01 | AL | 1,048.00 | 0.00 | 0.00 | 94.65 |
| Owen Garsdale, director, April to February | 02 | AN | 1,048.00 | 0.00 | 0.00 | 0.00 to 157.20 |
| Owen Garsdale, March, with a bonus of 3,000 | 02 | AN | 4,048.00 | 599.40 | 240.48 | 607.20 |
| Megan Lowther, shop assistant | 03 | | 1,450.00 | 80.20 | 32.16 | 154.95 |

The slot is the employee's block on the `Employee` sheet.

Each section below shows the cells to fill in with these figures.

## Save the workbook {#payslip-save}

1. Download the package.
2. Save every file in one folder before you open any of them. In a Self Employed or Company package, the accounts workbook reads `Payslips.xlsx` from the same folder. A file opened before it is saved can keep a link to the download folder.
3. Open `Payslips.xlsx` from that folder.

Use the package of the tax year you pay wages in. Each package holds the dates of one tax year, from 6 April to 5 April.

## Business details {#payslip-business-details}

The business details print on each payslip.

Where: `Payslips.xlsx`, sheet `Employee`, cells `Employee!D5` to `Employee!D9`.

Do:

1. In `Employee!D5`, type the business name. Example: Curdwell Cheese Shop.
2. In `Employee!D6`, type the first line of the address.
3. In `Employee!D7`, type the town or city.
4. In `Employee!D9`, type the postcode.
5. In `Employee!M11`, type Y when the business qualifies for Small Employers' Relief, or N when it does not. See [Statutory pay](#payslip-statutory-pay).

Check: `Employee!M9` shows the first day of the tax year, 06/04/26 in the 2026-27 workbook.

## Add an employee {#payslip-add-employee}

Each employee has a block of 26 rows with a fixed payroll number. Employee 01 starts at row 13, 02 at row 39, 03 at row 65, 04 at row 91 and 05 at row 117. The workbook holds 5 employees. The cells below are those of employee 01; add 26 rows for each next employee.

Where: sheet `Employee`, the block of employee 01.

Do, for Megan Lowther in step L4:

1. In `Employee!D15`, type the surname in capitals: LOWTHER.
2. In `Employee!D16`, type the forenames: Megan. The rows below, D17 to D20, are not used.
3. In `Employee!M15`, type the National Insurance number.
4. In `Employee!M17`, type the date of birth as DD/MM/YYYY.
5. In `Employee!D24`, type the start date: 08/06/2026. For an employee who works for you on 6 April, type 06/04 of the year.
6. In `Employee!D28`, select M for monthly pay or W for weekly pay: M.
7. Leave `Employee!D29`. It holds the fixed payroll number.
8. In a company, type D in `Employee!D30` for a director. See [Directors](#payslip-directors).

Check: `Employee!F24` shows 3, the month of the first payday. The employee's name shows on each month tab from that month.

![The Employee sheet of step L4: the business details and Megan Lowther as employee 01, starting on 08/06/2026, paid monthly](screenshots/employee-details.png)

The messages the workbook shows:

- START DATE ERROR or LEAVING DATE ERROR: the date is outside the tax year of the workbook. The message gives the first and the last day of the year, for example 06/04/26 TO 05/04/27. Type the date as DD/MM/YYYY.
- DATE OF BIRTH ERROR: the employee is under 16 at the end of the tax year. The message gives the last date of birth the workbook accepts.
- When a name does not show on a month tab, check the start date in `Employee!D24`, the leaving date in `Employee!D26` and the pay frequency in `Employee!D28`.

## Starters with a P45 and tax code changes {#payslip-starters}

A new employee gives you a P45 from their last job, or completes a starter checklist. The P45 shows their pay and tax from 6 April to the date they left, and their tax code.[^REF350] Your payroll software uses these figures. This workbook adds them to the year-to-date totals on the payslip.

Where: sheet `Employee`, the block of the employee.

Do:

1. In `Employee!D34`, type the pay to date from the P45.
2. In `Employee!D35`, type the tax to date from the P45.
3. In `Employee!H34`, select the week number of the first payday with you.
4. In `Employee!H35`, select the month number of the first payday with you.
5. In `Employee!M27`, type the number of the tax code only: 1257 for 1257L.
6. When the tax code changes in the year, type the new number in `Employee!M28` and the date it applies in `Employee!Q28`. `Employee!S28` shows the week or month it applies from. Use rows 29 and 30 for later changes.
7. When HMRC tells you to use the code on a week 1 or month 1 basis, select W1 or M1 in `Employee!O24`, and type the date in `Employee!Q24`.

Check: on the month tab of the first payday, the year-to-date gross pay and tax include the P45 figures, for example `Apr!V51` and `Apr!W51` for a monthly paid employee 01 who starts in April.

Type the full tax code, for example 1257L, in column D of each pay run. The payslip prints that code.

## Directors {#payslip-directors}

A director pays National Insurance on their earnings for the whole tax year, not on the pay of each period.[^REF352] There are two methods. The standard annual earnings period method (AN) works out the NI on the total pay so far in the year. The alternative method (AL) works it out on the pay of each period, then corrects the total at the last payment of the year. Your payroll software reports the method on the FPS.[^REF787]

Where: sheet `Employee`, the block of the director. For employee 02: `Employee!D54`, `Employee!D56` and `Employee!D57`.

Do, for Owen Garsdale in step L7:

1. In `Employee!D54`, select M. A director is paid monthly in this workbook.
2. In `Employee!D56`, select D.
3. In `Employee!D57`, select the method that your payroll software uses: AN.
4. Set your payroll software to the same method. Type the Income Tax and NI it gives for each month.

Check: the month tabs show D in column B for the director. In March, the month of the bonus, `Mar!M72` shows 4,048.00 and `Mar!R72` shows 3,208.12. Before March, Owen Garsdale's pay to date is under the 12,570 employee threshold, so his employee NI is 0.

Rosa Curdwell is employee 01 on method AL. Her pay of 1,048 a month is at the monthly threshold, so her employee NI is 0 in every month.

## A monthly pay run {#payslip-pay-run-monthly}

Each month tab has the weekly pay runs first, then the monthly pay run as the last block. The weekly blocks start at row 8, one every 10 rows. In a month with 4 paydays the monthly block starts at row 48. In a month with 5 paydays it starts at row 58. The monthly employees are on the third to the seventh row of the block, in payroll number order.

Where: sheet `Jun`, the monthly block from row 58. Employee 01 is on row 61.

Do, for Megan Lowther's June pay in step L4:

1. In `Jun!C61`, type the NI category letter: A.
2. In `Jun!D61`, type the tax code: 1257L.
3. In `Jun!K61`, type the basic pay: 1450. For pay from hours, type the hours in `Jun!I61` and the rate in `Jun!J61` instead.
4. In `Jun!L61`, type overtime, a bonus or tips, when there are any.
5. In `Jun!N61`, type the Income Tax: 80.20.
6. In `Jun!O61`, type the employee's NI: 32.16.
7. In `Jun!T61`, type the employer's NI: 154.95.

Check: `Jun!M61` shows the gross pay, 1,450.00. `Jun!R61` shows the net pay, 1,337.64.

To pay the same basic pay as last month, type Y in `Jul!T49` (the monthly block's One Click cell). Type the tax and NI as before.

The columns of a pay run:

| Column | Entry |
|---|---|
| C | NI category letter, usually A |
| D | Tax code, for example 1257L |
| G | Kind of statutory pay: SSP, SMP, SPP, SAP, ShPP, SPBP or SNCP |
| H | Amount of statutory pay |
| I, J | Hours and hourly rate, when pay is from hours |
| K | Basic pay, or the hours times the rate |
| L | Overtime, bonus or tips |
| N | Income Tax |
| O | Employee's NI |
| P | Student loan and postgraduate loan deductions |
| Q | Other deductions, for example the employee's pension contribution |
| T | Employer's NI |

The month tabs run from the 1st to the last day of each calendar month; `Apr` starts on 6 April. HMRC's tax months run from the 6th to the 5th.[^REF788] Enter a payday from the 1st to the 5th of a month on the previous month's tab, so that it counts in the tax month HMRC uses.

## A weekly pay run {#payslip-pay-run-weekly}

Where: the month tab, the weekly block of the week. The first block starts at row 8 and the next ones at rows 18, 28, 38 and 48. The week number is in column E of the block's second row, for example `Apr!E9`.

Do: fill in the same columns as for a monthly pay run, on the employee's row of the weekly block. Employee 01 is on the third row of the block, for example row 11 of `Apr` in week 1.

To pay the same basic pay as last week, type Y in the block's One Click cell, for example `May!T9`.

## Print a payslip {#payslip-print}

Where: sheet `Payslips`.

Do:

1. In `Payslips!F3`, type M for a monthly payslip or W for a weekly payslip.
2. In `Payslips!F4`, type the month number (1 to 12) or the week number (1 to 53). For Megan Lowther's June payslip: M and 3.
3. Print the sheet.

Check: `Payslips!H3` shows the month tab, Jun. When it shows an error, `Payslips!I3` asks you to type W or M in F3.

![Megan Lowther's payslip for June 2026: gross pay 1,450.00, Income Tax 80.20, National Insurance 32.16, net pay 1,337.64](screenshots/payslip-june.png)

A payslip must show the pay before and after deductions and each deduction that can change, such as tax and NI.[^REF789] The payslip shows other deductions as one amount, from column Q. When that amount is a fixed deduction, give the employee a statement that explains it. Give each payslip on or before payday.[^REF157]

## Statutory pay {#payslip-statutory-pay}

Your payroll software works out statutory pay. This workbook records it and works out the part you recover from HMRC.

Where: the employee's row of the pay run, columns G and H.

Do:

1. In column G, select the kind of statutory pay: SSP, SMP, SPP, SAP, ShPP (shared parental pay), SPBP (parental bereavement pay) or SNCP (neonatal care pay).
2. In column H, type the amount.

Check: `Apr!AE60` and the cells to its right show the amount recovered in April. `Apr!AE62` and the cells to its right show the extra compensation under Small Employers' Relief. In a month with 5 paydays these rows are 70 and 72. The `Payment` sheet takes both off what you pay HMRC.

The rules:

- Statutory Sick Pay is the weekly rate or 80% of average weekly earnings, whichever is lower. From 6 April 2026 it is paid from the first day of sickness.[^REF780] Before 6 April 2026 it was not paid for the first three qualifying days.[^REF781] You cannot recover it.
- Statutory Maternity Pay and Statutory Adoption Pay are paid for up to 39 weeks: 90% of average weekly earnings for 6 weeks, then the flat rate or 90% of average weekly earnings, whichever is lower.[^REF782] [^REF783]
- Statutory Paternity Pay is paid for up to 2 weeks at the flat rate or 90% of average weekly earnings, whichever is lower.[^REF784]
- You recover 92% of every kind except SSP. When your Class 1 NI for the previous tax year was £45,000 or less, you qualify for Small Employers' Relief and recover more. Type Y in `Employee!M11`.[^REF785]

{{rates statutory-pay}}

## Pay HMRC {#payslip-pay-hmrc}

The `Payment` sheet has one row for each month, from row 4 (April) to row 15 (March).

Where: sheet `Payment`.

| Column | What it shows or takes |
|---|---|
| B | The month |
| C | The date the payment is due |
| D | Employee's and employer's NI |
| E | Income Tax |
| F | Statutory pay recovered |
| G | Small Employers' Relief compensation |
| H | Student loan deductions |
| I | Total amount payable |
| J, K, L | You type the date, the method and the amount you paid |
| M | Payment reference suffix |
| N | Amount outstanding |
| O | You type the Employment Allowance used |
| P | Employment Allowance left |

Do, for June 2026 in step L4:

1. In `Payment!O6`, type the employer's NI that the Employment Allowance covers: 154.95.
2. Pay HMRC the amount in `Payment!I6`.
3. In `Payment!J6`, `Payment!K6` and `Payment!L6`, type the date, the method and the amount paid.

Check: `Payment!I6` shows 112.36, the tax of 80.20 and the employee's NI of 32.16. `Payment!C6` shows 22/07/2026. `Payment!N6` shows 0 after the payment.

You pay HMRC by the 22nd of the next tax month. A cheque through the post must reach HMRC by the 19th.[^REF663] Use your 13-character accounts office reference. For an early or a late payment, add the 4 numbers in column M: the last 2 digits of the year the tax year ends in, then the tax month. `Payment!M6` shows 2703 for June 2026.[^REF788]

## Employment Allowance {#payslip-employment-allowance}

Employment Allowance reduces the employer's Class 1 NI that you pay. Claim it each tax year on an EPS. A company cannot claim it when its only employee liable for employer's NI is its one director.[^REF786]

Where: sheet `Payment`, columns O and P. `Payment!P3` holds the allowance for the tax year of the workbook.

Do: each month, type in column O the employer's NI that the allowance covers, until the allowance is used.

Check: column P shows the allowance left. In step L4, `Payment!P6` shows 10,345.05 after June.

In step L7, Curdwell Cheese Ltd employs Megan Lowther, who is not a director, so it can claim. Its employer's NI for the year is less than the allowance, so it pays no employer's NI. In a Company package, also type the allowance used each month in column P of the accounts' `WagesInterface` sheet, for example `WagesInterface!P4` for the first month.

{{rates employment-allowance}}

The tables give the tax years of the Payslip 05 packages. The Payslips workbook of a Company package for the 2027-28 tax year uses the 2026-27 figures until HMRC publishes the 2027-28 rates.

## Student loans, pensions and other deductions {#payslip-deductions}

The workbook does not work out these deductions. Type the figures your payroll software gives.

- Column P takes student loan and postgraduate loan deductions. A deduction is 9% of the pay above the threshold of the employee's plan, or 6% above the postgraduate loan threshold.[^REF790]
- Column Q takes other deductions. An employee's pension contribution goes here.
- You enrol in a workplace pension every worker aged between 22 and State Pension age who earns at least £10,000 a year, and you pay at least 3% of their qualifying earnings.[^REF791] The payslips do not show the employer's pension contribution. Type it on the accounts' wages sheet: see [Link the payroll to the accounts](#payslip-link-to-accounts).

## Leavers and the new tax year {#payslip-leavers-and-new-year}

When an employee leaves:

1. In `Employee!D26`, type the leaving date as DD/MM/YYYY.
2. Pay the last pay run as usual.
3. Give the employee a P45 from your payroll software. Your software reports the leaving date on the FPS.[^REF792]

The employee does not show on the month tabs after the leaving date.

At the end of the tax year, give a P60 to each employee who works for you on 5 April.[^REF155] Keep the workbook and your payroll records for at least 3 years after the end of the tax year.[^REF353]

For the next tax year, download the next year's package. Type the business details and each employee again, with the start date 06/04 of the new year.

## Link the payroll to the accounts {#payslip-link-to-accounts}

In the Self Employed and Company packages, the accounts take the monthly totals of gross pay, tax, NI, deductions and statutory pay from `Payslips.xlsx`. You type the employer's pension contribution, and in a Company package the Employment Allowance used, on the accounts' sheet. The link works only when `Payslips.xlsx` is in the same folder as the accounts workbook, `Financialaccounts.xlsx`. A Payslip 05 package on its own has no link.

| Package | Sheet in `Financialaccounts.xlsx` | Employer's pension contribution | Employment Allowance used |
|---|---|---|---|
| Self Employed | `Wagesinterface` | Column J, for example `Wagesinterface!J4` | No column |
| Company | `WagesInterface` | Column N, for example `WagesInterface!N4` | Column P, for example `WagesInterface!P4` |

To use your own payroll with the accounts, save your `Payslips.xlsx` in the accounts folder, over the sample file of the package.

To mend a broken link:

1. Unprotect the protected sheets of the accounts workbook.
2. Open the accounts workbook again and select Update.
3. Select Edit Links.
4. Select the link to `Payslips.xlsx` and change its source to the file in your accounts folder.

## Protect and back up {#payslip-protect-and-back-up}

The sheets are not protected. A value typed in a cell that holds a formula deletes the formula. Type only in the cells this guide names.

When a month is complete, protect its tab to stop changes by mistake. Keep a copy of the workbook as it was downloaded, so that you can copy back a formula that was deleted.

Back up the workbook at least once a week, for example to a second drive or to cloud storage.

## What the workbook does not do {#payslip-scope}

- It does not work out Income Tax, National Insurance, statutory pay, student loan deductions or pension contributions. Your payroll software does.
- It does not send anything to HMRC. Your payroll software sends the FPS and the EPS.
- It does not make a P45 or a P60. Your payroll software does.
- It holds 5 employees.
- In a Self Employed package, the accounts' `Wagesinterface` sheet has no column for the Employment Allowance used.

## Contact Information {#payslip-contact-information}

Our website is the first place to look for any information: http://www.diyaccounting.co.uk/

These spreadsheets are free to use, and the source is available to read. Use them for your own accounts, or for your clients' accounts if you are an accountant or bookkeeper. Please do not redistribute them. Point people at the download page instead. Copyright (C) 2006-2026 DIY Accounting Limited. Licensed under the PolyForm Internal Use License 1.0.0 with an additional grant for accountants. Downloads: https://spreadsheets.diyaccounting.co.uk/. Source: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk.

Please raise a question in our discussion forum here: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/discussions

Or donate to help keep the packages updated here: https://www.paypal.com/donate/?hosted_button_id=XTEQ73HM52QQW
