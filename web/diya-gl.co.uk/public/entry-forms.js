// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/entry-forms.js
// A payslip's employee box, the opening and closing stock boxes, and the note that says how a figure
// reaches a view, with the buttons that open the form it is typed in. Each function builds HTML or
// reads a box; shell.js and the product manifests commit what they return.

(function (global) {
  "use strict";

  // The Payslips workbook's month tabs have a line for each of this many employees.
  var PAYSLIP_EMPLOYEE_LINES = 5;

  function esc(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function nameKey(name) {
    return String(name || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  }

  // The employee a typed name or reference means, or null for a name the book does not hold yet.
  function employeeTyped(employees, typed) {
    var key = nameKey(typed);
    return (
      employees.filter(function (employee) {
        return nameKey(employee.name) === key || nameKey(employee.employeeID) === key;
      })[0] || null
    );
  }

  function nextEmployeeID(employees) {
    var highest = employees.reduce(function (most, employee) {
      var digits = String(employee.employeeID || "").match(/(\d+)\s*$/);
      return digits ? Math.max(most, Number(digits[1])) : most;
    }, 0);
    return "EMP" + String(highest + 1).padStart(3, "0");
  }

  function isoDate(value) {
    return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  }

  // The wage account a director's pay posts to; every other wage account is an employee's.
  function isDirectorsWages(account) {
    var context = global.DIYA_GL_SNAPSHOT.context;
    return account === context.engine.accountOfLongCode(context.manifest.id, "directors-wages");
  }

  /**
   * The book and the employee's reference for a payslip in a typed name. A name the book does not
   * hold joins its employees, at the payslip's gross pay a month.
   * @returns {{book: Object, employeeID: string, added: (string|undefined)}|{problem: string}}
   */
  function bookWithEmployee(book, typed, payslip) {
    var employees = book.employees || [];
    var name = String(typed || "")
      .trim()
      .replace(/\s+/g, " ");
    if (!name) return { problem: "This line needs an employee's name." };
    var known = employeeTyped(employees, name);
    // The Payslips workbook prints an employee's line only from the month they joined, so the
    // employee joins on the first day of the earliest month they are paid in.
    var joined = payslip.date.slice(0, 8) + "01";
    if (known) {
      if (known.startDate && isoDate(known.startDate) <= payslip.date) return { book: book, employeeID: known.employeeID };
      var dated = employees.map(function (employee) {
        return employee === known ? Object.assign({}, employee, { startDate: joined }) : employee;
      });
      return { book: Object.assign({}, book, { employees: dated }), employeeID: known.employeeID };
    }
    if (employees.length >= PAYSLIP_EMPLOYEE_LINES) {
      return { problem: "The payslips workbook holds " + PAYSLIP_EMPLOYEE_LINES + " employees, so " + name + " is not added." };
    }
    var employee = {
      employeeID: nextEmployeeID(employees),
      name: name,
      grossPay: payslip.grossPay,
      payFrequency: "monthly",
      taxCode: payslip.taxCode || "",
      niCategory: payslip.niCategory || "A",
      startDate: joined,
      isDirector: isDirectorsWages(payslip.account),
    };
    return { book: Object.assign({}, book, { employees: employees.concat(employee) }), employeeID: employee.employeeID, added: name };
  }

  /** The add row's employee box: the book's employees to pick from, or a new name to type. */
  function employeeBox(attributes, typed, employees) {
    return (
      '<input type="text" class="entry-add-reference" list="payslip-employees" autocomplete="off"' +
      attributes +
      ' value="' +
      esc(typed || "") +
      '" /><datalist id="payslip-employees">' +
      employees
        .map(function (employee) {
          return '<option value="' + esc(employee.label) + '"></option>';
        })
        .join("") +
      '</datalist><p class="employee-hint">Type a new name to add an employee.</p>'
    );
  }

  function monthNumber(iso) {
    return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
  }

  function lastDayOfMonth(iso) {
    return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);
  }

  function isoAfter(iso, years, days) {
    var date = new Date(iso + "T00:00:00Z");
    return new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth(), date.getUTCDate() + days)).toISOString().slice(0, 10);
  }

  // The last day of the twelve months from a day, and the first day of the twelve months to one.
  function yearFrom(start) {
    return isoAfter(start, 1, -1);
  }
  function yearTo(end) {
    var next = isoAfter(end, 0, 1);
    return isoAfter(next, -1, 0);
  }

  function endBeforeStart(period, value, shown) {
    return (
      "A year that ends on " +
      shown(value) +
      " ends before it starts, on " +
      shown(period.start) +
      ". For an earlier year, change the period start. Your records are unchanged."
    );
  }
  function startAfterEnd(period, value, shown) {
    return (
      "A year that starts on " +
      shown(value) +
      " starts after it ends, on " +
      shown(period.end) +
      ". For a later year, change the year end. Your records are unchanged."
    );
  }

  // The accounting period after one of its two dates changes. The year is twelve months at most, so
  // the other date moves when the change would make it longer. A date past the other is refused.
  function accountingPeriod(period, edge, value, shown) {
    if (edge === "end") {
      if (value < period.start) return { problem: endBeforeStart(period, value, shown) };
      return { start: value <= yearFrom(period.start) ? period.start : yearTo(value), end: value };
    }
    if (value > period.end) return { problem: startAfterEnd(period, value, shown) };
    return { start: value, end: period.end <= yearFrom(value) ? period.end : yearFrom(value) };
  }

  /**
   * A company's period with one end changed. The Limited Company workbooks hold twelve whole
   * months, so a year end that leaves more, or none, moves the start to the twelve months before it.
   * @param {{start: string, end: string}} period
   * @param {string} edge - "start" or "end"
   * @param {string} value - the new date
   * @param {function(string): string} shown - a date as the page prints it
   * @returns {{start: string, end: string}|{problem: string}}
   */
  function wholeMonthPeriod(period, edge, value, shown) {
    var unchanged = " Your records are unchanged.";
    if (edge === "end") {
      if (value !== lastDayOfMonth(value)) {
        return { problem: "The year runs in whole months, and " + shown(value) + " does not end one." + unchanged };
      }
      if (value < period.start) return { problem: endBeforeStart(period, value, shown) };
      var months = monthNumber(value) - monthNumber(period.start) + 1;
      if (months <= 12) return { start: period.start, end: value };
      var first = new Date(Date.UTC(Number(value.slice(0, 4)) - 1, Number(value.slice(5, 7)), 1));
      return { start: first.toISOString().slice(0, 10), end: value };
    }
    if (value.slice(8) !== "01") {
      return { problem: "The year runs in whole months, and " + shown(value) + " does not start one." + unchanged };
    }
    if (value > period.end) return { problem: startAfterEnd(period, value, shown) };
    var span = monthNumber(period.end) - monthNumber(value) + 1;
    return { start: value, end: span <= 12 ? period.end : yearFrom(value) };
  }

  /**
   * A note on how a figure reaches the view, with the buttons that open the form it is typed in.
   * @param {string} text
   * @param {Array<{label: string, journal: (string|undefined), account: (string|undefined), open: (string|undefined)}>} actions
   *   journal opens that journal's add row, on the account when one is named; open is "file" for
   *   the page's Open a file, or "company" for the look-up at Companies House
   */
  function wayIn(text, actions) {
    return (
      '<div class="way-in"><p>' +
      esc(text) +
      "</p>" +
      actions
        .map(function (action) {
          return (
            '<button type="button" class="btn" ' +
            (action.journal
              ? 'data-way-journal="' + esc(action.journal) + '" data-way-account="' + esc(action.account || "") + '"'
              : 'data-way-open="' + esc(action.open) + '"') +
            ">" +
            esc(action.label) +
            "</button>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  /** One of the two stock boxes: field is openingValue or closingValue. */
  function stockField(helpers, id, label, field, value, keyAttr) {
    return (
      '<div class="editable-field"><label for="' +
      id +
      '">' +
      esc(label) +
      '</label><input id="' +
      id +
      '" type="text" inputmode="decimal" data-stock-field="' +
      field +
      '" data-stored="' +
      value.toFixed(2) +
      '" value="' +
      esc(helpers.fmtMoney(value)) +
      '"' +
      keyAttr +
      " /></div>"
    );
  }

  // The stock figures are amounts, so they commit as numbers rather than through the shared
  // text-field binding.
  function bindStockFields(root, liveBook, helpers) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-stock-field]"), function (input) {
      var field = input.getAttribute("data-stock-field");
      var committed = input.getAttribute("data-stored");
      helpers.showStoredFormWhileEditing(input, function (stored) {
        return helpers.fmtMoney(Number(stored));
      });
      input.addEventListener("input", function () {
        input.setAttribute("data-dirty", input.value === committed ? "false" : "true");
      });
      input.addEventListener("change", function () {
        var value = Number(String(input.value).replace(/[£,\s]/g, ""));
        input.setAttribute("data-dirty", "false");
        if (!isFinite(value) || value < 0) {
          input.value = committed;
          helpers.showToast("That is not an amount of stock. Your records are unchanged.");
          return;
        }
        if (Math.abs(value - Number(committed)) < 1e-9) return;
        var next = JSON.parse(JSON.stringify(liveBook()));
        if (!next.stock) next.stock = { openingValue: 0, closingValue: 0 };
        next.stock[field] = value;
        helpers.commitBook(
          next,
          "change the " + (field === "openingValue" ? "opening" : "closing") + " stock",
          "Changed the stock figures.",
        );
      });
    });
  }

  // The register's assets that the business owned when the year began. One that it bought during
  // the year has a purchase line that names it, or a date inside the year.
  function assetsHeldAtStart(book, lines) {
    function day(date) {
      return typeof date === "string" ? date.slice(0, 10) : date.toISOString().slice(0, 10);
    }
    var bought = lines
      .filter(function (line) {
        return line.sourceJournalID === "purchases";
      })
      .map(function (line) {
        return line["diya-gl:assetID"];
      });
    return (book.fixedAssets || []).filter(function (asset) {
      if (asset.assetID && bought.indexOf(asset.assetID) !== -1) return false;
      return !asset.acquiredDate || day(asset.acquiredDate) < day(book.documentInfo.periodCoveredStart);
    });
  }

  /** The property accounts a new book takes, from the new-book form's own boxes. */
  function propertyOf(values) {
    return [values.ukProperty ? "uk" : null, values.foreignProperty ? "foreign" : null].filter(Boolean);
  }

  global.DiyaGlEntryForms = {
    assetsHeldAtStart: assetsHeldAtStart,
    bookWithEmployee: bookWithEmployee,
    employeeBox: employeeBox,
    wayIn: wayIn,
    propertyOf: propertyOf,
    wholeMonthPeriod: wholeMonthPeriod,
    accountingPeriod: accountingPeriod,
    stockField: stockField,
    bindStockFields: bindStockFields,
  };
})(typeof window === "undefined" ? globalThis : window);
