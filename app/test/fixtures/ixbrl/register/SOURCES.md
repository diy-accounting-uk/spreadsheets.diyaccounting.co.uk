<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Sources of the register documents

The `register-*` files are filed accounts from the Companies House public register. The company
name, number, address, officers and accountants are replaced with made-up values. The software's
markup and the figures are unchanged. The companies were ordinary small companies chosen for the
filing software and the accounts type.

All five were fetched on 2026-11-22 through the Document API, content type `application/xhtml+xml`.

| File | Made up to | Software (`bus:NameProductionSoftware`) |
|---|---|---|
| `register-micro-entity-companies-house-both-years.xhtml` | 2025-06-30 | Companies House |
| `register-micro-entity-filing-tool-both-years.xhtml` | 2025-01-31 | v2025.70.1 micro_entity_frs_105_v1_1_3 filing |
| `register-small-company-filleted-iris-both-years.xhtml` | 2025-10-31 | IRIS Accounts Production |
| `register-small-company-filleted-acorah-both-years.xhtml` | 2026-01-31 | Acorah Software Products - Accounts Production |
| `register-micro-entity-filleted-digita-current-year-only.xhtml` | 2025-12-31 | Digita Accounts Production Advanced |

`app/test/ixbrl-register-filings.test.js` holds the figures read from each document by hand.
