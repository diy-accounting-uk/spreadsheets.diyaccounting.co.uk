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

  // The views that read as a form, which stand in the middle of the app. true is one whose tables
  // need more width than a form has.
  var FORM_VIEWS = {
    "business-details": false,
    "admin": false,
    "accounts": false,
    "corporation-tax": false,
    "ct600": false,
    "vat": false,
    "vat-returns": false,
    "income-tax": false,
    "tax-computation": false,
    "sa103s": false,
    "sa103f": false,
    "quarterly": false,
    "payroll": true,
  };

  function showFormWidth(viewRoot, viewId) {
    viewRoot.classList.toggle("is-form-view", viewId in FORM_VIEWS);
    viewRoot.classList.toggle("has-wide-tables", FORM_VIEWS[viewId] === true);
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

  var WINDOW_EDGE = 8;
  var LEAST_MENU_HEIGHT = 160;

  // A menu near the window's side moves in, and a long one scrolls in the room under its button.
  function keepInWindow(panel) {
    panel.style.translate = "";
    panel.style.maxHeight = "";
    var width = document.documentElement.clientWidth;
    var box = panel.getBoundingClientRect();
    var shift = Math.min(0, width - WINDOW_EDGE - box.right);
    if (box.left + shift < WINDOW_EDGE) shift = WINDOW_EDGE - box.left;
    if (shift !== 0) panel.style.translate = shift + "px";
    var room = global.innerHeight - WINDOW_EDGE - box.top;
    if (box.height > room) panel.style.maxHeight = Math.max(room, LEAST_MENU_HEIGHT) + "px";
  }

  // The button opens the panel. Down and Up open it at its first or last item and move through the
  // items, Home and End go to the ends, Escape closes it and gives the focus back to the button,
  // and a press or a focus elsewhere closes it.
  function bindMenu(button, panel) {
    function open(at) {
      closeMenu(false);
      openMenu = { button: button, panel: panel };
      panel.hidden = false;
      keepInWindow(panel);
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

  function dayInWords(iso) {
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }

  var IN_BROWSER = "Only in this browser";
  var SAVE = { id: "save", label: "Save to my account" };
  var CHOOSE = { id: "choose", label: "Choose a copy" };

  // Where the book is when the person's account can hold it: account is a status of
  // account-save.js. action is what the person can do about it. null leaves it to the browser's
  // own words, as while the account has not answered.
  function accountStatus(account, now) {
    switch (account.where) {
      case "account":
        return { text: "Saved in your account " + accountTime(account.savedAt, now) };
      case "saving":
        return { text: "Saving to your account\u2026" };
      case "waiting":
        return { text: "Saved in this browser. Your account takes it within a minute." };
      case "offline":
        return account.isUnchecked ? null : { text: "Saved in this browser. Your account takes it when you are online again." };
      case "changed":
        return { text: "Your last change is " + IN_BROWSER.toLowerCase(), action: SAVE };
      case "browser":
        return { text: IN_BROWSER, action: SAVE };
      case "ended":
        return {
          text: IN_BROWSER + ". Your account deletes its copy on " + dayInWords(account.deletesOn) + ".",
          action: { id: "renew", label: "Renew Resident Pro" },
        };
      case "newer":
        return { text: "Newer in your account", action: { id: "open", label: "Open the newer copy" } };
      case "differ":
        return { text: "Two copies differ", action: CHOOSE, isWarning: true };
      case "signedOut":
        return { text: "Saved in this browser. Your session ended.", action: { id: "sign-in", label: "Sign in" }, isWarning: true };
      case "failed":
        return account.isUnchecked
          ? { text: "Your account could not be reached", action: { id: "retry", label: "Try again" }, isWarning: true }
          : { text: "Not saved in your account. This browser has it.", action: { id: "retry", label: "Try again" }, isWarning: true };
      default:
        return null;
    }
  }

  function accountTime(iso, now) {
    var isToday = new Date(iso).toDateString() === now.toDateString();
    return (isToday ? "at " : "on ") + savedAtWords(iso, now);
  }

  // Where the book is, in the one set of words that every place on the page uses.
  // book: { savedAt, saveFailed, saving, example, unsavedEntry, account }, unsavedEntry being a quick
  // entry whose figures are not saved yet, and account a status of account-save.js. saved is true
  // only for a save that worked, and offersDownload where a download is the way left to keep the
  // book. A browser that did not keep the book says so first, unless the account has it.
  function saveStatus(book, now) {
    var inAccount = book.account ? accountStatus(book.account, now) : null;
    if (inAccount && (!book.saveFailed || book.account.where === "account")) {
      return {
        text: inAccount.text,
        saved: true,
        notSaved: false,
        isWarning: !!inAccount.isWarning,
        action: inAccount.action || null,
        inAccount: book.account.where === "account",
      };
    }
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
      (status.notSaved || status.isWarning ? " is-not-saved" : "") +
      '">' +
      (status.notSaved || status.isWarning ? WARNING_ICON : "") +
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
    showFormWidth: showFormWidth,
    bindMenu: bindMenu,
    saveStatus: saveStatus,
    saveStatusHtml: saveStatusHtml,
    helpUrl: helpUrl,
  };
})(window);
