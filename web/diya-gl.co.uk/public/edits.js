// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// diya-gl/edits.js
//
// The edit path, the undo stack and the fix-it helpers. Every change to the
// book -- a hand edit in the entries grid, a delete, an added entry, or a
// helper applying its whole plan -- goes through the named edits
// app/lib/diya-gl-edits.js exports (addSaleLine, addPurchaseLine, addBankLine,
// addPayrollLine, changeLineAmount, removeLine, changeLinePostingDate,
// changeLineAccount, changeLineDetail, changeLineQuantity) and
// diya-gl-edits-ltd.js's changePayrollLine, reached through
// the engine bundle. Nothing here reimplements an edit, so the page, the CLI
// and the MCP server change a book the same way.
//
// The book checks themselves -- which lines offend, why it matters, and how
// to fix them -- live in app/lib/book-checks.js and are reached the same
// way, through the engine bundle's runBookChecks/previewHelper/applyHelper.
// Nothing here reimplements a rule either, so a check that fails on the
// page fails the same way for the CLI and the MCP server.
//
// Two kinds of check share the panel, and they answer different questions:
//
//   Engine checks   checkCompliance, exactly as the reconciliation runs it:
//                   does R agree with what the book's own figures imply?
//                   Both sides are derived from the same lines, so an edit
//                   moves both together and these stay green -- that is the
//                   point of them.
//   Book checks     the ones book-checks.js runs, over D itself: is every
//                   entry dated inside the period, does every entry reach
//                   an account the chart carries, is every amount a whole
//                   number of pence? An entry can fail these while every
//                   total on every sheet still adds up, because the money
//                   quietly never arrives. These are the failures a fix-it
//                   action can mechanically repair.

(function (global) {
  "use strict";

  var ENGINE_MODULE = "./engine/diya-gl-engine.js";

  var enginePromise = null;
  var engineModule = null;
  function engine() {
    if (!enginePromise) {
      enginePromise = import(ENGINE_MODULE).then(function (module) {
        engineModule = module;
        return module;
      });
    }
    return enginePromise;
  }
  // Kicked off immediately, not on first use: bookChecks and previewHelper
  // below are called synchronously from the page's own render path, with no
  // room for a promise, so the module has to be resolved by the time a book
  // is actually loaded. Loading a book needs a fetch and a user's own click
  // first, ample time for one dynamic import of an already-built bundle to
  // settle.
  engine();

  function requireEngine() {
    if (!engineModule) throw new Error("The bookkeeping engine has not finished loading yet.");
    return engineModule;
  }

  // The button text before a helper's preview opens, for the checks whose
  // text counts the offenders. The rule that decides an offender and the fix
  // it applies live in book-checks.js; this is presentation text only, keyed
  // off the count that module's own result already carries. A helper this
  // table does not list uses its own label.
  var ACTION_LABELS = {
    "book-dates-in-period": function (n) {
      return "Move " + n + (n === 1 ? " entry" : " entries") + " into the period";
    },
    "book-accounts-in-chart": function (n) {
      return "Repost " + n + (n === 1 ? " entry" : " entries");
    },
    "book-amounts-whole-pence": function (n) {
      return "Round " + n + (n === 1 ? " amount" : " amounts");
    },
  };

  /**
   * The book checks and warnings over the snapshot's own D, run by
   * book-checks.js through the engine bundle, each with its fix-it action
   * where one exists. Both tiers reach the panel: a check fails, a warning
   * warns, and a passing one is reported too -- the panel says what it
   * looked at, not only what it found.
   */
  function bookChecks(snapshot) {
    var api = requireEngine();
    var taxData = (snapshot.context && snapshot.context.taxData) || null;
    // results: the calculated accounts (R), which a product warning may
    // read (book-checks.js's own runBookChecks doc) -- Ltd's dividend
    // warning needs OpenAccounts and PubP&L off it, and reports every
    // dividend as within profits, whatever its size, when this is left out.
    var checkResults = api.runBookChecks({
      book: snapshot.book,
      lines: snapshot.lines,
      taxData: taxData,
      results: snapshot.results,
    }).results;
    return checkResults.map(function (r) {
      var helpers = (r.helpers || []).map(function (one) {
        return { id: one.id, title: one.label, actionLabel: one.label, isChosenByEntry: true };
      });
      var helper = r.helper
        ? {
            id: r.id,
            title: r.helper.label,
            actionLabel: ACTION_LABELS[r.id] ? ACTION_LABELS[r.id](r.actual) : r.helper.label,
            kind: r.helper.kind,
            field: r.helper.field,
          }
        : null;
      return {
        id: r.id,
        tier: r.tier,
        label: r.label,
        actual: r.actual,
        result: r.result,
        consequence: r.consequence,
        offenders: r.offenders,
        helper: helper,
        helpers: helper ? [helper] : helpers,
      };
    });
  }

  /** The preview a helper shows before it is applied: exactly which lines change, and how. */
  function previewHelper(snapshot, checkId) {
    var api = requireEngine();
    return api.previewHelper({ book: snapshot.book, lines: snapshot.lines }, checkId);
  }

  /** Apply a helper's plan through the edit path, as one undoable step: to every entry, or to the ones named. */
  async function applyHelper(snapshot, helperId, entryNumbers) {
    var api = await engine();
    return api.applyHelper({ book: snapshot.book, lines: snapshot.lines }, helperId, { entryNumbers: entryNumbers });
  }

  // ============================== hand edits ==============================

  // Who a hand edit is entered by: the signed-in account where the page has
  // one, else the books page itself. Each line an edit adds or changes is
  // stamped with it and today's date.
  function author() {
    var cloud = global.DiyaGlCloud;
    var signedIn = cloud && typeof cloud.signedInName === "function" ? cloud.signedInName() : null;
    return signedIn || "books page";
  }

  function entered(api, edit, book, lines, params) {
    return api.enteredEdit(edit, book, lines, params, { author: author() });
  }

  async function changeAmount(book, lines, entryNumber, newAmount) {
    var api = await engine();
    return entered(api, api.changeLineAmount, book, lines, { entryNumber: entryNumber, newAmount: newAmount });
  }

  // A sale or purchase line's VAT code, gross and VAT, saved together; taxAmount null for the code's rate.
  async function changeVat(book, lines, entryNumber, figures) {
    var api = await engine();
    return entered(api, api.changeLineVat, book, lines, {
      entryNumber: entryNumber,
      taxCode: figures.taxCode,
      taxRate: figures.taxRate,
      amount: figures.amount,
      taxAmount: figures.taxAmount,
    });
  }

  async function changeDate(book, lines, entryNumber, newPostingDate) {
    var api = await engine();
    return entered(api, api.changeLinePostingDate, book, lines, { entryNumber: entryNumber, newPostingDate: newPostingDate });
  }

  async function changeAccount(book, lines, entryNumber, newAccountMainID) {
    var api = await engine();
    return entered(api, api.changeLineAccount, book, lines, { entryNumber: entryNumber, newAccountMainID: newAccountMainID });
  }

  // A posted line is reversed and stays in the book; a proposed line, or one
  // with no opposite form, is taken out. Either way the reason goes in the
  // book's history.
  async function deleteEntry(book, lines, entryNumber, reason) {
    var api = await engine();
    return entered(api, api.removeLine, book, lines, { entryNumber: entryNumber, reason: reason });
  }

  // One event in the book's history for a change the page commits: the state
  // replaced, the state after, the undo label as the edit, and its reason.
  // Returns the state after, its book carrying the event.
  async function record(before, after, op, reason, restoredVersion) {
    var api = await engine();
    return api.recordChange({
      before: before,
      after: after,
      op: op,
      by: author(),
      via: "books-page",
      reason: reason,
      restoredVersion: restoredVersion,
    });
  }

  // A sale's or purchase's own reference: the number on its invoice or receipt.
  async function changeReference(book, lines, entryNumber, reference) {
    var api = await engine();
    return entered(api, api.setLineReference, book, lines, { entryNumber: entryNumber, documentReference: reference });
  }

  // How a sale or purchase was paid; an empty method is one not paid yet.
  async function changePayment(book, lines, entryNumber, method) {
    var api = await engine();
    return entered(api, api.setLinePayment, book, lines, { entryNumber: entryNumber, paymentMethod: method || null });
  }

  // A bank line's direction and code move together: each direction has its own codes.
  async function changeBankCode(book, lines, entryNumber, direction, code) {
    var api = await engine();
    return entered(api, api.changeLineBankCode, book, lines, { entryNumber: entryNumber, debitCreditCode: direction, bankCode: code });
  }

  async function changeDetail(book, lines, entryNumber, detail) {
    var api = await engine();
    return entered(api, api.changeLineDetail, book, lines, { entryNumber: entryNumber, detailComment: detail });
  }

  // null clears the line's miles along with the unit and description they
  // came with.
  async function changeMiles(book, lines, entryNumber, miles) {
    var api = await engine();
    return entered(api, api.changeLineQuantity, book, lines, { entryNumber: entryNumber, quantity: miles, unit: "miles" });
  }

  // The reversal of a line a filing locks, dated on the first day still open.
  var LOCKED_REVERSAL_REASON = "Reversed to correct an entry in a filed period";

  async function reverseEntry(book, lines, entryNumber, postingDate) {
    var api = await engine();
    return entered(api, api.reverseEntry, book, lines, {
      entryNumber: entryNumber,
      reason: LOCKED_REVERSAL_REASON,
      postingDate: postingDate,
    });
  }

  function nextEntryNumber(lines) {
    var taken = {};
    for (var i = 0; i < lines.length; i++) taken[lines[i].entryNumber] = 1;
    var n = 1;
    while (taken["NEW-" + String(n).padStart(4, "0")]) n++;
    return "NEW-" + String(n).padStart(4, "0");
  }

  // A payroll entry's detail is the employee's own name, not typed in --
  // the Payslips sheets key a row by the name rather than the id, the same
  // lookup changePayrollLine runs (diya-gl-edits-ltd.js).
  function payrollDetail(book, employeeID) {
    var employee = (book.employees || []).filter(function (e) {
      return e.employeeID === employeeID;
    })[0];
    return employee ? employee.name : "";
  }

  function addBankEntry(api, book, lines, entry) {
    var line = {
      "entryNumber": nextEntryNumber(lines),
      "sourceJournalID": "bank",
      "postingDate": entry.date,
      "accountMainID": String(entry.account),
      "debitCreditCode": entry.direction,
      "amount": entry.amount,
      "documentType": "bank-statement",
      "detailComment": entry.detail || "",
      "diya-gl:bankCode": entry.code,
      "diya-gl:bankAccountID": String(entry.account),
    };
    if (entry.documentReference && entry.documentReference.trim()) line.documentReference = entry.documentReference.trim();
    return entered(api, api.addBankLine, book, lines, { line: line });
  }

  // The pay-run figures a payslip may carry beside its gross, tax and NI, in
  // the groups the add and change forms show them under. "money" is pounds and
  // pence, "whole" a whole number, "letter" one capital letter. Each one
  // left blank stays off the line. The year-to-date figures are not here:
  // only a filed Full Payment Submission writes them.
  var PAY_RUN_FIELDS = [
    {
      group: "Tax period",
      fields: [
        { id: "taxMonth", label: "Tax month", type: "whole", min: 1, max: 12 },
        { id: "taxWeek", label: "Tax week", type: "whole", min: 1, max: 56 },
        { id: "earningsPeriods", label: "Periods covered", type: "whole", min: 1 },
        { id: "taxCode", label: "Tax code", type: "text" },
        {
          id: "taxCodeBasis",
          label: "Tax code basis",
          type: "select",
          options: [
            { value: "", label: "Not stated" },
            { value: "cumulative", label: "Cumulative" },
            { value: "week1-month1", label: "Week 1 / Month 1" },
          ],
        },
        { id: "niCategory", label: "NI category letter", type: "letter" },
      ],
    },
    {
      group: "Deductions from pay",
      fields: [
        { id: "studentLoan", label: "Student loan", type: "money" },
        { id: "postgraduateLoan", label: "Postgraduate loan", type: "money" },
        { id: "pensionEmployee", label: "Employee pension", type: "money" },
        { id: "otherDeductions", label: "Other deductions", type: "money" },
      ],
    },
    {
      group: "Employer costs and benefits",
      fields: [
        { id: "pensionEmployer", label: "Employer pension", type: "money" },
        { id: "salarySacrifice", label: "Salary sacrificed", type: "money" },
        { id: "payrolledBenefits", label: "Payrolled benefits", type: "money" },
        { id: "class1ANI", label: "Class 1A NI", type: "money" },
      ],
    },
    {
      group: "Statutory pay inside gross",
      fields: [
        { id: "statutorySickPay", label: "Sick pay (SSP)", type: "money" },
        { id: "statutoryMaternityPay", label: "Maternity pay (SMP)", type: "money" },
        { id: "statutoryPaternityPay", label: "Paternity pay (SPP)", type: "money" },
        { id: "statutorySharedParentalPay", label: "Shared parental pay (ShPP)", type: "money" },
        { id: "statutoryAdoptionPay", label: "Adoption pay (SAP)", type: "money" },
        { id: "statutoryParentalBereavementPay", label: "Parental bereavement pay (SPBP)", type: "money" },
        { id: "statutoryNeonatalCarePay", label: "Neonatal care pay (SNCP)", type: "money" },
      ],
    },
  ];

  function addPayrollEntry(api, book, lines, entry) {
    var line = {
      "entryNumber": nextEntryNumber(lines),
      "sourceJournalID": "payroll",
      "postingDate": entry.date,
      "accountMainID": String(entry.account),
      "documentType": "payslip",
      "detailComment": payrollDetail(book, entry.employee),
      "diya-gl:employeeID": entry.employee,
      "diya-gl:grossPay": entry.amount,
      "diya-gl:incomeTax": Number(entry.incomeTax) || 0,
      "diya-gl:employeeNI": Number(entry.employeeNI) || 0,
      "diya-gl:employerNI": Number(entry.employerNI) || 0,
    };
    var payRun = entry.payRun || {};
    PAY_RUN_FIELDS.forEach(function (group) {
      group.fields.forEach(function (field) {
        if (payRun[field.id] !== undefined) line["diya-gl:" + field.id] = payRun[field.id];
      });
    });
    return entered(api, api.addPayrollLine, book, lines, { line: line });
  }

  /**
   * Change an existing payslip's figures through changePayrollLine
   * (diya-gl-edits-ltd.js). figures names each one to change without the
   * diya-gl: prefix: grossPay, incomeTax, employeeNI, employerNI and any
   * pay-run field, a pay-run field named as null coming off the line. Net
   * pay derives again from what the line ends up with.
   */
  async function changePayslip(book, lines, entryNumber, figures) {
    var api = await engine();
    return entered(api, api.changePayrollLine, book, lines, Object.assign({}, figures, { entryNumber: entryNumber }));
  }

  /**
   * A new entry typed into the open month. A journal whose grid declares no
   * add descriptor keeps today's trade row, built here and added by
   * addSaleLine/addPurchaseLine, which refuse a line posted to the other
   * journal -- so a sale can never arrive under the purchases name. A fare
   * arrives as a receipt with the day's miles; the shared add row passes
   * neither, so its lines are invoices measuring nothing. A bank or cash
   * grid's descriptor carries kind "bank" and a payroll grid's kind
   * "payroll" -- entry.kind, set from that descriptor, routes to
   * addBankLine or addPayrollLine instead.
   */
  // The VAT choices a sale or purchase in a VAT-registered book is added
  // under, with the tax code and rate the VAT return reads off each line.
  var VAT_CHOICES = [
    { value: "S", label: "Standard 20%", taxRate: 0.2 },
    { value: "R", label: "Reduced 5%", taxRate: 0.05 },
    { value: "Z", label: "Zero", taxRate: 0 },
    { value: "E", label: "Exempt", taxRate: 0 },
    { value: "OS", label: "Outside the scope", taxRate: 0 },
  ];

  function vatChoiceOf(value) {
    var choice = VAT_CHOICES.filter(function (c) {
      return c.value === value;
    })[0];
    if (!choice)
      throw new Error(
        "No VAT choice " +
          value +
          ": choose one of " +
          VAT_CHOICES.map(function (c) {
            return c.value;
          }).join(", "),
      );
    return choice;
  }

  async function addEntry(book, lines, entry) {
    var api = await engine();
    if (entry.kind === "bank") return addBankEntry(api, book, lines, entry);
    var line = {
      entryNumber: nextEntryNumber(lines),
      sourceJournalID: entry.journal,
      postingDate: entry.date,
      accountMainID: String(entry.account),
      amount: entry.amount,
      documentType: entry.documentType || "invoice",
      detailComment: entry.detail || "",
    };
    if (entry.documentReference && entry.documentReference.trim()) line.documentReference = entry.documentReference.trim();
    if (entry.paymentMethod) line.paymentMethod = entry.paymentMethod;
    if (entry.vatCode) {
      var choice = vatChoiceOf(entry.vatCode);
      line.taxCode = choice.value;
      line.taxRate = choice.taxRate;
      if (typeof entry.taxAmount === "number") line.taxAmount = entry.taxAmount;
    }
    var added =
      entry.journal === "sales"
        ? entered(api, api.addSaleLine, book, lines, { line: line })
        : entered(api, api.addPurchaseLine, book, lines, { line: line });
    if (!(entry.miles > 0)) return added;
    return entered(api, api.changeLineQuantity, book, added, { entryNumber: line.entryNumber, quantity: entry.miles, unit: "miles" });
  }

  /**
   * A new payslip, with its employee added to the book when the typed name is a new one.
   * @returns {Promise<{book: Object, lines: Array}>}
   */
  async function addPayslip(book, lines, entry) {
    var api = await engine();
    return { book: book, lines: await addPayrollEntry(api, book, lines, entry) };
  }

  // Several lines at once, each built on the ones before it so that their numbers run on.
  async function addEntries(book, lines, entries) {
    var added = lines;
    for (var i = 0; i < entries.length; i++) {
      added = entries[i].kind === "payroll" ? (await addPayslip(book, added, entries[i])).lines : await addEntry(book, added, entries[i]);
    }
    return added;
  }

  // ============================== journals and statements ==============================

  // The journals in the lines, one a reference, without the opening journal. A posted journal is
  // never taken out: its reversal carries the same reference and nets it to nothing.
  function journalsOf(lines) {
    var byReference = {};
    lines.forEach(function (line) {
      if (line.sourceJournalID !== "journal" || String(line.documentReference).indexOf("OB-") === 0) return;
      var one = byReference[line.documentReference];
      if (line["diya-gl:reversesEntry"]) {
        if (one) one.isReversed = true;
        return;
      }
      if (!one) {
        one = byReference[line.documentReference] = {
          reference: line.documentReference,
          date: line.postingDate,
          reason: line.detailComment,
          entryNumber: line.entryNumber,
          total: 0,
          isReversed: false,
        };
      }
      if (line.debitCreditCode === "D") one.total += line.amount;
    });
    return Object.keys(byReference).map(function (reference) {
      return byReference[reference];
    });
  }

  // journal: { date, reference, reason, lines: [{ account, side, amount }] }
  async function addJournal(book, lines, journal) {
    var api = await engine();
    var numbered = lines.slice();
    var entryLines = journal.lines.map(function (one) {
      var line = {
        entryNumber: nextEntryNumber(numbered),
        postingDate: journal.date,
        accountMainID: one.account,
        debitCreditCode: one.side,
        amount: one.amount,
      };
      numbered.push(line);
      return line;
    });
    return entered(api, api.addJournalEntry, book, lines, {
      lines: entryLines,
      documentReference: journal.reference,
      reason: journal.reason,
      entryType: "standard",
    });
  }

  // A book whose filings lock some of the statement's days refuses the whole import, so the
  // statement is then read as if none did, and each locked line is left out by itself.
  function readStatement(api, book, lines, input, options) {
    try {
      return api.importStatement(book, lines, input, options);
    } catch (error) {
      if (error.name !== "LockedPeriodError") throw error;
      return api.importStatement(Object.assign({}, book, { "diya-gl:filings": [], "diya-gl:periodCloses": [] }), lines, input, options);
    }
  }

  /**
   * A bank statement against the book: the engine's own reading, with each of its rows beside the
   * line it proposes, what a matched line settles, or why it is left out.
   * @returns {Promise<Object>} dateOrderQuestion alone when the file's dates read both ways; else the import, and rows: { date, description, amount, line,
   *   settles: [{ name, reference, amount }], isNamed: whether the bank's text names what it settles,
   *   paidBy: a bank line of the records that may have paid it already, or null,
   *   possiblyHeld: the line of the book it may be, or null,
   *   leftOut: { entryNumber } | { filing } | { outsideYear } }
   */
  async function proposeStatement(book, lines, input, options) {
    var api = await engine();
    var asked = readStatement(api, book, lines, input, options);
    var order = asked.questions.filter(function (question) {
      return question.name === "dateOrder";
    })[0];
    if (order) return { dateOrderQuestion: order };
    var questions = {};
    var asNew = {};
    asked.questions.forEach(function (question) {
      questions[question.row] = question;
      asNew[question.row] = "new";
    });
    // Read again with each close line called new, for the line it would add when the person says so.
    var read = asked.questions.length
      ? readStatement(api, book, lines, input, Object.assign({}, options, { possiblyInBook: asNew }))
      : asked;
    var info = book.documentInfo;
    var proposed = {};
    read.overlap.newRows.forEach(function (row, index) {
      proposed[row] = read.proposedLines[index];
    });
    var heldAs = {};
    read.overlap.alreadyInBook.forEach(function (one) {
      heldAs[one.row] = one.entryNumber;
    });
    var labels = {};
    api
      .suggestLabels(book, lines.concat(read.proposedLines), {
        entryNumbers: read.proposedLines.map(function (line) {
          return line.entryNumber;
        }),
      })
      .labels.forEach(function (one) {
        labels[one.entryNumber] = one.label;
      });
    var rows = read.statement.rows.map(function (row, index) {
      var line = proposed[index];
      var one = { date: row.date, description: row.description, amount: row.amount };
      if (!line) return Object.assign(one, { leftOut: { entryNumber: heldAs[index] } });
      var filing = api.lockingFiling(book, line);
      if (filing) return Object.assign(one, { leftOut: { filing: filing } });
      if (row.date < isoDay(info.periodCoveredStart) || row.date > isoDay(info.periodCoveredEnd)) {
        return Object.assign(one, { leftOut: { outsideYear: true } });
      }
      var label = labels[line.entryNumber];
      one.line = label && label.bankCode ? Object.assign({}, line, { "diya-gl:bankCode": label.bankCode }) : line;
      one.possiblyHeld = questions[index] ? questions[index].entryNumber : null;
      var match = line[api.MATCH_FIELD];
      if (match) {
        one.settles = match.entries.map(function (entry) {
          return settledThing(lines, entry);
        });
        var suggestion = read.matchSuggestions.filter(function (one) {
          return one.entryNumber === line.entryNumber;
        })[0];
        one.isNamed = suggestion.ready;
        one.paidBy = suggestion.paidBy || null;
      }
      return one;
    });
    return Object.assign({}, read, { rows: rows });
  }

  function isoDay(value) {
    return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  }

  // A receipt from a debtor and a payment to a creditor settle something, and so does a payment of
  // tax. A line coded as anything else, such as bank interest, pays no invoice.
  var SETTLING_CODES = ["DR", "CR", "RV", "RP", "RC", "RT"];

  function codeSettles(bankCode) {
    return SETTLING_CODES.indexOf(bankCode) !== -1;
  }

  // What a match settles: a filed VAT return, or a line's customer or supplier with its reference.
  function settledThing(lines, entry) {
    if (entry.vatReturn) return { name: "HMRC", reference: "the VAT return to " + entry.vatReturn, amount: entry.amount };
    var line = lines.filter(function (one) {
      return one.entryNumber === entry.entryNumber;
    })[0];
    return { name: line.detailComment || "", reference: line.documentReference || line.entryNumber, amount: entry.amount };
  }

  /**
   * The months in which a bank account would hold more receipts, or more payments, than a month's
   * sheet of the workbook takes, once these lines are added.
   * @returns {{limit: number, months: Array<{month: string, kind: string, count: number}>}}
   */
  function fullBankMonths(lines, bankAccountID, added) {
    var counts = {};
    var addedMonths = {};
    function count(line) {
      var key = isoDay(line.postingDate).slice(0, 7) + (line.debitCreditCode === "D" ? " receipts" : " payments");
      counts[key] = (counts[key] || 0) + 1;
      return key;
    }
    lines.forEach(function (line) {
      var isPosted = !line.postingStatus || line.postingStatus === "posted";
      if (isPosted && line.sourceJournalID === "bank" && line["diya-gl:bankAccountID"] === bankAccountID) count(line);
    });
    added.forEach(function (line) {
      addedMonths[count(line)] = true;
    });
    return {
      limit: engineModule.BANK_SHEET_LINES,
      months: Object.keys(addedMonths)
        .sort()
        .filter(function (key) {
          return counts[key] > engineModule.BANK_SHEET_LINES;
        })
        .map(function (key) {
          return { month: key.slice(0, 7), kind: key.slice(8), count: counts[key] };
        }),
    };
  }

  /**
   * The lines of a statement that the person took, posted with the code they chose. A line they
   * left stays out of the book. The import log names the lines added, and the book keeps the
   * statement's closing balance for the next one to start from.
   * @param {Array<{line: Object, bankCode: string, isMatched: boolean}>} answers - isMatched when the
   *   person says that the line pays what it is suggested to
   * @returns {Promise<{book: Object, lines: Array}>}
   */
  async function acceptStatement(book, lines, proposal, answers) {
    var api = await engine();
    var replaced = answers.map(function (answer) {
      return answer.line.entryNumber;
    });
    var next = lines.filter(function (line) {
      return line.postingStatus !== "provisional" || replaced.indexOf(line.entryNumber) === -1;
    });
    answers.forEach(function (answer) {
      var line = Object.assign({}, answer.line, { "diya-gl:bankCode": answer.bankCode });
      delete line.postingStatus;
      delete line[api.MATCH_FIELD];
      next = entered(api, api.addBankLine, book, next, { line: line });
    });
    answers.forEach(function (answer) {
      if (!answer.isMatched || !codeSettles(answer.bankCode)) return;
      var match = answer.line[api.MATCH_FIELD];
      next = api.setMatch(book, next, {
        entryNumber: answer.line.entryNumber,
        entries: match.entries,
        state: "confirmed",
        reasons: match.reasons,
      });
    });
    var logged = Object.assign({}, book);
    logged[api.IMPORT_LOG_FIELD] = (book[api.IMPORT_LOG_FIELD] || []).concat(
      Object.assign({}, proposal.importLogEntry, { entryNumbers: replaced }),
    );
    var balance = proposal.statementBalance;
    return {
      book: balance
        ? api.setStatementBalance(logged, next, {
            account: proposal.importLogEntry.bankAccountID,
            date: balance.date,
            balance: balance.balance,
          })
        : logged,
      lines: next,
    };
  }

  // ============================== undo and redo ==============================
  // Two stacks of book states. Every commit pushes the state it replaces, so
  // undo restores the exact lines the page held before -- a hand edit and a
  // helper's whole plan each being one step. An undo pushes the state it
  // leaves on the redo stack, and a new commit empties that stack.

  var UNDO_LIMIT = 50;

  function stateStack() {
    var states = [];
    return {
      push: function (book, lines, label) {
        states.push({ book: book, lines: lines, label: label });
        if (states.length > UNDO_LIMIT) states.shift();
      },
      pop: function () {
        return states.pop() || null;
      },
      depth: function () {
        return states.length;
      },
      topLabel: function () {
        return states.length ? states[states.length - 1].label : null;
      },
      clear: function () {
        states = [];
      },
    };
  }

  var undo = stateStack();
  var redo = stateStack();

  global.DiyaGlEdits = {
    bookChecks: bookChecks,
    previewHelper: previewHelper,
    applyHelper: applyHelper,
    addEntry: addEntry,
    addPayslip: addPayslip,
    addEntries: addEntries,
    journalsOf: journalsOf,
    addJournal: addJournal,
    proposeStatement: proposeStatement,
    acceptStatement: acceptStatement,
    codeSettles: codeSettles,
    fullBankMonths: fullBankMonths,
    changeReference: changeReference,
    changePayment: changePayment,
    changeBankCode: changeBankCode,
    payRunFields: PAY_RUN_FIELDS,
    vatChoices: VAT_CHOICES,
    changeAmount: changeAmount,
    changeVat: changeVat,
    changeDate: changeDate,
    changeAccount: changeAccount,
    changeDetail: changeDetail,
    changeMiles: changeMiles,
    changePayslip: changePayslip,
    deleteEntry: deleteEntry,
    reverseEntry: reverseEntry,
    lockedReversalReason: LOCKED_REVERSAL_REASON,
    record: record,
    undo: undo,
    redo: redo,
  };
})(window);
