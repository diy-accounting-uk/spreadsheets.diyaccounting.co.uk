// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/settled-toast.js
//
// axe measures the toast's contrast at whatever opacity it holds, so a scan
// taken inside its fade reads a blend of ink and page as a failure. A plain
// toast hides itself after a few seconds and can start its fade during a
// scan, so wait until it is hidden. A toast with an action button stays up
// until it is used, so wait only until it is fully shown.

export async function waitForSettledToast(page) {
  await page.waitForFunction(() => {
    const toast = document.getElementById("toast");
    if (!toast) return true;
    const opacity = getComputedStyle(toast).opacity;
    if (opacity === "0") return true;
    return opacity === "1" && toast.querySelector(".toast-action-btn") !== null;
  });
}
