// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl/pwa.js -- registers diya-gl/sw.js on every DIYA-GL page, so the page
// keeps working offline once it has been opened once online. Registration
// runs after the page has finished loading, so it never competes with the
// engine and resources the page itself is fetching on first paint. Under
// Submit's /accounting/ it registers none.

(function () {
  "use strict";
  if (!("serviceWorker" in navigator) || window.DiyaGlMode.embedded) return;

  window.addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js").catch(function (error) {
      console.warn("pwa.js: service worker registration failed:", error);
    });
  });
})();
