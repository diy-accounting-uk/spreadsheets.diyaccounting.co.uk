// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// diya-gl/theme.js
//
// The colour scheme control, the same as Submit's header: "device" (no
// data-theme on <html>, so the device setting decides), "light" or "dark",
// kept in localStorage under colourScheme. A missing, unknown or unreadable
// value is "device".
//
// It loads in <head> without defer, so a stored choice is on <html> before
// the page paints. It binds every .theme-toggle button itself, so a page that
// loads no other script has a working control. diya-gl.css already reads
// data-theme the way Submit's tokens do: dark under prefers-color-scheme
// unless data-theme is "light", and dark whenever data-theme is "dark".

(function () {
  var STORAGE_KEY = "colourScheme";
  var MODES = ["device", "light", "dark"];
  var ICON_PATHS = {
    device: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18V4c4.41 0 8 3.59 8 8s-3.59 8-8 8z",
    light:
      "M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2v-2H2v2zm18 0h2v-2h-2v2zM11 2v2h2V2h-2zm0 18v2h2v-2h-2zM5.99 4.58L4.58 5.99l1.41 1.41 1.41-1.41-1.41-1.41zm12.37 12.37l-1.41 1.41 1.41 1.41 1.41-1.41-1.41-1.41zm1.41-11.31l-1.41-1.41-1.41 1.41 1.41 1.41 1.41-1.41zM7.4 18.36l-1.41-1.41-1.41 1.41 1.41 1.41 1.41-1.41z",
    dark: "M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z",
  };
  // One whole sentence for each mode: the button names the scheme in force and the press to come.
  var LABELS = {
    device: "Colour scheme: device setting. Switch to light.",
    light: "Colour scheme: light. Switch to dark.",
    dark: "Colour scheme: dark. Switch to device setting.",
  };

  function readStoredMode() {
    try {
      var stored = window.localStorage.getItem(STORAGE_KEY);
      return MODES.indexOf(stored) === -1 ? "device" : stored;
    } catch (e) {
      return "device";
    }
  }

  function storeMode(mode) {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch (e) {
      // A blocked store keeps the choice for this page view only.
    }
  }

  function applyMode(mode) {
    if (mode === "device") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", mode);
  }

  function renderButton(button, mode) {
    button.setAttribute("aria-label", LABELS[mode]);
    button.setAttribute("title", LABELS[mode]);
    button.setAttribute("data-theme-mode", mode);
    var path = button.querySelector("path");
    if (path) path.setAttribute("d", ICON_PATHS[mode]);
  }

  var mode = readStoredMode();
  applyMode(mode);

  function bindButtons() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll(".theme-toggle"));
    buttons.forEach(function (button) {
      renderButton(button, mode);
      button.addEventListener("click", function () {
        mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
        applyMode(mode);
        storeMode(mode);
        buttons.forEach(function (each) {
          renderButton(each, mode);
        });
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindButtons);
  else bindButtons();
})();
