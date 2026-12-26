// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl/pwa.js -- registers diya-gl/sw.js on every DIYA-GL page, so the page
// keeps working offline once it has been opened once online. Registration
// runs after the page has finished loading, so it never competes with the
// engine and resources the page itself is fetching on first paint. The
// worker's scope is the folder it is served from: the whole of diya-gl.co.uk,
// or /accounting/ on DIY Accounting Submit.

(function () {
  "use strict";
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", function () {
    // The site states no age for its files, so without this the browser's own cache can answer for
    // build-stamp.js, which sw.js imports, and hide a release from the check for a new worker.
    navigator.serviceWorker.register("sw.js?released-files", { updateViaCache: "none" }).catch(function (error) {
      console.warn("pwa.js: service worker registration failed:", error);
    });
  });
})();
