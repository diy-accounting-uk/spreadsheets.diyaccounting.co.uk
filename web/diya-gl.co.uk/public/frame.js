// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/frame.js
//
// The parts of the DIYA-GL pages' frame that hold no state of the book: the groups the views stand
// in, a menu that a pointer or a keyboard works, the words of the save status and the address of
// each product's manual. shell.js draws the header and the tabs with them.

(function (global) {
  "use strict";

  var GUIDES_URL = "https://spreadsheets.diyaccounting.co.uk/guides/";

  // Summary stands alone, ahead of the five groups.
  var GROUPS = [
    { id: "summary", label: "Summary", views: ["summary"], link: true },
    { id: "records", label: "Records", views: ["year", "bank", "payroll", "stock", "fixed-assets", "ledgers", "debtors-creditors"] },
    { id: "reports", label: "Reports", views: ["profit-loss", "trial-balance", "accounts", "forecast"] },
    {
      id: "tax",
      label: "Tax and filing",
      views: ["vat", "vat-returns", "quarterly", "income-tax", "tax-computation", "sa103s", "sa103f", "corporation-tax", "ct600", "book"],
    },
    { id: "checks", label: "Checks", views: ["checks"], link: true },
    { id: "details", label: "Details", views: ["business-details", "company", "admin"] },
  ];

  // The groups that hold any of these views, each with its own views in the group's order. A view
  // in no group could not be reached from the tabs, so it is refused.
  function groupViews(views) {
    var grouped = GROUPS.map(function (group) {
      return {
        id: group.id,
        label: group.label,
        link: !!group.link,
        views: group.views
          .map(function (id) {
            return views.filter(function (view) {
              return view.id === id;
            })[0];
          })
          .filter(Boolean),
      };
    });
    views.forEach(function (view) {
      var held = grouped.some(function (group) {
        return group.views.indexOf(view) !== -1;
      });
      if (!held) throw new Error('View "' + view.id + '" stands in no group of frame.js.');
    });
    return grouped.filter(function (group) {
      return group.views.length > 0;
    });
  }

  // ============================== menus ==============================

  var openMenu = null;

  function itemsOf(panel) {
    return Array.prototype.slice.call(panel.querySelectorAll("a[href], button"));
  }

  function closeMenu(returnFocus) {
    if (!openMenu) return;
    var closing = openMenu;
    openMenu = null;
    closing.panel.hidden = true;
    closing.button.setAttribute("aria-expanded", "false");
    if (returnFocus) closing.button.focus();
  }

  // The button opens the panel. Down and Up open it at its first or last item and move through the
  // items, Home and End go to the ends, Escape closes it and gives the focus back to the button,
  // and a press or a focus elsewhere closes it.
  function bindMenu(button, panel) {
    function open(at) {
      closeMenu(false);
      openMenu = { button: button, panel: panel };
      panel.hidden = false;
      button.setAttribute("aria-expanded", "true");
      var items = itemsOf(panel);
      if (at === "first") items[0].focus();
      if (at === "last") items[items.length - 1].focus();
    }

    button.addEventListener("click", function (event) {
      if (!panel.hidden) closeMenu(false);
      // A click that a key makes has no pointer, so the focus goes into the menu.
      else open(event.detail === 0 ? "first" : null);
    });
    button.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown") open("first");
      else if (event.key === "ArrowUp") open("last");
      else if (event.key === "Escape") closeMenu(true);
      else return;
      event.preventDefault();
    });
    panel.addEventListener("keydown", function (event) {
      var items = itemsOf(panel);
      var at = items.indexOf(document.activeElement);
      if (event.key === "ArrowDown") items[(at + 1) % items.length].focus();
      else if (event.key === "ArrowUp") items[(at - 1 + items.length) % items.length].focus();
      else if (event.key === "Home") items[0].focus();
      else if (event.key === "End") items[items.length - 1].focus();
      else if (event.key === "Escape") closeMenu(true);
      else return;
      event.preventDefault();
    });
    panel.addEventListener("click", function (event) {
      if (event.target.closest("a[href], button")) closeMenu(true);
    });
  }

  document.addEventListener("pointerdown", function (event) {
    if (openMenu && !openMenu.panel.contains(event.target) && !openMenu.button.contains(event.target)) closeMenu(false);
  });
  document.addEventListener("focusin", function (event) {
    if (openMenu && !openMenu.panel.contains(event.target) && !openMenu.button.contains(event.target)) closeMenu(false);
  });

  // ============================== the save status ==============================

  function savedAtWords(iso, now) {
    var saved = new Date(iso);
    var time = saved.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    if (saved.toDateString() === now.toDateString()) return time;
    return saved.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " " + time;
  }

  // Whether this browser holds the book, in the one set of words that every place on the page uses.
  // book: { savedAt, saveFailed, saving, example, unsavedEntry }, unsavedEntry being a quick entry
  // whose figures are not saved yet. saved is true only for a save that worked, and offersDownload
  // where a download is the way left to keep the book.
  function saveStatus(book, now) {
    if (book.saveFailed) return { text: "Not saved: download a copy", saved: false, notSaved: true, offersDownload: true };
    if (book.savedAt) return { text: "Saved in this browser " + savedAtWords(book.savedAt, now), saved: true, notSaved: false };
    if (book.saving) return { text: "Saving in this browser", saved: false, notSaved: false };
    if (book.example) return { text: "Example, not saved", saved: false, notSaved: true };
    if (book.unsavedEntry) return { text: "Not saved yet", saved: false, notSaved: true };
    return { text: "Not saved: download a copy", saved: false, notSaved: true, offersDownload: true };
  }

  var WARNING_ICON =
    '<svg class="save-line-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" /></svg>';

  function saveStatusHtml(status) {
    return (
      '<span class="save-line' +
      (status.notSaved ? " is-not-saved" : "") +
      '">' +
      (status.notSaved ? WARNING_ICON : "") +
      "<span>" +
      status.text +
      "</span></span>"
    );
  }

  function helpUrl(productId) {
    return GUIDES_URL + (productId ? productId + ".html" : "index.html");
  }

  global.DiyaGlFrame = {
    groupViews: groupViews,
    bindMenu: bindMenu,
    saveStatus: saveStatus,
    saveStatusHtml: saveStatusHtml,
    helpUrl: helpUrl,
  };
})(window);
