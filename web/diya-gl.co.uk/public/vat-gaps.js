// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/vat-gaps.js
//
// What a VAT return does not hold: the days of its period that are outside the DIYA-GL book's year,
// and the lines that are in no box. The engine's deriveVatReturn names both (notCovered, leftOut).
// Only the person knows whether the business sold or bought anything on those days, so a return that
// has such days is asked about before its boxes show and before it goes to Submit. The answer is one of
//   nothing was sold or bought, or the book's own lines for those days are all of them;
//   the rest is in another book or spreadsheet, whose lines for those days are then added;
//   the rest is not recorded, and nothing is filed.
// The hand-off carries the first two (submit-handoff.js notCovered).

(function (global) {
  "use strict";

  var POUNDS_BOXES = ["box6", "box7", "box8", "box9"];
  var RECORD_FIRST = "Record those days first, then load your records again.";

  function esc(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function linesInWords(count) {
    return count.toLocaleString("en-GB") + (count === 1 ? " line" : " lines");
  }

  function dayBeside(day, by) {
    var date = new Date(day + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + by);
    return date.toISOString().slice(0, 10);
  }

  // "1 to 30 April 2026", "1 February to 31 March 2026", or "1 April 2026" for one day.
  function daysInWords(gap) {
    var handoff = global.DiyaGlSubmitHandoff;
    if (gap.from === gap.to) return handoff.dateInWords(gap.from);
    if (gap.from.slice(0, 7) === gap.to.slice(0, 7)) return Number(gap.from.slice(8)) + " to " + handoff.dateInWords(gap.to);
    return handoff.periodInWords(gap.from, gap.to);
  }

  function whenInWords(notCovered) {
    return notCovered
      .map(function (gap) {
        return (gap.from === gap.to ? "on " : "from ") + daysInWords(gap);
      })
      .join(" or ");
  }

  function heldFor(notCovered) {
    return notCovered.reduce(function (count, gap) {
      return count + gap.lines;
    }, 0);
  }

  function gapInWords(gap, vat) {
    var date = global.DiyaGlSubmitHandoff.dateInWords;
    var isAfter = gap.to === vat.periodEnd;
    return (
      "This VAT period " +
      (isAfter ? "runs to " + date(vat.periodEnd) : "starts on " + date(vat.periodStart)) +
      ", and this DIYA-GL book " +
      (isAfter ? "ends on " + date(dayBeside(gap.from, -1)) : "starts on " + date(dayBeside(gap.to, 1))) +
      ". It holds " +
      (gap.lines === 0 ? "nothing" : linesInWords(gap.lines)) +
      " for " +
      daysInWords(gap) +
      "."
    );
  }

  /** The days that the book does not cover, in words, or "" for a period inside its year. */
  function statement(vat) {
    return vat.notCovered
      .map(function (gap) {
        return gapInWords(gap, vat);
      })
      .join(" ");
  }

  function wordsOf(notCovered) {
    var when = whenInWords(notCovered);
    var held = heldFor(notCovered);
    if (held === 0) {
      return {
        question: "Did the business sell or buy anything " + when + "?",
        complete: "No. Fill the boxes from this book.",
        elsewhere: "Yes, and it is in another DIYA-GL book or spreadsheet.",
        unrecorded: "Yes, and it is not recorded yet.",
        said: "You said that the business sold and bought nothing " + when + ".",
      };
    }
    return {
      question: (held === 1 ? "Is that line" : "Are those lines") + " everything that the business sold and bought " + when + "?",
      complete: "Yes. Fill the boxes from this book.",
      elsewhere: "No, and the rest is in another DIYA-GL book or spreadsheet.",
      unrecorded: "No, and the rest is not recorded yet.",
      said: "You said that this book has everything that the business sold and bought " + when + ".",
    };
  }

  // The lines dated on the days in question that name no VAT period, so that the return does not have them.
  function strayLines(vat) {
    return vat.leftOut.filter(function (line) {
      return isIn(vat.notCovered, line.date);
    });
  }

  function questionHtml(vat, id, format) {
    var words = wordsOf(vat.notCovered);
    function answer(name) {
      return '<button type="button" class="btn vat-gap-answer" data-vat-gap-answer="' + name + '">' + esc(words[name]) + "</button>";
    }
    return (
      '<div class="vat-gap" role="group" aria-labelledby="' +
      id +
      '-question" aria-describedby="' +
      id +
      '-statement"><p id="' +
      id +
      '-statement">' +
      esc(statement(vat)) +
      "</p>" +
      leftOutHtml({ leftOut: strayLines(vat) }, format) +
      '<p class="vat-gap-question" id="' +
      id +
      '-question" tabindex="-1">' +
      esc(words.question) +
      "</p>" +
      answer("complete") +
      answer("elsewhere") +
      '<div class="vat-gap-file" hidden><input type="file" class="sr-only" tabindex="-1" aria-label="The other DIYA-GL book or spreadsheet" accept=".xlsx,.zip,.json" />' +
      '<button type="button" class="btn btn-primary" data-vat-gap-choose>Choose that file</button></div>' +
      answer("unrecorded") +
      '<p class="vat-gap-status" role="status"></p></div>'
    );
  }

  /** The lines that are in no box, with the amount and the reason of each, or "" when there are none. */
  function leftOutHtml(vat, format) {
    var lines = vat.leftOut;
    if (!lines.length) return "";
    return (
      '<div class="vat-left-out"><p>' +
      (lines.length === 1 ? "This line is in no box:" : "These " + linesInWords(lines.length) + " are in no box:") +
      "</p><ul>" +
      lines
        .map(function (line) {
          return (
            "<li><span>" +
            esc(format.date(line.date) + ", " + (line.counterparty || line.entryNumber)) +
            '</span> <span class="vat-left-out-amount">' +
            esc(format.money(line.amount)) +
            '</span><span class="vat-left-out-reason">' +
            esc(line.reason.charAt(0).toUpperCase() + line.reason.slice(1)) +
            "</span></li>"
          );
        })
        .join("") +
      "</ul></div>"
    );
  }

  // ============================== the lines of another book ==============================

  function isoDay(value) {
    return (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
  }

  // The day by which a line belongs to a VAT period, as the engine counts it.
  function vatDayOf(line) {
    return isoDay(line["diya-gl:vatPeriodEnd"] || line.postingDate);
  }

  function isIn(gaps, day) {
    return gaps.some(function (gap) {
      return day >= gap.from && day <= gap.to;
    });
  }

  // A sale or purchase that both books have, as the workbook's own sheets for the next year's days
  // make a person enter it twice.
  function keyOf(line) {
    return [line.sourceJournalID, isoDay(line.postingDate), Math.round(line.amount * 100), line.documentType || ""].join("|");
  }

  function linesToAdd(otherLines, ownLines, gaps) {
    var held = {};
    ownLines.forEach(function (line) {
      if (isIn(gaps, vatDayOf(line))) held[keyOf(line)] = (held[keyOf(line)] || 0) + 1;
    });
    return otherLines.filter(function (line) {
      if (!isIn(gaps, isoDay(line.postingDate))) return false;
      if (!held[keyOf(line)]) return true;
      held[keyOf(line)] -= 1;
      return false;
    });
  }

  function refuseOther(own, other, gaps) {
    var date = global.DiyaGlSubmitHandoff.dateInWords;
    var ownNumber = String(own.entityInformation["diya-gl:vatNumber"] || "").replace(/\D/g, "");
    var otherNumber = String(other.entityInformation["diya-gl:vatNumber"] || "").replace(/\D/g, "");
    if (ownNumber && otherNumber && ownNumber !== otherNumber) {
      throw new Error(
        "That file is the records of " +
          other.entityInformation.organizationIdentifier +
          ", with another VAT registration number. Choose the file of this business.",
      );
    }
    var starts = isoDay(other.documentInfo.periodCoveredStart);
    var ends = isoDay(other.documentInfo.periodCoveredEnd);
    gaps.forEach(function (gap) {
      if (starts <= gap.from && ends >= gap.to) return;
      throw new Error(
        "That file runs from " +
          date(starts) +
          " to " +
          date(ends) +
          ", so it does not cover " +
          daysInWords(gap) +
          ". Choose another file.",
      );
    });
  }

  /**
   * The return with the lines that another book has for the days that this one does not cover.
   * @param {object} loaded - { engine, resources }
   * @param {{book: object, lines: object[]}} own
   * @param {object} vat - the engine's answer for own
   * @param {{book: object, lines: object[]}} other
   * @returns {Promise<{vat: object, added: number}>}
   */
  async function withOtherBook(loaded, own, vat, other) {
    refuseOther(own.book, other.book, vat.notCovered);
    var lines = linesToAdd(other.lines, own.lines, vat.notCovered);
    var rest = await loaded.engine.deriveVatReturn(other.book, lines, { periodEnd: vat.periodEnd, resources: loaded.resources });
    var both = {};
    Object.keys(vat.lines).forEach(function (name) {
      both[name] = vat.lines[name].concat(rest.lines[name]);
    });
    var boxes = {};
    ["box1", "box2", "box4"].forEach(function (name) {
      boxes[name] = Math.round((vat.boxes[name] + rest.boxes[name]) * 100) / 100;
    });
    boxes.box3 = Math.round((boxes.box1 + boxes.box2) * 100) / 100;
    boxes.box5 = Math.round((boxes.box3 - boxes.box4) * 100) / 100;
    POUNDS_BOXES.forEach(function (name) {
      boxes[name] = Math.round(
        both[name].reduce(function (sum, line) {
          return sum + Math.round(line.contributes * 100);
        }, 0) / 100,
      );
    });
    var hmrc = {
      vatDueSales: boxes.box1,
      vatDueAcquisitions: boxes.box2,
      totalVatDue: boxes.box3,
      vatReclaimedCurrPeriod: boxes.box4,
      netVatDue: boxes.box5,
      totalValueSalesExVAT: boxes.box6,
      totalValuePurchasesExVAT: boxes.box7,
      totalValueGoodsSuppliedExVAT: boxes.box8,
      totalAcquisitionsExVAT: boxes.box9,
    };
    var hmrcExact = {};
    Object.keys(vat.hmrcExact).forEach(function (id) {
      hmrcExact[id] = vat.hmrcExact[id] + rest.hmrcExact[id];
    });
    return {
      vat: Object.assign({}, vat, {
        boxes: boxes,
        hmrc: hmrc,
        hmrcExact: hmrcExact,
        lines: both,
        leftOut: vat.leftOut.concat(rest.leftOut),
        sideUnclear: vat.sideUnclear.concat(rest.sideUnclear),
      }),
      added: lines.filter(function (line) {
        return line.sourceJournalID === "sales" || line.sourceJournalID === "purchases";
      }).length,
    };
  }

  // ============================== the question ==============================

  function confirmed(notCovered, more) {
    return notCovered.map(function (gap) {
      return Object.assign({ from: gap.from, to: gap.to, lines: gap.lines, confirmed: true }, more);
    });
  }

  /**
   * Draws the question in an element and answers its presses.
   * @param {HTMLElement} parent
   * @param {object} ask - id, vat, own ({ book, lines }), loadEngine() (resolves { engine,
   *   resources }), format ({ date, money }), readFile(file) (resolves { book, lines }), and answered(answer), called with { vat, notCovered, said }: the return to show
   *   and file, the answer as the hand-off carries it, and the answer in words. kept, an object that
   *   outlives the drawing, holds what the person opened, so that a page drawn again shows it.
   */
  function mount(parent, ask) {
    var gaps = ask.vat.notCovered;
    parent.innerHTML = questionHtml(ask.vat, ask.id, ask.format);
    var status = parent.querySelector(".vat-gap-status");
    var file = parent.querySelector(".vat-gap-file");
    var picker = file.querySelector("input");
    var choose = parent.querySelector("[data-vat-gap-choose]");
    var elsewhere = parent.querySelector('[data-vat-gap-answer="elsewhere"]');
    var kept = ask.kept || {};

    function showFile(isShown) {
      kept.isFileShown = isShown;
      file.hidden = !isShown;
      elsewhere.setAttribute("aria-expanded", String(isShown));
    }

    function say(words) {
      kept.status = words;
      status.textContent = words;
    }
    showFile(!!kept.isFileShown);
    say(kept.status || "");

    parent.querySelector('[data-vat-gap-answer="complete"]').addEventListener("click", function () {
      ask.answered({ vat: ask.vat, notCovered: confirmed(gaps), said: wordsOf(gaps).said });
    });
    elsewhere.addEventListener("click", function () {
      say("");
      showFile(file.hidden);
      if (!file.hidden) choose.focus();
    });
    parent.querySelector('[data-vat-gap-answer="unrecorded"]').addEventListener("click", function () {
      showFile(false);
      say(RECORD_FIRST);
    });
    choose.addEventListener("click", function () {
      picker.click();
    });
    picker.addEventListener("change", function () {
      var chosen = picker.files && picker.files[0];
      picker.value = "";
      if (!chosen) return;
      say("Reading " + chosen.name + "…");
      choose.disabled = true;
      readOther(ask, chosen)
        .then(function (sum) {
          ask.answered({
            vat: sum.vat,
            notCovered: confirmed(gaps, { linesFromAnotherBook: sum.added }),
            said:
              "The boxes hold this DIYA-GL book and the " + linesInWords(sum.added) + " of " + chosen.name + " " + whenInWords(gaps) + ".",
          });
        })
        .catch(function (error) {
          say(error && error.message ? error.message : String(error));
          choose.disabled = false;
          choose.focus();
        });
    });
  }

  async function readOther(ask, chosen) {
    var answers = await Promise.all([ask.loadEngine(), ask.readFile(chosen)]);
    return withOtherBook(answers[0], ask.own, ask.vat, answers[1]);
  }

  /**
   * The question in a dialog of its own, for a button that files with no figures beside it.
   * Resolves the answer, or null when the person leaves it.
   */
  function askInDialog(ask) {
    return new Promise(function (resolve) {
      var answer = null;
      var ui = global.DiyaGlFilingDialog;
      var dialog = ui.open("vat-gap-dialog", "Before you file", function () {
        resolve(answer);
      });
      var place = ui.add(dialog.box, "div", "");
      mount(
        place,
        Object.assign({}, ask, {
          answered: function (given) {
            answer = given;
            dialog.close();
          },
        }),
      );
      var row = ui.add(dialog.box, "div", "", { class: "filing-dialog-buttons" });
      ui.add(row, "button", "Cancel", { type: "button", class: "btn" }).addEventListener("click", dialog.close);
      place.querySelector(".vat-gap-question").focus();
    });
  }

  global.DiyaGlVatGaps = {
    statement: statement,
    leftOutHtml: leftOutHtml,
    withOtherBook: withOtherBook,
    mount: mount,
    askInDialog: askInDialog,
  };
})(typeof window !== "undefined" ? window : globalThis);
