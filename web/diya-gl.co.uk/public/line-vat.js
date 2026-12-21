// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/line-vat.js
// A sale or purchase line's net, VAT and gross in a VAT-registered book. A line stores its gross as
// amount and, when the invoice states it, its VAT as taxAmount. Without a stated VAT, the VAT
// return takes the code's rate of the gross; this file reads a line the same way.

(function (global) {
  "use strict";

  var RATES = { S: 0.2, R: 0.05 };
  var HALF_PENNY = 0.005;

  function pence(value) {
    return Math.round(value * 100 + (value >= 0 ? 1e-9 : -1e-9)) / 100;
  }

  function rateOf(taxCode, taxRate) {
    if (taxCode !== "S" && taxCode !== "R") return 0;
    return typeof taxRate === "number" ? taxRate : RATES[taxCode];
  }

  // The VAT that rate puts inside a gross figure.
  function vatInGross(gross, rate) {
    return pence((gross * rate) / (1 + rate));
  }

  /**
   * A saved line's figures, as the VAT return reads it.
   * A reverse charge line (RC) holds the net in amount and the VAT beside it, so its gross is the net.
   * @param {{amount: number, taxCode?: string, taxRate?: number, taxAmount?: number}} line
   * @returns {{code: string, net: number, vat: number, gross: number, stated: boolean, reverseCharge: boolean}}
   */
  function figuresOf(line) {
    var code = line.taxCode || "S";
    var amount = Number(line.amount) || 0;
    var stated = typeof line.taxAmount === "number";
    if (code === "RC") {
      return { code: code, net: amount, vat: stated ? line.taxAmount : 0, gross: amount, stated: stated, reverseCharge: true };
    }
    var vat = stated ? line.taxAmount : vatInGross(amount, rateOf(code, line.taxRate));
    return { code: code, net: pence(amount - vat), vat: vat, gross: amount, stated: stated, reverseCharge: false };
  }

  /**
   * The three figures from the ones a person typed, as an invoice prints them. Any two give the
   * third. A gross or a net alone takes the code's rate for the VAT. A typed VAT is kept as typed.
   * @param {{net?: number|null, vat?: number|null, gross?: number|null}} typed - null for a box left blank
   * @param {string} taxCode
   * @param {number} [taxRate] - the code's rate when the line names its own
   * @returns {{net: number, vat: number, gross: number, stated: boolean}|{problem: string}}
   *   stated is true when the VAT came from the person, not from the rate
   */
  function complete(typed, taxCode, taxRate) {
    var net = typeof typed.net === "number" ? typed.net : null;
    var vat = typeof typed.vat === "number" ? typed.vat : null;
    var gross = typeof typed.gross === "number" ? typed.gross : null;
    var rate = rateOf(taxCode, taxRate);
    if (net === null && vat === null && gross === null) return { problem: "Give the net or the gross." };
    if (vat !== null && vat !== 0 && rate === 0) return { problem: "A " + taxCode + " line carries no VAT. Leave the VAT at 0.00." };
    if (net !== null && vat !== null && gross !== null) {
      if (Math.abs(pence(net + vat) - gross) >= HALF_PENNY) return { problem: "The net and the VAT do not add up to the gross." };
      return { net: net, vat: vat, gross: gross, stated: true };
    }
    if (gross !== null && vat !== null) return { net: pence(gross - vat), vat: vat, gross: gross, stated: true };
    if (net !== null && vat !== null) return { net: net, vat: vat, gross: pence(net + vat), stated: true };
    if (net !== null && gross !== null) return { net: net, vat: pence(gross - net), gross: gross, stated: true };
    if (vat !== null) return { problem: "Give the net or the gross with the VAT." };
    if (gross !== null) {
      var inGross = vatInGross(gross, rate);
      return { net: pence(gross - inGross), vat: inGross, gross: gross, stated: false };
    }
    var onNet = pence(net * rate);
    return { net: net, vat: onNet, gross: pence(net + onNet), stated: false };
  }

  /**
   * A saved line's figures after one box changes where it stands. A stated VAT holds while the net
   * or the gross moves; a line with no stated VAT keeps taking the rate. A new code keeps the gross
   * and takes the new code's rate.
   * @param {{amount: number, taxCode?: string, taxRate?: number, taxAmount?: number}} line
   * @param {"code"|"net"|"vat"|"gross"} box
   * @param {string|number} value - the new code, or the box's new figure
   * @param {number} [newTaxRate] - the new code's rate, for box "code"
   * @returns {{taxCode: string, taxRate: number, amount: number, taxAmount: number|null}|{problem: string}}
   *   taxAmount null when the VAT is the rate's
   */
  function changed(line, box, value, newTaxRate) {
    var now = figuresOf(line);
    var code = now.code;
    var rate = rateOf(code, line.taxRate);
    var result;
    if (box === "code") {
      code = String(value);
      rate = rateOf(code, newTaxRate);
      result = complete({ gross: now.gross }, code, rate);
    } else if (box === "vat") {
      result = complete({ gross: now.gross, vat: value }, code, rate);
    } else if (box === "gross") {
      result = complete(now.stated ? { gross: value, vat: now.vat } : { gross: value }, code, rate);
    } else {
      result = complete(now.stated ? { net: value, vat: now.vat } : { net: value }, code, rate);
    }
    if (result.problem) return result;
    return { taxCode: code, taxRate: rate, amount: result.gross, taxAmount: result.stated ? result.vat : null };
  }

  global.DiyaGlLineVat = { figuresOf: figuresOf, complete: complete, changed: changed, rateOf: rateOf };
})(typeof window !== "undefined" ? window : globalThis);
