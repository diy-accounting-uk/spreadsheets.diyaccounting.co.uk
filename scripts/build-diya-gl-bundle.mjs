// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// build-diya-gl-bundle.mjs — one esbuild step that turns the engine into an ES
// module the books page can import, and copies the files that engine reads.
//
// The bundle imports app/lib/diya-gl-engine.js and the pipeline modules behind
// it exactly as they stand. There is no browser fork of any of them: one
// substitution is Node's own fs, path, url, os, crypto and child_process,
// which resolve to stubs that throw when called. Nothing the BST browser path
// runs calls them — the reads it does need go through the resource loader in
// app/lib/app-resources.js, which the page backs with fetch.
//
// The other substitution is ajv itself. app/lib/diya-gl-schema.js compiles
// the published v2 and v3 schemas with ajv.compile(), which reaches `new
// Function` - forbidden by the production CSP's script-src (no
// unsafe-eval). Its three ajv imports resolve here to a stub built from
// generateStandaloneValidatorSource(): ajv's own standalone code generator,
// run once under Node rather than by the browser. ajv.compile() itself
// never enters the bundle; only the four functions it already generated do.
//
//   node scripts/build-diya-gl-bundle.mjs
//
// The pages wear DIY Accounting Submit's design tokens. Their copy in
// web/diya-gl.co.uk/public/ is committed, and scripts/submit-styles.json pins
// the Submit commit it came from, so a build needs no network. To take the
// tokens of another commit, change "commit" there and run:
//
//   node scripts/build-diya-gl-bundle.mjs --refresh-submit-styles

import { build } from "esbuild";
import { createHash } from "crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "fs";
import { dirname, posix, resolve, relative, sep } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { generateStandaloneValidatorSource, STANDALONE_VALIDATOR_NAMES } from "../app/lib/diya-gl-schema.js";
import { SCHEMA_RESOURCES, SCHEMA_VERSIONS, resourcePathWithinRoot } from "../app/lib/app-resources.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Every file this script emits for the browser is a copy of the engine, so
// each one opens with the engine's own licence rather than the third layer's.
const ENGINE_LICENCE_COMMENT = "/*!\n * SPDX-License-Identifier: Apache-2.0\n * Copyright (C) 2006-2026 DIY Accounting Limited\n */";

const PUBLIC_DIR = resolve(ROOT, "web", "spreadsheets.diyaccounting.co.uk", "public");
const DIYA_GL_DIR = resolve(ROOT, "web", "diya-gl.co.uk", "public");
const ENGINE_DIR = resolve(DIYA_GL_DIR, "engine");
const ASSETS_DIR = resolve(DIYA_GL_DIR, "assets");
const SCHEMA_DIR = resolve(PUBLIC_DIR, "schema");
const DIYA_GL_SCHEMA_DIR = resolve(DIYA_GL_DIR, "schema");

// Every published schema file, and the $id each one's precompiled validator
// answers to in the bundle's ajv stub.
const SCHEMA_FILES = SCHEMA_VERSIONS.flatMap((version) =>
  ["book", "lines"].map((kind) => resourcePathWithinRoot(SCHEMA_RESOURCES[version][kind])),
);
const SCHEMA_IDS = Object.fromEntries(
  SCHEMA_VERSIONS.map((version) => [
    version,
    {
      book: `https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-book-${version}.schema.json`,
      lines: `https://spreadsheets.diyaccounting.co.uk/schema/diya-gl-lines-${version}.schema.json`,
    },
  ]),
);
const BUNDLE_FILE = resolve(ENGINE_DIR, "diya-gl-engine.js");

// The spreadsheets site's own copy of the engine and the Company package's templates, which the
// download page loads only when the reader chooses to generate a package.
const GENERATE_DIR = resolve(PUBLIC_DIR, "generate");

// Files the spreadsheets site already owns that the new site's own
// 'default-src self' CSP cannot fetch cross-origin, so each is a local copy
// rather than a link back to the old host. favicon.svg is listed for the
// same reason DG-1l's spec page and DG-5's runner row will want it, but the
// spreadsheets site has never carried one (favicon.ico only): the entry is
// a no-op copy today and starts working the day that source file exists.
const SITE_FILES = [
  ["lib", "analytics.js"],
  ["lib", "company-register.js"],
  ["lib", "consent-banner.js"],
  ["lib", "ecommerce-events.js"],
  ["lib", "rum-config.js"],
  ["spreadsheets.css"],
  ["favicon.ico"],
  ["favicon.svg"],
];

// Copies the handful of spreadsheets-site files the new site's pages still
// reach by tag (lib/*, the stylesheet, the favicons) plus the two published
// JSON Schemas every book load validates against and their commentary, so
// the new host serves its own copy of each rather than reaching across
// origins.
function copySiteFiles() {
  for (const parts of SITE_FILES) {
    const src = resolve(PUBLIC_DIR, ...parts);
    if (!existsSync(src)) continue;
    const dest = resolve(DIYA_GL_DIR, ...parts);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(src, dest);
  }

  mkdirSync(DIYA_GL_SCHEMA_DIR, { recursive: true });
  for (const name of [...SCHEMA_FILES, "diya-gl-docs.md"]) {
    cpSync(resolve(SCHEMA_DIR, name), resolve(DIYA_GL_SCHEMA_DIR, name));
  }
}

// Submit's design tokens, the fonts they name and those fonts' licences: the
// same paths under Submit's web/public/ and under this site's public/.
const SUBMIT_STYLES_FILE = resolve(ROOT, "scripts", "submit-styles.json");
const SUBMIT_REPOSITORY = "https://raw.githubusercontent.com/diy-accounting-uk/submit.diyaccounting.co.uk";
const SUBMIT_TOKENS = "css/tokens.css";
const SUBMIT_FONT_LICENCES = ["fonts/OFL.txt", "fonts/OFL-Arimo.txt"];

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * What stops the copy of Submit's design tokens from being the pinned
 * commit's, one sentence each; empty when it is.
 * @param {{pinFile?: string, publicDir?: string}} [where]
 * @returns {string[]}
 */
export function submitStylesFaults({ pinFile = SUBMIT_STYLES_FILE, publicDir = DIYA_GL_DIR } = {}) {
  const { commit, copied } = JSON.parse(readFileSync(pinFile, "utf8"));
  const faults = [];
  if (copied.commit !== commit) faults.push(`the copy is of Submit commit ${copied.commit}, and the pin is ${commit}`);
  for (const [path, hash] of Object.entries(copied.sha256)) {
    const file = resolve(publicDir, path);
    if (!existsSync(file)) faults.push(`${path} is missing`);
    else if (sha256(readFileSync(file)) !== hash) faults.push(`${path} differs from Submit commit ${copied.commit}`);
  }
  const tokens = resolve(publicDir, SUBMIT_TOKENS);
  if (existsSync(tokens)) {
    for (const path of cssFonts(tokens, publicDir)) {
      if (!Object.hasOwn(copied.sha256, path)) faults.push(`${SUBMIT_TOKENS} names ${path}, which is not in the copy`);
    }
  }
  return faults;
}

/**
 * Copies Submit's design tokens at the pinned commit, with the fonts they
 * name, and records what it copied. Every file is read before one is written.
 * @param {{pinFile?: string, publicDir?: string, repository?: string}} [where]
 */
export async function refreshSubmitStyles({ pinFile = SUBMIT_STYLES_FILE, publicDir = DIYA_GL_DIR, repository = SUBMIT_REPOSITORY } = {}) {
  const { commit, copied } = JSON.parse(readFileSync(pinFile, "utf8"));
  const files = new Map();
  const fetchFile = async (path) => {
    const url = `${repository}/${commit}/web/public/${path}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    files.set(path, Buffer.from(await response.arrayBuffer()));
  };
  await fetchFile(SUBMIT_TOKENS);
  const fonts = fontPaths(files.get(SUBMIT_TOKENS).toString("utf8"), dirname(SUBMIT_TOKENS));
  for (const path of [...fonts, ...SUBMIT_FONT_LICENCES]) await fetchFile(path);

  for (const path of Object.keys(copied.sha256)) rmSync(resolve(publicDir, path), { force: true });
  for (const [path, bytes] of files) {
    mkdirSync(dirname(resolve(publicDir, path)), { recursive: true });
    writeFileSync(resolve(publicDir, path), bytes);
  }
  const hashes = Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, bytes]) => [path, sha256(bytes)]));
  writeFileSync(pinFile, `${JSON.stringify({ commit, copied: { commit, sha256: hashes } }, null, 2)}\n`);
}

// The five pages' own script and stylesheet tags, read off the pages
// themselves rather than restated here by hand -- see buildPrecacheManifest().
const PAGES = ["index.html", "bst.html", "se.html", "taxi.html", "ltd.html"];

// Node's own modules, which a browser has none of. Each name a pipeline module
// imports gets a stub that throws with the call that reached it, so a code path
// that only runs under Node fails loudly in a browser rather than quietly
// returning nothing.
const NODE_STUBS = {
  fs: [
    "readFileSync",
    "writeFileSync",
    "existsSync",
    "readdirSync",
    "mkdirSync",
    "rmSync",
    "cpSync",
    "statSync",
    "appendFileSync",
    "renameSync",
    "lstatSync",
    "realpathSync",
  ],
  path: ["resolve", "dirname", "basename", "join", "extname", "relative"],
  url: ["fileURLToPath", "pathToFileURL"],
  os: ["tmpdir", "platform", "homedir"],
  crypto: ["randomBytes", "createHash"],
  child_process: ["execSync", "spawnSync"],
};

function stubSource(moduleName) {
  const names = NODE_STUBS[moduleName];
  const why = `${moduleName} is not available in the DIYA-GL bundle`;
  const lines = names.map(
    (name) =>
      `export function ${name}() { throw new Error('${name}(): ${why}. This code path only runs under Node; the page reads its files through the resource loader instead.'); }`,
  );
  lines.push(`export default { ${names.join(", ")} };`);
  return lines.join("\n");
}

const nodeAbsent = {
  name: "node-absent",
  setup(pluginBuild) {
    const pattern = new RegExp(`^(node:)?(${Object.keys(NODE_STUBS).join("|")})$`);
    pluginBuild.onResolve({ filter: pattern }, (args) => ({
      path: args.path.replace(/^node:/, ""),
      namespace: "node-absent",
    }));
    pluginBuild.onLoad({ filter: /.*/, namespace: "node-absent" }, (args) => ({
      contents: stubSource(args.path),
      loader: "js",
    }));
  },
};

// Ajv itself, absent the same way. Its stub for "ajv/dist/2020.js" carries the
// four functions generateStandaloneValidatorSource() already generated, and
// picks between them by the $id of the schema handed to .compile() - the
// same call diya-gl-schema.js's compileSchemas() always makes, unchanged.
function ajvAbsentPlugin(generatedSource) {
  const STUBBED = new Set(["ajv/dist/2020.js", "ajv-formats", "ajv/dist/standalone/index.js"]);
  const validatorById = SCHEMA_VERSIONS.flatMap((version) =>
    ["book", "lines"].map((kind) => `    ${JSON.stringify(SCHEMA_IDS[version][kind])}: ${STANDALONE_VALIDATOR_NAMES[version][kind]},`),
  ).join("\n");
  const stubSources = {
    "ajv/dist/2020.js": `${generatedSource}
const VALIDATOR_BY_ID = {
${validatorById}
};
class Ajv2020Stub {
  compile(schema) {
    const id = schema && schema.$id;
    if (Object.hasOwn(VALIDATOR_BY_ID, id)) return VALIDATOR_BY_ID[id];
    throw new Error(
      "Ajv2020.compile(): the DIYA-GL bundle only carries the published diya-gl schemas precompiled, got $id " + id +
      ". ajv's own compiler is not in this bundle: the production CSP allows no unsafe-eval.",
    );
  }
}
export default Ajv2020Stub;`,
    "ajv-formats": `export default function addFormats() {}`,
    "ajv/dist/standalone/index.js": `export default function standaloneCode() {
  throw new Error("standaloneCode(): not available in the DIYA-GL bundle. It runs once at build time to generate the precompiled validators the bundle already carries.");
}`,
  };

  return {
    name: "ajv-absent",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /^ajv/ }, (args) => {
        if (!STUBBED.has(args.path)) return null;
        return { path: args.path, namespace: "ajv-absent" };
      });
      pluginBuild.onLoad({ filter: /.*/, namespace: "ajv-absent" }, (args) => ({
        contents: stubSources[args.path],
        loader: "js",
        resolveDir: ROOT,
      }));
    },
  };
}

// Each entry is a path under examples/, as [directory, product], read from
// scripts/example-books.json. The three BST reconciliation fixtures the books
// page offers as examples (W1): the full-ledger Precision Code subset, the
// BrickWork non-VAT subset and the no-ledger mileage-route book. Taxi (T16) and
// Ltd (T10) append their products' rows to the same file.
let EXAMPLE_BOOKS = [];

// The files the engine reads that are not the book itself: the tax year data
// the save path applies, each product's templates with their meta, and the
// generated examples.js. The published schemas are left where they are — the site
// already publishes them at /schema/, which is the root the resource loader names
// them under.
function generateExamplesJs() {
  const examplesJson = JSON.parse(readFileSync(resolve(ROOT, "scripts", "example-books.json"), "utf8"));
  const examplesJs = `${ENGINE_LICENCE_COMMENT}\nwindow.DiyaGlExamples = ${JSON.stringify(examplesJson)};`;
  writeFileSync(resolve(DIYA_GL_DIR, "examples.js"), examplesJs);

  // Flatten the examples for copyRuntimeAssets: each product's array becomes [dir, product] pairs.
  for (const [product, examples] of Object.entries(examplesJson)) {
    for (const example of examples) {
      EXAMPLE_BOOKS.push([example.dir, example.product]);
    }
  }
}

// The data the engine reads at run time, under dataOut: each year's rates,
// the HMRC form layouts and the filing data. The books page and the package's
// browser engine take the same files.
function copyEngineData(dataOut) {
  mkdirSync(dataOut, { recursive: true });
  const dataIn = resolve(ROOT, "app", "data");
  // se's own regime file names a two-year span (se-2026-2027.toml); Ltd's
  // (LT-T7) names the single financial year its Admin sheet declares
  // (ltd-2027.toml). bst and taxi both read se's files, so no pattern of
  // their own is needed. Each tax year's payroll rules (payroll-2026-2027.toml)
  // ride beside them, for the Payslips workbook every SE and Ltd package carries.
  const yearFiles = readdirSync(dataIn).filter(
    (name) => /^se-\d{4}-\d{4}\.toml$/.test(name) || /^ltd-\d{4}\.toml$/.test(name) || /^payroll-\d{4}-\d{4}\.toml$/.test(name),
  );
  for (const name of yearFiles) cpSync(resolve(dataIn, name), resolve(dataOut, name));

  // The form layouts, one per product, fetched by the books page at runtime
  // rather than bundled: products/se-forms.js reads
  // diya-gl/assets/data/hmrc/form-layouts/se.json and products/taxi-forms.js
  // reads taxi.json beside it, the same path convention bundle-resources.js
  // gives every other file under app/data. The whole directory copies, so a
  // product that adds a layout needs no line of its own here.
  cpSync(resolve(ROOT, "app", "data", "hmrc", "form-layouts"), resolve(dataOut, "hmrc", "form-layouts"), { recursive: true });

  // The filing data the Ltd layout points at rather than restating: the CT600
  // box list, HMRC's prescribed computation format and the FRS 105 formats.
  // products/ltd-forms.js reads each row's label, format and sheet cell out
  // of these, so the page and the CLI's reports quote one source.
  cpSync(resolve(ROOT, "app", "data", "filing"), resolve(dataOut, "filing"), { recursive: true });
  return yearFiles.length;
}

const TEMPLATES_DIR = resolve(ROOT, "app", "templates");

// The templates that an engine already published to npm reads, where app/templates has changed
// them since. That engine checks a workbook against its own anchors, so it refuses the changed one.
const PUBLISHED_ENGINE_TEMPLATES_DIR = resolve(ROOT, "app", "templates-1");

// The files of each product, off its own meta.toml, so that the two cannot drift apart.
function templateFilesOf(product) {
  const { template } = parseTOML(readFileSync(resolve(TEMPLATES_DIR, product, "meta.toml"), "utf8"));
  return ["meta.toml", ...(template.files ?? [template.spreadsheet])];
}

/**
 * Write every template the pages and the packaged engine read: the shared
 * meta.toml and each product's meta and workbooks.
 * @param {string} templatesOut - the directory to write
 * @returns {Object<string, string[]>} the files written for each product
 */
export function writeTemplates(templatesOut) {
  mkdirSync(templatesOut, { recursive: true });
  cpSync(resolve(TEMPLATES_DIR, "meta.toml"), resolve(templatesOut, "meta.toml"));
  const written = {};
  for (const product of ["bst", "taxi", "se", "ltd"]) {
    written[product] = templateFilesOf(product);
    mkdirSync(resolve(templatesOut, product), { recursive: true });
    for (const name of written[product]) cpSync(resolve(TEMPLATES_DIR, product, name), resolve(templatesOut, product, name));
  }
  return written;
}

/**
 * Write the templates an engine already published to npm reads: the current
 * ones, with the kept ones in place of those that have changed since.
 * @param {string} templatesOut - the directory to write
 */
export function writePublishedEngineTemplates(templatesOut) {
  writeTemplates(templatesOut);
  cpSync(PUBLISHED_ENGINE_TEMPLATES_DIR, templatesOut, { recursive: true });
}

function copyRuntimeAssets() {
  rmSync(ASSETS_DIR, { recursive: true, force: true });

  const yearFiles = copyEngineData(resolve(ASSETS_DIR, "data"));

  const templates = writeTemplates(resolve(ASSETS_DIR, "2", "templates"));
  writePublishedEngineTemplates(resolve(ASSETS_DIR, "templates"));

  // Example books, copied under the path the resource loader names them by:
  // examples/<dir>/<product>/{book.toml,lines.jsonl}. The probe page needs
  // one; an example the page offers is added to this list.
  for (const example of EXAMPLE_BOOKS) {
    const out = resolve(ASSETS_DIR, "examples", ...example);
    mkdirSync(out, { recursive: true });
    for (const name of ["book.toml", "lines.jsonl"]) {
      cpSync(resolve(ROOT, "examples", ...example, name), resolve(out, name));
    }
  }

  // JSZip, vendored for the books page's own upload path (W1): reading an
  // uploaded .xlsx/.zip's cached cell values for the as-read drift layer is
  // not part of the engine's exported surface (app/lib/xlsx-exporter.js's
  // cell reader is internal to it), so the page carries its own small copy
  // of JSZip to unzip the upload and read cells itself, the same library the
  // engine already depends on for the same job server-side.
  const vendorOut = resolve(ASSETS_DIR, "vendor");
  mkdirSync(vendorOut, { recursive: true });
  cpSync(resolve(ROOT, "node_modules", "jszip", "dist", "jszip.min.js"), resolve(vendorOut, "jszip.min.js"));

  return { yearFiles, seFiles: templates.se.length, ltdFiles: templates.ltd.length, examples: EXAMPLE_BOOKS.length };
}

// The engine and only the Company package's files, for the download page's generate option: the
// rate data of each Company year (and the self-employed years a Company roll forward reads), the
// payroll rules of each tax year its Payslips workbook runs on, the templates' own meta and the
// thirteen workbooks and the docx the Company meta names. The page's resource loader reads them
// under generate/assets/.
function copyGenerateAssets() {
  rmSync(GENERATE_DIR, { recursive: true, force: true });

  const engineOut = resolve(GENERATE_DIR, "engine");
  mkdirSync(engineOut, { recursive: true });
  cpSync(BUNDLE_FILE, resolve(engineOut, "diya-gl-engine.js"));

  const assetsOut = resolve(GENERATE_DIR, "assets");
  const dataOut = resolve(assetsOut, "data");
  mkdirSync(dataOut, { recursive: true });
  const dataIn = resolve(ROOT, "app", "data");
  const generateDataFiles = (file) =>
    /^ltd-\d{4}\.toml$/.test(file) || /^se-\d{4}-\d{4}\.toml$/.test(file) || /^payroll-\d{4}-\d{4}\.toml$/.test(file);
  for (const name of readdirSync(dataIn).filter(generateDataFiles)) {
    cpSync(resolve(dataIn, name), resolve(dataOut, name));
  }

  const templatesOut = resolve(assetsOut, "templates");
  const ltdOut = resolve(templatesOut, "ltd");
  mkdirSync(ltdOut, { recursive: true });
  cpSync(resolve(ROOT, "app", "templates", "meta.toml"), resolve(templatesOut, "meta.toml"));
  const ltdDir = resolve(ROOT, "app", "templates", "ltd");
  const ltdMeta = parseTOML(readFileSync(resolve(ltdDir, "meta.toml"), "utf8"));
  const ltdFiles = ["meta.toml", ...ltdMeta.template.files];
  for (const name of ltdFiles) cpSync(resolve(ltdDir, name), resolve(ltdOut, name));

  // The one-byte file the page requests when a generated package's download starts, so the
  // site's CloudFront access log holds one line per generated download.
  writeFileSync(resolve(GENERATE_DIR, "downloaded.txt"), "1");

  const bytes = walk(GENERATE_DIR).reduce((sum, file) => sum + statSync(file).size, 0);
  return { bytes, engineBytes: statSync(resolve(engineOut, "diya-gl-engine.js")).size };
}

// ── PWA precache manifest and build stamp ───────────────────────────────────
//
// sw.js needs two things it cannot know on its own: which URLs to precache,
// and a cache name that changes whenever any of them does. Both are worked
// out here, after the bundle and the copied assets exist, and written to the
// generated diya-gl/build-stamp.js that sw.js loads with importScripts() --
// keeping sw.js itself a small, static, hand-read file while the list of
// what to cache stays derived from what the pages actually load.

// Every sheet a stylesheet imports, directly or through another, and every
// font any of them names, as paths under the site.
function cssFiles(cssPath) {
  const text = readFileSync(cssPath, "utf8");
  const imports = [...text.matchAll(/@import\s+url\(["']?([^"')]+)["']?\)/g)]
    .map((m) => m[1])
    .filter((href) => !href.startsWith("/"))
    .map((href) => resolve(dirname(cssPath), href));
  return [...imports.flatMap((file) => [toDiyaGlPath(file), ...cssFiles(file)]), ...cssFonts(cssPath, DIYA_GL_DIR)];
}

function cssFonts(cssPath, publicDir) {
  return fontPaths(readFileSync(cssPath, "utf8"), relative(publicDir, dirname(cssPath)).split(sep).join("/"));
}

// The fonts a sheet names, relative to the site the sheet is in.
function fontPaths(cssText, sheetDir) {
  return [...cssText.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map((m) => posix.join(sheetDir, m[1]));
}

function pageReferences(htmlPath) {
  const text = readFileSync(htmlPath, "utf8");
  const scripts = [...text.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  const styles = [...text.matchAll(/<link[^>]*\srel="stylesheet"[^>]*\shref="([^"]+)"/g)].map((m) => m[1]);
  return { scripts, styles };
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function toDiyaGlPath(absPath) {
  return relative(DIYA_GL_DIR, absPath).split(sep).join("/");
}

// Every URL a books page needs to render itself, and one of its example
// books, entirely offline: the page and every script or stylesheet it
// names (following a stylesheet's own @import and fonts), the engine bundle and
// resource loader (reached only through dynamic import(), so no page's own
// tags find them), and everything the resource loader can be asked to
// read -- the tax year and filing data, the HMRC form layouts, and every
// example book a page's example buttons list. The last two are discovered
// from the copied assets tree rather than restated, so a product that adds
// a year file or an example needs no line here. The workbook templates
// (app/templates/*, several MB) are not included -- nothing on the example
// load path reads them; only "New book" and an xlsx/zip save do, and
// neither is part of what this cache promises. Each URL is relative to the
// folder sw.js is served from.
function buildPrecacheManifest() {
  const relPaths = new Set();

  for (const page of PAGES) {
    relPaths.add(page);
    const { scripts, styles } = pageReferences(resolve(DIYA_GL_DIR, page));
    for (const src of [...scripts, ...styles]) {
      if (/^https?:|^\//.test(src)) continue; // vendor/CDN or site-absolute, not a site-relative file
      relPaths.add(src);
      if (src.endsWith(".css")) {
        for (const file of cssFiles(resolve(DIYA_GL_DIR, src))) relPaths.add(file);
      }
    }
  }

  relPaths.add("engine/diya-gl-engine.js");
  relPaths.add("bundle-resources.js");

  for (const absPath of walk(resolve(ASSETS_DIR, "data"))) relPaths.add(toDiyaGlPath(absPath));
  for (const absPath of walk(resolve(ASSETS_DIR, "examples"))) relPaths.add(toDiyaGlPath(absPath));

  const urls = [...relPaths].sort();
  urls.push(...SCHEMA_FILES.map((name) => `schema/${name}`));
  urls.push("manifest.webmanifest", "icon.svg");
  return urls;
}

function urlToPath(url) {
  return resolve(DIYA_GL_DIR, url);
}

// What the pages load only under DIY Accounting Submit's /accounting/, on top of the manifest:
// mode.js adds this sheet itself, so no page's own tags name it.
const EMBEDDED_URLS = ["embedded.css"];

// Submit's own scripts and sheets that the embedded pages load, read off the site-absolute
// addresses the pages' scripts and sheets name. The pages' own files are all relative. Submit's
// files are not in this repository, so what /lib/book-store.js imports, and what that imports, is
// named here.
const SUBMIT_BOOK_STORE_IMPORTS = ["/lib/diya-gl-link.js", "/lib/diya-gl-site.js"];

function submitFiles(files) {
  const ownFiles = files.filter(({ url }) => /\.(js|css)$/.test(url) && !/^(engine|assets)\//.test(url));
  const named = ownFiles.flatMap(({ bytes }) => [...bytes.toString("utf8").matchAll(/(["'])(\/[\w./-]+\.(?:js|css))\1/g)].map((m) => m[2]));
  const submitNamed = named.filter((address) => !EMBEDDED_URLS.includes(address.slice(1)));
  return [...new Set([...submitNamed, ...SUBMIT_BOOK_STORE_IMPORTS])].sort();
}

// A hash of every precached URL's own bytes, so the cache name changes
// exactly when something a page would fetch changes -- not on every build,
// and never a stale copy of the previous version's files.
function writeBuildStamp() {
  const urls = buildPrecacheManifest();
  const files = [...urls, ...EMBEDDED_URLS].map((url) => ({ url, bytes: readFileSync(urlToPath(url)) }));
  const hash = createHash("sha256");
  for (const { url, bytes } of files) {
    hash.update(url);
    hash.update(bytes);
  }
  const stamp = hash.digest("hex").slice(0, 12);
  const source = [
    ENGINE_LICENCE_COMMENT,
    "// Generated by scripts/build-diya-gl-bundle.mjs -- do not edit by hand.",
    "//",
    "// released-files.js reads the stamp and the site's lists out of this text, so their",
    "// form stays as it is. sw.js reads this with importScripts() for the cache name to use and the",
    "// URLs to precache, relative to its scope, so both are derived from what the",
    "// five pages actually load rather than a second, hand-kept copy of the list.",
    "// The last two lists are for the pages under DIY Accounting Submit's",
    "// /accounting/: this site's further files, and Submit's own files.",
    `self.DIYA_GL_BUILD_STAMP = ${JSON.stringify(stamp)};`,
    `self.DIYA_GL_PRECACHE_URLS = ${JSON.stringify(urls, null, 2)};`,
    `self.DIYA_GL_EMBEDDED_URLS = ${JSON.stringify(EMBEDDED_URLS)};`,
    `self.DIYA_GL_SUBMIT_FILES = ${JSON.stringify(submitFiles(files), null, 2)};`,
    "",
  ].join("\n");
  writeFileSync(resolve(DIYA_GL_DIR, "build-stamp.js"), source);
  return { stamp, count: urls.length };
}

// Every version's book and lines schema off the published files, each checked
// against the $id its precompiled validator answers to.
function readPublishedSchemas() {
  const schemas = Object.fromEntries(
    SCHEMA_VERSIONS.map((version) => [
      version,
      Object.fromEntries(
        ["book", "lines"].map((kind) => [
          kind,
          JSON.parse(readFileSync(resolve(SCHEMA_DIR, resourcePathWithinRoot(SCHEMA_RESOURCES[version][kind])), "utf8")),
        ]),
      ),
    ]),
  );
  for (const version of SCHEMA_VERSIONS) {
    for (const kind of ["book", "lines"]) {
      if (schemas[version][kind].$id !== SCHEMA_IDS[version][kind]) {
        throw new Error(`the published ${kind} ${version} schema's $id moved; update SCHEMA_IDS in this script to match`);
      }
    }
  }
  return schemas;
}

// The engine as one ES module for a browser, with ajv's compiler replaced by
// the precompiled validators in generatedSource.
function buildEngineModule(outfile, generatedSource) {
  return build({
    entryPoints: [resolve(ROOT, "app", "lib", "diya-gl-engine.js")],
    outfile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    sourcemap: false,
    // "eof" keeps every dependency's own notice inside this one file, appended
    // once after the code, rather than "linked", which would ship the notices
    // as a second file the page never fetches on its own.
    legalComments: "eof",
    banner: { js: ENGINE_LICENCE_COMMENT },
    plugins: [nodeAbsent, ajvAbsentPlugin(generatedSource)],
    metafile: true,
    define: { "process.env.NODE_ENV": '"production"', "DIYA_GL_BUNDLE": "true" },
  });
}

/**
 * The engine for a site other than diya-gl.co.uk, under outDir: the ES module
 * (diya-gl-engine.js), the precompiled schema validators as a module of their
 * own (diya-gl-validators.js, validateBookV4 and the rest), the data the
 * engine reads under assets/data/ and the published schemas under schema/.
 * The layout is the one bundle-resources.js maps the engine's resource paths
 * onto: schema/<file> and everything else under assets/. Workbook templates
 * are not included; the engine fetches one from the spreadsheets site when a
 * save first needs it.
 * @param {string} outDir - emptied first
 * @returns {Promise<{engineBytes: number, validatorBytes: number, yearFiles: number, schemas: number}>}
 */
export async function buildBrowserEngine(outDir) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const generatedSource = generateStandaloneValidatorSource(readPublishedSchemas());
  const engineFile = resolve(outDir, "diya-gl-engine.js");
  await buildEngineModule(engineFile, generatedSource);

  const validatorFile = resolve(outDir, "diya-gl-validators.js");
  await build({
    stdin: { contents: generatedSource, resolveDir: ROOT, sourcefile: "diya-gl-validators.js", loader: "js" },
    outfile: validatorFile,
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    minify: true,
    legalComments: "eof",
    banner: { js: ENGINE_LICENCE_COMMENT },
  });

  const yearFiles = copyEngineData(resolve(outDir, "assets", "data"));
  mkdirSync(resolve(outDir, "schema"), { recursive: true });
  for (const name of SCHEMA_FILES) cpSync(resolve(SCHEMA_DIR, name), resolve(outDir, "schema", name));

  return {
    engineBytes: statSync(engineFile).size,
    validatorBytes: statSync(validatorFile).size,
    yearFiles,
    schemas: SCHEMA_FILES.length,
  };
}

async function main() {
  if (process.argv.includes("--refresh-submit-styles")) await refreshSubmitStyles();
  const faults = submitStylesFaults();
  if (faults.length) {
    throw new Error(`Submit's design tokens: ${faults.join("; ")}. Run: node scripts/build-diya-gl-bundle.mjs --refresh-submit-styles`);
  }

  mkdirSync(ENGINE_DIR, { recursive: true });
  mkdirSync(DIYA_GL_DIR, { recursive: true });

  const generatedSource = generateStandaloneValidatorSource(readPublishedSchemas());
  const result = await buildEngineModule(BUNDLE_FILE, generatedSource);

  generateExamplesJs();
  const assets = copyRuntimeAssets();
  copySiteFiles();
  const generate = copyGenerateAssets();
  const buildStamp = writeBuildStamp();
  const bytes = statSync(BUNDLE_FILE).size;
  const inputCount = Object.keys(result.metafile.inputs).length;
  console.log(`DIYA-GL bundle: ${BUNDLE_FILE.replace(ROOT + "/", "")}`);
  console.log(`  ${(bytes / 1024).toFixed(1)} KiB from ${inputCount} modules`);
  console.log(
    `  assets: ${assets.yearFiles} tax year files, the BST template, ${assets.seFiles} Self Employed template files, the Taxi template, ${assets.ltdFiles} Limited Company template files, ${assets.examples} example book(s)`,
  );
  console.log(
    `  generate: ${GENERATE_DIR.replace(ROOT + "/", "")}, ${(generate.bytes / 1048576).toFixed(1)} MB (engine ${(generate.engineBytes / 1048576).toFixed(1)} MB)`,
  );
  console.log(`  pwa: cache ${buildStamp.stamp}, ${buildStamp.count} URLs precached`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
