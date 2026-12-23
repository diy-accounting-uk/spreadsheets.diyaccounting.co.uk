// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// diya-gl/headlines.js
//
// The "year at a glance" strip: four stat tiles and two pies, mounted once
// at the top of the DIYA-GL page's main column, plus the "through the year"
// charts (the outgoings-by-category bar, the monthly columns and the
// cumulative-profit line) collapsed underneath.
//
// mountHeadlines(container, opts) paints the strip into container and
// returns { refresh(snapshot) } so a caller can repaint after every load or
// edit without re-mounting. opts carries three things this module never
// computes for itself: the books-page snapshot data.js builds
// (window.DIYA_GL_SNAPSHOT's shape), the pure headlinesFromReport()
// function from app/lib/headlines.js (so the browser and the Node test
// derive the same tiles from the same R keys), and formatMoney (the page's
// own currency formatter, so the strip's figures render exactly like every
// other figure on the page).
//
// This module builds its own minimal R document from the snapshot's
// already-calculated sub-objects (annual, fixedAssets, stock, debtors,
// incomeTax) rather than from a raw sheet/cell results map, because the
// snapshot data.js assembles carries only those derived views, not the
// full results object the R keys nominally come from. Every value the
// adapter reads traces back to the same calculated figures those keys
// name -- see reportFromSnapshot() below.

(function (global) {
  "use strict";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmtPercent(share) {
    // A share that rounds to nil prints with no minus sign.
    return (share * 100).toFixed(1).replace("-0.0", "0.0") + "%";
  }

  // ============================== R adapter ==============================

  // The Debtors & Creditors sheet's "Amount owed by customers" total (C29)
  // is the year's opening debtor balance plus every month's new sales not
  // yet received -- not a running balance that falls as customers pay, but
  // a cumulative count of invoiced-and-outstanding sales across the year.
  // The snapshot's debtors object carries the same opening figure and the
  // same twelve monthly figures the sheet does, so summing them here
  // reproduces C29 exactly.
  function debtorsTotal(debtors) {
    var total = (debtors && debtors.opening) || 0;
    var monthly = (debtors && debtors.monthly) || [];
    for (var i = 0; i < monthly.length; i++) total += monthly[i];
    return total;
  }

  var EXPENSE_CELL_KEYS = [
    ["C11", "employeeCosts"],
    ["C12", "premisesCosts"],
    ["C13", "repairs"],
    ["C14", "generalAdmin"],
    ["C15", "motorExpenses"],
    ["C16", "travel"],
    ["C17", "advertising"],
    ["C18", "legalProfessional"],
    ["C19", "badDebts"],
    ["C20", "interestFinance"],
    ["C21", "otherExpenses"],
  ];

  function cell(sheet, ref, value) {
    return { key: "cell/" + sheet + "!" + ref, value: String(value) };
  }

  // The minimal R document headlinesFromReport() needs: every P&L cell the
  // four expense lines and the outgoings bridge read, the three optional
  // year-end asset cells, and the tax total -- each traced back to the
  // snapshot's own annual/fixedAssets/stock/debtors/incomeTax figures.
  function reportFromSnapshot(snapshot) {
    var a = snapshot.annual || {};
    var values = [
      cell("Profit & Loss Acc", "C4", a.sales || 0),
      cell("Profit & Loss Acc", "C6", a.costOfSales || 0),
      cell("Profit & Loss Acc", "C7", a.directCosts || 0),
      cell("Profit & Loss Acc", "C22", a.totalExpenses || 0),
      cell("Fixed Assets", "M1", (snapshot.fixedAssets && snapshot.fixedAssets.writtenDownValue) || 0),
      cell("PurchasesStock", "D30", (snapshot.stock && snapshot.stock.closing) || 0),
      cell("Debtors & Creditors", "C29", debtorsTotal(snapshot.debtors)),
      cell("Income Tax", "E18", (snapshot.incomeTax && snapshot.incomeTax.totalTaxAndNi) || 0),
    ];
    EXPENSE_CELL_KEYS.forEach(function (pair) {
      values.push(cell("Profit & Loss Acc", pair[0], a[pair[1]] || 0));
    });
    return { values: values };
  }

  // ============================== palette ==============================
  // One hue, the brand colour, stepped by strength from the largest slice.
  // The steps are CSS custom properties (the headlines section of
  // diya-gl.css), so the scheme swaps the ramp without this module knowing
  // which one is active. Five steps keep each apart from the next, and the
  // strip folds a sixth outgoings-pie slice into "Other" before assigning
  // colour.
  var PALETTE_SIZE = 5;

  function paletteVar(rank) {
    return "var(--headline-pie-" + (Math.min(rank, PALETTE_SIZE - 1) + 1) + ")";
  }

  // Colour by rank of |value|, largest first -- the ordinal job -- while
  // the slices themselves stay in whatever order the caller wants to draw
  // and list them in (the bridge's narrative order for turnover, ranked
  // order for outgoings).
  function colorsByRank(slices) {
    var order = slices
      .map(function (s, i) {
        return { i: i, v: Math.abs(s.value) };
      })
      .sort(function (a, b) {
        return b.v - a.v;
      });
    var colors = new Array(slices.length);
    order.forEach(function (entry, rank) {
      colors[entry.i] = paletteVar(rank);
    });
    return colors;
  }

  // Folds every slice past the four largest into one merged "Other" slice,
  // so the strip never asks the five-step palette to colour a sixth slice.
  // The engine's own "Other" group and a product's "Other expenses" line
  // always go into that slice, however large: two slices with one name tell
  // the reader nothing.
  var OTHER_LABEL = /^other( expenses)?$/i;

  function capSlicesForPalette(slices) {
    if (slices.length <= PALETTE_SIZE) return slices;
    var ranked = slices
      .map(function (s, i) {
        return i;
      })
      .filter(function (i) {
        return !OTHER_LABEL.test(slices[i].label);
      })
      .sort(function (a, b) {
        return Math.abs(slices[b].value) - Math.abs(slices[a].value);
      });
    var kept = {};
    ranked.slice(0, PALETTE_SIZE - 1).forEach(function (i) {
      kept[i] = true;
    });
    var result = [];
    var mergedValue = 0,
      mergedShare = 0,
      mergedFrom = [];
    slices.forEach(function (s, i) {
      if (kept[i]) {
        result.push(s);
      } else {
        mergedValue += s.value;
        mergedShare += s.share;
        mergedFrom = mergedFrom.concat(s.from || []);
      }
    });
    result.push({ label: "Other", value: mergedValue, share: mergedShare, from: mergedFrom });
    return result;
  }

  // ============================== pie / bar geometry ==============================

  function polarToCartesian(cx, cy, r, angleDeg) {
    var rad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function arcPath(cx, cy, rOuter, rInner, startAngle, endAngle) {
    var so = polarToCartesian(cx, cy, rOuter, endAngle);
    var eo = polarToCartesian(cx, cy, rOuter, startAngle);
    var si = polarToCartesian(cx, cy, rInner, startAngle);
    var ei = polarToCartesian(cx, cy, rInner, endAngle);
    var large = endAngle - startAngle > 180 ? 1 : 0;
    return (
      "M " +
      so.x.toFixed(2) +
      " " +
      so.y.toFixed(2) +
      " A " +
      rOuter +
      " " +
      rOuter +
      " 0 " +
      large +
      " 0 " +
      eo.x.toFixed(2) +
      " " +
      eo.y.toFixed(2) +
      " L " +
      si.x.toFixed(2) +
      " " +
      si.y.toFixed(2) +
      " A " +
      rInner +
      " " +
      rInner +
      " 0 " +
      large +
      " 1 " +
      ei.x.toFixed(2) +
      " " +
      ei.y.toFixed(2) +
      " Z"
    );
  }

  // The pie draws at its own size: one user unit is one rendered pixel, so
  // an 11px label is 11px on screen. The legend sits beside the chart, so
  // the canvas is only as wide as the circle plus the room a direct label
  // needs on either side.
  var PIE_W = 210;
  var PIE_H = 186;
  var PIE_CX = 105;
  var PIE_CY = 90;
  var PIE_R_OUTER = 58;
  var PIE_R_INNER = 29;
  var DIRECT_LABEL_SHARE = 0.08;
  var DIRECT_LABEL_FONT_PX = 11;

  function sliceInfoText(slice, formatMoney) {
    return slice.label + " " + formatMoney(slice.value) + " (" + fmtPercent(slice.share) + ")";
  }

  // A direct on-chart label is drawn whole or not at all. "Running cos…"
  // tells a reader less than no label does, and the legend and the tooltip
  // carry the full name either way. Arial's average glyph runs a little
  // over half the font size wide, near enough to say whether a name clears
  // the canvas edge.
  function labelFits(label, roomPx) {
    return label.length * DIRECT_LABEL_FONT_PX * 0.56 <= roomPx;
  }

  function truncateLabel(label, maxChars) {
    if (label.length <= maxChars) return label;
    return label.slice(0, maxChars - 1) + "…";
  }

  function renderPieSvg(id, slices, colors, formatMoney) {
    // A ~1.2deg gap in the surface colour between wedges (a real gap, not a
    // stroke -- a stroke drawn around a mark adds ink that isn't data) --
    // the arc-length equivalent of about 2px at this radius.
    var gapDeg = (2 / PIE_R_OUTER) * (180 / Math.PI);
    var total = slices.reduce(function (s, sl) {
      return s + Math.abs(sl.value);
    }, 0);
    var angle = 0;
    var wedges = "";
    var labels = "";
    slices.forEach(function (slice, i) {
      var span = total === 0 ? 360 / slices.length : (Math.abs(slice.value) / total) * 360;
      var start = angle + gapDeg / 2;
      var end = angle + span - gapDeg / 2;
      if (end < start) end = start;
      var mid = (start + end) / 2;
      var info = sliceInfoText(slice, formatMoney);
      wedges +=
        '<path data-slice-info="' +
        esc(info) +
        '" data-slice-index="' +
        i +
        '" d="' +
        arcPath(PIE_CX, PIE_CY, PIE_R_OUTER, PIE_R_INNER, start, end) +
        '" fill="' +
        colors[i] +
        '"><title>' +
        esc(info) +
        "</title></path>";
      var textPoint = polarToCartesian(PIE_CX, PIE_CY, PIE_R_OUTER + 14, mid);
      var anchor = textPoint.x >= PIE_CX ? "start" : "end";
      var room = anchor === "start" ? PIE_W - textPoint.x - 2 : textPoint.x - 2;
      if (slice.share >= DIRECT_LABEL_SHARE && labelFits(slice.label, room)) {
        var leaderStart = polarToCartesian(PIE_CX, PIE_CY, PIE_R_OUTER + 2, mid);
        var leaderEnd = polarToCartesian(PIE_CX, PIE_CY, PIE_R_OUTER + 11, mid);
        labels +=
          '<line x1="' +
          leaderStart.x.toFixed(1) +
          '" y1="' +
          leaderStart.y.toFixed(1) +
          '" x2="' +
          leaderEnd.x.toFixed(1) +
          '" y2="' +
          leaderEnd.y.toFixed(1) +
          '" class="headline-pie-leader"></line>' +
          '<text x="' +
          textPoint.x.toFixed(1) +
          '" y="' +
          textPoint.y.toFixed(1) +
          '" text-anchor="' +
          anchor +
          '" class="headline-pie-direct-label">' +
          esc(slice.label) +
          "</text>";
      }
      angle += span;
    });
    return (
      '<svg viewBox="0 0 ' +
      PIE_W +
      " " +
      PIE_H +
      '" class="headline-pie-svg" role="img" aria-label="' +
      esc(id) +
      '">' +
      wedges +
      labels +
      "</svg>"
    );
  }

  var BAR_WIDTH = 320;
  var BAR_ROW_H = 40;

  function renderBarSvg(slices, colors, formatMoney) {
    var total = slices.reduce(function (s, sl) {
      return s + Math.abs(sl.value);
    }, 0);
    var gap = 2;
    var innerWidth = BAR_WIDTH - gap * (slices.length - 1);
    var x = 0;
    var segments = "";
    slices.forEach(function (slice, i) {
      var w = total === 0 ? innerWidth / slices.length : (Math.abs(slice.value) / total) * innerWidth;
      var info = sliceInfoText(slice, formatMoney);
      segments +=
        '<rect data-slice-info="' +
        esc(info) +
        '" data-slice-index="' +
        i +
        '" x="' +
        x.toFixed(1) +
        '" y="0" width="' +
        Math.max(w, 0).toFixed(1) +
        '" height="' +
        BAR_ROW_H +
        '" rx="4" fill="' +
        colors[i] +
        '"><title>' +
        esc(info) +
        "</title></rect>";
      x += w + gap;
    });
    return (
      '<svg viewBox="0 0 ' +
      BAR_WIDTH +
      " " +
      BAR_ROW_H +
      '" class="headline-bar-svg" role="img" aria-label="A horizontal bar, since the year cannot be split into positive slices">' +
      segments +
      "</svg>"
    );
  }

  function renderLegend(id, slices, colors, formatMoney) {
    return (
      '<ul class="headline-legend" data-pie-legend="' +
      id +
      '">' +
      slices
        .map(function (slice, i) {
          var info = sliceInfoText(slice, formatMoney);
          return (
            '<li><button type="button" class="headline-legend-item" data-slice-info="' +
            esc(info) +
            '" data-slice-index="' +
            i +
            '"><span class="headline-legend-swatch" style="background:' +
            colors[i] +
            '"></span><span class="headline-legend-text">' +
            esc(info) +
            "</span></button></li>"
          );
        })
        .join("") +
      "</ul>"
    );
  }

  function renderSliceTable(id, slices, formatMoney) {
    return (
      // A table takes the width its cells need and ignores a width of one
      // pixel, so it is the box around it that is hidden.
      '<div class="visually-hidden" data-pie-table="' +
      id +
      '"><table class="headline-pie-table"><caption class="visually-hidden">' +
      esc(id) +
      ', as a table</caption><thead><tr><th scope="col">Category</th><th scope="col">Amount</th><th scope="col">Share</th></tr></thead><tbody>' +
      slices
        .map(function (slice) {
          return (
            '<tr><th scope="row">' +
            esc(slice.label) +
            "</th><td>" +
            esc(formatMoney(slice.value)) +
            "</td><td>" +
            esc(fmtPercent(slice.share)) +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table></div>"
    );
  }

  // slices.length === 2 is never a pie (a two-slice pie says nothing a
  // single percentage doesn't) -- treated the same as the bar-mode branch.
  function isBarMode(pie) {
    return pie.mode === "bar" || pie.slices.length === 2;
  }

  function hasAmounts(slices) {
    return slices.some(function (slice) {
      return slice.value !== 0;
    });
  }

  function renderPieBlock(id, title, pie, formatMoney) {
    if (!hasAmounts(pie.slices)) {
      return (
        '<div class="headline-pie-block" data-pie-block="' +
        id +
        '"><h3>' +
        esc(title) +
        '</h3><p class="headline-pie-reason">No amounts to show yet.</p></div>'
      );
    }
    var slices = capSlicesForPalette(pie.slices);
    var colors = colorsByRank(slices);
    var bar = isBarMode(pie);
    var chrome = bar ? renderBarSvg(slices, colors, formatMoney) : renderPieSvg(title, slices, colors, formatMoney);
    var reason = bar && pie.reason ? '<p class="headline-pie-reason">' + esc(pie.reason) + "</p>" : "";
    return (
      '<div class="headline-pie-block" data-pie-block="' +
      id +
      '"><h3>' +
      esc(title) +
      "</h3>" +
      reason +
      '<div class="headline-pie-chrome">' +
      chrome +
      renderLegend(id, slices, colors, formatMoney) +
      "</div>" +
      '<button type="button" class="headline-table-toggle" data-pie-table-toggle="' +
      id +
      '" aria-expanded="false">Show as table</button>' +
      renderSliceTable(id, slices, formatMoney) +
      '<div class="headline-tooltip" role="tooltip" hidden></div>' +
      "</div>"
    );
  }

  // ============================== tiles ==============================

  function tile(label, key, valueText, sub) {
    return (
      '<div class="headline-tile"><div class="headline-tile-label">' +
      esc(label) +
      '</div><div class="headline-tile-value" data-r-key="' +
      key +
      '">' +
      esc(valueText) +
      "</div>" +
      (sub ? '<div class="headline-tile-sub">' + sub + "</div>" : "") +
      "</div>"
    );
  }

  function renderTiles(headlines, formatMoney) {
    var t = headlines.tiles;
    return (
      '<div class="headline-tiles">' +
      tile("Turnover", "headline/turnover", formatMoney(t.turnover.value), "") +
      tile(
        "Outgoings",
        "headline/outgoings",
        formatMoney(t.outgoings.total.value),
        "cost of sales " +
          esc(formatMoney(t.outgoings.costOfSales.value)) +
          " &middot; running costs " +
          esc(formatMoney(t.outgoings.runningCosts.value)),
      ) +
      tile(
        "Assets",
        "headline/assets",
        formatMoney(t.assets.total.value),
        "written-down " +
          esc(formatMoney(t.assets.writtenDown.value)) +
          (t.assets.stock.missing ? "" : " &middot; stock " + esc(formatMoney(t.assets.stock.value))) +
          (t.assets.cash.missing ? "" : " &middot; cash " + esc(formatMoney(t.assets.cash.value))) +
          '<span class="headline-tile-aside">owed to you ' +
          esc(formatMoney(t.assets.debtors.value)) +
          ", counted separately</span>",
      ) +
      tile("Tax", "headline/tax", formatMoney(t.tax.value), t.tax.subtitle ? esc(t.tax.subtitle) : "") +
      "</div>"
    );
  }

  // ============================== through the year ==============================

  // The outgoings bar and the cumulative line carry little per row, so they
  // fit a mobile card's width natively -- no scroll, no risk of the value label running past the
  // canvas edge (the earlier bug here: a value label's x-position tracked
  // its own bar's width, so the widest bar pushed its label straight past
  // the viewBox and it was silently clipped).
  var CHART_W_COMPACT = 300;

  var OUTGOINGS_BAR_LEFT_COL = 108;
  var OUTGOINGS_BAR_RIGHT_ZONE = 78;
  var OUTGOINGS_BAR_LABEL_MAX_CHARS = 15;

  // The category name sits at a fixed left column and the value at a
  // fixed right-anchored position -- both independent of the bar's own
  // length, so neither can ever run past the canvas edge the way a
  // length-tracking label could.
  function renderOutgoingsBarChart(headlines, formatMoney) {
    var slices = capSlicesForPalette(headlines.pies.outgoings.slices);
    if (!hasAmounts(slices)) return "";
    var colors = colorsByRank(slices);
    var rowH = 32;
    var height = rowH * slices.length + 8;
    var barMaxWidth = CHART_W_COMPACT - OUTGOINGS_BAR_LEFT_COL - OUTGOINGS_BAR_RIGHT_ZONE - 6;
    var largest = slices.reduce(function (m, s) {
      return Math.max(m, Math.abs(s.value));
    }, 1);
    var y = 6;
    var rows = slices
      .map(function (slice, i) {
        var w = Math.max((Math.abs(slice.value) / largest) * barMaxWidth, 1);
        var row =
          '<text x="0" y="' +
          (y + 14) +
          '" class="headline-chart-label">' +
          esc(truncateLabel(slice.label, OUTGOINGS_BAR_LABEL_MAX_CHARS)) +
          "</text>" +
          '<rect x="' +
          OUTGOINGS_BAR_LEFT_COL +
          '" y="' +
          y +
          '" width="' +
          w.toFixed(1) +
          '" height="18" rx="3" fill="' +
          colors[i] +
          '"></rect>' +
          '<text x="' +
          (CHART_W_COMPACT - 4) +
          '" y="' +
          (y + 14) +
          '" text-anchor="end" class="headline-chart-value">' +
          esc(formatMoney(slice.value)) +
          "</text>";
        y += rowH;
        return row;
      })
      .join("");
    return (
      '<div class="headline-chart-block"><h4>Where the costs are</h4>' +
      '<svg viewBox="0 0 ' +
      CHART_W_COMPACT +
      " " +
      height +
      '" class="headline-chart-svg headline-chart-svg--compact" role="img" aria-label="Outgoings by category, largest first">' +
      rows +
      "</svg></div>"
    );
  }

  var MONTH_COLORS = {
    turnover: "var(--headline-month-turnover)",
    costs: "var(--headline-month-costs)",
    profit: "var(--headline-month-profit)",
  };

  // The month chart is drawn at a fixed height and takes the width of its
  // card: across is in percentages and down is in pixels, with no viewBox,
  // so no width enlarges its labels. The pound scale is a chart of its own
  // that sticks to the left of the scrolling box: inside it, so that the
  // page's scroll hint moves the scale and the bars together.
  var MONTH_CHART_H = 260;
  var MONTH_CHART_TOP = 10;
  var MONTH_CHART_LABEL_H = 26;
  var MONTH_SCALE_W = 64;
  var MONTH_SCALE_STEPS = 4;

  // A round step (1, 2, 2.5 or 5 times a power of ten) that covers the
  // range in about MONTH_SCALE_STEPS steps, and never less than a pound.
  function niceStep(range) {
    var raw = range / MONTH_SCALE_STEPS;
    if (raw <= 1) return 1;
    var power = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var steps = power === 1 ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) {
      if (raw <= steps[i] * power) return steps[i] * power;
    }
    return 10 * power;
  }

  function fmtScalePounds(pounds) {
    return (pounds < 0 ? "-£" : "£") + Math.abs(pounds).toLocaleString("en-GB");
  }

  function renderMonthlyColumnsChart(snapshot) {
    var months = snapshot.months.map(function (m) {
      var r = snapshot.monthly[m.key];
      return {
        label: m.label,
        values: { turnover: r.sales, costs: r.costOfSales + r.directCosts + r.totalExpenses, profit: r.netProfit },
      };
    });
    var highest = 0;
    var lowest = 0;
    months.forEach(function (m) {
      highest = Math.max(highest, m.values.turnover, m.values.costs, m.values.profit);
      lowest = Math.min(lowest, m.values.turnover, m.values.costs, m.values.profit);
    });
    var step = niceStep(highest - lowest);
    var top = Math.max(Math.ceil(highest / step), 1) * step;
    var bottom = Math.floor(lowest / step) * step;
    var plotH = MONTH_CHART_H - MONTH_CHART_TOP - MONTH_CHART_LABEL_H;
    function yOf(pounds) {
      return MONTH_CHART_TOP + ((top - pounds) / (top - bottom)) * plotH;
    }

    var scale = "";
    var grid = "";
    for (var pounds = bottom; pounds <= top; pounds += step) {
      var y = yOf(pounds).toFixed(1);
      scale +=
        '<text x="' +
        (MONTH_SCALE_W - 6) +
        '" y="' +
        y +
        '" dy="4" text-anchor="end" class="headline-chart-label">' +
        fmtScalePounds(pounds) +
        "</text>";
      grid +=
        '<line x1="0" y1="' +
        y +
        '" x2="100%" y2="' +
        y +
        '" class="' +
        (pounds === 0 ? "headline-chart-base-line" : "headline-chart-zero-line") +
        '"></line>';
    }

    var groupW = 100 / months.length;
    var barW = groupW * 0.26;
    var bars = months
      .map(function (m, index) {
        var x = index * groupW + groupW * 0.08;
        return (
          ["turnover", "costs", "profit"]
            .map(function (name, i) {
              var value = m.values[name];
              return (
                '<rect class="headline-month-bar" x="' +
                (x + i * groupW * 0.28).toFixed(2) +
                '%" y="' +
                yOf(Math.max(value, 0)).toFixed(1) +
                '" width="' +
                barW.toFixed(2) +
                '%" height="' +
                Math.abs(yOf(0) - yOf(value)).toFixed(1) +
                '" fill="' +
                MONTH_COLORS[name] +
                '"></rect>'
              );
            })
            .join("") +
          '<text x="' +
          ((index + 0.5) * groupW).toFixed(2) +
          '%" y="' +
          (MONTH_CHART_H - 8) +
          '" text-anchor="middle" class="headline-chart-label">' +
          esc(m.label) +
          "</text>"
        );
      })
      .join("");
    return (
      '<div class="headline-chart-block" data-chart="months"><h4>Turnover, costs and profit by month</h4>' +
      // The one chart wider than a phone card scrolls, so it is a focus
      // stop of its own: a keyboard has to be able to reach and move it.
      '<div class="headline-chart-scroll" tabindex="0" role="group" aria-label="Monthly turnover, costs and profit, scrollable">' +
      '<div class="headline-month-chart">' +
      '<svg class="headline-month-scale" width="' +
      MONTH_SCALE_W +
      '" height="' +
      MONTH_CHART_H +
      '" aria-hidden="true">' +
      scale +
      "</svg>" +
      '<svg class="headline-month-plot" height="' +
      MONTH_CHART_H +
      '" role="img" aria-label="Monthly turnover, costs and profit, on a scale from ' +
      fmtScalePounds(bottom) +
      " to " +
      fmtScalePounds(top) +
      '">' +
      grid +
      bars +
      "</svg></div></div>" +
      '<div class="headline-legend headline-legend--static">' +
      '<span><span class="headline-legend-swatch" style="background:' +
      MONTH_COLORS.turnover +
      '"></span>Turnover</span>' +
      '<span><span class="headline-legend-swatch" style="background:' +
      MONTH_COLORS.costs +
      '"></span>Costs</span>' +
      '<span><span class="headline-legend-swatch" style="background:' +
      MONTH_COLORS.profit +
      '"></span>Profit</span>' +
      "</div></div>"
    );
  }

  // Its own small chart on its own axis -- never a second scale bolted onto
  // the monthly columns above, which would invent a false alignment between
  // two measures of different size (see the dataviz method's dual-axis
  // anti-pattern).
  function renderCumulativeProfitChart(snapshot, formatMoney) {
    var months = snapshot.months;
    var width = CHART_W_COMPACT;
    var height = 130;
    var leftPadding = 10;
    var rightPadding = 100; // room for the end-of-line value label
    var topPadding = 16;
    var bottomPadding = 16;
    var chartW = width - leftPadding - rightPadding;
    var chartH = height - topPadding - bottomPadding;
    var cumulative = 0;
    var values = months.map(function (m) {
      cumulative += snapshot.monthly[m.key].netProfit;
      return cumulative;
    });
    var maxAbs = Math.max.apply(
      null,
      values.map(function (v) {
        return Math.abs(v);
      }),
    );
    if (maxAbs === 0) maxAbs = 1;
    var zeroY = topPadding + chartH / 2;
    var points = months.map(function (m, i) {
      var x = leftPadding + (chartW / (months.length - 1 || 1)) * i;
      var y = zeroY - (values[i] / maxAbs) * (chartH / 2);
      return { x: x, y: y };
    });
    var linePath = points
      .map(function (p, i) {
        return (i === 0 ? "M" : "L") + p.x.toFixed(1) + "," + p.y.toFixed(1);
      })
      .join(" ");
    var dots = points
      .map(function (p, i) {
        var info = "Cumulative profit to " + esc(months[i].label) + ": " + esc(formatMoney(values[i]));
        return (
          '<circle cx="' +
          p.x.toFixed(1) +
          '" cy="' +
          p.y.toFixed(1) +
          '" r="4" fill="var(--rule)" stroke="var(--paper-raised)" stroke-width="2"><title>' +
          info +
          "</title></circle>"
        );
      })
      .join("");
    var last = points[points.length - 1];
    var endLabel = last
      ? '<text x="' +
        (last.x + 8).toFixed(1) +
        '" y="' +
        (last.y + 4).toFixed(1) +
        '" class="headline-chart-value">' +
        esc(formatMoney(values[values.length - 1])) +
        "</text>"
      : "";
    return (
      '<div class="headline-chart-block"><h4>Cumulative profit</h4>' +
      '<svg viewBox="0 0 ' +
      width +
      " " +
      height +
      '" class="headline-chart-svg headline-chart-svg--compact" role="img" aria-label="Cumulative profit, month by month">' +
      '<line x1="' +
      leftPadding +
      '" y1="' +
      zeroY.toFixed(1) +
      '" x2="' +
      (leftPadding + chartW).toFixed(1) +
      '" y2="' +
      zeroY.toFixed(1) +
      '" class="headline-chart-zero-line"></line>' +
      '<path d="' +
      linePath +
      '" fill="none" stroke="var(--rule)" stroke-width="2"></path>' +
      dots +
      endLabel +
      "</svg></div>"
    );
  }

  function renderThroughYear(headlines, snapshot, formatMoney) {
    return (
      '<section class="headline-through-year" aria-labelledby="headline-through-year-heading">' +
      '<h3 id="headline-through-year-heading">Through the year</h3>' +
      '<div class="headline-through-year-body">' +
      renderOutgoingsBarChart(headlines, formatMoney) +
      renderMonthlyColumnsChart(snapshot) +
      renderCumulativeProfitChart(snapshot, formatMoney) +
      "</div></section>"
    );
  }

  // ============================== interaction ==============================

  function bindTooltip(block) {
    var tooltip = block.querySelector(".headline-tooltip");
    if (!tooltip) return;

    function place(el) {
      var elRect = el.getBoundingClientRect();
      var blockRect = block.getBoundingClientRect();
      tooltip.style.left = elRect.left - blockRect.left + elRect.width / 2 + "px";
      tooltip.style.top = elRect.top - blockRect.top + "px";
    }
    function show(el) {
      tooltip.textContent = el.getAttribute("data-slice-info") || "";
      tooltip.hidden = false;
      place(el);
      highlight(block, el.getAttribute("data-slice-index"));
    }
    function hide() {
      tooltip.hidden = true;
      highlight(block, null);
    }

    var targets = block.querySelectorAll("[data-slice-info]");
    Array.prototype.forEach.call(targets, function (el) {
      el.addEventListener("mouseenter", function () {
        show(el);
      });
      el.addEventListener("mouseleave", hide);
      el.addEventListener("focus", function () {
        show(el);
      });
      el.addEventListener("blur", hide);
    });
  }

  function highlight(block, index) {
    var marks = block.querySelectorAll("[data-slice-index]");
    Array.prototype.forEach.call(marks, function (el) {
      var active = index !== null && el.getAttribute("data-slice-index") === index;
      el.classList.toggle("is-active", active);
      el.classList.toggle("is-dimmed", index !== null && !active);
    });
  }

  function bindTableToggle(root) {
    var buttons = root.querySelectorAll("[data-pie-table-toggle]");
    Array.prototype.forEach.call(buttons, function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-pie-table-toggle");
        var table = root.querySelector('[data-pie-table="' + id + '"]');
        if (!table) return;
        var willShow = table.classList.contains("visually-hidden");
        table.classList.toggle("visually-hidden", !willShow);
        btn.setAttribute("aria-expanded", willShow ? "true" : "false");
        btn.textContent = willShow ? "Hide table" : "Show as table";
      });
    });
  }

  function bindInteractions(root) {
    var pieBlocks = root.querySelectorAll("[data-pie-block]");
    Array.prototype.forEach.call(pieBlocks, bindTooltip);
    bindTableToggle(root);
  }

  // ============================== mount ==============================

  function monthInFull(key) {
    return new Date(key + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  }

  function renderNoEntries(snapshot) {
    return (
      '<div class="headline-no-entries"><h3>No entries yet</h3>' +
      "<p>The charts show your sales and costs once your records hold an entry.</p>" +
      '<button type="button" class="btn btn-primary" data-open-first-month>Open ' +
      esc(monthInFull(snapshot.months[0].key)) +
      "</button></div>"
    );
  }

  function renderStrip(headlines, snapshot, formatMoney) {
    if (snapshot.lines && snapshot.lines.length === 0) {
      return (
        '<section class="headlines-strip" aria-label="Year at a glance">' +
        renderTiles(headlines, formatMoney) +
        renderNoEntries(snapshot) +
        "</section>"
      );
    }
    return (
      '<section class="headlines-strip" aria-label="Year at a glance">' +
      renderTiles(headlines, formatMoney) +
      '<div class="headline-pies">' +
      renderPieBlock("turnover", "Where the turnover went", headlines.pies.turnover, formatMoney) +
      renderPieBlock("outgoings", "Outgoings by category", { mode: "pie", slices: headlines.pies.outgoings.slices }, formatMoney) +
      "</div>" +
      renderThroughYear(headlines, snapshot, formatMoney) +
      "</section>"
    );
  }

  // opts.report is R itself when the caller has it (the page passes the
  // report its snapshot already carries); otherwise the minimal R above is
  // rebuilt from the snapshot's derived figures. opts.openFirstMonth is what
  // the button of a book with no lines runs.
  function mountHeadlines(container, opts) {
    var formatMoney = opts.formatMoney;
    function paint(snapshot) {
      var report = opts.report || reportFromSnapshot(snapshot);
      var headlines = opts.headlinesFromReport(report);
      container.innerHTML = renderStrip(headlines, snapshot, formatMoney);
      bindInteractions(container);
      var openFirstMonth = container.querySelector("[data-open-first-month]");
      if (openFirstMonth) openFirstMonth.addEventListener("click", opts.openFirstMonth);
      return headlines;
    }
    paint(opts.snapshot);
    return { refresh: paint };
  }

  global.DiyaGlHeadlines = {
    mountHeadlines: mountHeadlines,
    renderTiles: renderTiles,
    reportFromSnapshot: reportFromSnapshot,
  };
})(window);
