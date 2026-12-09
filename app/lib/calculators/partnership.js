// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// partnership.js — The figures a partnership or an LLP book adds to the Self
// Employed results: the SA800 trading boxes, the partnership statement with
// each partner's share, the partners' accounts and, for an LLP, the members'
// interests. It reads the full cells calculateSeCells gives, so the trading
// figures are the sole trader's SA103F figures moved onto the SA800 boxes.

import mapping from "../../data/hmrc/sa103-mtd-mapping.json" with { type: "json" };
import sa800 from "../../data/hmrc/sa800-boxes.json" with { type: "json" };

export const PARTNERSHIP_STRUCTURES = new Set(["partnership", "llp"]);
export const SA800_TRADING = "SA800 Trading";
export const PARTNERSHIP_STATEMENT = "Partnership Statement";
export const PARTNERS_ACCOUNTS = "Partners' Accounts";
export const MEMBERS_INTERESTS = "Members' Interests";

const DAY_MS = 86400000;
const DRAWINGS_BANK_CODE = "DL";
const CIS_DEDUCTION_FIELD = "diya-gl:cisDeduction";
const PARTNER_FIELD = "diya-gl:partnerID";

// Boxes 32 to 45 have no cell in the mapping file but one: each sits in
// column O on the row of the allowable box fifteen below it (17 to 30).
const DISALLOWABLE_FIRST = 32;
const DISALLOWABLE_LAST = 45;
const ALLOWABLE_OFFSET = 15;

/**
 * The business structure a book declares: soleTrader when it declares none.
 * @param {Object} book
 * @returns {string}
 */
export function businessStructureOf(book) {
  return book?.entityInformation?.["diya-gl:businessStructure"] ?? "soleTrader";
}

/** @returns {boolean} the book is a partnership's or an LLP's */
export function isPartnershipBook(book) {
  return PARTNERSHIP_STRUCTURES.has(businessStructureOf(book));
}

/**
 * The SA800 tax year an accounting period ending on periodEnd falls in, as
 * "2025-26": the tax year runs 6 April to 5 April.
 * @param {string} periodEnd - YYYY-MM-DD
 * @returns {string}
 */
export function sa800TaxYear(periodEnd) {
  const { start } = taxYearAround(periodEnd);
  const startYear = Number(start.slice(0, 4));
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/**
 * The box map for a tax year, or null when sa800-boxes.json does not carry it.
 * @param {string} taxYear - "2025-26"
 */
export function sa800BoxMap(taxYear) {
  return sa800.taxYears[taxYear] ?? null;
}

/** @returns {string[]} the tax years sa800-boxes.json carries */
export function sa800TaxYears() {
  return Object.keys(sa800.taxYears);
}

function taxYearAround(day) {
  const year = Number(day.slice(0, 4));
  const startYear = day >= `${year}-04-06` ? year : year - 1;
  return { start: `${startYear}-04-06`, end: `${startYear + 1}-04-05` };
}

function dayNumber(day) {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

function dayOf(number) {
  return new Date(number * DAY_MS).toISOString().slice(0, 10);
}

function isoDay(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

// Boxes 7 and 9 take a date only when it falls in the tax year the period
// ends in or the one before it: the statement for a period ending in
// 2025-26 asks for the date "if during 2024-25 or 2025-26".
function withinStatementYears(value, period) {
  const day = isoDay(value);
  const { start, end } = taxYearAround(period.end);
  const from = `${Number(start.slice(0, 4)) - 1}${start.slice(4)}`;
  return day && day >= from && day <= end ? day : "";
}

function pennies(amount) {
  return Math.round(amount * 100);
}

function pounds(penniesAmount) {
  return penniesAmount / 100;
}

function numberOf(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

const SA103F_CELLS = Object.fromEntries(mapping.boxes.filter((box) => box.form === "SA103F").map((box) => [box.box, box.cell]));

function sa103fCell(box) {
  const number = Number(box);
  if (Number.isInteger(number) && number >= DISALLOWABLE_FIRST && number <= DISALLOWABLE_LAST && number !== 44) {
    const allowable = SA103F_CELLS[String(number - ALLOWABLE_OFFSET)];
    return allowable.replace(/!D(\d+)$/, "!O$1");
  }
  const cell = SA103F_CELLS[box];
  if (!cell) throw new Error(`sa103-mtd-mapping.json carries no cell for SA103F box ${box}`);
  return cell;
}

function sa103fValue(cells, box) {
  const [sheet, ref] = sa103fCell(box).split("!");
  return numberOf(cells[sheet]?.[ref]);
}

function periodOf(book) {
  const start = isoDay(book?.documentInfo?.periodCoveredStart);
  const end = isoDay(book?.documentInfo?.periodCoveredEnd);
  if (!start || !end) throw new Error("A partnership book needs documentInfo periodCoveredStart and periodCoveredEnd");
  return { start, end };
}

/**
 * The period split at each appointedDate and the day after each ceasedDate
 * inside it, with the partners present on every day of each part.
 * @param {Array} partners - the register
 * @param {{start: string, end: string}} period
 * @returns {Array<{start: string, end: string, days: number, partners: Array}>}
 */
export function partnershipParts(partners, period) {
  const first = dayNumber(period.start);
  const last = dayNumber(period.end);
  const cuts = new Set([first, last + 1]);
  for (const partner of partners) {
    const appointed = isoDay(partner.appointedDate);
    const ceased = isoDay(partner.ceasedDate);
    if (appointed && dayNumber(appointed) > first && dayNumber(appointed) <= last) cuts.add(dayNumber(appointed));
    if (ceased && dayNumber(ceased) >= first && dayNumber(ceased) < last) cuts.add(dayNumber(ceased) + 1);
  }
  const ordered = [...cuts].sort((a, b) => a - b);
  const parts = [];
  for (let index = 0; index < ordered.length - 1; index++) {
    const startNumber = ordered[index];
    const endNumber = ordered[index + 1] - 1;
    const present = partners.filter((partner) => {
      const appointed = isoDay(partner.appointedDate);
      const ceased = isoDay(partner.ceasedDate);
      return (!appointed || dayNumber(appointed) <= startNumber) && (!ceased || dayNumber(ceased) >= endNumber);
    });
    parts.push({ start: dayOf(startNumber), end: dayOf(endNumber), days: endNumber - startNumber + 1, partners: present });
  }
  return parts;
}

// The period's length in years: whole calendar months over twelve, and the
// days left over over 365, so a twelve-month period is one year whether or
// not it holds a 29 February.
function yearsOf(period) {
  const [startYear, startMonth, startDay] = period.start.split("-").map(Number);
  const after = dayNumber(period.end) + 1;
  const monthsOn = (months) => Math.round(Date.UTC(startYear, startMonth - 1 + months, startDay) / DAY_MS);
  let months = 0;
  while (monthsOn(months + 1) <= after) months++;
  return months / 12 + (after - monthsOn(months)) / 365;
}

// The partner the rounding difference goes to: the first in register order
// with the largest profit share.
function roundingPartner(partners) {
  return partners.reduce((best, partner) => (numberOf(partner.profitShare) > numberOf(best.profitShare) ? partner : best), partners[0]);
}

function roundShares(exact, total, partners) {
  const rounded = Object.fromEntries(Object.entries(exact).map(([id, amount]) => [id, pennies(amount)]));
  const difference = pennies(total) - Object.values(rounded).reduce((sum, amount) => sum + amount, 0);
  if (difference !== 0 && partners.length > 0) rounded[roundingPartner(partners).partnerID] += difference;
  return Object.fromEntries(Object.entries(rounded).map(([id, amount]) => [id, pounds(amount)]));
}

// The partners whose profit-sharing ratio is in force on days when the
// register has no partner: those of the part before, or of the part after
// when no part before has a partner. Null when no part has one.
function ratioInForce(parts, index) {
  for (let at = index - 1; at >= 0; at--) if (parts[at].partners.length > 0) return parts[at].partners;
  for (let at = index + 1; at < parts.length; at++) if (parts[at].partners.length > 0) return parts[at].partners;
  return null;
}

/**
 * Divide an amount among the partners under ITTOIA 2005 s850: each part of
 * the period takes the amount by days, the partners present take their
 * salary and interest on opening capital for the days, then the rest in
 * their profitShare ratios. Days with no partner in the register take
 * the profitShare ratios in force: those of the partners before them, or
 * after them when the gap opens the period. Each share is rounded to the penny and the
 * difference goes to the first partner present in the period with the
 * largest profit share.
 * @param {Array} partners - the register
 * @param {{start: string, end: string}} period
 * @param {number} amount
 * @returns {Object<string, {salary: number, interest: number, share: number, total: number}>} by partnerID
 */
export function allocateProfit(partners, period, amount) {
  const periodDays = dayNumber(period.end) - dayNumber(period.start) + 1;
  const periodYears = yearsOf(period);
  const exact = Object.fromEntries(partners.map((partner) => [partner.partnerID, { salary: 0, interest: 0, share: 0 }]));
  const presentIDs = new Set();
  const parts = partnershipParts(partners, period);
  for (const [index, part] of parts.entries()) {
    const partAmount = (amount * part.days) / periodDays;
    if (part.partners.length === 0) {
      const inForce = ratioInForce(parts, index);
      if (!inForce) continue;
      const total = inForce.reduce((sum, partner) => sum + numberOf(partner.profitShare), 0);
      for (const partner of inForce) {
        exact[partner.partnerID].share += partAmount * (total === 0 ? 1 / inForce.length : numberOf(partner.profitShare) / total);
      }
      continue;
    }
    for (const partner of part.partners) presentIDs.add(partner.partnerID);
    let prior = 0;
    for (const partner of part.partners) {
      const salary = (numberOf(partner.salary) * part.days) / periodDays;
      const interest =
        (numberOf(partner.capitalOpening) * numberOf(partner.interestOnCapitalRate) * periodYears * part.days) / (100 * periodDays);
      exact[partner.partnerID].salary += salary;
      exact[partner.partnerID].interest += interest;
      prior += salary + interest;
    }
    const ratioTotal = part.partners.reduce((sum, partner) => sum + numberOf(partner.profitShare), 0);
    const residual = partAmount - prior;
    for (const partner of part.partners) {
      const ratio = ratioTotal === 0 ? 1 / part.partners.length : numberOf(partner.profitShare) / ratioTotal;
      exact[partner.partnerID].share += residual * ratio;
    }
  }
  const present = partners.filter((partner) => presentIDs.has(partner.partnerID));
  const salaries = roundShares(
    mapValues(exact, (row) => row.salary),
    sumOf(exact, "salary"),
    present,
  );
  const interests = roundShares(
    mapValues(exact, (row) => row.interest),
    sumOf(exact, "interest"),
    present,
  );
  const totals = roundShares(
    mapValues(exact, (row) => row.salary + row.interest + row.share),
    amount,
    present,
  );
  return Object.fromEntries(
    partners.map(({ partnerID }) => [
      partnerID,
      {
        salary: salaries[partnerID],
        interest: interests[partnerID],
        share: pounds(pennies(totals[partnerID]) - pennies(salaries[partnerID]) - pennies(interests[partnerID])),
        total: totals[partnerID],
      },
    ]),
  );
}

function mapValues(object, fn) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(value)]));
}

function sumOf(object, field) {
  return Object.values(object).reduce((sum, row) => sum + row[field], 0);
}

/**
 * The statement's shares under ITTOIA 2005 s850A and s850B: when the total
 * is a profit, a partner whose share is a loss takes nil and the others'
 * profits go down in proportion; the mirror for a loss.
 * @param {Object<string, number>} shares - by partnerID
 * @param {Array} partners
 * @returns {Object<string, number>}
 */
export function notionalShares(shares, partners) {
  const total = Object.values(shares).reduce((sum, amount) => sum + pennies(amount), 0);
  if (total === 0) return { ...shares };
  const sign = Math.sign(total);
  const sameSign = Object.entries(shares).filter(([, amount]) => Math.sign(amount) === sign);
  if (sameSign.length === Object.keys(shares).filter((id) => shares[id] !== 0).length) return { ...shares };
  const sameTotal = sameSign.reduce((sum, [, amount]) => sum + amount, 0);
  const exact = Object.fromEntries(Object.keys(shares).map((id) => [id, 0]));
  for (const [id, amount] of sameSign) exact[id] = (amount * pounds(total)) / sameTotal;
  const eligible = partners.filter((partner) => sameSign.some(([id]) => id === partner.partnerID));
  return roundShares(exact, pounds(total), eligible);
}

function inRatio(amount, weights, partners) {
  const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  const exact = Object.fromEntries(Object.keys(weights).map((id) => [id, total === 0 ? 0 : (amount * weights[id]) / total]));
  if (total === 0) return exact;
  return roundShares(
    exact,
    amount,
    partners.filter((partner) => weights[partner.partnerID] !== 0),
  );
}

function cisDeductedInTaxYear(lines, periodEnd) {
  const { start, end } = taxYearAround(periodEnd);
  let total = 0;
  for (const line of lines) {
    if (line.sourceJournalID !== "sales" || !line[CIS_DEDUCTION_FIELD]) continue;
    const day = isoDay(line.postingDate);
    if (day >= start && day <= end) total += pennies(numberOf(line[CIS_DEDUCTION_FIELD]));
  }
  return pounds(total);
}

function partnerMovements(lines, period, partners) {
  const movements = Object.fromEntries(partners.map(({ partnerID }) => [partnerID, { introduced: 0, drawings: 0 }]));
  for (const line of lines) {
    if (line.sourceJournalID !== "bank" || line["diya-gl:bankCode"] !== DRAWINGS_BANK_CODE) continue;
    const day = isoDay(line.postingDate);
    if (day < period.start || day > period.end) continue;
    const row = movements[line[PARTNER_FIELD]];
    if (!row) continue;
    if (line.debitCreditCode === "D") row.introduced += pennies(numberOf(line.amount));
    else row.drawings += pennies(numberOf(line.amount));
  }
  return mapValues(movements, (row) => ({ introduced: pounds(row.introduced), drawings: pounds(row.drawings) }));
}

function tradingBoxes(book, lines, cells, boxMap, period) {
  const values = {};
  const bookFields = {
    name: book?.entityInformation?.organizationIdentifier ?? "",
    description: book?.entityInformation?.organizationDescription ?? "",
    periodStart: period.start,
    periodEnd: period.end,
    accrualBasis: book?.entityInformation?.["diya-gl:basisOfAccounting"] === "accrual" ? "X" : "",
  };
  for (const [id, box] of Object.entries(boxMap.boxes)) {
    if (box.book) values[id] = bookFields[box.book];
    else if (box.zero) values[id] = 0;
    else if (box.sa103f) values[id] = pounds(box.sa103f.reduce((sum, sa) => sum + pennies(sa103fValue(cells, sa)), 0));
  }
  const at = (id) => pennies(values[id] ?? 0);
  const balancingCharge = values["3.23"];
  values["3.15A"] = 0;
  values["3.17"] = balancingCharge;
  values["3.21"] = 0;
  values["3.49"] = pounds(at("3.29") - at("3.46") - at("3.47") - at("3.48"));
  const expenseBoxes = ["3.51", "3.52", "3.53", "3.54", "3.55", "3.56", "3.57", "3.58", "3.59", "3.60", "3.61", "3.62", "3.63"];
  values["3.64"] = pounds(expenseBoxes.reduce((sum, id) => sum + at(id), 0));
  values["3.65"] = pounds(at("3.49") + at("3.50") - at("3.64"));
  values["3.73"] = pounds(at("3.65") + at("3.69") - at("3.72"));
  values["3.24"] = pounds(at("3.29") + at("3.50") + at("3.67") + at("3.68") - at("3.71"));
  values["3.25"] = pounds(at("3.46") + at("3.47") + at("3.48") + at("3.64") - at("3.66") + at("3.70"));
  values["3.26"] = pounds(at("3.24") - at("3.25"));
  values["3.83"] = values["3.73"] > 0 ? values["3.73"] : 0;
  values["3.84"] = values["3.73"] < 0 ? -values["3.73"] : 0;
  values["3.97"] = cisDeductedInTaxYear(lines, period.end);
  return values;
}

/**
 * The sheets a partnership or an LLP book adds to its Self Employed results.
 * @param {Object} book
 * @param {Array} lines
 * @param {Object} cells - the full cells calculateSeCells gives
 * @returns {Object} { sheet: { key: value } }; empty for a sole trader's book
 */
export function partnershipSheets(book, lines, cells) {
  if (!isPartnershipBook(book)) return {};
  const partners = book.partners ?? [];
  const period = periodOf(book);
  const taxYear = sa800TaxYear(period.end);
  const boxMap = sa800BoxMap(taxYear) ?? sa800BoxMap(sa800TaxYears().at(-1));
  const trading = tradingBoxes(book, lines, cells, boxMap, period);
  const accountingProfit = numberOf(cells["Profit & Loss Account"]?.B39);

  const accounting = allocateProfit(partners, period, accountingProfit);
  const taxShares = mapValues(allocateProfit(partners, period, trading["3.73"]), (row) => row.total);
  const notional = notionalShares(taxShares, partners);
  // The adjustment for a change of accounting practice is no profit of the
  // period, so no salary or interest comes out of it: it goes in the ratios.
  const ratiosOnly = partners.map(({ salary, interestOnCapitalRate, ...partner }) => partner);
  const adjustment = mapValues(allocateProfit(ratiosOnly, period, numberOf(trading["3.82"])), (row) => row.total);
  const box11Weights = Object.fromEntries(partners.map(({ partnerID }) => [partnerID, Math.abs(notional[partnerID])]));
  const cis = inRatio(trading["3.97"], box11Weights, partners);
  const movements = partnerMovements(lines, period, partners);

  const statement = {
    "1": period.start,
    "2": period.end,
    "3": book?.entityInformation?.organizationDescription ?? "",
    "11": trading["3.83"],
    "11A": numberOf(trading["3.82"]),
    "12": trading["3.84"],
    "24": trading["3.97"],
    "24A": 0,
  };
  const accounts = {};
  let openings = 0;
  let introducedTotal = 0;
  let drawingsTotal = 0;
  for (const partner of partners) {
    const id = partner.partnerID;
    statement[`${id}:6`] = [partner.name, partner.addressLine, partner.postcode].filter(Boolean).join(", ");
    statement[`${id}:7`] = withinStatementYears(partner.appointedDate, period);
    statement[`${id}:8`] = partner.utr ?? "";
    statement[`${id}:9`] = withinStatementYears(partner.ceasedDate, period);
    statement[`${id}:10`] = partner.nino ?? "";
    statement[`${id}:11`] = notional[id] > 0 ? notional[id] : 0;
    statement[`${id}:11A`] = adjustment[id];
    statement[`${id}:12`] = notional[id] < 0 ? -notional[id] : 0;
    statement[`${id}:24`] = cis[id] ?? 0;
    statement[`${id}:24A`] = 0;

    const capitalOpening = numberOf(partner.capitalOpening);
    const currentOpening = numberOf(partner.currentOpening);
    const { introduced, drawings } = movements[id];
    const row = accounting[id];
    accounts[`${id}:openingCapital`] = capitalOpening;
    accounts[`${id}:openingCurrent`] = currentOpening;
    accounts[`${id}:salary`] = row.salary;
    accounts[`${id}:interest`] = row.interest;
    accounts[`${id}:share`] = row.share;
    accounts[`${id}:profit`] = row.total;
    accounts[`${id}:introduced`] = introduced;
    accounts[`${id}:drawings`] = drawings;
    accounts[`${id}:closingCapital`] = pounds(pennies(capitalOpening) + pennies(introduced));
    accounts[`${id}:closingCurrent`] = pounds(pennies(currentOpening) + pennies(row.total) - pennies(drawings));
    openings += pennies(capitalOpening) + pennies(currentOpening);
    introducedTotal += pennies(introduced);
    drawingsTotal += pennies(drawings);
  }
  trading["3.111"] = pounds(openings);
  trading["3.112"] = accountingProfit;
  trading["3.113"] = pounds(introducedTotal);
  trading["3.114"] = pounds(drawingsTotal);
  trading["3.115"] = pounds(openings + pennies(accountingProfit) + introducedTotal - drawingsTotal);

  const sheets = { [SA800_TRADING]: trading, [PARTNERSHIP_STATEMENT]: statement, [PARTNERS_ACCOUNTS]: accounts };
  if (businessStructureOf(book) === "llp") sheets[MEMBERS_INTERESTS] = membersInterests(partners, accounts, accountingProfit);
  return sheets;
}

// The LLP SORP statement: the members' agreement divides the whole profit,
// so all of it is remuneration charged as an expense and none is left for
// discretionary division.
function membersInterests(partners, accounts, accountingProfit) {
  const sheet = {
    profitBeforeRemuneration: accountingProfit,
    remunerationCharged: accountingProfit,
    profitForDivision: 0,
    designatedMembers: partners
      .filter((partner) => partner.designatedMember)
      .map((partner) => partner.partnerID)
      .join(", "),
  };
  const totals = { opening: 0, remuneration: 0, introduced: 0, drawings: 0, loans: 0, otherInterests: 0, dueFromMembers: 0, closing: 0 };
  for (const partner of partners) {
    const id = partner.partnerID;
    const equity = partner.capitalClass === "equity";
    const closingCapital = pennies(accounts[`${id}:closingCapital`]);
    const closingCurrent = pennies(accounts[`${id}:closingCurrent`]);
    const loans = (equity ? 0 : closingCapital) + Math.max(closingCurrent, 0);
    const otherInterests = equity ? closingCapital : 0;
    const dueFromMembers = Math.max(-closingCurrent, 0);
    const row = {
      opening: pennies(accounts[`${id}:openingCapital`]) + pennies(accounts[`${id}:openingCurrent`]),
      remuneration: pennies(accounts[`${id}:profit`]),
      introduced: pennies(accounts[`${id}:introduced`]),
      drawings: pennies(accounts[`${id}:drawings`]),
      loans,
      otherInterests,
      dueFromMembers,
      closing: loans + otherInterests - dueFromMembers,
    };
    for (const [field, amount] of Object.entries(row)) {
      sheet[`${id}:${field}`] = pounds(amount);
      totals[field] += amount;
    }
  }
  for (const [field, amount] of Object.entries(totals)) sheet[field] = pounds(amount);
  return sheet;
}
