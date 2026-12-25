// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// app-resources.js — the one resource loader the engine reads its own data
// files through.
//
// The engine needs four kinds of file it does not compute: the published v2
// and v3 JSON Schemas, the app/data/<year>.toml a book's dates name, the BST
// template xlsx, and the template meta.toml beside it. Every one of those
// reads goes through a loader with this interface, so a caller outside Node
// can supply its own:
//
//   readText(path)   -> Promise<string>
//   readBinary(path) -> Promise<Uint8Array>
//
// Paths are slash-separated and relative to the resource space below. The
// default loader reads this repo; the books page supplies one backed by fetch.
//
// Node's own modules load on the first read rather than with this file, so a
// bundle whose caller supplies a loader never pulls them in.

import { packageVersion } from "./package-version.js";

// The resource space is app/ with one named exception. The schemas are
// published by the site, not carried in app/, and the site serves them at
// /schema/ — so "schema/" is a root of its own rather than a directory under
// app/. A browser loader maps the same two roots onto its own URLs.
const SCHEMA_PREFIX = "schema/";
const SCHEMA_ROOT_FROM_APP = ["..", "web", "spreadsheets.diyaccounting.co.uk", "public", "schema"];

// The workbook templates are the company's own work and carry their own terms,
// so the published npm package and the image leave them out. A repository
// checkout has app/templates and reads it straight off disk. A packaged install
// has not, so the loader takes the same file from the site, which already
// serves the templates the DIYA-GL pages use, and keeps it in a user cache. The
// cache is keyed on the package version and the source host, because the
// anchors the reader checks a package against move with the version: a
// template cached by an older version writes a package the newer reader
// refuses.
//
// A template can change on the site within one version (a corrected bank
// account on a VAT workbook), so each read asks the site whether the cached
// copy is still current: a conditional request with the ETag and
// Last-Modified the site sent with it. The site answers 304 for an unchanged
// template, and the new bytes for a changed one. When the site cannot be
// reached, the cached copy serves, and the run asks no more for its length.
//
// The source is the canonical host, https://diya-gl.co.uk/assets/2/. The
// number moves when a template changes so that the anchors of a published
// engine refuse it. An address that a published engine asks keeps serving the
// templates that engine reads. With no cached copy, a network failure is retried once, because a fresh runner has
// an empty cache and a single dropped connection would otherwise fail the
// whole run.
const TEMPLATE_PREFIX = "templates/";
const NETWORK_RETRY_DELAY_MS = 1000;
const DEFAULT_TEMPLATE_SOURCE = "https://diya-gl.co.uk/assets/2/";

let templateTermsAnnounced = false;
let templateSourceUnreachable = false;

function templateSource() {
  return (process.env.DIYA_GL_TEMPLATE_SOURCE || DEFAULT_TEMPLATE_SOURCE).replace(/\/$/, "");
}

function announceTemplateTerms(source) {
  if (templateTermsAnnounced) return;
  templateTermsAnnounced = true;
  console.error(
    [
      `diya-gl: the workbook templates are not part of this package. Fetching them from ${source} and caching them.`,
      "The templates are Copyright (C) 2006-2026 DIY Accounting Limited, licensed under the PolyForm Internal Use",
      "License 1.0.0 with an additional grant: use them for your own accounts, or for your clients' accounts if you",
      "are an accountant or a bookkeeper, and do not redistribute them. The terms are at",
      "https://github.com/diy-accounting-uk/spreadsheets.diyaccounting.co.uk/blob/main/LICENSE",
    ].join("\n"),
  );
}

async function fetchWithOneRetry(url, headers) {
  try {
    return await fetch(url, { headers });
  } catch {
    await new Promise((wait) => setTimeout(wait, NETWORK_RETRY_DELAY_MS));
    return fetch(url, { headers });
  }
}

/**
 * A template the packaged engine has no local copy of: the site's current
 * copy, kept in the user cache, which serves when the site cannot be reached.
 *
 * @param {string} path - the resource path, always under "templates/"
 * @returns {Promise<Uint8Array>}
 */
async function fetchTemplate(path) {
  const { existsSync, mkdirSync, readFileSync, writeFileSync } = await import("fs");
  const { dirname, resolve } = await import("path");
  const { homedir } = await import("os");

  const source = templateSource();
  const cacheRoot = process.env.XDG_CACHE_HOME || resolve(homedir(), ".cache");
  const sourceHost = new URL(source).host.replace(/[^A-Za-z0-9.-]/g, "_");
  const cached = resolve(cacheRoot, "diya-gl", await packageVersion(), sourceHost, path);
  const validatorsFile = `${cached}.validators.json`;
  const hasCachedCopy = existsSync(cached);
  if (hasCachedCopy && templateSourceUnreachable) return readFileSync(cached);

  const headers = {};
  if (hasCachedCopy && existsSync(validatorsFile)) {
    const { etag, lastModified } = JSON.parse(readFileSync(validatorsFile, "utf8"));
    if (etag) headers["if-none-match"] = etag;
    if (lastModified) headers["if-modified-since"] = lastModified;
  }
  if (!hasCachedCopy) announceTemplateTerms(source);

  const url = `${source}/${path}`;
  let response;
  try {
    response = hasCachedCopy ? await fetch(url, { headers }) : await fetchWithOneRetry(url, headers);
  } catch (cause) {
    if (hasCachedCopy) {
      templateSourceUnreachable = true;
      return readFileSync(cached);
    }
    throw new ResourceUnavailableError(path, `${url} could not be reached: ${cause.message}`);
  }
  if (response.status === 304 && hasCachedCopy) return readFileSync(cached);
  if (!response.ok) {
    if (hasCachedCopy) return readFileSync(cached);
    throw new ResourceUnavailableError(path, `${url} returned ${response.status} ${response.statusText}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  mkdirSync(dirname(cached), { recursive: true });
  writeFileSync(cached, bytes);
  writeFileSync(
    validatorsFile,
    JSON.stringify({ etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified") }),
  );
  return bytes;
}

/**
 * A workbook template that the site did not give and this computer has no copy of.
 */
export class ResourceUnavailableError extends Error {
  constructor(path, why) {
    super(`The workbook template ${path} could not be downloaded: ${why}. Check the internet connection, then try again.`);
    this.name = "ResourceUnavailableError";
    this.path = path;
  }
}

/**
 * The default resource loader: this repo's own files.
 *
 * @param {string} [appDir] - the app/ directory; defaults to the one this file sits in
 * @returns {{readText: (path: string) => Promise<string>, readBinary: (path: string) => Promise<Uint8Array>}}
 */
export function nodeResourceLoader(appDir) {
  async function read(path, encoding) {
    const { existsSync, readFileSync } = await import("fs");
    const { resolve, dirname } = await import("path");
    const { fileURLToPath } = await import("url");
    const base = appDir ?? resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const full = path.startsWith(SCHEMA_PREFIX)
      ? resolve(base, ...SCHEMA_ROOT_FROM_APP, path.slice(SCHEMA_PREFIX.length))
      : resolve(base, path);
    if (path.startsWith(TEMPLATE_PREFIX) && !existsSync(full)) {
      const bytes = await fetchTemplate(path);
      return encoding ? new TextDecoder(encoding).decode(bytes) : bytes;
    }
    return readFileSync(full, encoding);
  }

  return {
    readText: (path) => read(path, "utf8"),
    readBinary: (path) => read(path, undefined),
  };
}

/**
 * The two roots a loader has to serve, for a caller building its own.
 * "schema" is the published JSON Schema directory; "app" is everything else.
 */
export function resourceRoot(path) {
  return path.startsWith(SCHEMA_PREFIX) ? "schema" : "app";
}

/**
 * The path within its root, with the root prefix stripped.
 */
export function resourcePathWithinRoot(path) {
  return path.startsWith(SCHEMA_PREFIX) ? path.slice(SCHEMA_PREFIX.length) : path;
}

/** The schema versions the engine reads, each a book schema and a lines schema. */
export const SCHEMA_VERSIONS = ["v2", "v3", "v4", "v5"];

/** Each schema version's book and lines schema, as resource paths. */
export const SCHEMA_RESOURCES = Object.fromEntries(
  SCHEMA_VERSIONS.map((version) => [
    version,
    {
      book: `${SCHEMA_PREFIX}diya-gl-book-${version}.schema.json`,
      lines: `${SCHEMA_PREFIX}diya-gl-lines-${version}.schema.json`,
    },
  ]),
);

// The format markers that select a schema version of their own.
const SCHEMA_VERSION_OF_FORMAT = new Map([
  ["diya-gl/3", "v3"],
  ["diya-gl/4", "v4"],
  ["diya-gl/5", "v5"],
]);

const LATEST_FORMAT = [...SCHEMA_VERSION_OF_FORMAT.keys()].at(-1);
const FORMAT_NUMBER = /^diya-gl\/(\d+)$/;
const formatNumber = (format) => Number(FORMAT_NUMBER.exec(format)?.[1] ?? 0);

/** A book in a format that came after this version of the engine. */
export class LaterFormatError extends Error {
  constructor(format) {
    super(
      `This DIYA-GL book is in the format ${format}. This version of DIYA-GL reads formats up to ${LATEST_FORMAT}. ` +
        "Reload this page, or update diya-gl, and open the book again.",
    );
    this.name = "LaterFormatError";
    this.format = format;
  }
}

/**
 * The schema version a book is read against. A book marked "diya-gl/5" reads
 * against v5, one marked "diya-gl/4" against v4 and one marked "diya-gl/3"
 * against v3. A later format is refused. Every other book reads
 * against v2: the older engines wrote "diya-gl/1", "diya-gl/2" and
 * "diya-gl-books/1", and some books carry no marker at all.
 * @param {Object} [book] - parsed book.toml
 * @returns {"v2"|"v3"|"v4"|"v5"}
 * @throws {LaterFormatError}
 */
export function schemaVersionOf(book) {
  const format = book?.documentInfo?.["diya-gl:formatVersion"];
  if (formatNumber(format) > formatNumber(LATEST_FORMAT)) throw new LaterFormatError(format);
  return SCHEMA_VERSION_OF_FORMAT.get(format) ?? "v2";
}
