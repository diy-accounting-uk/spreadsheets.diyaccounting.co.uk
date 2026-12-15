// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-tutorials.js — tutorials over sample books. The definitions are
// data (diya-gl-tutorial-definitions.js); these functions open a step's book,
// check a learner's book against a step, and make the step's entries. Each is
// a pure function of its arguments: no file, network or clock is read.

import { TUTORIAL_DEFINITIONS } from "./diya-gl-tutorial-definitions.js";
import { COURSE_LESSONS } from "./diya-gl-course-definitions.js";
import { SAMPLE_FIELD, SAMPLE_SCENARIOS, sampleBook } from "./diya-gl-sample-book.js";

export const TUTORIALS = Object.fromEntries([...TUTORIAL_DEFINITIONS, ...COURSE_LESSONS].map((tutorial) => [tutorial.id, tutorial]));

const JOURNALS = ["sales", "purchases", "bank", "journal", "payroll"];

// The fields a learner's line must hold for an entry to count. The other
// fields (references, names, descriptions) are the learner's own words.
const MATCH_FIELDS = {
  sales: ["postingDate", "accountMainID", "amount", "taxCode", "taxRate"],
  purchases: ["postingDate", "accountMainID", "amount", "taxCode", "taxRate"],
  bank: ["postingDate", "accountMainID", "debitCreditCode", "diya-gl:bankCode", "amount"],
  journal: ["postingDate", "accountMainID", "debitCreditCode", "amount"],
  payroll: ["postingDate", "accountMainID", "diya-gl:employeeID", "diya-gl:grossPay", "amount"],
};

// A book whose lines carry no VAT (a Basic Sole Trader book) leaves the VAT
// code and rate out of an entry; the learner's line then has none either.
const OPTIONAL_FIELDS = new Set(["taxCode", "taxRate"]);

const FIELD_NAMES = {
  "postingDate": "date",
  "accountMainID": "account",
  "amount": "amount",
  "taxCode": "VAT code",
  "taxRate": "VAT rate",
  "debitCreditCode": "side",
  "diya-gl:bankCode": "bank code",
  "diya-gl:employeeID": "employee",
  "diya-gl:grossPay": "gross pay",
};

const pence = (value) => Math.round(Number(value) * 100);

function sameValue(field, expected, actual) {
  if (field === "amount" || field === "diya-gl:grossPay") return pence(expected) === pence(actual);
  if (field === "taxRate") return Math.round(Number(expected || 0) * 10000) === Math.round(Number(actual || 0) * 10000);
  return String(expected ?? "") === String(actual ?? "");
}

function shown(field, value) {
  if (value === undefined || value === null || value === "") return "nothing";
  if (field === "amount" || field === "diya-gl:grossPay") return Number(value).toFixed(2);
  if (field === "taxRate") return `${Math.round(Number(value) * 10000) / 100}%`;
  return String(value);
}

function differences(entry, line) {
  return MATCH_FIELDS[entry.line.sourceJournalID].filter((field) => !sameValue(field, entry.line[field], line[field]));
}

/**
 * A tutorial definition by its id, or the definition itself.
 * @param {string|Object} tutorial
 * @returns {Object}
 */
export function tutorialOf(tutorial) {
  if (tutorial && typeof tutorial === "object") return tutorial;
  const found = TUTORIALS[tutorial];
  if (!found) throw new Error(`Unknown tutorial "${tutorial}"; a tutorial is one of ${Object.keys(TUTORIALS).join(", ")}`);
  return found;
}

/**
 * A step of a tutorial by its id or its index from 0, or the step itself.
 * @param {string|Object} tutorial
 * @param {string|number|Object} step
 * @returns {Object}
 */
export function stepOf(tutorial, step) {
  const definition = tutorialOf(tutorial);
  if (step && typeof step === "object") return step;
  const found = typeof step === "number" ? definition.steps[step] : definition.steps.find((candidate) => candidate.id === step);
  if (!found) {
    throw new Error(`Tutorial "${definition.id}" has no step "${step}"; its steps are ${definition.steps.map(({ id }) => id).join(", ")}`);
  }
  return found;
}

/**
 * What is wrong with a tutorial definition, as sentences; empty when it is
 * sound: a known scenario, unique ids, each step's days in the scenario's
 * year with endsAsOf after startsAsOf, and each entry a sales, purchases,
 * bank, journal or payroll line dated after startsAsOf and on or before
 * endsAsOf.
 * @param {Object} tutorial
 * @returns {string[]}
 */
export function tutorialProblems(tutorial) {
  const problems = [];
  if (!SAMPLE_SCENARIOS[tutorial.scenario]) problems.push(`scenario "${tutorial.scenario}" is not a sample scenario`);
  for (const key of ["id", "title", "words"]) if (!tutorial[key]) problems.push(`the tutorial has no ${key}`);
  if (!Array.isArray(tutorial.steps) || tutorial.steps.length === 0) return [...problems, "the tutorial has no steps"];
  const stepIds = new Set();
  for (const step of tutorial.steps) {
    if (stepIds.has(step.id)) problems.push(`step id "${step.id}" is used twice`);
    stepIds.add(step.id);
    for (const key of ["title", "words", "startsAsOf", "endsAsOf"]) if (!step[key]) problems.push(`step "${step.id}" has no ${key}`);
    if (step.endsAsOf <= step.startsAsOf)
      problems.push(`step "${step.id}" ends on ${step.endsAsOf}, not after it starts on ${step.startsAsOf}`);
    if (SAMPLE_SCENARIOS[tutorial.scenario]) {
      for (const day of [step.startsAsOf, step.endsAsOf]) {
        try {
          sampleBook(tutorial.scenario, day);
        } catch (error) {
          problems.push(`step "${step.id}": ${error.message}`);
        }
      }
    }
    if (!Array.isArray(step.entries) || step.entries.length === 0) {
      problems.push(`step "${step.id}" asks for no entries`);
      continue;
    }
    const entryIds = new Set();
    for (const entry of step.entries) {
      if (entryIds.has(entry.id)) problems.push(`step "${step.id}": entry id "${entry.id}" is used twice`);
      entryIds.add(entry.id);
      if (!entry.words) problems.push(`step "${step.id}": entry "${entry.id}" has no words`);
      const journal = entry.line?.sourceJournalID;
      if (!JOURNALS.includes(journal)) {
        problems.push(`step "${step.id}": entry "${entry.id}" is not a sales, purchases, bank, journal or payroll line`);
        continue;
      }
      for (const field of MATCH_FIELDS[journal]) {
        if (entry.line[field] === undefined && !OPTIONAL_FIELDS.has(field))
          problems.push(`step "${step.id}": entry "${entry.id}" has no ${FIELD_NAMES[field]}`);
      }
      const day = entry.line.postingDate;
      if (!(day > step.startsAsOf && day <= step.endsAsOf)) {
        problems.push(`step "${step.id}": entry "${entry.id}" is dated ${day}, outside ${step.startsAsOf} to ${step.endsAsOf}`);
      }
    }
  }
  return problems;
}

/**
 * The book a step starts from: the tutorial's sample book on the step's
 * startsAsOf, with the tutorial's and the step's words.
 * @param {string|Object} tutorial
 * @param {string|number|Object} step
 * @param {Object} [rateData] - passed to sampleBook for the book's tax tables
 * @returns {{book: Object, lines: Array, tutorial: Object, step: Object}}
 */
export function startTutorialStep(tutorial, step, rateData) {
  const definition = tutorialOf(tutorial);
  const found = stepOf(definition, step);
  const { book, lines } = sampleBook(definition.scenario, found.startsAsOf, rateData);
  return { book, lines, tutorial: definition, step: found };
}

/**
 * The lines a step asks for, numbered on from the book's last entry number,
 * for a learner who asks to have the step done for them.
 * @param {{lines: Array}} book - the book the step is made in
 * @param {string|Object} tutorial
 * @param {string|number|Object} step
 * @returns {Array}
 */
export function stepEntries({ lines }, tutorial, step) {
  const found = stepOf(tutorial, step);
  const last = lines.reduce((highest, line) => {
    const number = /^TXN-(\d+)$/.exec(line.entryNumber || "");
    return number ? Math.max(highest, Number(number[1])) : highest;
  }, 0);
  return found.entries.map((entry, index) => ({ entryNumber: `TXN-${String(last + index + 1).padStart(4, "0")}`, ...entry.line }));
}

/**
 * Checks a learner's book against a step of a tutorial. Each entry the step
 * asks for passes when a line of the book holds its journal, date, account,
 * amount and VAT code and rate (side and bank code for a bank line, side for
 * a journal line, employee and gross pay for a payroll line), one line per
 * entry. An entry without such a line names the nearest line in its
 * journal and the fields to change. A line dated inside the step that no
 * entry asks for fails the step, as a duplicate does. A book that is not the
 * tutorial's sample book fails before any entry is checked.
 * @param {{book: Object, lines: Array}} book - the learner's book and lines
 * @param {string|Object} tutorial
 * @param {string|number|Object} step
 * @returns {{tutorial: string, step: string, passed: boolean, results: Array, unexpected: Array}}
 */
export function checkStep({ book, lines }, tutorial, step) {
  const definition = tutorialOf(tutorial);
  const found = stepOf(definition, step);
  const outcome = (results, unexpected) => ({
    tutorial: definition.id,
    step: found.id,
    passed: results.every((result) => result.passed) && unexpected.length === 0,
    results,
    unexpected,
  });

  const marker = book?.[SAMPLE_FIELD];
  if (!marker || marker.scenario !== definition.scenario) {
    const business = SAMPLE_SCENARIOS[definition.scenario]?.business ?? definition.scenario;
    return outcome(
      [
        {
          id: "book",
          passed: false,
          words: `The tutorial works in the ${business} sample book.`,
          fix: `This DIYA-GL book is not the ${business} sample book. Start the step to open it.`,
        },
      ],
      [],
    );
  }

  const inStep = lines.filter((line) => line.postingDate > found.startsAsOf && line.postingDate <= found.endsAsOf);
  const used = new Set();
  const matched = new Map();
  for (const entry of found.entries) {
    const line = inStep.find(
      (candidate) =>
        !used.has(candidate) && candidate.sourceJournalID === entry.line.sourceJournalID && differences(entry, candidate).length === 0,
    );
    if (line) {
      used.add(line);
      matched.set(entry.id, line);
    }
  }

  const results = found.entries.map((entry) => {
    const line = matched.get(entry.id);
    if (line) return { id: entry.id, passed: true, words: entry.words, entryNumber: line.entryNumber };
    const nearest = inStep
      .filter((candidate) => !used.has(candidate) && candidate.sourceJournalID === entry.line.sourceJournalID)
      .map((candidate) => ({ candidate, fields: differences(entry, candidate) }))
      .filter(({ fields }) => fields.length < MATCH_FIELDS[entry.line.sourceJournalID].length - 1)
      .sort((a, b) => a.fields.length - b.fields.length)[0];
    if (!nearest) {
      return { id: entry.id, passed: false, words: entry.words, fix: `No ${entry.line.sourceJournalID} line for this yet. ${entry.words}` };
    }
    used.add(nearest.candidate);
    const changes = nearest.fields.map(
      (field) => `${FIELD_NAMES[field]} ${shown(field, nearest.candidate[field])} should be ${shown(field, entry.line[field])}`,
    );
    return {
      id: entry.id,
      passed: false,
      words: entry.words,
      entryNumber: nearest.candidate.entryNumber,
      fix: `Entry ${nearest.candidate.entryNumber}: ${changes.join("; ")}.`,
    };
  });

  const unexpected = inStep
    .filter((line) => !used.has(line))
    .map((line) => ({
      entryNumber: line.entryNumber,
      fix: `Entry ${line.entryNumber} (${line.sourceJournalID}, ${line.postingDate}, ${shown("amount", line.amount)}) is not one this step asks for. Remove it or change it to an entry the step asks for.`,
    }));

  return outcome(results, unexpected);
}
