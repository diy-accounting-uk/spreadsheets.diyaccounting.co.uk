// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// ladder-sheets.js: a walkthrough folds the entries of each sheet. A link to
// a sheet or a step opens what folds it, in a browser that does not do so itself.

(function () {
  function openTarget(hash) {
    const target = hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    let folded = false;
    for (let at = target.closest("details"); at; at = at.parentElement.closest("details")) {
      if (!at.open) folded = at.open = true;
    }
    if (folded) target.scrollIntoView();
  }

  document.addEventListener("click", function (event) {
    const link = event.target.closest('a[href^="#"]');
    if (link) openTarget(link.hash);
  });
  window.addEventListener("hashchange", function () {
    openTarget(location.hash);
  });
  openTarget(location.hash);
})();
