// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/summary-entry-property.js
//
// The property quick entries, on se.html and bst.html, for a person who lets property and has a
// quarter's totals and no spreadsheet:
//   ?summary=uk-property&taxYear=2026-27&to=2026-07-05
//   ?summary=foreign-property&taxYear=2026-27&to=2026-07-05
// summary-entry.js has the three screens and summary-entry-itsa.js the form with a column for each
// quarter; this file has the rows, on the property accounts of a DIYA-GL book (those
// whose ids start uk-property- and foreign-property-), which feed no trade. A book without those accounts gets them when it is saved.
// Rows stand in blocks. UK property is one block, and each property let with someone else is a
// block of its own, whose costs go each quarter or once a year (the register's expensesAtYearEnd).
// Property abroad is a block for each property, with its country and, from 2026-27, HMRC's ID of it.
// Expenses go as one total, on an account of its own, or by category. HMRC takes one total for UK
// property when the year's income is under £90,000, and for property abroad whatever the income. It
// takes one kind for all of them, so it is one question for the whole form, and a book that already
// holds one kind keeps to it.

(function (global) {
  "use strict";

  var entryScreens = global.DiyaGlSummaryEntry;
  var parts = entryScreens.parts;
  var quarterForms = global.DiyaGlSummaryEntryItsa;
  var form = quarterForms.form;
  var esc = parts.esc;

  var LIMIT_PENCE = 9000000;
  // The first tax year whose updates run from 6 April, and the first that takes property abroad by property.
  var FIRST_CUMULATIVE_YEAR = 2025;
  var FIRST_YEAR_BY_PROPERTY = 2026;
  var LAST_COLUMN = 3;
  var REF_FIELD = "diya-gl:propertyRef";
  var REGISTER_FIELD = "diya-gl:properties";
  var HMRC_ID = /^\S{1,50}$/;

  // ============================== the rows ==============================
  // group   income, tax (taken off, and no income), expenses, residential (finance costs, whose tax
  //         relief is apart from the profit) or annual (for the annual submission alone)

  function row(id, journal, account, group, label, hint) {
    return { id: id, account: account, journal: journal, group: group, label: label, hint: hint };
  }

  function costRows(location) {
    return [
      row(
        "premises",
        "purchases",
        location + "-property-rent-rates-insurance-and-ground-rents",
        "expenses",
        "Premises",
        "Rent, rates, insurance and ground rents.",
      ),
      row("repairs", "purchases", location + "-property-repairs-and-maintenance", "expenses", "Repairs", "Repairs and maintenance."),
      row(
        "finance",
        "purchases",
        location + "-property-non-residential-finance-costs",
        "expenses",
        "Finance costs, not residential",
        "Loan interest on property that is not a home.",
      ),
      row(
        "professional",
        "purchases",
        location + "-property-legal-management-and-other-professional-fees",
        "expenses",
        "Professional fees",
        "Legal, management and agents' fees.",
      ),
      row(
        "services",
        "purchases",
        location + "-property-costs-of-services",
        "expenses",
        "Services",
        "Services to tenants, wages included.",
      ),
      row("travel", "purchases", location + "-property-travel-expenses", "expenses", "Travel", "Journeys for the lettings."),
      row(
        "other",
        "purchases",
        location + "-property-other-allowable-expenses",
        "expenses",
        "Other expenses",
        "Costs with no row of their own.",
      ),
    ];
  }

  function residentialRow(location) {
    return row(
      "residential",
      "purchases",
      location + "-property-residential-finance-costs",
      "residential",
      "Residential finance costs",
      "Mortgage interest and loan fees on homes you let.",
    );
  }

  var RENT_A_ROOM = row(
    "rent-a-room",
    "sales",
    "uk-property-rent-a-room",
    "income",
    "Rent a room",
    "Rent for a furnished room in your own home.",
  );

  var LOCATIONS = {
    uk: {
      full: [
        row("rent", "sales", "uk-property-total-rent", "income", "Rent", "Rents received, before any costs."),
        row(
          "premiums",
          "sales",
          "uk-property-premiums-for-the-grant-of-a-lease",
          "income",
          "Lease premiums",
          "Premiums for the grant of a lease.",
        ),
        row(
          "reverse-premiums",
          "sales",
          "uk-property-reverse-premiums-and-inducements",
          "income",
          "Reverse premiums",
          "Payments to you to take a lease.",
        ),
        row(
          "other-income",
          "sales",
          "uk-property-other-income",
          "income",
          "Other property income",
          "Income from property that is not rent.",
        ),
        RENT_A_ROOM,
        row("tax", "sales", "uk-property-tax-taken-off-rent", "tax", "Tax taken off rent", "Tax that a tenant or an agent took off."),
      ]
        .concat(costRows("uk"))
        .concat([
          residentialRow("uk"),
          row(
            "domestic",
            "purchases",
            "uk-property-replacing-domestic-items",
            "annual",
            "Replacing domestic items",
            "For the annual submission: furniture and appliances replaced.",
          ),
          row(
            "machinery",
            "purchases",
            "uk-property-plant-and-machinery",
            "annual",
            "Plant and machinery",
            "For the annual submission: equipment for the lettings.",
          ),
          row(
            "zero-emission",
            "purchases",
            "uk-property-zero-emission-cars",
            "annual",
            "Zero-emission cars",
            "For the annual submission: cars for the lettings.",
          ),
          row(
            "private-use",
            "sales",
            "uk-property-private-use-adjustment",
            "annual",
            "Private use adjustment",
            "For the annual submission: your own use of costs claimed.",
          ),
          row(
            "balancing",
            "sales",
            "uk-property-balancing-charge",
            "annual",
            "Balancing charge",
            "For the annual submission: on equipment sold.",
          ),
        ]),
      total: row(
        "expenses",
        "purchases",
        "uk-property-expenses-as-one-total",
        "expenses",
        "Expenses",
        "Every expense but residential finance costs, as one total.",
      ),
    },
    foreign: {
      full: [
        row("rent", "sales", "foreign-property-rents-and-other-receipts", "income", "Rent", "Rents and other receipts, in pounds."),
        row(
          "premiums",
          "sales",
          "foreign-property-premiums-for-the-grant-of-a-lease",
          "income",
          "Lease premiums",
          "Premiums for the grant of a lease.",
        ),
        row(
          "other-income",
          "sales",
          "foreign-property-other-income",
          "income",
          "Other property income",
          "Income from the property that is not rent.",
        ),
        row("foreign-tax", "sales", "foreign-property-foreign-tax-taken-off-or-paid", "tax", "Foreign tax", "Tax paid abroad on the rent."),
        row("uk-tax", "sales", "foreign-property-uk-tax-taken-off-rent", "tax", "UK tax taken off", "UK tax taken off the rent."),
      ]
        .concat(costRows("foreign"))
        .concat([
          residentialRow("foreign"),
          row(
            "domestic",
            "purchases",
            "foreign-property-replacing-domestic-items",
            "annual",
            "Replacing domestic items",
            "For the annual submission: furniture and appliances replaced.",
          ),
        ]),
      total: row(
        "expenses",
        "purchases",
        "foreign-property-expenses-as-one-total",
        "expenses",
        "Expenses",
        "Every expense but residential finance costs, as one total.",
      ),
    },
  };

  var ACCOUNTS = {};
  Object.keys(LOCATIONS).forEach(function (location) {
    ACCOUNTS[location] = {};
    LOCATIONS[location].full.concat(LOCATIONS[location].total).forEach(function (one) {
      ACCOUNTS[location][one.account] = one;
    });
  });

  function templatesOf(location, group) {
    return LOCATIONS[location].full.filter(function (one) {
      return one.group === group;
    });
  }

  // ============================== the blocks ==============================
  // A block is { key, property }: key starts its rows' ids, and property is null for the UK property
  // that a person lets alone.

  function blocksOf(entry) {
    var blocks = entry.model.properties.map(function (property) {
      return { key: property.key + "-", property: property };
    });
    return entry.kind.location === "uk" ? [{ key: "", property: null }].concat(blocks) : blocks;
  }

  function propertyTitle(entry, property) {
    return property.name.trim() || "Property " + (entry.model.properties.indexOf(property) + 1);
  }

  function isLastQuarter(entry) {
    return quarterForms.columnsOf(entry.period).length === LAST_COLUMN + 1;
  }

  // The rows a block shows. A total stands for its group in the short form; a figure that the short
  // form has no row for keeps its own.
  function blockRows(entry, block) {
    var location = entry.kind.location;
    var short = entry.model.band === "total";
    var isJoint = location === "uk" && block.property !== null;
    var wanted;
    if (short) {
      var kept = LOCATIONS[location].full.filter(function (one) {
        if (one.id === RENT_A_ROOM.id) return !isJoint && entry.model.rentARoom;
        if (one.id === "foreign-tax") return true;
        return (one.group === "tax" || one.group === "annual") && hasFigure(entry, block, one);
      });
      var rent = templatesOf(location, "income")[0];
      wanted = [Object.assign({}, rent, { id: "income", label: "Income", hint: incomeHint(location, isJoint) })]
        .concat(
          kept.filter(function (one) {
            return one.group !== "annual";
          }),
        )
        .concat([LOCATIONS[location].total, templatesOf(location, "residential")[0]])
        .concat(
          kept.filter(function (one) {
            return one.group === "annual";
          }),
        );
    } else if (isJoint) {
      wanted = [Object.assign({}, templatesOf("uk", "income")[0], { hint: incomeHint("uk", true) })]
        .concat(templatesOf("uk", "expenses"))
        .concat(templatesOf("uk", "residential"));
    } else {
      wanted = LOCATIONS[location].full;
    }
    var atYearEnd = isJoint && block.property.expensesAtYearEnd;
    return wanted
      .filter(function (one) {
        return !atYearEnd || one.group === "income" || isLastQuarter(entry);
      })
      .map(function (one) {
        var shown = Object.assign({}, one, { id: block.key + one.id, template: one.id });
        if (block.property) {
          shown.propertyRef = block.property.ref;
          shown.title = propertyTitle(entry, block.property) + ": " + one.label;
        }
        if (atYearEnd && one.group !== "income") shown.onlyColumn = LAST_COLUMN;
        if (!entry.model.entries[shown.id]) entry.model.entries[shown.id] = {};
        shown.block = block;
        return shown;
      });
  }

  function incomeHint(location, isJoint) {
    if (isJoint) return "Your own share of the rent.";
    return location === "uk" ? "Everything you received from letting, as one total." : "Everything you received, in pounds.";
  }

  function hasFigure(entry, block, template) {
    var typed = entry.model.entries[block.key + template.id];
    return (
      (!!typed && !form.isBlank(typed)) ||
      heldLines(entry, block).some(function (line) {
        return line.accountMainID === template.account;
      })
    );
  }

  function rowsOf(entry) {
    return blocksOf(entry).reduce(function (rows, block) {
      return rows.concat(blockRows(entry, block));
    }, []);
  }

  // For each block's short form, the rows of the full one that each total stands for. Rent a room is
  // a row in both.
  function bandGroups(entry) {
    var location = entry.kind.location;
    return blocksOf(entry).reduce(function (groups, block) {
      function group(total, name, postsAs) {
        return {
          total: block.key + total,
          postsAs: block.key + postsAs,
          rows: templatesOf(location, name)
            .filter(function (one) {
              return one.id !== RENT_A_ROOM.id;
            })
            .map(function (one) {
              return block.key + one.id;
            }),
        };
      }
      return groups.concat([group("income", "income", "rent"), group("expenses", "expenses", "other")]);
    }, []);
  }

  // Every row id of a block, so that each has an entry before the form changes.
  function fillEntries(entry) {
    blocksOf(entry).forEach(function (block) {
      LOCATIONS[entry.kind.location].full.concat([LOCATIONS[entry.kind.location].total, { id: "income" }]).forEach(function (one) {
        var id = block.key + one.id;
        if (!entry.model.entries[id]) entry.model.entries[id] = {};
      });
    });
  }

  // ============================== what the book holds ==============================

  function isPropertyLine(location, line) {
    var account = ACCOUNTS[location][line.accountMainID];
    return !!account && account.journal === line.sourceJournalID;
  }

  // The block a line belongs to. A UK line that names no joint property is in the first block.
  function blockOfLine(entry, line) {
    var blocks = blocksOf(entry);
    return (
      blocks.filter(function (block) {
        return block.property && block.property.ref === line[REF_FIELD];
      })[0] || (entry.kind.location === "uk" ? blocks[0] : null)
    );
  }

  function heldLines(entry, block) {
    if (!entry.model.base) return [];
    return entry.model.base.lines.filter(function (line) {
      if (!isPropertyLine(entry.kind.location, line)) return false;
      var of = blockOfLine(entry, line);
      return !!of && of.key === block.key;
    });
  }

  // A VAT registered business counts a line without its VAT. Any other counts the whole of it.
  function netPence(entry, line) {
    var isRegistered = entry.model.base.book.entityInformation["diya-gl:vatRegistered"] === true;
    var net = isRegistered ? global.DiyaGlLineVat.figuresOf(line).net : Number(line.amount);
    return Math.round(net * 100) * (line.documentType === "credit-note" ? -1 : 1);
  }

  // What the book's own lines put in a row for a quarter, in pounds, or null where the block has none.
  function heldAt(entry, shown, index) {
    var columns = quarterForms.columnsOf(entry.period);
    var lines = heldLines(entry, shown.block).filter(function (line) {
      // Costs asked for once a year are held by the year's costs, and not by its rents.
      if (shown.onlyColumn !== undefined) return ACCOUNTS[entry.kind.location][line.accountMainID].group !== "income";
      return form.columnOfDay(columns, line.postingDate) === index;
    });
    if (lines.length === 0) return null;
    var pence = lines.reduce(function (sum, line) {
      return belongsTo(shown, ACCOUNTS[entry.kind.location][line.accountMainID], entry) ? sum + netPence(entry, line) : sum;
    }, 0);
    return parts.pounds(pence);
  }

  function belongsTo(shown, account, entry) {
    if (entry.model.band === "full") return account.id === shown.template;
    if (shown.template === "income") return account.group === "income" && (account.id !== RENT_A_ROOM.id || !entry.model.rentARoom);
    if (shown.template === "expenses") return account.group === "expenses";
    return account.id === shown.template;
  }

  // The kind of costs that the book's own lines are, which the form keeps to: "total", "full" or null.
  function heldBand(entry) {
    var totalAccount = LOCATIONS[entry.kind.location].total.account;
    var costs = entry.model.base.lines.filter(function (line) {
      return isPropertyLine(entry.kind.location, line) && ACCOUNTS[entry.kind.location][line.accountMainID].group === "expenses";
    });
    if (costs.length === 0) return null;
    return costs.some(function (line) {
      return line.accountMainID !== totalAccount;
    })
      ? "full"
      : "total";
  }

  function registerOf(book) {
    return book[REGISTER_FIELD] || [];
  }

  // The properties that have a block: each one abroad, or each one in the UK let with someone else.
  function propertiesFrom(book, location) {
    return registerOf(book)
      .filter(function (property) {
        return property.location === location && (location === "foreign" || property.jointlyLet === true);
      })
      .map(function (property, index) {
        return {
          key: "p" + (index + 1),
          ref: property.propertyRef,
          name: property.name,
          expensesAtYearEnd: property.expensesAtYearEnd === true,
          countryCode: property.countryCode || "",
          hmrcPropertyId: property.hmrcPropertyId || "",
        };
      });
  }

  function newProperty(entry) {
    var model = entry.model;
    var book = model.base ? model.base.book : {};
    var taken = registerOf(book)
      .map(function (property) {
        return property.propertyRef;
      })
      .concat(
        model.properties.map(function (property) {
          return property.ref;
        }),
      );
    var number = 1;
    while (taken.indexOf(entry.kind.location + "-" + number) !== -1) number++;
    model.lastKey++;
    return {
      key: "p" + model.lastKey,
      ref: entry.kind.location + "-" + number,
      name: "",
      expensesAtYearEnd: false,
      countryCode: "",
      hmrcPropertyId: "",
    };
  }

  // Puts the totals this page wrote back in the rows, and gives the book's other lines.
  function read(entry, bookLines) {
    var model = entry.model;
    var location = entry.kind.location;
    var book = model.base.book;
    var columns = quarterForms.columnsOf(entry.period);
    var days = columns.map(function (quarter) {
      return form.totalDay(quarter, book);
    });
    model.properties = propertiesFrom(book, location);
    model.lastKey = model.properties.length;
    if (location === "foreign" && model.properties.length === 0) model.properties.push(newProperty(entry));
    model.entries = {};
    model.openTotals = {};
    fillEntries(entry);
    var sums = {};
    var others = [];
    bookLines.forEach(function (line) {
      var column = days.indexOf(line.postingDate);
      var block = isPropertyLine(location, line) ? blockOfLine(entry, line) : null;
      if (line["diya-gl:summary"] !== true || line.taxCode !== "NA" || column === -1 || !block) {
        others.push(line);
        return;
      }
      var id = block.key + ACCOUNTS[location][line.accountMainID].id;
      sums[id] = sums[id] || {};
      sums[id][column] = (sums[id][column] || 0) + netPence(entry, line);
    });
    Object.keys(sums).forEach(function (id) {
      Object.keys(sums[id]).forEach(function (column) {
        model.entries[id][column] = parts.amountText(sums[id][column]);
        model.openTotals[id + "-" + column] = true;
      });
    });
    model.base.lines = others;
    var hasSingles = bandGroups(entry).some(function (group) {
      return (
        /expenses$/.test(group.total) &&
        group.rows.some(function (id) {
          return !form.isBlank(model.entries[id]);
        })
      );
    });
    model.rentARoom = hasFigure(entry, blocksOf(entry)[0], RENT_A_ROOM);
    model.band = heldBand(entry) || (hasSingles ? "full" : "total");
    if (model.band === "total") {
      // The one total has an account of its own, so only the income is summed.
      quarterForms.changeBand(
        entry,
        "total",
        bandGroups(entry).filter(function (group) {
          return /income$/.test(group.total);
        }),
      );
      openTotalsOf(entry, bandGroups(entry));
    }
    return others;
  }

  // A total stays open to change beside the book's own lines when it holds a figure.
  function openTotalsOf(entry, groups) {
    groups.forEach(function (group) {
      group.rows.concat(group.total).forEach(function (id) {
        var typed = entry.model.entries[id];
        if (typed.split) return;
        Object.keys(typed).forEach(function (column) {
          if (typed[column]) entry.model.openTotals[id + "-" + column] = true;
        });
      });
    });
  }

  // ============================== the book ==============================

  function isUsed(entry, block) {
    var property = block.property;
    if (!property) return true;
    var inRegister = registerOf(entry.model.base.book).some(function (one) {
      return one.propertyRef === property.ref;
    });
    return (
      inRegister ||
      !!(property.name.trim() || property.countryCode || property.hmrcPropertyId.trim()) ||
      blockRows(entry, block).some(function (shown) {
        return !form.isBlank(entry.model.entries[shown.id]);
      })
    );
  }

  function usedProperties(entry) {
    return blocksOf(entry)
      .filter(function (block) {
        return block.property && isUsed(entry, block);
      })
      .map(function (block) {
        return block.property;
      });
  }

  function byProperty(period) {
    return form.startYearOf(period.taxYear) >= FIRST_YEAR_BY_PROPERTY;
  }

  function registerEntry(entry, property, held) {
    var kept = Object.assign({}, held, { propertyRef: property.ref, name: property.name.trim(), location: entry.kind.location });
    if (entry.kind.location === "uk") {
      kept.jointlyLet = true;
      kept.expensesAtYearEnd = property.expensesAtYearEnd;
    } else {
      kept.countryCode = property.countryCode;
      if (property.hmrcPropertyId.trim()) kept.hmrcPropertyId = property.hmrcPropertyId.trim();
      else delete kept.hmrcPropertyId;
    }
    return kept;
  }

  /** The book with the property accounts it lacks, and the properties the form names. */
  function bookToKeep(entry) {
    var book = entry.model.base.book;
    var accounts = Object.assign({}, book.accounts);
    ["sales", "purchases"].forEach(function (table) {
      accounts[table] = Object.assign({}, entry.model.propertyAccounts[table], accounts[table]);
    });
    var used = usedProperties(entry);
    var register = registerOf(book).map(function (held) {
      var property = used.filter(function (one) {
        return one.ref === held.propertyRef;
      })[0];
      return property ? registerEntry(entry, property, held) : held;
    });
    used.forEach(function (property) {
      var isHeld = registerOf(book).some(function (held) {
        return held.propertyRef === property.ref;
      });
      if (!isHeld) register.push(registerEntry(entry, property, {}));
    });
    var kept = Object.assign({}, book, { accounts: accounts });
    if (register.length) kept[REGISTER_FIELD] = register;
    return kept;
  }

  // The accounts that a new book for this kind of property has and one for a trade alone has not.
  function propertyAccountsOf(engine, product, location, yearEnd) {
    var trade = { product: product, businessName: "Property", yearEnd: yearEnd };
    var without = engine.buildNewBook(trade).accounts;
    var withProperty = engine.buildNewBook(Object.assign({ property: [location] }, trade)).accounts;
    var accounts = {};
    ["sales", "purchases"].forEach(function (table) {
      accounts[table] = {};
      Object.keys(withProperty[table]).forEach(function (id) {
        if (!without[table][id]) accounts[table][id] = withProperty[table][id];
      });
    });
    return accounts;
  }

  function propertyProblems(entry) {
    var problems = [];
    var ids = {};
    usedProperties(entry).forEach(function (property) {
      var title = propertyTitle(entry, property);
      if (!property.name.trim()) problems.push(title + ": enter a name for the property, such as its address.");
      if (entry.kind.location !== "foreign") return;
      if (!property.countryCode) problems.push(title + ": choose the country it is in.");
      if (!byProperty(entry.period)) return;
      var id = property.hmrcPropertyId.trim();
      if (!HMRC_ID.test(id)) problems.push(title + ": enter the ID that HMRC gave the property, with no spaces.");
      else if (ids[id]) problems.push(title + " and " + ids[id] + " have the same HMRC property ID. Each property has its own.");
      else ids[id] = title;
    });
    return problems;
  }

  function lines(entry) {
    var model = entry.model;
    var columns = quarterForms.columnsOf(entry.period);
    var rows = rowsOf(entry);
    var built = quarterForms.linesFromRows(rows, model.entries, columns, model.base.book, model.base.lines);
    built.errors = propertyProblems(entry).concat(built.errors);
    if (entry.kind.location === "uk" && model.band === "total" && !built.errors.length) {
      var received = rows
        .filter(function (shown) {
          return shown.group === "income";
        })
        .reduce(function (sum, shown) {
          var held = columns.map(function (_, index) {
            return Math.round((heldAt(entry, shown, index) || 0) * 100);
          });
          return form.columnTotals(model.entries[shown.id], columns).concat(held).reduce(add, sum);
        }, 0);
      if (received >= LIMIT_PENCE) {
        built.errors.push(
          heldBand(entry) === "total"
            ? "The income is £90,000 or more, so HMRC takes each kind of expense on its own. Open the book, and give each expense in it its own account."
            : "The income is £90,000 or more, so HMRC takes expenses by category. Choose “£90,000 or more”.",
        );
      }
    }
    return built;
  }

  function add(sum, amount) {
    return sum + amount;
  }

  // ============================== the page ==============================

  function renderBand(entry) {
    var held = heldBand(entry);
    var isUk = entry.kind.location === "uk";
    var isTotal = entry.model.band === "total";
    return (
      '<fieldset class="summary-place"><legend>' +
      (isUk ? "UK property income for the whole year" : "How your expenses go to HMRC") +
      "</legend>" +
      (held
        ? '<p class="summary-band-hint">The book has its expenses ' +
          (held === "full" ? "by category" : "as one total") +
          ", so this page asks for them the same way.</p>"
        : parts.radio("summary-band", "total", isUk ? "Under £90,000" : "As one total", isTotal) +
          parts.radio("summary-band", "full", isUk ? "£90,000 or more, or expenses by category" : "By category", !isTotal) +
          '<p class="summary-band-hint">' +
          (isUk
            ? "Under £90,000, HMRC takes your expenses as one total."
            : "HMRC takes them the same way for every property abroad, whatever the income.") +
          "</p>") +
      (isUk && isTotal
        ? '<label class="summary-radio" for="summary-rent-a-room-asked"><input type="checkbox" id="summary-rent-a-room-asked"' +
          (entry.model.rentARoom ? " checked" : "") +
          " /> I let a furnished room in my own home</label>"
        : "") +
      "</fieldset>"
    );
  }

  function textField(property, field, label, hint) {
    var id = "summary-" + property.key + "-" + field;
    return (
      '<div class="editable-field"><label for="' +
      id +
      '">' +
      esc(label) +
      "</label>" +
      (hint ? '<p class="field-hint" id="' + id + '-hint">' + hint + "</p>" : "") +
      '<input type="text" autocomplete="off" id="' +
      id +
      '" data-property="' +
      property.key +
      '" data-property-field="' +
      field +
      '"' +
      (hint ? ' aria-describedby="' + id + '-hint"' : "") +
      ' value="' +
      esc(property[field]) +
      '" /></div>'
    );
  }

  // The property countries of HMRC's returns, by their three-letter codes. The browser has their
  // names, by the two-letter code after each.
  var COUNTRY_CODES =
    "AFGAF ALAAX ALBAL DZADZ ASMAS ANDAD AGOAO AIAAI ATGAG ARGAR ARMAM ABWAW AUSAU AUTAT AZEAZ BHSBS BHRBH BGDBD BRBBB BLRBY BELBE " +
    "BLZBZ BENBJ BMUBM BTNBT BOLBO BESBQ BIHBA BWABW BRABR VGBVG BRNBN BGRBG BFABF BDIBI KHMKH CMRCM CANCA CPVCV CYMKY CAFCF TCDTD " +
    "CHLCL CHNCN COLCO COMKM COGCG CODCD COKCK CRICR CIVCI HRVHR CUBCU CUWCW CYPCY CZECZ DNKDK DJIDJ DMADM DOMDO ECUEC EGYEG SLVSV " +
    "GNQGQ ERIER ESTEE SWZSZ ETHET FLKFK FROFO FJIFJ FINFI FRAFR GUFGF PYFPF GABGA GMBGM GEOGE DEUDE GHAGH GIBGI GRCGR GRLGL GRDGD " +
    "GLPGP GUMGU GTMGT GGYGG GINGN GNBGW GUYGY HTIHT HNDHN HKGHK HUNHU ISLIS INDIN IDNID IRNIR IRQIQ IRLIE IMNIM ISRIL ITAIT JAMJM " +
    "JPNJP JEYJE JORJO KAZKZ KENKE KIRKI PRKKP KORKR KWTKW KGZKG LAOLA LVALV LBNLB LSOLS LBRLR LBYLY LIELI LTULT LUXLU MACMO MDGMG " +
    "MWIMW MYSMY MDVMV MLIML MLTMT MHLMH MTQMQ MRTMR MUSMU MYTYT MEXMX FSMFM MDAMD MCOMC MNGMN MNEME MSRMS MARMA MOZMZ MMRMM NAMNA " +
    "NRUNR NPLNP NLDNL NCLNC NZLNZ NICNI NERNE NGANG NIUNU NFKNF MKDMK MNPMP NORNO OMNOM PAKPK PLWPW PSEPS PANPA PNGPG PRYPY PERPE " +
    "PHLPH PCNPN POLPL PRTPT PRIPR QATQA REURE ROURO RUSRU RWARW BLMBL SHNSH KNAKN LCALC MAFMF SPMPM VCTVC WSMWS SMRSM STPST SAUSA " +
    "SENSN SRBRS SYCSC SLESL SGPSG SXMSX SVKSK SVNSI SLBSB SOMSO ZAFZA SSDSS ESPES LKALK SDNSD SURSR SJMSJ SWESE CHECH SYRSY TWNTW " +
    "TJKTJ TZATZ THATH TLSTL TGOTG TKLTK TONTO TTOTT TUNTN TURTR TKMTM TCATC TUVTV UGAUG UKRUA AREAE USAUS URYUY UZBUZ VUTVU VATVA " +
    "VENVE VNMVN VIRVI WLFWF ESHEH YEMYE ZMBZM ZWEZW";

  var countries = null;
  function countryList() {
    if (!countries) {
      var names = new Intl.DisplayNames(["en-GB"], { type: "region" });
      countries = COUNTRY_CODES.split(" ")
        .map(function (codes) {
          return { code: codes.slice(0, 3), name: names.of(codes.slice(3)) };
        })
        .sort(function (a, b) {
          return a.name.localeCompare(b.name, "en-GB");
        });
    }
    return countries;
  }

  function countryName(code) {
    var found = countryList().filter(function (country) {
      return country.code === code;
    })[0];
    return found ? found.name : code;
  }

  function countryField(property) {
    var id = "summary-" + property.key + "-countryCode";
    return (
      '<div class="editable-field summary-eu-kind"><label for="' +
      id +
      '">Country</label><select id="' +
      id +
      '" data-property="' +
      property.key +
      '" data-property-field="countryCode"><option value="">Choose a country</option>' +
      countryList()
        .map(function (country) {
          return (
            '<option value="' +
            country.code +
            '"' +
            (country.code === property.countryCode ? " selected" : "") +
            ">" +
            esc(country.name) +
            "</option>"
          );
        })
        .join("") +
      "</select></div>"
    );
  }

  function renderHmrcId(property) {
    var origin = global.DIYA_GL_CLOUD_CONFIG.submitOrigin.replace(/\/$/, "");
    return textField(
      property,
      "hmrcPropertyId",
      "HMRC's property ID",
      "HMRC gives each property an ID when you send its details. Find it on Submit's foreign property details page, from " +
        '<a href="' +
        esc(origin + "/hmrc/itsa/dashboard.html") +
        '" target="_blank" rel="noopener">your Income Tax dashboard (opens in a new tab)</a>.',
    );
  }

  function renderCostTimes(property) {
    var name = "summary-" + property.key + "-costs";
    return (
      '<fieldset class="summary-place"><legend>When its expenses go to HMRC</legend>' +
      parts.radio(name, "quarter", "Each quarter", !property.expensesAtYearEnd) +
      parts.radio(name, "year", "Once a year, with the update to 5 April", property.expensesAtYearEnd) +
      "</fieldset>"
    );
  }

  function renderProperty(entry, columns, block) {
    var property = block.property;
    var isUk = entry.kind.location === "uk";
    var number = entry.model.properties.indexOf(property) + 1;
    var headingId = "summary-" + property.key + "-property";
    var isHeld = heldLines(entry, block).length > 0;
    var canRemove = !isHeld && (isUk || entry.model.properties.length > 1);
    return (
      '<section class="summary-property" aria-labelledby="' +
      headingId +
      '"><h3 id="' +
      headingId +
      '">' +
      (isUk ? "Property you let with someone else, " : "Property abroad, ") +
      number +
      '</h3><div class="summary-property-details">' +
      textField(property, "name", isUk ? "Its name or address" : "Name or address", "") +
      (isUk ? "" : countryField(property)) +
      (!isUk && byProperty(entry.period) ? renderHmrcId(property) : "") +
      (isUk ? renderCostTimes(property) : "") +
      "</div>" +
      (isUk && property.expensesAtYearEnd && !isLastQuarter(entry)
        ? '<p class="summary-quarters-note">Its expenses go with the update to 5 April, so this quarter takes its rent alone.</p>'
        : "") +
      form.renderRowList(entry, columns, blockRows(entry, block)) +
      (canRemove
        ? '<button type="button" class="btn btn-small" data-remove-property="' +
          property.key +
          '" aria-label="Remove ' +
          esc(propertyTitle(entry, property)) +
          '">Remove this property</button>'
        : "") +
      "</section>"
    );
  }

  function renderRows(entry) {
    if (!form.isPrepared(entry.model)) return form.renderReading();
    var columns = quarterForms.columnsOf(entry.period);
    var isUk = entry.kind.location === "uk";
    var blocks = blocksOf(entry);
    var named = blocks.filter(function (block) {
      return block.property;
    });
    return (
      renderBand(entry) +
      form.renderQuartersNote(columns) +
      (isUk && named.length ? '<h3 class="summary-block-name">Property you let on your own</h3>' : "") +
      (isUk ? form.renderRowList(entry, columns, blockRows(entry, blocks[0])) : "") +
      named
        .map(function (block) {
          return renderProperty(entry, columns, block);
        })
        .join("") +
      '<div class="summary-add-property">' +
      (isUk && !named.length
        ? "<p>HMRC takes the rent of each property you let with someone else on its own. Enter your own share.</p>"
        : "") +
      '<button type="button" class="btn" id="summary-add-property" data-add-property>' +
      (isUk ? "Add a property you let with someone else" : "Add another property") +
      "</button></div>" +
      form.renderHeldLines(entry, columns)
    );
  }

  function sumOf(figures) {
    return Object.keys(figures || {}).reduce(function (sum, name) {
      var value = figures[name];
      return sum + (typeof value === "number" ? value : sumOf(value));
    }, 0);
  }

  var TAX_FIELDS = ["taxDeducted", "foreignTaxPaidOrDeducted", "specialWithholdingTaxOrUkTaxPaid"];

  // Income, tax, costs, profit and residential finance costs of one set of figures, as the panel's lines.
  function answerLines(prefix, figures) {
    var income = figures.income || {};
    var costs = figures.expenses || {};
    var tax = TAX_FIELDS.reduce(function (sum, name) {
      return sum + (income[name] || 0);
    }, 0);
    var residential = costs.residentialFinancialCost || 0;
    var received = sumOf(income) - tax;
    var spent = sumOf(costs) - residential;
    var profit = Math.round((received - spent) * 100) / 100;
    return (
      form.answerLine(prefix + "income", "Income", received) +
      (tax ? form.answerLine(prefix + "tax", "Tax taken off", tax) : "") +
      form.answerLine(prefix + "expenses", "Expenses", spent) +
      form.answerLine(prefix + "profit", profit < 0 ? "Loss" : "Profit", Math.abs(profit), true) +
      (residential ? form.answerLine(prefix + "residential", "Residential finance costs", residential) : "")
    );
  }

  function hasResidential(figures) {
    return !!(figures.expenses && figures.expenses.residentialFinancialCost);
  }

  function renderAnswer(entry) {
    var answer = entry.model.answer;
    if (!answer) return '<p class="summary-boxes-lede">' + esc(entry.kind.words.panelWaits) + "</p>";
    var period = answer.period;
    var sets = entry.kind.location === "uk" ? [period] : period.entries;
    var notes = [];
    if (sets.some(hasResidential)) notes.push("HMRC gives the tax relief on residential finance costs apart from the profit.");
    if (period.heldToYearEnd && period.heldToYearEnd.length) {
      notes.push(
        form.pounds(
          period.heldToYearEnd.reduce(function (sum, line) {
            return sum + line.amount;
          }, 0),
        ) + " of expenses waits for the update to 5 April.",
      );
    }
    var annual = entry.kind.location === "uk" ? [answer.annual] : answer.annual.entries;
    var forYear = annual.reduce(function (sum, figures) {
      return sum + sumOf(figures.allowances) + sumOf(figures.adjustments);
    }, 0);
    if (forYear) notes.push(form.pounds(forYear) + " is for the annual submission, and not for this update.");
    return (
      '<p class="summary-answer-period">' +
      esc(parts.periodWords({ from: period.periodDates.periodStartDate, to: period.periodDates.periodEndDate })) +
      "</p>" +
      (sets.length
        ? sets
            .map(function (figures, index) {
              return (
                (entry.kind.location === "uk" ? "" : "<h4>" + esc(entryName(entry, period.entryKey, figures)) + "</h4>") +
                '<dl class="summary-box-list">' +
                answerLines(entry.kind.location === "uk" ? "" : index + "-", figures) +
                "</dl>"
              );
            })
            .join("")
        : '<p class="summary-boxes-lede">Enter a figure for a property.</p>') +
      notes
        .map(function (note) {
          return '<p class="summary-box-note">' + esc(note) + "</p>";
        })
        .join("")
    );
  }

  // An entry's name: its country up to 2025-26, and its property after that.
  function entryName(entry, entryKey, figures) {
    if (entryKey === "countryCode") return countryName(figures.countryCode);
    return entry.model.properties.filter(function (property) {
      return property.hmrcPropertyId.trim() === figures.propertyId;
    })[0].name;
  }

  // ============================== the kinds ==============================

  function capitalised(name) {
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  function kindOf(location, id, name, words) {
    return Object.assign({}, quarterForms.KIND, {
      id: id,
      location: location,
      title: capitalised(name) + " quick entry",
      heading: "Your " + name + " update from your totals",
      intro:
        "Enter each quarter's totals. Each total becomes a line in a DIYA-GL book, which this browser keeps once you save it. A trade in the same book stays as it is.",
      words: Object.assign({}, quarterForms.KIND.words, words),
      structures: { se: "Landlord (Self Employed book)", bst: "Landlord (Basic Sole Trader book)" },
      takes: function (manifest) {
        return manifest.submitActivities.indexOf(id) !== -1;
      },
      offered: function () {
        return form.isTaken(id);
      },
      periodLine: function (period) {
        return form.quarterLine(capitalised(name), period);
      },
      periodInSentence: function (period) {
        return form.quarterLine(name, period);
      },
      note: function () {
        return "";
      },
      refusal: function (product, period, covered, noRatesMessage, host) {
        return host.loadEngine().then(function (loaded) {
          var years = loaded.engine.quarterlyUpdateTaxYears().filter(function (year) {
            return form.startYearOf(year) >= FIRST_CUMULATIVE_YEAR;
          });
          return quarterForms.refusalOf(period, years);
        });
      },
      otherPages: function (product) {
        return product === "se"
          ? [{ page: "bst.html", words: "No bank, VAT or payroll to record? Use the Basic Sole Trader page." }]
          : [{ page: "se.html", words: "Bank, VAT or payroll too? Use the Self Employed page." }];
      },
      newBook: function (engine, business) {
        return engine.buildNewBook(Object.assign({ property: [location] }, business));
      },
      blank: function () {
        return {
          entries: {},
          band: "total",
          rentARoom: false,
          properties: location === "foreign" ? [Object.assign({ key: "p1", ref: "foreign-1" }, BLANK_PROPERTY)] : [],
          lastKey: 1,
          openTotals: {},
          propertyAccounts: { sales: {}, purchases: {} },
          preparedFor: null,
        };
      },
      read: read,
      prepare: function (entry, loaded) {
        if (entry.model.preparedFor === entry.model.base) return Promise.resolve(false);
        entry.model.preparedFor = entry.model.base;
        entry.model.propertyAccounts = propertyAccountsOf(
          loaded.engine,
          entry.product,
          location,
          entry.kind.yearEnd(entry.product, entry.period),
        );
        return Promise.resolve(true);
      },
      renderRows: renderRows,
      lines: lines,
      holdsFigures: function (entry) {
        return blocksOf(entry).some(function (block) {
          return heldLines(entry, block).length > 0;
        });
      },
      bookToKeep: bookToKeep,
      derive: function (entry, loaded, book, bookLines) {
        var period = { periodStartDate: form.startYearOf(entry.period.taxYear) + "-04-06", periodEndDate: entry.period.to };
        var year = { taxYear: entry.period.taxYear };
        return Promise.resolve(
          location === "uk"
            ? {
                period: loaded.engine.deriveUkPropertyPeriod(book, bookLines, period),
                annual: loaded.engine.deriveUkPropertyAnnual(book, bookLines, year),
              }
            : {
                period: loaded.engine.deriveForeignPropertyPeriod(book, bookLines, period),
                annual: loaded.engine.deriveForeignPropertyAnnual(book, bookLines, year),
              },
        );
      },
      renderAnswer: renderAnswer,
      change: function (entry, target) {
        if (target.name === "summary-band") {
          fillEntries(entry);
          quarterForms.changeBand(entry, target.value, bandGroups(entry));
          return true;
        }
        if (target.id === "summary-rent-a-room-asked") {
          entry.model.rentARoom = target.checked;
          return true;
        }
        var costs = /^summary-(p\d+)-costs$/.exec(target.name || "");
        if (!costs) return false;
        propertyAt(entry, costs[1]).expensesAtYearEnd = target.value === "year";
        return true;
      },
      input: function (entry, target) {
        var key = target.getAttribute("data-property");
        if (!key) return false;
        propertyAt(entry, key)[target.getAttribute("data-property-field")] = target.value;
        return true;
      },
      press: function (entry, button) {
        var key = button.getAttribute("data-remove-property");
        if (key) {
          entry.model.properties = entry.model.properties.filter(function (property) {
            return property.key !== key;
          });
          return true;
        }
        if (!button.hasAttribute("data-add-property")) return false;
        entry.model.properties.push(newProperty(entry));
        return true;
      },
      focusAfterPress: function (entry, button) {
        if (!button.hasAttribute("data-add-property")) return "summary-add-property";
        return "summary-" + entry.model.properties[entry.model.properties.length - 1].key + "-name";
      },
      feeds: function (line) {
        return isPropertyLine(location, line);
      },
      holdsColumn: function (entry, index) {
        var columns = quarterForms.columnsOf(entry.period);
        return entry.model.base.lines.some(function (line) {
          return isPropertyLine(location, line) && form.columnOfDay(columns, line.postingDate) === index;
        });
      },
      heldAt: heldAt,
      firstField: function (entry, rowId) {
        var shown = rowsOf(entry).filter(function (one) {
          return one.id === rowId;
        })[0];
        var first = shown.onlyColumn || 0;
        while (heldAt(entry, shown, first) !== null && !entry.model.openTotals[rowId + "-" + first]) first++;
        return "summary-" + rowId + "-" + first;
      },
    });
  }

  var BLANK_PROPERTY = { name: "", expensesAtYearEnd: false, countryCode: "", hmrcPropertyId: "" };

  function propertyAt(entry, key) {
    return entry.model.properties.filter(function (property) {
      return property.key === key;
    })[0];
  }

  var RECORDS = "HMRC asks for a record of each rent and each cost. Add a line for each one when you have them.";
  var UK_KIND = kindOf("uk", "uk-property", "UK property", {
    panel: "Your UK property update",
    filing: "UK property update",
    name: "Your name, or the lettings' name",
    records: RECORDS,
  });
  var FOREIGN_KIND = kindOf("foreign", "foreign-property", "foreign property", {
    panel: "Your foreign property update",
    filing: "foreign property update",
    name: "Your name, or the lettings' name",
    records: RECORDS,
  });
  entryScreens.addKind(UK_KIND);
  entryScreens.addKind(FOREIGN_KIND);

  global.DiyaGlSummaryEntryProperty = {
    LOCATIONS: LOCATIONS,
    UK_KIND: UK_KIND,
    FOREIGN_KIND: FOREIGN_KIND,
    rowsOf: rowsOf,
    countryList: countryList,
  };
})(typeof window !== "undefined" ? window : globalThis);
