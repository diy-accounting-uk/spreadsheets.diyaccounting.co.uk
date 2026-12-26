// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/filing-view.js
//
// One VAT return of the open DIYA-GL book on a page of its own, which a link opens with
// "?view=file-vat&to=YYYY-MM-DD": the nine boxes, the lines behind each, and the button that opens
// Submit's VAT form filled in. The link can name the period's first day too, "&from=YYYY-MM-DD". Nothing on it takes typing. It also draws the panels that stand in its
// place when the link's book cannot be opened. shell.js reads the link, works out the return and
// answers each press; this file draws, and says in words what the page knows. A return with days that
// the book does not cover shows vat-gaps.js's question in place of its boxes until it is answered.

(function (global) {
  "use strict";

  var ONE_BUSINESS = "one business's sales, purchases and bank lines";
  var FILE_BUTTON = "File with DIY Accounting Submit";
  var SAMPLE_BUTTON = "Open the form with a test account";

  // How the book reached this page, in the line under the heading.
  var CAME_FROM = {
    "chat": "From the DIYA-GL book in your chat (" + ONE_BUSINESS + ").",
    "account": "From the DIYA-GL book in your account (" + ONE_BUSINESS + "), as it was when the assistant made the link.",
    "account-now": "From the DIYA-GL book in your account (" + ONE_BUSINESS + ").",
    "link": "From the DIYA-GL book in the link (" + ONE_BUSINESS + ").",
    "file": "From the DIYA-GL book in the file that you opened (" + ONE_BUSINESS + ").",
    "browser": "From the DIYA-GL book in this browser (" + ONE_BUSINESS + ").",
  };
  var KEPT_HERE = "It is kept in this browser, which can delete it.";
  var NOT_KEPT = "This browser does not keep the DIYA-GL book. ";

  function whereTheBookIs(model) {
    if (model.source === "account") return "It is saved in your account. A change made here is not in your account.";
    if (model.source === "account-now") return "It is saved in your account.";
    var notInAccount = model.source === "chat" ? "It is not in your account. " : "";
    if (model.kept) return notInAccount + KEPT_HERE;
    return (
      notInAccount +
      NOT_KEPT +
      (model.source === "chat" ? "Use the button in the chat again" : "Open it again") +
      " if you close this page."
    );
  }

  function paymentInWords(model) {
    var pence = Math.round(model.boxes.box5 * 100);
    if (pence === 0) return "Nothing to pay or reclaim";
    var amount = model.formatBox("box5", Math.abs(model.boxes.box5));
    return amount + (pence > 0 ? " to pay to HMRC" : " to reclaim from HMRC");
  }

  // Why the return cannot be filed from here as it is, as HTML, or "" when it can.
  function whyNot(model) {
    if (model.refusal) return "<p>" + model.esc(model.refusal) + "</p>";
    if (!model.differences.length) return "";
    var askAgain = "Ask the assistant for the VAT return again before you file.";
    var figures = model.differences.map(function (one) {
      return { box: one.box.box, chat: model.formatBox(one.box.name, one.chat), here: model.formatBox(one.box.name, one.here) };
    });
    // Two figures that differ by pence in a box of whole pounds would print the same.
    model.differences.forEach(function (one, n) {
      if (figures[n].chat === figures[n].here) figures[n].chat = model.formatMoney(one.chat);
    });
    if (figures.length === 1) {
      var only = figures[0];
      return (
        "<p>" +
        model.esc(
          "Your chat showed " +
            only.chat +
            " in box " +
            only.box +
            ". This page works out " +
            only.here +
            " from the same DIYA-GL book. " +
            askAgain,
        ) +
        "</p>"
      );
    }
    return (
      "<p>Your chat showed other figures in " +
      figures.length +
      " boxes than this page works out from the same DIYA-GL book.</p><ul>" +
      figures
        .map(function (one) {
          return "<li>" + model.esc("Box " + one.box + ": " + one.chat + " in your chat, " + one.here + " here") + "</li>";
        })
        .join("") +
      "</ul><p>" +
      askAgain +
      "</p>"
    );
  }

  function fileButton(model, place) {
    var why = whyNot(model);
    var describedBy = (why ? ["filing-view-why-not"] : []).concat(model.said ? ["filing-view-said"] : []).join(" ");
    return (
      '<button type="button" class="btn btn-primary filing-view-file" data-filing-file="' +
      place +
      '"' +
      (why ? " disabled" : "") +
      (describedBy ? ' aria-describedby="' + describedBy + '"' : "") +
      ">" +
      (model.isSample ? SAMPLE_BUTTON : FILE_BUTTON) +
      "</button>"
    );
  }

  function whatHappensNext(model) {
    if (model.isSample) {
      return "This is a sample. It cannot be filed with HMRC. A test account can send it to HMRC's test service. Nothing has been sent.";
    }
    return "Next, DIY Accounting Submit opens to send this return to HMRC. You check it once more there. Nothing has been sent.";
  }

  function linesButtonWords(count, isOpen) {
    if (isOpen) return count === 1 ? "Hide the line" : "Hide the lines";
    return count === 1 ? "See the line" : "See the " + count.toLocaleString("en-GB") + " lines";
  }

  function boxHtml(model, box) {
    var esc = model.esc;
    var lines = model.lines[box.name] || [];
    return (
      '<li class="filing-view-box' +
      (box.box === 3 || box.box === 5 ? " is-total" : "") +
      '" data-filing-box="' +
      box.name +
      '"><p class="filing-view-box-row"><span class="box-chip" aria-hidden="true">' +
      box.box +
      '</span><span class="filing-view-box-label" id="filing-label-' +
      box.name +
      '"><span class="sr-only">Box ' +
      box.box +
      ": </span>" +
      esc(box.label) +
      '</span> <span class="filing-view-box-amount">' +
      esc(model.formatBox(box.name, model.boxes[box.name])) +
      "</span></p>" +
      (lines.length
        ? '<button type="button" class="filing-view-lines-btn" aria-expanded="' +
          String(!!model.openLines[box.name]) +
          '" aria-controls="filing-lines-' +
          box.name +
          '" aria-describedby="filing-label-' +
          box.name +
          '" data-filing-lines="' +
          box.name +
          '">' +
          linesButtonWords(lines.length, !!model.openLines[box.name]) +
          '</button><div id="filing-lines-' +
          box.name +
          '" class="filing-view-lines"' +
          (model.openLines[box.name] ? ">" + linesTable(model, box) : " hidden>") +
          "</div>"
        : "") +
      "</li>"
    );
  }

  function linesTable(model, box) {
    var esc = model.esc;
    var lines = model.lines[box.name];
    var sum = lines.reduce(function (total, line) {
      return total + Math.round(line.contributes * 100);
    }, 0);
    return (
      '<table class="filing-view-table" aria-labelledby="filing-label-' +
      box.name +
      '"><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col" class="num">Amount in the box</th></tr></thead><tbody>' +
      lines
        .map(function (line) {
          return (
            "<tr><td>" +
            esc(model.formatDate(line.date)) +
            "</td><td>" +
            esc(line.counterparty || line.reference || line.entryNumber) +
            '</td><td class="num">' +
            esc(model.formatMoney(line.contributes)) +
            "</td></tr>"
          );
        })
        .join("") +
      '</tbody><tfoot><tr><th scope="row" colspan="2">Total' +
      (box.wholePounds ? ", which the box shows in whole pounds" : "") +
      '</th><td class="num">' +
      esc(model.formatMoney(sum / 100)) +
      "</td></tr></tfoot></table>"
    );
  }

  function headHtml(model) {
    return (
      '<div class="filing-view-head"><h2 id="filing-view-heading" tabindex="-1">Check your VAT return</h2>' +
      '<p class="filing-view-who"><strong>' +
      model.esc(model.business) +
      "</strong>" +
      (model.period ? '<span class="filing-view-comma">, </span><span>' + model.esc(model.period) + "</span>" : "") +
      "</p></div>"
    );
  }

  function openBookHtml() {
    return '<p><button type="button" class="btn" data-filing-open-book>Open the DIYA-GL book</button></p>';
  }

  /** The page while the return is worked out. */
  function renderBusy(model) {
    return (
      '<section class="filing-view" aria-labelledby="filing-view-heading">' +
      headHtml(model) +
      '<p class="filing-view-source" role="status">Working out your VAT return…</p></section>'
    );
  }

  /** The page for a book that has no VAT return for the period, with the reason. */
  function renderNoReturn(model) {
    return (
      '<section class="filing-view" aria-labelledby="filing-view-heading">' +
      headHtml(model) +
      '<p class="filing-view-note">' +
      model.esc(model.reason) +
      "</p>" +
      openBookHtml() +
      "</section>"
    );
  }

  /**
   * The filing view.
   * @param {object} model - business, period (in words), boxes and lines as the engine's
   *   deriveVatReturn gives them, boxList (the engine's nine boxes), source (a key of CAME_FROM),
   *   kept, hasOtherCopy, fromAssistant, isSample, openLines (the
   *   boxes whose lines are open, by name, which bind keeps up to date), differences (the
   *   boxes in which the chat showed another figure: { box, chat, here }), asks (the book does not
   *   cover some days, and no one has said what they held), said (the person's answer about them, or
   *   ""), leftOut (the lines in no box, as HTML), refusal, canCopyLink, and the formatters esc,
   *   formatBox, formatMoney, formatDate
   */
  function render(model) {
    return (
      '<section class="filing-view' +
      (model.asks ? " is-asking" : "") +
      '" aria-labelledby="filing-view-heading">' +
      headHtml(model) +
      (model.asks ? "" : actHtml(model)) +
      '<p class="filing-view-source">' +
      CAME_FROM[model.source] +
      "</p>" +
      (model.asks ? '<div class="filing-view-asks"></div>' : boxesHtml(model)) +
      moreHtml(model) +
      "</section>"
    );
  }

  function actHtml(model) {
    var why = whyNot(model);
    return (
      '<div class="filing-view-act"><p class="filing-view-amount">' +
      model.esc(paymentInWords(model)) +
      "</p>" +
      (why ? '<div class="filing-view-note" id="filing-view-why-not">' + why + "</div>" : "") +
      fileButton(model, "first") +
      '<p class="filing-view-status" role="status"></p><p>' +
      whatHappensNext(model) +
      "</p></div>"
    );
  }

  function boxesHtml(model) {
    return (
      '<div class="filing-view-figures">' +
      (model.said
        ? '<div class="filing-view-said"><p id="filing-view-said" tabindex="-1">' +
          model.esc(model.said) +
          '</p><button type="button" class="btn" data-filing-ask-again>Change that answer</button></div>'
        : "") +
      '<ol class="filing-view-boxes" aria-label="The nine boxes of the VAT return">' +
      model.boxList
        .map(function (box) {
          return boxHtml(model, box);
        })
        .join("") +
      "</ol>" +
      model.leftOut +
      "</div>" +
      '<div class="filing-view-again">' +
      fileButton(model, "again") +
      '<p class="filing-view-status" role="status"></p></div>' +
      '<div class="filing-view-needs"></div>'
    );
  }

  function wrongFigureHtml(model) {
    return (
      "<h3>Is a figure wrong?</h3><p>The boxes come from your records, so change the line that is wrong. " +
      (model.fromAssistant ? "Change it in your chat and ask for a new link, or change it here." : "Change it here.") +
      "</p>"
    );
  }

  function moreHtml(model) {
    return (
      '<div class="filing-view-more">' +
      (model.asks ? "" : wrongFigureHtml(model)) +
      openBookHtml() +
      "<h3>Where this DIYA-GL book is</h3><p>" +
      whereTheBookIs(model) +
      "</p>" +
      (model.hasOtherCopy
        ? "<p>This browser also held a different copy of this DIYA-GL book. That copy is still in the list on the start page.</p>"
        : "") +
      (model.source === "account" || model.source === "account-now" ? "" : downloadHtml()) +
      (model.fromAssistant ? insideAnAppHtml(model) : "") +
      "</div>"
    );
  }

  function downloadHtml() {
    return '<p><button type="button" class="btn" data-filing-download>Download the DIYA-GL book</button></p>';
  }

  function insideAnAppHtml(model) {
    return (
      "<h3>Opened inside the Claude or ChatGPT app?</h3>" +
      (model.canCopyLink
        ? "<p>If the sign-in does not open there, copy the link and open it in Safari, Chrome or another browser. " +
          "Anyone with the link can read this DIYA-GL book.</p>" +
          '<p><button type="button" class="btn" data-filing-copy-link>Copy the link</button></p>' +
          '<p class="filing-view-status" role="status" id="filing-view-copied"></p>'
        : "<p>Download the DIYA-GL book and open the file in Safari, Chrome or another browser.</p>" + downloadHtml())
    );
  }

  /**
   * Answers the presses of a drawn filing view.
   * @param {HTMLElement} root
   * @param {object} model - as render takes it
   * @param {object} host - file(status), openBook(), download(), copyLink() (resolves whether the
   *   link was copied), addNeeds(parent), which writes what Submit needs before it files, ask(parent),
   *   which draws the question about the days that the book does not cover, and askAgain()
   */
  function bind(root, model, host) {
    bindOpenBook(root, host);
    if (model.asks) host.ask(root.querySelector(".filing-view-asks"));
    else host.addNeeds(root.querySelector(".filing-view-needs"));
    each(root, "[data-filing-ask-again]", function (button) {
      button.addEventListener("click", host.askAgain);
    });
    each(root, "[data-filing-file]", function (button) {
      button.addEventListener("click", function () {
        var status = button.parentNode.querySelector(".filing-view-status");
        var buttons = Array.from(root.querySelectorAll("[data-filing-file]"));
        buttons.forEach(function (one) {
          one.disabled = true;
        });
        status.textContent = "Opening your VAT return on DIY Accounting Submit…";
        host.file().catch(function (error) {
          status.textContent = error && error.message ? error.message : String(error);
          buttons.forEach(function (one) {
            one.disabled = false;
          });
          button.focus();
        });
      });
    });
    each(root, "[data-filing-lines]", function (button) {
      button.addEventListener("click", function () {
        var name = button.getAttribute("data-filing-lines");
        var panel = document.getElementById("filing-lines-" + name);
        var box = model.boxList.filter(function (one) {
          return one.name === name;
        })[0];
        var isOpen = panel.hidden;
        if (isOpen && !panel.firstChild) panel.innerHTML = linesTable(model, box);
        panel.hidden = !isOpen;
        model.openLines[name] = isOpen;
        button.setAttribute("aria-expanded", String(isOpen));
        button.textContent = linesButtonWords(model.lines[name].length, isOpen);
      });
    });
    each(root, "[data-filing-download]", function (button) {
      button.addEventListener("click", host.download);
    });
    each(root, "[data-filing-copy-link]", function (button) {
      button.addEventListener("click", function () {
        host.copyLink().then(function (copied) {
          document.getElementById("filing-view-copied").textContent = copied
            ? "The link is copied. Paste it in the address bar of the other browser."
            : "The link was not copied. Download the DIYA-GL book and open the file in Safari, Chrome or another browser.";
        });
      });
    });
  }

  function bindOpenBook(root, host) {
    each(root, "[data-filing-open-book]", function (button) {
      button.addEventListener("click", host.openBook);
    });
  }

  function each(root, selector, work) {
    Array.prototype.forEach.call(root.querySelectorAll(selector), work);
  }

  // ============================== a link that opens no book ==============================

  // kind: "stopped" for a saved book's link past its time, "damaged" for one that is cut, "unavailable"
  // when Submit does not answer, and "browser" for one that cannot expand the link.
  var FAILURES = {
    stopped: {
      heading: "This link has stopped working",
      text:
        "A link to a saved DIYA-GL book works for 15 minutes. Go back to the chat and ask for your VAT return again, " +
        "or open the book in your account. Nothing has been filed.",
    },
    damaged: {
      heading: "This link is not complete",
      text:
        "Part of the link is missing. Go back to the chat and press the button again. If it fails again, " +
        "download the DIYA-GL book from the chat and open the file here.",
    },
    unavailable: {
      heading: "Your DIYA-GL book could not be fetched",
      text: "Check your connection, then try again.",
      button: '<button type="button" class="btn btn-primary" data-link-retry>Try again</button>',
    },
    browser: {
      heading: "This browser cannot open the link",
      text: "Copy the link and open it in an up-to-date Safari, Chrome, Edge or Firefox.",
      button: '<button type="button" class="btn btn-primary" data-link-copy>Copy the link</button>',
    },
  };

  /**
   * The panel that stands in place of the page when the link opens no book.
   * @param {string} kind
   * @param {string} accountUrl - where the person's account opens the same view
   * @param {function(string): string} esc
   */
  function renderFailure(kind, accountUrl, esc) {
    var failure = FAILURES[kind];
    var button =
      kind === "stopped"
        ? '<a class="btn btn-primary" data-link-account href="' + esc(accountUrl) + '">Open it in your account</a>'
        : failure.button;
    return (
      '<section class="link-failure" aria-labelledby="link-failure-heading">' +
      '<h2 id="link-failure-heading" tabindex="-1">' +
      failure.heading +
      "</h2><p>" +
      failure.text +
      "</p>" +
      (button ? "<p>" + button + "</p>" : "") +
      '<p class="filing-view-status" role="status" id="link-failure-status"></p>' +
      '<p><input type="file" id="link-failure-file" class="sr-only" tabindex="-1" aria-label="A DIYA-GL book file" accept=".xlsx,.zip,.json,.xhtml,.html,.xml" />' +
      '<button type="button" class="btn" id="open-missing-file">Open a DIYA-GL book file</button></p>' +
      "</section>"
    );
  }

  /**
   * @param {HTMLElement} root
   * @param {object} host - retry(), copyAddress() (resolves whether it was copied), openFile(file)
   */
  function bindFailure(root, host) {
    var picker = root.querySelector("#link-failure-file");
    root.querySelector("#open-missing-file").addEventListener("click", function () {
      picker.click();
    });
    picker.addEventListener("change", function () {
      if (picker.files && picker.files[0]) host.openFile(picker.files[0]);
      picker.value = "";
    });
    each(root, "[data-link-retry]", function (button) {
      button.addEventListener("click", host.retry);
    });
    each(root, "[data-link-copy]", function (button) {
      button.addEventListener("click", function () {
        host.copyAddress().then(function (copied) {
          document.getElementById("link-failure-status").textContent = copied
            ? "The link is copied. Paste it in the address bar of the other browser."
            : "The link was not copied. Copy it from this browser's address bar.";
        });
      });
    });
  }

  global.DiyaGlFilingView = {
    VIEW: "file-vat",
    renderBusy: renderBusy,
    renderNoReturn: renderNoReturn,
    render: render,
    bind: bind,
    bindOpenBook: bindOpenBook,
    renderFailure: renderFailure,
    bindFailure: bindFailure,
  };
})(window);
