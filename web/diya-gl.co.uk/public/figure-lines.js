// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/figure-lines.js
//
// The lines panel, and the figures that open it. A figure on a profit and
// loss, tax, accounts or VAT view is a button: a press opens the lines that
// make it, in a panel of its own under the figure's row, and says what part of
// the figure no line makes. The Summary's legend opens the same panel, and the
// Company's Trial balance draws its own lines with panelHtml().
//
// The report keys a figure carries (data-r-key) name it; the engine's
// figureLines() answers which lines stand behind those keys. The views print
// plain figures and enhance() turns them into buttons after each render, so
// no view's own markup knows about the panel.

(function (global) {
  "use strict";

  var FIGURE_VIEWS = [
    "profit-loss",
    "quarterly",
    "income-tax",
    "tax-computation",
    "sa103s",
    "sa103f",
    "vat",
    "vat-returns",
    "accounts",
    "corporation-tax",
    "ct600",
  ];
  var FIGURES = "table.kv-table td[data-r-key], .form-amount-box[data-r-key]:not(.form-box-plain)";
  var KEY_SEPARATOR = " || ";
  var PANEL_ID = "figure-lines";

  // Where a part of a figure that no line makes comes from, and the view that shows it.
  var SOURCES = {
    "stock": { words: "the stock you counted", view: "stock" },
    "fixed-assets": { words: "your fixed assets", view: "fixed-assets" },
    "mileage": { words: "your business miles", view: null },
  };

  // ============================== the panel ==============================

  /**
   * A panel of lines: a heading that takes focus, a table that scrolls inside
   * its own box, and a button that closes it.
   * @param {Object} helpers - the shell's helpers
   * @param {{id: string, heading: string, intro: string, columns: Array<{label: string, num: boolean}>,
   *   bodyHtml: string, footHtml: string, closeAttr: string, closeLabel: string, actionsHtml: string}} panel
   */
  function panelHtml(helpers, panel) {
    var esc = helpers.esc;
    var table = panel.bodyHtml
      ? '<div class="lines-panel-scroll" role="region" tabindex="0" aria-labelledby="' +
        panel.id +
        '-heading"><table class="register-table" id="' +
        panel.id +
        '-table"><thead><tr>' +
        panel.columns
          .map(function (column) {
            return '<th scope="col"' + (column.num ? ' class="num"' : "") + ">" + esc(column.label) + "</th>";
          })
          .join("") +
        "</tr></thead><tbody>" +
        panel.bodyHtml +
        "</tbody>" +
        (panel.footHtml ? "<tfoot>" + panel.footHtml + "</tfoot>" : "") +
        "</table></div>"
      : "";
    return (
      '<section class="lines-panel" id="' +
      panel.id +
      '" aria-labelledby="' +
      panel.id +
      '-heading"><h3 id="' +
      panel.id +
      '-heading" tabindex="-1">' +
      esc(panel.heading) +
      "</h3>" +
      (panel.intro ? '<p class="lines-panel-intro">' + esc(panel.intro) + "</p>" : "") +
      table +
      '<div class="lines-panel-actions">' +
      (panel.actionsHtml || "") +
      '<button type="button" class="btn" ' +
      panel.closeAttr +
      ">" +
      esc(panel.closeLabel) +
      "</button></div></section>"
    );
  }

  /** Moves focus to an open panel's heading and brings it into view. */
  function focusPanel(panel) {
    var heading = panel.querySelector("h3");
    heading.focus({ preventScroll: true });
    var reduceMotion = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    global.requestAnimationFrame(function () {
      heading.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    });
  }

  // ============================== a figure's lines ==============================

  var answersBySnapshot = new WeakMap();

  function answersFor(snapshot) {
    if (!answersBySnapshot.has(snapshot)) {
      var context = snapshot.context;
      answersBySnapshot.set(
        snapshot,
        context.engine.figureLines({
          book: snapshot.book,
          lines: snapshot.lines,
          product: context.manifest.id,
          productMod: context.productMod,
          taxData: context.taxData,
        }),
      );
    }
    return answersBySnapshot.get(snapshot);
  }

  // A source with a view goes by that view's name: a taxi's fixed assets are its vehicles.
  function wordsOf(part, helpers) {
    var source = SOURCES[part.source];
    var name = source.view === "fixed-assets" && helpers.viewLabel(source.view);
    return name ? "your " + name.toLowerCase() : source.words;
  }

  function sentence(parts, helpers) {
    var words = parts.map(function (part) {
      return wordsOf(part, helpers);
    });
    return words
      .filter(function (one, index) {
        return words.indexOf(one) === index;
      })
      .join(" and ");
  }

  function introFor(answer, label, helpers) {
    if (answer.how === "worked-out") {
      return "This figure is worked out from your other figures and the year's rates, so it is not the sum of its lines. These lines reach it.";
    }
    if (answer.how === "no-line") {
      return answer.parts.length > 0
        ? "No line in your records makes this figure. It comes from " + sentence(answer.parts, helpers) + "."
        : "No line in your records makes this figure. It comes from your business details or the year's rates.";
    }
    return answer.parts.length > 0 ? "These lines, with " + sentence(answer.parts, helpers) + ", add up to " + label + "." : "";
  }

  function footRow(helpers, label, amount, total) {
    return (
      "<tr" +
      (total ? ' class="total"' : "") +
      '><th scope="row" colspan="2">' +
      helpers.esc(label) +
      '</th><td class="num">' +
      helpers.fmtMoney(amount) +
      "</td></tr>"
    );
  }

  function figurePanelHtml(helpers, answer, label) {
    var esc = helpers.esc;
    var summed = answer.how === "lines";
    var columns = [{ label: "Date" }, { label: "Line" }];
    if (summed) columns.push({ label: "Amount", num: true });
    var body = answer.rows
      .map(function (row) {
        var number = esc(row.entryNumber);
        return (
          "<tr><td>" +
          esc(helpers.fmtDate(row.postingDate)) +
          "</td><td>" +
          (helpers.lineHome(row.entryNumber)
            ? '<button type="button" class="line-link" data-go-to-line="' + number + '">' + number + "</button>"
            : number) +
          " " +
          esc(row.description) +
          (row.reference ? ' <span class="lines-panel-reference">' + esc(row.reference) + "</span>" : "") +
          "</td>" +
          (summed ? '<td class="num">' + helpers.fmtMoney(row.amount) + "</td>" : "") +
          "</tr>"
        );
      })
      .join("");
    var foot = "";
    if (summed) {
      foot =
        answer.parts
          .map(function (part) {
            return footRow(helpers, "From " + wordsOf(part, helpers), part.amount);
          })
          .join("") +
        (Math.abs(answer.rounding) >= 0.005 ? footRow(helpers, "Rounded to whole pounds", answer.rounding) : "") +
        footRow(helpers, "Total", answer.value, true);
    }
    var views = answer.parts
      .map(function (part) {
        return SOURCES[part.source].view;
      })
      .filter(function (id, index, all) {
        return id && all.indexOf(id) === index && helpers.viewLabel(id);
      });
    return panelHtml(helpers, {
      id: PANEL_ID,
      heading: (answer.how === "no-line" ? "Where this comes from: " : "Lines for ") + label,
      intro: introFor(answer, label, helpers),
      columns: columns,
      bodyHtml: body,
      footHtml: foot,
      closeAttr: "data-figure-lines-close",
      closeLabel: "Close",
      actionsHtml: views
        .map(function (id) {
          return '<button type="button" class="btn" data-go-to-view="' + id + '">Open ' + esc(helpers.viewLabel(id)) + "</button>";
        })
        .join(""),
    });
  }

  // ============================== figures as buttons ==============================

  function shownFigure(text) {
    var match = /^(-?)£?(-?)([\d,]+(?:\.\d+)?)$/.exec(text.trim());
    if (!match) return null;
    var value = Number(match[3].replace(/,/g, ""));
    return match[1] || match[2] ? -value : value;
  }

  // The label beside a figure, without its workbook cell, its rate or its parts.
  function labelBeside(figure) {
    var row = figure.closest(".form-row, tr");
    var label = row && (row.querySelector(".form-row-label") || row.querySelector("td, th"));
    if (!label) return "";
    var words = "";
    Array.prototype.forEach.call(label.childNodes, function (node) {
      if (node.nodeType === 3 || !node.className) words += node.textContent;
    });
    return words.replace(/\s+/g, " ").trim();
  }

  // The panel is a row of the table a figure sits in, or a block under its form row.
  function placePanel(opener, html) {
    var row = opener.closest("tr");
    if (row) {
      var cells = 0;
      Array.prototype.forEach.call(row.cells, function (cell) {
        cells += cell.colSpan;
      });
      row.insertAdjacentHTML("afterend", '<tr class="lines-panel-row"><td colspan="' + cells + '">' + html + "</td></tr>");
      return row.nextElementSibling;
    }
    (opener.closest(".form-row") || opener.closest(".headline-pie-chrome")).insertAdjacentHTML("afterend", html);
    return (opener.closest(".form-row") || opener.closest(".headline-pie-chrome")).nextElementSibling;
  }

  // One panel is open at a time in a root. Every opener names its keys, the
  // figure it shows and its label.
  function bindOpeners(root, openers, snapshot, helpers) {
    var open = null;

    function close(returnFocus) {
      if (!open) return;
      open.placed.remove();
      open.opener.setAttribute("aria-expanded", "false");
      open.opener.removeAttribute("aria-controls");
      if (returnFocus) open.opener.focus();
      open = null;
    }

    function show(one) {
      close(false);
      var answer = answersFor(snapshot)(one.keys, one.value);
      if (!answer) return;
      var placed = placePanel(one.opener, figurePanelHtml(helpers, answer, one.label));
      open = { opener: one.opener, placed: placed };
      one.opener.setAttribute("aria-expanded", "true");
      one.opener.setAttribute("aria-controls", PANEL_ID);
      placed.addEventListener("keydown", function (event) {
        if (event.key === "Escape") close(true);
      });
      placed.addEventListener("click", function (event) {
        var pressed = event.target.closest("button");
        if (!pressed) return;
        if (pressed.hasAttribute("data-figure-lines-close")) close(true);
        else if (pressed.hasAttribute("data-go-to-line")) helpers.goToLine(pressed.getAttribute("data-go-to-line"));
        else if (pressed.hasAttribute("data-go-to-view")) helpers.goToView(pressed.getAttribute("data-go-to-view"));
      });
      focusPanel(root.querySelector("#" + PANEL_ID));
    }

    openers.forEach(function (one) {
      one.opener.setAttribute("aria-expanded", "false");
      one.opener.addEventListener("click", function () {
        if (open && open.opener === one.opener) close(true);
        else show(one);
      });
      one.opener.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && open && open.opener === one.opener) close(true);
      });
    });
  }

  /**
   * Turns the figures of a profit and loss, tax, accounts or VAT view into
   * buttons that open their lines. A figure of nil stays as text: nothing makes it.
   */
  function enhance(root, viewId, snapshot, helpers) {
    if (FIGURE_VIEWS.indexOf(viewId) === -1) return;
    var openers = [];
    Array.prototype.forEach.call(root.querySelectorAll(FIGURES), function (figure) {
      if (figure.children.length > 0) return;
      var value = shownFigure(figure.textContent);
      if (!value) return;
      var label = labelBeside(figure);
      var button = document.createElement("button");
      button.type = "button";
      button.className = "figure-btn";
      button.textContent = figure.textContent;
      button.setAttribute("aria-label", figure.textContent + ", " + label + ": show the lines");
      figure.textContent = "";
      figure.appendChild(button);
      openers.push({ opener: button, keys: figure.getAttribute("data-r-key").split(KEY_SEPARATOR), value: value, label: label });
    });
    bindOpeners(root, openers, snapshot, helpers);
  }

  /** Makes each item of the Summary's legends open the lines of its slice. */
  function bindLegends(root, snapshot, helpers) {
    var openers = Array.prototype.map.call(root.querySelectorAll("[data-slice-keys]"), function (item) {
      return {
        opener: item,
        keys: item.getAttribute("data-slice-keys").split(KEY_SEPARATOR),
        value: Number(item.getAttribute("data-slice-value")),
        label: item.getAttribute("data-slice-label"),
      };
    });
    bindOpeners(root, openers, snapshot, helpers);
  }

  global.DiyaGlFigureLines = {
    panelHtml: panelHtml,
    focusPanel: focusPanel,
    enhance: enhance,
    bindLegends: bindLegends,
  };
})(window);
