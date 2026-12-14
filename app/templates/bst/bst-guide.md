---
title: DIY Accounting Basic Sole Trader User Guide
product: bst
taxData: se
docs: Basic Sole Trader User Guide
videos: {}
---
<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# DIY Accounting Basic Sole Trader User Guide {#bst-user-guide}

Thank you for using DIY Accounting as your accounting system.

Entering the data is no more complicated than entering your financial information in 2 lists:

- Enter sales receipts on the sales spreadsheet.
- Enter purchases on the purchase spreadsheet.

The spreadsheets were designed from the standard accounting format used for existing clients to make financial transactions fast, easy to enter and understand. Formula driven so that minimum data is entered with automated analysis producing monthly profit & loss accounts, live debtor and creditor reports, self-assessment tax returns.

## Contents {#bst-contents}

- [Getting Started](#bst-getting-started)
- [Preparing to Get Started](#bst-preparing-to-get-started)
- [Protection and Parameters](#bst-protection-and-parameters)
- [Sales Spreadsheet](#bst-sales-spreadsheet)
- [Purchases Spreadsheet](#bst-purchases-spreadsheet)
- [Stock](#bst-stock)
- [Bank Account Transactions](#bst-bank-account-transactions)
- [Financial Accounts](#bst-financial-accounts)
- [Taxation](#bst-taxation)
- [Contact Information](#bst-contact-information)
- [Glossary: Purchase Column Headings](#bst-glossary-purchase-column-headings)

## Getting Started {#bst-getting-started}

This section details the steps required to install and run DIY Accounting Basic Sole Trader.

### Download and Install {#bst-download-and-install}

1. Go to the download page on the DIY Accounting website.
2. Download the package for your version of Excel.
3. Save the zip file to a location on your computer, ideally in your Documents folder.
4. Extract the contents of the zip file to a new folder by right clicking on the zip file and selecting "Extract All".
5. Open the extracted folder — you will find the spreadsheet file and this guide.

### Open the Spreadsheet {#bst-open-the-spreadsheet}

1. Open the financial accounts spreadsheet file.
2. If prompted about macros or protected view, click "Enable Editing" and/or "Enable Content".
3. The **Home** sheet provides navigation links to all worksheets.
4. Click any link on the Home sheet to navigate to that worksheet.

![Home sheet — navigation links to all worksheets](screenshots/home.png)

The Home sheet organises the worksheets into four groups:

| Preparation | Sales | Purchases | Results |
|-------------|-------|-----------|---------|
| Business Details | SalesApr – SalesMar | PurchasesApr – PurchasesMar | SE Short |
| Fixed Assets | | | Profit & Loss Acc |
| Debtors & Creditors | | | Income Tax |

You can also navigate between sheets using the tabs along the bottom of the Excel window.

### First Sales and Purchases {#bst-first-sales-and-purchases}

To get started with your first month of accounting:

1. Navigate to the **SalesApr** sheet (or the first month of your tax year).
2. Enter your sales transactions following the column guide below.
3. Navigate to the **PurchasesApr** sheet.
4. Enter your purchase transactions following the column guide below.
5. Check the **Profit & Loss Acc** sheet — your entries should appear automatically.

### First Stocktake {#bst-first-stocktake}

If your business carries physical stock of goods for resale, go to the **PurchasesStock** sheet and enter your opening stock value. See the [Stock](#bst-stock) section for details.

### Month End {#bst-month-end}

At the end of each month:

1. Review your bank statements and ensure all transactions are recorded.
2. Check the **Debtors & Creditors** sheet for outstanding amounts.
3. Review the **Profit & Loss Acc** sheet for the monthly result.
4. Protect completed monthly sheets to prevent accidental changes.

## Preparing to Get Started {#bst-preparing-to-get-started}

Before starting entries to the worksheets there is a small amount of customisation to be carried out in relation to updating of accounting information from your previous accounting year if applicable.

### Business Details {#bst-business-details}

The **Business Details** sheet captures your business information — name, postcode, business start date, and accounts date. These details are transferred to the Self-Employment Tax Return.

![Business Details sheet — enter your business information here](screenshots/business-details.png)

### Fixed Assets {#bst-opening-fixed-assets}

The fixed asset schedule is located on the **Fixed Assets** sheet. Where the business has fixed assets acquired prior to the start of the financial year that have been subject to capital tax allowances the fixed asset schedule should be updated.

In the first section of the fixed assets schedule (assets existing at the start of the tax year) record assets purchased prior to the tax year start showing the asset description, purchase invoice details, location (optional) and the date purchased.

Enter the net written down value after previous tax allowances have been claimed. This is not the depreciated value of the asset — it is the value of the asset for which capital allowances have not yet been claimed.

If a vehicle is also used for personal in addition to business purposes then enter the percentage of private use based upon mileage covered in column M. This "private use percentage" has the effect of reducing the level of capital allowances claimed by the percentage entered in column M.

## Protection and Parameters {#bst-protection-and-parameters}

### Worksheet Protection {#bst-worksheet-protection}

Financial Accounts spreadsheets are protected to preserve the formulae. With the exception of the Admin sheet a protection password was not used.

To unprotect a sheet, go to the menu bar:

- Click **Tools > Protection > Unprotect Sheet** (or **Review > Unprotect Sheet** in modern Excel)

The financial accounts Admin sheet contains the tax rules and dates for the financial year and is password protected to preserve those rules and avoid corruption. The password is not provided because no changes or entries are required to the Admin sheet.

The data entry spreadsheets Sales and Purchases have not been protected. A manual entry in any cell containing a formula will overwrite that formula. Only enter data in cells that do not contain formulae.

Create a back-up copy of your spreadsheets for use as a test model and also provide a source from which any formula driven cells subsequently overwritten may be replaced.

### Formulae Parameters {#bst-formulae-parameters}

Preset formulae have been entered in both the sales and purchase spreadsheets down to row 204. This allows up to 200 sales and purchase transactions to be entered and analysed which is sufficient for most small and medium sized businesses.

If the number of sales or purchase transactions exceeds 200 in any month the formulae will require extending to the additional rows used. To extend the formula driven cells click each formula bearing cell in the row, place the cursor on the bottom right hand corner of the cell, a + appears, click and drag the + down to the required row number. Note do NOT click and drag formula cells ACROSS the page as this destroys the formulae.

### Column Totals {#bst-column-totals}

There is no need to change the formula in row 1 which totals each column as this has been preset on both the sales and purchase spreadsheets to add up all cells in each column down to row 999.

### Printing Parameters {#bst-printing-parameters}

Printing areas of the sales and purchase spreadsheets have been restricted to the first 68 rows. This prevents many sheets of blank pages being printed if rows below 68 are not used.

To change the printing area to suit your own requirements:

- Go to the menu option: Click **File > Page setup > Sheet**
- In the "Print area" box delete 68 and enter the number of rows to be printed

## Sales Spreadsheet {#bst-sales-spreadsheet}

Transactions to be recorded are from the start to the end of the tax year. Record transactions 1–5 April in March.

There are 12 monthly sales sheets: **SalesApr**, **SalesMay**, **SalesJun**, **SalesJul**, **SalesAug**, **SalesSep**, **SalesOct**, **SalesNov**, **SalesDec**, **SalesJan**, **SalesFeb**, **SalesMar**.

![SalesApr sheet — enter sales transactions with date, customer, payment method, and gross value](screenshots/sales-apr.png)

### Data Entry {#bst-sales-entry}

The columns for entering details of your sales are A–G (plus J and K for sub contractors only).

- **Column A** — Enter the date of the sales transaction
- **Column B** — Enter the customer name or source of sale e.g. a retail business with 2 shops might wish to simply record Shop A or Shop B
- **Column C** — Enter your reference number of the transaction or sales invoice number
- **Column D** — Enter the method of payment the customer used to pay for the goods or service. Complete this column only when the money from the sales source has been received
- **Column E** — Enter the mileage incurred in connection with the sale. Should a "sales mileage" be completed without a sale enter the date and nature of the journey on a separate line. Note you may only claim mileage allowances if you are not claiming motoring costs such as the vehicle cost, repairs, tax, insurance, or fuel. If you wish to claim vehicle expenses leave this column blank
- **Column F** — Enter the gross sales value of the transaction
- **Column G** — Enter other income such as business start up grants. Note do not include any amounts recorded in this column in column F as they do not form part of business turnover and are accounted for separately on the self assessment tax return
- **Column J** — Sub contractors only: enter income tax deducted by contractors on CIS certificate
- **Column K** — Sub contractors only: enter reference number from CIS certificate

### Formulae Driven Automated Columns {#bst-sales-formula-columns}

No entries required in these columns:

- **Column H** — Unpaid sales automatically shown if column D is left blank
- **Column I** — Number of days unpaid automatically produced if unpaid sales in column H

### What Happens to the Information Entered? {#bst-sales-what-happens-next}

Row 1 totals each column down to row 999. The totals of each sheet are then collected by the financial accounting spreadsheet to produce the monthly profit and loss account and self assessment tax return. The sales mileage if recorded is also automatically transferred to the purchases spreadsheet which adds the sales mileage to the purchase mileage and calculates the mileage allowance.

## Purchases Spreadsheet {#bst-purchases-spreadsheet}

Transactions to be recorded are from the start to the end of the tax year. Record transactions 1–5 April in March.

There are 12 monthly purchase sheets: **PurchasesApr**, **PurchasesMay**, **PurchasesJun**, **PurchasesJul**, **PurchasesAug**, **PurchasesSep**, **PurchasesOct**, **PurchasesNov**, **PurchasesDec**, **PurchasesJan**, **PurchasesFeb**, **PurchasesMar**.

![PurchasesApr sheet — enter purchase transactions with date, supplier, expense code, and gross value](screenshots/purchases-apr.png)

### Data Entry {#bst-purchases-entry}

The columns for entering details of your purchases are A–G and X.

- **Column A** — Enter the date of the purchase transaction
- **Column B** — Enter the supplier's name or source of purchase
- **Column C** — Enter your reference number of the transaction or purchase invoice number
- **Column D** — Enter the method of payment used to pay the supplier for the goods or service. Complete this column only when the transaction is paid for
- **Column E** — Enter a single letter to identify the type of expenditure in the expense code column to automatically update the expense analysis. Eligible letters and definitions of column headings are shown in glossary of column headings and can be automatically entered by clicking the correct letter from the drop down boxes contained in the purchase column E for your convenience. Entry of this expense code is mandatory, if omitted Cell E1 will display the total value of the error as will row 3 of the profit and loss account
- **Column F** — Enter the mileage incurred in connection with the purchase. Should a journey be completed without a purchase enter the date and nature of the journey on a separate line excluding sales mileage that can be entered on the sales spreadsheet. Note you may only claim mileage allowances if you are not claiming motoring costs such as the vehicle cost, repairs, tax, insurance, or fuel. If you wish to claim vehicle expenses leave this column blank
- **Column G** — Enter the gross purchase value of the transaction including VAT
- **Column X** — A concise description of the fixed asset. This description will be useful when completing the fixed asset register which is within the purchases workbook on a separate worksheet
- **Column Y** — For subcontractors only: enter the income tax deducted from the purchase invoice
- **Column Z** — For subcontractors only: enter the certificate number

### Formulae Driven Automated Columns {#bst-purchases-formula-columns}

No entries required in these columns:

- **Column H** — Automatically shows unpaid purchases if column D payment method is left blank. Entering the payment method in column D blanks this entry
- **Column I** — Automatically calculates the number of days the purchase has been outstanding
- **Columns J–W** — The letters entered in column E automatically update the expense analysis

### Mileage Allowances {#bst-purchases-mileage-allowances}

Purchase and sales mileage, if recorded, are calculated and included as a business expense on row 4. No entry is required on this row which has been automated. The formulae in respect of mileage allowances automatically calculate the amount in accordance with the HMRC rates. The workbook holds the rate for the first 10,000 business miles in `Admin!G21` and the rate after that in `Admin!G22`, each for its own tax year.[^REF199][^REF200]

{{rates mileage}}

Claiming mileage allowance rather than the costs of the vehicles often works out more unless the vehicle is only lightly used and also avoids the vehicle becoming a tax liability to the self employed since owning a vehicle and using it for both personal and business use generates a tax benefit which increases your personal tax liability.

## Stock {#bst-stock}

The **PurchasesStock** worksheet is only applicable to those businesses that carry physical stock of goods for resale.

![PurchasesStock sheet — enter opening and closing stock values](screenshots/purchases-stock.png)

Cell D5 — Enter the physical value of stock on hand at the start of the tax year (opening stock).

Stock values are used to adjust the value of stock purchases to the cost of sales:

> Opening Stock + Stock Purchases – Closing Stock = Cost of Goods Sold

This calculation is automated on the financial accounts workbook.

The formulae on this worksheet then assume the same stock value at the end of each month. Entering different stock values each month will increase the accuracy of the monthly profit and loss account and is only required as an option and personal preference of the business owner.

Cell D30 — Enter the closing stock value at the end of the financial year to enable the automated formulae to accurately calculate the annual net profit or loss.

## Bank Account Transactions {#bst-bank-account-transactions}

The accounting system works without a dedicated business bank account. It is appropriate to use the system whether business bank accounts exist or not.

Information from business bank accounts or personal bank accounts used for all or occasional business bank transactions is incorporated into the workbooks to include bank based charges and also to update the payments received and made to enhance the control of both debtors and creditors.

Review business and personal bank accounts.

Enter on the purchase worksheet for that month all business expenses that have been paid directly from the account that has not already been entered. For example, bank interest, bank charges, and the interest element of leasing or financing charges that may not have already been entered. Direct debit payments for which a purchase invoice has not been received.

If you have not already done so update the purchase worksheet column D "payment method" to ensure all transactions that have been paid have also been recorded on the worksheet. Entering cheque numbers helps provide better tracking of payments.

Repeat the same review procedure for any sales receipts that may not already have been entered on the sales worksheets including sales and bank interest received.

## Financial Accounts {#bst-financial-accounts}

### Fixed Assets {#bst-fixed-assets}

Fixed items are physical items used by the business over a period of more than one year. Depreciation spreads the financial effect on profits over the life of the asset but does not have an effect on the business tax as depreciation is disallowed as an expense. Instead the business receives tax allowances on the cost of assets to set against its profit.

![Fixed Assets sheet — existing and new fixed assets with automatic capital allowance calculations](screenshots/fixed-assets.png)

When the fixed asset schedule is completed the capital allowances are automatically calculated and update the profit tax return. Capital allowances on vehicles are automatically reduced by the personal use %.

100% of the cost of plant and equipment can be set off against profits in the year purchased which is called Annual Investment Allowance. The workbook holds the Annual Investment Allowance share in `Admin!G4`. The remaining value of the asset and other written down values are then written off against future years profits at the main rate in `Admin!G5`, of the book value remaining.[^REF010] Cars do not qualify for the Annual Investment Allowance, so a car follows the rules in "Where a Car Goes" below.

{{rates capital-allowances}}

#### Where a Car Goes {#bst-where-a-car-goes}

The section headed NEW FIXED ASSETS Bought AFTER on the Fixed Assets sheet starts at Row 59. It has one block for each kind of asset:

| Asset bought in the year | Block on the Fixed Assets sheet | Rows |
|--------------------------|---------------------------------|------|
| Land and property | Land & Property | 61 to 63 |
| Plant and machinery | Plant & Machinery | 67 to 71 |
| Fixtures and fittings | Fixtures & Fittings | 75 to 79 |
| Computers | Computers | 83 to 87 |
| Car costing over the amount beside the heading | Motor Vehicles - costing over | 91 to 95 |
| Car costing under that amount | Motor Vehicles - costing under | 97 to 101 |
| Van or lorry | Motor Vehicles - Vans & Lorries | 103 to 107 |

A car goes on the Cars rows, which are the two Motor Vehicles blocks that carry a cost heading. A car never goes on a Plant row. A Plant row claims 100% of the cost in the year of purchase as the Annual Investment Allowance, and cars do not qualify for that allowance ([GOV.UK: business cars](https://www.gov.uk/capital-allowances/business-cars)). A car owned before the start of the year goes in the first section of the sheet, in rows 38 to 42 or 44 to 48. A van or a lorry is not a car for capital allowances, and nor is a motorcycle bought from 6 April 2009. Put a van or a lorry on the Vans & Lorries rows ([GOV.UK: what counts as a car](https://www.gov.uk/capital-allowances/business-cars)).

The Cars rows claim the main rate of writing down allowance on the cost of the car. The main rate is 14% for Income Tax from 6 April 2026 and 18% before ([GOV.UK: business cars](https://www.gov.uk/capital-allowances/business-cars)). Column G, the private use share, reduces the claim by the same share.

The rate for a car depends on its CO2 emissions. Check the figure for your car, then find the case:

| Car bought from April 2021 | Allowance on GOV.UK | What the workbook does |
|----------------------------|---------------------|------------------------|
| New or second hand, CO2 emissions 50g/km or less, or a second hand electric car | Main rate | Claims the main rate. Type nothing more. |
| New or second hand, CO2 emissions over 50g/km | 6% special rate | Claims the main rate. |
| New and unused, CO2 emissions 0g/km or electric, bought before April 2027 | 100% first-year allowance | Claims the main rate. Add the rest as shown below. |

Source: [GOV.UK: business cars](https://www.gov.uk/capital-allowances/business-cars) and [GOV.UK: 100% first-year allowances](https://www.gov.uk/capital-allowances/first-year-allowances).

**A car over 50g/km (6%).** GOV.UK puts a car with CO2 emissions over 50g/km in the special rate pool, which has a writing down allowance of 6% ([GOV.UK: rates and pools](https://www.gov.uk/work-out-capital-allowances/rates-and-pools)). The Cars rows claim the main rate.

**A new zero-emission car (100%).** The Cars rows have no first-year allowance column. Add the rest of the cost to the capital allowances on your Self Assessment return. Next year, enter 0 as the written down value in column I of the car's row in the existing section.

**A period that includes 6 April 2026.** GOV.UK says to work out a hybrid rate for an accounting period that includes the day the rate changed ([GOV.UK: rates and pools](https://www.gov.uk/work-out-capital-allowances/rates-and-pools)). The workbook holds one main rate.

If an earlier year has a car on a Plant row, see [where does a car go in the fixed assets workbook](https://spreadsheets.diyaccounting.co.uk/articles/where-does-a-car-go-in-the-fixed-assets-workbook.html).

Businesses should set a consistent policy in the treatment of fixed assets and it is suggested that only long term assets (used more than one year) and costing over £100 should be classified as "fixed".

#### Data Entry — Purchases Worksheet {#bst-fixed-assets-purchases-entry}

Enter F in the expense code column of the purchases worksheet. Column X — Fixed assets automatically updates with the cost of the asset. Column Z — Enter asset description. Update the fixed asset schedule each month.

#### Data Entry — Fixed Assets Sheet {#bst-fixed-assets-sheet-entry}

Enter new acquisitions in the additions section of the schedule which is shaded in green.

- **Column A** — Enter date the asset was purchased
- **Column B** — Enter the asset description by copying the description already entered on the purchases worksheet. Vehicles should show the make and model number, engine capacity, registration number and date first registered to correctly identify the item.
- **Column C** — Enter the purchase invoice number, obtained from the monthly purchase worksheet
- **Column D** — Enter purchase cost of asset
- **Column E** — Enter the asset location to enable physical tracking of the item. This is optional

If an asset is sold or scrapped record the transaction on the sales spreadsheet. On the fixed asset schedule complete the yellow shaded area:

- **Column L** — Enter the date the asset was sold or otherwise disposed of
- **Column M** — Enter the amount received for the asset

#### Formulae Driven Automated Columns {#bst-fixed-assets-formula-columns}

No Entries required:

- **Column G** — Entries are required for assets existing at the start of the tax year as explained in the "Preparing to get started" section. No entries are required for assets purchased during the current financial year
- **Column H** — Automatically calculates the first year allowance of new purchases
- **Column I** — Automatically calculates the writing down allowance of existing assets
- **Column J** — Automatically calculates the Net Written Down value of asset
- **Column O** — New additions entered automatically. Sale of assets requires manual entry
- **Column P** — Automatically calculates any additional capital allowances resulting from a sale
- **Column N** — Automatically calculates any balancing charge if the asset was sold at a price higher than the written down value

### Profit and Loss Account {#bst-profit-and-loss-account}

No entries are required. All the financial information is generated automatically from the sales, purchases and payroll sheets each month to produce a monthly profit and loss account and the annual result to date.

![Profit & Loss Acc sheet — automated monthly profit and loss with annual totals, income tax, and net income](screenshots/profit-loss.png)

The Profit & Loss Acc sheet shows:

- **Sales Turnover** — monthly and annual total from all SalesApr–SalesMar sheets
- **Cost of sales** — stock purchases adjusted for opening/closing stock
- **Gross Profit** — sales less cost of sales
- **Expenses** — broken down by category (premises, admin, legal & professional, etc.)
- **Net Profit/Loss** — gross profit less total expenses
- **Capital Allowances** — deducted from net profit to give net taxable profit
- **Income Tax and National Insurance** — estimated from the taxable profit
- **Net Income after Tax** — the bottom line

Its usefulness is to enable progress to a successful financial result to be monitored and should banks or other institutions request up to date accounts then you have exactly that at the touch of a print button.

### Debtors & Creditors {#bst-debtors-and-creditors}

No entries required. This report extracts from the sales and purchase spreadsheets the amounts still outstanding either from customers who haven't yet paid or suppliers awaiting payment. This report will only be accurate if the method of payment column has been maintained up to date.

![Debtors & Creditors sheet — monthly outstanding sales and purchases](screenshots/debtors-creditors.png)

The Debtors side (left) shows sales not yet received for each month. The Creditors side (right) shows purchases still to be paid. Totals at the bottom show the amount owed by customers and the amount owed to suppliers.

### Self Employment Tax Return (Short) {#bst-self-employment-tax-return-short}

No entries are required. All the information is updated automatically from the worksheets.

![SE Short sheet — self-employment tax return populated automatically from the worksheets](screenshots/se-short.png)

This return is provided to assist in the completion of the year end self employed section of the tax return. All box references on this document are the same as the actual tax return. The SE Short sheet is laid out to match the HMRC Self-Employment (Short) form and includes:

- **Business details** — description, postcode, start/cease dates, accounts date
- **Business income** — turnover (box 9) and other business income (box 10)
- **Allowable business expenses** — boxes 11–20 populated from the expense analysis
- **Net profit or loss** — box 21 (profit) or box 22 (loss)
- **Tax allowances** — capital allowances from the Fixed Assets sheet
- **Net business profit** — box 28, net business profit for tax purposes
- **Total taxable profits** — box 31

### Draft Tax Calculation {#bst-draft-tax-calculation}

This section is provided as a Guide only to the income tax impact of the business profit. The actual tax payable is dependent on both individual tax allowances and income from other sources.

![Income Tax sheet — provisional tax calculation showing income tax and national insurance](screenshots/income-tax.png)

The Income Tax sheet shows:

- **Profit from Self employment** — carried from the Profit & Loss Acc sheet
- **Personal Allowance** — the tax-free amount for the tax year
- **Income Tax** — calculated at the basic and higher rate bands
- **Class 4 National Insurance** — calculated on profits above the lower threshold
- **Total Income Tax & NI Liability** — the combined amount due
- **Payments on Account** — payment on account dates and amounts (due unless last year's bill was under £1,000 or more than 80% was taxed at source)

## Taxation {#bst-taxation}

### Expense Guidance Notes {#bst-expense-guidance-notes}

The HMRC rules for employees/directors claiming expenses are quite strict since they recognise this area as a potential source of tax avoidance.

#### To Comply with HMRC Criteria {#bst-to-comply-with-hmrc-criteria}

- Every expense item should ideally be receipted, with limited company expenses, particularly by directors, receipts should be attached to an expense sheet and countersigned
- Mileage records have to be maintained showing date of journey, reason for journey and mileage covered
- Expenses covering non-employees have to be excluded
- Personal expenses on company credit cards are excluded
- Round sum allowances excluding permitted amounts are extremely frowned upon
- Only the business element of landline and mobile phone bills may be reclaimed
- Only the business element of household bills may be claimed
- Amounts relating to a different business may not be claimed

### Mileage Allowances {#bst-mileage-allowances}

Everyone can claim mileage allowances as an alternative to vehicle running costs, at the rates in the table under [Mileage Allowances](#bst-purchases-mileage-allowances): the workbook reads them from `Admin!G21` and `Admin!G22` for its own tax year.[^REF199][^REF200] You may not claim mileage allowance and vehicle running costs.

Should you choose to claim the mileage allowance then keep good records of mileage covered, purpose of journey. You might consider entering the mileage against sales or purchase invoices which naturally provides the date and purpose of the journey.

### Travel & Subsistence Allowances {#bst-travel-and-subsistence-allowances}

- You may claim a lunch allowance of £5 or the receipted amount if larger, provided there is only yourself present at lunch and you are away from your normal workplace for more than 5 hours
- You may claim a dinner allowance of £10 or the receipted amount if larger, provided there is only yourself present at dinner and you are away from your normal workplace for more than 10 hours
- If you stay away from home overnight you may claim a subsistence allowance of £5 per night to cover incidental expenditure, all other expenditure being receipted. This allowance is increased to £10 if the overnight stay is out of the UK
- If you stay at a friend or relatives house instead of a hotel you may claim an allowance of £25 per night

### Household Expenses {#bst-household-expenses}

You may claim a proportion of household expenses appropriate to the area of your home used for business purposes. If you claim domestic expenses then specific rooms should be designated as business only. For example, if you reside in a 3 bed-roomed house with a lounge and dining room, ignoring the kitchen and bathroom you have 5 rooms. If one bedroom is used as a store room and the dining room used exclusively as an office then 2 rooms are designated as business use. It would be appropriate for 2/5 of domestic costs to be claimed as a business expense. Use a single room exclusively for business purposes and you could claim 1/5 of the domestic bills.

Domestic bills would be heat & power costs — gas & electricity, rent, general & water rates. If you own the property you can claim mortgage interest (not the capital element) although this is not advised as should you claim mortgage interest HMRC can claim the same proportion of any profit made on that property as a taxable profit when sold.

### Partner Assistance {#bst-partner-assistance}

Generally HMRC do not like claims being made by self-employed businesses in respect of partners' wages and normally seek to identify if this claim was real or merely tax avoidance. If partners' wages are claimed as a business expense you should be able to produce evidence that the amount claimed has actually been paid, e.g. pay by cheque to your partners' bank account. The amount paid should be consistence with the amount of work done. For a claim to succeed the partner should have performed specific duties such as the business bookkeeping, placing advertisements, answering sales calls, quoting for work, invoicing clients, delivering goods and services, etc. Stating the partner duties as "Girl (or Man) Friday" would not be acceptable.

## Contact Information {#bst-contact-information}

Our website is the first place to look for any information: https://spreadsheets.diyaccounting.co.uk/

These spreadsheets are free to use, and the source is available to read. Use them for your own accounts, or for your clients' accounts if you are an accountant or bookkeeper. Please do not redistribute them. Point people at the download page instead. Copyright (C) 2006-2026 DIY Accounting Limited. Licensed under the PolyForm Internal Use License 1.0.0 with an additional grant for accountants. Downloads: https://spreadsheets.diyaccounting.co.uk/. Source: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk.

Please raise a question in our discussion forum here: https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/discussions

Or donate to help keep the packages updated here: https://www.paypal.com/donate/?hosted_button_id=XTEQ73HM52QQW

## Glossary: Purchase Column Headings {#bst-glossary-purchase-column-headings}

| Category | Expense Code | Purchases Column | Description |
|----------|-------------|-----------------|-------------|
| Stock purchases | S | J | Costs of goods purchased for resale including raw material used to produce products for resale. Note: Haulage contractors and taxi drivers should include vehicle or mileage allowances in this column rather than motor expenses. |
| Other direct costs | D | K | Discounts allowed commissions' payable, carriage costs. In manufacturing include costs of production, direct labour costs, machine hire small tools and consumables. |
| Employee costs | E | L | Salaries, wages, bonuses casual staff. Do not include your own wages and national insurance costs. |
| Premises costs | P | M | Rent, business rates, water rates, light, heat, power, property insurance and security. Include any amounts of this nature for "use of home" in this column. |
| Repairs and Maintenance | R | N | Repairs and renewals including general maintenance of business premises and machinery. |
| General Administrative expenses | G | O | Telephone, postage, stationery, printing costs and general office expenses. |
| Motor Expenses | M | P | Petrol, diesel, repairs and servicing, insurance, vehicle licence, hire and leasing charges, parking charges, AA/RAC membership. |
| Travel and subsistence | T | Q | All travel costs including rail, air, taxis excluding motor expenses. Hotel accommodation and subsistence are allowed, meals except on overnight trips are not. |
| Advertising and promotion | A | R | Advertising, promotions, mail shots and entertainment costs. |
| Legal and professional | L | S | Accountants, solicitors, surveyors, architects, professional indemnity insurance. |
| Bad Debts | B | T | Specific sales included in turnover that is considered at the year end will never be paid. |
| Bank Interest and other finance charges | I | U | Interest and charges on finance payments and bank loans/overdrafts excluding repayment of capital. Include lease payments and credit card charges in this column. |
| Other Expenses | O | V | Business expenses not included elsewhere. |
| Fixed Assets | F | W | Land and buildings, vehicles, plant and equipment, fixtures and fittings, computer equipment purchased by the business with a life expectancy exceeding 12 months. |
