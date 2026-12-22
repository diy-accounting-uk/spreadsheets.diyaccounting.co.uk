// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A small copy of DIY Accounting Submit's /widgets/signed-out-panel.js for the browser tests: it
// hides what data-requires-sign-in marks and puts a panel with a Sign in link in front of it.

(function () {
  "use strict";

  if (localStorage.getItem("cognitoIdToken")) return;
  const marked = document.querySelectorAll("[data-requires-sign-in]");
  if (marked.length === 0) return;
  marked.forEach((element) => {
    element.style.display = "none";
  });
  const panel = document.createElement("section");
  panel.className = "signed-out-panel";
  panel.id = "signedOutPanel";
  const heading = document.createElement("h2");
  heading.textContent = marked[0].dataset.signInTitle;
  const text = document.createElement("p");
  text.textContent = marked[0].dataset.signInText;
  const link = document.createElement("a");
  link.className = "btn";
  link.href = window.signInHref("/auth/login.html");
  link.textContent = "Sign in";
  panel.append(heading, text, link);
  marked[0].before(panel);
})();
