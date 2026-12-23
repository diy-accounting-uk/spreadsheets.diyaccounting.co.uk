// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/filing-dialog.js
// The modal dialog that the two filing steps of shell.js stand in: sending a return to Submit, and
// marking one as filed. It builds the site's own controls, and says what Submit needs before it
// files.

(function (global) {
  "use strict";

  function add(parent, tag, text, attrs) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    Object.keys(attrs || {}).forEach(function (name) {
      node.setAttribute(name, attrs[name]);
    });
    parent.appendChild(node);
    return node;
  }

  /**
   * Opens a modal dialog with a heading. The browser holds the focus inside it, closes it on
   * Escape, and gives the focus back to the control that opened it.
   * @param {string} id
   * @param {string} title
   * @param {function(): void} [onClosed] - after the browser has given the focus back
   * @returns {{box: HTMLElement, close: function(): void}} box takes the dialog's content
   */
  function open(id, title, onClosed) {
    var dialog = document.createElement("dialog");
    dialog.id = id;
    dialog.className = "filing-dialog";
    dialog.setAttribute("aria-labelledby", id + "-title");
    var box = add(dialog, "div", "", { class: "filing-dialog-box" });
    add(box, "h2", title, { id: id + "-title" });
    dialog.addEventListener("close", function () {
      dialog.remove();
      if (onClosed) onClosed();
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    return {
      box: box,
      close: function () {
        dialog.close();
      },
    };
  }

  /** A labelled control: type is "text", "decimal" or "select". */
  function field(parent, label, id, type) {
    var row = add(parent, "div", "", { class: "editable-field" });
    add(row, "label", label, { for: id });
    if (type === "select") return add(row, "select", "", { id: id });
    var input = add(row, "input", "", { id: id, type: "text", autocomplete: "off" });
    if (type === "decimal") input.inputMode = "decimal";
    return input;
  }

  /** The row of buttons: the first closes the dialog, the second does its work. */
  function buttons(parent, dismiss, act) {
    var row = add(parent, "div", "", { class: "filing-dialog-buttons" });
    return {
      dismiss: add(row, "button", dismiss.text, { type: "button", class: "btn", id: dismiss.id }),
      act: add(row, "button", act.text, { type: "button", class: "btn btn-primary", id: act.id }),
    };
  }

  /** What Submit asks for before it files, after the page's own opening words, with a link to the bundles and their prices. */
  function submitNeeds(parent, opening, kind, price, submitOrigin) {
    var vatBundle =
      "a bundle that files VAT returns: Resident VAT, " + price.year + " a year or " + price.month + " a month, or the free day pass.";

    var line = add(parent, "p", opening + (kind === "vat" ? vatBundle : "a bundle.") + " ", {
      class: "filing-dialog-needs",
    });
    add(line, "a", "See the bundles and their prices", {
      href: submitOrigin.replace(/\/$/, "") + "/bundles.html",
      target: "_blank",
      rel: "noopener",
    });
    return line;
  }

  global.DiyaGlFilingDialog = { add: add, open: open, field: field, buttons: buttons, submitNeeds: submitNeeds };
})(window);
