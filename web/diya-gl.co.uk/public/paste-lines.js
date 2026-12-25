// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/paste-lines.js
// Rows copied from a spreadsheet and pasted into the entries grid's add row: the clipboard's text
// as rows of cells, each cell matched to a column of the grid and read as that column's value, and
// the preview of what the rows become. The page gives the columns and the readers; nothing here
// changes a book.

(function (global) {
  "use strict";

  // The words that people head a column with, beside the grid's own heading.
  var HEADINGS = {
    date: ["posting date", "invoice date", "transaction date"],
    account: ["account code", "account number", "category", "nominal", "nominal code"],
    documentReference: ["ref", "invoice", "invoice number", "invoice no", "receipt", "receipt number"],
    detail: ["details", "name", "customer", "customer name", "supplier", "supplier name", "description", "payee"],
    amount: ["total", "value", "gross"],
    code: ["bank code"],
    paymentMethod: ["paid", "payment", "payment method"],
    vatCode: ["vat rate", "tax code"],
    net: ["net amount"],
    vat: ["vat amount"],
    gross: ["gross amount", "amount", "total"],
    employee: ["name", "employee name"],
    incomeTax: ["paye", "tax"],
    employeeNI: ["employee national insurance"],
    employerNI: ["employer national insurance"],
  };

  // Excel, Google Sheets and Numbers all put a tab between cells and a line end between rows, and
  // put quotes round a cell that holds either, with a quote inside it doubled.
  function rowsOf(text) {
    var rows = [];
    var row = [];
    var cell = "";
    var isQuoted = false;
    var source = String(text || "").replace(/\r\n?/g, "\n");
    function endCell() {
      row.push(cell.replace(/\s+/g, " ").trim());
      cell = "";
    }
    function endRow() {
      endCell();
      if (row.join("") !== "") rows.push(row);
      row = [];
    }
    for (var i = 0; i < source.length; i++) {
      var character = source[i];
      if (isQuoted) {
        if (character !== '"') cell += character;
        else if (source[i + 1] === '"') cell += source[++i];
        else isQuoted = false;
      } else if (character === '"' && cell === "" && source.indexOf('"', i + 1) !== -1) isQuoted = true;
      else if (character === "\t") endCell();
      else if (character === "\n") endRow();
      else cell += character;
    }
    endRow();
    return rows;
  }

  // One cell of words goes into the box it is pasted in, as ever.
  function isRows(text) {
    var rows = rowsOf(text);
    return rows.length > 1 || (rows.length === 1 && rows[0].length > 1);
  }

  function plainWords(text) {
    return String(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  // The column each cell of the first row heads, when two or more of them head one; otherwise null.
  function headedColumns(cells, columns) {
    var taken = [];
    var headed = cells.map(function (cell) {
      var words = plainWords(cell);
      if (words === "") return null;
      function isFree(column) {
        return taken.indexOf(column.id) === -1;
      }
      var byOwnHeading = columns.filter(function (column) {
        return isFree(column) && plainWords(column.head) === words;
      })[0];
      var match =
        byOwnHeading ||
        columns.filter(function (column) {
          return isFree(column) && (HEADINGS[column.id] || []).indexOf(words) !== -1;
        })[0];
      if (!match) return null;
      taken.push(match.id);
      return match;
    });
    return taken.length >= 2 ? headed : null;
  }

  // The choices a cell names, by their value or their label, or else by the words of a label with
  // no code, such as "Bank charges paid" for "Bank charges paid (B)".
  function choicesOf(text, options) {
    var words = plainWords(text);
    function named(namesOf) {
      return options.filter(function (option) {
        return namesOf(option).some(function (name) {
          return name !== "" && plainWords(name) === words;
        });
      });
    }
    var whole = named(function (option) {
      return [String(option.value), String(option.label)];
    });
    if (whole.length) return whole;
    return named(function (option) {
      return [String(option.label).replace(" (" + option.value + ")", "")];
    });
  }

  function readCell(column, text, values, readers) {
    if (column.id === "date") return readers.date(text);
    if (column.figure) {
      if (text === "") return column.id === "amount" ? { problem: "There is no amount." } : { value: null };
      return readers.figure(text);
    }
    var options = readers.options(column, values);
    if (!options) return { value: text };
    if (text === "") {
      var standing = readers.standing(column, values);
      return standing === null ? { problem: "There is no " + column.head.toLowerCase() + "." } : { value: standing };
    }
    var asked = text;
    if (column.id === "vatCode") asked = readers.vatWords(text);
    if (column.id === "account") asked = readers.accountWords(text);
    var choices = choicesOf(asked, options);
    if (column.id === "account" && choices.length > 1) {
      return { problem: "“" + text + "” is the name of " + choices.length + " accounts. Paste the code of one." };
    }
    return choices.length
      ? { value: choices[0].value }
      : { problem: "“" + text + "” is not a choice of " + column.head.toLowerCase().replace(/\bvat\b/g, "VAT") + " here." };
  }

  /**
   * What pasted text becomes in one journal's grid.
   * @param {string} text - the clipboard's text
   * @param {Array<{id: string, head: string, figure?: boolean}>} columns - the grid's columns, in order
   * @param {Object} readers - date, figure, options, standing, vatWords, accountWords and finish, from the page
   * @returns {{headings: Array|null, unused: string[], rows: Array<{number: number, cells: Object, values: Object, entry: Object|null, problems: string[]}>}}
   */
  function plan(text, columns, readers) {
    var pasted = rowsOf(text);
    var headed = pasted.length ? headedColumns(pasted[0], columns) : null;
    var order = headed || columns;
    var body = headed ? pasted.slice(1) : pasted;
    var rows = body.map(function (cells, index) {
      var typed = {};
      var problems = [];
      cells.forEach(function (cell, at) {
        if (order[at]) typed[order[at].id] = cell;
        else if (!headed && cell !== "") problems.push("“" + cell + "” is past the last column.");
      });
      var values = {};
      columns.forEach(function (column) {
        var read = readCell(column, typed[column.id] || "", values, readers);
        if (read.problem) problems.push(read.problem);
        else values[column.id] = read.value;
      });
      var finished = problems.length ? null : readers.finish(values);
      if (finished && finished.problem) problems.push(finished.problem);
      return {
        number: index + (headed ? 2 : 1),
        cells: typed,
        values: finished && finished.values ? finished.values : values,
        entry: problems.length ? null : finished.entry,
        problems: problems,
      };
    });
    return {
      headings: headed,
      unused: headed
        ? pasted[0].filter(function (cell, at) {
            return !headed[at] && cell !== "";
          })
        : [],
      rows: rows,
    };
  }

  function linesWord(count) {
    return count + (count === 1 ? " line" : " lines");
  }

  // The preview: each row as the grid will show it, and a row that does not read as it was pasted,
  // with its reason. print turns a column's value into the grid's words.
  function previewHtml(planned, columns, journalLabel, print, esc) {
    var ready = planned.rows.filter(function (row) {
      return row.entry;
    }).length;
    var refused = planned.rows.length - ready;
    var said = [];
    if (planned.rows.length === 0) said.push("The rows hold headings and no lines.");
    if (refused > 0) {
      said.push(
        refused === 1
          ? "1 row does not read and is left out. Correct it in the spreadsheet and paste it again, or type it in."
          : refused + " rows do not read and are left out. Correct them in the spreadsheet and paste them again, or type them in.",
      );
    }
    said.push(
      planned.headings
        ? "The columns are matched by their headings."
        : "The columns are taken in the order of the grid: " +
            columns
              .map(function (column) {
                return column.head.toLowerCase().replace(/\bvat\b/g, "VAT");
              })
              .join(", ") +
            ". To leave a column out, copy the headings with the rows: the columns are then matched by them.",
    );
    if (planned.unused.length) said.push("Not used: " + planned.unused.join(", ") + ".");
    return (
      '<div class="paste-preview" role="dialog" aria-modal="true" aria-labelledby="paste-title" tabindex="-1"><div class="paste-box">' +
      '<h3 id="paste-title">Paste into ' +
      esc(journalLabel) +
      "</h3>" +
      said
        .map(function (sentence) {
          return "<p>" + esc(sentence) + "</p>";
        })
        .join("") +
      '<div class="paste-rows" role="region" aria-label="The pasted rows" tabindex="0"><table><thead><tr><th scope="col">Row</th>' +
      columns
        .map(function (column) {
          return '<th scope="col"' + (column.figure ? ' class="is-figure"' : "") + ">" + esc(column.head) + "</th>";
        })
        .join("") +
      "</tr></thead><tbody>" +
      planned.rows
        .map(function (row) {
          var cells = columns
            .map(function (column) {
              var words = row.entry ? print(column, row.values[column.id], row.values) : row.cells[column.id] || "";
              return "<td" + (column.figure ? ' class="is-figure"' : "") + ">" + esc(words) + "</td>";
            })
            .join("");
          var reason = row.entry
            ? ""
            : '<tr class="is-refused"><td></td><td colspan="' +
              columns.length +
              '"><span class="paste-reason">Left out. ' +
              esc(row.problems.join(" ")) +
              "</span></td></tr>";
          return (
            '<tr data-pasted-row="' +
            row.number +
            '"' +
            (row.entry ? "" : ' class="has-reason"') +
            '><th scope="row">' +
            row.number +
            "</th>" +
            cells +
            "</tr>" +
            reason
          );
        })
        .join("") +
      '</tbody></table></div><div class="paste-actions">' +
      (ready ? '<button type="button" class="btn btn-primary" data-paste-add>Add ' + linesWord(ready) + "</button>" : "") +
      '<button type="button" class="btn" data-paste-cancel>Cancel</button></div></div></div>'
    );
  }

  global.DiyaGlPasteLines = { rowsOf: rowsOf, isRows: isRows, plan: plan, previewHtml: previewHtml, linesWord: linesWord };
})(typeof window !== "undefined" ? window : globalThis);
