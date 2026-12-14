// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// resident-pro-upsell.mjs — The one line about Submit's Resident Pro bundle
// that build-donate-page.mjs writes into donate.html and into the download
// page's donation choice (public/lib/donate-links.js), so the two cannot differ.

export const RESIDENT_PRO_UPSELL = {
  text: "Resident Pro, £39.99 a year: file VAT returns and accounts, and download spreadsheets with no donation step, kept in a list",
  url: "https://submit.diyaccounting.co.uk/bundles.html",
};

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The line as donate.html shows it: the whole line links to Submit's bundles page. */
export function upsellHtml({ text, url }) {
  return `<p class="donate-upsell"><a href="${escapeHtml(url)}">${escapeHtml(text)}</a>.</p>`;
}
