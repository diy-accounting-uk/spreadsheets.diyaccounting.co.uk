// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A small copy of DIY Accounting Submit's /widgets/page-chrome.js for the browser tests: the
// sign-in address, the band and the nav in the first <header>, and the links in body > footer.

(function () {
  "use strict";

  window.signInHref = function (loginPath) {
    const target = window.location.pathname + window.location.search;
    return target === "/" ? loginPath : loginPath + "?next=" + encodeURIComponent(target);
  };

  const THEMES = ["device", "light", "dark"];

  function storedTheme() {
    const stored = localStorage.getItem("colourScheme");
    return THEMES.includes(stored) ? stored : "device";
  }

  function applyTheme(mode) {
    if (mode === "device") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", mode);
  }

  function wireTheme(button) {
    button.setAttribute("aria-label", "Colour scheme: " + storedTheme());
    button.addEventListener("click", function () {
      const next = THEMES[(THEMES.indexOf(storedTheme()) + 1) % THEMES.length];
      localStorage.setItem("colourScheme", next);
      applyTheme(next);
      button.setAttribute("aria-label", "Colour scheme: " + next);
    });
  }

  function links(entries) {
    return entries.map(([label, href]) => `<a href="${href}">${label}</a>`).join("");
  }

  function render() {
    const header = document.querySelector("header");
    header.querySelector(".chrome-fallback").remove();
    header.insertAdjacentHTML(
      "afterbegin",
      '<div class="header-nav"><a href="/" class="home-link">DIY Accounting Submit</a>' +
        '<button type="button" class="theme-toggle"><svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" /></svg></button>' +
        '<span class="login-status">Not signed in</span>' +
        '<a class="login-link" href="' +
        window.signInHref("/auth/login.html").replace(/&/g, "&amp;") +
        '">Sign in</a></div>' +
        '<nav class="main-nav" aria-label="Main navigation">' +
        links([
          ["Activities", "/"],
          ["Receipts", "/hmrc/receipt/receipts.html"],
          ["Bundles", "/bundles.html"],
          ["Spreadsheets", "/spreadsheets.html"],
        ]) +
        "</nav>",
    );
    wireTheme(header.querySelector(".theme-toggle"));
    document.querySelector("body > footer").innerHTML =
      '<nav class="footer-links" aria-label="Site information">' +
      links([
        ["Privacy", "/privacy.html"],
        ["Terms", "/terms.html"],
      ]) +
      "</nav>";
  }

  applyTheme(storedTheme());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render);
  else render();
})();
