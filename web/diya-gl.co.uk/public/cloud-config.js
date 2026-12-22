// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/cloud-config.js
//
// Where Submit is. diya-gl.co.uk and ci.diya-gl.co.uk link to Submit's released
// environment; a page under Submit's own /accounting/ uses the origin it is on,
// and Submit's sign-in, so it has no client id. The client id is a
// public OAuth identifier (no secret rides with it), so it is committed
// here rather than injected at deploy time -- it is the BooksUserPoolClientId
// output of Submit's IdentityStack.
(function () {
  "use strict";

  var config = {
    apiBase: "https://submit.diyaccounting.co.uk/api/v1",
    submitOrigin: "https://submit.diyaccounting.co.uk",
    hostedUi: "https://prod-auth.diyaccounting.co.uk",
    clientId: "1c8hjrjp5g5ipm8o47t6qkks4r",
    residentProPrice: "£39.99 a year",
  };

  // A browser test's addInitScript sets these before any page script runs
  // to pin an id (or null it) -- nothing else about the resolved config
  // changes for either.
  if ("DIYA_GL_CLOUD_TEST_CLIENT_ID" in window) config.clientId = window.DIYA_GL_CLOUD_TEST_CLIENT_ID;

  if ("DIYA_GL_SUBMIT_TEST_ORIGIN" in window) config.submitOrigin = window.DIYA_GL_SUBMIT_TEST_ORIGIN;

  if (window.DiyaGlMode && window.DiyaGlMode.embedded) {
    config = {
      apiBase: window.location.origin + "/api/v1",
      submitOrigin: window.location.origin,
      residentProPrice: config.residentProPrice,
    };
  }

  window.DIYA_GL_CLOUD_CONFIG = config;
})();
