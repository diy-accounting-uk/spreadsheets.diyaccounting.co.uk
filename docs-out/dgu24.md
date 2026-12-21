<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# A line takes and shows net, VAT and gross: screenshots

The book is a Self Employed book from the VAT quick entry: UK sales of 767.00 net and 344.00 VAT for October to December 2026, open at December with the entries shown. The add row holds a sale typed as gross 1111.00 and VAT 344.00. `before-*` is origin/main at 6ae49bf7; `after-*` is this branch. `*-month.png` is the open month; `*-sales.png` is the Sales table; `*-390-sales-scrolled.png` is the Sales table scrolled to its right edge.

| Check | 1440 | 390 |
| --- | --- | --- |
| Columns: Date, Account, Reference, Detail, VAT code, Net, VAT, Gross | pass | pass, scrolled sideways inside the month |
| The quick entry's line shows S, 767.00, 344.00, 1,111.00, each editable | pass | pass |
| The add row's controls stand under their headings | pass | pass |
| The page fills the net from the gross and VAT typed (dashed edge) | pass | pass |
| No page-wide sideways scroll | pass (1440) | pass (390) |

Before: the line showed 1,111.00 under Amount with no code and no VAT; the add row's rate and one amount stood in one wrapped cell.

At 390 the table is 52rem wide and scrolls sideways in its column, as the one-amount table (34rem) already did. The phone shows the date, the account and the reference first; the figures are a swipe away.
