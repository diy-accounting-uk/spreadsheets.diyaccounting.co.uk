// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A small copy of DIY Accounting Submit's /widgets/auth-status.js for the browser tests: the
// person's name and Sign out in the header page-chrome.js drew.

(function () {
  "use strict";

  const user = localStorage.getItem("userInfo");
  if (!user) return;
  document.querySelector(".login-status").textContent = JSON.parse(user).given_name;
  const link = document.querySelector(".login-link");
  link.textContent = "Sign out";
  link.href = "#";
  link.onclick = function (event) {
    event.preventDefault();
    ["cognitoAccessToken", "cognitoIdToken", "cognitoRefreshToken", "userInfo"].forEach((key) => localStorage.removeItem(key));
    window.location.reload();
  };
})();
