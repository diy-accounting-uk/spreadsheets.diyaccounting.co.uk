// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The meta tags that a social site reads for the picture and the text of a shared link.

const SHARE_IMAGE_URL = "https://spreadsheets.diyaccounting.co.uk/images/spreadsheets/diyaccounting-spreadsheets-product-grid.png";
const SHARE_IMAGE_ALT =
  "Feature comparison table showing which features are included in each DIY Accounting product: Basic Sole Trader, Self Employed, Company Accounts, Taxi Driver, and Payslip";

const escapeAttribute = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function shareTags({ title, description }) {
  return `    <meta property="og:image" content="${SHARE_IMAGE_URL}" />
    <meta property="og:image:alt" content="${SHARE_IMAGE_ALT}" />
    <meta name="twitter:title" content="${escapeAttribute(title)}" />
    <meta name="twitter:description" content="${escapeAttribute(description)}" />
    <meta name="twitter:image" content="${SHARE_IMAGE_URL}" />
    <meta name="twitter:image:alt" content="${SHARE_IMAGE_ALT}" />`;
}
