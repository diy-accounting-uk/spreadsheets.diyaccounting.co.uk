// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/statement-and-journal.js
// Two dialogs that add lines to a book: a bank statement read from the bank's own file, and a
// journal of two or more lines that balance. The engine reads the statement, checks its balance
// and finds the lines that the book already holds (app/lib/statement-import.js); this file shows
// what it found, and the person takes or leaves each line. The page gives each dialog a host: its
// state, its readers of dates and amounts, and the one way it commits a change. The file is read
// in this browser and goes nowhere.

(function (global) {
  "use strict";

  var STATEMENT_FILES = ".csv,.txt,.xlsx,.ofx,.qfx,.qif,.xml,.sta,.mt940";
  var FORMATS = "CSV, Excel (.xlsx), OFX, QIF, CAMT.053 or MT940";
  var FIRST_ROWS = 2;

  var ACCOUNT_GROUPS = [
    ["sales", "Sales"],
    ["purchases", "Purchases"],
    ["capital", "Capital"],
    ["assets", "Assets"],
    ["liabilities", "Liabilities"],
  ];

  // The dialogs that a product's book has a place for. The Self Employed and Company workbooks
  // keep bank books, and the Company's trial balance alone takes a journal.
  function offered(manifest) {
    var windows = [];
    if (manifest.id === "ltd") windows.push({ id: "journal", label: "Add a journal" });
    if (manifest.id === "ltd" || manifest.id === "se") windows.push({ id: "statement", label: "Import a bank statement" });
    return windows;
  }

  function linesWord(count) {
    return count + (count === 1 ? " line" : " lines");
  }

  function open(id, host) {
    var titles = { journal: "Add a journal", statement: "Import a bank statement" };
    var dialog = global.DiyaGlFilingDialog.open("entry-window", titles[id], host.returnFocus);
    if (host.isExample()) {
      var ui = global.DiyaGlFilingDialog;
      ui.add(
        dialog.box,
        "p",
        "This is an example, so it takes no " +
          (id === "journal" ? "journal" : "bank statement") +
          ". Start a new book from the File menu, or open your own, and add it there.",
      );
      closeButton(dialog);
      return;
    }
    if (id === "journal") openJournal(dialog, host);
    else openStatement(dialog, host);
  }

  function closeButton(dialog) {
    var row = global.DiyaGlFilingDialog.add(dialog.box, "div", "", { class: "filing-dialog-buttons" });
    var close = global.DiyaGlFilingDialog.add(row, "button", "Close", { type: "button", class: "btn" });
    close.addEventListener("click", dialog.close);
    close.focus();
  }

  function closedPeriodWords(filing, host) {
    return "It is in " + host.periodInWords(filing.periodStart, filing.periodEnd) + ", which a filing has closed.";
  }

  // ============================== the bank statement ==============================

  function openStatement(dialog, host) {
    var ui = global.DiyaGlFilingDialog;
    var box = dialog.box;
    box.parentNode.classList.add("is-wide");
    ui.add(box, "p", "Download the statement from your bank as " + FORMATS + ". It is read in this browser and is not uploaded.");
    var account = ui.field(box, "Bank account", "statement-account", "select");
    var bank = ui.field(box, "Bank", "statement-bank", "select");
    var file = ui.field(box, "Statement file", "statement-file", "text");
    file.type = "file";
    file.accept = STATEMENT_FILES;
    var said = ui.add(box, "div", "", { id: "statement-said", role: "status" });
    var dates = ui.add(box, "fieldset", "", { id: "statement-dates", class: "statement-dates" });
    dates.hidden = true;
    var balances = ui.add(box, "div", "", { id: "statement-balances" });
    balances.hidden = true;
    var opening = ui.field(balances, "Opening balance on the statement", "statement-opening", "decimal");
    var closing = ui.field(balances, "Closing balance on the statement", "statement-closing", "decimal");
    var found = ui.add(box, "div", "", { id: "statement-lines" });
    var full = ui.add(box, "div", "", { id: "statement-full", role: "status" });
    var pressed = ui.buttons(box, { id: "statement-cancel", text: "Cancel" }, { id: "statement-add", text: "Add the lines" });
    pressed.dismiss.addEventListener("click", dialog.close);
    pressed.act.disabled = true;

    var accounts = host.book().accounts.bank;
    Object.keys(accounts)
      .sort()
      .forEach(function (code) {
        ui.add(account, "option", code + " \u2014 " + accounts[code].accountMainDescription, { value: code });
      });
    ui.add(bank, "option", "Another bank, or not sure", { value: "" });

    var input = null;
    var proposal = null;
    var readCount = 0;
    var dateOrder = null;

    host.engine().then(function (engine) {
      engine.BANK_STATEMENT_PRESETS.forEach(function (preset) {
        ui.add(bank, "option", preset.name, { value: preset.id });
      });
    });

    function say(sentences, isProblem) {
      said.replaceChildren();
      sentences.forEach(function (sentence) {
        ui.add(said, "p", sentence, isProblem ? { class: "filing-dialog-message" } : {});
      });
    }

    function clear() {
      proposal = null;
      found.replaceChildren();
      full.replaceChildren();
      pressed.act.disabled = true;
      pressed.act.textContent = "Add the lines";
      pressed.act.hidden = false;
      pressed.dismiss.textContent = "Cancel";
    }

    function takeFile() {
      var chosen = file.files[0];
      input = null;
      opening.value = "";
      closing.value = "";
      balances.hidden = true;
      dates.hidden = true;
      dateOrder = null;
      clear();
      say([]);
      if (!chosen) return;
      var mine = ++readCount;
      readFile(chosen, host)
        .then(function (read) {
          if (mine !== readCount) return;
          input = read;
          propose();
        })
        .catch(function (error) {
          if (mine === readCount) say([unreadable(error)], true);
        });
    }

    function propose() {
      if (!input) return;
      clear();
      var typed = {};
      var wrong = [];
      [
        ["openingBalance", opening],
        ["closingBalance", closing],
      ].forEach(function (pair) {
        var text = pair[1].value.trim();
        if (text === "") return;
        var amount = host.parseAmount(text);
        if (amount === null) wrong.push("\u201c" + text + "\u201d is not an amount.");
        else typed[pair[0]] = amount;
      });
      if (wrong.length) {
        say(wrong, true);
        return;
      }
      var mine = ++readCount;
      global.DiyaGlEdits.proposeStatement(
        host.book(),
        host.lines(),
        input,
        Object.assign(
          { bankAccountID: account.value },
          bank.value ? { preset: bank.value } : {},
          dateOrder ? { dateOrder: dateOrder } : {},
          typed,
        ),
      )
        .then(function (result) {
          if (mine !== readCount) return;
          if (result.dateOrderQuestion) {
            askDateOrder(result.dateOrderQuestion);
            return;
          }
          proposal = result;
          show();
        })
        .catch(function (error) {
          if (mine === readCount) say([unreadable(error)], true);
        });
    }

    // The file's dates read day first and month first alike, so the person says which, from one of
    // its own dates shown both ways. The answer stays in sight, and can change.
    function askDateOrder(question) {
      say(["The dates in " + input.fileName + " can be read two ways. Nothing is read until you say which."], false);
      dates.replaceChildren();
      ui.add(dates, "legend", "What day is " + question.example + ", on line " + question.line + " of the file?");
      question.choices.forEach(function (choice) {
        var label = ui.add(dates, "label", "", { class: "statement-match" });
        var radio = ui.add(label, "input", "", { type: "radio", name: "statement-date-order", value: choice.dateOrder });
        ui.add(label, "span", host.dateInWords(choice.date) + (choice.dateOrder === "dmy" ? ", the day first" : ", the month first"));
        radio.addEventListener("change", function () {
          dateOrder = choice.dateOrder;
          propose();
        });
      });
      dates.hidden = false;
    }

    function show() {
      var statement = proposal.statement;
      var sentences = [
        linesWord(statement.rows.length) +
          " read from " +
          input.fileName +
          ", " +
          host.periodInWords(statement.from, statement.to) +
          ". " +
          (proposal.balanceCheck.state === "agrees" ? "The opening balance and the lines come to the closing balance, " : "") +
          (proposal.balanceCheck.state === "agrees" ? host.fmtMoney(proposal.balanceCheck.closingBalance) + "." : ""),
      ];
      proposal.unreadRows.forEach(function (row) {
        sentences.push(
          "Line " +
            row.line +
            " of the file was not read: \u201c" +
            row.text +
            "\u201d is not " +
            (row.what === "date" ? "a date." : "an amount."),
        );
      });
      var isUnchecked = proposal.balanceCheck.state !== "agrees";
      if (isUnchecked) {
        sentences.push(proposal.balanceCheck.message + " Nothing is added until they agree.");
        balances.hidden = false;
        var known = proposal.balanceCheck;
        if (opening.value === "" && known.openingBalance !== undefined) opening.value = known.openingBalance.toFixed(2);
        if (closing.value === "" && known.closingBalance !== undefined) closing.value = known.closingBalance.toFixed(2);
      }
      var fresh = proposal.rows.filter(function (row) {
        return row.line && !row.leftOut;
      });
      if (!isUnchecked && fresh.length === 0) sentences.push("Every line is in your records already, or is left out. Nothing is added.");
      say(sentences, false);
      if (proposal.rows.length) drawRows();
      if (!isUnchecked && fresh.length === 0) {
        pressed.act.hidden = true;
        pressed.dismiss.textContent = "Close";
      }
      countTaken();
    }

    function drawRows() {
      var scroller = ui.add(found, "div", "", {
        "class": "statement-rows",
        "role": "region",
        "tabindex": "0",
        "aria-label": "The statement's lines",
      });
      var table = ui.add(scroller, "table");
      var head = ui.add(ui.add(table, "thead"), "tr");
      ["Add", "Date", "Detail", "Code", "Paid in", "Paid out"].forEach(function (word) {
        ui.add(head, "th", word, Object.assign({ scope: "col" }, /^Paid/.test(word) ? { class: "is-figure" } : {}));
      });
      var body = ui.add(table, "tbody");
      proposal.rows.forEach(function (row, index) {
        var takes = !!row.line && !row.leftOut;
        var note = "";
        if (row.leftOut) note = "Left out. " + leftOutWords(row);
        else if (row.possiblyHeld) note = heldWords(row.possiblyHeld) + " Tick this line when it is another payment.";
        var drawn = ui.add(body, "tr", "", { "data-statement-row": String(index + 1) });
        if (note) drawn.className = "has-reason";
        var words = host.fmtDate(row.date) + ", " + row.description;
        var first = ui.add(drawn, "td");
        if (takes) {
          row.box = ui.add(first, "input", "", { "type": "checkbox", "aria-label": "Add " + words });
          row.box.checked = !row.possiblyHeld;
          row.box.addEventListener("change", countTaken);
        }
        ui.add(drawn, "td", host.fmtDate(row.date));
        ui.add(drawn, "td", row.description, { class: "statement-detail" });
        var code = ui.add(drawn, "td");
        if (takes) {
          row.code = ui.add(code, "select", "", { "aria-label": "Code for " + words });
          host.bankCodes(account.value, row.line.debitCreditCode).forEach(function (choice) {
            ui.add(row.code, "option", choice.label, { value: choice.value });
          });
          row.code.value = row.line["diya-gl:bankCode"];
        }
        ui.add(drawn, "td", row.amount >= 0 ? host.fmtMoney(row.amount) : "", { "class": "is-figure", "data-label": "Paid in" });
        ui.add(drawn, "td", row.amount < 0 ? host.fmtMoney(-row.amount) : "", { "class": "is-figure", "data-label": "Paid out" });
        if (note) {
          var under = ui.add(body, "tr", "", { class: "is-reason" });
          ui.add(under, "td");
          ui.add(under, "td", note, { colspan: "5" });
        }
        if (row.settles) {
          drawn.className = "has-reason";
          drawMatch(ui.add(body, "tr", "", { class: "is-reason" }), row);
        }
      });
    }

    // What the line may pay, with a tick of its own. It stands ticked when the bank's text names the
    // customer or the invoice. An amount alone fits any customer who owes it, so the person says.
    function drawMatch(under, row) {
      ui.add(under, "td");
      var label = ui.add(ui.add(under, "td", "", { colspan: "5" }), "label", "", { class: "statement-match" });
      row.match = ui.add(label, "input", "", { type: "checkbox" });
      row.match.checked = row.isNamed;
      var things = row.settles
        .map(function (one) {
          return [one.name, one.reference, host.fmtMoney(one.amount)].filter(Boolean).join(", ");
        })
        .join(" and ");
      ui.add(
        label,
        "span",
        row.isNamed
          ? "It pays " + things + "."
          : "Does it pay " +
              things +
              "? " +
              (row.paidBy
                ? "Your records hold " + row.paidBy + ", which may have paid it."
                : "The amount agrees, and the bank's words do not say.") +
              " Tick when it does.",
      );
      function follow() {
        row.match.disabled = !row.box.checked || !global.DiyaGlEdits.codeSettles(row.code.value);
        if (row.match.disabled) row.match.checked = false;
      }
      row.box.addEventListener("change", follow);
      row.code.addEventListener("change", follow);
      follow();
    }

    // The line of the records beside the one of the file, for the person to say whether they are one.
    function heldWords(entryNumber) {
      var held = host.lines().filter(function (line) {
        return line.entryNumber === entryNumber;
      })[0];
      return (
        "It may be in your records already: " +
        [entryNumber, host.fmtDate(held.postingDate), held.detailComment, host.fmtMoney(held.amount)].join(", ") +
        (held.debitCreditCode === "D" ? " in." : " out.")
      );
    }

    function leftOutWords(row) {
      if (row.leftOut.entryNumber) return "It is in your records already, as " + row.leftOut.entryNumber + ".";
      if (row.leftOut.filing) return closedPeriodWords(row.leftOut.filing, host);
      return "It is outside this book's year, " + host.periodInWords(host.period().start, host.period().end) + ".";
    }

    function taken() {
      return proposal.rows.filter(function (row) {
        return row.box && row.box.checked;
      });
    }

    // The DIYA-GL book holds any number of lines, and a month's sheet of the workbook does not.
    function warnOfFullMonths() {
      full.replaceChildren();
      var added = taken().map(function (row) {
        return row.line;
      });
      var over = global.DiyaGlEdits.fullBankMonths(host.lines(), account.value, added);
      over.months.forEach(function (one) {
        ui.add(
          full,
          "p",
          host.monthInWords(one.month) +
            " would have " +
            one.count +
            " " +
            one.kind +
            " in this account. Your DIYA-GL book holds them all, but a month's sheet of the spreadsheet package takes " +
            over.limit +
            ", so the package could not be downloaded.",
          { class: "filing-dialog-message" },
        );
      });
    }

    function countTaken() {
      var count = proposal.balanceCheck.state === "agrees" ? taken().length : 0;
      warnOfFullMonths();
      pressed.act.disabled = count === 0;
      pressed.act.textContent = count === 0 ? "Add the lines" : "Add " + linesWord(count);
    }

    pressed.act.addEventListener("click", function () {
      var answers = taken().map(function (row) {
        return { line: row.line, bankCode: row.code.value, isMatched: !!row.match && row.match.checked };
      });
      var accepted = proposal;
      var name = account.options[account.selectedIndex].text;
      dialog.close();
      host
        .commit(
          function () {
            // The commit can wait for a change under way, so the records are read when it runs.
            return global.DiyaGlEdits.acceptStatement(host.book(), host.lines(), accepted, answers);
          },
          "import " + linesWord(answers.length) + " from " + input.fileName,
          "Added " + linesWord(answers.length) + " to " + name + " from " + input.fileName + ".",
        )
        .then(host.returnFocus);
    });

    file.addEventListener("change", takeFile);
    [account, bank].forEach(function (control) {
      control.addEventListener("change", propose);
    });
    [opening, closing].forEach(function (control) {
      control.addEventListener("change", propose);
    });
    account.focus();
  }

  // The file as the engine takes it: an Excel file's rows, or the text of any other. A bank's CSV
  // that is not UTF-8 is in the Windows character set.
  async function readFile(file, host) {
    var extension = file.name.toLowerCase().split(".").pop();
    if (["pdf", "png", "jpg", "jpeg", "heic", "xls"].indexOf(extension) !== -1) {
      throw new Error("A ." + extension + " file is not read here. Download the statement from your bank as " + FORMATS + ".");
    }
    var bytes = new Uint8Array(await file.arrayBuffer());
    if (extension === "xlsx") {
      var engine = await host.engine();
      return { fileName: file.name, bytes: bytes, rows: await engine.xlsxStatementRows(bytes) };
    }
    var text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (error) {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    return { fileName: file.name, bytes: bytes, text: text };
  }

  function unreadable(error) {
    var message = String((error && error.message) || error);
    if (/format was not recognised/.test(message)) return "This file is not a bank statement in " + FORMATS + ".";
    return message;
  }

  // ============================== the journal ==============================

  function openJournal(dialog, host) {
    var ui = global.DiyaGlFilingDialog;
    var box = dialog.box;
    box.parentNode.classList.add("is-wide");
    ui.add(
      box,
      "p",
      "A journal moves an amount between accounts, such as a cost posted to the wrong one. Its debits come to the same as its credits.",
    );
    var date = ui.field(box, "Date, such as 30 June 2025", "journal-date", "text");
    var reference = ui.field(box, "Reference", "journal-reference", "text");
    var reason = ui.field(box, "Reason", "journal-reason", "text");
    var rows = ui.add(box, "div", "", { id: "journal-rows" });
    var more = ui.add(box, "button", "Add another line", { type: "button", class: "btn", id: "journal-more" });
    var total = ui.add(box, "p", "", { id: "journal-total", role: "status" });
    var message = ui.add(box, "p", "", { id: "journal-message", class: "filing-dialog-message", role: "alert" });
    var pressed = ui.buttons(box, { id: "journal-cancel", text: "Cancel" }, { id: "journal-add", text: "Add the journal" });
    pressed.dismiss.addEventListener("click", dialog.close);
    var held = global.DiyaGlEdits.journalsOf(host.lines());
    reference.value = nextReference(held);
    var entryRows = [];
    var registers = {};

    function addRow() {
      var number = entryRows.length + 1;
      var row = ui.add(rows, "fieldset", "", { class: "journal-row" });
      ui.add(row, "legend", "Line " + number);
      var account = ui.field(row, "Account", "journal-account-" + number, "select");
      ui.add(account, "option", "Choose an account", { value: "" });
      ACCOUNT_GROUPS.forEach(function (group) {
        var accounts = host.book().accounts[group[0]] || {};
        var codes = Object.keys(accounts)
          .filter(function (code) {
            return !registers[code];
          })
          .sort();
        if (!codes.length) return;
        var under = ui.add(account, "optgroup", "", { label: group[1] });
        codes.forEach(function (code) {
          ui.add(under, "option", code + " \u2014 " + accounts[code].accountMainDescription, { value: code });
        });
      });
      var one = {
        account: account,
        debit: ui.field(row, "Debit", "journal-debit-" + number, "decimal"),
        credit: ui.field(row, "Credit", "journal-credit-" + number, "decimal"),
      };
      [one.debit, one.credit].forEach(function (figure) {
        figure.addEventListener("input", showTotal);
      });
      entryRows.push(one);
      return one;
    }

    function figureOf(control) {
      return control.value.trim() === "" ? 0 : host.parseAmount(control.value);
    }

    function pence(amount) {
      return Math.round(amount * 100);
    }

    function totals() {
      return entryRows.reduce(
        function (sum, row) {
          return { debit: sum.debit + pence(figureOf(row.debit) || 0), credit: sum.credit + pence(figureOf(row.credit) || 0) };
        },
        { debit: 0, credit: 0 },
      );
    }

    function showTotal() {
      var sum = totals();
      var verdict = "";
      if (sum.debit !== sum.credit) verdict = " " + host.fmtMoney(Math.abs(sum.debit - sum.credit) / 100) + " apart.";
      else if (sum.debit > 0) verdict = " They balance.";
      total.textContent = "Debits " + host.fmtMoney(sum.debit / 100) + ", credits " + host.fmtMoney(sum.credit / 100) + "." + verdict;
    }

    function refuse(control, words) {
      control.focus();
      throw new Error(words);
    }

    function journalTyped() {
      var typed = date.value.trim();
      var day = host.parseDate(typed);
      if (!day) refuse(date, (typed ? "\u201c" + typed + "\u201d is not a date. " : "") + "Type the date as 30 June 2025.");
      var period = host.period();
      if (day < period.start || day > period.end) {
        refuse(date, host.fmtDate(day) + " is outside this book's year, " + host.periodInWords(period.start, period.end) + ".");
      }
      if (!reference.value.trim()) refuse(reference, "The journal needs a reference.");
      if (!reason.value.trim()) refuse(reason, "Say why the journal is made.");
      var lines = [];
      entryRows.forEach(function (row, index) {
        var name = "Line " + (index + 1);
        if (!row.account.value && !row.debit.value.trim() && !row.credit.value.trim()) return;
        if (!row.account.value) refuse(row.account, name + " needs an account.");
        ["debit", "credit"].forEach(function (side) {
          var amount = figureOf(row[side]);
          if (amount === null || amount < 0) refuse(row[side], "\u201c" + row[side].value + "\u201d is not an amount.");
          if (Math.abs(amount * 100 - pence(amount)) > 1e-6) refuse(row[side], row[side].value + " has part of a penny.");
        });
        var debit = figureOf(row.debit);
        var credit = figureOf(row.credit);
        if (debit > 0 === credit > 0) refuse(row.debit, name + " needs a debit or a credit, and not both.");
        lines.push({ account: row.account.value, side: debit > 0 ? "D" : "C", amount: debit || credit });
      });
      if (lines.length < 2) refuse(entryRows[0].account, "A journal needs two or more lines.");
      var sum = totals();
      if (sum.debit !== sum.credit) {
        refuse(
          entryRows[0].debit,
          "The debits and the credits are " +
            host.fmtMoney(Math.abs(sum.debit - sum.credit) / 100) +
            " apart. They have to come to the same.",
        );
      }
      return { date: day, reference: reference.value.trim(), reason: reason.value.trim(), lines: lines, total: sum.debit / 100 };
    }

    pressed.act.addEventListener("click", function () {
      message.textContent = "";
      var journal;
      try {
        journal = journalTyped();
      } catch (error) {
        message.textContent = error.message;
        return;
      }
      pressed.act.disabled = true;
      // Tried before the dialog closes, so that a refusal leaves what was typed in its boxes.
      global.DiyaGlEdits.addJournal(host.book(), host.lines(), journal)
        .then(function () {
          dialog.close();
          return host
            .commit(
              async function () {
                return { book: host.book(), lines: await global.DiyaGlEdits.addJournal(host.book(), host.lines(), journal) };
              },
              "add journal " + journal.reference,
              "Added journal " + journal.reference + " of " + host.fmtMoney(journal.total) + ".",
            )
            .then(host.returnFocus);
        })
        .catch(function (error) {
          pressed.act.disabled = false;
          if (error.name === "LockedPeriodError") {
            message.textContent = host.fmtDate(journal.date) + " cannot take a journal. " + closedPeriodWords(error.filing, host);
            date.focus();
          } else if (/already carries it/.test(error.message)) {
            message.textContent = "Your records hold a journal " + journal.reference + " already. Give this one another reference.";
            reference.focus();
          } else message.textContent = error.message;
        });
    });

    more.addEventListener("click", function () {
      addRow().account.focus();
    });

    // A posted journal is never taken out. Its reversal nets it to nothing, and both stay.
    function drawHeld() {
      if (!held.length) return;
      ui.add(box, "h3", "Journals in your records");
      var list = ui.add(box, "ul", "", { class: "journal-list" });
      held.forEach(function (one) {
        var item = ui.add(list, "li", "", { "data-journal": one.reference });
        ui.add(item, "span", one.reference + ", " + host.fmtDate(one.date) + ", " + host.fmtMoney(one.total) + ". " + one.reason);
        if (one.isReversed) {
          ui.add(item, "strong", "Reversed");
          return;
        }
        var button = ui.add(item, "button", "Reverse", {
          "type": "button",
          "class": "btn",
          "aria-label": "Reverse journal " + one.reference,
        });
        button.addEventListener("click", function () {
          reverse(one);
        });
      });
    }

    function reverse(one) {
      dialog.close();
      host
        .commit(
          async function () {
            var book = host.book();
            var reason = "Reversal of journal " + one.reference;
            return { book: book, lines: await global.DiyaGlEdits.deleteEntry(book, host.lines(), one.entryNumber, reason) };
          },
          "reverse journal " + one.reference,
          "Reversed journal " + one.reference + ".",
        )
        .then(host.returnFocus);
    }

    host.engine().then(function (engine) {
      registers = engine.REGISTER_OWNED_ACCOUNTS;
      for (var i = 0; i < FIRST_ROWS; i++) addRow();
      showTotal();
      drawHeld();
      date.focus();
    });
  }

  // One past the highest JNL- number in the records.
  function nextReference(held) {
    var highest = held.reduce(function (most, one) {
      var number = /^JNL-(\d+)$/.exec(one.reference);
      return number ? Math.max(most, Number(number[1])) : most;
    }, 0);
    return "JNL-" + String(highest + 1).padStart(4, "0");
  }

  global.DiyaGlStatementAndJournal = { offered: offered, open: open };
})(window);
