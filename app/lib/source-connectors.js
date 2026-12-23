// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// source-connectors.js — records read from a service the person authorises
// and holds the credentials for: Stripe and PayPal balances, read as the
// statement of a bank account the book keeps for each, and supplier bills
// from the person's mailbox. A pull writes the records it read as source
// files beside the book and an entry in the book's import log, as a
// statement import does; a Stripe or PayPal pull goes through the statement
// importer, so its lines pass the same overlap and balance checks.
//
// No function here takes a credential from a tool's input. On the person's
// computer localCredential reads it from the environment or from a file the
// person keeps outside the book; on the server the hosted tool hands the
// account's stored credential to the same functions.

import { importStatement } from "./statement-import.js";
import { IMPORT_LOG_FIELD, sha256Hex } from "./diya-gl-import-log.js";

export const SOURCE_NAMES = ["stripe", "paypal", "mailbox"];
export const SOURCES_DIRECTORY = "sources";

const STRIPE_API = "https://api.stripe.com/v1";
const PAYPAL_API = { live: "https://api-m.paypal.com", sandbox: "https://api-m.sandbox.paypal.com" };
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const PAYPAL_WINDOW_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAILBOX_QUERY = "has:attachment (invoice OR bill OR receipt)";

// The environment variables each source's credential is read from.
export const CREDENTIAL_VARIABLES = {
  stripe: { apiKey: "STRIPE_API_KEY" },
  paypal: { clientId: "PAYPAL_CLIENT_ID", clientSecret: "PAYPAL_CLIENT_SECRET", environment: "PAYPAL_ENVIRONMENT" },
  mailbox: { accessToken: "GMAIL_ACCESS_TOKEN" },
};
export const CREDENTIALS_FILE_VARIABLE = "DIYA_GL_CREDENTIALS";

function requireSource(source) {
  if (!SOURCE_NAMES.includes(source)) throw new Error(`No source is called "${source}"; give one of ${SOURCE_NAMES.join(", ")}`);
}

/**
 * A source's credential on the person's computer: its environment variables
 * when they are set, else the source's entry in the JSON file that
 * DIYA_GL_CREDENTIALS names. The file has to lie outside the book's folder,
 * so the credential never travels with the book.
 * @param {string} source
 * @param {{env?: Object, readFile?: (path: string) => string, bookDirectory?: string|null, cwd?: string}} [options]
 *   cwd is the folder a relative DIYA_GL_CREDENTIALS path is read from
 * @returns {{credential: Object, from: string}|null}
 */
export function localCredential(source, { env = {}, readFile = null, bookDirectory = null, cwd = "/" } = {}) {
  requireSource(source);
  const variables = CREDENTIAL_VARIABLES[source];
  const fromEnv = Object.fromEntries(
    Object.entries(variables)
      .filter(([, name]) => env[name])
      .map(([field, name]) => [field, env[name]]),
  );
  if (hasCredential(source, fromEnv)) return { credential: fromEnv, from: "environment" };

  const path = env[CREDENTIALS_FILE_VARIABLE];
  if (!path || !readFile) return null;
  if (bookDirectory && isInside(path, bookDirectory, cwd)) {
    throw new Error(`The credentials file ${path} lies inside the book's folder; keep it outside, so it never travels with the book`);
  }
  const entry = JSON.parse(readFile(path))?.[source];
  return entry && hasCredential(source, entry) ? { credential: entry, from: "file" } : null;
}

function hasCredential(source, credential) {
  if (source === "stripe") return Boolean(credential.apiKey);
  if (source === "paypal") return Boolean(credential.clientId && credential.clientSecret);
  return Boolean(credential.accessToken);
}

// A path with its "." and ".." steps worked out, read from cwd when it is
// relative, so a file inside the folder cannot pass for one outside it.
function absolutePath(path, cwd) {
  const slashed = String(path).replace(/\\/g, "/");
  const rooted = /^([A-Za-z]:)?\//.test(slashed) ? slashed : `${String(cwd ?? "").replace(/\\/g, "/")}/${slashed}`;
  const steps = [];
  for (const step of rooted.split("/")) {
    if (step === "" || step === ".") continue;
    if (step === "..") steps.pop();
    else steps.push(step);
  }
  return `/${steps.join("/")}`;
}

function isInside(path, directory, cwd) {
  return absolutePath(path, cwd).startsWith(`${absolutePath(directory, cwd)}/`);
}

async function getJson(fetchImpl, url, init, what) {
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    let detail = "";
    try {
      detail = JSON.stringify(await response.json()).slice(0, 300);
    } catch {
      detail = "";
    }
    throw new Error(`${what} answered ${response.status}${detail ? `: ${detail}` : ""}`);
  }
  return response.json();
}

const toUnix = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000);
const isoDay = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 10);
const nextDay = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
const pence = (value) => Math.round(Number(value) * 100);

// ── Stripe ──────────────────────────────────────────────────────────────

const stripeHeaders = (credential) => ({ Authorization: `Bearer ${credential.apiKey}` });

async function stripeRecords(fetchImpl, credential, from, to) {
  const records = [];
  let after = null;
  for (;;) {
    const query = new URLSearchParams({ "limit": "100", "created[gte]": String(toUnix(from)), "created[lt]": String(toUnix(nextDay(to))) });
    if (after) query.set("starting_after", after);
    const page = await getJson(fetchImpl, `${STRIPE_API}/balance_transactions?${query}`, { headers: stripeHeaders(credential) }, "Stripe");
    records.push(...page.data);
    if (!page.has_more || page.data.length === 0) break;
    after = page.data[page.data.length - 1].id;
  }
  return records;
}

// A balance transaction is a row for its amount, and its fee a row of its
// own, so the fees reach the book as the costs they are.
function stripeRows(records) {
  const rows = [];
  const skipped = [];
  for (const record of [...records].sort((a, b) => a.created - b.created || String(a.id).localeCompare(String(b.id)))) {
    if (String(record.currency).toLowerCase() !== "gbp") {
      skipped.push(`${record.id}: ${String(record.currency).toUpperCase()}, not GBP`);
      continue;
    }
    const date = isoDay(record.created);
    const description = record.description || `Stripe ${record.type}`;
    rows.push({ date, amount: record.amount, description, type: record.type, reference: record.id });
    if (record.fee)
      rows.push({ date, amount: -record.fee, description: `Stripe fee: ${description}`, type: "fee", reference: `${record.id}:fee` });
  }
  return { rows, skipped };
}

async function stripeBalance(fetchImpl, credential) {
  const balance = await getJson(fetchImpl, `${STRIPE_API}/balance`, { headers: stripeHeaders(credential) }, "Stripe");
  const gbp = (list) => (list || []).filter((one) => one.currency === "gbp").reduce((sum, one) => sum + one.amount, 0);
  return gbp(balance.available) + gbp(balance.pending);
}

// ── PayPal ──────────────────────────────────────────────────────────────

async function paypalToken(fetchImpl, credential) {
  const base = PAYPAL_API[credential.environment === "sandbox" ? "sandbox" : "live"];
  const basic = btoa(`${credential.clientId}:${credential.clientSecret}`);
  const token = await getJson(
    fetchImpl,
    `${base}/v1/oauth2/token`,
    {
      method: "POST",
      headers: { "Authorization": `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials",
    },
    "PayPal",
  );
  return { base, headers: { Authorization: `Bearer ${token.access_token}` } };
}

// PayPal's transaction search covers at most 31 days a request.
async function paypalRecords(fetchImpl, session, from, to) {
  const records = [];
  for (let start = from; start <= to;) {
    const end = new Date(Math.min(Date.parse(`${start}T00:00:00Z`) + (PAYPAL_WINDOW_DAYS - 1) * DAY_MS, Date.parse(`${to}T00:00:00Z`)));
    const endDay = end.toISOString().slice(0, 10);
    for (let page = 1, pages = 1; page <= pages; page++) {
      const query = new URLSearchParams({
        start_date: `${start}T00:00:00Z`,
        end_date: `${endDay}T23:59:59Z`,
        fields: "transaction_info,payer_info",
        page_size: "500",
        page: String(page),
      });
      const body = await getJson(fetchImpl, `${session.base}/v1/reporting/transactions?${query}`, { headers: session.headers }, "PayPal");
      records.push(...(body.transaction_details || []));
      pages = body.total_pages || 1;
    }
    start = nextDay(endDay);
  }
  return records;
}

// PayPal's transaction statuses (Transaction Search, transaction_info.
// transaction_status): S completed, V completed and later reversed, with the
// refund a record of its own, P pending, D denied. A pending or denied
// transaction has moved no money, so only S and V become rows.
const PAYPAL_STATUSES = { S: "completed", V: "completed and later reversed", P: "pending", D: "denied" };
const PAYPAL_COMPLETED = new Set(["S", "V"]);

function paypalRows(records) {
  const rows = [];
  const skipped = [];
  const ordered = [...records].sort((a, b) =>
    String(a.transaction_info?.transaction_initiation_date).localeCompare(String(b.transaction_info?.transaction_initiation_date)),
  );
  for (const record of ordered) {
    const info = record.transaction_info || {};
    const status = info.transaction_status;
    if (!PAYPAL_COMPLETED.has(status)) {
      skipped.push(`${info.transaction_id}: ${PAYPAL_STATUSES[status] ?? `status "${status}"`}, not completed`);
      continue;
    }
    const currency = info.transaction_amount?.currency_code;
    if (currency !== "GBP") {
      skipped.push(`${info.transaction_id}: ${currency}, not GBP`);
      continue;
    }
    const date = String(info.transaction_initiation_date).slice(0, 10);
    const party = record.payer_info?.payer_name?.alternate_full_name;
    const description = info.transaction_subject || party || `PayPal ${info.transaction_event_code}`;
    rows.push({
      date,
      amount: pence(info.transaction_amount.value),
      description,
      type: info.transaction_event_code,
      reference: info.transaction_id,
    });
    if (info.fee_amount && Number(info.fee_amount.value) !== 0) {
      rows.push({
        date,
        amount: pence(info.fee_amount.value),
        description: `PayPal fee: ${description}`,
        type: "fee",
        reference: `${info.transaction_id}:fee`,
      });
    }
  }
  return { rows, skipped };
}

async function paypalBalance(fetchImpl, session, to) {
  const query = new URLSearchParams({ as_of_time: `${to}T23:59:59Z`, currency_code: "GBP" });
  const body = await getJson(fetchImpl, `${session.base}/v1/reporting/balances?${query}`, { headers: session.headers }, "PayPal");
  const gbp = (body.balances || []).find((one) => one.currency === "GBP");
  return gbp ? pence(gbp.total_balance.value) : undefined;
}

// ── The mailbox ─────────────────────────────────────────────────────────

const gmailHeaders = (credential) => ({ Authorization: `Bearer ${credential.accessToken}` });
const gmailDay = (date) => date.replace(/-/g, "/");

function base64UrlBytes(data) {
  const binary = atob(String(data).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function attachmentParts(part, found = []) {
  if (part?.filename && part.body?.attachmentId) found.push(part);
  for (const child of part?.parts || []) attachmentParts(child, found);
  return found;
}

async function mailboxBills(fetchImpl, credential, from, to, query) {
  const q = `${query} after:${gmailDay(from)} before:${gmailDay(nextDay(to))}`;
  const ids = [];
  let pageToken = null;
  do {
    const search = new URLSearchParams({ q, maxResults: "100" });
    if (pageToken) search.set("pageToken", pageToken);
    const page = await getJson(fetchImpl, `${GMAIL_API}/messages?${search}`, { headers: gmailHeaders(credential) }, "Gmail");
    ids.push(...(page.messages || []).map((message) => message.id));
    pageToken = page.nextPageToken || null;
  } while (pageToken);

  const bills = [];
  for (const id of ids) {
    const message = await getJson(fetchImpl, `${GMAIL_API}/messages/${id}?format=full`, { headers: gmailHeaders(credential) }, "Gmail");
    const header = (name) => (message.payload?.headers || []).find((one) => one.name.toLowerCase() === name)?.value || "";
    const attachments = [];
    for (const part of attachmentParts(message.payload)) {
      const body = await getJson(
        fetchImpl,
        `${GMAIL_API}/messages/${id}/attachments/${part.body.attachmentId}`,
        { headers: gmailHeaders(credential) },
        "Gmail",
      );
      attachments.push({ fileName: part.filename, mimeType: part.mimeType, bytes: base64UrlBytes(body.data) });
    }
    bills.push({
      messageID: id,
      date: new Date(Number(message.internalDate)).toISOString().slice(0, 10),
      from: header("from"),
      subject: header("subject"),
      attachments,
    });
  }
  return bills.sort((a, b) => a.date.localeCompare(b.date) || a.messageID.localeCompare(b.messageID));
}

// ── Connecting and pulling ──────────────────────────────────────────────

/**
 * Whether a credential reaches its source, and the account it reaches.
 * @param {string} source
 * @param {Object} credential
 * @param {{fetch?: Function}} [options]
 * @returns {Promise<{source: string, connected: boolean, account: string}>}
 */
export async function connectSource(source, credential, { fetch: fetchImpl = globalThis.fetch } = {}) {
  requireSource(source);
  if (!credential || !hasCredential(source, credential)) throw new Error(`No ${source} credential was found`);
  if (source === "stripe") {
    const balance = await stripeBalance(fetchImpl, credential);
    return { source, connected: true, account: `Stripe balance £${(balance / 100).toFixed(2)}` };
  }
  if (source === "paypal") {
    await paypalToken(fetchImpl, credential);
    return { source, connected: true, account: `PayPal ${credential.environment === "sandbox" ? "sandbox" : "live"} app` };
  }
  const profile = await getJson(fetchImpl, `${GMAIL_API}/profile`, { headers: gmailHeaders(credential) }, "Gmail");
  return { source, connected: true, account: profile.emailAddress };
}

function nextImportID(log) {
  const highest = log.reduce((max, entry) => Math.max(max, Number(String(entry.importID).match(/^IMP-(\d+)$/)?.[1] ?? 0)), 0);
  return `IMP-${String(highest + 1).padStart(4, "0")}`;
}

const encodeJson = (value) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);

/**
 * Read a source's records for a period. Stripe and PayPal are read as the
 * statement of the bank account the book keeps for the balance, through the
 * statement importer: the overlap check leaves out what the book holds, the
 * balance check compares the closing balance the service states with the
 * opening one and the rows, and the import log names the records file by
 * its digest. The mailbox's bills with their attachments are kept as source
 * files and logged; they add no line.
 *
 * @param {Object} book
 * @param {Array} lines
 * @param {{source: string, from: string, to: string, bankAccountID?: string, query?: string,
 *   openingBalance?: number, closingBalance?: number, possiblyInBook?: Object<number, "new"|"held">, fileName?: string}} input
 * @param {{credential: Object, fetch?: Function, now?: string}} context - the credential is the caller's, never a tool input
 * @returns {Promise<Object>} the import (as importStatement gives it, for Stripe and PayPal) with
 *   source, skipped and sourceFiles ([{path, bytes}], relative to the book's folder), or for the
 *   mailbox: source, bills, sourceFiles, importLogEntry and book
 */
export async function pullSource(book, lines, input, { credential, fetch: fetchImpl = globalThis.fetch, now } = {}) {
  const { source, from, to } = input || {};
  requireSource(source);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(to)) || from > to) {
    throw new Error("A pull needs from and to as YYYY-MM-DD dates, from on or before to");
  }
  if (!credential || !hasCredential(source, credential)) throw new Error(`No ${source} credential was found`);
  const importedAt = now || new Date().toISOString();
  const log = book?.[IMPORT_LOG_FIELD] || [];
  const importID = nextImportID(log);
  const folder = `${SOURCES_DIRECTORY}/${source}/${importID}`;

  if (source === "mailbox") {
    const bills = await mailboxBills(fetchImpl, credential, from, to, input.query || DEFAULT_MAILBOX_QUERY);
    const sourceFiles = [];
    const index = bills.map((bill) => ({
      messageID: bill.messageID,
      date: bill.date,
      from: bill.from,
      subject: bill.subject,
      attachments: bill.attachments.map((attachment, i) => {
        const path = `${folder}/${bill.messageID}-${i + 1}-${attachment.fileName.replace(/[^A-Za-z0-9._-]+/g, "_")}`;
        sourceFiles.push({ path, bytes: attachment.bytes });
        return { fileName: attachment.fileName, mimeType: attachment.mimeType, path, hash: sha256Hex(attachment.bytes) };
      }),
    }));
    const indexBytes = encodeJson({ source, from, to, bills: index });
    const indexPath = `${folder}/bills.json`;
    sourceFiles.unshift({ path: indexPath, bytes: indexBytes });
    const hash = sha256Hex(indexBytes);
    const earlier = log.find((entry) => entry.hash === hash && entry.format === source);
    const entry = {
      importID,
      importedAt,
      fileName: indexPath,
      format: source,
      hash,
      rowCount: bills.length,
      newRowCount: bills.length,
      alreadyInBookCount: 0,
      fromDate: from,
      toDate: to,
      balanceCheck: "unknown",
      accepted: false,
      ...(earlier && { repeatOf: earlier.importID }),
    };
    return { source, bills: index, sourceFiles, importLogEntry: entry, book: { ...book, [IMPORT_LOG_FIELD]: [...log, entry] } };
  }

  let records;
  let read;
  let closing;
  if (source === "stripe") {
    records = await stripeRecords(fetchImpl, credential, from, to);
    read = stripeRows(records);
    const today = importedAt.slice(0, 10);
    if (to >= today) closing = await stripeBalance(fetchImpl, credential);
  } else {
    const session = await paypalToken(fetchImpl, credential);
    records = await paypalRecords(fetchImpl, session, from, to);
    read = paypalRows(records);
    closing = await paypalBalance(fetchImpl, session, to);
  }
  if (read.rows.length === 0) throw new Error(`${source} holds no GBP records from ${from} to ${to}`);

  const fileName = input.fileName || `${folder}/records.json`;
  const bytes = encodeJson({ source, from, to, records });
  const statement = {
    format: source,
    rows: read.rows,
    startDate: from,
    endDate: to,
    ...(closing !== undefined && { closingBalance: closing, closingDate: to }),
  };
  const result = importStatement(
    book,
    lines,
    { statement, bytes, fileName, format: source },
    {
      bankAccountID: input.bankAccountID,
      ...(input.openingBalance !== undefined && { openingBalance: input.openingBalance }),
      ...(input.closingBalance !== undefined && { closingBalance: input.closingBalance }),
      ...(input.possiblyInBook !== undefined && { possiblyInBook: input.possiblyInBook }),
      importedAt,
    },
  );
  return { ...result, source, skipped: read.skipped, sourceFiles: [{ path: fileName, bytes }] };
}
