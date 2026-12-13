// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/render-settled.js
//
// A DIYA-GL view can finish drawing after the click that opened it: a form
// view shows a "Loading" placeholder (.view-loading) while it fetches its
// layout, and some sections append their rows a tick later. A sweep that
// reads the page's data-r-key elements at once can read a view half drawn.
// waitForRenderSettled returns once no placeholder is left and the number of
// data-r-key elements has stayed the same across two reads.

import { expect } from "@playwright/test";

export async function waitForRenderSettled(page) {
  await expect(page.locator(".view-loading")).toHaveCount(0, { timeout: 30_000 });
  let previous = -1;
  await expect
    .poll(
      async () => {
        const count = await page.locator("[data-r-key]").count();
        const settled = count === previous;
        previous = count;
        return settled;
      },
      { intervals: [150, 250, 250, 500], timeout: 30_000 },
    )
    .toBe(true);
}
