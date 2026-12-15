// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-views.js
//
// A loaded DIYA-GL book shows one view at a time. The checks have their own
// tab, so a test that edits on the Year view and then reads a check switches
// to Checks, and back to Year to edit again. Each helper is a no-op when the
// view is already open, so it can be called before every read or action.

import { expect } from "@playwright/test";

export async function openView(page, viewId) {
  const tab = page.locator(`.tab-btn[data-view="${viewId}"]`);
  if ((await tab.getAttribute("aria-current")) !== "page") await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
}

// The Checks tab's content, opened.
export async function checksTab(page) {
  await openView(page, "checks");
  return page.locator("#checks");
}

export async function yearTab(page) {
  await openView(page, "year");
}

// The Book tab's three downloads, by the button's words: "DIYA-GL book
// (.zip)", "JSON (.json)" or "Spreadsheet package (.zip)". The view that
// was open is opened again afterwards, so a test can carry on where it was.
export async function downloadFromBookTab(page, name) {
  const back = await page.locator('.tab-btn[aria-current="page"]').getAttribute("data-view");
  await openView(page, "book");
  const button = page.locator("#view-root .book-downloads").getByRole("button", { name, exact: true });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  if (back && back !== "book") await openView(page, back);
  return download;
}
