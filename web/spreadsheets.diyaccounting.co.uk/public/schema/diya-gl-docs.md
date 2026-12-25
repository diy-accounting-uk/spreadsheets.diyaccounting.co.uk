<!-- SPDX-License-Identifier: CC-BY-4.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# DIY Accounting Global Ledger Lines Schema

## Adapted from XBRL Global Ledger Taxonomy Framework 2015 (Recommendation)

**Source specification:** http://www.xbrl.org/int/gl/2015-03-25/gl-framework-REC-2015-03-25.html
**GL modules referenced:** COR (core), BUS (business), MUC (multicurrency), USK (UK/Saxonic), TAF (tax audit)
**Adaptation licence:** XBRL GL taxonomy is © XBRL International Inc., licenced for derivative works
with attribution (see Section 1.0 of the GL Framework). This schema uses GL *semantics*
(element names, types, enumerations) in a JSON/TOML surface syntax — it does not reproduce
or modify the taxonomy XSD files.

---

## 1. Design Principles

1. **GL element names are used verbatim** as JSON property names in camelCase, matching
   the taxonomy's own naming convention (e.g. `gl-cor:postingDate` → `postingDate`).
2. **GL namespace prefixes are dropped** in the flat JSONL form. Where a field originates
   from a non-core module, the source module is documented but not encoded in the key name.
3. **GL's nested tuple structure is flattened** for single-entry products (Basic Sole Trader,
   Self Employed, Taxi Driver). For double-entry products (Company Accounts), the
   `entryDetail` array is preserved to hold multiple posting lines per journal entry.
4. **GL enumerations are reused** where they exist (e.g. `debitCreditCode`, `documentType`,
   `entriesType`). DIY Accounting-specific values are namespaced with `diya-gl:` prefix.
5. **Types follow JSON conventions**: dates are ISO 8601 strings, amounts are numbers
   (not strings), currencies are ISO 4217 codes.

---

## 2. JSONL Transaction Record Schema

Each line in `sales.jsonl` or `purchases.jsonl` is a single JSON object conforming to
this schema. The schema is expressed as JSON Schema (draft 2020-12) for machine validation.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-lines-v2.schema.json",
  "title": "DIY Accounting GL-aligned Transaction",
  "description": "A single financial transaction record. Field names are adapted from the XBRL Global Ledger Taxonomy Framework 2015 (gl-cor, gl-bus, gl-muc, gl-taf, gl-usk modules).",
  "type": "object",
  "required": ["postingDate", "amount", "accountMainID", "sourceJournalID"],
  "additionalProperties": false,
  "properties": {

    "_comment": {
      "description": "Mapping reference comments are inline below. Each property documents its GL source as gl-{module}:{elementName}."
    },

    "entryNumber": {
      "type": "string",
      "description": "Unique transaction identifier within this book. gl-cor:entryNumber. Generated on extract if absent."
    },

    "lineNumber": {
      "type": "integer",
      "minimum": 1,
      "description": "Line number within a multi-line journal entry. gl-cor:lineNumber. Only used in double-entry (Company Accounts) where entryDetail is an array."
    },

    "sourceJournalID": {
      "type": "string",
      "enum": ["sales", "purchases", "bank", "journal", "payroll", "petty-cash"],
      "description": "Identifies which journal/daybook this transaction belongs to. gl-cor:sourceJournalID."
    },

    "enteredDate": {
      "type": "string",
      "format": "date",
      "description": "Date the transaction was entered/keyed. gl-cor:enteredDate. ISO 8601."
    },

    "enteredBy": {
      "type": "string",
      "description": "User or system that entered the transaction. gl-cor:enteredBy."
    },

    "postingDate": {
      "type": "string",
      "format": "date",
      "description": "The tax-relevant date of the transaction. gl-cor:postingDate. ISO 8601. This is the date used to assign the transaction to a month/period."
    },

    "accountMainID": {
      "type": "string",
      "description": "Nominal/account code from the chart of accounts defined in book.toml. gl-cor:accountMainID within gl-cor:account tuple."
    },

    "accountMainDescription": {
      "type": "string",
      "description": "Human-readable account name. gl-cor:accountMainDescription. Optional — can be resolved from book.toml chart."
    },

    "accountSubID": {
      "type": "string",
      "description": "Sub-account or department code. gl-cor:accountSubID within gl-cor:accountSub tuple. Optional."
    },

    "accountSubDescription": {
      "type": "string",
      "description": "Sub-account description. gl-cor:accountSubDescription. Optional."
    },

    "debitCreditCode": {
      "type": "string",
      "enum": ["D", "C"],
      "description": "Debit or Credit indicator. gl-cor:debitCreditCode. Only used in double-entry products. D=Debit, C=Credit per GL enumeration."
    },

    "amount": {
      "type": "number",
      "minimum": 0,
      "description": "Transaction amount, always positive. Sign is determined by debitCreditCode (double-entry) or by sourceJournalID context (single-entry: sales=receipt, purchases=payment). gl-cor:amount. Penny precision (2 decimal places for GBP)."
    },

    "amountCurrency": {
      "type": "string",
      "pattern": "^[A-Z]{3}$",
      "default": "GBP",
      "description": "ISO 4217 currency code. gl-muc:amountCurrency. Defaults to GBP."
    },

    "documentType": {
      "type": "string",
      "enum": [
        "invoice",
        "credit-note",
        "receipt",
        "bank-statement",
        "journal",
        "payslip",
        "mileage-log",
        "other"
      ],
      "description": "Type of source document. Adapted from gl-cor:documentType enumeration. GL defines: invoice, credit_memo, debit_memo, receipt, order, voucher, check, journal, other. We simplify and add UK-specific types."
    },

    "documentReference": {
      "type": "string",
      "description": "Invoice number, receipt reference, or other source document identifier. gl-cor:documentReference."
    },

    "documentNumber": {
      "type": "string",
      "description": "Internal document number if different from documentReference. gl-cor:documentNumber. Typically used for auto-numbered sequences."
    },

    "documentDate": {
      "type": "string",
      "format": "date",
      "description": "Date on the source document (may differ from postingDate). gl-cor:documentDate. ISO 8601."
    },

    "detailComment": {
      "type": "string",
      "description": "Primary description — customer/supplier name or transaction narrative. gl-cor:detailComment. This is the main human-readable identifier."
    },

    "lineItemComment": {
      "type": "string",
      "description": "Secondary description — what was sold/bought. Separate from detailComment to distinguish payee from goods/services. Adapted from gl-cor:detailComment (GL uses the same element; we split for clarity)."
    },

    "postingStatus": {
      "type": "string",
      "enum": ["posted", "draft", "voided"],
      "description": "Status of the entry. gl-cor:postingStatus. GL defines: complete, incomplete, voided."
    },

    "taxCode": {
      "type": "string",
      "enum": ["S", "R", "Z", "E", "OS", "RC", "NA"],
      "description": "UK VAT code. gl-cor:taxCode. S=Standard 20%, R=Reduced 5%, Z=Zero, E=Exempt, OS=Outside Scope, RC=Reverse Charge, NA=Not Applicable (non-VAT-registered)."
    },

    "taxAmount": {
      "type": "number",
      "minimum": 0,
      "description": "VAT amount. gl-cor:taxAmount within gl-cor:taxes tuple. Always positive. Zero for non-VAT-registered."
    },

    "taxRate": {
      "type": "number",
      "minimum": 0,
      "maximum": 1,
      "description": "VAT rate as decimal (0.20 = 20%). gl-cor:taxPercentageRate. Used to verify taxAmount = amount * taxRate / (1 + taxRate) for VAT-inclusive, or amount * taxRate for VAT-exclusive."
    },

    "taxPointDate": {
      "type": "string",
      "format": "date",
      "description": "VAT tax point date if different from postingDate. diya-gl: extension. ISO 8601."
    },

    "taxDescription": {
      "type": "string",
      "description": "Human-readable tax description. gl-cor:taxDescription."
    },

    "paymentMethod": {
      "type": "string",
      "enum": [
        "bank-transfer",
        "cash",
        "cheque",
        "debit-card",
        "credit-card",
        "direct-debit",
        "standing-order",
        "online-payment",
        "other"
      ],
      "description": "How payment was made/received. gl-bus:paymentMethod. GL defines generic values; we use UK-common terms."
    },

    "measurableQuantity": {
      "type": "number",
      "description": "Quantity for non-monetary measures (miles driven, hours worked, units bought). gl-bus:measurableQuantity within gl-bus:measurable tuple."
    },

    "measurableUnitOfMeasure": {
      "type": "string",
      "enum": ["miles", "km", "hours", "units", "litres", "other"],
      "description": "Unit for measurableQuantity. gl-bus:measurableUnitOfMeasure."
    },

    "measurableDescription": {
      "type": "string",
      "description": "Description of what is being measured. gl-bus:measurableQualifier."
    }
  }
}
```

This excerpt is illustrative, not exhaustive: it stops before the `diya-gl:` bank, payroll, CIS and finance
extension fields, which section 6 lists and `diya-gl-lines-v2.schema.json` declares in full — that file is
the one a validator reads.

v2's two changes to the rules above: `debitCreditCode` becomes required whenever `sourceJournalID` is
`"journal"` (a journal line's sign was otherwise ambiguous), and three fields are new —
`diya-gl:vatPeriodEnd`, `diya-gl:assetID` and `diya-gl:memberID` — each naming an entry on a book.toml
register (section 4).

---

## 3. Double-Entry Journal Record Schema (Company Accounts extension)

For Company Accounts, a journal entry wraps multiple `entryDetail` lines.
This preserves GL's `entryHeader` → `entryDetail[]` nesting:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://spreadsheets.diyaccounting.co.uk/schema/gl-journal-entry-v1.json",
  "title": "DIY Accounting GL-aligned Journal Entry (double-entry)",
  "description": "A complete journal entry with balanced debit/credit lines. Maps to gl-cor:entryHeader containing gl-cor:entryDetail children.",
  "type": "object",
  "required": ["entryNumber", "sourceJournalID", "postingDate", "entryDetail"],
  "properties": {
    "entryNumber":    { "type": "string" },
    "sourceJournalID": { "type": "string" },
    "postingDate":    { "type": "string", "format": "date" },
    "enteredDate":    { "type": "string", "format": "date" },
    "enteredBy":      { "type": "string" },
    "detailComment":  { "type": "string" },
    "documentType":   { "type": "string" },
    "documentReference": { "type": "string" },
    "documentDate":   { "type": "string", "format": "date" },

    "entryDetail": {
      "type": "array",
      "minItems": 2,
      "description": "Array of posting lines. gl-cor:entryDetail. Debits must equal Credits for a balanced entry.",
      "items": {
        "type": "object",
        "required": ["accountMainID", "debitCreditCode", "amount"],
        "properties": {
          "lineNumber":          { "type": "integer", "minimum": 1 },
          "accountMainID":       { "type": "string" },
          "accountMainDescription": { "type": "string" },
          "debitCreditCode":     { "type": "string", "enum": ["D", "C"] },
          "amount":              { "type": "number", "minimum": 0 },
          "amountCurrency":      { "type": "string", "default": "GBP" },
          "taxCode":             { "type": "string" },
          "taxAmount":           { "type": "number" },
          "detailComment":       { "type": "string" },
          "paymentMethod":       { "type": "string" },
          "measurableQuantity":  { "type": "number" },
          "measurableUnitOfMeasure": { "type": "string" }
        }
      }
    }
  }
}
```

**Validation rule (not expressible in JSON Schema alone):**
For each journal entry, `SUM(amount WHERE debitCreditCode="D")` must equal
`SUM(amount WHERE debitCreditCode="C")`.

---

## 4. book.toml Schema

The `book.toml` file maps to GL's `documentInfo` and `entityInformation` structures.

```toml
# ============================================================================
# book.toml — GL-aligned book metadata
# Maps to gl-cor:accountingEntries root structure
# ============================================================================

# --- gl-cor:documentInfo ---------------------------------------------------
[documentInfo]
# gl-cor:entriesType — what kind of data this book contains
# GL enumeration: journal | entries | account | balance | trial_balance |
#                 assets | tax_tables | versioning | master_file |
#                 trade_documents | profile_compliant | other
entriesType = "journal"

# gl-cor:language — ISO 639-1 language code
language = "en"

# gl-cor:creationDate — when this book file was created
creationDate = 2026-04-01

# diya-gl: extension — the format this file is written in (section 9)
"diya-gl:formatVersion" = "diya-gl/5"

# gl-cor:periodCoveredStart / gl-cor:periodCoveredEnd
periodCoveredStart = 2025-04-06
periodCoveredEnd   = 2026-04-05

# gl-muc:defaultCurrency — ISO 4217
defaultCurrency = "GBP"


# --- gl-cor:entityInformation / gl-bus:organizationIdentifiers -------------
[entityInformation]
# gl-bus:organizationIdentifier — entity name
organizationIdentifier = "Jane Smith Trading"

# gl-bus:organizationDescription — business description
organizationDescription = "Freelance web design"

# diya-gl: extension — HMRC UTR (optional)
taxRegistrationNumber = ""

# gl-cor:taxAuthority
taxAuthorityIdentifier = "HMRC"

# DIY Accounting extensions (prefixed diya-gl:)
"diya-gl:product" = "BasicSoleTrader"
"diya-gl:vatRegistered" = false
"diya-gl:basisOfAccounting" = "cash"   # cash | accrual
"diya-gl:nino" = ""


# --- gl-cor:account (chart of accounts) -----------------------------------
# Each table's key is the gl-cor:accountMainID, a long code of the product's chart (section 9.5)
# accountMainDescription is the GL label: your own name for the account
# diya-gl:column is the spreadsheet column mapping (extract/build), optional
# gl-cor:accountType from GL enumeration, optional:
#   account | bank | customer | vendor | employee | job |
#   statistical | measurable | other

# Sales accounts
[accounts.sales.sales-product-a]
accountMainDescription = "Web design"
accountType = "account"

# Purchase / expense accounts
[accounts.purchases.stock-and-materials]
accountMainDescription = "Cost of sales"
accountType = "account"

[accounts.purchases.premises-costs]
accountMainDescription = "Studio rent"
accountType = "account"

[accounts.purchases.repairs-and-maintenance]
accountMainDescription = "Repairs and maintenance"
accountType = "account"

[accounts.purchases.advertising]
accountMainDescription = "Advertising"
accountType = "account"

[accounts.purchases.general-admin]
accountMainDescription = "Phone, stationery and postage"
accountType = "account"

[accounts.purchases.travel-and-hotels]
accountMainDescription = "Travel and subsistence"
accountType = "account"

[accounts.purchases.motor-expenses]
accountMainDescription = "Motor expenses"
accountType = "account"

[accounts.purchases.legal-and-professional]
accountMainDescription = "Accountancy fees"
accountType = "account"

[accounts.purchases.other-expenses]
accountMainDescription = "Other expenses"
accountType = "account"

[accounts.purchases.fixed-asset-purchases]
accountMainDescription = "Fixed asset purchases"
accountType = "account"


# --- Tax configuration (from HMRC published rates) -------------------------
# These are reference values, not GL elements per se, but they use
# gl-cor:taxPercentageRate and gl-cor:taxDescription semantics

[tax.incomeTax]
personalAllowance = 12570
basicRate = 0.20
basicRateLimit = 37700
higherRate = 0.40
higherRateThreshold = 50270
additionalRate = 0.45
additionalRateThreshold = 125140
personalAllowanceTaperThreshold = 100000

[tax.nationalInsurance]
class2WeeklyRate = 3.45
class2SmallProfitsThreshold = 6845
class4MainRate = 0.06
class4UpperRate = 0.02
class4LowerProfits = 12570
class4UpperProfits = 50270

[tax.vat]
standardRate = 0.20
reducedRate = 0.05
registrationThreshold = 90000

[tax.corporationTax]
smallProfitsRate = 0.19
smallProfitsLimit = 50000
mainRate = 0.25
mainRateThreshold = 250000
```

**v2 book tables.** The example above shows the tables `book.toml` has always had.
`diya-gl-book-v2.schema.json` adds nine more, all optional, all arrays or objects at
the top level: `openingBalances` (the trial balance brought forward — fixed asset cost
and depreciation by class, stock, debtors, creditors, the four bank accounts, and every
liability and equity account `buildOpeningBalance()` recognises), `stock` (opening and
closing value, physical count, and the materials percentage the Stock sheet needs to
move at all), `debtors` and `creditors` (named listings, each entry timed `"opening"` or
`"closing"`), `fixedAssets` (the asset register, keyed by `assetID` so a line's
`diya-gl:assetID` can name one), `hpAgreements` (hire purchase terms, keyed by
`agreementID`), `dividends` (Company Accounts only), `members` (the register of members,
keyed by `memberID`, distinct from `directors[]`), and `charges` (registered charges and
debentures). `entityInformation` also gains the registered address and telephone fields,
and `documentInfo` gains the VAT stagger group and payroll year start. Full field lists
are in the schema file, not repeated here.

---

## 5. GL Element Cross-Reference

Complete mapping from GL taxonomy elements to our JSON/TOML property names.

### 5.1 Core Module (gl-cor)

| GL Element                    | GL Type          | Our Property             | Our Type  | Location  |
|-------------------------------|------------------|--------------------------|-----------|-----------|
| `cor:accountingEntries`       | tuple (root)     | —                        | —         | implicit  |
| `cor:documentInfo`            | tuple            | `[documentInfo]`         | table     | book.toml |
| `cor:entriesType`             | enumeration      | `entriesType`            | string    | book.toml |
| `cor:language`                | string           | `language`               | string    | book.toml |
| `cor:creationDate`            | date             | `creationDate`           | date      | book.toml |
| `cor:periodCoveredStart`      | date             | `periodCoveredStart`     | date      | book.toml |
| `cor:periodCoveredEnd`        | date             | `periodCoveredEnd`       | date      | book.toml |
| `cor:entityInformation`       | tuple            | `[entityInformation]`    | table     | book.toml |
| `cor:entryHeader`             | tuple            | one JSONL line (flat) or object (nested) | object | .jsonl |
| `cor:entryNumber`             | string           | `entryNumber`            | string    | .jsonl    |
| `cor:sourceJournalID`         | string           | `sourceJournalID`        | string    | .jsonl    |
| `cor:enteredDate`             | date             | `enteredDate`            | string    | .jsonl    |
| `cor:enteredBy`               | string           | `enteredBy`              | string    | .jsonl    |
| `cor:entryDetail`             | tuple            | `entryDetail[]` (nested) or flattened | array/— | .jsonl |
| `cor:lineNumber`              | integer          | `lineNumber`             | integer   | .jsonl    |
| `cor:account`                 | tuple            | flattened to `accountMainID` + `accountMainDescription` | — | .jsonl |
| `cor:accountMainID`           | string           | `accountMainID`          | string    | .jsonl    |
| `cor:accountMainDescription`  | string           | `accountMainDescription` | string    | .jsonl    |
| `cor:accountSub`              | tuple            | flattened to `accountSubID` + `accountSubDescription` | — | .jsonl |
| `cor:accountSubID`            | string           | `accountSubID`           | string    | .jsonl    |
| `cor:accountSubDescription`   | string           | `accountSubDescription`  | string    | .jsonl    |
| `cor:debitCreditCode`         | enumeration      | `debitCreditCode`        | string    | .jsonl    |
| `cor:amount`                  | monetary         | `amount`                 | number    | .jsonl    |
| `cor:postingDate`             | date             | `postingDate`            | string    | .jsonl    |
| `cor:documentType`            | enumeration      | `documentType`           | string    | .jsonl    |
| `cor:documentReference`       | string           | `documentReference`      | string    | .jsonl    |
| `cor:documentNumber`          | string           | `documentNumber`         | string    | .jsonl    |
| `cor:documentDate`            | date             | `documentDate`           | string    | .jsonl    |
| `cor:postingStatus`           | enumeration      | `postingStatus`          | string    | .jsonl    |
| `cor:detailComment`           | string           | `detailComment`          | string    | .jsonl    |
| `cor:taxes`                   | tuple            | flattened to `taxCode` + `taxAmount` + `taxRate` | — | .jsonl |
| `cor:taxAmount`               | monetary         | `taxAmount`              | number    | .jsonl    |
| `cor:taxDescription`          | string           | `taxDescription`         | string    | .jsonl    |
| `cor:taxPercentageRate`       | decimal          | `taxRate`                | number    | .jsonl    |
| `cor:taxAuthority`            | string           | `taxAuthorityIdentifier` | string    | book.toml |
| `cor:accountType`             | enumeration      | `accountType`            | string    | book.toml |

### 5.2 Business Module (gl-bus)

| GL Element                        | Our Property                | Location |
|-----------------------------------|-----------------------------|----------|
| `bus:organizationIdentifier`      | `organizationIdentifier`    | book.toml |
| `bus:organizationDescription`     | `organizationDescription`   | book.toml |
| `bus:organizationAddressStreet`   | `organizationAddressLine`   | book.toml |
| `bus:organizationAddressCity`     | `organizationTown`          | book.toml |
| `bus:organizationAddressZipOrPostalCode` | `organizationPostcode` | book.toml |
| `bus:entityPhoneNumber`           | `organizationTelephone`     | book.toml |
| `bus:paymentMethod`               | `paymentMethod`             | .jsonl   |
| `bus:measurableQuantity`          | `measurableQuantity`        | .jsonl   |
| `bus:measurableUnitOfMeasure`     | `measurableUnitOfMeasure`   | .jsonl   |
| `bus:measurableQualifier`         | `measurableDescription`     | .jsonl   |

### 5.3 Multicurrency Module (gl-muc)

| GL Element                        | Our Property                | Location |
|-----------------------------------|-----------------------------|----------|
| `muc:defaultCurrency`             | `defaultCurrency`           | book.toml |
| `muc:amountCurrency`              | `amountCurrency`            | .jsonl   |

*(Further gl-muc elements for exchange rates are not used in v1 — all transactions are GBP.)*

### 5.4 Tax Audit File Module (gl-taf)

The schemas name no gl-taf element. The tax rate and the tax authority are core elements
(`cor:taxPercentageRate`, `cor:taxAuthority`, section 5.1). The framework has no element for a
tax registration number or a tax point date, so `taxRegistrationNumber` and `taxPointDate` are
diya-gl extensions (section 5.6).

### 5.5 UK/Saxonic Module (gl-usk)

The USK module provides additional concepts for UK-specific needs. We reference
its concepts but map them to simpler property names where the GL element name
is overly generic.

### 5.6 DIY Accounting Extensions (diya-gl:)

Properties prefixed `diya-gl:` are not in the GL taxonomy. They are product-specific
metadata needed for the spreadsheet mapping:

| Property                 | Description                                  | Location  |
|--------------------------|----------------------------------------------|-----------|
| `diya-gl:product`            | DIY Accounting product identifier            | book.toml |
| `diya-gl:vatRegistered`      | Whether the business is VAT registered       | book.toml |
| `diya-gl:vatFlatRateScheme`  | Whether the business uses the VAT Flat Rate Scheme | book.toml |
| `diya-gl:vatFlatRatePercent` | The flat rate percentage on VAT-inclusive turnover (12.5 for 12.5%) | book.toml |
| `diya-gl:basisOfAccounting`  | cash or accrual                              | book.toml |
| `diya-gl:nino`               | National Insurance Number                    | book.toml |
| `diya-gl:companyNumber`      | Companies House number (8 digits, or two letters and six digits) | book.toml |
| `diya-gl:vatNumber`          | VAT registration number (9 digits)           | book.toml |
| `diya-gl:cisRegistered`      | Whether registered under CIS                 | book.toml |
| `diya-gl:column`             | Excel column letter for this account         | book.toml |
| `diya-gl:sa103sBox`          | SA103S box reference (e.g. 'box10')          | book.toml |
| `diya-gl:ct600Box`           | CT600 box reference                          | book.toml |
| `diya-gl:vatBox`             | VAT return box number (1-9)                  | book.toml |
| `diya-gl:ukPropertyField`   | HMRC UK property field this account feeds    | book.toml |
| `diya-gl:foreignPropertyField` | HMRC foreign property field this account feeds | book.toml |
| `diya-gl:bankCode`           | Bank receipt/payment code (DR/CR/W/RP/RV...) | .jsonl    |
| `diya-gl:bankAccountID`      | The bank account's long code                 | .jsonl    |
| `diya-gl:employeeID`         | Employee identifier (matches employees[])    | .jsonl    |
| `diya-gl:grossPay`           | Gross pay for payroll period                 | .jsonl    |
| `diya-gl:incomeTax`          | PAYE income tax deducted                     | .jsonl    |
| `diya-gl:employeeNI`         | Employee NI deducted                         | .jsonl    |
| `diya-gl:employerNI`         | Employer NI contribution                     | .jsonl    |
| `diya-gl:netPay`             | Net pay (gross less every deduction)         | .jsonl    |
| `diya-gl:taxMonth`, `diya-gl:taxWeek` | The tax period the payment falls in | .jsonl    |
| `diya-gl:studentLoan`, `diya-gl:postgraduateLoan` | Loan repayments deducted | .jsonl    |
| `diya-gl:pensionEmployee`, `diya-gl:pensionEmployer` | Pension contributions | .jsonl    |
| `diya-gl:statutorySickPay` and the other statutory pay fields | Statutory pay inside gross pay | .jsonl |
| `diya-gl:otherDeductions`    | Deductions paid to a third party             | .jsonl    |
| `diya-gl:cisDeduction`       | CIS deduction: withheld by this business (purchase) or from it (sale) | .jsonl    |
| `diya-gl:cisRate`            | CIS deduction rate (0.20/0.30/0)             | .jsonl    |
| `diya-gl:hpAgreement`        | Reference of the agreement financing a purchase | .jsonl |
| `diya-gl:leaseID`            | The `leases[]` entry a purchase line pays    | .jsonl    |
| `diya-gl:summary`            | The line is a total of many sales or purchases, not one invoice | .jsonl |
| `diya-gl:vatTreatment`       | postponed-import, eu-acquisition or eu-dispatch: the VAT boxes a cross-border line fills | .jsonl |
| `taxRegistrationNumber`      | HMRC Unique Taxpayer Reference (UTR)         | book.toml |
| `taxPointDate`               | VAT tax point if different from postingDate  | .jsonl    |

### 5.7 Directors and Employees (book.toml top-level sections)

**`directors[]`** — Array of company directors with shareholdings (Company Accounts only):

```toml
[[directors]]
name = "Carol Smith"
role = "Managing Director"
shares = 60
appointed = 2020-01-01

[[directors]]
name = "David Brown"
role = "Non-Executive Director"
shares = 25
appointed = 2021-06-15
```

Used to populate Companysecretary.xlsx sheets (RegisterofMembers, DirectorsInterest, Directors&Sec.).

**`employees[]`** — Array of employees on payroll (SE + Company Accounts):

```toml
[[employees]]
employeeID = "EMP001"
name = "Alice Johnson"
role = "Senior Developer"
grossPay = 3500
payFrequency = "monthly"
taxCode = "1257L"
niCategory = "A"
startDate = 2024-01-15
isDirector = false

[[employees]]
employeeID = "EMP003"
name = "Carol Smith"
role = "Director"
grossPay = 1048
payFrequency = "monthly"
taxCode = "1257L"
niCategory = "A"
startDate = 2020-01-01
isDirector = true
```

Used to populate Payslips.xlsx (Employee sheet, monthly/weekly pay calculations).

An employee may also carry the fields a Full Payment Submission needs, every one
optional:

| Field | Values |
| --- | --- |
| `nationalInsuranceNumber` | HMRC's format with no spaces, such as `AB123456C`: two prefix letters (the first not D, F, I, Q, U or V, the second not D, F, I, O, Q, U or V, and not BG, GB, KN, NK, NT, TN or ZZ), six digits and a suffix A to D |
| `dateOfBirth` | the employee's date of birth |
| `address` | a table: `lines` (one to four, each up to 35 characters), `postcode` (upper case with one space, such as `SW1A 1AA`) and, outside the UK, `country` |
| `gender` | `M` or `F`, as HMRC holds it |
| `leavingDate` | the last day of employment |
| `studentLoanPlan` | `"1"`, `"2"`, `"4"` or `"5"`, the plan on HMRC's SL1 start notice |
| `postgraduateLoan` | `true` when a PGL1 start notice was received |
| `pension` | a table: `scheme`, `reference`, `basis` (`net-pay` or `relief-at-source`), `joined`, `left` |
| `directorNIMethod` | `AN` (annual earnings period) or `AL` (alternative arrangement) |
| `directorAppointed` | the day a director was appointed |
| `hoursBand` | `A` to `E`, HMRC's band for hours normally worked |
| `irregularPayment` | the FPS irregular payment pattern indicator |
| `starterDeclaration` | `A`, `B` or `C`, the starter checklist statement |
| `taxYearToDate` | a table: `taxYear` (such as `2025-26`) and the year-to-date figures of the tax year before the book opens, with the keys of `diya-gl:yearToDate` |
| `benefitsInKind` | an array of tables, one a benefit not taxed through payroll: `taxYear` (such as `2026-27`), `section` (the P11D section, `A` to `N`), `description`, `cost`, `amountMadeGood`, `cashEquivalent` (the figure the section's rules give; without it, cost less amount made good) and `class1A` (without it, as the section is: `B`, `C`, `E` and `N` are not liable). 2026-27 is the last tax year a P11D is filed for; from 6 April 2027 benefits go through payroll |

```toml
[[employees]]
employeeID = "EMP001"
name = "Alice Johnson"
grossPay = 3500
payFrequency = "monthly"
taxCode = "1257L"
studentLoanPlan = "2"
nationalInsuranceNumber = "AB123456C"
dateOfBirth = 1990-01-01
gender = "F"

[employees.address]
lines = ["1 Test Street", "Testtown"]
postcode = "SW1A 1AA"

[employees.pension]
scheme = "Workplace Pension Trust"
basis = "net-pay"

[[employees.benefitsInKind]]
taxYear = "2026-27"
section = "I"
description = "Private medical insurance"
cost = 1200
```

**`employerPaymentSummaries[]`** — each Employer Payment Summary sent to HMRC, in tax
month order (Company Accounts). Its amounts are year to date, as HMRC's are:

| Field | Values |
| --- | --- |
| `taxYear`, `taxMonth` | the tax month the summary is for, such as `2025-26` and `3` |
| `statutoryPayRecovered` | a table keyed `smp`, `spp`, `shpp`, `sap`, `spbp` and `sncp`, each with `reclaimed` and `compensation` |
| `smallEmployersRelief` | `true` when recovery is at 109% rather than 92% |
| `employmentAllowance` | `true` on the summary that claims the allowance for the tax year |
| `employmentAllowanceUsedBroughtForward` | the allowance used in the tax year before the book opens |
| `cisDeductionsSuffered` | the CIS deductions suffered so far in the tax year |
| `noPaymentFrom`, `noPaymentTo` | a period with no employee paid |

The warning `book-employee-identity-for-rti` names each employee paid through RTI, that is
named by a payroll line carrying `diya-gl:taxMonth` or `diya-gl:taxWeek`, who has no National
Insurance number, date of birth, address or gender. Every copy of a book that holds them carries
that personal data.

Six more warnings read the pay runs and the summaries:

| Warning | Warns when |
| --- | --- |
| `book-payroll-line-balances` | gross pay is not net pay plus income tax, employee NI, both loans, the employee's pension and other deductions, to the penny |
| `book-payroll-statutory-within-gross` | the statutory pay fields add up to more than gross pay |
| `book-payroll-tax-period` | `diya-gl:taxMonth` or `diya-gl:taxWeek` is not the one the payment date falls in (tax month 1 and tax week 1 start on 6 April), or not the kind the employee's `payFrequency` uses (monthly takes a tax month; weekly, fortnightly and four-weekly a tax week), or a line carries another pay-run field and no tax period |
| `book-payroll-year-to-date-agrees` | a figure in `diya-gl:yearToDate` is not the register's `taxYearToDate` for the same tax year plus the employee's lines of that tax year up to and including this one; taxable pay is gross pay less a net pay pension contribution plus payrolled benefits, by the register's `pension.basis` |
| `book-payroll-register-complete` | a line repays a loan its employee has no `studentLoanPlan` or `postgraduateLoan` for, pays a pension with no `pension`, pays a director through RTI with no `directorNIMethod`, or is dated after the `leavingDate` |
| `book-payroll-eps-matches` | a summary's `reclaimed` is not 92% of the statutory pay of its kind paid to date (100%, with `compensation` at 9%, under `smallEmployersRelief`), the Employment Allowance used is more than the allowance or the year's employer NI, the allowance is claimed while a director is the only employee paid with employer NI, or `cisDeductionsSuffered` is more than the CIS withheld on the tax year's sales |

A summary is judged once the book's lines reach the end of its tax month.

The PAYE a tax month owes is what its payroll lines credit to PAYE (income tax, both NI
figures, Class 1A and both loans) less what the summaries set off against PAYE in that month.

Each summary posts its increase over the one before it in the same tax year: statutory
pay recovered debits PAYE (`paye-and-ni-liability`) and credits `statutory-pay-recovered`, and CIS deductions
suffered debit PAYE and credit CIS (`cis-liability`). Once a summary claims the Employment Allowance,
each tax month's employer NI debits PAYE and credits `employers-ni` until the year's
allowance (`tax.nationalInsurance.employmentAllowance`) is spent. A summary whose tax
month starts before the book's period posts nothing.

### 5.8 Bank Code Letters

The `diya-gl:bankCode` field identifies the type of bank transaction. Codes map to the
analysis columns in bank account workbooks (Currentaccount.xlsx, etc.):

A transfer carries the letter of the account on the other side of it, so the same four
letters serve both directions: BB=current, BS=savings, BC=cash, BD=credit card. A workbook
never transfers to itself, so its own letter is the one it has no column for. BC on a line
with no account on the other side is that workbook's opening balance, which the sheet takes
in A1 rather than as a statement line.

**Receipt codes:**

| Code | Meaning | Column mapping |
|------|---------|----------------|
| BB BS BC BD | Transfer in from another account | Receipt analysis |
| DR | Debtor receipt (customer payment) | Receipt analysis |
| CR | Creditor refund (supplier refund) | Receipt analysis |
| K  | Interest received | Receipt analysis |
| LDR | Long term debtor repaid | Receipt analysis |
| LCR | Long term creditor drawn down | Receipt analysis |
| RV | HMRC VAT refunded | Receipt analysis |
| RC | HMRC CIS refunded | Receipt analysis |
| DL | Directors loan (director -> company) | Receipt analysis |
| X  | Bank contra item | Receipt analysis |

**Payment codes:**

| Code | Meaning | Column mapping |
|------|---------|----------------|
| BB BS BC BD | Transfer out to another account | Payment analysis |
| CR | Creditor payment (to supplier) | Payment analysis |
| DR | Debtor refund (to customer) | Payment analysis |
| W  | Wages (net pay to employees) | Payment analysis |
| B  | Bank charges | Payment analysis |
| J  | Interest paid | Payment analysis |
| LDR | Long term debtor advanced | Payment analysis |
| LCR | Long term creditor repaid | Payment analysis |
| RP | HMRC PAYE and NI | Payment analysis |
| RV | HMRC VAT | Payment analysis |
| RC | HMRC CIS | Payment analysis |
| RT | HMRC corporation tax | Payment analysis |
| DV | Dividend payment | Payment analysis |
| DL | Directors loan (company -> director) | Payment analysis |
| X  | Bank contra item | Payment analysis |

The Company workbooks give PAYE, VAT, CIS and corporation tax a column each. Both Self
Employed workbooks carry one HMRC Payments column between them, so a payment coded `RV`,
`RC` or `RT` lands in the `RP` column there.

The four Company bank workbooks analyse `DR` on receipts only and `CR` on payments only. A
refund to a customer (a payment, `debitCreditCode` `C`, coded `DR`) lands in the receipts
block under `DR` as a negative amount, which debits trade debtors and credits the bank. A
refund from a supplier (a receipt, `debitCreditCode` `D`, coded `CR`) lands in the payments
block under `CR` as a negative amount. Reading the workbook back gives the refund line again.
Both Self Employed workbooks have a column for each code on both sides.

**Bank transaction example:**

```json
{
  "entryNumber": "TXN-0024",
  "sourceJournalID": "bank",
  "postingDate": "2025-04-01",
  "accountMainID": "current-account",
  "debitCreditCode": "D",
  "amount": 25000.00,
  "documentType": "bank-statement",
  "documentReference": "BNK-0001",
  "detailComment": "Opening balance",
  "lineItemComment": "Current account opening balance",
  "taxCode": "OS",
  "taxRate": 0.0,
  "diya-gl:bankCode": "BC",
  "diya-gl:bankAccountID": "current-account"
}
```

This receipt (opening balance, `bankCode` BC) debits the current account.

### 5.9 CIS (Construction Industry Scheme) Fields

`diya-gl:cisDeduction` sits on either side of a CIS payment:

- On a purchase line, it is the tax this business withheld from a sub-contractor and owes to HMRC.
  The net amount paid to the sub-contractor is `amount - diya-gl:cisDeduction`.
  CIS deductions withheld are paid to HMRC monthly alongside PAYE/NI.
- On a sale line, it is the tax a contractor customer withheld from this business (CIS deductions suffered).
  The customer pays `amount - diya-gl:cisDeduction`. The business does not remit it.
  It reduces the tax still owed: SA103 box 38 for Self Employed, the Less: CIS Deducted line for Basic Sole Trader, and a CIS account in a company's ledger.

`diya-gl:cisRate` is the deduction rate, set by the sub-contractor's status: 0.20 registered for payment
under deduction, 0.30 unregistered or not verified, 0 registered for gross payment.
`diya-gl:cisMaterials` is the cost of the materials in a purchase, excluding VAT, that the sub-contractor
bought. The deduction is made only from the labour part: the payment less its VAT and less the materials
(Finance Act 2004 s61; HMRC CIS340). A purchase line with a rate and no `cisDeduction` has its deduction
worked out at the rate on the labour part. A purchase line that states a deduction is checked against it,
and the `cis_returns` tool warns when the two differ, so a deduction taken on materials or VAT shows.
The deduction is reported for the tax month (the 6th to the 5th) in which the sub-contractor is paid
(HMRC CIS340): the date of the bank line that settles the purchase by a confirmed match
(`diya-gl:settlesEntry`, section 19). A purchase no confirmed match settles is on no return yet;
`cis_returns` lists it as unpaid. A part payment carries its share of the purchase's figures (the cash
paid over the amount less the deduction), and the rest waits for the next payment. A credit note is
reported in the tax month of its own date.
A purchase line carrying either field is treated as a
construction reverse-charge purchase on the VAT return (tax code RC). A sale line's `cisRate` has no effect.

**CIS purchase example:**

```json
{
  "entryNumber": "TXN-0164",
  "sourceJournalID": "purchases",
  "postingDate": "2025-06-15",
  "accountMainID": "subcontractors",
  "amount": 6000.00,
  "documentType": "invoice",
  "documentReference": "PUR-CIS-001",
  "detailComment": "BuildTech Solutions",
  "lineItemComment": "Sub-contractor network installation",
  "taxCode": "S",
  "taxRate": 0.20,
  "diya-gl:cisDeduction": 1000.00,
  "diya-gl:cisRate": 0.20
}
```

This purchase from a sub-contractor is £5,000 plus £1,000 VAT, with no materials. It has £1,000
(20% of the £5,000 excluding VAT) withheld for CIS, so the sub-contractor is paid £5,000.

**CIS sale example:**

```json
{
  "entryNumber": "TXN-0165",
  "sourceJournalID": "sales",
  "postingDate": "2025-06-20",
  "accountMainID": "sales-product-b",
  "amount": 3000.00,
  "documentType": "invoice",
  "documentReference": "SAL-CIS-001",
  "detailComment": "Main Contractor Ltd",
  "taxCode": "S",
  "taxRate": 0.20,
  "diya-gl:cisDeduction": 600.00
}
```

This sale to a contractor has £600 (20%) withheld for CIS, so the customer pays £2,400.
The full £3,000 posts to the sales account.

### 5.10 Payroll Fields

Lines with `sourceJournalID = "payroll"` use additional fields to record the full
payroll breakdown for each pay period:

```json
{
  "entryNumber": "TXN-0074",
  "sourceJournalID": "payroll",
  "postingDate": "2025-04-30",
  "accountMainID": "wages-and-salaries",
  "amount": 3500.00,
  "documentType": "payslip",
  "documentReference": "PAY-EMP001-2025-04",
  "detailComment": "Alice Johnson",
  "lineItemComment": "Salary Apr 2025",
  "taxCode": "OS",
  "taxRate": 0.0,
  "diya-gl:employeeID": "EMP001",
  "diya-gl:grossPay": 3500.00,
  "diya-gl:incomeTax": 530.00,
  "diya-gl:employeeNI": 200.00,
  "diya-gl:employerNI": 382.50,
  "diya-gl:netPay": 2770.00
}
```

The `amount` field holds the gross pay. Individual deductions are in the `diya-gl:` fields. This line is
a Self Employed book's; a Company posts an employee's wages to `casual-wages` and a director's to
`directors-wages`.
Payroll lines feed into Payslips.xlsx and the WagesInterface sheet in Financialaccounts.xlsx.

A payroll line may also carry the pay-run fields, every one optional and allowed on a
payroll line only. Amounts are pounds, nil or above:

| Field | Meaning |
| --- | --- |
| `diya-gl:taxMonth` | the tax month (1 to 12) the payment date falls in, for an employee paid monthly or less often |
| `diya-gl:taxWeek` | the tax week (1 to 56) the payment date falls in, for an employee paid weekly, fortnightly or four-weekly |
| `diya-gl:earningsPeriods` | the earnings periods the payment covers, 1 unless holiday pay is paid in advance |
| `diya-gl:taxCode` | the tax code operated on this payment |
| `diya-gl:taxCodeBasis` | `cumulative` or `week1-month1` |
| `diya-gl:niCategory` | the NI category letter operated |
| `diya-gl:studentLoan` | student loan repayment deducted, any plan |
| `diya-gl:postgraduateLoan` | postgraduate loan repayment deducted |
| `diya-gl:pensionEmployee` | the employee's pension contribution deducted |
| `diya-gl:pensionEmployer` | the employer's pension contribution, salary sacrificed into the pension included |
| `diya-gl:salarySacrifice` | cash pay given up this period; `grossPay` is already after it |
| `diya-gl:statutorySickPay`, `diya-gl:statutoryMaternityPay`, `diya-gl:statutoryPaternityPay`, `diya-gl:statutorySharedParentalPay`, `diya-gl:statutoryAdoptionPay`, `diya-gl:statutoryParentalBereavementPay`, `diya-gl:statutoryNeonatalCarePay` | statutory pay inside `grossPay` |
| `diya-gl:payrolledBenefits` | the cash equivalent of benefits taxed through payroll this period |
| `diya-gl:class1ANI` | the employer's Class 1A NI on payrolled benefits this period |
| `diya-gl:otherDeductions` | deductions from net pay paid to a third party, such as an attachment of earnings |
| `diya-gl:yearToDate` | the year-to-date figures as filed on the payment's FPS: `taxablePay`, `incomeTax`, `employeeNI`, `employerNI`, `studentLoan`, `postgraduateLoan`, `pensionNetPay`, `pensionNotNetPay`, `payrolledBenefits` and each statutory pay |

`diya-gl:netPay` is `grossPay` less `incomeTax`, `employeeNI`, `studentLoan`,
`postgraduateLoan`, `pensionEmployee` and `otherDeductions`. A Company payroll line posts:

| Account | Debit | Credit |
| --- | --- | --- |
| `paye-wages` or `directors-paye-wages` | `grossPay` | |
| `employers-ni` | `employerNI` + `class1ANI` | |
| `employers-pension` | `pensionEmployer` | |
| `paye-and-ni-liability` | | `incomeTax` + `employeeNI` + `employerNI` + `class1ANI` + `studentLoan` + `postgraduateLoan` |
| `pension-contributions-due` | | `pensionEmployee` + `pensionEmployer` |
| `wage-deductions-due` | | `otherDeductions` |
| `net-wages-due` | | net pay |

The student and postgraduate loans together fill the student loan column of the
Payslips workbook, which the PAYE schedule adds to what HMRC is paid.

### 5.11 Hire Purchase Agreement Fields

Purchase lines that are financed under a hire purchase agreement carry the `diya-gl:hpAgreement`
field, which names the agreement in `book.toml` `hpAgreements[]`. The asset posts as an ordinary
purchase to creditors (trade payable) at the time of purchase. At year-end, a journal entry
moves the outstanding balance to creditors falling due after more than one year.

**Hire purchase transaction example:**

```json
{
  "entryNumber": "TXN-0904",
  "sourceJournalID": "purchases",
  "postingDate": "2025-06-01",
  "accountMainID": "fixed-asset-purchases",
  "amount": 15600.00,
  "documentType": "invoice",
  "documentReference": "PUR-FA-004",
  "detailComment": "Precision Tooling Supplies",
  "lineItemComment": "Test rig bought under HP-2025-01",
  "taxCode": "S",
  "taxRate": 0.20,
  "diya-gl:hpAgreement": "HP-2025-01"
}
```

This purchase of £15,600 is financed through hire purchase agreement HP-2025-01.

At the year end the part of the balance due within one year moves from `long-term-creditors` to
`loans-due-within-one-year`, which holds loans and finance leases (TrialBalance row 41).

### 5.12 Lease Fields (Company Accounts)

`book.toml` `leases[]` holds one entry a lease, keyed by `leaseID`, and the Fixedassets
workbook's Leases sheet works each one out. Under `frs105`, and under `frs102-section-1a` for a
period beginning before 1 January 2026, a lease whose `classification` is `finance` is on the
balance sheet (FRS 105 15.6, 15.10). Under `frs102-section-1a` for a period beginning on or after
1 January 2026 every lease is, unless it states an `exemption` (FRS 102 20.45, 20.5). The rest
stay an expense on `leasing-charges`.

A lease on the balance sheet is a liability on `finance-lease-liabilities` at the present value of its payments at
`discountRate`. In the year it commences, its asset joins the Schedule as a new asset of its
`assetClass` at that liability plus `initialDirectCosts`. It depreciates at the class rate, or
over the lease term where that is shorter, unless `ownershipPasses` is true (FRS 102 20.53,
FRS 105 15.13). A lease that is not a long funding lease claims no capital allowance: the
depreciation and the finance charge are allowable, so the Corporation Tax computation adds back
no depreciation on the asset (SP3/91, BLM00010). A lease marked `longFunding` claims the
allowances and its depreciation is added back (BLM20000); a lease over seven years that is not
marked warns. A brought-forward leased asset names its lease in `fixedAssets[].leaseID`. The purchase lines that pay it carry `diya-gl:leaseID` and post to
`leasing-charges`; each payment leaves that account in the month it falls due, and at the year end the
year's payments reach interest (`bank-interest-paid`, row 82) and capital (`finance-lease-liabilities`),
and the part due within one year moves from `finance-lease-liabilities` to `loans-due-within-one-year`.

A lease or a hire purchase agreement's payment is made by a date when it falls due on or before
that date. A lease in advance pays at `commencementDate` and each payment interval after it, one in
arrears each interval after it; a hire purchase agreement pays monthly in arrears from its
`startDate`. A payment falls due on the start's day of the month, or on the last day of a shorter
month. The liability grows by interest for the whole months from the last payment to the day after
the date. Each year works out the part due within one year at its end and, for a lease or agreement
that began before it, at its start: the year opens with that part on
`loans-due-within-one-year` (TrialBalance row 41),
so the previous year's column shows the split the previous year closed with. A hire purchase
agreement still running at the year end rolls forward into `hpAgreements[]`, and only an agreement
made in the year moves its amount financed onto `long-term-creditors`.

### 5.13 Loan Fields (Company Accounts)

`book.toml` `loans[]` holds one entry a loan the company has taken, keyed by `loanID`. Each loan
stands at amortised cost. Under `frs102-section-1a` the amount received less `arrangementFees`
grows at the effective interest rate, the rate that discounts the contractual payments to that
amount, and falls by each payment (FRS 102 11.15, 11.16). Under `frs105` the `principal` grows at
`annualRate` and falls by each payment, and the fees are spread on a straight line over
`termMonths` (FRS 105 9.14(b), 9.15). Payments fall due in arrears, each `paymentFrequency`
interval after `startDate`, as `repayment` sets them: level instalments (`amortising`), the
interest each time and the principal with the last (`interest-only`), or everything at the end
(`bullet`).

The bank line that draws the loan is a receipt coded LCR, the lines that repay it are payments
coded LCR or J, and the purchase line that pays the fee posts to its expense account; each carries
`diya-gl:loanID`. The fee is exempt from VAT (VATA 1994 Sch 9 Group 5, VATFIN3000): the Purchases
sheet takes it gross with a nil VAT cell, it never reaches box 4, and box 7 takes its whole amount,
whatever code the line carries; a fee coded with VAT warns. The Fixedassets workbook's Loans sheet
holds the register, one loan a row, and reads back into `loans[]`. At the year end the loan register writes journals on the Journals sheet,
referenced `YE-LOAN-<loanID>` and dated the last day of the year: the fee from its expense account
onto `long-term-creditors`, the interest charge less the interest paid on J lines from
`bank-interest-paid` (row 82) onto `long-term-creditors`, and the part due within one year from
`long-term-creditors` to `loans-due-within-one-year`. That part is what the lender can
require within twelve months of the balance sheet date (Companies Act 2006 small companies
regulations, Schedule 1 paragraph 85): the principal the payments of those twelve months repay,
with the interest accrued at the date, never more than the carrying amount. The fee not yet
spread (FRS 105) and the effective-interest adjustment (FRS 102 Section 1A) stay with the part due
after one year. A package read back with its Loans sheet leaves these journals out, and the book
rebuilds them from the register.

---

## 6. Product Profiles and Schema Subsets

Not all fields are used by all products. Each product uses a subset:

| Field                    | BasicSoleTrader | SelfEmployed | TaxiDriver | CompanyAccounts |
|--------------------------|:-:|:-:|:-:|:-:|
| **Core fields** | | | | |
| `entryNumber`            | ✓ | ✓ | ✓ | ✓ |
| `sourceJournalID`        | ✓ | ✓ | ✓ | ✓ |
| `postingDate`            | ✓ | ✓ | ✓ | ✓ |
| `accountMainID`          | ✓ | ✓ | ✓ | ✓ |
| `amount`                 | ✓ | ✓ | ✓ | ✓ |
| `detailComment`          | ✓ | ✓ | ✓ | ✓ |
| `documentReference`      | ✓ | ✓ | ✓ | ✓ |
| `documentType`           | ✓ | ✓ | ✓ | ✓ |
| `documentDate`           |   | ✓ |   | ✓ |
| `postingStatus`          |   |   |   | ✓ |
| **Double-entry** | | | | |
| `debitCreditCode`        |   |   |   | ✓ |
| `lineNumber`             |   |   |   | ✓ |
| `entryDetail[]`          |   |   |   | ✓ |
| `accountSubID`           |   |   |   | ✓ |
| `amountCurrency`         |   |   |   | ✓ |
| **VAT** | | | | |
| `taxCode`                |   | ✓ |   | ✓ |
| `taxAmount`              |   | ✓ |   | ✓ |
| `taxRate`                |   | ✓ |   | ✓ |
| `taxPointDate`           |   | ✓ |   | ✓ |
| **Payment** | | | | |
| `paymentMethod`          |   | ✓ |   | ✓ |
| **Measurable** | | | | |
| `measurableQuantity`     |   | ✓ | ✓ | ✓ |
| `measurableUnitOfMeasure`|   | ✓ | ✓ | ✓ |
| `measurableDescription`  |   | ✓ | ✓ | ✓ |
| **Bank (diya-gl:)** | | | | |
| `diya-gl:bankCode`           |   | ✓ |   | ✓ |
| `diya-gl:bankAccountID`      |   | ✓ |   | ✓ |
| **Payroll (diya-gl:)** | | | | |
| `diya-gl:employeeID`         |   | ✓ |   | ✓ |
| `diya-gl:grossPay`           |   | ✓ |   | ✓ |
| `diya-gl:incomeTax`          |   | ✓ |   | ✓ |
| `diya-gl:employeeNI`         |   | ✓ |   | ✓ |
| `diya-gl:employerNI`         |   | ✓ |   | ✓ |
| `diya-gl:netPay`             |   | ✓ |   | ✓ |
| The pay-run fields (5.10)    |   | ✓ |   | ✓ |
| **CIS (diya-gl:)** | | | | |
| `diya-gl:cisDeduction`       | ✓ (sales) | ✓ |   | ✓ |
| `diya-gl:cisRate`            |   | ✓ |   | ✓ |
| `diya-gl:cisMaterials`       |   | ✓ |   | ✓ |
| **Finance (diya-gl:)** | | | | |
| `diya-gl:hpAgreement`        |   | ✓ |   | ✓ |
| `diya-gl:leaseID`            |   |   |   | ✓ |
| **Registers, v2 (diya-gl:)** | | | | |
| `diya-gl:vatPeriodEnd`       |   | ✓ |   | ✓ |
| `diya-gl:assetID`            | ✓ | ✓ | ✓ | ✓ |
| `diya-gl:memberID`           |   |   |   | ✓ |
| **VAT quick entry (diya-gl:)** | | | | |
| `diya-gl:summary`            |   | ✓ |   | ✓ |
| `diya-gl:vatTreatment`       |   | ✓ |   | ✓ |

---

## 7. Validation Rules

These rules go beyond JSON Schema and are enforced by the CLI `validate` command.

### 7.1 Universal Rules

1. **Date range**: `postingDate` must fall within `periodCoveredStart` and `periodCoveredEnd`
   from `book.toml`.
2. **Account existence**: `accountMainID` must exist in `book.toml` `[accounts.*]` tables.
3. **Amount precision**: `amount` and `taxAmount` must have at most 2 decimal places.
4. **Entry uniqueness**: `entryNumber` must be unique within each JSONL file.
5. **Required fields**: as per the `required` array in the JSON Schema.

### 7.2 VAT Rules (SelfEmployed, CompanyAccounts)

6. **Tax consistency**: if `taxCode` is `"S"`, then `taxRate` should be 0.20 and
   `taxAmount` should equal `round(amount * taxRate / (1 + taxRate), 2)` for
   VAT-inclusive amounts, or `round(amount * taxRate, 2)` for VAT-exclusive.
7. **VAT box derivation**: quarterly VAT return boxes 1–9 must be derivable from
   the transaction data grouped by `taxPointDate` (or `postingDate`) quarter.
8. **Stated VAT**: a sales or purchases line that carries `taxAmount` puts that VAT
   in box 1 or box 4 and the rest of its amount in box 6 or box 7. A summary line
   (`diya-gl:summary: true`) is a quarter's total entered as one figure, with its VAT
   total in `taxAmount`.
9. **Cross-border goods**: `diya-gl:vatTreatment` sends a line to boxes its tax code
   does not. `postponed-import` (purchases, RC): VAT in boxes 1 and 4, value in box 7
   (VAT Notice 700/12 sections 3.2, 3.5, 3.8). `eu-acquisition` (purchases, RC,
   Northern Ireland goods): VAT in boxes 2 and 4, value in boxes 7 and 9, box 3 is
   box 1 plus box 2 (sections 3.3 to 3.5, 3.8, 3.10). `eu-dispatch` (sales, Z,
   Northern Ireland goods): value in boxes 6 and 8 (sections 3.7, 3.9).
10. **Flat Rate Scheme**: a book with `diya-gl:vatFlatRateScheme` pays
   `diya-gl:vatFlatRatePercent` of its VAT-inclusive turnover in box 1: every sale
   except those outside the scope (OS, NA), reverse charge sales and the sale of
   an asset (VAT Notice 733 paragraphs 6.2, 6.3, 7.4). Box 4 reclaims only the VAT
   on a single purchase of capital expenditure goods of £2,000 or more including
   VAT (paragraph 15.2). A reverse charge purchase of services adds its VAT to
   boxes 1 and 4 (paragraph 6.4); an import under postponed VAT accounting adds
   its VAT to box 1 only (paragraph 6.5). Box 6 is the VAT-inclusive turnover
   (paragraph 7.7).

### 7.3 Double-Entry Rules (CompanyAccounts)

11. **Balance**: for each journal entry (JSONL line with `entryDetail` array),
   `SUM(amount WHERE debitCreditCode="D")` = `SUM(amount WHERE debitCreditCode="C")`.
12. **Minimum lines**: each journal entry must have at least 2 `entryDetail` elements.

### 7.4 Mileage Rules (TaxiDriver, SelfEmployed)

13. **Mileage comparison**: where `measurableUnitOfMeasure` is `"miles"`, the CLI
    should compute both mileage allowance (HMRC rates) and actual vehicle costs
    and select the higher for the tax return.

### 7.5 Payroll Rules (SelfEmployed, CompanyAccounts)

14. **Payroll consistency**: for payroll lines, `amount` must equal `diya-gl:grossPay`.
15. **Net pay**: `diya-gl:netPay` must equal `diya-gl:grossPay` less `diya-gl:incomeTax`, `diya-gl:employeeNI`, `diya-gl:studentLoan`, `diya-gl:postgraduateLoan`, `diya-gl:pensionEmployee` and `diya-gl:otherDeductions`.
16. **Employee existence**: `diya-gl:employeeID` must match an entry in `book.toml` `employees[]`.
17. **Pay frequency**: payroll lines per employee must match the `payFrequency` in `employees[]`.

### 7.6 CIS Rules (CompanyAccounts)

18. **CIS deduction**: on a purchase line with a `diya-gl:cisRate`, `diya-gl:cisDeduction` must equal
    `round((amount excluding VAT - diya-gl:cisMaterials) * diya-gl:cisRate, 2)`; when the line states no
    deduction, this is its deduction. A sale line's deduction is the tax a customer withheld from this business.
19. **CIS registration**: CIS fields should only appear when `diya-gl:cisRegistered` is true
    in `book.toml`.

### 7.7 Bank Rules (SelfEmployed, CompanyAccounts)

20. **Bank account existence**: `diya-gl:bankAccountID` must exist in `book.toml` `accounts.bank`.
21. **Bank code validity**: `diya-gl:bankCode` must be a valid receipt or payment code
    appropriate for the transaction direction.

---

## 8. Source Journal to Workbook Mapping

The `sourceJournalID` values map to xlsx workbooks in each product:

| sourceJournalID | BST | SE | Taxi | Ltd |
|-----------------|-----|------|------|-----|
| `sales` | SalesApr-SalesMar sheets | Sales.xlsx (monthly tabs) | SalesApr-SalesMar sheets | Sales.xlsx (monthly tabs) |
| `purchases` | PurchasesApr-PurchasesMar sheets | Purchases.xlsx (monthly tabs) | PurchasesApr-PurchasesMar sheets | Purchases.xlsx (monthly tabs) |
| `bank` | — | Bank.xlsx + Cash.xlsx | — | Currentaccount.xlsx + Savingaccount.xlsx + Cashaccount.xlsx + Creditcardaccount.xlsx |
| `payroll` | — | Payslips.xlsx | — | Payslips.xlsx |
| `petty-cash` | — | Cash.xlsx | — | Cashaccount.xlsx |
| `journal` | — | Financialaccounts.xlsx | — | Financialaccounts.xlsx (OpenAccounts) |

---

## 9. Versioning

The schema is published in four versions, `v2`, `v3`, `v4` and `v5`, each a book schema and a
lines schema. The version is embedded in the JSON Schema `$id` URL:
`diya-gl-book-v2.schema.json` and `diya-gl-lines-v2.schema.json`,
`diya-gl-book-v3.schema.json` and `diya-gl-lines-v3.schema.json`,
`diya-gl-book-v4.schema.json` and `diya-gl-lines-v4.schema.json`,
`diya-gl-book-v5.schema.json` and `diya-gl-lines-v5.schema.json`. An earlier `v1` existed
but nothing outside this repository ever read it, so v2 replaced it in place rather than
being published alongside it.
The `diya-gl:product` value in `book.toml` determines which subset of the schema is active.

### 9.1 Which version a book is read against

A book is validated against the schema of its own `diya-gl:formatVersion`. A book marked
`diya-gl/5` is read against v5, one marked `diya-gl/4` against v4, and one marked `diya-gl/3`
against v3. A book marked with a later format is refused with a message that names its format
and the latest one the engine reads. Every other book is read against v2: the older engines wrote `diya-gl/1`, `diya-gl/2` and `diya-gl-books/1`, and
some DIYA-GL books carry no marker.

Every version is closed: every object sets `additionalProperties: false`. A reader that
holds only the older schemas refuses a newer book, because no older schema takes the newer
marker or declares the fields that the newer one adds.

The engine reads v2 to v5, and writes v5. Every book becomes v5 when it is read: each account
number takes its long code (section 9.4). A v2 book first takes v3's changes: each account takes
its class, and a Company account its concept, from the engine's account classes table, and the
posting status words `draft` and `voided` read as `proposed` and `cancelled`. No figure changes.
A book saved again is written as v5.

### 9.2 What v3 adds

| Where | Field | Values |
| --- | --- | --- |
| `documentInfo` | `diya-gl:formatVersion` | `diya-gl/3` |
| each account (`accounts.<section>.<account>`) | `diya-gl:accountClass` | `asset`, `liability`, `equity`, `income`, `expense` (XBRL GL `gl-cor:mainAccountType`) |
| each account | `diya-gl:summaryConcept` | the local name of the FRC taxonomy concept the account feeds, e.g. `TurnoverRevenue` |
| each account | `diya-gl:labels` | `{ cy = "..." }`: the account's Welsh name; `accountMainDescription` is the English name |
| book root | `diya-gl:filings` | an array of `{ kind, periodStart, periodEnd, filedDate, reference, figures, revises }`: `kind` is `vat`, `accounts` or `ct600`; `figures` holds numbers keyed by their name on the filing: `box1` to `box9` of a VAT return, the filed regime's lines of accounts (`turnover`, `fixedAssets` and the rest) |
| each filing | `revises` | `{ filedDate, reference }`: on revised accounts or an amended Company Tax Return, the filing of the same kind and period it revises |
| `tax.selfEmployment` | `consolidatedExpenses` | `true` when the business sends its self-employment expenses to HMRC as one total, which needs a turnover under the VAT registration threshold |
| `tax.selfEmployment` | `lossesBroughtForward` | trading losses from earlier years not yet used: Business Details!D50, read by SA103F box 74; the year's loss carried forward (box 80) becomes the next year's figure on roll forward |
| book root | `diya-gl:statementBalances` | `{ <bank account> = [{ date, balance }] }`: the balances the bank's own statements show |
| line | `entryType` | `standard`, `adjusting`, `recurring`, `reclassifying`, `other` (XBRL GL `gl-cor:entryType`) |
| line | `postingStatus` | `posted`, `proposed`, `cancelled` (the XBRL GL words). v2's `draft` is `proposed` in v3, and v2's `voided` is `cancelled` |
| line | `diya-gl:reversesEntry` | the `entryNumber` of the entry this line reverses |

Every v3 field is optional. Apart from the marker, `postingStatus`'s words and these
fields, v3 is v2.

### 9.3 What v4 adds

| Where | Field | Values |
| --- | --- | --- |
| `documentInfo` | `diya-gl:formatVersion` | `diya-gl/4` |
| line | `diya-gl:reverseOn` | the date an accrual or prepayment journal entry reverses. Every line of the entry carries the same date, after the entry's `postingDate` |
| line | `diya-gl:revisesFiling` | `{ filedDate, reference }`: on a correcting journal line dated in a filed accounts period, the accounts filing it corrects (section 14) |
| line | `diya-gl:priorPeriodAdjustment` | `true` on a journal line dated the book's first day that restates the opening balances for an error in an earlier period's filed accounts (section 14) |
| payroll line | the pay-run fields (5.10) | the tax period, the tax code operated, loans, pensions, statutory pay, payrolled benefits, Class 1A, other deductions and the year to date as filed |
| `employees[]` | the register fields of 5.7 | National Insurance number, date of birth, address, gender, leaving date, loans, pension, director's NI method and appointment, hours band, irregular payment, starter declaration, the tax year to date |
| book | `employerPaymentSummaries[]` | each Employer Payment Summary sent (5.7) |
| `openingBalances` | `pensionContributionsDue` | the opening balance of `pension-contributions-due` |
| book | `leases[]` | the Company lease register (5.12) |
| `fixedAssets[]` | `leaseID` | the lease a leased asset came from |
| `openingBalances` | `financeLeaseLiabilities` | the opening balance of `finance-lease-liabilities` |
| line | `diya-gl:leaseID` | on a purchase line, the lease it pays (5.12) |
| book | `loans[]` | the Company loan register (5.13) |
| line | `diya-gl:loanID` | on a bank or purchase line, the loan it draws, repays or pays a fee on (5.13) |
| line | `diya-gl:revisesFiling` | `{ filedDate, reference }`: on a correcting journal line dated in a filed accounts period, the accounts filing it corrects (section 14) |
| line | `diya-gl:priorPeriodAdjustment` | `true` on a journal line dated the book's first day that restates the opening balances for an error in an earlier period's filed accounts (section 14) |
| bank line | `diya-gl:settlesEntry` | `{ state, entries, reasons }`: the sales, purchases, credit notes or tax the bank line's money settles (section 19) |
| book | `diya-gl:matchRules[]` | the saved rules for bank lines, such as "SHELL is fuel" (section 19) |
| sales or purchase line | `diya-gl:dueDate` | the day the invoice is due to be paid (section 20) |
| book | `diya-gl:paymentTerms` | `{ salesDays, purchasesDays }`: the days after an invoice it falls due when the line gives no day (section 20) |
| book | `diya-gl:keepUntil` | `{ date, reason }`: a day later than the law's to keep the book until (section 21) |
| book | `diya-gl:importLog[]` | each bank statement, file or source pull read into the book: its SHA-256 digest, rows, dates and balance check (section 30) |
| book | `diya-gl:properties[]` | the property register: `propertyRef`, `name`, `location`, `countryCode`, `hmrcPropertyId`, `jointlyLet`, `expensesAtYearEnd`, `share` |
| sales or purchase line | `diya-gl:propertyRef` | the `diya-gl:properties[]` entry the line's rent or cost belongs to |
| any line | `diya-gl:projectID` | the `projects[]` entry the line's income, cost or staff time belongs to (section 22) |
| book | `budget[]` | the budget or forecast rows: `accountMainID`, `month`, `amount`, `kind` (section 36) |
| book | `projects[]` | the project register: `projectID`, `name`, `kind`, `funder`, `reference`, `startDate`, `endDate` (section 22) |
| book | `diya-gl:periodCloses[]` | `{ periodStart, periodEnd, closedDate, reason }`: a period closed by hand, which locks its lines as a filing does (section 24) |
| book | `diya-gl:controls` | `{ approvalThreshold }`: the amount at or above which a journal entry or payment wants an approval (section 24) |
| book | `diya-gl:history[]` | the audit history: one event for each change to the book or its lines (section 24) |
| line | `diya-gl:approvedBy`, `diya-gl:approvedDate` | who approved the line's entry, and on what day (section 24) |
| journal line | `diya-gl:workings` | the calculation behind a year-end adjustment (section 24) |
| `entityInformation` | `diya-gl:businessStructure` | `soleTrader` (the default when absent), `partnership` or `llp`: the business a Self Employed book keeps (section 25) |
| book | `partners[]` | the partners or LLP members: `partnerID`, `name`, `profitShare` and the optional fields of section 25 |
| bank line | `diya-gl:partnerID` | on a `DL` line, the partner whose drawings (`C`) or capital introduced (`D`) it is (section 25) |
| purchase line | `diya-gl:receiptRead` | `{ costKind, confidence, readBy, corrected }`: a purchase read from a receipt photo, proposed until the person confirms it (section 26) |
| payroll line | `diya-gl:payrollJournal` | `{ provider, reference, row }`: the payroll journal a line was read from, proposed until the person confirms it (section 39) |
| line | `diya-gl:documents[]` | the source documents attached to the line, each kept beside the book under `documents/` (section 27) |
| line | `diya-gl:clearedDate` | the day of the bank statement that shows the line's money (section 28) |
| book | `diya-gl:bankReconciliations[]` | each month's bank reconciliation signed off (section 28) |
| history event | `undoes` | the `seq` of the change an undo from the history put back (section 24) |
| line | `postingStatus` `provisional` | a bank line expected after the last statement, left out of every figure (section 16) |
| bank line | `diya-gl:provisional` | `{ kind, basis, fromEntries }`: what a provisional line was made from (section 16) |
| book | `diya-gl:sample` | `{ scenario, asOf }`: a sample book the engine made, and the day it stands at (section 37) |

Every v4 field is optional, and a book saved before any of them existed reads unchanged.
Apart from the marker and these fields, v4 is v3.

### 9.4 What v5 changes

| Where | Field | Values |
| --- | --- | --- |
| `documentInfo` | `diya-gl:formatVersion` | `diya-gl/5` |
| wherever the book or a line names an account | the account | a long code, such as `trade-debtors`, in place of a four-digit number |

A book names an account in these places:

- the keys of the tables under `accounts`, of `openingBalances.bankAccounts` and of
  `diya-gl:statementBalances`
- `accountMainID` on a line, a `budget` row and a match rule
- `diya-gl:bankAccountID` on a line, `bankAccountID` in the import log and `account` in a bank
  reconciliation
- the lines, paths and values that the history keeps

A long code is lower-case words joined by hyphens. It means one thing in every product, where a
number did not: 5100 was fuel for a taxi driver and the directors' wages of a company. The code says
what the account is, and `accountMainDescription` holds your own name for it: `sales-product-a` can
be "Cheese". An account whose number is in no table below keeps that number, and may stand in a
`diya-gl/5` book beside the long codes.

An engine that reads only `diya-gl/4` refuses a `diya-gl/5` book. Apart from the marker and the names
of the accounts, v5 is v4.

### 9.5 The long codes, and the numbers they replace

Find the old number on the left and your product across the top. A Basic Sole Trader book that uses
the Taxi Driver accounts takes the Taxi Driver codes.

<!-- account codes: written by app/bin/build-diya-gl-spec.js -->

| Old number | Company | Self Employed | Basic Sole Trader | Taxi Driver |
| --- | --- | --- | --- | --- |
| `0000` | `land-and-buildings` | `land-and-buildings` | — | — |
| `0000-depreciation` | `land-and-buildings-depreciation` | — | — | — |
| `0010` | `plant-and-machinery` | `plant-and-machinery` | — | — |
| `0010-depreciation` | `plant-and-machinery-depreciation` | — | — | — |
| `0020` | `fixtures-and-fittings` | `fixtures-and-fittings` | — | — |
| `0020-depreciation` | `fixtures-and-fittings-depreciation` | — | — | — |
| `0030` | `computer-equipment` | `computer-equipment` | — | — |
| `0030-depreciation` | `computer-equipment-depreciation` | — | — | — |
| `0040` | `motor-vehicles` | `motor-vehicles` | — | — |
| `0040-depreciation` | `motor-vehicles-depreciation` | — | — | — |
| `0050` | `intangible-assets` | — | — | — |
| `0050-amortisation` | `intangible-assets-amortisation` | — | — | — |
| `1100` | `stock` | — | — | — |
| `1200` | `current-account` | `current-account` | — | — |
| `1210` | `savings-account` | — | — | — |
| `1220` | `cash-account` | `cash-account` | — | — |
| `1230` | `credit-card-account` | — | — | — |
| `1300` | `trade-debtors` | — | — | — |
| `1310` | `doubtful-debts-provision` | — | — | — |
| `1350` | `prepayments-and-accrued-income` | — | — | — |
| `1400` | `long-term-debtors` | — | — | — |
| `1500` | `share-capital-not-paid` | — | — | — |
| `2100` | `trade-creditors` | — | — | — |
| `2150` | `net-wages-due` | — | — | — |
| `2160` | `wage-deductions-due` | — | — | — |
| `2170` | `pension-contributions-due` | — | — | — |
| `2200` | `vat-liability` | — | — | — |
| `2300` | `corporation-tax-liability` | — | — | — |
| `2350` | `accruals-and-deferred-income` | — | — | — |
| `2400` | `paye-and-ni-liability` | — | — | — |
| `2410` | `cis-liability` | — | — | — |
| `2500` | `directors-loan-account` | — | — | — |
| `2600` | `long-term-creditors` | — | — | — |
| `2610` | `loans-due-within-one-year` | — | — | — |
| `2620` | `finance-lease-liabilities` | — | — | — |
| `2700` | `provisions-for-liabilities` | — | — | — |
| `2710` | `deferred-tax` | — | — | — |
| `3000` | `share-capital` | — | — | — |
| `3100` | `retained-earnings` | — | — | — |
| `3200` | `dividends` | — | — | — |
| `3300` | `capital-reserves` | — | — | — |
| `4000` | `sales-product-a` | `sales-product-a` | `sales-product-a` | `fares` |
| `4001` | `sales-product-b` | `sales-product-b` | `sales-product-b` | `other-business-income` |
| `4002` | `sales-product-c` | `sales-product-c` | `sales-product-c` | `sales-product-c` |
| `4003` | `other-income` | `other-income` | `other-income` | `other-income` |
| `4004` | `investment-grants-received` | `investment-grants-received` | `investment-grants-received` | `investment-grants-received` |
| `4005` | `bad-debts-written-off` | `bad-debts-written-off` | `bad-debts-written-off` | `bad-debts-written-off` |
| `4006` | `fixed-asset-sales` | `fixed-asset-sales` | — | — |
| `4900` | `exchange-differences` | — | — | — |
| `5000` | `stock-and-materials` | `stock-and-materials` | `stock-and-materials` | — |
| `5001` | `subcontractors` | `subcontractors` | `direct-costs` | — |
| `5002` | `other-direct-costs` | `other-direct-costs` | `other-expenses` | — |
| `5100` | `directors-wages` | `directors-wages` | `directors-wages` | `fuel` |
| `5101` | `casual-wages` | `wages-and-salaries` | `employee-costs` | — |
| `5200` | `rent-and-rates` | `rent-and-rates` | `premises-costs` | `car-hire` |
| `5201` | `light-and-heat` | `premises-costs` | `light-and-heat` | — |
| `5300` | `distribution-and-transport` | `distribution-and-transport` | `distribution-and-transport` | `repairs-and-maintenance` |
| `5301` | `equipment-hire` | `equipment-hire` | `equipment-hire` | — |
| `5400` | `repairs-and-maintenance` | `repairs-and-maintenance` | `repairs-and-maintenance` | `road-tax-and-insurance` |
| `5401` | `consumable-materials` | `consumable-materials` | `consumable-materials` | — |
| `5500` | `advertising` | `advertising` | `advertising` | `employee-costs` |
| `5501` | `telephone-postage-and-stationery` | `general-admin` | `general-admin` | — |
| `5502` | `business-entertainment` | `business-entertainment` | `business-entertainment` | `business-entertainment` |
| `5600` | `travel-and-hotels` | `travel-and-hotels` | `travel-and-hotels` | `premises-costs` |
| `5601` | `motor-expenses` | `motor-expenses` | `motor-expenses` | — |
| `5700` | `insurance` | `insurance` | `insurance` | `general-admin` |
| `5701` | `leasing-charges` | `leasing-charges` | `leasing-charges` | — |
| `5800` | `legal-and-professional` | `legal-and-professional` | `legal-and-professional` | `advertising` |
| `5801` | `charitable-donations` | `other-expenses` | `bad-debts-expense` | — |
| `5802` | `goodwill-written-off` | `goodwill-written-off` | `goodwill-written-off` | — |
| `5803` | `interest-payable` | `interest-payable` | `interest-payable` | — |
| `5900` | `fixed-asset-purchases` | `fixed-asset-purchases` | `fixed-asset-purchases` | `legal-and-professional` |
| `6000` | — | — | — | `interest-payable` |
| `6100` | — | — | — | `bank-charges` |
| `6200` | — | — | — | `other-expenses` |
| `7000` | — | — | — | `fixed-asset-purchases` |
| `9999` | `suspense-account` | — | — | — |

The accounts for income from property:

| Old number | Self Employed, Basic Sole Trader and Taxi Driver |
| --- | --- |
| `4100` | `uk-property-total-rent` |
| `4101` | `uk-property-premiums-for-the-grant-of-a-lease` |
| `4102` | `uk-property-reverse-premiums-and-inducements` |
| `4103` | `uk-property-other-income` |
| `4104` | `uk-property-tax-taken-off-rent` |
| `4105` | `uk-property-rent-a-room` |
| `4106` | `uk-property-private-use-adjustment` |
| `4107` | `uk-property-balancing-charge` |
| `4150` | `foreign-property-rents-and-other-receipts` |
| `4151` | `foreign-property-premiums-for-the-grant-of-a-lease` |
| `4152` | `foreign-property-other-income` |
| `4153` | `foreign-property-foreign-tax-taken-off-or-paid` |
| `4154` | `foreign-property-uk-tax-taken-off-rent` |
| `6500` | `uk-property-rent-rates-insurance-and-ground-rents` |
| `6501` | `uk-property-repairs-and-maintenance` |
| `6502` | `uk-property-non-residential-finance-costs` |
| `6503` | `uk-property-residential-finance-costs` |
| `6504` | `uk-property-legal-management-and-other-professional-fees` |
| `6505` | `uk-property-costs-of-services` |
| `6506` | `uk-property-travel-expenses` |
| `6507` | `uk-property-other-allowable-expenses` |
| `6508` | `uk-property-expenses-as-one-total` |
| `6510` | `uk-property-replacing-domestic-items` |
| `6511` | `uk-property-plant-and-machinery` |
| `6512` | `uk-property-zero-emission-cars` |
| `6550` | `foreign-property-rent-rates-insurance-and-ground-rents` |
| `6551` | `foreign-property-repairs-and-maintenance` |
| `6552` | `foreign-property-non-residential-finance-costs` |
| `6553` | `foreign-property-residential-finance-costs` |
| `6554` | `foreign-property-legal-management-and-other-professional-fees` |
| `6555` | `foreign-property-costs-of-services` |
| `6556` | `foreign-property-travel-expenses` |
| `6557` | `foreign-property-other-allowable-expenses` |
| `6558` | `foreign-property-expenses-as-one-total` |
| `6560` | `foreign-property-replacing-domestic-items` |

<!-- end of account codes -->

---

## 10. Starting a Book

A new business starts from an empty book: `diya-gl new-book` on the command line, the
MCP server's `new_book` tool, or the New book form on the DIYA-GL pages. The command and
the tool build the same `book.toml`, and the form builds it without the `tax` tables:

- `documentInfo`: the twelve months to the year end given, from the day after the same
  date a year earlier.
- `entityInformation`: the business name, the product, `diya-gl:vatRegistered` (Self
  Employed and Company only; a Basic Sole Trader or Taxi Driver book is never VAT
  registered) and, for the three sole trader products, the cash basis.
- `accounts`: the product's starting chart. Every profit and loss row the sales and
  purchase journals feed has an account, and Self Employed and Company also carry the
  bank books their packages have.
- `tax`: that year's rates from the tax data the year end falls in. A year whose rates
  are not carried yet is refused by name.

`lines.jsonl` is empty, and every book check passes.

```
diya-gl new-book --product se --name "Lark Lane" --year-end 2027-04-05 --output-dir lark-lane
```

---

## 11. Rolling a Book Forward

`diya-gl roll-forward` and the MCP server's `roll_forward` tool start the next year of a
book. They read the closing position from the lines through the engine, because the
report alone nets figures the next year needs apart: tax and social security across VAT,
PAYE and CIS, cost and depreciation across the assets of a class, and the bank accounts
with their transfers.

- `documentInfo`: the year end moves on a year (28 February where the year ended on
  29 February), and the period starts the day after the old year end.
- `tax`: the new year's rates. Associated companies, the disallowable shares, Structures
  and Buildings Allowance claims and the basis period record carry over, the transition
  profit brought forward taking what the old year carried forward. Allowances and
  adjustments stated by hand for the old year do not.
- `debtors` and `creditors`: the closing listings become the opening ones.
- `dividends`: cleared. A dividend declared and not paid opens as a creditor.
- `stock`: `openingValue` takes the closing value, after any write-down to the selling price; `closingSellingPrice` is not carried.
- `fixedAssets`: each asset still held carries its cost, accumulated depreciation and tax
  written-down value. An asset bought in the year joins the register; one disposed of
  leaves it.
- `intangibleAssets`: each asset still held carries its cost, with the year's amortisation
  added to its accumulated amortisation; one disposed of leaves the register.
- `diya-gl:priorYear`: a Company's year rolled from becomes the previous year: its period,
  `source` `rolled`, its published profit and loss lines in `profitAndLoss`, and its average
  number of employees (the figure filed with its accounts when `diya-gl:filings` records it,
  otherwise the people on its payroll averaged month by month). The roll forward's own check
  ties the new year's PubP&L column B to the old year's column F.
- `hpAgreements`: a Company's balance owed opens on `long-term-creditors`, so
  the agreements leave the register; a Self Employed book keeps those still running.
- `leases`: each lease carries. Its liability opens on `finance-lease-liabilities` at the Leases
  sheet's closing figure, the part due within one year folded back in; a leased asset carries in
  `fixedAssets` with its `leaseID` and no tax written-down value.
- `openingBalances`: restated from the new opening entries.

`lines.jsonl` holds only the opening entries, dated the first day of the new year:

| Product | Opening lines |
|---------|---------------|
| CompanyAccounts | The opening journal (`documentReference` `OB-001`): fixed asset cost and depreciation per class, intangible asset cost and amortisation, stock, debtors, each bank account, every creditor and tax owed, share capital and reserves, with retained earnings as the balancing figure. Plus a `BC` bank line per bank account. An unmatched transfer between two bank accounts opens on the account that missed its leg. |
| SelfEmployed | A `BC` bank line per bank account. |
| BasicSoleTrader | None: the opening debtors, creditors and stock are on `openingBalances` and `stock`. |
| TaxiDriver | None. |

The result carries `rollChecks`, each opening figure the new year prints against the closing
figure the old year printed for the same balance: for a Company every
`section/opening-balance-sheet/*` figure against the published balance sheet, for Self
Employed the bank sheets, stock and fixed asset schedule, for Basic Sole Trader the
debtors, creditors and stock, and for Basic Sole Trader and Taxi Driver the register's tax
written-down value against the pool the year carried forward.

```
diya-gl roll-forward --data my-book --output-dir next-year
```

---

## 12. Starting a Company Book from the Companies House Register

`buildBookFromRegister` and the MCP server's `new_book_from_register` tool build the book of
a company's next accounting period from the data Companies House holds. The caller supplies
the data as plain objects. The function reads no file except through its resource loader and
calls no network.

```js
import { buildBookFromRegister, RegisterBookError } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-register-book.js";

const { book, lines, differences } = await buildBookFromRegister(
  { profile, officers, capital, shareholdings, capitalDate, lastAccounts, periodEnd },
  { resources },
);
```

| Input | Content |
|-------|---------|
| `profile` | Required. `companyNumber`, `companyName`, `dateOfCreation`, `registeredOffice` (`addressLine1` to `addressLine3`, `cityOrTown`, `postalCode`), `accountsNextPeriodStart`, `accountsNextPeriodEnd`, `accountsLastPeriodEnd` |
| `officers` | Each officer's `name`, `officerRole`, `appointedOn`, `resignedOn` |
| `capital` | The statement of capital: `shareCurrency`, `totalAggregateNominalValue`, `shares[]` of `shareClass`, `numShares`, `aggregateNominalValue` |
| `shareholdings` | Each holding: `shareClass`, `numberHeld`, `shareholders[]` of `forename` and `surname`, or `amalgamatedName` |
| `capitalDate` | The date the shareholdings are stated as at, `YYYY-MM-DD` |
| `lastAccounts` | The result of `mapIxbrlAccounts` for the last filed iXBRL set |
| `periodEnd` | The year end chosen, on or after `accountsNextPeriodEnd` |
| `resources` | Optional resource loader for the rate data; defaults to reading `app/` |

The period starts on `accountsNextPeriodStart`, else the day after `accountsLastPeriodEnd`,
else `dateOfCreation`. It ends on `periodEnd`, else `accountsNextPeriodEnd`.

- With `lastAccounts` and an end equal to `accountsNextPeriodEnd`, the book is the roll
  forward of the filed set, and `lines` holds its opening entries. The opening balance sheet
  equals the filed closing one, with called up share capital on `share-capital`.
- In every other case the book is an empty book for the period and `lines` is `[]`.

`mapIxbrlAccounts` reads a Format 1 profit and loss account (`profitAndLoss.currentYear` and
`priorYear`) as `turnover`, `costOfSales`, `grossProfit`, `distributionCosts`,
`administrativeExpenses`, `otherOperatingIncomeFormat1`, `operatingProfit`,
`interestReceivable`, `interestPayable`, `profitBeforeTax`, `tax` and `profit`. It refuses a
file whose operating profit is not gross profit less distribution costs and administrative
expenses plus other operating income. A summary book posts distribution costs to
`telephone-postage-and-stationery` with the administrative expenses, and other operating income to
`other-income`. `averageEmployees` and
`priorAverageEmployees` are the average number of employees the file states for its own period
and for the prior period, each `null` when the file does not state it.

The company name goes to `organizationIdentifier`, the number to `diya-gl:companyNumber` and
the registered office to `organizationAddressLine`, `organizationTown` and
`organizationPostcode`. Each current director and secretary goes to `directors[]`, at most
seven, with the name written "Forenames SURNAME" for a person. `diya-gl:companiesHouseName` is
the first director's name. Each holding goes to `members[]`, at most seventeen, numbered `M1`
onward, with one nominal value for the book. The book takes no date of birth, nationality,
occupation, country of residence or address of a person.

`differences` is an array of `{ code, text }`, each text one plain sentence:

| Code | When |
|------|------|
| `filed-accounts` | The book and the filed set part: one for each place |
| `period` | The period is not twelve whole months, so the book file is available and the spreadsheet package is not |
| `no-figures` | The register holds a last set and no figures from it were given |
| `first-period` | The company has filed no accounts |
| `periods-between` | `periodEnd` is after `accountsNextPeriodEnd`, so the periods between are not on the register |
| `capital` | The filed called up share capital and the statement of capital differ by more than 50p |
| `capital-currency` | The statement of capital is not in GBP |
| `no-members` | No shareholdings were given, or no statement of capital to price them |
| `shareholders-date` | The date the members are stated as at |
| `share-classes` | The company has more than one share class |
| `holding-left-out` | A holding the book does not carry, with its class, holder and number of shares |
| `shareholdings-total` | The holdings of a class do not add up to its number of shares |
| `officers-left-out` | An officer of a role the book does not hold, or past the seventh |

The function throws `RegisterBookError` with a `field`: `profile`, `period`, `periodEnd`,
`lastAccounts` or `taxYear`. `isTwelveWholeMonths(start, end)` tells a consumer whether the
spreadsheet package can be written for the period.

The tool takes the same data as JSON, replaces the session's loaded book with the result, and
answers the book, the lines, `differences`, the report and the book checks.

---

## 13. The Trial Balance of a Company Book

The Trial balance view on the Company bookkeeping page and the MCP server's `trial_balance` tool
read the same trial balance, built from the lines. Each line posts to its accounts by the
posting rules, and the registers add their year-end postings: fixed assets, stock, hire
purchase, dividends and the corporation tax charge. Every account's balance sits in the
debit or the credit column, and the two column totals are equal. The tool reads a
Company DIYA-GL book only.

An in-year journal line posts its own debit or credit to its own account, in the month of its
`postingDate`, on the trial balance row that account already feeds. The accounts
`prepayments-and-accrued-income` and `accruals-and-deferred-income` are the ones a prepayment and an
accrual post to; the published balance sheet shows them at PubBalSht E14 and F32. A
package carries the lines on the Journals sheet of `Financialaccounts.xlsx`, one row a line from
row 19, with a short code for the account in column C: `PA` is `prepayments-and-accrued-income`, `AC`
is `accruals-and-deferred-income`, `LP` is `legal-and-professional` and `INT` is `interest-payable`.
Each code has a column of its own, from column L, and rows 3 to 14 of it hold the total of each
month, which the `TrialBalance` sheet takes by the code in its column A. A row with no code, or with
one that is not in the list, reaches no column. `Journals!J16` adds the debits and the credits of
those rows together, and is 0 when there are none. Reading a package takes a short code, or the
account number that an older package holds, in column C and refuses any other text. The Company manual
lists every code with its name.

A register gives some accounts their figure: the fixed asset accounts,
`fixed-asset-purchases` and `fixed-asset-sales` from the asset schedule, `stock` from the stock
count, the bank accounts from their own statements, `corporation-tax-liability` from the
computation, and `share-capital` and `share-capital-not-paid` from the share register. A journal entry with a line on
one of them is listed under `apart`, every line of it, and `addJournalEntry` refuses to write
one; the warning `book-journal-account-takes-journals` names each such line. The warning
`book-journal-reverse-date` names an entry whose lines carry different `diya-gl:reverseOn`
dates, or a date on or before the entry's own.

An entry marked with `diya-gl:reverseOn` reverses on that day with no second entry by hand. When
the day falls inside the book's period, `addJournalEntry` writes the reversal with the entry:
the mirror of each leg through `reverseEntry`, dated that day, naming its leg in
`diya-gl:reversesEntry`. When it falls after the period end, the roll forward writes the
reversal into the next year's lines, naming the prior year's entry, and carries the balances of
`prepayments-and-accrued-income` and `accruals-and-deferred-income` in the opening journal and in `openingBalances` (`prepaymentsAccruedIncome`,
`accrualsDeferredIncome`); the opening balance nets against the reversal, so the next year's
invoice lands in full. The warning `book-journal-reversal-written` names each line marked to
reverse inside the period that no line reverses, and the roll forward's own check ties the
opening balances of the two accounts to the closing ones.

A Company book states its accounts framework in `entityInformation` as
`diya-gl:accountsFramework`: `frs105` (the default when absent) or `frs102-section-1a`. Under
FRS 102 Section 1A the engine provides deferred tax (FRS 102 29.6): the timing difference is the
asset schedule's net book value carried forward less its pool carried forward (CorporationTax
K41), at the year's average rate (K42, the corporation tax over the taxable profit, or the small
profits rate when there is no taxable profit; 29.12, 29.13); the provision (K43) is never below
nil (29.7). It sits on `deferred-tax` (trial balance row 45, inside provisions for
liabilities at PubBalSht F27 and PubNotes note 6), and the charge, the provision less the opening
balance, on the deferred tax charge (row 50, inside tax on profit at PubP&L F50). Under FRS 105
nothing is recognised (24.7). A book states the opening provision in `openingBalances` as
`deferredTax`. The warning `book-ltd-deferred-tax-frs105` names an FRS 105 book that opens with
a deferred tax balance, and `book-ltd-deferred-tax-asset-unrecognised` a timing difference below
nil, which the accounts leave out.

An asset brought forward states the impairment loss recognised in the year as
`fixedAssets[].impairment` (FRS 105 22.5, FRS 102 27.6). The Schedule takes it in column AB: it
comes off the carrying amount first, the year's depreciation is capped at what is left
(I = MIN(E×H, G−AB)), and accumulated depreciation takes both (J = F+I+AB); the trial balance's
depreciation charge (row 87) and the class's accumulated depreciation (rows 11 to 15) carry it, and
the published fixed asset note's charge for the year includes it. The roll forward carries it in
the accumulated depreciation. A doubtful debts provision is a journal from
`bad-debts-written-off` to `doubtful-debts-provision`, which nets against trade debtors on trial balance row 20; a book states its
opening as `openingBalances.doubtfulDebtsProvision`. The warnings
`book-ltd-impairment-within-carrying-amount` and `book-ltd-doubtful-debts-within-debtors` name an
impairment beyond the carrying amount and a provision beyond the debtors.

A Company book lists its goodwill and other intangible assets in `intangibleAssets`, one entry
each with `assetID`, `description`, `kind` (`goodwill` or `other`), `cost`,
`accumulatedAmortisation` brought forward, `acquiredDate`, `usefulLifeYears`, `disposedDate` and
`disposalProceeds`. The Fixedassets.xlsx Intangibles sheet takes ten. Each is amortised on a
straight line over its useful life from the month it is acquired, ten years when `usefulLifeYears`
is absent (FRS 105 13.15, FRS 102 18.20), and never below nil. The cost sits on
`intangible-assets` (trial balance row 4), the accumulated amortisation on row 5, and the charge on
row 85 with `goodwill-written-off`, inside administrative expenses ("Amortisation of intangible assets
and goodwill", PubP&L line 41). The balance sheet shows the net book value on PubBalSht line 8
inside fixed assets, and PubNotes note 5 the cost and amortisation movements. A purchase line on
`goodwill-written-off` that names a register entry with `diya-gl:assetID` is its cost: the year's additions leave
row 85 and reach row 4. A disposal takes the cost and amortisation out; the proceeds are a sale on
`fixed-asset-sales`, and the loss on disposal reaches row 86. A book states the opening cost and amortisation in
`openingBalances` as `intangibleAssetCost` and `intangibleAssetAmortisation` (OpenAccounts L13
and R13), which the opening journal carries as a debit and a credit on
`intangible-assets`. The warnings
`book-ltd-goodwill-expensed` and `book-ltd-intangible-register-matches` name a
`goodwill-written-off` purchase that names no register entry, and a register addition that its
purchases do not pay for to the penny.

The Corporation Tax computation adds back only goodwill's amortisation (CorporationTax I7, row 85
less Intangibles T15). An entry of `kind` `other`, such as a trademark, software or a licence the
company bought, is relieved as its amortisation is debited in the accounts (CTA 2009 Part 8,
sections 726 to 732), so Intangibles column T carries its charge out of the add-back. Mark
customer-related intangibles acquired with a business as `goodwill`, which Part 8 treats with it;
an entry with no `kind` is taken as goodwill. The warning `book-ltd-goodwill-relief-may-apply`
names goodwill acquired on or after 1 April 2019, which may get relief at 6.5% a year with
qualifying intellectual property (sections 879I onwards); the package does not claim it.

A Company book states the previous year in `diya-gl:priorYear`: `periodStart`, `periodEnd`,
`source` (`rolled`, `filed` or `entered`), `averageEmployees`, and `profitAndLoss`, one key
per line of the previous year's block on OpenAccounts (rows 43 to 84): `salesTurnover`,
`investmentGrants`, `openingStock`, `purchases`, `subcontractors`, the administrative expense
lines from `wagesAndSalaries` to `depreciation`, `otherIncome`, `corporationTax` and
`dividends`. The published profit and loss account prints them in column B beside the year's own
(Companies Act 2006 Schedule 1 paragraph 7, FRS 105 3.7, FRS 102 1A.10). The block's closing stock
is the year's opening stock. `accountsFacts` returns the previous year's lines of both standards
as `priorYear`, and `averageEmployees(book, lines)` gives the year's own average. The warning
`book-ltd-prior-year-period` names a previous year that does not end the day before the book's
period starts.

A Company book's closing stock stands at the lower of cost and estimated selling price less costs
to complete and sell (Schedule 1 paragraphs 23 and 24, FRS 105 10.3, FRS 102 13.4). The book states
the price as `stock.closingSellingPrice`; when it is below the closing value, the Stock sheet writes
the stock down to it (Z32, entered in AB32), the write-down joins the year-end stock adjustment
(Z30) and reaches cost of sales, and the balance sheet shows the written-down figure (PubBalSht E10,
"Stock"). The warning `book-stock-selling-price-without-count` names a price stated with no closing
count or value to test.

Holiday pay earned and not yet taken at the year end is an accrual (FRS 105 23.5, FRS 102 28.6):
a journal debiting `casual-wages` or `directors-wages` and crediting
`accruals-and-deferred-income`, with `diya-gl:reverseOn` the first day of the next year. The figure is the
additional pay expected for the unused entitlement, which the director states; the book holds no
entitlement or day rate to work it out from. The warning `book-ltd-holiday-accrual-reverses`
names such an entry that names no reversal day.

A micro-entity's accounts show prepayments and accrued income after the current assets and
accruals and deferred income after the creditors due after more than one year, each as a line
of its own (FRS 105, Format 1 items D and J). A small company's accounts show prepayments
inside debtors and accruals inside the creditors due within one year (Schedule 1, Section B
notes (6) and (7)).

Provisions for liabilities are made by a journal that debits the expense the provision is for and
credits `provisions-for-liabilities`, and released by one that reverses it; trial balance row 38 carries
them and the published balance sheet shows them at PubBalSht F27, after total assets less
current liabilities and before the creditors due after more than one year. Called up share
capital not paid (`share-capital-not-paid`) is the members' `amountUnpaid` added up: trial balance row 36 reads the
register's total (RegisterofMembers H1) and the published balance sheet shows it at F5, first
(Format 1 item A); the cash a share issue brings falls by any increase in it. A book states the
two opening figures in `openingBalances` as `provisionsForLiabilities` and
`shareCapitalNotPaid`. The warning `book-ltd-provision-debit-balance` names a
`provisions-for-liabilities` that closes in debit, and `book-ltd-share-capital-not-paid` a register whose unpaid amounts exceed the called up
value of the shares.

| Argument | Content |
|----------|---------|
| `period` | Optional. `year` (the default), `month`, `vatQuarter`, or `custom` with `from` and `to` |
| `month` | `YYYY-MM` of the month, or of the VAT quarter's last month. Needed for `month` and `vatQuarter` |
| `from` | `YYYY-MM-DD`, the first day of a custom range, inclusive |
| `to` | `YYYY-MM-DD`, the last day of a custom range, inclusive |
| `account` | Optional. An account's long code, such as `trade-debtors`, to add `accountLines` |
| `book`, `lines` | Optional. A book and its lines, in place of the session's loaded book |

A month shows its own movement. The year-end postings fall in the year, and in the month
and the quarter that hold the year end. A VAT quarter can be one of any of the three
staggers that touch the year.

| Answer | Content |
|--------|---------|
| `period`, `id`, `label`, `from`, `to` | The period read: its kind, the `YYYY-MM` that names a month or quarter, its printed name and its first and last day |
| `accounts` | One row per account with a balance: `account`, `name`, `debit`, `credit`, in pounds |
| `totals` | `debit` and `credit`, the column totals |
| `apart` | The lines that post to nothing, each with `entryNumber`, `sourceJournalID`, `postingDate` and `reason`: an in-year journal entry with a line on an account a register owns, a line that straddles a VAT period, or a bank account's opening balance line |
| `accountLines` | With `account` only: `account`, `name`, `rows` (each line and register posting behind the balance, in date order: `source`, `entryNumber`, `journal`, `postingDate`, `description`, `debit`, `credit`) and their `totals` |

The view takes the same periods from a picker and shows an account's lines on demand.

## 14. Filings and the Period Lock

`diya-gl:filings` records each return or set of accounts filed from the book. A filing locks the
lines it was made from: a VAT filing locks the sales and purchases lines its return reads (those
dated in a month of its period, and a line dated outside the year whose `diya-gl:vatPeriodEnd`
falls in the period); an accounts filing locks every line dated in its period. An edit refuses to
change or remove a locked line, or to add a line in a locked period. The correction is a
reversal dated in a period still open, then the replacement entry in that period.

Accounts and a Company Tax Return can be filed again for the same period. The revised accounts
or the amended return names the filing it revises in `revises`, by its filed date and reference;
the register keeps both filings, and the current filing of the period, which the lock and the
checks read, is the latest. A revision that names no current filing of the same kind and period
is refused. An accounts filing keeps the filed figures as `figures`: the lines of the regime filed,
FRS 105 or FRS 102 Section 1A, by line name, as `accountsFacts` gives them.

A Company book corrects accounts already filed in one of two ways (FRS 102 10.21, FRS 105 8.16):

- **Revised accounts.** A correcting journal line dated in the filed period names that accounts
  filing in `diya-gl:revisesFiling`, by its filed date and reference. The filing it names does not
  lock it, so the period is open for revision; the correction reaches the figures the revised
  accounts file. Recording the revision locks the period again, the corrections with it. A line
  that names a filing the book does not hold, one already revised, or a filing whose period its
  date falls outside, is refused. The warning `book-revision-left-open` names each accounts filing
  that correcting lines name while no revision is recorded against it.
- **A prior period adjustment.** A journal entry dated the book's first day, every line marked
  `diya-gl:priorPeriodAdjustment` and posting to a balance sheet account (an earlier period's
  profit through the profit and loss reserve, `retained-earnings`). The engine adds it to the trial balance's
  opening column, which holds the comparatives, so the comparatives and the closing balances are
  restated and the year's profit is not. The earlier period's filing keeps its lock.

Two warnings read the filed VAT returns. `book-vat-filed-return-changed` re-derives each filed
return and names each box the book no longer gives. `book-vat-control-differs-from-filed` ties the
VAT control account (`vat-liability`) at the end of the latest filed period to the opening balance, plus box 5
of each filed return, less the payments to HMRC coded RV, within a penny per return; it runs when
the filed returns cover every quarter from the book's first day.

### 14.1 A filing from a link

The books page reads a filing from its URL fragment, `#filing=<base64url of UTF-8 JSON>`:
`{ kind, period: { periodStart, periodEnd }, filedDate, reference, figures }`, where a VAT filing's
`figures` are `box1` to `box9`. The page shows the filing and, for a VAT return, each box that
differs from the return the book derives for the period, and records it only when the customer
accepts. A filing made elsewhere is recorded from the page's form.

## 15. Validation of a Book Marked diya-gl/3 or Later

A book marked `diya-gl/3`, `diya-gl/4` or `diya-gl/5` meets two rules a v2 book is not held to:

1. **Balance** (CompanyAccounts): the journal lines that share a `documentReference` are one entry,
   and its debits equal its credits to the penny. The message names the entry and its lines.
2. **Currency**: `documentInfo.defaultCurrency`, and each line's `amountCurrency` where it is set,
   is `GBP`. The message names the line.

A book saved as v2 is checked against the v2 schema alone, so it opens as it did. A book the
engine wrote meets both rules; a book edited by hand can fail them. A reversal of a journal line
reverses every line of its entry, so the entry stays balanced.

## 16. Lines That Are Not Posted

A line whose `postingStatus` is `proposed` or `cancelled` stays in the book and reaches no
figure: the report, the VAT return and the trial balance all read the book as if the line were
not there. The trial balance lists it under `apart` as "A proposed line" or "A cancelled line".
A line with no `postingStatus`, or marked `posted`, is totalled. The book check
`book-posting-status-counted` names each line left out.

A `provisional` line (from `diya-gl/4` on) is a bank line the book expects after the last
statement: a recurring payment, a Stripe or PayPal payout, or a tax payment on its due day. Like a
proposed line it reaches no figure. It carries `diya-gl:provisional`, what it was made from:

```jsonl
{"entryNumber":"TXN-0920","sourceJournalID":"bank","postingDate":"2026-02-01","accountMainID":"current-account","debitCreditCode":"C","amount":1200,"documentType":"other","documentReference":"PRV-2026-02-01-1","detailComment":"WorkSpace Ltd","taxCode":"OS","taxRate":0,"postingStatus":"provisional","diya-gl:bankCode":"CR","diya-gl:bankAccountID":"current-account","diya-gl:provisional":{"kind":"recurring","basis":"WorkSpace Ltd is paid £1,200.00 on the 1st of each month: the last on 2026-01-01.","fromEntries":["TXN-0520","TXN-0580"]}}
```

`kind` is `recurring`, `payout` or `tax`; `basis` says why in one sentence; `fromEntries` names the
lines the pattern was read from. A book marked `diya-gl/4` or later refuses a provisional line on any journal but
`bank`, one without the record, and the record on a line that is not provisional.

## 17. Bank Statement Balances

`diya-gl:statementBalances` records, for each bank account the chart declares under
`accounts.bank`, the balances the bank's own statements show: one `{ date, balance }` per
statement day. The edit `setStatementBalance` records one, replacing any balance already recorded
for that account and day. In a Company book the warning `book-bank-statement-differs` compares
each with the account's balance at the end of that day in the trial balance the lines build, and
names the account, the day and both balances when they differ by a penny or more.

## 18. Lines in Another Currency

A line's `amount` is always in pounds. A line for a transaction in another currency also states,
in the XBRL GL multi-currency names, `amountOriginalAmount` and `amountOriginalCurrency` (the
amount and its ISO 4217 code), `amountOriginalExchangeRate` (pounds per unit of that currency) and
`amountOriginalExchangeRateDate`, and should state `amountOriginalExchangeRateSource`. A
book marked `diya-gl/3` or later refuses a line that states some of the first four and not the rest, and a line
whose `amountCurrency` is not `GBP`. The book check `book-original-amount-translates` warns when
`amount` is not the original amount times the rate, rounded to the penny, and
`book-exchange-rate-has-source` warns when a rate names no source. The workbooks and the
diya-gl.co.uk forms read `amount` alone, so a package written from such a book is in pounds.

A Company book's exchange differences are pounds journals to `exchange-differences`,
exchange gains and losses, against `trade-debtors` or `trade-creditors`. A bank line coded `DR` or `CR`
settles a foreign sale or purchase when it carries the same `documentReference` and states its own
original amount in the same currency. The settlement realises the difference between the pounds
banked and the pounds that share of the invoice was recorded at, on the day it is banked. What is
still open at the year end retranslates at the closing rate, on the last day of the period (FRS 102
30.9(a) and 30.10; FRS 105 25.5(a) and 25.6). `exchangeDifferenceEntries(book, lines, { closingRates })`
works out the entries, each named `FX-` and numbered, for `addJournalEntry` to post.
`exchange-differences` reaches trial balance row 63, and the management profit and loss shows it with bank charges.

## 19. Bank Matches and Match Rules

A bank line records what its money settles in `diya-gl:settlesEntry` (from `diya-gl/4` on):

```jsonl
{"entryNumber":"TXN-0064","sourceJournalID":"bank","postingDate":"2025-04-25","accountMainID":"current-account","debitCreditCode":"D","amount":2400,"detailComment":"TechStart Ltd","diya-gl:bankCode":"DR","diya-gl:bankAccountID":"current-account","diya-gl:settlesEntry":{"state":"confirmed","entries":[{"entryNumber":"TXN-0053","amount":2400}]}}
```

- `state` is `suggested` until the person agrees the match, then `confirmed`. Only a confirmed
  match settles anything.
- `entries` names each thing settled and the part of the bank line's amount that settles it. An
  entry names a line by its `entryNumber`, or a filed VAT return by its period end in `vatReturn`
  (`{"vatReturn":"2025-06-30","amount":13808.17}`). The amounts add up to the bank line's amount,
  so one payment can settle two invoices, or part of one.
- `reasons` holds why a match was suggested, one plain sentence each.

What a bank line can settle, and which way its money goes:

| Settled | Money in (`D`) | Money out (`C`) | What it owes |
| --- | --- | --- | --- |
| sales line | an invoice | a credit note (the refund to the customer) | its amount |
| purchase line | a credit note (the supplier's refund) | an invoice | its amount |
| payroll line | | its PAYE to HMRC | `incomeTax`, `employeeNI`, `employerNI`, `class1ANI`, `studentLoan` and `postgraduateLoan` |
| journal line on `vat-liability`, `corporation-tax-liability`, `paye-and-ni-liability` or `cis-liability` | a debit: tax HMRC repays | a credit: tax owed to HMRC | its amount |
| filed VAT return (`diya-gl:filings`, section 14) | box 5 below zero: a repayment | box 5 above zero | box 5, without its sign |

A book marked `diya-gl/4` or later refuses a match whose entries name nothing a bank line settles, go the wrong way
for what they settle, do not add up to the bank line, or settle anything by confirmed matches beyond
what it owes. Only a bank line carries the field. A match moves no figure in the accounts, so a bank
line in a filed period can carry one.

`suggestMatches(book, lines, entryNumber)` in `diya-gl-match.js` ranks what a bank line can settle,
best first. A suggestion is one open thing whose amount left to pay is the bank line's amount, two
with the same name whose amounts left add up to it, or the payslips of one payroll day whose PAYE
adds up to it. Tax carries the name HMRC. Each comes with a score and its reasons: the same amount,
the name or the invoice reference on the bank line, and how many days after the sale, purchase,
payslip or VAT period end the money moved. The candidates are those the money goes the right way
for, dated from 400 days before the bank line to 31 days after it. `openEntries(lines, { book })`
gives everything a bank line can settle with what confirmed matches have left open, and
`unmatchedBankLines(lines)` the bank lines with no match.

The edits are `setMatch` (store a suggested or confirmed match), `confirmMatch` (agree a suggested
one), and `clearMatch` (take it away).

`diya-gl:matchRules` holds the person's saved rules:

```toml
[["diya-gl:matchRules"]]
ruleID = "R-1"
contains = "SHELL"
direction = "out"
costKind = "Travel and fuel"
accountMainID = "motor-expenses"
```

A bank line whose `detailComment`, `lineItemComment` or `documentReference` contains the rule's
text, without regard to case, and whose money goes the rule's `direction` (`in` or `out`; absent,
either), meets the rule. `suggestMatches` returns the rules a line meets beside its suggestions,
each with a reason. `costKind` is one of the cost kinds of section 26. `accountMainID` has to name
an account the chart declares, and each `ruleID` is unique. The edits `setMatchRule` (save or
replace by `ruleID`) and `removeMatchRule` change the table. A rolled book carries its rules into
the next year.

### 19.1 Matching a Whole Book, and Labels

`matchLines(book, lines, { entryNumbers, store })` in `diya-gl-matching.js` works over every line at
once and gives three lists, each item with a `confidence` from 0 to 1 and its reasons:

- `payments`: each unmatched bank line coded `DR` or `CR` with the sale or purchase it pays, the
  best of `suggestMatches`. One sale or purchase goes to the bank line it fits best.
- `transfers`: money leaving one of the book's bank accounts and the same amount arriving in
  another within 7 days, at least one side read in by an import. A Stripe or PayPal payout to the
  bank is one. `bankCodes` gives each side the code of the account across: `BB`, `BS`, `BC` or `BD`
  for the four bank workbooks, `X` for an account they have no column for.
- `duplicates`: two lines of one journal and account, the same amount and direction, dated at most
  3 days apart, naming the same thing.

With `store`, the payments and transfers at a confidence of 0.7 or more are written into the
lines: a payment as a `suggested` match for the person to confirm, a transfer as the bank codes.
Duplicates are only reported.

`suggestLabels(book, lines, { entryNumbers })` labels each bank line an import proposed that has
no match and still carries `DR` or `CR`: the bank code, the name (`detailComment`), and where it
can tell, the `accountMainID` and the `costKind`. A saved rule the line meets gives the label at
confidence 1. Otherwise the bank lines the book already holds that share at least half their words
with it vote, and the confidence is how far they agree and how many there are. A line nothing reads
like is listed in `unlabelled`.

`learnRules(book, lines, { save })` turns the book's confirmed payments into rules: where two or more
bank lines paying one supplier share a word no other supplier's payments carry, and what they
settled posts to one account, that word becomes a rule `learned-<word>` with the supplier's name
and account. Its `costKind` is the one a saved rule on that account names, else Something else.
With `save`, the rules go into `diya-gl:matchRules`, so a run on the person's computer and a run on
the server read the same rules. The MCP tools are `match_lines` and `suggest_labels` (with `learn`).

## 20. Who Owes You and What You Owe

A sales or purchase line may carry `diya-gl:dueDate`, the day the invoice is due to be paid. It
falls on or after the line's `postingDate`; a `diya-gl/4` book refuses one before it, and only a
sales or purchase line carries the field. A line with no due date of its own is due the book's
`diya-gl:paymentTerms` days after its `postingDate`: `salesDays` for a sale, `purchasesDays` for a
purchase, 30 days where the book states none (the period the Late Payment of Commercial Debts
(Interest) Act 1998 sets when none is agreed).

```toml
["diya-gl:paymentTerms"]
salesDays = 14
purchasesDays = 30
```

`whoOwesYou(book, lines, { asOf })` and `whatYouOwe(book, lines, { asOf })` in `diya-gl-owed.js`
list the open sales and purchases at a day, the book's period end when `asOf` is absent, soonest
due first. Each item gives the line's `entryNumber`, `postingDate`, due date, name, reference,
`amount`, what is left to pay (`open`, the amount less what confirmed bank matches dated on or
before that day settle, section 19) and the days it is overdue. Each list gives its `open` and `overdue` totals. A Company book
records every sale and purchase as an invoice, so each one counts until it is settled. A sole
trader's book records a sale or purchase as banked, so there only a line carrying a due date counts.

The edits are `setLineDueDate` (set a day, or `null` to go back to the payment terms) and
`setPaymentTerms`.

## 21. How Long to Keep a Book

`retention(book)` in `diya-gl-retention.js` gives the day the law asks the business to keep the
book until, and each record kind behind it with its own day and its source. A record kind applies
by the book's product and settings: a sole trader's or company's sales and purchase records, bank
statements, asset records, private use workings and cash takings; a VAT-registered business's VAT
account and import VAT records; an employer's payroll, minimum wage and auto-enrolment records
(a book with employees, or a payslip book); CIS records when the book is CIS registered; a
company's registers, minutes and dividend records.

| Records | Kept until |
| --- | --- |
| Sole trader's business records | 5 years after the 31 January filing deadline for the tax year the period ends in |
| Company's business records | 6 years after the period end |
| VAT records, minimum wage, auto-enrolment | 6 years after the period end |
| Payroll and CIS records | 3 years after the tax year the period ends in |
| Minutes and resolutions | 10 years after the period end |
| Statutory registers | for as long as the company exists |
| The purchase of an asset claiming capital allowances | while the allowances are claimed, then as the business records, from the end of the period the claim ends in |

A VAT-registered sole trader keeps the business records 6 years when that is later. Each kind
says whether the book holds it (`inBook`: the sales, purchase, VAT, payroll and CIS entries, the
fixed asset register, the dividends and the registers) or it is kept beside the book (the
statements, minutes, workings, till rolls and import certificates themselves). The book's day is
the latest of the kinds it holds. `diya-gl:keepUntil` states a later day and why, for an HMRC enquiry
still open or a grant's conditions; a `diya-gl/4` book refuses one on or before the law's day, and a
rolled book does not carry it, since it concerns the year it was set in.

A book holds an asset's purchase when its `fixedAssets` register has the asset with an
`acquiredDate` in the book's period. The claim on it ends in the period the asset is disposed of
(`disposedDate`), or at the end of the last period before its tax written-down value is nil (its
pool written off) or it leaves the register. `retention(book, { laterBooks })` reads the later
years' books of the same business for this; the asset kind lists each purchase with `claimEnds` and
its own `keepUntil`. An asset that no book shows has stopped claiming is still claimed: its
`claimEnds` and `keepUntil` are `null`, `whileClaimed` names it, and the book has no day to delete
it on yet. A leased asset with no tax written-down value claims no allowances and is left out.

```toml
["diya-gl:keepUntil"]
date = 2034-03-31
reason = "Grant conditions: records kept 8 years after the project ends"
```

`deletionWarning(book, { today, laterBooks })` gives what to tell the person before the book is deleted:
the day and the source when it is early, the assets still claimed, a note to keep a copy of a
company's registers, or `null`. The
`book` tool answers `retention` with the rest of the book's profile. The edit is `setKeepUntil`.

## 22. Projects

A business with a grant-funded project or a research and development claim tags each line that
belongs to it with `diya-gl:projectID`: a sale of the project's output, a purchase for it, a bank
line, a journal, or a pay-run line for the staff time spent on it. The id names an entry on the
book's `projects` register, which a book marked `diya-gl/4` or later requires of any line carrying one. A register
entry gives the project's `projectID` and `name`, and may give its `kind` (`grant`,
`research-and-development` or `other`), its `funder`, the funder's `reference` and its
`startDate` and `endDate`. Each `projectID` is declared once, and a project ends on or after the day
it starts. A rolled book carries the register, since a project can run over more than one year.

```toml
[[projects]]
projectID = "SMART-1"
name = "Route optimiser prototype"
kind = "grant"
funder = "Innovate UK"
reference = "10012345"
startDate = 2025-06-01
endDate = 2026-11-30
```

The edits are `setProject` (add a project, or replace the one with its id), `removeProject`
(refused while a line names it) and `setLineProject` (tag every line of an entry, or untag it with
`null`). The `edit_lines` tool runs all three.
---

## 23. The Directors' Loan Account and Dividends Against Reserves

`directorsLoanStatement(book, lines, taxData)` in `app/lib/directors-loan.js`, and the MCP
server's `directors_loan` tool, give a Company book's `directors-loan-account` as a
statement: the balance brought forward from the opening entries, each posting in date order with
the balance after it, and the part of each posting lent to or repaid by the directors. A balance
is positive when the company owes the directors and negative when the account is overdrawn.

- `s455`: the loans made in the year and still owed at the year end. A repayment clears the oldest
  debt first, so what is still owed is the latest of the year's loans. Each carries tax under CTA
  2010 s455 at the rate for the day it was made: 32.5%, 33.75% from 6 April 2022 and 35.75% from
  6 April 2026 (`charge`). The charge goes on form CT600A. The book's lines dated after the year
  end, up to `repayBy` nine months on, relieve it (s458(1) and (2)): `repaidByRepayBy` is the part
  of the year's loans they repay, oldest debt first, `relief` the tax that takes off, and `tax` what
  is still due on `taxDue`, the day after `repayBy`. A repayment that new loans of £5,000 or more
  follow within 30 days is matched against them (s464ZA(1), which replaced s464C) and relieves
  nothing (`matchedToNewLoans`). `linesHeldTo` is the last day the book's lines reach, up to
  `repayBy`. A repayment after `repayBy` is relieved only nine months after the end of the
  accounting period it falls in (s458(4) and (5)).
- `bedAndBreakfast`: repayments of £5,000 or more followed within 30 days by new loans of £5,000
  or more, which s464ZA(1) matches against the new loans.
- `repaidWhile15000Owed`: repayments of £5,000 or more, up to `repayBy`, made while the directors
  owed £15,000 or more and followed more than 30 days later by new loans of £5,000 or more. Where
  arrangements for the new loans had been made when the repayment was made, s464ZA(3) matches it
  against them with no 30-day limit. The book cannot show arrangements, so these are flagged and
  the s455 relief is not changed.
- `beneficialLoan`: for each director and each tax year the book touches, the largest balance that
  director owed. A line names its director in `detailComment`, as the name stands in `directors[]`;
  in a book with one director every line is theirs, and otherwise the lines naming no director are
  taken together under `director` null. Each statement row carries its `director`. A director's
  loans totalling above £10,000 at any time in the tax year are a beneficial loan (ITEPA 2003 s175
  and s180), reported on form P11D. The benefit is worked for that director from each day's balance
  at the official rate (ITEPA 2003 s181), before any interest they paid, with Class 1A National
  Insurance on it.

`dividendsAgainstReserves(book, lines, taxData)`, and the `dividend_reserves` tool, set each
dividend in the register against the distributable reserves on the day it was declared: its
`declaredDate`, or its `boardMeetingDate` when it states none (CA 2006 s830, worked as interim
accounts would show them under s836 and s838). The reserves are the retained profit brought
forward on `retained-earnings`, plus the profit of the year to that day, less the corporation tax on it, less the
dividends already declared. `capital-reserves` are not counted. On the year end the
registers' year-end postings and the book's own corporation tax charge are counted; before it the
tax is the year's rates on the profit to that day, scaled to a whole year.

The book checks `book-ltd-directors-loan-s455`, `book-ltd-directors-loan-repaid-and-redrawn`,
`book-ltd-directors-loan-repaid-while-15000-owed`,
`book-ltd-directors-loan-beneficial` and `book-ltd-dividend-within-reserves-on-declaration` warn on
each. The `setDividend` edit takes an optional `declaredDate`, on or after the board meeting. It
refuses a book that is not a company's, and a dividend, new or replaced, dated in a period that a
close or an accounts filing locks.

## 24. The Audit History, Period Closes and Approvals

`diya-gl:history` is the last table of `book.toml`, after `tax`. Each change to the book or its
lines adds one event, oldest first:

| Field | Value |
| --- | --- |
| `seq` | 1 for the first event, counting up |
| `at` | when, in UTC to the second, such as `2026-05-01T09:30:00Z` |
| `by` | who made the change |
| `via` | the route: the books page, the MCP server, the command line or the hosted connector |
| `op` | the edit's name, such as `changeLineAmount`, `removeLine` or `closePeriod`; `restore` for an undo |
| `tool` | the MCP tool that made it, when one did |
| `reason` | why; required for `reverseEntry`, `removeLine`, `closePeriod` and `reopenPeriod` |
| `lines[]` | `{ entryNumber, change, index, before, after }`: `change` is `added`, `changed` or `removed`. A changed line carries the fields that changed, before and after; a removed line carries the whole line in `before` and its place among the lines in `index`; an added line carries no copy, since the line is in `lines.jsonl` |
| `book[]` | `{ path, before, after }`: each changed key of `book.toml` as a JSON Pointer, such as `/diya-gl:periodCloses` |
| `restoredVersion` | on an undo, the saved version it put back |
| `undoes` | on an undo from the history (`op` `undoLastChange`), the `seq` of the change it put back |

The history leaves out the provenance stamps a save writes in `documentInfo` and a line's
`enteredBy` and `enteredDate`, which `by` and `at` record. A change that changes nothing writes no
event. `recordChange` and `recordedEdit` in `app/lib/diya-gl-history.js` write the events;
`historyOf(book, { from, to, entryNumber, op })` reads them back.

`removeLine` keeps the record. A posted line with an opposite form is reversed, as `reverseEntry`
reverses it, and stays in the book. A proposed or cancelled line, or one with no opposite form such
as a payroll line, is taken out, and its event keeps the whole line.

`closePeriod(book, lines, { periodStart, periodEnd, closedDate, reason })` adds a close to
`diya-gl:periodCloses`. The period lies inside the book's own and overlaps no other close. Every
line dated in it is then locked as a filing locks its period (section 14): an edit or a new line
there is refused, and a correction is a reversal dated on the first open day. `reopenPeriod` takes
the close away; the history keeps both.

`approveEntry(book, lines, { entryNumber, approver, approvedDate })` marks a line, or every line of
its journal entry, with `diya-gl:approvedBy` and `diya-gl:approvedDate`. A change to a line's
figures (amount, sign, account, date, tax, status or journal) takes the mark off; a change to its
wording keeps it. `diya-gl:controls.approvalThreshold` is the amount at or above which a journal
entry or payment wants one.

`addJournalEntry` takes an optional `workings`, the calculation behind the entry, and
`setEntryWorkings` adds it later. `yearEndAdjustments(book, lines)` lists each adjusting entry, or
one that reverses on a later day, with its date, reason, accounts, amount, workings, reverse date
and approval.

`lastChange(book)` is the change Undo would put back: the newest event that is not an undo from
the history and that no such undo has put back. `undoLastChange(book, lines, { by, via, reason })`
puts that change back from the event alone: a line it added is taken out, a field it changed goes
back to its value before, a line it removed comes back, and a book key goes back to its value
before. It records the undo as an event with `op` `undoLastChange` and `undoes` naming the change.
Each Undo walks back one more change; an undo is not itself undone. It refuses when the history
holds no change to put back, or when a line or book key no longer reads as the change left it. The
MCP `edit_lines` tool runs it as the edit `undoLastChange`, and the `history` tool with `kind`
`last` gives the change it would put back.

A book saved before these fields reads with an empty history and the same figures.

## 25. Partnerships and LLPs

A partnership or an LLP keeps a Self Employed book with `entityInformation`
`diya-gl:businessStructure` set to `partnership` or `llp`. A book without the field is a sole
trader's. The book keeps its partners, or an LLP's members, in `partners[]`:

| Field | Value |
| --- | --- |
| `partnerID`, `name` | required; a `DL` bank line names its partner in `diya-gl:partnerID` |
| `profitShare` | required, 0 to 100: the partner's percentage of the profit left after salaries and interest on capital |
| `salary` | the partner's prior share for the whole period |
| `interestOnCapitalRate` | percent a year on `capitalOpening` |
| `capitalOpening`, `currentOpening` | the opening capital and current accounts; `currentOpening` is negative when the partner owes the business |
| `appointedDate`, `ceasedDate` | the days a partner joined or left inside the period |
| `utr`, `nino`, `addressLine`, `postcode` | the partner's details for the Partnership Statement |
| `designatedMember` | an LLP's designated member |
| `capitalClass` | an LLP member's capital: `debt` (the default) or `equity` |

A `partners` register on a book whose `diya-gl:businessStructure` is absent or `soleTrader` does
not validate, and a line's `diya-gl:partnerID` names a partner on the register.
`setPartners(book, lines, { partners })` replaces the register; it refuses a sole trader's book
a register that drops a partner a line still names, and any register while a period close or an
accounts filing covers a day of the book's period, because the register sets that period's shares.

`new_book` takes `businessStructure` on a Self Employed book only. A partnership book starts on
the cash basis like a sole trader's; an LLP starts on accruals, because an LLP's trade is excluded
from the cash basis (ITTOIA 2005 s25B). Both start with an empty `partners[]`.

The Self Employed results of a partnership or LLP book carry four more sheets, and its report
drops the SA103S, SA103F and Income Tax Calculation sections, because each partner's personal tax
is on their own return:

| Sheet | Keys |
| --- | --- |
| `SA800 Trading` | SA800 boxes `3.1` to `3.115`, from the SA103F figures by `app/data/hmrc/sa800-boxes.json`, keyed by tax year |
| `Partnership Statement` | boxes `1`, `2`, `3`, `11`, `11A`, `12`, `24`, `24A`; each partner's `<partnerID>:6` to `:12`, `:24`, `:24A` |
| `Partners' Accounts` | each partner's opening capital and current, salary, interest, share, profit, introduced, drawings and closing balances |
| `Members' Interests` | an LLP's remuneration charged, loans and debts due to members, other interests, amounts due from members and the total |

The SA800 figures are for the accounting period ending in the tax year (6 April to 5 April):
3.65 is the accounting profit (`Profit & Loss Account` B39) and 3.73 the profit for tax. Box 59's
balancing charge goes in 3.17 whole, because the Schedule gives no split by pool. 3.97 is the CIS
deducted on the sales lines dated in the tax year. The person fills 3.7, 3.8, 3.98, 3.117, the
balance sheet boxes 3.99 to 3.110, and statement boxes 13 and 29.

The profit is divided under ITTOIA 2005 s850. The period splits at each `appointedDate` and the
day after each `ceasedDate`; each part takes the profit by days; the partners present take their
salary for the days and interest on `capitalOpening` at the rate a year, then the rest in their
`profitShare` ratios. Days with no partner on the register take the `profitShare` ratios in
force: those of the partners before them, or after them when the gap opens the period. Each share
is rounded to the penny, the difference going to the first partner present in the period with the
largest `profitShare`. The accounting profit fills the partners'
accounts; 3.73 fills statement boxes 11 and 12, where a partner whose share is a loss while the
total is a profit takes nil and the others' profits go down in proportion (s850A; s850B for a
loss). Box 11A divides 3.82 in the `profitShare` ratios alone. Box 24 divides 3.97 in the ratios of
the box 11 or 12 shares.

A closing current account is the opening plus the partner's share of the accounting profit less
drawings; a closing capital account is the opening plus capital introduced. `rollForward` opens
each continuing partner on those closings and drops a partner whose `ceasedDate` is in the year,
and its checks compare each opening with the year's `Partners' Accounts`.

| Rule | Tier | What it asks |
| --- | --- | --- |
| `book-partnership-drawings-name-partner` | check | every `DL` bank line names a partner |
| `book-partnership-two-partners` | warning | two or more partners on every day of the period |
| `book-partnership-shares-total-100` | warning | the profit shares of the partners present total 100 |
| `book-llp-designated-members` | warning | an LLP has two or more designated members (LLP Act 2000 s8) |
| `book-llp-accrual-basis` | warning | an LLP keeps its books on accruals |
| `book-partner-has-utr` | warning | every partner has a UTR |
| `book-sa800-tax-year-known` | warning | `sa800-boxes.json` carries the tax year the period ends in |

The register rules warn rather than fail because a new partnership book starts with an empty
register.

## 26. Cost Kinds and Receipts

One list of cost kinds serves the pages, the assistant, a match rule (section 19) and a receipt. A dash
marks a cost that the product has no account for:

<!-- cost kinds: written by app/bin/build-diya-gl-spec.js -->

| Cost kind | Basic Sole Trader | Taxi Driver | Self Employed | Company |
| --- | --- | --- | --- | --- |
| Stock and materials | `stock-and-materials`, `direct-costs` | — | `stock-and-materials`, `other-direct-costs` | `stock-and-materials`, `consumable-materials` |
| Tools and equipment | `fixed-asset-purchases` | `fixed-asset-purchases` | `fixed-asset-purchases` | `fixed-asset-purchases` |
| Travel and fuel | `motor-expenses`, `travel-and-hotels` | `fuel` | `motor-expenses`, `travel-and-hotels` | `motor-expenses`, `travel-and-hotels` |
| Phone and internet | `general-admin` | `general-admin` | `general-admin` | `telephone-postage-and-stationery` |
| Premises | `premises-costs` | `premises-costs` | `premises-costs`, `rent-and-rates` | `rent-and-rates` |
| Professional fees | `legal-and-professional` | `legal-and-professional` | `legal-and-professional` | `legal-and-professional` |
| Something else | `other-expenses` | `other-expenses` | `other-expenses` | `telephone-postage-and-stationery` |

<!-- end of cost kinds -->

A kind posts to the first of its accounts that the book's chart declares under purchases.
`costKindAccount(book, costKind)` gives it, or undefined when the chart declares none of them, and
`costKindOfAccount(book, accountMainID)` reads back from an account to its kind. Both are in
`app/lib/diya-gl-cost-kinds.js`.

A purchase read from a receipt photo is a purchase line whose `postingStatus` is `proposed`, so
no total counts it (section 16), carrying `diya-gl:receiptRead`:

```jsonl
{"entryNumber":"RCP-0001","sourceJournalID":"purchases","postingDate":"2025-06-14","accountMainID":"motor-expenses","amount":48.2,"documentReference":"SHELL-7781","detailComment":"Shell","postingStatus":"proposed","diya-gl:receiptRead":{"costKind":"Travel and fuel","confidence":{"postingDate":0.97,"amount":0.91,"detailComment":0.99,"documentReference":0.62,"costKind":0.88},"readBy":"assistant"}}
```

| Field | Value |
| --- | --- |
| `costKind` | required: the cost kind read |
| `confidence` | required: how sure the reader was of each field it filled, 0 to 1, keyed by `postingDate`, `amount`, `taxAmount`, `detailComment`, `documentReference` and `costKind` |
| `readBy` | who or what read the receipt |
| `corrected` | the fields the person corrected when confirming |

`addReceiptLine(book, lines, { line, costKind, confidence, readBy })` adds the line proposed, on
the kind's account unless the line names one. `confirmReceiptLine(book, lines, { entryNumber,
corrections })` posts it, taking corrections to `postingDate`, `amount`, `taxAmount`,
`detailComment`, `documentReference`, `accountMainID` or `costKind`; a corrected kind moves the
line to that kind's account unless the corrections name the account. The confidence stays as it
was read. Both are in `app/lib/diya-gl-edits-receipt.js`, and the MCP `edit_lines` tool runs them.

## 27. Source Documents

A source document, such as an invoice, a receipt photo, a bank statement or a contract, is a
file kept beside the book in `documents/`. Its name is the first twelve characters of the
file's SHA-256, a dash, and its own name with every character outside letters, digits, dot,
dash and underscore made a dash. The line lists it in `diya-gl:documents`:

```jsonl
{"entryNumber":"TXN-0009","sourceJournalID":"purchases","postingDate":"2025-04-01","accountMainID":"general-admin","amount":60,"documentReference":"PUR-600","diya-gl:documents":[{"file":"documents/3f1c9a7e02b4-vodafone-april.pdf","sha256":"3f1c9a7e02b450d858e0985ecc7f60418aaf0cc5ab587f42c2570a884095a9e8","size":48211,"mediaType":"application/pdf","name":"vodafone-april.pdf","kind":"invoice","attachedDate":"2026-05-01"}]}
```

| Field | Value |
| --- | --- |
| `file` | required: where the file is kept beside the book |
| `sha256` | required: the SHA-256 of the file's bytes, in hex |
| `size` | required: the file's size in bytes |
| `mediaType` | required: such as `application/pdf` or `image/jpeg` |
| `name` | required: the file's own name when it was attached |
| `kind` | `invoice`, `receipt`, `statement`, `contract` or `other` |
| `attachedDate` | the day it was attached |

A book folder holds `book.toml`, `lines.jsonl` and `documents/`; a diya-gl zip carries the same
files, and reading one brings its documents with it. `attachDocument(book, lines, { entryNumber,
document })` lists a document on a line and refuses one the line already lists;
`detachDocument(book, lines, { entryNumber, file })` takes it off the list and leaves the file.
Neither moves a figure, so a filed or closed period does not refuse them, and the history
records both. `documentsByEntry(lines, { entryNumber })` lists each line with its documents.
`verifyDocuments(dir, lines)` names each listed file a folder is missing or holds with other
bytes.

The MCP `attach_document` tool takes the document's bytes as base64 and attaches it; the
`documents` tool lists them by entry, with `held` saying whether the session holds the file;
`save_workbook` format `diya-gl-zip` writes the files into the zip. On the command line,
`diya-gl attach <folder> --entry <entryNumber> --file <path> --by <name>` copies the file in and
attaches it, and `diya-gl attach <folder> --list` lists them.

Section 34 brings a folder of documents in and attaches each to its line.

## 28. Reconciliations

A bank account is reconciled against its statement at a day. A book that declares bank accounts
(Self Employed, Company) reconciles each one from its bank journal. A Basic Sole Trader or Taxi
Driver book keeps no bank journal: its account `bank` is the sales and purchases not paid in
cash, starting from the statement balance recorded the day before the period.
`diya-gl:statementBalances` takes `bank` as its key in such a book.

`bankReconciliation(book, lines, { account, date, statementBalance })` gives:

| Field | Value |
| --- | --- |
| `ledgerBalance` | the book's balance of the account at the end of the day |
| `openItems[]` | each line dated on or before the day whose `diya-gl:clearedDate` is absent or later: `entryNumber`, `postingDate`, `detailComment`, `amount` (in positive, out negative) |
| `expectedStatement` | the book's balance less the open items: what the statement should show |
| `statementBalance` | the one given, else the one recorded for that day in `diya-gl:statementBalances`, else null |
| `difference`, `reconciled` | the statement less the expected balance, and whether it is zero |

`markCleared(book, lines, { entryNumbers, clearedDate })` sets `diya-gl:clearedDate` on lines the
statement shows, and `markUncleared` takes it off; neither moves a figure. Both refuse a mark set
or taken off on or before the day of a signed-off reconciliation of the line's account while a
period close covers that day, because it would change the open items the sign-off recorded:
`reopenPeriod`, then sign the month off again.
`signOffBankReconciliation(book, lines, { account, month, signedOffBy, signedOffDate,
statementBalance })` records the reconciliation at the month's last day in
`diya-gl:bankReconciliations` (`account`, `date`, `statementBalance`, `ledgerBalance`,
`openItems`, `signedOffBy`, `signedOffDate`) and closes the month as `closePeriod` does
(section 24). It refuses a difference left unexplained or a day with no statement balance.

A Company book also gives `vatControlAccount(book, lines)`: for each VAT return in the filings
register (or the book's year when there is none) the output and input VAT posted to
`vat-liability`, their
net against the return's box 5, the payments through the bank, and the balance at the period's
end. `controlAccounts(book, lines, { to })` lists trade debtors and creditors, VAT, PAYE, CIS,
net wages, wage deductions, pension contributions and any suspense account the chart declares
(`suspense-account`, or a name with "suspense"), each with its balance and what it should be. The book check
`book-control-accounts-at-zero` warns when net wages, wage deductions or suspense hold a balance
at the year end. The MCP `reconciliation` tool gives all three, by `kind` `bank`, `vat` or
`control`.

## 29. Portable History

A book's saved versions move between an account and a person's computer as one versions file,
which the person downloads from and uploads to the Submit records page. The `diya-gl history`
command turns that file into a git repository or a `.diya-gl-history/` folder and back, with no
sign-in.

The versions file is JSON:

| Field | Value |
| --- | --- |
| `format`, `version` | `"diya-gl-history"`, `1` |
| `versions[]` | oldest first, numbered from 1 |
| `versions[].version` | the version's number |
| `versions[].savedAt` | when it was saved, an ISO 8601 instant |
| `versions[].savedBy` | who saved it |
| `versions[].message` | what changed: by default the reasons of the history events (section 24) the version adds, else their ops, else `Version <n>` |
| `versions[].bookToml`, `versions[].linesJsonl` | the version's two files as canonical text |

Each version's two files must read as a valid book. Each version is saved no earlier than the
one before it, its history counts its events 1, 2, 3 in the order they were made, and it keeps
every event of the version before it unchanged; a file that breaks any of these is refused. In a git repository each version is one
commit of `book.toml` and `lines.jsonl`, its saver as the author, its `savedAt` as the dates and
its message as the commit message. Reading a repository takes every commit that changed the two
files in the book's folder, a person's own commits included. A `.diya-gl-history/` folder sits
beside `book.toml` and `lines.jsonl`, which hold the latest version. It holds `versions.json`
(each version without its files, and the folder they are in) and a folder for each version,
`0001`, `0002` and on, with its two files. When the book beside it differs from the latest version,
it was changed by hand, and reading the folder makes that change one more version. Written and
read back, a book nobody changed gives the same bytes. The functions are in
`app/lib/diya-gl-portable-history.js` and, for the disk and git, in
`app/lib/diya-gl-portable-history-files.js`.

## 30. The Import Log

`diya-gl:importLog` records each bank statement or file read into the book, one entry per import,
in the order they were made:

```toml
[["diya-gl:importLog"]]
importID = "IMP-0001"
importedAt = "2026-04-02T09:15:00.000Z"
bankAccountID = "current-account"
fileName = "lloyds-march.csv"
format = "csv"
preset = "lloyds"
hash = "b5bdb716d3ae5aa694c16654528e9485a5ea5b322f78fb2cc060db7c7c9919c0"
rowCount = 5
newRowCount = 2
alreadyInBookCount = 3
fromDate = 2026-03-28
toDate = 2026-03-31
balanceCheck = "agrees"
openingBalance = 20000.00
closingBalance = 14952.60
openingSource = "runningBalance"
accepted = true
entryNumbers = ["TXN-0920", "TXN-0921"]
```

- `hash` is the SHA-256 digest of the file's bytes, as 64 lower-case hex digits. A file read from
  its text is hashed as that text's UTF-8 bytes.
- `format` is `csv`, `xlsx`, `ofx`, `qif`, `camt053`, `mt940`, `pdf` or `image`, or a source of
  section 30.1 (`stripe`, `paypal`, `mailbox`). An Excel statement's sheet is read by
  `xlsxStatementRows` (the first sheet, or the one named; a date cell holding a number is an Excel
  serial day) and then as a CSV export is, by the bank presets or the usual header words.
- `rowCount` is the statement's rows; `newRowCount` those the book did not hold, and
  `alreadyInBookCount` those it held from an overlapping statement.
- `fromDate` and `toDate` are the statement's first and last days.
- `balanceCheck` is `agrees`, `differs` or `unknown` (an opening or closing balance missing), with
  the balances the check used, the `difference` when it differs, and where the opening balance
  came from (`statement`, `runningBalance` for the first row's running balance less its amount,
  `given`, or the book's recorded statement balance of a day).
- `accepted` is true when the check agreed and the new rows were added; `entryNumbers` names them.
- `repeatOf` names an earlier import of a file with the same digest on the same bank account.

A `diya-gl/4` book refuses two entries with one `importID`, an entry other than a mailbox pull
that names no bank account, an entry on a bank account `accounts.bank` does not declare, and an
entry marked `accepted` whose balance check did not agree.

### 30.1 Source connectors

A source connector reads records from a service the person authorises and keeps the credentials
for, and logs each pull as an import. `format` names the source:

| `format` | Reads | Onto |
| --- | --- | --- |
| `stripe` | the Stripe balance's transactions, each fee as a row of its own | the bank account the book keeps for the Stripe balance |
| `paypal` | the PayPal balance's transactions, each fee as a row of its own | the bank account the book keeps for the PayPal balance |
| `mailbox` | supplier bills with their attachments, from the person's mailbox | no bank account; the bills are kept as files and add no line |

A Stripe or PayPal pull is a statement: the overlap check leaves out the rows the book holds, and
the closing balance the service states is checked against the opening balance and the rows. Only
GBP records are read. The records a pull read are kept beside the book under
`sources/<format>/<importID>/` (`records.json`, or `bills.json` and each bill's attachments), and
`fileName` names the records file there.

No tool takes a credential as input. On the person's computer the connector reads it from the
environment (`STRIPE_API_KEY`; `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` and `PAYPAL_ENVIRONMENT`;
`GMAIL_ACCESS_TOKEN`) or from the JSON file `DIYA_GL_CREDENTIALS` names, which has to lie outside
the book's folder. On the hosted connector the account's stored consent supplies it.

## 31. Provisional Lines

`provisionalLines(book, lines, { bankAccountID, after, through, taxData, results })` in
`provisional-lines.js` gives the provisional lines (section 16) one bank account expects from the
day after its last statement through a later day:

- `after` is the last statement's day: `lastStatementDay` takes the latest of the account's bank
  lines (not provisional or cancelled), its recorded statement balances and the last day of each
  import of it in the import log. `through` is a month after it unless given.
- `recurring`: a payee paid out on the same day of each of its last three months in a row, on that
  day (or the month's last day) at the last amount. VAT, PAYE, CIS and Corporation Tax payments
  (bank codes `RV`, `RP`, `RC`, `RT`) are left to the tax kind.
- `payout`: money in whose name or description holds Stripe or PayPal, every median gap between the
  last six, at the average of the last four.
- `tax`: each tax month's PAYE still unpaid, on the 22nd (`payeByTaxMonth`); with the tax data and
  the calculated results, each VAT return's box 5 on its due day, for the quarters of the book's
  stagger group (or of its last VAT payment), and a Company's Corporation Tax at the year end on the
  day after nine months from it, each less what the book has paid since.

The account's earlier provisional lines give way to the new ones in `bookLines`. No figure takes a
provisional line. `provisionalTotal(lines, { from, to })` gives their count, money in, money out and
net, in all and by bank account; the trial balance and the report document carry it as
`provisional` when the book holds one.

`importStatement` (section 30) replaces a provisional line with the statement line that stands for
it: the same direction within seven days, by amount first and then by name. The statement line
takes the provisional line's `entryNumber` and bank code and stays `proposed` until the person
answers it. `replacedProvisional` names each, and `bookLines` holds the book's lines with the
import in place. The overlap check never counts a provisional line as one the book already holds.

## 32. Month-End Checks

`monthEndStatus(book, lines, { month, today })` in `month-end-checks.js` says whether a month is
ready to close, for each bank account the book reconciles (section 28). `month` is `YYYY-MM`; by
default the month before `today`. Each item in the way has a `kind` and a sentence:

- `statement-missing`: no statement reaches the month's last day. A statement reaches the latest
  day of the account's recorded statement balances and of its accepted imports in the import log
  (section 30); the lines the book holds are not a statement.
  An account that takes no statement is never statement-missing: one whose
  `diya-gl:noStatement` is true, or, with the field absent, one named as cash. `false` makes an
  account named as cash take one. Each account gives `takesStatement`.
- `reconciliation-difference`: at the latest statement balance on or before the month's last day,
  `bankReconciliation` finds a difference.
- `provisional-stale`: provisional lines (section 31) dated on or before the statement's last day,
  which the statement's lines should have replaced.
- `provisional-refresh`: the provisional lines after the statement's last day differ from the ones
  `provisionalLines` makes now, by day, direction, amount and name.

Each account also gives its reconciliation figures, its provisional lines held and expected, and
`signedOff` when `diya-gl:bankReconciliations` holds that month's sign-off. `ready` is true when no
item is in the way. The MCP tool is `month_end_status`; the server runs the same function on a
schedule for a saved book and sends an alert when a month is not ready.

## 33. A Book as at a Day

`bookAsAt(book, lines, asAt)` in `book-as-at.js` gives the book as it stands on a day: the lines
dated on or before it, each provisional line among them counted (`postingStatus` `posted`) and
marked (its `lineItemComment` starts `Provisional: ` with why it was expected), and the book's
`entriesComment` ending "As at <day>, with <n> provisional lines counted and marked." The day is
refused when it is not `YYYY-MM-DD` or falls before the book's first day.

The `report`, `trial_balance` and `save_workbook` tools take `asAt`:

- `report` gives the figures over those lines, each figure the provisional lines reach marked
  `provisional: true`, and `asAt` `{ date, provisional }` with their total.
- `trial_balance` runs from the book's first day to the day, and each account row the provisional
  lines reach carries what they put on it as `provisional { debit, credit }`.
- `save_workbook` writes the workbook or the package from those lines. The diya-gl files (`json`,
  `diya-gl-zip`) hold the lines up to the day as the book holds them, each provisional line still
  `provisional`, so a book loaded from them tells an expected line from a posted one; the report in
  the zip counts them as at the day.

## 34. Documents into the Book

`document-import.js` brings documents (invoices, receipts, emailed bills saved as files) into a
book and attaches each to the sale or purchase line it stands for:

- `readInvoiceFields({ name, text })` reads `supplier`, `invoiceDate`, `invoiceNumber`, `amount`
  (the total) and `taxAmount` (the VAT) from the document's text where it names them, else from
  its file name (`2025-04-01 GitHub 45.00.pdf`, `workspace-ltd_WS-2402_20250324_1200.00.pdf`),
  and `readFrom` says which for each. `documentText` gives a text, email, CSV or XML file's text,
  an HTML file's without its tags, and a PDF's text layer when the caller passes pdf.js; a PDF
  without pdf.js and an image are read by their file name.
- `matchInvoice(lines, fields, { days })` matches the one line whose `documentReference` is the
  invoice number; else the one line of the same total whose `detailComment` names the supplier
  (company words such as Ltd aside) within `days` (7) of the invoice's day; else the one line of
  the same total within those days. When more than one line fits, none is matched and the
  `candidates` are named.
- `planDocumentImport(lines, documents, { pdfjs, kind, attachedDate, days })` gives each
  document's file under `documents/` (section 27), and splits the documents into `attached`
  (with the line and how it matched), `unmatched` (with the fields read and the candidates) and
  `alreadyAttached` (a line already lists the same SHA-256). `applyDocumentImport` attaches the
  matched ones through `attachDocument`, one history event each.
- `attachDocumentFile(book, lines, { file, entryNumber }, files)` attaches a file already kept
  under `documents/` to a line. The file's name has to be the one its bytes give: the first
  twelve characters of their SHA-256, a dash and the document's name.

Every document stays a file beside the book, matched or not. The MCP `import_documents` tool
reads a folder on the person's computer into the loaded book; `attach_document` with `file`
attaches one left unmatched. On the command line,
`diya-gl attach <book folder> --folder <folder> --by <name>` copies every file in under
`documents/` and attaches the ones that match.

## 35. Packs

`packs.js` builds the packs a business hands to others, each a view over the book's report (each
figure with the entries behind it), its VAT returns, ledger, history and documents.
`packContext(book, lines)` loads what they read; `buildPack(name, book, lines, context)` builds
one:

| Pack | What it holds |
| --- | --- |
| `compliance` | Each VAT return the book's return forms are filled in for (and each its filings register records), with boxes 1, 4, 6 and 7 traced to the entries whose VAT or value makes them up, the accounts those post to and the documents attached; boxes 2, 3 and 5 from the boxes they are made of; the boxes as filed set against the book's. Each CT600 box with the entries behind it, the Corporation Tax working sheet that builds the profit chargeable, and the turnover traced to its accounts. HMRC can ask for the records behind a return under Schedule 36 to the Finance Act 2008. |
| `accountant` | The year-end handover by structure: the items every structure hands over, then a company's, a sole trader's, or a partnership's or LLP's own. Each item is `inBook`, with what the book gives for it, or `notInBook`, with why. |
| `lender` | The accounts, the management profit and loss, who owes the business (each open sale with its days overdue), cash flow, and the tax overviews. |
| `insurer` | The turnover, the wage roll (the payroll lines' gross pay and the people paid) and the asset values the balance sheet carries. |
| `dueDiligence` | The accounts, the filings register and period closes, the history (events by edit, approvals, year-end adjustments), the book checks, the documents behind the sales and purchase entries, who owes and is owed, and a company's directors' loan account and dividends against reserves. |

A traced VAT box gives each entry's figure to the penny, their `total`, and `rounding`, the box
less that total: the box is rounded once from the exact sum, so it can differ from the entries by
half a penny each, and half a pound more for a box in whole pounds. A traced report figure
(`traceFigure`) gives each account's lines net of VAT by their tax code, and `difference`, the
figure less their total. A figure that is not a sum of its entries, such as a profit, differs by
its nature.

The MCP `pack` tool takes the pack's `name`.

## 36. Management Reports

The MCP server's `ledger` tool answers three management reports, each a function in
`app/lib/ledger-reports.js` that an engine caller runs the same way. `cashFlow` gives the receipts,
payments and closing balance of the bank accounts month by month (a transfer between the book's own
bank accounts, bank code `X`, is shown apart) and the runway: the closing balance over the average
monthly fall in cash across the last months, or nothing when cash did not fall. `keyFigures` (Company
books) gives turnover, cost of sales, gross profit and margin, overheads, and debtor and creditor days:
the aged balance at the end of the range over the gross invoiced in it, times the days. `budget`
(Company books) sets the book's `budget` rows against what the lines posted.

A `budget` row is for one profit and loss account in one calendar month, as the profit and loss
account shows it (income and expense both positive), and is a `budget` unless it says `forecast`.
Each account, month and kind has one row. A rolled book starts without them.

```toml
[[budget]]
accountMainID = "sales-product-a"
month = "2025-04"
amount = 28000.00

[[budget]]
accountMainID = "sales-product-a"
month = "2025-04"
amount = 30000.00
kind = "forecast"
```

The edit is `setBudget` (set a row, or remove it with a `null` amount); the `edit_lines` tool runs it.

## 37. Sample Books

A sample book is a book the engine makes for a tutorial, a test or a demo. `sampleBook(scenario,
asOf)` in `app/lib/diya-gl-sample-book.js` makes one: the scenario's whole year of lines, kept up to
and including `asOf`, which is a day in the scenario's year. The same scenario and day always give
the same book and lines. Each scenario names its year's rate data as `rates` in `SAMPLE_SCENARIOS`; a
caller that passes that file's data as a third argument gets the book's tax tables, and a browser
page that reads no file calls it with two and gets a book without them, as a new book started there
has.

| Scenario | Business | Year |
| --- | --- | --- |
| `marlow-joinery` | Marlow Joinery Ltd, a joinery company registered for VAT | 1 April 2026 to 31 March 2027 |
| `priya-shah-photography` | Priya Shah Photography, a sole trader on the cash basis, not registered for VAT | 6 April 2026 to 5 April 2027 |

A sample book carries the marker in `book.toml`:

```toml
["diya-gl:sample"]
scenario = "marlow-joinery"
asOf = 2026-04-22
```

The marker says the book is not a business's own records. A page shows it as sample records, and no
live filing is made from it; a filing to HMRC's sandbox may take it. A rolled forward sample book
keeps the marker, and its `asOf` then names the day of the year before that the sample was made
from.

## 38. Deadlines and Payments

`deadlinesOf(book, options)` gives every deadline of the business for the book's year and the year
before and after it, each with its official dates and one status. It makes no network call: the
Companies House dates come in as `options.companiesHouse`, the answer of Submit's
`company_filing_deadlines` tool.

| Business | Deadlines |
| --- | --- |
| Company | each VAT return and its payment; the accounts (nine months after the period end, or the Companies House date for the period it names); the CT600 (twelve months); Corporation Tax (nine months and a day); the confirmation statement (the Companies House date) |
| Sole trader | each VAT return and its payment; the Self Assessment return and balancing payment (31 January after the tax year); the first and second payments on account (31 January in the tax year and 31 July after it) |
| Partnership or LLP | each VAT return and its payment; the partnership return (31 January after the tax year) |

A VAT return and its payment are due one calendar month and seven days after the quarter ends. The
quarters follow `documentInfo."diya-gl:vatStaggerGroup"` or `tax.vat.staggerGroup`, else the month
of `tax.vat.firstPeriodEnd`. A sole trader's tax year is the one the book's period ends in.

Each deadline has one status:

| Status | When |
| --- | --- |
| Filed | the filings register, or Companies House, holds the filing, made by the deadline |
| Filed late | the filing was made after the deadline. A VAT return filed late carries the note "A late filing penalty point is added. Late payment interest and penalties may follow." |
| Paid | the payments register holds payments of at least the amount due, or any payment when the amount is not known |
| Overdue | not filed or paid, and the deadline has passed; a payment also gives the days late and the day interest runs from |
| Due soon | not filed or paid, and the deadline is within `options.dueSoonDays` (30) |
| Waiting for you | the period has ended, so it can be filed or paid now, and the deadline is further off |
| Not due yet | the period has not ended |

The amounts come from the book where it holds them: a VAT payment is box 5 of the filed return (no
payment is listed for a repayment). Corporation Tax comes from `options.corporationTax`, keyed by
period end. Self Assessment comes from `options.incomeTax`, keyed by tax year (`"2025-26"`): the tax
and Class 4 National Insurance the return gives. Each payment on account is half the year before's
figure, and none is due when that figure is under £1,000; they are listed once the year before's
figure is given. The balancing payment is the year's
figure less both payments on account, whether or not they were paid; an unpaid payment on account
stays its own debt. `amountDueOn(deadlines, day)` adds up what is unpaid on one day.

`options.otherBooks` takes the books of the year before and after, whose filings and payments
count too.

`diya-gl:payments` records each tax payment made, which the list reads as Paid. `recordPayment`
adds one; part payments add up.

```toml
[["diya-gl:payments"]]
kind = "paymentOnAccount1"
periodEnd = 2026-04-05
paidDate = 2026-04-24
amount = 1140.00
```

`kind` is `vat`, `corporationTax`, `selfAssessment` (the balancing payment), `paymentOnAccount1`
or `paymentOnAccount2`. `periodEnd` is the VAT quarter's last day, the company's accounting period
end, or 5 April of the tax year. The filings register also takes `selfAssessment`,
`partnershipReturn` and `confirmationStatement`; these lock no lines.

## 39. Payroll Journals

A payroll provider's journal or summary CSV comes into a book through `importPayrollJournal`
(`app/lib/payroll-journal-import.js`): BrightPay, Moneysoft, Sage, Xero, QuickBooks, or Basic PAYE
Tools' figures saved as a CSV. One row of the file is one employee's pay for one period, and becomes
one payroll line (section 5.10) for the `employees[]` entry it names, by the employee ID (works
number), the National Insurance number or the name. No tax or National Insurance is worked out and
nothing is filed: the figures are the provider's.

The columns are read by a preset per provider, kept in `app/data/payroll-journal-presets.json`. A
preset lists, for each figure, the column headings it accepts; anyone can add a provider or a heading
to the file. A file no preset fits is read by the usual heading words (`generic`). A file must give
an employee, gross pay and net pay; the pay date comes from the file or from the import's `payDate`.

Before any line is added, each row passes the net pay check: gross pay less income tax, employee NI,
the student and postgraduate loans, the employee's pension and other deductions equals the net pay
the file states, to the penny. A row that fails it, or names no employee in the register, stops the
import, and the import names each one. The lines that pass are added `proposed`, so no total counts
them (section 16), each carrying `diya-gl:payrollJournal`:

```json
{"entryNumber":"TXN-0101","sourceJournalID":"payroll","postingDate":"2025-04-28","accountMainID":"wages-and-salaries","amount":2600,"documentType":"payslip","documentReference":"April 2025-EMP002","detailComment":"Tom Davies","lineItemComment":"Payroll journal April 2025","diya-gl:employeeID":"EMP002","diya-gl:grossPay":2600,"diya-gl:incomeTax":310.5,"diya-gl:employeeNI":124.16,"diya-gl:employerNI":0,"diya-gl:netPay":2062.14,"diya-gl:studentLoan":20,"diya-gl:pensionEmployee":83.2,"diya-gl:pensionEmployer":62.4,"diya-gl:taxMonth":1,"postingStatus":"proposed","diya-gl:payrollJournal":{"provider":"brightpay","reference":"April 2025","row":3}}
```

A director's line goes to `directors-wages`. Anyone else's goes to the chart's employees' wages:
`casual-wages` in a Company book, `wages-and-salaries` in a Self Employed book and `employee-costs` in
the other two. When the book's chart declares only one of the two accounts, every line goes to it. The
Taxi Driver chart has no `directors-wages`, so there every line goes to `employee-costs`. The import's `accountMainID` names another. `confirmPayrollLines` posts the proposed lines of one journal (by its `reference`) or the
lines named by `entryNumbers`; the `edit_lines` tool runs it.

## 40. Answering a Check

A check that does not pass keeps asking until the lines change or the owner answers it: "I have
checked this", with the day and an optional note. The answer is stored in book.toml under
`diya-gl:checkAnswers`, one per check:

```toml
[["diya-gl:checkAnswers"]]
checkId = "book-vat-threshold"
answeredOn = 2026-04-12
note = "Registration applied for on 3 April."
linesBehind = "9f2c5d0a4b7e1c3f8a6d2e5b0c9f4a7d1e3b6c8f2a5d9e0b4c7f1a3d6e8b2c5f"
```

`linesBehind` is the SHA-256 digest of what the check reported (its `actual` and `offenders`) and of
every line its offenders name by entry number, as those lines stood when the answer was given. A
change to any of them, or a new offender, gives a different digest, and the answer clears: the check
asks again.

`runBookChecks` reads the answers. A result that does not pass and whose answer still holds carries
`answered` (`answeredOn` and `note`). A result whose answer no longer holds carries `answerCleared`
(`answeredOn`), so the page can say the answer was cleared because the entries changed. A check that
passes carries neither. The summary counts results as before; `checksAsking(results)` gives the
results that do not pass and are not answered.

`answerCheck({ book, lines, taxData, results }, checkId, { answeredOn, note })` returns a new book with
the answer stored, replacing an earlier answer to the same check. It refuses a check the book does not
run and a check that passes. `withdrawCheckAnswer(book, checkId)` returns a new book without it. A
book rolled forward (section 11) starts with no answers.


## 41. Tutorials

A tutorial teaches entries in a sample book (section 37). The tutorials are data, in
`app/lib/diya-gl-tutorial-definitions.js`; `app/lib/diya-gl-tutorials.js` holds the functions over
them, each a pure function of its arguments.

| Tutorial | Sample book | Steps |
| --- | --- | --- |
| `marlow-joinery-april` | `marlow-joinery` | a sales invoice, supplier invoices, a second income account, a payment and a receipt |
| `priya-shah-photography-may` | `priya-shah-photography` | costs paid by card, a wedding, the rest of the month |

A tutorial has an `id`, a `title`, its `scenario` and its `words`. Each step has an `id`, a
`title`, its `words`, `startsAsOf` and `endsAsOf`, and the `entries` it asks for. Each entry has an
`id`, the `words` that ask for it, and the `line` that makes it. Every entry is dated after
`startsAsOf` and on or before `endsAsOf`, and each step starts on the day the step before it ends.
`tutorialProblems(tutorial)` lists what is wrong with a definition.

`startTutorialStep(tutorial, step, rateData?)` gives the sample book on the step's `startsAsOf`.
`checkStep({ book, lines }, tutorial, step)` checks a book against a step:

- An entry passes when a line dated inside the step holds the entry's journal, date, account and
  amount, with its VAT code and rate for a sale or purchase, or its side and bank code for a bank
  line. The references and descriptions are the learner's own words. One line answers one entry.
- An entry without such a line names the nearest line of its journal and each field to change, for
  example `Entry TXN-0013: amount 425.00 should be 4250.00.`
- A line dated inside the step that no entry asks for, such as a duplicate, fails the step and is
  named in `unexpected`.
- A book that is not the tutorial's sample book fails with the result `book`.

The answer is `{ tutorial, step, passed, results, unexpected }`. A step fails on the book it starts
from and passes on the sample book of its `endsAsOf`. `stepEntries({ lines }, tutorial, step)` gives
the step's lines, numbered on from the book's last entry, for a learner who asks to have the step
done for them.
