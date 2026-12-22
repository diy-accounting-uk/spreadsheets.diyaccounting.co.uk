// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/mode.js
//
// Which of its two modes a DIYA-GL page is in. The same files serve both:
//   anonymous  diya-gl.co.uk: one book, no sign-in. A save or a filing is a link to Submit.
//   embedded   DIY Accounting Submit's origin, under /accounting/: Submit's header, footer and
//              sign-in, and its account API on the same origin.
//
// It loads in <head> without defer, before every other script. Embedded, it loads embedded.css,
// which brings in Submit's style sheet, and gives the page what Submit's scripts look for: a
// <header> with the page's <h1>, an empty <footer>, and data-requires-sign-in on the app.
// Submit's scripts load from loadSubmitScripts(), which shell.js calls once a book in the address
// is kept: the sign-in link they draw returns to the address as it is at that moment, without
// the fragment.

(function (global) {
  "use strict";

  var EMBEDDED_PREFIX = "/accounting";
  var location = global.location;
  var embedded = /^https?:$/.test(location.protocol) && location.pathname.indexOf(EMBEDDED_PREFIX + "/") === 0;

  // Submit's scripts, in the order its own pages run them.
  var PAGE_CHROME = "/widgets/page-chrome.js";
  var SUBMIT_MODULE = "/submit.js";
  var AUTH_STATUS = "/widgets/auth-status.js";
  var SIGNED_OUT_PANEL = "/widgets/signed-out-panel.js";
  var WELSH_TEXT = "/lib/welsh-text.js";

  function readLocal(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  // The sign-in Submit's pages keep, read the way its signed-out panel reads it.
  function isSignedIn() {
    return embedded && Boolean(readLocal("cognitoIdToken"));
  }

  // Resolves whether or not the script loads: a page without Submit's header still opens books.
  function addScript(src, isModule) {
    return new Promise(function (resolve) {
      var script = document.createElement("script");
      if (isModule) script.type = "module";
      script.async = false;
      script.onload = function () {
        resolve(true);
      };
      script.onerror = function () {
        console.error("mode.js: " + src + " did not load");
        resolve(false);
      };
      script.src = src;
      document.head.appendChild(script);
    });
  }

  var submitScripts = null;
  var submitModule = null;

  function loadSubmitScripts() {
    if (!embedded) return Promise.resolve();
    if (!submitScripts) {
      // page-chrome.js writes this tag itself only while the page is still being read.
      var welsh = readLocal("siteLanguage") === "cy" ? [addScript(WELSH_TEXT)] : [];
      var chrome = addScript(PAGE_CHROME);
      submitModule = addScript(SUBMIT_MODULE, true);
      submitScripts = Promise.all(welsh.concat([chrome, addScript(AUTH_STATUS), addScript(SIGNED_OUT_PANEL)]));
    }
    return submitScripts;
  }

  // Submit's live session: its ensureSession() renews the token when it must, and resolves null
  // when no one is signed in.
  function ensureSession(options) {
    loadSubmitScripts();
    return submitModule.then(function () {
      if (typeof global.ensureSession !== "function") throw new Error("Submit's sign-in did not load.");
      return global.ensureSession(options);
    });
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function dressForSubmit() {
    var header = element("header", "submit-header");
    var fallback = element("p", "chrome-fallback");
    var home = element("a", "", "DIY Accounting Submit");
    home.href = "/";
    fallback.append(home);
    header.append(fallback, element("h1", "", "Accounting"));
    document.querySelector(".skip-link").after(header);

    // The page's one banner and one <h1> are Submit's header and its title.
    var topbar = document.querySelector(".app-topbar");
    topbar.setAttribute("role", "none");
    document.getElementById("app-title").setAttribute("aria-level", "2");
    topbar.querySelector(".app-mark").remove();
    topbar.querySelector(".theme-toggle").remove();

    var footer = document.querySelector("body > footer");
    footer.className = "submit-footer";
    footer.replaceChildren();

    var app = document.getElementById("app");
    app.setAttribute("data-requires-sign-in", "");
    app.setAttribute("data-sign-in-title", "Sign in to open your DIYA-GL books");
    app.setAttribute(
      "data-sign-in-text",
      "Sign in to see your DIYA-GL books, file from them and download them. A book that came with a link is kept in this browser and opens after you sign in.",
    );
  }

  if (embedded) {
    document.documentElement.classList.add("is-embedded");
    var styles = document.createElement("link");
    styles.rel = "stylesheet";
    styles.setAttribute("blocking", "render");
    styles.href = EMBEDDED_PREFIX + "/embedded.css";
    document.head.appendChild(styles);
    var manifest = document.querySelector('link[rel="manifest"]');
    if (manifest) manifest.remove();
    document.addEventListener("DOMContentLoaded", dressForSubmit);
  }

  global.DiyaGlMode = {
    name: embedded ? "embedded" : "anonymous",
    embedded: embedded,
    prefix: embedded ? EMBEDDED_PREFIX : "",
    isSignedIn: isSignedIn,
    loadSubmitScripts: loadSubmitScripts,
    ensureSession: ensureSession,
  };
})(window);
