// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/cloud-config.js
//
// Where Submit is, and what the pages say Resident Pro costs. diya-gl.co.uk and
// ci.diya-gl.co.uk link to Submit's released environment; a page under Submit's
// own /accounting/ uses the origin it is on, and calls its API there. The
// offline runner carries no copy of this file: it has no Submit to link to.
(function () {
  "use strict";

  var submitOrigin = "https://submit.diyaccounting.co.uk";
  if (window.DiyaGlMode && window.DiyaGlMode.embedded) submitOrigin = window.location.origin;
  // A browser test's addInitScript names its own Submit before any page script runs.
  else if ("DIYA_GL_SUBMIT_TEST_ORIGIN" in window) submitOrigin = window.DIYA_GL_SUBMIT_TEST_ORIGIN;

  window.DIYA_GL_CLOUD_CONFIG = {
    apiBase: submitOrigin + "/api/v1",
    submitOrigin: submitOrigin,
    residentProPrice: "£39.99 a year",
  };
})();
